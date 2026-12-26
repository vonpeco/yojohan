import assert from "node:assert/strict";
import {createHash,createHmac} from "node:crypto";
import test from "node:test";
import production from "../cloudflare/worker-production.js";
import staging from "../cloudflare/worker-staging.js";
import {publicFeed,isFeedPost} from "../src/animeFeed.js";

const origin = "https://vonpeco.github.io";
const workspace = "a".repeat(32);
const other = "b".repeat(32);
const key = "c".repeat(64);
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9yoAAAAASUVORK5CYII=";
const post = {
  id:"sample",text:"",createdAt:"2026-01-01T00:00:00Z",spoiler:true,visibility:"public",
  media:{kind:"cloudinary",mediaId:"feed/"+workspace+"/1d291448-1362-49ca-87b5-62442da632cf",format:"png"}
};

function fixture() {
  const seen = new Set();
  const publication = {workspace_id:workspace,payload:JSON.stringify({feedPosts:[post]})};
  const env = {
    ACCOUNT_PUBLIC_WORKSPACE:workspace,
    CLOUDINARY_CLOUD_NAME:"test-cloud",CLOUDINARY_API_KEY:"test-api-key",CLOUDINARY_API_SECRET:"test-only-secret",
    AWC_DB:{prepare(sql){
      return {bind(...args){
        return {
          async run(){assert.match(sql,/^DELETE FROM feed_media_uploads/);},
          async first(){
            if(sql.includes("FROM awc_workspaces")) return args[0]===workspace?{auth_key:key}:null;
            if(sql.includes("FROM awc_publications")) return args[0]==="sample-feed"?publication:null;
            assert.match(sql,/^INSERT INTO feed_media_uploads/);
            const nonce=args[1];
            if(seen.has(nonce)||seen.size>=20)return null;
            seen.add(nonce);
            return {nonce};
          }
        };
      }};
    }}
  };
  return {env,publication};
}

function signedRequest(payload, {id=workspace,updatedAt=new Date().toISOString(),requestOrigin=origin}={}) {
  const auth=createHmac("sha256",Buffer.from(key,"hex"))
    .update([0,updatedAt,"media:"+id,JSON.stringify(payload)].join("\n")).digest("hex");
  return new Request("https://worker.test/api/media?id="+id,{
    method:"POST",headers:{Origin:requestOrigin,"Content-Type":"application/json"},
    body:JSON.stringify({...payload,updatedAt,auth})
  });
}

function confirmSignature(params) {
  const actual=params.get("signature");
  const sorted=[...params.keys()].filter(key=>!["file","api_key","signature"].includes(key)).sort();
  const signed=sorted.map(key=>key+"="+params.get(key)).join("&")+"test-only-secret";
  assert.equal(actual,createHash("sha256").update(signed).digest("hex"));
}

test("managed image references survive backups and only public posts appear in the snapshot",()=>{
  assert.equal(isFeedPost(post),true);
  assert.equal(isFeedPost({...post,media:{...post.media,format:"svg"}}),false);
  const [published]=publicFeed([{...post,media:{...post.media,signature:"omit"}},{...post,draft:true},{...post,visibility:"private"}]);
  assert.deepEqual(published.media,post.media);
  assert.equal(publicFeed([{...post,draft:true}]).length,0);
});

test("managed galleries preserve up to four distinct images in public snapshots",()=>{
  const extra={...post.media,mediaId:post.media.mediaId.replace("1d291448","2d291448")};
  const grouped={...post,cloudGallery:[{...extra,signature:"omit"}]};
  assert.equal(isFeedPost(grouped),true);
  assert.deepEqual(publicFeed([grouped])[0].cloudGallery,[extra]);
  assert.equal(isFeedPost({...post,cloudGallery:[post.media]}),false);
  assert.equal(isFeedPost({...post,cloudGallery:Array(4).fill(extra)}),false);
});

for(const [name,worker] of [["production",production],["staging",staging]]) {
  test(name+" rejects unauthorized, replayed, malformed and over-quota uploads",async t=>{
    const {env}=fixture();
    let upstream=0;
    t.mock.method(globalThis,"fetch",async (url,options)=>{
      upstream++;
      assert.equal(url,"https://api.cloudinary.com/v1_1/test-cloud/image/upload");
      assert.equal(options.redirect,"manual");
      const form=options.body;
      confirmSignature(form);
      assert.equal(form.get("type"),"authenticated");
      assert.equal(form.get("overwrite"),"false");
      assert.equal(await form.get("file").arrayBuffer().then(b=>Buffer.from(b).toString("base64")),png);
      return Response.json({type:"authenticated",resource_type:"image",public_id:form.get("public_id"),format:"png",secure_url:"https://provider.test/private"});
    });
    const payload={action:"upload",data:png,nonce:"d".repeat(32)};
    assert.equal((await worker.fetch(signedRequest(payload,{id:other}),env)).status,403);
    assert.equal((await worker.fetch(signedRequest(payload,{requestOrigin:"https://other.example"}),env)).status,403);
    assert.equal((await worker.fetch(signedRequest(payload,{updatedAt:"2000-01-01T00:00:00Z"}),env)).status,403);
    const body=await signedRequest(payload).json();
    const tampered=new Request("https://worker.test/api/media?id="+workspace,{
      method:"POST",headers:{Origin:origin},body:JSON.stringify({...body,data:png.slice(4)})
    });
    assert.equal((await worker.fetch(tampered,env)).status,403);
    assert.equal((await worker.fetch(signedRequest({...payload,data:btoa("<svg/>")}),env)).status,400);
    const tooLarge=new Request("https://worker.test/api/media?id="+workspace,{method:"POST",headers:{Origin:origin},body:"x".repeat(7000001)});
    assert.equal((await worker.fetch(tooLarge,env)).status,413);
    assert.equal(upstream,0);
    const pair=await Promise.all([worker.fetch(signedRequest(payload),env),worker.fetch(signedRequest(payload),env)]);
    assert.deepEqual(pair.map(r=>r.status).sort(),[201,429]);
    const uploaded=await pair.find(r=>r.ok).json();
    assert.deepEqual(Object.keys(uploaded).sort(),["format","kind","mediaId"]);
    for(let i=0;i<20;i++){
      const attempt=await worker.fetch(signedRequest({...payload,nonce:i.toString(16).padStart(32,"0")}),env);
      assert.equal(attempt.status,i===19?429:201);
    }
    assert.equal(upstream,20);
  });

  test(name+" proxies images only to the owner or from the current public post", async t=>{
    const {env,publication}=fixture();
    let upstream=0;
    t.mock.method(globalThis,"fetch",async (url,options)=>{
      upstream++;
      const download=new URL(url);
      assert.equal(download.origin,"https://api.cloudinary.com");
      assert.equal(download.pathname,"/v1_1/test-cloud/image/download");
      assert.ok([post.media.mediaId,post.media.mediaId.replace("1d291448","2d291448")].includes(download.searchParams.get("public_id")));
      assert.equal(download.searchParams.get("type"),"authenticated");
      assert.match(download.searchParams.get("timestamp"),/^\d{10}$/);
      assert.equal(options.redirect,"manual");
      confirmSignature(download.searchParams);
      return new Response(Buffer.from(png,"base64"),{headers:{"Content-Type":"image/png"}});
    });
    const imageUrl=new URL("https://worker.test/api/media");
    imageUrl.search=new URLSearchParams({slug:"sample-feed",post:post.id,media:post.media.mediaId}).toString();
    const get=()=>worker.fetch(new Request(imageUrl),env);
    assert.equal((await worker.fetch(signedRequest({action:"read",data:{...post.media,mediaId:post.media.mediaId.replace(workspace,other)}}),env)).status,404);
    assert.equal((await worker.fetch(signedRequest({action:"read",data:post.media},{id:other}),env)).status,403);
    publication.payload=JSON.stringify({feedPosts:[{...post,draft:true}]});
    assert.equal((await get()).status,404);
    publication.payload=JSON.stringify({feedPosts:[{...post,visibility:"private"}]});
    assert.equal((await get()).status,404);
    publication.payload=JSON.stringify({feedPosts:[post]});
    publication.workspace_id=other;
    assert.equal((await get()).status,404);
    assert.equal(upstream,0);
    publication.workspace_id=workspace;
    for(const response of [await get(),await worker.fetch(signedRequest({action:"read",data:post.media}),env)]){
      assert.equal(response.status,200);
      assert.equal(response.headers.get("Cache-Control"),"no-store");
      assert.equal(response.headers.get("X-Content-Type-Options"),"nosniff");
      assert.equal(response.headers.get("Location"),null);
      assert.equal(Buffer.from(await response.arrayBuffer()).toString("base64"),png);
    }
    publication.payload=JSON.stringify({feedPosts:[{...post,media:undefined}]});
    assert.equal((await get()).status,404);
    assert.equal(upstream,2);
    const extra={...post.media,mediaId:post.media.mediaId.replace("1d291448","2d291448")};
    publication.payload=JSON.stringify({feedPosts:[{...post,cloudGallery:[extra]}]});
    imageUrl.searchParams.set("media",extra.mediaId);
    assert.equal((await get()).status,200);
    publication.payload=JSON.stringify({feedPosts:[{...post,cloudGallery:[extra],draft:true}]});
    assert.equal((await get()).status,404);
    publication.payload=JSON.stringify({feedPosts:[post]});
    assert.equal((await get()).status,404);
    assert.equal(upstream,3);
  });
}

test("production rejects signed media from an existing non-owner workspace before reaching Cloudinary",async t=>{
  const {env}=fixture();
  let databaseCalls=0,upstream=0;
  const prepare=env.AWC_DB.prepare;
  env.AWC_DB.prepare=sql=>{
    databaseCalls++;
    if(sql.includes("FROM awc_workspaces"))return {bind:()=>({first:async()=>({auth_key:key})})};
    return prepare(sql);
  };
  t.mock.method(globalThis,"fetch",async()=>{upstream++;throw new Error("Unexpected upstream");});
  const payload={action:"upload",data:png,nonce:"d".repeat(32)};
  assert.equal((await production.fetch(signedRequest(payload,{id:other}),env)).status,403);
  assert.equal((await production.fetch(signedRequest({action:"read",data:post.media},{id:other}),env)).status,403);
  assert.equal(databaseCalls,0);
  assert.equal(upstream,0);
  // A missing allowlist fails closed, even for a valid signature.
  delete env.ACCOUNT_PUBLIC_WORKSPACE;
  assert.equal((await production.fetch(signedRequest(payload),env)).status,403);
  assert.equal(upstream,0);
});
