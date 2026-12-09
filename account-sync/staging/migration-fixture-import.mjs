// Import rehearsal for disposable synthetic accounts only. Never wire to the legacy
// workspace or a production account. No updates, deletes, restores or publication.
import {rehearseMigration} from "./migration-rehearsal.mjs";
import {auditArchivedSources} from "./migration-archive-audit.mjs";
const enc=new TextEncoder();
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(x!==null&&typeof x==="object")return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
async function digest(x){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(JSON.stringify(canonical(x))))),b=>b.toString(16).padStart(2,"0")).join("");}
const identity=(collection,id)=>JSON.stringify([collection,id]);
export async function prepareFixtureImport(backup,{reviewedPlanSha256,choices=new Map()}={}){
 const plan=await rehearseMigration(backup),audit=await auditArchivedSources(backup);
 if(reviewedPlanSha256!==plan.planSha256||!(choices instanceof Map))throw Error("Review the current migration plan first");
 const expected=new Set(),records=[];
 for(const row of plan.records){
  const k=identity(row.collection,row.recordId);
  if(row.state==="conflict")expected.add(k);
  const variant=row.state==="conflict"?row.variants.find(v=>v.sha256===choices.get(k)):row.variants[0];
  if(!variant)throw Error("Unresolved migration conflict");
  records.push({collection:row.collection,id:row.recordId,payload:variant.payload,sha256:variant.sha256});
 }
 if([...choices.keys()].some(k=>!expected.has(k)))throw Error("Unexpected migration choice");
 return {planSha256:plan.planSha256,backupSha256:plan.backupSha256,records,audit};
}
async function scan(client){
 const latest=new Map();let after=0;
 for(let i=0;i<1000;i++){
  const page=await client.changes({after,limit:25});
  if(!page||!Array.isArray(page.changes)||page.changes.length>25||typeof page.hasMore!=="boolean")throw Error("Invalid fixture scan");
  let cursor=after;
  for(const row of page.changes){
   if(!Number.isSafeInteger(row.sequence)||row.sequence<=cursor)throw Error("Invalid fixture sequence");
   const k=identity(row.collection,row.id),previous=latest.get(k);
   if(!Number.isSafeInteger(row.revision)||row.revision<1||previous&&row.revision<=previous.revision)throw Error("Invalid fixture revision");
   latest.set(k,row);cursor=row.sequence;
  }
  if(page.cursor!==cursor||page.hasMore&&page.changes.length!==25)throw Error("Incomplete fixture scan");
  if(!page.hasMore)return latest;
  after=cursor;
 }
 throw Error("Fixture scan exceeds rehearsal limit");
}
async function verifyExisting(latest,expected){
 for(const [k,row] of latest){
  const wanted=expected.get(k);
  if(!wanted||row.revision!==1||row.deletedAt!==null||await digest(row.payload)!==wanted.sha256)throw Error("Destination differs from reviewed plan; no overwrite allowed");
 }
}
export async function runFixtureImport({backup,reviewedPlanSha256,choices,client,fixtureOnly}){
 if(fixtureOnly!==true||!client||typeof client.save!=="function"||typeof client.changes!=="function")throw Error("Disposable fixture required");
 const prepared=await prepareFixtureImport(backup,{reviewedPlanSha256,choices});
 const expected=new Map(prepared.records.map(r=>[identity(r.collection,r.id),r]));
 const before=await scan(client);await verifyExisting(before,expected);
 let created=0,reused=0;
 for(const [k,row] of expected){
  if(before.has(k)){reused++;continue;}
  // Revision zero is create-only. A concurrent write cannot be replaced.
  const result=await client.save(row.collection,row.id,0,row.payload);
  if(result?.ok!==true||result.revision!==1)throw Error("Import interrupted; recheck fixture before retry");
  created++;
 }
 const after=await scan(client);await verifyExisting(after,expected);
 if(after.size!==expected.size)throw Error("Incomplete import verification");
 return {created,reused,verifiedRecords:after.size,backupSha256:prepared.backupSha256,planSha256:prepared.planSha256,archiveAudit:prepared.audit,readyForCutover:false};
}
