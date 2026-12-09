import test from "node:test";
import assert from "node:assert/strict";
import {requiredSources} from "../account-sync/staging/backup-manifest.mjs";
import {captureSources,createEncryptedBackup,openEncryptedBackup} from "../account-sync/staging/backup-archive.mjs";
const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002";
const data=new Map(requiredSources.map(s=>[s,s==="mediaArchive"?new Uint8Array(500001).fill(42):new TextEncoder().encode("synthetic private fixture:"+s)]));
const readers=()=>new Map([...data].map(([s,bytes])=>[s,async()=>({complete:true,bytes,recordCount:1})]));
test("independent serialized backup restores all 16 synthetic sources including multi-chunk media",async()=>{
 const result=await createEncryptedBackup(owner,readers());
 assert.equal(result.ok,true);
 const serialized=JSON.stringify(result.archive);
 assert.ok(!serialized.includes(result.recoveryCode));
 assert.ok(!serialized.includes("synthetic private fixture"));
 const restored=await openEncryptedBackup(owner,result.recoveryCode,JSON.parse(serialized));
 assert.equal(restored.verification.artifactsVerified,true);
 for(const [s,bytes] of data)assert.deepEqual(restored.artifacts.get(s),bytes);
 await assert.rejects(openEncryptedBackup(other,result.recoveryCode,result.archive));
 const badCode=(result.recoveryCode[0]==="0"?"1":"0")+result.recoveryCode.slice(1);
 await assert.rejects(openEncryptedBackup(owner,badCode,result.archive));
});
test("missing or failed source never produces a complete backup",async()=>{
 const r=readers();r.delete("feedLikes");r.set("askSettings",async()=>{throw Error("source unavailable")});r.set("workspaceCloud",async()=>({complete:false,bytes:data.get("workspaceCloud"),recordCount:1}));
 const result=await createEncryptedBackup(owner,r);
 assert.deepEqual(result,{ok:false,missing:["workspaceCloud","askSettings","feedLikes"]});
});
test("duplicate, missing and swapped chunks or tampered manifest fail before restoration",async()=>{
 const {archive,recoveryCode}=await createEncryptedBackup(owner,readers());
 const open=a=>openEncryptedBackup(owner,recoveryCode,a);
 await assert.rejects(open({...archive,chunks:archive.chunks.slice(1)}),/Missing chunk/);
 await assert.rejects(open({...archive,chunks:[...archive.chunks,archive.chunks[0]]}),/Duplicate chunk/);
 const [a,b,...rest]=archive.chunks;
 await assert.rejects(open({...archive,chunks:[{...a,envelope:b.envelope},{...b,envelope:a.envelope},...rest]}));
 const e=archive.sealedManifest;
 await assert.rejects(open({...archive,sealedManifest:{...e,ciphertext:(e.ciphertext[0]==="A"?"B":"A")+e.ciphertext.slice(1)}}));
});
