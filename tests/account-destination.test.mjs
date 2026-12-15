import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {handleDestination,dashboardEnvironment} from "../account-sync/destination/worker-candidate.mjs";
const owner="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002",ui="https://vonpeco.github.io",origin="https://yojohan-account.madcapsoru.workers.dev",instance="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
function fixture(){
 let marker=true,key=false,mutations=0,draftRevision=0;
 const db={prepare(sql){return {bind(...args){return {async first(){if(sql.includes("account_key_envelopes"))return key?{user_id:owner}:null;throw Error("Unexpected query");},async all(){if(sql.startsWith("INSERT INTO account_records")){if(args[2]==="account:workspace-draft:v1"){if(draftRevision)return {success:true,results:[]};draftRevision=1;}mutations++;return {success:true,results:[{revision:1}]};}if(sql.startsWith("UPDATE account_records")&&args[3]==="account:workspace-draft:v1"){if(args[4]!==draftRevision)return {success:true,results:[]};mutations++;return {success:true,results:[{revision:++draftRevision}]};}throw Error("Unexpected mutation");}};},async first(){if(sql.includes("account_destination_identity"))return marker?{instance_id:instance,purpose:"owner-account-destination-v1"}:null;throw Error("Unexpected query");}};}};
 const env={ACCOUNT_ENV:"destination",ACCOUNT_DESTINATION_ENABLED:"true",ACCOUNT_AUTH_ENABLED:"true",ACCOUNT_UI_ORIGIN:ui,ACCOUNT_WORKER_ORIGIN:origin,ACCOUNT_DESTINATION_INSTANCE_ID:instance,ACCOUNT_DB:db,ACCOUNT_RECORDS_ENABLED:"true",ACCOUNT_KEY_ENROLLMENT_ENABLED:"true",ACCOUNT_IMPORT_ENABLED:"true",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:owner};
 const fetcher=async()=>Response.json({id:owner,role:"authenticated",is_anonymous:false});
 const call=(path,body,overrides={},site=ui,token="Bearer a.b.c")=>handleDestination(new Request(origin+path,{method:body?"POST":"GET",headers:{Origin:site,Authorization:token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}),{...env,...overrides},fetcher);
 return {env,call,mutations:()=>mutations,setKey:()=>{key=true},wrongMarker:()=>{marker=false}};
}
test("destination rejects staging, legacy binding, foreign origin, token absence and wrong identity marker",async()=>{
 const f=fixture();const r=await f.call("/api/session");assert.equal(r.status,200);assert.equal((await r.json()).destination,instance);
 assert.equal((await f.call("/api/session",null,{ACCOUNT_ENV:"staging"})).status,503);
 assert.equal((await f.call("/api/session",null,{AWC_DB:{}})).status,503);
 assert.equal((await f.call("/api/session",null,{},"https://yojohan-auth-staging.vercel.app")).status,403);
 assert.equal((await f.call("/api/session",null,{},ui,"")).status,401);
 assert.equal((await f.call("/api/records/fixture",{})).status,404);
 f.wrongMarker();assert.equal((await f.call("/api/session")).status,503);assert.equal(f.mutations(),0);
});
test("only enrolled, explicitly enabled create-only imports can write",async()=>{
 const f=fixture(),body={action:"save",accountId:owner,collection:"challenges",recordId:"demo",expectedRevision:0,payload:{version:1,iv:"A".repeat(16),ciphertext:"A".repeat(24)}};
 assert.equal((await f.call("/api/records",body)).status,403);
 f.setKey();
 assert.equal((await f.call("/api/records",body,{ACCOUNT_IMPORT_ENABLED:"false"})).status,403);
 assert.equal((await f.call("/api/records",{...body,accountId:other})).status,403);
 assert.equal((await f.call("/api/records",{...body,expectedRevision:1})).status,403);
 assert.equal((await f.call("/api/records",{action:"delete",accountId:owner,collection:"challenges",recordId:"demo",expectedRevision:1})).status,403);
 assert.equal(f.mutations(),0);
 assert.equal((await f.call("/api/records",body)).status,200);assert.equal(f.mutations(),1);
});
test("fresh destination schema requires wrapped key and retains revision history",()=>{
 const schema=fileURLToPath(new URL("../account-sync/destination/schema.sql",import.meta.url));
 const script=String.raw`
import sqlite3,sys
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
db.executescript(open(sys.argv[1]).read())
assert db.execute('SELECT purpose FROM account_destination_identity').fetchone()[0]=='owner-account-destination-v1'
db.execute("INSERT INTO account_users(user_id) VALUES('owner')")
try:
 db.execute("INSERT INTO account_records(user_id,collection,record_id,payload) VALUES('owner','challenges','demo','{}')")
 raise AssertionError('key required')
except sqlite3.IntegrityError: pass
db.execute("INSERT INTO account_key_envelopes(user_id,wrapped_key) VALUES('owner','{}')")
db.execute("INSERT INTO account_records(user_id,collection,record_id,payload) VALUES('owner','challenges','demo','{}')")
db.execute("UPDATE account_records SET revision=2,payload='{\"updated\":true}' WHERE record_id='demo'")
assert db.execute('SELECT count(*) FROM account_record_history').fetchone()[0]==1
assert db.execute('SELECT count(*) FROM account_change_journal').fetchone()[0]==2
`;
 const r=spawnSync("python3",["-c",script,schema],{encoding:"utf8"});assert.equal(r.status,0,r.stderr);
});

test("dashboard needs only dedicated database and authentication variables; uses create-only import mode regardless of environment",()=>{
 const db={};const e=dashboardEnvironment({ACCOUNT_DB:db,SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_fixture",ACCOUNT_ALLOWED_SUBJECTS:owner,ACCOUNT_IMPORT_ENABLED:"true",ACCOUNT_RECORDS_ENABLED:"true",ACCOUNT_KEY_ENROLLMENT_ENABLED:"true"});
 assert.equal(e.ACCOUNT_DB,db);assert.equal(e.ACCOUNT_ENV,"destination");assert.equal(e.ACCOUNT_WORKER_ORIGIN,origin);assert.equal(e.ACCOUNT_UI_ORIGIN,ui);assert.equal(e.ACCOUNT_DESTINATION_INSTANCE_ID,instance);assert.equal(e.ACCOUNT_IMPORT_ENABLED,"true");assert.equal(e.ACCOUNT_RECORDS_ENABLED,"true");assert.equal(e.ACCOUNT_KEY_ENROLLMENT_ENABLED,"true");
});

test("reserved draft action is opt-in, scoped, revision guarded and cannot edit originals",async()=>{
 const f=fixture();f.setKey();const enable={ACCOUNT_EDITS_ENABLED:"true"},body={action:"saveDraft",accountId:owner,collection:"settings",recordId:"account:workspace-draft:v1",expectedRevision:0,payload:{version:1,iv:"A".repeat(16),ciphertext:"A".repeat(24)}};
 assert.equal((await f.call("/api/records",body)).status,403);
 assert.equal((await f.call("/api/records",{...body,action:"save"},enable)).status,403);
 assert.equal((await f.call("/api/records",{...body,collection:"challenges",recordId:"demo"},enable)).status,403);
 assert.equal((await f.call("/api/records",{...body,accountId:other},enable)).status,403);
 assert.equal(f.mutations(),0);
 assert.equal((await f.call("/api/records",body,enable)).status,200);
 assert.equal((await f.call("/api/records",body,enable)).status,409);
 assert.equal((await f.call("/api/records",{...body,expectedRevision:1},enable)).status,200);
 assert.equal((await f.call("/api/records",{...body,expectedRevision:1},enable)).status,409);
 assert.equal((await f.call("/api/records",{...body,action:"save",recordId:"account:verified-order:v1",expectedRevision:1},enable)).status,403);
 assert.equal(f.mutations(),2);
});

test("verified session advertises draft editing only when explicitly enabled",async()=>{const f=fixture();assert.equal((await (await f.call("/api/session")).json()).draftEditsEnabled,false);assert.equal((await (await f.call("/api/session",null,{ACCOUNT_EDITS_ENABLED:"true"})).json()).draftEditsEnabled,true);});

test("custom domain account requests preserve authentication and exact CORS boundaries",async()=>{
 const f=fixture(),host="https://yojohan.net";
 const session=await f.call("/api/session",null,{},host);assert.equal(session.status,200);assert.equal(session.headers.get("Access-Control-Allow-Origin"),host);
 assert.equal((await f.call("/api/session",null,{},host,"")).status,401);
 assert.equal((await f.call("/api/session",null,{},"https://yojohan.net.evil.test")).status,403);
 const preflight=await handleDestination(new Request(origin+"/api/keys",{method:"OPTIONS",headers:{Origin:host}}),f.env);assert.equal(preflight.status,204);assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),host);
 const records=await handleDestination(new Request(origin+"/api/records",{method:"OPTIONS",headers:{Origin:host}}),f.env);assert.equal(records.status,204);assert.equal(records.headers.get("Access-Control-Allow-Origin"),host);
 assert.equal(f.mutations(),0);
});
