// Isolated migration manifest prototype. No network, storage writes or real-data export.
// Each source is an opaque encrypted artifact (or independently encrypted media archive).
// Integrity checks do not certify the correctness or completeness of the underlying export.
export const requiredSources=Object.freeze([
 "workspaceLocal","workspaceCloud","stacksLocal","stacksCloud","plannerLocal","plannerCloud",
 "publications","askQuestions","askSettings","feedLikes","feedComments","feedCommentSettings",
 "mediaReferences","mediaArchive","localRecovery","browserPreferences"
]);
const allowed=new Set(requiredSources);
const enc=new TextEncoder();
function validCount(n){return Number.isSafeInteger(n)&&n>=0;}
function checkSource(source){if(!allowed.has(source))throw Error("Unknown backup source");}
async function digest(data){
 if(!(data instanceof Uint8Array))throw Error("Backup artifact must be bytes");
 const hash=await crypto.subtle.digest("SHA-256",data);
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function describeArtifact(source,artifact,recordCount){
 checkSource(source);
 if(!validCount(recordCount)||!(artifact instanceof Uint8Array)||!artifact.length)throw Error("Invalid artifact or record count");
 return {source,state:"captured",recordCount,byteLength:artifact.length,sha256:await digest(artifact)};
}
export function unavailableSource(source){checkSource(source);return {source,state:"unavailable"};}
function normalized(entries){
 if(!Array.isArray(entries))throw Error("Invalid backup inventory");
 const bySource=new Map();
 for(const item of entries){
  if(!item||typeof item!=="object"||Array.isArray(item))throw Error("Invalid inventory entry");
  checkSource(item.source);
  if(bySource.has(item.source))throw Error("Duplicate backup source");
  if(item.state==="unavailable"){
   if(Object.keys(item).sort().join(",")!=="source,state")throw Error("Invalid unavailable entry");
   bySource.set(item.source,{source:item.source,state:"unavailable"});
  }else if(item.state==="captured"){
   if(Object.keys(item).sort().join(",")!=="byteLength,recordCount,sha256,source,state"||!validCount(item.recordCount)||!validCount(item.byteLength)||item.byteLength===0||typeof item.sha256!=="string"||!/^[0-9a-f]{64}$/.test(item.sha256))throw Error("Invalid captured entry");
   bySource.set(item.source,{source:item.source,state:item.state,recordCount:item.recordCount,byteLength:item.byteLength,sha256:item.sha256});
  }else throw Error("Invalid backup state");
 }
 return requiredSources.map(source=>bySource.get(source)??unavailableSource(source));
}
export async function buildManifest(entries){
 const sources=normalized(entries);
 const missing=sources.filter(x=>x.state!=="captured").map(x=>x.source);
 const body={format:"yojohan-backup-inventory",version:1,sources};
 return {...body,sha256:await digest(enc.encode(JSON.stringify(body))),missing};
}
export async function verifyArtifacts(manifest,artifacts){
 if(!manifest||manifest.format!=="yojohan-backup-inventory"||manifest.version!==1||!(artifacts instanceof Map))throw Error("Invalid manifest or artifacts");
 const rebuilt=await buildManifest(manifest.sources);
 if(manifest.sha256!==rebuilt.sha256||JSON.stringify(manifest.missing)!==JSON.stringify(rebuilt.missing))throw Error("Manifest integrity check failed");
 const invalid=[];
 for(const entry of rebuilt.sources){
  if(entry.state!=="captured")continue;
  const data=artifacts.get(entry.source);
  if(!(data instanceof Uint8Array)||data.length!==entry.byteLength||await digest(data)!==entry.sha256)invalid.push(entry.source);
 }
 const unexpected=[...artifacts.keys()].filter(key=>!rebuilt.sources.some(entry=>entry.source===key&&entry.state==="captured"));
 return {artifactsVerified:!invalid.length&&!unexpected.length&&!rebuilt.missing.length,missing:rebuilt.missing,invalid,unexpected};
}
