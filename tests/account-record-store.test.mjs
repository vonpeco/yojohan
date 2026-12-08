import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {saveRecord,deleteRecord,restoreRecord,readRecord,readHistory,listRecords} from "../account-sync/staging/record-store.mjs";

const schema=fileURLToPath(new URL("../account-sync/staging/0001_accounts.sql",import.meta.url));
const alice="00000000-0000-4000-8000-000000000001",bob="00000000-0000-4000-8000-000000000002";
const payload=n=>({version:1,iv:"AAAAAAAAAAAAAAAA",ciphertext:Buffer.alloc(32,n).toString("base64")});
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),"account-records-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,"test.sqlite");
 const run=(script,args,input)=>{const r=spawnSync("python3",["-c",script,...args],{input,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout?JSON.parse(r.stdout):null;};
 run("import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); db.executescript(open(sys.argv[2]).read()); db.executemany('INSERT INTO account_users(user_id) VALUES(?)',[(x,) for x in sys.argv[3:]]); db.commit()",[path,schema,alice,bob]);
 return {prepare(sql){return {bind(...args){const execute=mode=>run(`
import sqlite3,json,sys
db=sqlite3.connect(sys.argv[1]); db.execute('PRAGMA foreign_keys=ON'); db.row_factory=sqlite3.Row
q=json.load(sys.stdin); cursor=db.execute(q['sql'],q['args'])
if q['mode']=='run':
    out={'success':True,'meta':{'changes':cursor.rowcount}}
else:
    rows=[dict(x) for x in cursor.fetchall()]
    out=(rows[0] if rows else None) if q['mode']=='first' else {'success':True,'results':rows}
db.commit(); print(json.dumps(out))
`,[path],JSON.stringify({sql,args,mode}));return {run:async()=>execute("run"),first:async()=>execute("first"),all:async()=>execute("all")};}};}};
}
test("record writes reject stale versions and preserve independent owner data and history",async t=>{
 const db=fixture(t),id="post-1",c="feedPosts";
 assert.deepEqual(await saveRecord(db,alice,c,id,0,payload(1)),{ok:true,revision:1});
 assert.deepEqual(await saveRecord(db,bob,c,id,0,payload(9)),{ok:true,revision:1});
 assert.deepEqual(await saveRecord(db,alice,c,id,0,payload(2)),{ok:false,conflict:true});
 assert.deepEqual(await saveRecord(db,alice,c,id,1,payload(2)),{ok:true,revision:2});
 assert.deepEqual(await saveRecord(db,alice,c,id,1,payload(3)),{ok:false,conflict:true});
 assert.deepEqual(JSON.parse((await readRecord(db,bob,c,id)).payload),payload(9));
 assert.deepEqual(JSON.parse((await readHistory(db,alice,c,id))[0].payload),payload(1));
 assert.deepEqual(await deleteRecord(db,alice,c,id,1),{ok:false,conflict:true});
 assert.deepEqual(await deleteRecord(db,alice,c,id,2),{ok:true,revision:3});
 assert.ok((await readRecord(db,alice,c,id)).deleted_at);
 assert.deepEqual(await saveRecord(db,alice,c,id,3,payload(4)),{ok:false,conflict:true});
 assert.deepEqual(await restoreRecord(db,alice,c,id,2,1),{ok:false,conflict:true});
 assert.deepEqual(await restoreRecord(db,alice,c,id,3,2),{ok:true,revision:4});
 const row=await readRecord(db,alice,c,id);assert.equal(row.deleted_at,null);assert.equal(row.revision,4);assert.deepEqual(JSON.parse(row.payload),payload(2));
 assert.deepEqual((await readHistory(db,alice,c,id)).map(x=>x.revision),[3,2,1]);
 assert.deepEqual((await readHistory(db,alice,c,id,3)).map(x=>x.revision),[2,1]);
 assert.equal((await readHistory(db,bob,c,id)).length,0);
});
test("invalid input fails before reaching storage",async()=>{
 const db={prepare(){throw Error("unexpected storage access")}};
 for(const p of [{text:"secret"},{...payload(1),key:"secret"},{...payload(1),iv:"short"}])await assert.rejects(saveRecord(db,alice,"feedPosts","id",0,p),/encrypted envelope/);
 await assert.rejects(saveRecord(db,alice,"syncCode","id",0,payload(1)),/identity/);
 await assert.rejects(saveRecord(db,"unknown","feedPosts","id",0,payload(1)),/identity/);
 await assert.rejects(deleteRecord(db,alice,"feedPosts","id",0),/revision/);
 await assert.rejects(restoreRecord(db,alice,"feedPosts","id",2,2),/historical/);
});

test("trash lists are owner-scoped, paginated and reflect recovery without overwriting newer revisions",async t=>{
 const db=fixture(t),c="feedPosts";
 for(const id of ["a","b","c"]){await saveRecord(db,alice,c,id,0,payload(1));}
 await saveRecord(db,bob,c,"a",0,payload(9));
 await deleteRecord(db,bob,c,"a",1);
 await saveRecord(db,alice,"stacks","a",0,payload(8));
 await deleteRecord(db,alice,"stacks","a",1);
 for(const id of ["a","b"])await deleteRecord(db,alice,c,id,1);
 const first=await listRecords(db,alice,c,{view:"trash",limit:1});
 assert.deepEqual(first.records.map(x=>x.record_id),["a"]);assert.equal(first.nextCursor,"a");
 const second=await listRecords(db,alice,c,{view:"trash",limit:1,after:first.nextCursor});
 assert.deepEqual(second.records.map(x=>x.record_id),["b"]);assert.equal(second.nextCursor,null);
 assert.deepEqual((await listRecords(db,alice,c)).records.map(x=>x.record_id),["c"]);
 assert.deepEqual(await restoreRecord(db,alice,c,"a",1,1).catch(()=>null),null);
 assert.deepEqual(await restoreRecord(db,alice,c,"a",2,1),{ok:true,revision:3});
 assert.deepEqual((await listRecords(db,alice,c,{view:"trash"})).records.map(x=>x.record_id),["b"]);
 assert.deepEqual((await listRecords(db,alice,c)).records.map(x=>x.record_id),["a","c"]);
 assert.equal((await listRecords(db,bob,c,{view:"trash"})).records.length,1);
 await assert.rejects(listRecords(db,alice,c,{view:"all"}),/Invalid/);
 await assert.rejects(listRecords(db,alice,c,{limit:51}),/Invalid/);
});
