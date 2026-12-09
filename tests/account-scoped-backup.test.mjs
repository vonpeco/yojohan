import test from "node:test";
import assert from "node:assert/strict";
import {captureSources,openEncryptedBackup} from "../account-sync/staging/backup-archive.mjs";
import {requiredSources} from "../account-sync/staging/backup-manifest.mjs";
import {sealScopedBackup,openScopedBackup} from "../account-sync/staging/scoped-backup.mjs";
const enc=new TextEncoder(),dec=new TextDecoder();
async function fixture(omit=[],planner={version:0,record:null,state:"confirmed-absent"}){
 return captureSources(new Map(requiredSources.filter(s=>s!=="mediaArchive"&&!omit.includes(s)).map(s=>[s,async()=>({complete:true,recordCount:s==="plannerCloud"?0:1,bytes:enc.encode(JSON.stringify(s==="plannerCloud"?planner:{fixture:"private-"+s}))})])));
}
test("scoped backup keeps exact original bytes and explicitly excludes multimedia",async()=>{
 const captured=await fixture(),{archive,recoveryCode}=await sealScopedBackup(captured);
 const serialized=JSON.stringify(archive);
 assert.equal(archive.format,"yojohan-scoped-backup");assert.ok(!serialized.includes(recoveryCode));assert.ok(!serialized.includes("private-workspaceLocal"));
 const restored=await openScopedBackup(recoveryCode,JSON.parse(serialized));
 assert.equal(restored.scopeVerified,true);assert.equal(restored.readyForCutover,false);assert.equal(restored.verification.artifactsVerified,false);
 assert.deepEqual(restored.manifest.missing,["mediaArchive"]);assert.equal(restored.artifacts.size,15);
 for(const [source,bytes] of captured.artifacts)assert.deepEqual(restored.artifacts.get(source),bytes);
 await assert.rejects(openEncryptedBackup(archive.id,recoveryCode,archive),/Invalid archive/);
 await assert.rejects(openScopedBackup("0".repeat(64),archive));
 await assert.rejects(openScopedBackup(recoveryCode,{...archive,chunks:archive.chunks.slice(1)}),/Missing chunk/);
 await assert.rejects(openScopedBackup(recoveryCode,{...archive,chunks:[...archive.chunks,archive.chunks[0]]}),/Duplicate chunk/);
});
test("only multimedia may be missing; unconfirmed Planner absence is rejected",async()=>{
 await assert.rejects(sealScopedBackup(await fixture(["workspaceLocal"])),/All fifteen/);
 await assert.rejects(sealScopedBackup(await fixture([],{version:0,record:null})),/Invalid Planner absence/);
});
