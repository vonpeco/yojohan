// Explicit owner-approved import into the dedicated account destination, never the legacy workspace.
import {openScopedBackup} from "../staging/scoped-backup.mjs";
import {rehearseScopedMigration} from "../staging/migration-rehearsal.mjs";
import {encryptRecord} from "../staging/record-crypto.mjs";
const enc=new TextEncoder();
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x!==null&&typeof x==="object")return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
async function digest(x){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(JSON.stringify(canonical(x))))),b=>b.toString(16).padStart(2,"0")).join("");}
const identity=(collection,id)=>JSON.stringify([collection,id]);

export async function prepareDestinationImport({archive,recoveryCode,reviewedPlanSha256}){
 const opened=await openScopedBackup(recoveryCode,archive);
 const plan=await rehearseScopedMigration(opened);
 if(plan.planSha256!==reviewedPlanSha256)throw Error("Review the exact backup plan first");
 if(plan.conflicts!==0)throw Error("Unresolved migration conflicts");
 const records=plan.records.map(row=>({collection:row.collection,id:row.recordId,payload:row.variants[0].payload,sha256:row.variants[0].sha256}));
 return {planSha256:plan.planSha256,backupSha256:plan.backupSha256,records,archiveOnly:plan.archiveOnly,excluded:plan.excluded,readyForCutover:false};
}
async function scan(client){
 const latest=new Map();let after=0;
 for(let i=0;i<1000;i++){
  const page=await client.changes({after,limit:25});
  if(!page||!Array.isArray(page.changes)||page.changes.length>25||typeof page.hasMore!=="boolean")throw Error("Invalid destination scan");
  let cursor=after;
  for(const row of page.changes){
   if(!Number.isSafeInteger(row.sequence)||row.sequence<=cursor)throw Error("Invalid destination sequence");
   const k=identity(row.collection,row.id),previous=latest.get(k);
   if(!Number.isSafeInteger(row.revision)||row.revision!==1||previous)throw Error("Invalid destination revision");
   latest.set(k,row);cursor=row.sequence;
  }
  if(page.cursor!==cursor||page.hasMore&&page.changes.length!==25)throw Error("Incomplete destination scan");
  if(!page.hasMore)return latest;
  after=cursor;
 }
 throw Error("Destination scan exceeds rehearsal limit");
}
async function verifyExisting(latest,expected){
 for(const [k,row] of latest){
  const wanted=expected.get(k);
  if(!wanted||row.revision!==1||row.deletedAt!==null||await digest(row.payload)!==wanted.sha256)throw Error("Destination differs from reviewed plan; no overwrite allowed");
 }
}

export async function runDestinationImport({archive,recoveryCode,reviewedPlanSha256,client,confirmed,owner,key,expectedCount,onProgress=()=>{}}){
 if(confirmed!==true||!client||typeof client.save!=="function"||typeof client.changes!=="function"||!key)throw Error("Explicit import confirmation required");
 const prepared=await prepareDestinationImport({archive,recoveryCode,reviewedPlanSha256});
 const expected=new Map(prepared.records.map(r=>[identity(r.collection,r.id),r]));
 if(expected.size!==prepared.records.length||!expected.size)throw Error("Invalid import record set");
 if(!Number.isSafeInteger(expectedCount)||expectedCount!==expected.size)throw Error("Reviewed record count changed");
 // Validate encryption and size of every record before the first write.
 for(const row of prepared.records)await encryptRecord(key,owner,row.collection,row.id,row.payload);
 const before=await scan(client);await verifyExisting(before,expected);
 let created=0,reused=before.size;
 const missing=[...expected].filter(([k])=>!before.has(k)).map(([,row])=>row);
 for(let offset=0;offset<missing.length;offset+=8){
  // Bounded concurrency; settle every in-flight write before reporting interruption.
  const results=await Promise.allSettled(missing.slice(offset,offset+8).map(async row=>{
   const result=await client.save(row.collection,row.id,0,row.payload);
   if(result?.ok!==true||result.revision!==1)throw Error("Create conflict");
  }));
  created+=results.filter(x=>x.status==="fulfilled").length;
  if(results.some(x=>x.status==="rejected"))throw Error("Import interrupted; verify destination before retry");
  onProgress({created,reused,total:expected.size});
 }
 const after=await scan(client);await verifyExisting(after,expected);
 if(after.size!==expected.size)throw Error("Incomplete import verification");
 return {created,reused,verifiedRecords:after.size,backupSha256:prepared.backupSha256,planSha256:prepared.planSha256,archiveOnly:prepared.archiveOnly,excluded:prepared.excluded,readyForCutover:false};
}
