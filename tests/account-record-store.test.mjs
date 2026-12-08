import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {saveRecord,deleteRecord,restoreRecord,readRecord,readHistory,listRecords,readChanges} from "../account-sync/staging/record-store.mjs";

const schema=fileURLToPath(new URL("../account-sync/staging/0001_accounts.sql",import.meta.url));
const journal=fileURLToPath(new URL("../account-sync/staging/0003_change_journal.sql",import.meta.url));
const alice="00000000-0000-4000-8000-000000000001",bob="00000000-0000-4000-8000-000000000002";
const payload=n=>({version:1,iv:"AAAAAAAAAAAAAAAA",ciphertext:Buffer.alloc(32,n).toString("base64")});
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),"account-records-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,"test.sqlite");
 const run=(script,args,input)=>{const r=spawnSync("python3",["-c",script,...args],{input,encoding:"utf8"});assert.equal(r.status,0,r.stderr);return r.stdout?JSON.parse(r.stdout):null;};
 run("import sqlite3,sys; db=sqlite3.connect(sys.argv[1]); db.executescript(open(sys.argv[2]).read()); db.executescript(open(sys.argv[3]).read()); db.executemany('INSERT INTO account_users(user_id) VALUES(?)',[(x,) for x in sys.argv[4:]]); db.commit()",[path,schema,journal,alice,bob]);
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

test("authenticated fixture API scopes history and restoration to the session owner",async t=>{
 const {handleRecordFixture}=await import("../account-sync/staging/record-worker.mjs");
 const {createAccountKey,encryptRecord,decryptRecord}=await import("../account-sync/staging/record-crypto.mjs");
 const db=fixture(t),c="feedPosts",id="post";
 const {key}=await createAccountKey(alice);
 const old=await encryptRecord(key,alice,c,id,{text:"first"});
 const recent=await encryptRecord(key,alice,c,id,{text:"second"});
 await saveRecord(db,alice,c,id,0,old);
 await saveRecord(db,alice,c,id,1,recent);
 await deleteRecord(db,alice,c,id,2);
 await saveRecord(db,bob,c,id,0,payload(9));
 const origin="https://yojohan-auth-staging.vercel.app";
 const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_RECORD_FIXTURE_DB:db,ACCOUNT_STAGING_ORIGIN:origin,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice+","+bob};
 const fetcher=async(_url,options)=>Response.json({id:options.headers.Authorization==="Bearer b.b.c"?bob:alice,role:"authenticated",is_anonymous:false});
 function call(body,{token="a.b.c",site=origin,config=env}={}){
  return handleRecordFixture(new Request(origin+"/api/records/fixture",{method:"POST",headers:{Origin:site,"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify(body)}),config,fetcher);
 }
 const listing={action:"list",accountId:alice,collection:c,view:"trash",after:null,limit:25};
 assert.equal((await call(listing,{token:null})).status,401);
 assert.equal((await call(listing,{site:"https://yojohan.net"})).status,403);
 assert.equal((await call(listing,{config:{...env,ACCOUNT_ENV:"production"}})).status,503);
 assert.equal((await call({...listing,userId:bob})).status,400);
 assert.equal((await (await call(listing)).json()).records.length,1);
 assert.equal((await call(listing,{token:"b.b.c"})).status,403);
 assert.equal((await (await call({...listing,accountId:bob},{token:"b.b.c"})).json()).records.length,0);
 const history={action:"history",accountId:alice,collection:c,recordId:id,beforeRevision:null};
 const response=await call(history);assert.equal(response.status,200);assert.equal(response.headers.get("Cache-Control"),"no-store");
 const data=await response.json();
 assert.equal(data.record.revision,3);assert.equal(data.history.length,2);
 assert.deepEqual(await decryptRecord(key,alice,c,id,JSON.parse(data.history[1].payload)),{text:"first"});
 const restore={action:"restore",accountId:alice,collection:c,recordId:id,expectedRevision:3,sourceRevision:1};
 assert.equal((await call(restore,{token:"b.b.c"})).status,403);
 assert.equal((await call(restore)).status,200);
 assert.equal((await call(restore)).status,409);
 const row=await readRecord(db,alice,c,id);
 assert.equal(row.revision,4);assert.equal(row.deleted_at,null);
 assert.deepEqual(await decryptRecord(key,alice,c,id,JSON.parse(row.payload)),{text:"first"});
 assert.deepEqual(JSON.parse((await readRecord(db,bob,c,id)).payload),payload(9));
 assert.equal((await readHistory(db,alice,c,id)).length,3);
});

test("browser record client decrypts authenticated history, refuses stale restore and locks on demand",async t=>{
 const {createFixtureRecordClient}=await import("../account-sync/staging/record-client.mjs");
 const {handleRecordFixture}=await import("../account-sync/staging/record-worker.mjs");
 const {createAccountKey,encryptRecord}=await import("../account-sync/staging/record-crypto.mjs");
 const db=fixture(t),collection="stacks",id="demo",origin="https://yojohan-auth-staging.vercel.app";
 const {key}=await createAccountKey(alice);
 for(let n=0;n<2;n++)assert.equal((await saveRecord(db,alice,collection,id,n,await encryptRecord(key,alice,collection,id,{title:"Version "+(n+1)}))).ok,true);
 await deleteRecord(db,alice,collection,id,2);
 const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_RECORD_FIXTURE_DB:db,ACCOUNT_STAGING_ORIGIN:origin,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice+","+bob};
 const requests=[];
 const request=async(url,opts)=>{
  const b=JSON.parse(opts.body);requests.push(b);assert.ok(!Object.hasOwn(b,"owner"));assert.ok(!Object.hasOwn(b,"key"));
  return handleRecordFixture(new Request(url,{...opts,headers:{...opts.headers,Origin:origin}}),env,async()=>Response.json({id:alice,role:"authenticated",is_anonymous:false}));
 };
 const client=createFixtureRecordClient({origin,owner:alice,key,getAccessToken:async()=>"a.b.c",request});
 const trash=await client.list(collection,{view:"trash"});assert.equal(trash.records[0].payload.title,"Version 2");
 const snapshot=await client.history(collection,id);assert.equal(snapshot.record.revision,3);assert.equal(snapshot.history[1].payload.title,"Version 1");
 assert.deepEqual(await client.restore(collection,id,3,1),{ok:true,revision:4});
 assert.deepEqual(await client.restore(collection,id,3,1),{ok:false,conflict:true});
 assert.equal((await client.list(collection,{view:"trash"})).records.length,0);
 assert.equal((await client.list(collection)).records[0].payload.title,"Version 1");
 const wrong=await createAccountKey(alice);
 const lockedClient=createFixtureRecordClient({origin,owner:alice,key:wrong.key,getAccessToken:async()=>"a.b.c",request});
 await assert.rejects(lockedClient.restore(collection,id,4,2));
 assert.equal(requests.filter(x=>x.action==="restore").length,1);
 client.lock();await assert.rejects(client.list(collection),/locked/);
});

test("two devices encrypt independent writes and reject stale updates and deletes",async t=>{
 const {createFixtureRecordClient}=await import("../account-sync/staging/record-client.mjs");
 const {handleRecordFixture}=await import("../account-sync/staging/record-worker.mjs");
 const {createAccountKey,recoverAccountKey}=await import("../account-sync/staging/record-crypto.mjs");
 const db=fixture(t),origin="https://yojohan-auth-staging.vercel.app",collection="feedPosts";
 const {key,recoveryCode,wrappedKey}=await createAccountKey(alice);
 const secondKey=await recoverAccountKey(alice,recoveryCode,wrappedKey);
 const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_RECORD_FIXTURE_DB:db,ACCOUNT_STAGING_ORIGIN:origin,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice+","+bob};
 const sent=[];
 const request=async(url,opts)=>{
  sent.push(JSON.parse(opts.body));
  return handleRecordFixture(new Request(url,{...opts,headers:{...opts.headers,Origin:origin}}),env,async(_u,o)=>Response.json({id:o.headers.Authorization==="Bearer b.b.c"?bob:alice,role:"authenticated",is_anonymous:false}));
 };
 const make=(k,token="a.b.c")=>createFixtureRecordClient({origin,owner:alice,key:k,getAccessToken:async()=>token,request});
 const pc=make(key),mobile=make(secondKey);
 assert.deepEqual(await pc.save(collection,"post",0,{text:"first draft"}),{ok:true,revision:1});
 assert.equal((await mobile.list(collection)).records[0].payload.text,"first draft");
 assert.deepEqual(await pc.save(collection,"post",1,{text:"PC edit"}),{ok:true,revision:2});
 assert.deepEqual(await mobile.save(collection,"post",1,{text:"mobile stale edit"}),{ok:false,conflict:true});
 assert.deepEqual(await mobile.remove(collection,"post",1),{ok:false,conflict:true});
 assert.deepEqual(await mobile.save(collection,"another-post",0,{text:"independent mobile record"}),{ok:true,revision:1});
 assert.equal((await pc.history(collection,"post")).record.payload.text,"PC edit");
 assert.deepEqual(await mobile.remove(collection,"post",2),{ok:true,revision:3});
 assert.equal((await pc.list(collection,{view:"trash"})).records[0].revision,3);
 assert.deepEqual(await pc.save(collection,"post",3,{text:"cannot overwrite trash"}),{ok:false,conflict:true});
 await assert.rejects(make(key,"b.b.c").save(collection,"foreign",0,{text:"wrong token"}),/unavailable/);
 assert.equal(await readRecord(db,bob,collection,"foreign"),null);
 assert.ok(!JSON.stringify(sent).includes("PC edit"));assert.ok(!JSON.stringify(sent).includes(recoveryCode));
 assert.deepEqual((await pc.history(collection,"post")).history.map(r=>r.revision),[2,1]);
});

test("monotonic change feed returns exact revisions, soft deletes and restores without leaking another account",async t=>{
 const db=fixture(t),c="feedPosts";
 await saveRecord(db,alice,c,"p",0,payload(1));
 await saveRecord(db,bob,c,"p",0,payload(9));
 await saveRecord(db,alice,c,"p",1,payload(2));
 await deleteRecord(db,alice,c,"p",2);
 await restoreRecord(db,alice,c,"p",3,1);
 await saveRecord(db,alice,"stacks","s",0,payload(4));
 const first=await readChanges(db,alice,{limit:2});
 assert.deepEqual(first.changes.map(x=>x.revision),[1,2]);assert.equal(first.hasMore,true);
 assert.deepEqual(first.changes.map(x=>JSON.parse(x.payload)),[payload(1),payload(2)]);
 const second=await readChanges(db,alice,{after:first.cursor,limit:2});
 assert.deepEqual(second.changes.map(x=>x.revision),[3,4]);
 assert.ok(second.changes[0].deleted_at);assert.equal(second.changes[1].deleted_at,null);
 assert.deepEqual(JSON.parse(second.changes[1].payload),payload(1));
 const third=await readChanges(db,alice,{after:second.cursor,limit:2});
 assert.equal(third.hasMore,false);assert.equal(third.changes[0].collection,"stacks");
 assert.deepEqual(await readChanges(db,alice,{after:third.cursor}),{changes:[],cursor:third.cursor,hasMore:false});
 const foreign=await readChanges(db,bob);
 assert.equal(foreign.changes.length,1);assert.deepEqual(JSON.parse(foreign.changes[0].payload),payload(9));
 assert.ok(first.cursor>first.changes[0].sequence+1);
 await assert.rejects(readChanges(db,alice,{after:-1}),/Invalid/);
});

test("two unlocked devices receive ordered authenticated changes with no timestamp dependence",async t=>{
 const {createFixtureRecordClient}=await import("../account-sync/staging/record-client.mjs");
 const {handleRecordFixture}=await import("../account-sync/staging/record-worker.mjs");
 const {createAccountKey,recoverAccountKey}=await import("../account-sync/staging/record-crypto.mjs");
 const db=fixture(t),origin="https://yojohan-auth-staging.vercel.app";
 const {key,recoveryCode,wrappedKey}=await createAccountKey(alice);
 const secondKey=await recoverAccountKey(alice,recoveryCode,wrappedKey);
 const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_RECORD_FIXTURE_DB:db,ACCOUNT_STAGING_ORIGIN:origin,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice+","+bob};
 const request=(url,opts)=>handleRecordFixture(new Request(url,{...opts,headers:{...opts.headers,Origin:origin}}),env,async(_u,o)=>Response.json({id:o.headers.Authorization==="Bearer b.b.c"?bob:alice,role:"authenticated",is_anonymous:false}));
 const make=(k,token="a.b.c")=>createFixtureRecordClient({origin,owner:alice,key:k,getAccessToken:async()=>token,request});
 const pc=make(key),phone=make(secondKey);
 await pc.save("feedPosts","p",0,{text:"one"});
 await pc.save("feedPosts","p",1,{text:"two"});
 await pc.remove("feedPosts","p",2);
 const first=await phone.changes({limit:2});
 assert.deepEqual(first.changes.map(r=>r.payload.text),["one","two"]);
 assert.equal(first.hasMore,true);
 await pc.restore("feedPosts","p",3,1);
 const next=await phone.changes({after:first.cursor});
 assert.deepEqual(next.changes.map(r=>r.revision),[3,4]);assert.ok(next.changes[0].deletedAt);assert.equal(next.changes[1].payload.text,"one");
 assert.deepEqual(await phone.changes({after:next.cursor}),{changes:[],cursor:next.cursor,hasMore:false});
 await assert.rejects(make(secondKey,"b.b.c").changes(),/unavailable/);
});

test("reviewed migration imports encrypted records into disposable SQLite fixture and repeats without duplicates",async t=>{
 const {requiredSources,describeArtifact,buildManifest}=await import("../account-sync/staging/backup-manifest.mjs");
 const {rehearseMigration}=await import("../account-sync/staging/migration-rehearsal.mjs");
 const {runFixtureImport}=await import("../account-sync/staging/migration-fixture-import.mjs");
 const {createFixtureRecordClient}=await import("../account-sync/staging/record-client.mjs");
 const {handleRecordFixture}=await import("../account-sync/staging/record-worker.mjs");
 const {createAccountKey}=await import("../account-sync/staging/record-crypto.mjs");
 const workspace={categories:[],missions:[],challenges:[{id:"awc",title:"AWC demo"}],feedPosts:[{id:"post",text:"local draft"}]};
 const data={
  workspaceLocal:workspace,workspaceCloud:{version:1,payload:{...workspace,feedPosts:[{id:"post",text:"remote edit"}]}},
  stacksLocal:{snapshots:[{scope:"workspace",value:[{id:"s",entries:[1,2]}]}]},stacksCloud:{version:1,payload:{selections:{s:{id:"s",entries:[1,2]}}}},
  plannerLocal:{snapshots:[{scope:"workspace",value:{selections:{},baseline:{},version:1}}]},plannerCloud:{version:1,payload:{selections:{}}},
  publications:[],browserPreferences:{difficulty:null,layout:null},localRecovery:{checkpoints:[],recovery:null},
  mediaReferences:{hosted:[],external:[]},mediaArchive:{format:"yojohan-hosted-media",version:1,images:[]}
 };
 const enc=new TextEncoder(),artifacts=new Map(requiredSources.map(s=>[s,enc.encode(JSON.stringify(data[s]??[]))]));
 const counts={workspaceLocal:2,workspaceCloud:2,stacksLocal:1,stacksCloud:1};
 const manifest=await buildManifest(await Promise.all(requiredSources.map(s=>describeArtifact(s,artifacts.get(s),counts[s]??0))));
 const backup={manifest,artifacts,workspaceId:"a".repeat(32)},plan=await rehearseMigration(backup);
 const conflict=plan.records.find(r=>r.state==="conflict");
 const choices=new Map([[JSON.stringify([conflict.collection,conflict.recordId]),conflict.variants[0].sha256]]);
 const db=fixture(t),origin="https://yojohan-auth-staging.vercel.app",{key}=await createAccountKey(alice);
 const env={ACCOUNT_ENV:"staging",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_RECORD_FIXTURES_ENABLED:"true",ACCOUNT_RECORD_FIXTURE_DB:db,ACCOUNT_STAGING_ORIGIN:origin,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:alice+","+bob};
 const request=(url,opts)=>handleRecordFixture(new Request(url,{...opts,headers:{...opts.headers,Origin:origin}}),env,async()=>Response.json({id:alice,role:"authenticated",is_anonymous:false}));
 const client=createFixtureRecordClient({origin,owner:alice,key,getAccessToken:async()=>"a.b.c",request});
 const options={backup,reviewedPlanSha256:plan.planSha256,choices,client,fixtureOnly:true};
 await assert.rejects(runFixtureImport({...options,choices:new Map()}),/Unresolved/);
 assert.equal((await client.changes()).changes.length,0);
 const first=await runFixtureImport(options);
 assert.equal(first.created,3);assert.equal(first.verifiedRecords,3);assert.equal(first.readyForCutover,false);
 const second=await runFixtureImport(options);assert.equal(second.created,0);assert.equal(second.reused,3);
 const row=await readRecord(db,alice,"feedPosts","post");assert.ok(!row.payload.includes("local draft"));
 assert.equal((await client.history("feedPosts","post")).record.payload.text,"local draft");
 assert.equal((await readChanges(db,bob)).changes.length,0);
 await client.save("feedPosts","post",1,{text:"later edit"});
 await assert.rejects(runFixtureImport(options),/no overwrite/);
 assert.equal((await client.history("feedPosts","post")).record.payload.text,"later edit");
});

test("mutation confirmation counts only returned record, not journal and history trigger writes",async()=>{
 const db={prepare(sql){assert.match(sql,/ RETURNING revision$/);return {bind(){return {all:async()=>({success:true,results:[{revision:2}],meta:{changes:3}})};}};}};
 assert.deepEqual(await saveRecord(db,alice,"feedPosts","p",1,payload(1)),{ok:true,revision:2});
 const stale={prepare(){return {bind(){return {all:async()=>({success:true,results:[],meta:{changes:0}})};}};}};
 assert.deepEqual(await saveRecord(stale,alice,"feedPosts","p",1,payload(1)),{ok:false,conflict:true});
 const malformed={prepare(){return {bind(){return {all:async()=>({success:true,results:[{revision:3}],meta:{changes:1}})};}};}};
 await assert.rejects(saveRecord(malformed,alice,"feedPosts","p",1,payload(1)),/Unexpected mutation confirmation/);
});
