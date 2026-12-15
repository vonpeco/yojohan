import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker-production.js";
const owner="11111111-1111-4111-8111-111111111111",workspace="a".repeat(32),slug="vonpeco-challenges",origin="https://vonpeco.github.io";
const destination="d7b493dc-29c9-4c89-a973-5c17f68f73aa";
const post={id:"22222222-2222-4222-8222-222222222222",text:"Test",createdAt:"2027-01-01T00:00:00.000Z",visibility:"public",draft:false,spoiler:false};
function fixture(){
 let payload=JSON.stringify({challenges:[{id:"history"}],feedPosts:[{id:"previous",text:"Preserved"}],favorites:[{year:2025}]});
 let writes=0;
 const db={prepare(sql){return {bind(...args){return {async first(){
  if(sql.startsWith("SELECT"))return args[0]===slug&&args[1]===workspace?{payload}:null;
  if(sql.startsWith("UPDATE")){const [next,,s,w,expected]=args;if(s!==slug||w!==workspace||expected!==payload)return null;payload=next;writes++;return {slug};}
  throw Error("Unexpected statement");
 }}}}}};
 const env={AWC_DB:db,ACCOUNT_PUBLIC_BRIDGE_ENABLED:"true",ACCOUNT_PUBLIC_OWNER:owner,ACCOUNT_PUBLIC_WORKSPACE:workspace};
 return {env,read:()=>JSON.parse(payload),writes:()=>writes};
}
function request(body,{authorization="Bearer a.b.c",site=origin,query=""}={}){
 return new Request("https://worker.test/api/account-publication"+query,{method:"POST",headers:{Origin:site,Authorization:authorization,"Content-Type":"application/json"},body:JSON.stringify(body)});
}
test("bridge requires explicit enablement, exact origin, verified owner and ownership of the existing slug",async t=>{
 const f=fixture(),original=globalThis.fetch;let calls=0;
 t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,"https://yojohan-account.madcapsoru.workers.dev/api/session");assert.equal(options.redirect,"manual");assert.equal(options.headers.Authorization,"Bearer a.b.c");return Response.json({userId:owner,destination,draftEditsEnabled:true});};
 assert.equal((await worker.fetch(request({action:"check"}),{...f.env,ACCOUNT_PUBLIC_BRIDGE_ENABLED:"false"})).status,503);
 assert.equal((await worker.fetch(request({action:"check"},{site:"https://other.example"}),f.env)).status,403);
 assert.equal((await worker.fetch(request({action:"check"},{query:"?id="+workspace}),f.env)).status,403);
 assert.equal((await worker.fetch(request({action:"check"},{authorization:""}),f.env)).status,403);
 assert.equal(calls,0);
 assert.equal((await worker.fetch(request({action:"check"}),{...f.env,ACCOUNT_PUBLIC_OWNER:"33333333-3333-4333-8333-333333333333"})).status,403);
 assert.equal((await worker.fetch(request({action:"check"}),{...f.env,ACCOUNT_PUBLIC_WORKSPACE:"b".repeat(32)})).status,403);
 assert.deepEqual(await (await worker.fetch(request({action:"check"}),f.env)).json(),{ok:true,feed:true,media:false});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:false});
 assert.equal((await worker.fetch(request({action:"check"}),f.env)).status,403);
 assert.equal(f.writes(),0);
});
test("bridge appends once, rejects conflicting retry, private or cross-workspace media, and preserves all other fields",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const before=f.read();
 const publish=p=>worker.fetch(request({action:"publish",post:p}),f.env);
 assert.equal((await publish({...post,visibility:"private"})).status,400);
 assert.equal((await publish({...post,media:{kind:"cloudinary",mediaId:"feed/"+ "b".repeat(32)+"/"+post.id,format:"jpg"}})).status,400);
 assert.equal((await publish({...post,media:{kind:"image",url:"javascript:alert(1)"}})).status,400);
 assert.equal((await publish({...post,syncCode:"secret"})).status,400);
 assert.equal((await publish(post)).status,200);
 assert.equal((await publish(post)).status,200);
 assert.equal((await publish({...post,text:"different"})).status,409);
 assert.equal(f.writes(),1);
 const after=f.read();assert.deepEqual(after.challenges,before.challenges);assert.deepEqual(after.favorites,before.favorites);assert.deepEqual(after.feedPosts,[post,...before.feedPosts]);
});

test("internal authentication service binding bypasses public fetch while preserving all checks",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 let calls=0;
 globalThis.fetch=async()=>{throw Error("Public network unavailable");};
 f.env.ACCOUNT_AUTH_SERVICE={async fetch(req){
  calls++;
  assert.equal(req.url,"https://yojohan-account.madcapsoru.workers.dev/api/session");
  assert.equal(req.method,"GET");
  assert.equal(req.headers.get("Authorization"),"Bearer a.b.c");
  assert.equal(req.headers.get("Origin"),origin);
  return Response.json({userId:owner,destination,draftEditsEnabled:true});
 }};
 assert.deepEqual(await (await worker.fetch(request({action:"check"}),f.env)).json(),{ok:true,feed:true,media:false});
 assert.equal(calls,1);assert.equal(f.writes(),0);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination:"wrong",draftEditsEnabled:true})};
 assert.equal((await worker.fetch(request({action:"check"}),f.env)).status,403);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({error:"Unavailable"},{status:503})};
 assert.equal((await worker.fetch(request({action:"check"}),f.env)).status,503);
 assert.equal(f.writes(),0);
});

test("503 diagnostics distinguish configuration, transport and destination failure without revealing credentials",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 let r=await worker.fetch(request({action:"check"}),{...f.env,ACCOUNT_PUBLIC_BRIDGE_ENABLED:"false"});
 assert.equal((await r.json()).code,"BRIDGE_CONFIG");
 globalThis.fetch=async()=>{throw Error("private secret");};
 r=await worker.fetch(request({action:"check"}),f.env);
 assert.deepEqual(await r.json(),{error:"Publicación desde cuenta no habilitada",code:"DESTINATION_CONNECTION",transport:"public"});
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({error:"Wrong destination",secret:"private"},{status:503})};
 r=await worker.fetch(request({action:"check"}),f.env);
 assert.deepEqual(await r.json(),{error:"Publicación desde cuenta no habilitada",code:"DESTINATION_DB",transport:"service",status:503});
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({error:"Access denied"},{status:503})};
 r=await worker.fetch(request({action:"check"}),f.env);
 assert.equal((await r.json()).code,"DESTINATION_AUTH");
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>new Response("not JSON",{status:200})};
 r=await worker.fetch(request({action:"check"}),f.env);
 assert.equal((await r.json()).code,"DESTINATION_RESPONSE");
 assert.equal(f.writes(),0);
});

test("Ask account bridge reads live questions and moderates only expected states, preserving archived answers",async()=>{
 const f=fixture(),qid="33333333-3333-4333-8333-333333333333";
 let question={id:qid,question:"Question",answer:null,status:"pending",created_at:"2026-12-01T00:00:00Z",answered_at:null},accepting=0,writes=0;
 const original=f.env.AWC_DB;
 f.env.AWC_DB={prepare(sql){
  if(sql.includes("awc_publications"))return original.prepare(sql);
  return {bind(...args){return {
   async first(){
    if(sql.startsWith("SELECT accepting")){assert.equal(args[0],slug);return {accepting};}
    if(sql.startsWith("INSERT INTO ask_settings")){assert.equal(args[0],slug);accepting=args[1];writes++;return {accepting};}
    if(sql.startsWith("UPDATE ask_questions SET status='answered'")){const [answer,date,s,id]=args;assert.equal(s,slug);if(id!==qid||question.status!=="pending")return null;question={...question,answer,answered_at:date,status:"answered"};writes++;return question;}
    if(sql.startsWith("UPDATE ask_questions SET status='archived'")){const [s,id,expected]=args;assert.equal(s,slug);if(id!==qid||expected!==question.status)return null;question={...question,status:"archived"};writes++;return question;}
    throw Error("Unexpected SQL "+sql);
   },
   async all(){assert.equal(args[0],slug);assert.ok(sql.includes("LIMIT 200"));return {results:[question]};}
  };}};
 }};
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const call=b=>worker.fetch(request(b),f.env);
 const initial=await (await call({action:"askInbox"})).json();
 assert.equal(initial.questions[0].question,"Question");
 assert.equal(initial.accepting,false);assert.equal(writes,0);
 assert.equal((await call({action:"askSettings",accepting:true})).status,200);
 assert.equal((await call({action:"askModerate",id:qid,status:"answered",expectedStatus:"pending",answer:" "})).status,400);
 assert.equal((await call({action:"askModerate",id:qid,status:"answered",expectedStatus:"pending",answer:"Reply"})).status,200);
 assert.equal((await call({action:"askModerate",id:qid,status:"archived",expectedStatus:"pending"})).status,409);
 assert.equal((await call({action:"askModerate",id:qid,status:"archived",expectedStatus:"answered"})).status,200);
 assert.equal(question.answer,"Reply");assert.equal(question.status,"archived");assert.equal(writes,3);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:"wrong",destination,draftEditsEnabled:true})};
 assert.equal((await call({action:"askInbox"})).status,403);
 assert.equal((await call({action:"askSettings",accepting:false})).status,403);
 assert.equal(writes,3);
});

test("challenge bridge updates only matching public fields and preserves history, feed and dates",async()=>{
 const f=fixture();
 const challenge={id:"active",name:"Active",categories:[{id:"easy",name:"Easy",criteria:[{id:"1",order:1,title:"Watch a movie",status:"not_started",anime:[],startDate:"2027-01-01"}]}]};
 let payload=JSON.stringify({challenges:[challenge,{id:"history"}],feedPosts:[{id:"previous"}],favorites:[{year:2025}]});
 let writes=0;
 f.env.AWC_DB={prepare(sql){return {bind(...args){return {async first(){
  if(sql.startsWith("SELECT"))return args[0]===slug&&args[1]===workspace?{payload}:null;
  if(sql.startsWith("UPDATE")){if(args[2]!==slug||args[3]!==workspace||args[4]!==payload)return null;payload=args[0];writes++;return {slug};}
  throw Error("Unexpected SQL");
 }}}}}};
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const patch={id:"active",name:"Updated",categories:[{id:"easy",criteria:[{id:"1",status:"completed",anime:[{id:43,title:"Ghost in the Shell"}]}]}]};
 const call=(p=patch,expected=challenge)=>worker.fetch(request({action:"challengePublish",patch:p,expected}),f.env);
 assert.equal((await call({...patch,notes:"private"})).status,409);
 assert.equal((await call({...patch,categories:[]})).status,409);
 assert.equal(writes,0);
 assert.equal((await call()).status,200);
 const saved=JSON.parse(payload);
 assert.equal(saved.challenges[0].name,"Updated");
 assert.equal(saved.challenges[0].categories[0].criteria[0].status,"completed");
 assert.equal(saved.challenges[0].categories[0].criteria[0].startDate,"2027-01-01");
 assert.deepEqual(saved.challenges[1],{id:"history"});
 assert.deepEqual(saved.feedPosts,[{id:"previous"}]);assert.deepEqual(saved.favorites,[{year:2025}]);
 assert.equal((await call()).status,409);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:"wrong",destination,draftEditsEnabled:true})};
 assert.equal((await call(patch,saved.challenges[0])).status,403);
 assert.equal(writes,1);
});

test("Stack publication uses the exact separate existing destination, preserves other lists and rejects stale or private payloads",async()=>{
 const f=fixture(),stackSlug="stacks-"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode("yojohan:stacks:publication:v1:"+slug))),b=>b.toString(16).padStart(2,"0")).join("").slice(0,32);
 const stackWorkspace="b".repeat(32),sid="44444444-4444-4444-8444-444444444444",otherId="55555555-5555-4555-8555-555555555555";
 const item={id:43,title:"Ghost in the Shell",image:"https://cdn.myanimelist.net/images/anime/1/2.jpg",note:"Start here",completed:true};
 const stack={id:sid,title:"Sci-fi",description:"A list",items:[item],cover:43},other={id:otherId,title:"Other",description:"",items:[]};
 let payload=JSON.stringify({title:"Stacks",challenges:[],stacks:[other],extra:"preserve"}),writes=0;
 const primary=f.env.AWC_DB;
 f.env.AWC_DB={prepare(sql){return {bind(...args){if(sql.startsWith("SELECT")&&args[0]===slug)return primary.prepare(sql).bind(...args);return {async first(){
  if(sql.startsWith("SELECT"))return args[0]===stackSlug&&args[1]===stackWorkspace?{payload}:null;
  if(sql.startsWith("UPDATE")){if(args[2]!==stackSlug||args[3]!==stackWorkspace||args[4]!==payload)return null;payload=args[0];writes++;return {slug:stackSlug};}
  throw Error("Unexpected SQL");
 }}}}}};
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const call=b=>worker.fetch(request(b),f.env);
 const publish=(value,expected=null)=>call({action:"stackPublish",id:sid,expected,value});
 assert.equal((await publish(stack)).status,503);
 f.env.ACCOUNT_PUBLIC_STACKS_WORKSPACE=workspace;
 assert.equal((await publish(stack)).status,503);
 f.env.ACCOUNT_PUBLIC_STACKS_WORKSPACE="c".repeat(32);
 assert.equal((await publish(stack)).status,503);
 f.env.ACCOUNT_PUBLIC_STACKS_WORKSPACE=stackWorkspace;
 assert.deepEqual(await (await call({action:"stackRead",id:sid})).json(),{ok:true,stack:null});
 assert.equal((await publish({...stack,published:false})).status,400);
 assert.equal((await publish({...stack,items:[{...item,completed:undefined}]})).status,400);
 assert.equal((await publish({...stack,items:[{...item,image:"https://other.example/a.jpg"}]})).status,400);
 assert.equal((await publish(stack)).status,200);
 assert.deepEqual(JSON.parse(payload).stacks,[other,stack]);assert.equal(JSON.parse(payload).extra,"preserve");
 assert.equal((await publish(null)).status,409);
 assert.equal((await publish(stack,stack)).status,200);
 assert.equal((await publish(null,stack)).status,200);
 assert.deepEqual(JSON.parse(payload).stacks,[other]);assert.equal(writes,2);assert.equal(f.writes(),0);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:"wrong",destination,draftEditsEnabled:true})};
 assert.equal((await publish(stack)).status,403);assert.equal(writes,2);
});

test("owner can edit text, pin, unpin and remove one public post without rewriting other records",async()=>{
 const f=fixture();
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const call=b=>worker.fetch(request(b),f.env);
 const second={...post,id:"33333333-3333-4333-8333-333333333333",text:"Other",pinned:false};
 assert.equal((await call({action:"publish",post})).status,200);
 assert.equal((await call({action:"publish",post:second})).status,200);
 const original=f.read(),manage=(operation,expected,text)=>call({action:"feedManage",operation,expected,...(text===undefined?{}:{text})});
 assert.equal((await manage("edit",post,"")).status,400);
 assert.equal((await manage("edit",post,"Edited")).status,200);
 const edited=f.read().feedPosts.find(p=>p.id===post.id);
 assert.deepEqual(edited,{...post,text:"Edited"});
 assert.equal((await manage("delete",post)).status,409);
 assert.equal((await manage("pin",edited)).status,200);
 assert.equal((await manage("pin",second)).status,200);
 assert.equal(f.read().feedPosts.find(p=>p.id===post.id).pinned,false);
 const pinned=f.read().feedPosts.find(p=>p.id===second.id);
 assert.equal(pinned.pinned,true);
 assert.equal((await manage("unpin",pinned)).status,200);
 assert.equal((await manage("delete",f.read().feedPosts.find(p=>p.id===post.id))).status,200);
 assert.deepEqual(f.read().feedPosts,[second,...original.feedPosts.filter(p=>p.id!==post.id&&p.id!==second.id)]);
 assert.deepEqual(f.read().challenges,original.challenges);assert.deepEqual(f.read().favorites,original.favorites);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:"wrong",destination,draftEditsEnabled:true})};
 assert.equal((await manage("delete",second)).status,403);
});

test("new public challenge append is owner-only, idempotent and preserves history and feed",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const id="custom-11111111-1111-4111-8111-111111111111";
 const value={id,name:"New",description:"",year:2027,categories:[{id:id+"-easy",name:"Easy",criteria:[{id:id+"-c-1",order:1,title:"Watch an anime",status:"not_started",anime:[]}]}]};
 const before=f.read(),send=value=>worker.fetch(request({action:"challengeCreate",value}),f.env);
 assert.equal((await send({...value,id:"history"})).status,400);
 assert.equal((await send({...value,notes:"Private"})).status,400);
 assert.equal((await send({...value,categories:[]})).status,400);
 assert.equal((await worker.fetch(request({action:"challengeCreate",value},{authorization:""}),f.env)).status,403);
 assert.equal((await send(value)).status,200);
 assert.equal((await send(value)).status,200);
 assert.equal((await send({...value,name:"Conflict"})).status,409);
 assert.equal(f.writes(),1);
 const after=f.read();assert.deepEqual(after.challenges,[...before.challenges,value]);assert.deepEqual(after.feedPosts,before.feedPosts);assert.deepEqual(after.favorites,before.favorites);
});

test("dynamic challenge publication preserves independent category targets and rejects private fields",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const id="custom-11111111-1111-4111-8111-111111111111";
 const value={id,name:"New",description:"",categories:[{id:id+"-g-1",name:"Mini-game: Cinema",target:1,criteria:[{id:id+"-c-1",order:1,title:"Watch a film",status:"not_started",anime:[]},{id:id+"-c-2",order:2,title:"Watch another film",status:"not_started",anime:[]}]}]};
 const send=value=>worker.fetch(request({action:"challengeCreate",value}),f.env);
 assert.equal((await send({...value,categories:[{...value.categories[0],target:3}]})).status,400);
 assert.equal((await send({...value,rules:"Private rule source"})).status,400);
 assert.equal((await send(value)).status,200);
 assert.deepEqual(f.read().challenges.at(-1),value);
});

test("challenge AI analysis requires verified owner and an explicit binding, sends only source and does not write",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const source="Cinema challenge: watch one film.";
 const body={action:"challengeAnalyze",source};
 let calls=0;
 const result={version:1,name:"Cinema",kind:"permanent",description:"",rules:"Generated",warnings:[],groups:[{name:"Films",target:1,criteria:[{title:"Watch a film",sourceText:"watch one film",validationMode:"manual",automaticRule:null,manualInstructions:""}]}]};
 const env={...f.env,AI:{async run(model,input){calls++;assert.equal(model,"@cf/meta/llama-3.3-70b-instruct-fp8-fast");assert.equal(input.messages.length,2);assert.deepEqual(input.messages[1],{role:"user",content:source});assert.equal(input.response_format.type,"json_object");assert.equal(input.tools,undefined);return {response:result};}}};
 assert.equal((await worker.fetch(request(body),f.env)).status,503);
 assert.equal((await worker.fetch(request(body,{authorization:""}),env)).status,403);
 assert.equal((await worker.fetch(request({...body,privateData:"secret"}),env)).status,400);
 assert.equal((await worker.fetch(request({...body,source:"x".repeat(20001)}),env)).status,400);
 assert.equal(calls,0);
 const response=await worker.fetch(request(body),env);
 assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true,blueprint:{...result,rules:source}});
 assert.equal(calls,1);assert.equal(f.writes(),0);
 const malformed={...env,AI:{run:async()=>({response:"not json"})}};
 assert.equal((await worker.fetch(request(body),malformed)).status,502);
});


test("challenge AI preserves each explicitly declared difficulty and exact targets without writing",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const source="1990s challenge: choose from a shared pool of 51 criteria. Easy 15 series / **Medium**: 25 / Hard: 35";
 const criteria=Array.from({length:51},(_,i)=>({title:"Criterion "+(i+1),sourceText:"Requirement "+(i+1),validationMode:"manual",automaticRule:null,manualInstructions:""}));
 const groups=[["Easy",15],["Medium",25],["Hard",35]].map(([name,target])=>({name,target,criteria}));
 let output={version:1,name:"1990s",kind:"permanent",description:"",rules:source,warnings:["Alternative tracks"],groups};
 const env={...f.env,AI:{run:async(_model,input)=>{assert.match(input.messages[0].content,/distinct group for EACH named level/);return {response:output};}}};
 const send=()=>worker.fetch(request({action:"challengeAnalyze",source}),env);
 const success=await send();assert.equal(success.status,200);
 assert.deepEqual((await success.json()).blueprint.groups.map(g=>[g.name,g.target,g.criteria.length]),[["Easy",15,51],["Medium",25,51],["Hard",35,51]]);
 const originalOutput=output;
 output={...originalOutput,sharedCriteria:criteria,groups:groups.map(g=>({name:g.name,target:g.target,usesSharedCriteria:true,manualInstructions:g.name==="Easy"?"Earlier watches permitted":""}))};
 const compact=await send();assert.equal(compact.status,200);
 const expanded=(await compact.json()).blueprint;
 assert.equal(Object.hasOwn(expanded,"sharedCriteria"),false);
 assert.deepEqual(expanded.groups.map(g=>[g.name,g.target,g.criteria.length]),[["Easy",15,51],["Medium",25,51],["Hard",35,51]]);
 assert.equal(expanded.groups[0].criteria[0].manualInstructions,"Earlier watches permitted");
 assert.equal(expanded.groups[1].criteria[0].manualInstructions,"");
 output={...output,sharedCriteria:criteria.slice(0,50)};
 assert.equal((await send()).status,422);
 output={...originalOutput,groups:[groups[0]]};
 assert.equal((await send()).status,422);
 output={...originalOutput,groups:[groups[0],{...groups[1],target:24},groups[2]]};
 assert.equal((await send()).status,422);
 output={...originalOutput,groups:[groups[0],{...groups[1],criteria:criteria.slice(0,50)},groups[2]]};
 assert.equal((await send()).status,422);
 output={...originalOutput,groups:[groups[0],{...groups[1],criteria:[...criteria.slice(0,50),{...criteria[50],sourceText:"Changed requirement"}]},groups[2]]};
 assert.equal((await send()).status,422);
 assert.equal(f.writes(),0);
});


test("unpublish requires verified owner, rejects stale copies and preserves unrelated publication sections",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const before=f.read(),expected=before.challenges[0],body={action:"challengeUnpublish",expected};
 assert.equal((await worker.fetch(request(body,{authorization:""}),f.env)).status,403);
 assert.equal((await worker.fetch(request({...body,expected:{...expected,name:"stale"}}),f.env)).status,409);
 assert.equal(f.writes(),0);
 assert.equal((await worker.fetch(request(body),f.env)).status,200);
 assert.equal((await worker.fetch(request(body),f.env)).status,200);
 assert.equal(f.writes(),1);
 assert.deepEqual(f.read().challenges,[]);
 assert.deepEqual(f.read().feedPosts,before.feedPosts);
 assert.deepEqual(f.read().favorites,before.favorites);
});


test("challenge reorder is owner-only, preserves full records and rejects invalid or stale orders",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const value={id:"custom-11111111-1111-4111-8111-111111111111",name:"New",description:"",categories:[{id:"custom-11111111-1111-4111-8111-111111111111-g-1",name:"Main",target:1,criteria:[{id:"custom-11111111-1111-4111-8111-111111111111-c-1",order:1,title:"Watch",status:"not_started",anime:[]}]}]};
 assert.equal((await worker.fetch(request({action:"challengeCreate",value}),f.env)).status,200);
 const before=f.read(),expected=before.challenges.map(c=>c.id),ids=[...expected].reverse(),body={action:"challengeReorder",expected,ids};
 assert.equal((await worker.fetch(request(body,{authorization:""}),f.env)).status,403);
 assert.equal((await worker.fetch(request({...body,ids:[expected[0],expected[0]]}),f.env)).status,400);
 assert.equal((await worker.fetch(request({...body,expected:[expected[0]],ids:[expected[0]]}),f.env)).status,409);
 assert.equal((await worker.fetch(request(body),f.env)).status,200);
 assert.deepEqual(f.read().challenges,[...before.challenges].reverse());
 assert.deepEqual(f.read().feedPosts,before.feedPosts);
 assert.deepEqual(f.read().favorites,before.favorites);
 const writes=f.writes();
 assert.equal((await worker.fetch(request(body),f.env)).status,200);
 assert.equal(f.writes(),writes);
});


test("favorites publication is authorized, revision checked and isolated from challenges and feed",async t=>{
 const f=fixture(),original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async()=>Response.json({userId:owner,destination,draftEditsEnabled:true});
 const before=f.read(),value=[{year:2025,winnerId:1,anime:[{id:1,title:"Example"}]}];
 const body={action:"favoritesPublish",expected:before.favorites,value};
 assert.equal((await worker.fetch(request(body,{authorization:""}),f.env)).status,403);
 assert.equal((await worker.fetch(request({...body,value:[{...value[0],winnerId:2}]}),f.env)).status,400);
 assert.equal((await worker.fetch(request({...body,expected:[]}),f.env)).status,409);
 assert.equal(f.writes(),0);
 assert.equal((await worker.fetch(request(body),f.env)).status,200);
 assert.deepEqual(f.read().favorites,value);
 assert.deepEqual(f.read().challenges,before.challenges);
 assert.deepEqual(f.read().feedPosts,before.feedPosts);
});


test("Ask deletion is scoped to the verified owner, exact question and current status",async()=>{
 const f=fixture(),original=f.env.AWC_DB;
 const rows=["pending","answered","archived","answered"].map((status,i)=>({id:"33333333-3333-4333-8333-33333333333"+i,slug:i===3?"another-workspace":slug,status,question:"Question "+i,answer:status==="pending"?null:"Reply "+i,created_at:"2026-12-01T00:00:00Z",answered_at:"2026-12-02T00:00:00Z"}));
 const ids=rows.map(r=>r.id);let deletes=0;
 f.env.AWC_DB={prepare(sql){
  if(sql.includes("JOIN awc_workspaces"))return {bind(s){return {async first(){return s===slug?{workspace_id:workspace,auth_key:"unused"}:null;}}}};
  if(sql.includes("awc_publications"))return original.prepare(sql);
  return {bind(...args){return {
   async first(){
    if(sql.startsWith("SELECT accepting"))return {accepting:1};
    if(sql==="DELETE FROM ask_questions WHERE slug=? AND id=? AND status=? RETURNING id"){
     assert.equal(args[0],slug);
     const index=rows.findIndex(r=>r.slug===args[0]&&r.id===args[1]&&r.status===args[2]);
     if(index<0)return null;
     deletes++;return {id:rows.splice(index,1)[0].id};
    }
    throw Error("Unexpected SQL "+sql);
   },
   async all(){return {results:rows.filter(r=>r.slug===args[0]&&(!sql.includes("status='answered'")||r.status==="answered"))};}
  };}};
 }};
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const call=(body,options)=>worker.fetch(request(body,options),f.env);
 const remove=(id,expectedStatus)=>({action:"askDelete",id,expectedStatus});
 const publicRead=async()=>(await (await worker.fetch(new Request("https://worker.test/api/ask?slug="+slug,{headers:{Origin:origin}}),f.env)).json()).questions;
 assert.equal((await publicRead()).length,1);
 assert.equal((await call(remove(ids[1],"pending"))).status,409);
 assert.equal((await call(remove(ids[3],"answered"))).status,409);
 assert.equal((await call(remove("invalid","answered"))).status,400);
 assert.equal((await call({...remove(ids[1],"answered"),slug:"another-workspace"})).status,400);
 assert.equal((await call(remove(ids[1],"answered"),{authorization:""})).status,403);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:"wrong",destination,draftEditsEnabled:true})};
 assert.equal((await call(remove(ids[1],"answered"))).status,403);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:false})};
 assert.equal((await call(remove(ids[1],"answered"))).status,403);
 assert.equal(deletes,0);
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 for(const [i,status] of ["pending","answered","archived"].entries()){
  const response=await call(remove(ids[i],status));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true,id:ids[i],deleted:true});
  const inbox=await (await call({action:"askInbox"})).json();
  assert.ok(!inbox.questions.some(r=>r.id===ids[i]));
  if(i===0)assert.equal((await publicRead()).length,1);
  if(i===1)assert.equal((await publicRead()).length,0);
 }
 assert.equal((await call(remove(ids[1],"answered"))).status,409);
 assert.equal(deletes,3);assert.equal(rows.length,1);assert.equal(rows[0].id,ids[3]);assert.equal(f.writes(),0);
});

import {NINETIES_CRITERIA} from "../src/ninetyCatalogue.mjs";
test("owner can publish additional official 90s criteria and categories without removing history",async()=>{
 const f=fixture();
 const old={id:"90s-1",order:0,title:NINETIES_CRITERIA[0].title,status:"completed",anime:[{id:1,title:"Original"}],startDate:"2026-01-01"};
 const challenge={id:"90s-decade",name:"90s",categories:[{id:"90s-decade-easy",name:"Easy",criteria:[old]}]};
 const original={challenges:[challenge,{id:"history"}],feedPosts:[{id:"post"}],favorites:[{year:2025}]};
 let payload=JSON.stringify(original),writes=0;
 f.env.AWC_DB={prepare(sql){return {bind(...args){return {async first(){
  if(sql.startsWith("SELECT"))return args[0]===slug&&args[1]===workspace?{payload}:null;
  if(sql.startsWith("UPDATE")){if(args[2]!==slug||args[3]!==workspace||args[4]!==payload)return null;payload=args[0];writes++;return {slug};}
  throw Error("Unexpected SQL");
 }}}}}};
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const item=(n,animeId)=>({id:"90s-"+n,order:n-1,title:NINETIES_CRITERIA[n-1].title,status:"in_progress",anime:[{id:animeId,title:"Anime "+animeId}]});
 const {startDate,...prior}=old;
 const patch={id:challenge.id,name:challenge.name,categories:[{id:"90s-decade-easy",name:"Easy",criteria:[prior,item(8,8)]},{id:"90s-decade-medium",name:"Medium",criteria:[item(9,9)]}]};
 const call=(p=patch,expected=challenge)=>worker.fetch(request({action:"challengePublish",patch:p,expected}),f.env);
 for(const change of [
  p=>p.categories[0].criteria.shift(),
  p=>p.categories[0].criteria[1].title="Invented criterion",
  p=>p.categories[0].criteria[1].order=99,
  p=>p.categories[0].criteria[1].anime[0].id=1,
  p=>p.categories[0].criteria[1].notes="private",
  p=>p.categories[1].name="Other",
  p=>p.categories[0].criteria=Array.from({length:16},(_,i)=>i===0?prior:item(i+1,100+i))
 ]){const invalid=structuredClone(patch);change(invalid);assert.equal((await call(invalid)).status,409);}
 assert.equal(writes,0);
 assert.equal((await call()).status,200);
 const saved=JSON.parse(payload);
 assert.deepEqual(saved.challenges[0].categories[0].criteria,[old,item(8,8)]);
 assert.deepEqual(saved.challenges[0].categories[1],patch.categories[1]);
 assert.deepEqual(saved.challenges[1],original.challenges[1]);assert.deepEqual(saved.feedPosts,original.feedPosts);assert.deepEqual(saved.favorites,original.favorites);
 assert.equal((await call()).status,409);assert.equal(writes,1);
});

test("seasonal publication is owner-only, revision checked, and preserves all other public sections",async()=>{
 const f=fixture(),original={challenges:[{id:"history"}],feedPosts:[{id:"post"}],favorites:[{year:2025}],stacks:[{id:"stack"}]};
 let payload=JSON.stringify(original),writes=0;
 f.env.AWC_DB={prepare(sql){return {bind(...args){return {async first(){
  if(sql.startsWith("SELECT"))return args[0]===slug&&args[1]===workspace?{payload}:null;
  if(sql.startsWith("UPDATE")){if(args[2]!==slug||args[3]!==workspace||args[4]!==payload)return null;payload=args[0];writes++;return {slug};}
  throw Error("Unexpected SQL");
 }}}}}};
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async()=>Response.json({userId:owner,destination,draftEditsEnabled:true})};
 const value={"2027-winter-11":{anime:{id:11,title:"Anime",cover:"",type:"TV",episodes:12,date:"2027-01"},choice:"planning",year:2027,season:"winter"}};
 const send=(v=value,expected=null)=>worker.fetch(request({action:"seasonalPublish",value:v,expected}),f.env);
 assert.equal((await worker.fetch(request({action:"seasonalPublish",value,expected:null},{authorization:""}),f.env)).status,403);
 for(const change of [v=>v["2027-winter-11"].notes="private",v=>v["2027-winter-11"].anime.cover="https://other.example/a",v=>v["2027-winter-11"].anime.id=12,v=>v["2027-winter-11"].choice="invalid"]){const bad=structuredClone(value);change(bad);assert.equal((await send(bad)).status,400);}
 assert.equal(writes,0);
 assert.equal((await send()).status,200);assert.equal(writes,1);
 const after=JSON.parse(payload);assert.deepEqual(after.seasonalPlanner,value);
 for(const key of Object.keys(original))assert.deepEqual(after[key],original[key]);
 assert.equal((await send()).status,200);assert.equal(writes,1);
 const changed=structuredClone(value);changed["2027-winter-11"].choice="considering";
 assert.equal((await send(changed)).status,409);assert.equal(writes,1);
 assert.equal((await send(changed,value)).status,200);assert.equal(writes,2);
 assert.equal((await send({},changed)).status,200);assert.deepEqual(JSON.parse(payload).seasonalPlanner,{});
});

test("custom-domain public bridge keeps verified owner requirement and rejects impostor origins",async()=>{
 const f=fixture(),host="https://yojohan.net";
 f.env.ACCOUNT_AUTH_SERVICE={fetch:async request=>{assert.equal(request.headers.get("Origin"),host);return Response.json({userId:owner,destination,draftEditsEnabled:true});}};
 const response=await worker.fetch(request({action:"check"},{site:host}),f.env);
 assert.equal(response.status,200);assert.equal(response.headers.get("Access-Control-Allow-Origin"),host);
 assert.equal((await worker.fetch(request({action:"check"},{site:host,authorization:""}),f.env)).status,403);
 assert.equal((await worker.fetch(request({action:"check"},{site:"https://yojohan.net.evil.test"}),f.env)).status,403);
 assert.equal(f.writes(),0);
});
