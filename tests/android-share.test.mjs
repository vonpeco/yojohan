import test from "node:test";
import assert from "node:assert/strict";
import {createHash,createHmac} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker from "../cloudflare/worker-production.js";

const workspace="a".repeat(32),slug="vonpeco-challenges",owner="11111111-1111-4111-8111-111111111111";
const token="b".repeat(64),authKey="c".repeat(64);
const hash=createHash("sha256").update(token).digest("hex");
const original={id:"22222222-2222-4222-8222-222222222222",text:"Previous post",createdAt:"2026-01-01T00:00:00.000Z",visibility:"public",draft:false,spoiler:false};
const initial={challenges:[{id:"original"}],feedPosts:[original],favorites:[{year:2025}]};
function fixture(t){
 const db=new DatabaseSync(":memory:");
 t.after(()=>db.close());
 db.exec("CREATE TABLE awc_workspaces(id TEXT PRIMARY KEY,auth_key TEXT); CREATE TABLE awc_publications(slug TEXT PRIMARY KEY,workspace_id TEXT,updated_at TEXT,payload TEXT);");
 db.prepare("INSERT INTO awc_workspaces VALUES (?,?)").run(workspace,authKey);
 db.prepare("INSERT INTO awc_publications VALUES (?,?,?,?)").run(slug,workspace,new Date().toISOString(),JSON.stringify(initial));
 let beforeUpdate=null;
 const AWC_DB={prepare(sql){return {bind(...args){return {async first(){
  if(sql.startsWith("UPDATE awc_publications")&&beforeUpdate){
   const callback=beforeUpdate;beforeUpdate=null;await callback();
  }
  return db.prepare(sql).get(...args)??null;
 }}}}}};
 const env={AWC_DB,ACCOUNT_PUBLIC_BRIDGE_ENABLED:"true",ACCOUNT_PUBLIC_OWNER:owner,ACCOUNT_PUBLIC_WORKSPACE:workspace,ANDROID_SHARE_TOKEN_HASH:hash,
  ACCOUNT_AUTH_SERVICE:{fetch:async()=>Response.json({userId:owner,destination:"d7b493dc-29c9-4c89-a973-5c17f68f73aa",draftEditsEnabled:true})}};
 return {env,read:()=>JSON.parse(db.prepare("SELECT payload FROM awc_publications WHERE slug=?").get(slug).payload),race:callback=>beforeUpdate=callback};
}
function native(env,body={tweetId:"123"},{authorization="Bearer "+token,origin,query="",method="POST",contentType="application/json",raw}={}){
 const headers={"Content-Type":contentType};if(authorization)headers.Authorization=authorization;if(origin)headers.Origin=origin;
 return worker.fetch(new Request("https://worker.test/api/android-share"+query,{method,headers,...(method==="POST"?{body:raw??JSON.stringify(body)}:{})}),env);
}
function sync(env,publication){
 const updatedAt=new Date().toISOString(),serialized=JSON.stringify(publication);
 const auth=createHmac("sha256",Buffer.from(authKey,"hex")).update([0,updatedAt,slug,serialized].join("\n")).digest("hex");
 return worker.fetch(new Request("https://worker.test/api/publication?id="+workspace,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug,updatedAt,publication,auth})}),env);
}
function manage(env,operation,expected,text){
 return worker.fetch(new Request("https://worker.test/api/account-publication",{method:"POST",headers:{Origin:"https://yojohan.net",Authorization:"Bearer a.b.c","Content-Type":"application/json"},body:JSON.stringify({action:"feedManage",operation,expected,...(operation==="edit"?{text}:{})})}),env);
}
test("native shares fail closed without credentials, wrong origin, invalid methods or malformed payload",async t=>{
 const f=fixture(t);
 for(const [env,opts] of [
  [{...f.env,ANDROID_SHARE_TOKEN_HASH:undefined},{}],[{...f.env,ACCOUNT_PUBLIC_BRIDGE_ENABLED:"false"},{}],
  [f.env,{authorization:""}],[f.env,{authorization:"Bearer "+"d".repeat(64)}],[f.env,{origin:"https://yojohan.net"}],
  [f.env,{query:"?slug="+slug}],[f.env,{method:"GET"}]
 ])assert.equal((await native(env,{tweetId:"123"},opts)).status,403);
 for(const body of [{tweetId:123},{tweetId:"0123"},{tweetId:"123",slug},{tweetId:"x".repeat(200)}])assert.equal((await native(f.env,body)).status,400);
 assert.equal((await native(f.env,{tweetId:"123"},{contentType:"text/plain"})).status,400);
 assert.equal((await native(f.env,null,{raw:"{"})).status,400);
 assert.deepEqual(f.read(),initial);
});
test("Android post survives stale snapshot, token revocation, and deliberate edit/delete; retry is idempotent",async t=>{
 const f=fixture(t);
 assert.equal((await native(f.env)).status,200);
 const saved=f.read().feedPosts[0];
 assert.equal(saved.text,"https://x.com/i/web/status/123");
 assert.deepEqual(await (await native(f.env)).json(),{ok:true,duplicate:true});
 assert.deepEqual(f.read().feedPosts,[saved,original]);
 const stale={challenges:[{id:"new"}],feedPosts:[],favorites:[{year:2026}]};
 const result=await sync({...f.env,ANDROID_SHARE_TOKEN_HASH:undefined},stale);
 assert.equal(result.status,200);assert.equal((await result.json()).feedPreserved,true);
 assert.deepEqual(f.read().feedPosts,[saved,original]);assert.deepEqual(f.read().challenges,stale.challenges);
 assert.equal((await manage(f.env,"edit",saved,"Edited")).status,200);
 const edited=f.read().feedPosts[0];
 assert.equal(edited.text,"Edited");
 assert.equal((await sync(f.env,{...stale,feedPosts:[saved,original]})).status,200);
 assert.deepEqual(f.read().feedPosts,[edited,original]);
 assert.equal((await manage(f.env,"delete",edited)).status,200);
 assert.equal((await sync(f.env,{...stale,feedPosts:[saved,original]})).status,200);
 assert.deepEqual(f.read().feedPosts,[original]);
 const live=await worker.fetch(new Request("https://worker.test/api/publication?slug="+slug),f.env);
 assert.deepEqual((await live.json()).publication.feedPosts,[original]);
});
test("snapshot retries when a concurrent Android write wins the compare-and-swap",async t=>{
 const f=fixture(t);
 f.race(async()=>assert.equal((await native(f.env,{tweetId:"456"})).status,200));
 assert.equal((await sync(f.env,{challenges:[{id:"sync"}],feedPosts:[]})).status,200);
 assert.equal(f.read().feedPosts[0].text,"https://x.com/i/web/status/456");
 assert.deepEqual(f.read().feedPosts.slice(1),[original]);
 assert.deepEqual(f.read().challenges,[{id:"sync"}]);
});
