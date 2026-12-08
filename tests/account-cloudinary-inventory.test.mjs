import test from "node:test";
import assert from "node:assert/strict";
import {listHostedFixtureAssets} from "../account-sync/staging/cloudinary-inventory.mjs";
const id="a".repeat(32);
const env={ACCOUNT_ENV:"staging",ACCOUNT_MEDIA_FIXTURES_ENABLED:"true",CLOUDINARY_FIXTURE_CLOUD_NAME:"fixture",CLOUDINARY_FIXTURE_API_KEY:"fake-key",CLOUDINARY_FIXTURE_API_SECRET:"fake-secret"};
const asset=n=>({public_id:"feed/"+id+"/00000000-0000-4000-8000-"+String(n).padStart(12,"0"),asset_id:"asset-"+n,format:"png",type:"authenticated",resource_type:"image"});
test("lists all pages of owner-scoped authenticated images with no writes",async()=>{
 let requests=0;
 const result=await listHostedFixtureAssets(env,id,async(u,opts)=>{
  requests++;assert.equal(u.origin,"https://api.cloudinary.com");assert.equal(u.pathname,"/v1_1/fixture/resources/image/authenticated");assert.equal(u.searchParams.get("prefix"),"feed/"+id+"/");assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Basic "+btoa("fake-key:fake-secret"));
  return Response.json(requests===1?{resources:[asset(2)],next_cursor:"next"}:{resources:[asset(1)]});
 });
 assert.equal(requests,2);assert.equal(result.complete,true);assert.deepEqual(result.assets.map(a=>a.mediaId),[asset(1).public_id,asset(2).public_id]);assert.ok(!JSON.stringify(result).includes("fake-secret"));
});
test("disabled, foreign, duplicate and malformed inventory fails closed",async()=>{
 await assert.rejects(listHostedFixtureAssets({...env,ACCOUNT_ENV:"production"},id,()=>{throw Error("must not fetch");}),/disabled/);
 const read=resources=>async()=>Response.json({resources});
 await assert.rejects(listHostedFixtureAssets(env,id,read([{...asset(1),public_id:asset(1).public_id.replace(id,"b".repeat(32))}])),/Unexpected/);
 await assert.rejects(listHostedFixtureAssets(env,id,read([asset(1),asset(1)])),/duplicate/);
 await assert.rejects(listHostedFixtureAssets(env,id,read([{...asset(1),type:"upload"}])),/Unexpected/);
 await assert.rejects(listHostedFixtureAssets(env,id,async()=>new Response(null,{status:429})),/unavailable/);
 let n=0;await assert.rejects(listHostedFixtureAssets(env,id,async()=>Response.json({resources:[asset(++n)],next_cursor:"loop"})),/cursor/);
});
test("empty inventory is only accepted from an explicitly successful response",async()=>{
 assert.deepEqual(await listHostedFixtureAssets(env,id,async()=>Response.json({resources:[]})),{complete:true,assets:[]});
 await assert.rejects(listHostedFixtureAssets(env,id,async()=>Response.json({})),/Invalid/);
});
