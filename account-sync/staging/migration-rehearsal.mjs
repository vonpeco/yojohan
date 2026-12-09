// Read-only migration rehearsal. Accept only an opened, verified backup.
// Never infer deletions from absence or resolve local/cloud disagreements silently.
import {verifyArtifacts,requiredSources} from "./backup-manifest.mjs";
const dec=new TextDecoder("utf-8",{fatal:true}),enc=new TextEncoder();
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const arrays=["categories","missions","challenges","criteriaPacks","feedPosts","externalEntries","ruleTemplates","activityLog","profiles","commands"];
const maps=["favorites","dateOverrides"];
const settings=["activeChallengeId","activeProfileId"];
function canonical(x){
 if(Array.isArray(x))return x.map(canonical);
 if(object(x))return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
 return x;
}
async function hash(x){
 const h=await crypto.subtle.digest("SHA-256",enc.encode(JSON.stringify(canonical(x))));
 return Array.from(new Uint8Array(h),b=>b.toString(16).padStart(2,"0")).join("");
}
function id(x){if(typeof x!=="string"||!x.trim()||x.length>200)throw Error("Unsupported legacy identity");return x;}
async function planMigration({manifest,artifacts},scoped){
 const verification=await verifyArtifacts(manifest,artifacts);
 if(scoped?verification.invalid.length||verification.unexpected.length||JSON.stringify(verification.missing)!=='["mediaArchive"]':!verification.artifactsVerified)throw Error(scoped?"Verified backup required":"Complete verified backup required");
 const parsed=new Map(requiredSources.filter(s=>!scoped||s!=="mediaArchive").map(s=>[s,JSON.parse(dec.decode(artifacts.get(s)))]));
 const candidates=new Map(),coverage=new Map();
 async function add(collection,recordId,value,source){
  recordId=id(recordId);
  if(!object(value))throw Error("Unsupported record payload");
  const k=JSON.stringify([collection,recordId]),digest=await hash(value);
  let row=candidates.get(k);
  if(!row){row={collection,recordId,variants:[]};candidates.set(k,row);}
  if(row.variants.some(v=>v.sources.includes(source)))throw Error("Duplicate source record identity");
  const existing=row.variants.find(v=>v.sha256===digest);
  if(existing)existing.sources.push(source);else row.variants.push({sha256:digest,sources:[source],payload:structuredClone(value)});
 }
 async function workspace(source,value){
  if(!object(value)||!["categories","missions","challenges"].every(k=>Array.isArray(value[k]))||Object.keys(value).some(k=>![...arrays,...maps,...settings,"cachedEntries"].includes(k)))throw Error("Unsupported workspace shape");
  for(const k of arrays){
   if(!Object.hasOwn(value,k))continue;
   if(!Array.isArray(value[k]))throw Error("Unsupported collection");
   for(const row of value[k]){
    if(!object(row))throw Error("Unsupported array record");
    // Legacy external MAL entries use node.id (positive integer), unlike authored records.
    if(k==="externalEntries"){
     if(!Number.isSafeInteger(row.node?.id)||row.node.id<=0)throw Error("Invalid external anime identity");
     await add(k,String(row.node.id),row,source);
    }else await add(k,row.id,row,source);
   }
  }
  for(const k of maps){
   if(!Object.hasOwn(value,k))continue;
   if(!object(value[k]))throw Error("Unsupported workspace map");
   for(const [key,v] of Object.entries(value[k]))await add(k,key,{value:v},source);
  }
  for(const k of settings)if(Object.hasOwn(value,k))await add("settings",k,{value:value[k]},source);
  // MAL cached entries are retained in the original backup, not promoted to authoritative records.
  coverage.set(source,{state:"mapped",cachePreservedInBackup:Object.hasOwn(value,"cachedEntries")});
 }
 await workspace("workspaceLocal",parsed.get("workspaceLocal"));
 const cloud=parsed.get("workspaceCloud");
 if(!object(cloud)||!Number.isSafeInteger(cloud.version)||cloud.version<1)throw Error("Invalid cloud snapshot");
 await workspace("workspaceCloud",cloud.payload);
 async function selectionMap(collection,value,source){
  if(!object(value))throw Error("Unsupported selections");
  for(const [k,v] of Object.entries(value))await add(collection,k,{value:v},source);
 }
 for(const [local,remote,collection] of [["stacksLocal","stacksCloud","stacks"],["plannerLocal","plannerCloud","seasonalPlanner"]]){
  const l=parsed.get(local),r=parsed.get(remote);
  const absent=remote==="plannerCloud"&&object(r)&&Object.keys(r).sort().join(",")==="record,state,version"&&r.version===0&&r.record===null&&r.state==="confirmed-absent"&&manifest.sources.find(s=>s.source===remote).recordCount===0;
  if(!Array.isArray(l?.snapshots)||!l.snapshots.length||(!absent&&!object(r?.payload?.selections)))throw Error("Unsupported local/cloud selections");
  const scopes=new Set();
  for(const entry of l.snapshots){
   if(!["workspace","unscoped","unscopedPrivate"].includes(entry.scope)||scopes.has(entry.scope))throw Error("Unknown or duplicate selection scope");
   scopes.add(entry.scope);
   const source=local+":"+entry.scope,v=entry.value;
   if(collection==="stacks"&&Array.isArray(v)){
    for(const row of v){if(!object(row))throw Error("Invalid stack");await add(collection,row.id,{value:row},source);}
   }else await selectionMap(collection,entry.scope==="unscoped"&&collection==="seasonalPlanner"?v:v?.selections,source);
  }
  if(!absent)await selectionMap(collection,r.payload.selections,remote);
  coverage.set(local,{state:"mapped",baselinePreservedInBackup:true});coverage.set(remote,absent?{state:"confirmedAbsent",noDeletionInferred:true}:{state:"mapped"});
 }
 // Preserve private interactions, including moderation state and compound keys.
 const countOf=source=>manifest.sources.find(s=>s.source===source).recordCount;
 const exact=(x,keys)=>object(x)&&Object.keys(x).sort().join(",")===[...keys].sort().join(",");
 const publications=parsed.get("publications"),slugs=new Set();
 if(!Array.isArray(publications)||publications.length!==countOf("publications"))throw Error("Publication count mismatch");
 for(const row of publications){
  if(!exact(row,["slug","publication","updatedAt"])||typeof row.slug!=="string"||! /^[a-z0-9-]{3,48}$/.test(row.slug)||!object(row.publication)||typeof row.updatedAt!=="string"||slugs.has(row.slug))throw Error("Invalid publication snapshot");
  slugs.add(row.slug);
  // Public snapshots remain separate from private posts. No republishing occurs.
  await add("publications",row.slug,row,"publications");
 }
 coverage.set("publications",{state:"mapped",publicationDisabled:true});
 const specs=[
  ["askQuestions","askPeco",["id","slug","question","answer","status","created_at","answered_at"],["id"]],
  ["askSettings","askSettings",["slug","accepting"],["slug"]],
  ["feedLikes","feedLikes",["slug","post_id","visitor"],["slug","post_id","visitor"]],
  ["feedComments","feedComments",["id","slug","post_id","name","body","created_at","status"],["id"]],
  ["feedCommentSettings","feedCommentSettings",["slug","post_id","accepting"],["slug","post_id"]]
 ];
 for(const [source,collection,fields,keys] of specs){
  const rows=parsed.get(source);
  if(!Array.isArray(rows)||rows.length!==countOf(source))throw Error("Interaction count mismatch: "+source);
  const seen=new Set();
  for(const row of rows){
   if(!exact(row,fields)||!slugs.has(row.slug)||keys.some(k=>typeof row[k]!=="string"||!row[k].trim()))throw Error("Invalid interaction identity: "+source);
   for(const field of fields){
    const v=row[field];
    if(field==="accepting"){if(v!==0&&v!==1)throw Error("Invalid accepting setting");}
    else if(["answer","answered_at"].includes(field)){if(v!==null&&typeof v!=="string")throw Error("Invalid optional interaction field");}
    else if(typeof v!=="string")throw Error("Invalid interaction field");
   }
   if(source==="askQuestions"&&!["pending","answered","archived"].includes(row.status)||source==="feedComments"&&!["pending","approved","archived"].includes(row.status))throw Error("Invalid moderation status");
   const identity=JSON.stringify(keys.map(k=>row[k]));
   if(seen.has(identity))throw Error("Duplicate interaction identity");seen.add(identity);
   await add(collection,keys.length===1?row[keys[0]]:await hash(keys.map(k=>row[k])),row,source);
  }
  coverage.set(source,{state:"mapped",privateStatePreserved:true});
 }
 const prefs=parsed.get("browserPreferences");
 if(!exact(prefs,["difficulty","layout"])||prefs.difficulty!==null&&(typeof prefs.difficulty!=="string"||!["easy","medium","hard"].includes(prefs.difficulty.toLowerCase()))||prefs.layout!==null&&!["grid","list"].includes(prefs.layout)||Object.values(prefs).filter(x=>x!==null).length!==countOf("browserPreferences"))throw Error("Invalid browser preferences");
 for(const [k,v] of Object.entries(prefs))if(v!==null)await add("settings","browser:"+k,{value:v},"browserPreferences");
 coverage.set("browserPreferences",{state:"mapped"});
 // Media binaries and historical recovery checkpoints remain in the independently
 // verified archive until their destination and recovery procedure are validated.
 for(const source of requiredSources)if(!coverage.has(source))coverage.set(source,{state:scoped&&source==="mediaArchive"?"excluded":"archiveOnly"});
 const records=[...candidates.values()].sort((a,b)=>JSON.stringify([a.collection,a.recordId]).localeCompare(JSON.stringify([b.collection,b.recordId]))).map(row=>({...row,state:row.variants.length>1?"conflict":"candidate"}));
 const conflicts=records.filter(x=>x.state==="conflict").length;
 const sources=manifest.sources.map(s=>({source:s.source,recordCount:s.recordCount,sha256:s.sha256,...coverage.get(s.source)}));
 const report={format:"yojohan-migration-rehearsal",version:1,backupSha256:manifest.sha256,excluded:scoped?["mediaArchive"]:[],sources,records,conflicts,archiveOnly:sources.filter(s=>s.state==="archiveOnly").map(s=>s.source),readyForCutover:false};
 return {...report,planSha256:await hash(report)};
}

export function rehearseMigration(input){return planMigration(input,false);}
export function rehearseScopedMigration(input){return planMigration(input,true);}
