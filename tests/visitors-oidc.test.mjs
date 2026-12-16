import test from "node:test";
import assert from "node:assert/strict";
import {verifyVercel} from "../analytics/visitors/oidc.mjs";
import {handleVisitors} from "../analytics/visitors/worker.mjs";
test("verify signed production identity, reject forged or wrong-scope tokens, probe never writes",async()=>{
 const now=new Date("2026-12-16T03:00:00Z"), t=now.getTime()/1000;
 const keys=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
 const jwk=await crypto.subtle.exportKey("jwk",keys.publicKey);
 const fetcher=async url=>{assert.equal(url,"https://oidc.vercel.com/madcapsoru-5271/.well-known/jwks");return Response.json({keys:[{...jwk,kid:"test",alg:"RS256",use:"sig"}]});};
 const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claims={iss:"https://oidc.vercel.com/madcapsoru-5271",aud:"https://vercel.com/madcapsoru-5271",sub:"owner:madcapsoru-5271:project:yojohan:environment:production",owner_id:"team_7HEZyQbiTebUX4YS3mLRkzEW",project_id:"prj_slIr1d1qJoqV32dz9z48gffo2ud0",environment:"production",iat:t-60,nbf:t-60,exp:t+600};
 async function sign(overrides={}){const data=encode({alg:"RS256",kid:"test"})+"."+encode({...claims,...overrides});const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",keys.privateKey,new TextEncoder().encode(data));return "Bearer "+data+"."+Buffer.from(sig).toString("base64url");}
 const valid=await sign();
 assert.equal(await verifyVercel(valid,{fetcher,now}),true);
 for(const bad of [{environment:"preview"},{project_id:"wrong"},{owner_id:"wrong"},{exp:t-1},{aud:"wrong"},{iss:"https://evil.invalid"}])assert.equal(await verifyVercel(await sign(bad),{fetcher,now}),false);
 assert.equal(await verifyVercel(valid.slice(0,valid.lastIndexOf(".")+1)+"aaaa",{fetcher,now}),false);
 const request=new Request("https://example.workers.dev/internal/connection-check",{headers:{Authorization:valid}});
 assert.equal((await handleVisitors(request,{}, {fetcher,now})).status,204);
});
