import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {deriveWorkspaceAuthKey} from "../src/cloudSync.js";
import {issueExportChallenge,signExportChallenge,consumeExportProof} from "../account-sync/staging/legacy-proof.mjs";
const alice="00000000-0000-4000-8000-000000000001",bob="00000000-0000-4000-8000-000000000002";
const workspace="a".repeat(32),code=workspace+"."+"b".repeat(64),now=1800000000000;
async function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),"legacy-proof-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const stagePath=join(dir,"stage.sqlite"),legacyPath=join(dir,"legacy.sqlite");
 const run=(script,args,input)=>{const r=spawnSync("python3",["-c",script,...args],{input,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout?JSON.parse(r.stdout):null;};
 run("import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); db.executescript(open(sys.argv[2]).read()); db.commit()",[stagePath,fileURLToPath(new URL("../account-sync/staging/0002_legacy_proofs.sql",import.meta.url))]);
 run("import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); db.executescript(open(sys.argv[2]).read()); db.execute('INSERT INTO awc_workspaces VALUES(?,1,?,?,?,?)',(sys.argv[3],'fixture','iv','ciphertext',sys.argv[4])); db.commit()",[legacyPath,fileURLToPath(new URL("../migrations/0001_create_awc_workspaces.sql",import.meta.url)),workspace,await deriveWorkspaceAuthKey("b".repeat(64))]);
 function binding(path,readonly=false){return {prepare(sql){if(readonly)assert.match(sql,/^SELECT /);return {bind(...args){
 const execute=mode=>run(`
import sqlite3,json,sys
db=sqlite3.connect(sys.argv[1]); db.row_factory=sqlite3.Row
q=json.load(sys.stdin)
cursor=db.execute(q['sql'],q['args'])
if q['mode']=='run': out={'success':True,'meta':{'changes':cursor.rowcount}}
else:
 row=cursor.fetchone()
 out=dict(row) if row else None
db.commit(); print(json.dumps(out))
`,[path],JSON.stringify({sql,args,mode}));
 return {run:async()=>execute("run"),first:async()=>execute("first")};
 }};}};}
 return {stage:binding(stagePath),legacy:binding(legacyPath,true)};
}
test("proof is bound to verified account, workspace, expiration and single use",async t=>{
 const {stage,legacy}=await fixture(t);
 const c=await issueExportChallenge(stage,alice,workspace,now);
 const proof=await signExportChallenge(code,alice,c);
 assert.equal(c.expiresAt,now+120000);
 assert.equal(await consumeExportProof(stage,legacy,bob,c,proof,now),false);
 assert.equal(await consumeExportProof(stage,legacy,alice,{...c,expiresAt:c.expiresAt-1},proof,now),false);
 assert.equal(await consumeExportProof(stage,legacy,alice,c,proof,now+120001),false);
 const wrong=await signExportChallenge(workspace+"."+"c".repeat(64),alice,c);
 assert.equal(await consumeExportProof(stage,legacy,alice,c,wrong,now),false);
 const results=await Promise.all([consumeExportProof(stage,legacy,alice,c,proof,now),consumeExportProof(stage,legacy,alice,c,proof,now)]);
 assert.deepEqual(results.sort(),[false,true]);
 assert.equal(await consumeExportProof(stage,legacy,alice,c,proof,now),false);
});
test("unknown legacy ID cannot prove ownership; malformed identities and shared bindings rejected",async t=>{
 const {stage,legacy}=await fixture(t);
 const missing="d".repeat(32),c=await issueExportChallenge(stage,alice,missing,now);
 const proof=await signExportChallenge(missing+"."+"b".repeat(64),alice,c);
 assert.equal(await consumeExportProof(stage,legacy,alice,c,proof,now),false);
 await assert.rejects(signExportChallenge(code,alice,c),/mismatch/);
 await assert.rejects(issueExportChallenge(stage,"anonymous",workspace,now),/Verified/);
 await assert.rejects(consumeExportProof(stage,stage,alice,c,proof,now),/separation/);
});
