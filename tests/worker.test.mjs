import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import worker from "../worker.js";
import stagingWorker from "../cloudflare/worker-staging.js";
import productionWorker from "../cloudflare/worker-production.js";

globalThis.crypto ??= webcrypto;

function makeDB() {
  const rows=new Map();
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              if(sql.startsWith("SELECT"))return rows.get(values[0])??null;
              if(sql.startsWith("INSERT")) {
                const [id,updated_at,iv,ciphertext,auth_key]=values;
                if(rows.has(id))return null;
                const row={id,version:1,updated_at,iv,ciphertext,auth_key};rows.set(id,row);return {version:1};
              }
              if(sql.startsWith("UPDATE")) {
                const [updated_at,iv,ciphertext,id,baseVersion]=values;
                const current=rows.get(id);
                if(!current||current.version!==baseVersion)return null;
                const row={...current,version:current.version+1,updated_at,iv,ciphertext};rows.set(id,row);return {version:row.version};
              }
              throw new Error("Unexpected SQL in test: "+sql);
            }
          };
        }
      };
    }
  };
}
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");}
async function signature(authKey,baseVersion,record) {
  const key=await crypto.subtle.importKey("raw",Uint8Array.from(authKey.match(/.{2}/g),part=>parseInt(part,16)),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const message=new TextEncoder().encode([baseVersion,record.updatedAt,record.iv,record.ciphertext].join("\n"));
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,message)));
}
const id="a".repeat(32);
const origin="https://vonpeco.github.io";
const encrypted={iv:"aWlpaWlpaWlpaWlp",ciphertext:"Y2lwaGVydGV4dA==",updatedAt:"2026-12-02T00:00:00.000Z"};
const authKey="b".repeat(64);
const request=(method,body)=>new Request("https://worker.test/api/workspace?id="+id,{method,headers:{Origin:origin,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});

test("workspace GET returns an empty versioned workspace",async()=>{
  const response=await worker.fetch(request("GET"),{AWC_DB:makeDB()});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{version:0,record:null});
});

test("workspace PUT stores encrypted data and increments the version",async()=>{
  const db=makeDB();
  const response=await worker.fetch(request("PUT",{baseVersion:0,...encrypted,authKey}),{AWC_DB:db});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{version:1,updatedAt:encrypted.updatedAt});
  const read=await worker.fetch(request("GET"),{AWC_DB:db});
  const body=await read.json();
  assert.equal(body.version,1);
  assert.equal(body.record.ciphertext,encrypted.ciphertext);
  assert.equal(body.record.auth_key,undefined);
});

test("workspace PUT requires a valid HMAC for every existing record update",async()=>{
  const db=makeDB();
  await worker.fetch(request("PUT",{baseVersion:0,...encrypted,authKey}),{AWC_DB:db});
  const next={...encrypted,updatedAt:"2026-12-03T00:00:00.000Z",ciphertext:"bmV3LWNpcGhlcnRleHQ="};
  const denied=await worker.fetch(request("PUT",{baseVersion:1,...next,auth:"0".repeat(64)}),{AWC_DB:db});
  assert.equal(denied.status,403);
  const auth=await signature(authKey,1,next);
  const accepted=await worker.fetch(request("PUT",{baseVersion:1,...next,auth}),{AWC_DB:db});
  assert.equal(accepted.status,200);
  assert.equal((await accepted.json()).version,2);
});

test("workspace PUT rejects stale versions with the current record",async()=>{
  const db=makeDB();
  await worker.fetch(request("PUT",{baseVersion:0,...encrypted,authKey}),{AWC_DB:db});
  const stale=await worker.fetch(request("PUT",{baseVersion:0,...encrypted,authKey}),{AWC_DB:db});
  assert.equal(stale.status,409);
  const body=await stale.json();
  assert.equal(body.version,1);
  assert.equal(body.conflict,true);
  assert.equal(body.record.ciphertext,encrypted.ciphertext);
});

test("workspace endpoint validates identifiers and D1 configuration",async()=>{
  const invalid=await worker.fetch(new Request("https://worker.test/api/workspace?id=bad"),{AWC_DB:makeDB()});
  assert.equal(invalid.status,400);
  const missing=await worker.fetch(request("GET"),{});
  assert.equal(missing.status,503);
});


test("MyAnimeList proxy is strictly read-only and only forwards GET requests",async()=>{
  const originalFetch=globalThis.fetch;
  const forwarded=[];
  globalThis.fetch=async(url,init={})=>{
    forwarded.push({url:String(url),method:init.method});
    return new Response(JSON.stringify({data:[]}),{status:200,headers:{"Content-Type":"application/json"}});
  };
  try {
    const read=await worker.fetch(new Request("https://worker.test/api/animelist?user=VonPeco"),{MAL_CLIENT_ID:"test-client-id"});
    assert.equal(read.status,200);
    assert.equal(forwarded.length,1);
    assert.equal(forwarded[0].method,"GET");
    assert.match(forwarded[0].url,/^https:\/\/api\.myanimelist\.net\/v2\/users\/VonPeco\/animelist/);
    assert.equal(new URL(forwarded[0].url).searchParams.get("nsfw"),"true","the MAL proxy must include NSFW entries just like the verified staging Worker");
    for(const path of ["/api/animelist?user=VonPeco","/api/anime/5114","/api/search?q=Gundam"]){
      for(const method of ["POST","PUT","PATCH","DELETE"]){
        const denied=await worker.fetch(new Request("https://worker.test"+path,{method}),{MAL_CLIENT_ID:"test-client-id"});
        assert.equal(denied.status,405,method+" "+path+" must be rejected");
      }
    }
    assert.equal(forwarded.length,1,"write attempts must never be forwarded to MAL");
  } finally { globalThis.fetch=originalFetch; }
});


test("workspace endpoint rejects malformed, oversized and unauthenticated initial writes",async()=>{
  const db=makeDB();
  const malformed=await worker.fetch(request("PUT",{baseVersion:-1,...encrypted,authKey}),{AWC_DB:db});
  assert.equal(malformed.status,400);
  const oversized=await worker.fetch(request("PUT",{baseVersion:0,iv:"a",ciphertext:"x".repeat(1800001),updatedAt:encrypted.updatedAt,authKey}),{AWC_DB:db});
  assert.equal(oversized.status,400);
  const unauthenticated=await worker.fetch(request("PUT",{baseVersion:0,...encrypted}),{AWC_DB:db});
  assert.equal(unauthenticated.status,403);
  const unchanged=await worker.fetch(request("GET"),{AWC_DB:db});
  assert.deepEqual(await unchanged.json(),{version:0,record:null});
});

test("workspace CORS allows only the canonical application origin",async()=>{
  const allowed=await worker.fetch(request("OPTIONS"),{});
  assert.equal(allowed.status,204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"),origin);
  assert.equal(allowed.headers.get("Access-Control-Allow-Methods"),"GET, PUT, OPTIONS");
  const hostile=await worker.fetch(new Request("https://worker.test/api/workspace?id="+id,{
    method:"OPTIONS",headers:{Origin:"https://attacker.example"}
  }),{});
  assert.equal(hostile.headers.get("Access-Control-Allow-Origin"),null,"untrusted origins must not receive CORS access");
  const hostileRead=await worker.fetch(new Request("https://worker.test/api/workspace?id="+id,{
    method:"GET",headers:{Origin:"https://attacker.example"}
  }),{AWC_DB:makeDB()});
  assert.equal(hostileRead.headers.get("Access-Control-Allow-Origin"),null,"untrusted origins must not read workspace data in a browser");
});

test("MAL proxy rejects invalid usernames and unknown routes without upstream requests",async()=>{
  const originalFetch=globalThis.fetch;
  let calls=0;
  globalThis.fetch=async()=>{calls++;return new Response("{}",{status:200});};
  try {
    const invalidUser=await worker.fetch(new Request("https://worker.test/api/animelist?user=bad%20name"),{MAL_CLIENT_ID:"test"});
    assert.equal(invalidUser.status,400);
    const unknown=await worker.fetch(new Request("https://worker.test/api/unknown"),{MAL_CLIENT_ID:"test"});
    assert.equal(unknown.status,404);
    const missingSecret=await worker.fetch(new Request("https://worker.test/api/animelist?user=VonPeco"),{});
    assert.equal(missingSecret.status,500);
    assert.equal(calls,0);
  } finally { globalThis.fetch=originalFetch; }
});


test("staging workspace Worker independently enforces the canonical CORS origin",async()=>{
  const allowed=await stagingWorker.fetch(new Request("https://staging.test/api/workspace?id="+id,{
    method:"OPTIONS",headers:{Origin:origin}
  }),{});
  assert.equal(allowed.status,204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"),origin);

  const hostile=await stagingWorker.fetch(new Request("https://staging.test/api/workspace?id="+id,{
    method:"OPTIONS",headers:{Origin:"https://attacker.example"}
  }),{});
  assert.equal(hostile.status,204);
  assert.equal(hostile.headers.get("Access-Control-Allow-Origin"),null);

  const hostileRead=await stagingWorker.fetch(new Request("https://staging.test/api/workspace?id="+id,{
    method:"GET",headers:{Origin:"https://attacker.example"}
  }),{AWC_DB:makeDB()});
  assert.equal(hostileRead.status,200);
  assert.equal(hostileRead.headers.get("Access-Control-Allow-Origin"),null);
});



test("production workspace Worker allows only the canonical GitHub Pages origin",async()=>{
  const allowed=await productionWorker.fetch(new Request("https://production.test/api/workspace?id="+id,{
    headers:{Origin:"https://vonpeco.github.io"}
  }),{AWC_DB:makeDB()});
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"),"https://vonpeco.github.io");
  const denied=await productionWorker.fetch(new Request("https://production.test/api/workspace?id="+id,{
    headers:{Origin:"https://example.com"}
  }),{AWC_DB:makeDB()});
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"),null);
  const preview=await productionWorker.fetch(new Request("https://production.test/api/workspace?id="+id,{
    headers:{Origin:"https://awc2027vonpeco-preview-abc.vercel.app"}
  }),{AWC_DB:makeDB()});
  assert.equal(preview.headers.get("Access-Control-Allow-Origin"),null);
});

test("staging Worker independently enforces encrypted versioned writes",async()=>{
  const db=makeDB();
  const create=await stagingWorker.fetch(request("PUT",{baseVersion:0,...encrypted,authKey}),{AWC_DB:db});
  assert.equal(create.status,200);
  assert.equal((await create.json()).version,1);

  const read=await stagingWorker.fetch(request("GET"),{AWC_DB:db});
  const remote=await read.json();
  assert.equal(remote.version,1);
  assert.equal(remote.record.ciphertext,encrypted.ciphertext);
  assert.equal(remote.record.auth_key,undefined);

  const next={...encrypted,updatedAt:"2026-12-03T00:00:00.000Z",ciphertext:"bmV3LXN0YWdpbmctY2lwaGVydGV4dA=="};
  const denied=await stagingWorker.fetch(request("PUT",{baseVersion:1,...next,auth:"0".repeat(64)}),{AWC_DB:db});
  assert.equal(denied.status,403);

  const auth=await signature(authKey,1,next);
  const accepted=await stagingWorker.fetch(request("PUT",{baseVersion:1,...next,auth}),{AWC_DB:db});
  assert.equal(accepted.status,200);
  assert.equal((await accepted.json()).version,2);

  const stale=await stagingWorker.fetch(request("PUT",{baseVersion:1,...next,auth}),{AWC_DB:db});
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).version,2);

  const deletion=await stagingWorker.fetch(new Request("https://worker.test/api/workspace?id="+id,{
    method:"DELETE",headers:{Origin:origin}
  }),{AWC_DB:db});
  assert.equal(deletion.status,405);
});


test("MAL and staging Workers allow the canonical app and protected Vercel preview origins only",async()=>{
  const previewOrigin="https://awc2027vonpeco-preview-git-feature-react-b64334-madcapsoru-5271.vercel.app";
  for(const candidate of [worker,stagingWorker]){
    for(const allowedOrigin of [origin,previewOrigin]){
      const response=await candidate.fetch(new Request("https://worker.test/api/workspace?id="+id,{
        method:"OPTIONS",headers:{Origin:allowedOrigin}
      }),{});
      assert.equal(response.status,204);
      assert.equal(response.headers.get("Access-Control-Allow-Origin"),allowedOrigin);
    }
    const hostile=await candidate.fetch(new Request("https://worker.test/api/workspace?id="+id,{
      method:"OPTIONS",headers:{Origin:"https://attacker.example"}
    }),{});
    assert.equal(hostile.headers.get("Access-Control-Allow-Origin"),null);
  }
});

for (const [name, publicationWorker] of [["production", productionWorker], ["staging", stagingWorker]]) {
  test(name + " public feed verifies ownership and appends without replacing the snapshot", async () => {
    const slug = "vonpeco-challenges";
    const challenges = [{id:"challenge-2025"}];
    let snapshot = JSON.stringify({challenges, feedPosts:[{id:"existing"}]});
    const db = {
      prepare(sql) {
        return {bind(...args) {
          return {async first() {
            if (sql.startsWith("SELECT auth_key")) return args[0] === id ? {auth_key:authKey} : null;
            if (sql.startsWith("SELECT payload")) return args[0] === slug && args[1] === id ? {payload:snapshot} : null;
            assert.match(sql, /^UPDATE awc_publications/);
            const [next, , target, owner, previous] = args;
            if (target !== slug || owner !== id || previous !== snapshot) return null;
            snapshot = next;
            return {slug};
          }};
        }};
      },
    };
    async function send(payload, {target = slug, key = authKey} = {}) {
      const updatedAt = new Date().toISOString();
      const auth = await signature(key, 0, {updatedAt, iv:"feed:" + target, ciphertext:JSON.stringify(payload)});
      return publicationWorker.fetch(new Request("https://worker.test/api/publication?id=" + id, {
        method:"POST", headers:{Origin:origin, "Content-Type":"application/json"},
        body:JSON.stringify({slug:target, updatedAt, payload, auth}),
      }), {AWC_DB:db,ACCOUNT_PUBLIC_WORKSPACE:id});
    }
    const verify = {action:"verify"};
    assert.equal((await send(verify, {key:"c".repeat(64)})).status, 403);
    assert.equal((await send(verify, {target:"another-feed"})).status, 403);
    assert.equal((await send(verify)).status, 200);

    const post = {id:crypto.randomUUID(), text:"Nuevo episodio", createdAt:new Date().toISOString(), spoiler:false};
    assert.equal((await send({action:"publish", post:{...post, draft:true}})).status, 400);
    assert.equal((await send({action:"publish", post:{...post, visibility:"private"}})).status, 400);
    const second = {...post, id:crypto.randomUUID(), text:"Otra publicación"};
    const responses = await Promise.all([post, second].map(item => send({action:"publish", post:item})));
    assert.deepEqual(responses.map(response => response.status), [200, 200]);
    assert.equal((await send({action:"publish", post})).status, 200);
    const publication = JSON.parse(snapshot);
    assert.deepEqual(publication.challenges, challenges);
    assert.deepEqual(new Set(publication.feedPosts.map(item => item.id)), new Set(["existing", post.id, second.id]));
    assert.equal(publication.feedPosts.length, 3);
  });
}

test("production denies new workspaces, including a configured ID, while preserving existing signed updates",async()=>{
  const db=makeDB();
  const env={AWC_DB:db,ACCOUNT_PUBLIC_WORKSPACE:id};
  const create=()=>request("PUT",{baseVersion:0,...encrypted,authKey});
  assert.equal((await productionWorker.fetch(create(),env)).status,403);
  assert.deepEqual(await (await productionWorker.fetch(request("GET"),env)).json(),{version:0,record:null});
  const missing=await productionWorker.fetch(request("PUT",{baseVersion:1,...encrypted,auth:"0".repeat(64)}),env);
  assert.equal(missing.status,409);
  assert.deepEqual(await missing.json(),{conflict:true,version:0,record:null});
  // Seed through the database fixture (administrative provisioning), not the public route.
  await db.prepare("INSERT INTO awc_workspaces").bind(id,encrypted.updatedAt,encrypted.iv,encrypted.ciphertext,authKey).first();
  const next={...encrypted,ciphertext:"bmV3LWNpcGhlcnRleHQ="};
  assert.equal((await productionWorker.fetch(request("PUT",{baseVersion:1,...next,auth:"0".repeat(64)}),env)).status,403);
  const auth=await signature(authKey,1,next);
  assert.equal((await productionWorker.fetch(request("PUT",{baseVersion:1,...next,auth}),env)).status,200);
  const stale=await productionWorker.fetch(request("PUT",{baseVersion:1,...next,auth}),env);
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).version,2);
  assert.equal((await (await productionWorker.fetch(request("GET"),env)).json()).record.auth_key,undefined);
});

test("production rejects valid signatures for an unlisted publication workspace",async()=>{
  const db={prepare(){throw new Error("Unlisted requests must not access D1");}};
  const env={AWC_DB:db,ACCOUNT_PUBLIC_WORKSPACE:"b".repeat(32),ACCOUNT_PUBLIC_STACKS_WORKSPACE:"c".repeat(32)};
  const payload={action:"verify"}, slug="sample-feed", updatedAt=new Date().toISOString();
  const auth=await signature(authKey,0,{updatedAt,iv:"feed:"+slug,ciphertext:JSON.stringify(payload)});
  const response=await productionWorker.fetch(new Request("https://worker.test/api/publication?id="+id,{method:"POST",headers:{Origin:origin},body:JSON.stringify({slug,updatedAt,payload,auth})}),env);
  assert.equal(response.status,403);
  const publication={challenges:[]};
  const snapshotAuth=await signature(authKey,0,{updatedAt,iv:slug,ciphertext:JSON.stringify(publication)});
  const put=await productionWorker.fetch(new Request("https://worker.test/api/publication?id="+id,{method:"PUT",headers:{Origin:origin},body:JSON.stringify({slug,updatedAt,publication,auth:snapshotAuth})}),env);
  assert.equal(put.status,403);
});

test("production permits a configured stacks workspace only with its existing valid signature",async()=>{
  const slug="test-stacks", publication={challenges:[],stacks:[]};
  const updatedAt=new Date().toISOString();
  const db={prepare(sql){return {bind(...args){return {async first(){
    if(sql.startsWith("SELECT auth_key"))return args[0]===id?{auth_key:authKey}:null;
    assert.match(sql,/^INSERT INTO awc_publications/);
    assert.equal(args[1],id);
    return {slug};
  }}}}}};
  const env={AWC_DB:db,ACCOUNT_PUBLIC_WORKSPACE:"c".repeat(32),ACCOUNT_PUBLIC_STACKS_WORKSPACE:id};
  const auth=await signature(authKey,0,{updatedAt,iv:slug,ciphertext:JSON.stringify(publication)});
  const send=auth=>productionWorker.fetch(new Request("https://worker.test/api/publication?id="+id,{method:"PUT",headers:{Origin:origin},body:JSON.stringify({slug,updatedAt,publication,auth})}),env);
  assert.equal((await send("0".repeat(64))).status,403);
  assert.equal((await send(auth)).status,200);
});
