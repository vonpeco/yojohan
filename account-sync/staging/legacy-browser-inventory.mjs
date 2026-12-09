// Intended for a reviewed owner-only UI on the existing site origin.
// No invocation on import. No browser storage writes, production mutation, or data upload.
import {parseSyncCode} from "../../src/cloudSync.js";
import {localSourceReaders} from "./local-backup-readers.mjs";
import {remoteSourceReaders} from "./remote-backup-readers.mjs";
import {captureStableLegacySources} from "./legacy-preflight.mjs";
import {sealScopedBackup,openScopedBackup} from "./scoped-backup.mjs";
import {inventoryFeedMedia} from "./media-backup.mjs";
import {legacyPrivateReaders} from "./legacy-private-readers.mjs";
const origin="https://vonpeco.github.io",api="https://vonpeco-challenges-sync.madcapsoru.workers.dev",key="awc2027-vonpeco-workspace-v1";
export async function readExistingCheckpoints(indexedDB){
 if(typeof indexedDB?.databases!=="function")throw Error("Cannot verify checkpoint database exists");
 if(!(await indexedDB.databases()).some(x=>x.name==="vonpeco-backup-history"&&x.version===1))throw Error("No verified checkpoint database");
 const db=await new Promise((resolve,reject)=>{
  const request=indexedDB.open("vonpeco-backup-history",1);
  request.onupgradeneeded=()=>{request.transaction.abort();reject(Error("Checkpoint schema changed"));};
  request.onerror=()=>reject(Error("Cannot read checkpoints"));
  request.onblocked=()=>reject(Error("Checkpoint database blocked"));
  request.onsuccess=()=>resolve(request.result);
 });
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction("checkpoints","readonly"),request=tx.objectStore("checkpoints").getAll();
  tx.oncomplete=()=>resolve(request.result.reverse());
  tx.onabort=tx.onerror=()=>reject(Error("Cannot read checkpoints"));
 });}finally{db.close();}
}
async function captureOwnerBrowser({location,storage,indexedDB,slug,includePrivate=false,scopedBackup=false,request=fetch}){
 if(location?.origin!==origin||!location.pathname?.startsWith("/yojohan/"))throw Error("Wrong owner site");
 if(typeof slug!=="string"||!/^[a-z0-9-]{3,48}$/.test(slug))throw Error("Explicit publication slug required");
 const readOwner=()=>parseSyncCode(JSON.parse(storage.getItem(key)??"null")?.syncCode??"");
 const owner=readOwner();
 if(!owner)throw Error("Legacy workspace not available in this browser");
 const syncCode=owner.id+"."+owner.secret;
 const readOnlyRequest=(url,options)=>{
  const u=new URL(url);
  if(u.origin!==api||!["/api/workspace","/api/publication"].includes(u.pathname)||options?.method!=="GET"||options?.body!=null)throw Error("Non-read request blocked");
  return request(u,{method:"GET",cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(15000)});
 };
 const plannerStates=[];
 const captured=await captureStableLegacySources(()=>{
  const pass=plannerStates.push("unconfirmed")-1;
  const now=readOwner();
  if(now?.id!==owner.id||now.secret!==owner.secret)throw Error("Workspace changed");
  const sources=new Map([...localSourceReaders({storage,workspaceId:owner.id,readCheckpoints:()=>readExistingCheckpoints(indexedDB)}),...remoteSourceReaders({api,syncCode,slug,request:readOnlyRequest,archiveAbsentPlanner:scopedBackup,onPlannerState:state=>{plannerStates[pass]=state;}})]);
  if(includePrivate===true){
   const privateRequest=(url,opts)=>{
    const u=new URL(url);
    if(u.href!==api+"/api/backup/interactions"||opts?.method!=="POST"||typeof opts.body!=="string")throw Error("Invalid private read");
    return request(u,opts);
   };
   for(const [source,read] of legacyPrivateReaders({syncCode,slug,request:privateRequest}))sources.set(source,read);
  }
  // Each pass captures once; media references use the exact same bytes as its source inventory.
  const cache=new Map();
  const load=source=>{if(!cache.has(source))cache.set(source,Promise.resolve().then(()=>sources.get(source)()));return cache.get(source);};
  const readers=new Map([...sources.keys()].map(source=>[source,()=>load(source)]));
  readers.set("mediaReferences",async()=>{
   const [local,remote,publications,recovery]=await Promise.all(["workspaceLocal","workspaceCloud","publications","localRecovery"].map(async source=>{
    const data=await load(source);
    if(data.complete!==true)throw Error("Source incomplete");
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(data.bytes));
   }));
   const refs=inventoryFeedMedia({workspaceId:owner.id,local,remote,publications,recovery});
   return {complete:true,recordCount:refs.hosted.length+refs.external.length,bytes:new TextEncoder().encode(JSON.stringify(refs))};
  });
  return readers;
 });
 const now=readOwner();
 if(now?.id!==owner.id||now.secret!==owner.secret)throw Error("Workspace changed");
 const report={...captured.report,plannerCloudState:plannerStates.length===2&&plannerStates.every(s=>s==="not-created")?"not-created":plannerStates.length===2&&plannerStates.every(s=>s==="record-found")?"record-found":"unconfirmed"};
 if(!scopedBackup)return report;
 if(report.stableSources!==15||JSON.stringify(report.unavailableSources)!=='["mediaArchive"]'||report.changedSources.length)throw Error("In-scope sources incomplete or changed");
 const sealed=await sealScopedBackup(captured);
 await openScopedBackup(sealed.recoveryCode,JSON.parse(JSON.stringify(sealed.archive)));
 return sealed;
}
export function inspectOwnerBrowser(options){return captureOwnerBrowser({...options,scopedBackup:false});}
export function prepareOwnerScopedBackup(options){return captureOwnerBrowser({...options,includePrivate:true,scopedBackup:true});}
export {openScopedBackup};

import {rehearseScopedMigration} from "./migration-rehearsal.mjs";
// Only a counts/provenance summary leaves the local rehearsal. Raw variants remain in the encrypted backup.
export async function previewOwnerMigration(recoveryCode,archive){
 const opened=await openScopedBackup(recoveryCode,archive);
 const plan=await rehearseScopedMigration(opened);
 const groups=new Map();
 for(const row of plan.records){
  const g=groups.get(row.collection)??{collection:row.collection,records:0,conflicts:0,singleSource:0};
  g.records++;
  if(row.state==="conflict")g.conflicts++;
  if(new Set(row.variants.flatMap(v=>v.sources)).size===1)g.singleSource++;
  groups.set(row.collection,g);
 }
 return {records:plan.records.length,conflicts:plan.conflicts,groups:[...groups.values()],sources:plan.sources.map(s=>({source:s.source,state:s.state,recordCount:s.recordCount??null})),differences:plan.records.filter(r=>r.state==="conflict").map(r=>({collection:r.collection,recordId:r.recordId,variants:r.variants.map(v=>({sha256:v.sha256,sources:v.sources}))})),archiveOnly:plan.archiveOnly,excluded:plan.excluded,planSha256:plan.planSha256,readyForCutover:false};
}
