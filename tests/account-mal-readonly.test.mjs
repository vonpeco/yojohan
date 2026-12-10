import test from "node:test";
import assert from "node:assert/strict";
import {loadMalCatalog} from "../account-sync/destination/mal-readonly.mjs";
import {buildAnimeCatalog} from "../account-sync/destination/anime-catalog.mjs";
const row=id=>({node:{id,title:"Anime "+id}});
const response=data=>({ok:true,json:async()=>data});
test("MAL reader only uses fixed GET endpoint without credentials and never follows paging URLs",async()=>{
 const calls=[],controller=new AbortController();
 const entries=await loadMalCatalog({signal:controller.signal,fetcher:async(url,opts)=>{
  calls.push({url,opts});return response(calls.length===1?{data:[row(1),row(2)],paging:{next:"https://untrusted.example/?token=secret"}}:{data:[row(3)]});
 }});
 assert.deepEqual(entries.map(e=>e.node.id),[1,2,3]);
 assert.deepEqual(calls.map(c=>c.url),["https://mal-awc2027.madcapsoru.workers.dev/api/animelist?user=VonPeco&offset=0","https://mal-awc2027.madcapsoru.workers.dev/api/animelist?user=VonPeco&offset=2"]);
 for(const {opts} of calls)assert.deepEqual(opts,{method:"GET",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal});
});
test("MAL reader rejects incomplete, repeated, malformed and failed responses",async()=>{
 for(const data of [{data:[row(1),row(1)]},{data:[],paging:{next:true}},{data:[{node:{id:1,title:""}}]},{data:null}]){
  await assert.rejects(loadMalCatalog({fetcher:async()=>response(data)}));
 }
 await assert.rejects(loadMalCatalog({fetcher:async()=>({ok:false})}),/no disponible/);
 let page=0;await assert.rejects(loadMalCatalog({fetcher:async()=>response({data:[row(++page)],paging:{next:true}})}),/Límite/);
});
test("session MAL entries enrich catalog without mutating imported projection",()=>{
 const p={workspace:{externalEntries:[{node:{id:1,title:"Old"}}],seasonalPlanner:{}},sections:{stacks:[]}},before=structuredClone(p);
 const catalog=buildAnimeCatalog(p,[{node:{id:1,title:"New"}},row(2)]);
 assert.deepEqual(catalog.map(a=>[a.id,a.title]),[[1,"New"],[2,"Anime 2"]]);assert.deepEqual(p,before);
});
