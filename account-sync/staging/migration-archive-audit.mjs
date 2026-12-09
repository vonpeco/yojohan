// Read-only audit of the three archive-only migration sources.
// Recompute media references from the captured snapshots, not live services.
// No upload, restore, migration, publication or legacy mutation is performed.
import {verifyArtifacts} from "./backup-manifest.mjs";
import {inventoryFeedMedia} from "./media-backup.mjs";
const dec=new TextDecoder("utf-8",{fatal:true});
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).sort().join(",")===[...keys].sort().join(",");
function canonical(x){if(Array.isArray(x))return x.map(canonical);if(obj(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
function same(a,b){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
function magic(bytes,format){
 const ascii=(a,b)=>String.fromCharCode(...bytes.subarray(a,b));
 if(format==="jpg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(format==="png")return bytes[0]===137&&ascii(1,8)==="PNG\r\n\x1a\n";
 if(format==="gif")return ["GIF87a","GIF89a"].includes(ascii(0,6));
 return format==="webp"&&ascii(0,4)==="RIFF"&&ascii(8,12)==="WEBP";
}
async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");}
function checkpointWorkspace(value){
 const arrays=["categories","missions","challenges","criteriaPacks","feedPosts","externalEntries","cachedEntries","ruleTemplates","activityLog","profiles","commands"];
 const maps=["favorites","dateOverrides"],settings=["activeChallengeId","activeProfileId"];
 if(!obj(value)||!["categories","missions","challenges","feedPosts"].every(k=>Array.isArray(value[k]))||Object.keys(value).some(k=>![...arrays,...maps,...settings].includes(k)))throw Error("Invalid historical workspace");
 for(const [k,v] of Object.entries(value)){
  if(arrays.includes(k)&&!Array.isArray(v)||maps.includes(k)&&!obj(v)||settings.includes(k)&&typeof v!=="string")throw Error("Invalid historical workspace field");
 }
}
export async function auditArchivedSources({manifest,artifacts,workspaceId}){
 if(typeof workspaceId!=="string"||!/^[a-f0-9]{32}$/.test(workspaceId))throw Error("Verified legacy workspace ID required");
 if(!(await verifyArtifacts(manifest,artifacts)).artifactsVerified)throw Error("Complete verified backup required");
 const read=s=>JSON.parse(dec.decode(artifacts.get(s))),count=s=>manifest.sources.find(x=>x.source===s).recordCount;
 const recovery=read("localRecovery");
 if(!exact(recovery,["checkpoints","recovery"])||!Array.isArray(recovery.checkpoints)||recovery.checkpoints.length+(recovery.recovery===null?0:1)!==count("localRecovery"))throw Error("Historical checkpoint count mismatch");
 const ids=new Set();
 for(const checkpoint of recovery.checkpoints){
  if(!exact(checkpoint,["id","savedAt","reason","backup"])||!Number.isSafeInteger(checkpoint.id)||ids.has(checkpoint.id)||typeof checkpoint.savedAt!=="string"||typeof checkpoint.reason!=="string")throw Error("Invalid historical checkpoint");
  ids.add(checkpoint.id);checkpointWorkspace(checkpoint.backup);
 }
 if(recovery.recovery!==null)checkpointWorkspace(recovery.recovery);
 const references=read("mediaReferences");
 const expected=inventoryFeedMedia({workspaceId,local:read("workspaceLocal"),remote:read("workspaceCloud"),publications:read("publications"),recovery});
 if(!same(references,expected)||expected.hosted.length+expected.external.length!==count("mediaReferences"))throw Error("Media reference inventory mismatch");
 const archive=read("mediaArchive");
 if(!exact(archive,["format","version","images"])||archive.format!=="yojohan-hosted-media"||archive.version!==1||!Array.isArray(archive.images)||archive.images.length!==count("mediaArchive"))throw Error("Media archive count mismatch");
 const pattern=new RegExp("^feed/"+workspaceId+"/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$"),images=new Map();
 let total=0;
 for(const image of archive.images){
  if(!exact(image,["kind","mediaId","format","byteLength","sha256","bytes"])||image.kind!=="cloudinary"||typeof image.mediaId!=="string"||!pattern.test(image.mediaId)||images.has(image.mediaId)||!["jpg","png","gif","webp"].includes(image.format)||!Number.isSafeInteger(image.byteLength)||image.byteLength<1||image.byteLength>5*1024*1024||typeof image.bytes!=="string"||image.bytes.length!==4*Math.ceil(image.byteLength/3)||typeof image.sha256!=="string"||! /^[a-f0-9]{64}$/.test(image.sha256))throw Error("Invalid archived image");
  const raw=atob(image.bytes);
  if(raw.length!==image.byteLength||btoa(raw)!==image.bytes)throw Error("Invalid image encoding");
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
  total+=bytes.length;
  if(total>20*1024*1024||!magic(bytes,image.format)||await digest(bytes)!==image.sha256)throw Error("Image integrity check failed");
  images.set(image.mediaId,image.format);
 }
 for(const ref of expected.hosted)if(images.get(ref.mediaId)!==ref.format)throw Error("Referenced image missing from archive");
 return {backupSha256:manifest.sha256,hostedReferences:expected.hosted.length,externalLinks:expected.external.length,archivedImages:images.size,unreferencedImages:images.size-expected.hosted.length,imageBytes:total,historicalCheckpoints:ids.size,hasRecoverySnapshot:recovery.recovery!==null,verifiedArchiveOnly:["mediaReferences","mediaArchive","localRecovery"],providerCompletenessIndependentlyVerified:false,readyForCutover:false};
}
