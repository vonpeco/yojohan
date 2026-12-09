// Read-only adapters for known browser storage keys. Staging only.
// No live app wiring; no storage writes. Source completeness still needs owner review.
const WORKSPACE="awc2027-vonpeco-workspace-v1";
const STACKS="yojohan:stacks:local:v1";
const PLANNER="yojohan:seasonal-planner:v1";
const arrays=["categories","missions","challenges","criteriaPacks","feedPosts","externalEntries","cachedEntries","ruleTemplates","activityLog","profiles","commands"];
const maps=["favorites","dateOverrides"];
const settings=["activeChallengeId","activeProfileId"];
const metadata=["syncCode","cloudVersion","lastSyncedSnapshot","format","version","exportedAt","username"];
const known=new Set([...arrays,...maps,...settings,...metadata]);
const enc=new TextEncoder();
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
function rejectCredentials(value){
 if(Array.isArray(value)){for(const v of value)rejectCredentials(v);return;}
 if(!object(value))return;
 for(const [key,v] of Object.entries(value)){
  if(/^(syncCode|access[_-]?token|refresh[_-]?token|id[_-]?token|authorization|password|secret|api[_-]?key|authKey|recoveryCode|privateKey)$/i.test(key))throw Error("Unexpected credential field");
  rejectCredentials(v);
 }
}
function workspace(value){
 if(!object(value)||Object.keys(value).some(k=>!known.has(k)))throw Error("Unrecognized workspace format");
 const result={};
 for(const key of arrays){
  if(value[key]===undefined){if(["categories","missions","challenges"].includes(key))throw Error("Missing required workspace collection");continue;}
  if(!Array.isArray(value[key]))throw Error("Invalid workspace collection");
  result[key]=value[key];
 }
 for(const key of maps){if(value[key]!==undefined){if(!object(value[key]))throw Error("Invalid workspace map");result[key]=value[key];}}
 for(const key of settings){if(value[key]!==undefined){if(typeof value[key]!=="string")throw Error("Invalid workspace setting");result[key]=value[key];}}
 rejectCredentials(result);
 return result;
}
function parse(raw){if(raw===null)throw Error("Source not present");return JSON.parse(raw);}
function result(value,recordCount){rejectCredentials(value);return {complete:true,bytes:enc.encode(JSON.stringify(value)),recordCount};}
function collectionCount(value){return [...arrays,...maps].reduce((sum,k)=>sum+(Array.isArray(value[k])?value[k].length:object(value[k])?Object.keys(value[k]).length:0),0);}
function selections(value){
 if(!object(value)||!object(value.selections)||!object(value.baseline)||!Number.isSafeInteger(value.version)||value.version<0||Object.keys(value).some(k=>!["selections","baseline","version"].includes(k)))throw Error("Invalid selections snapshot");
 return value;
}
function stackCount(v){
 if(Array.isArray(v)){if(v.some(x=>!object(x)||typeof x.id!=="string")||new Set(v.map(x=>x.id)).size!==v.length)throw Error("Invalid stack list");return v.length;}
 return Object.keys(selections(v).selections).length;
}
// Only capture the explicitly selected legacy workspace namespace and unscoped local data.
// A missing snapshot is not assumed to be a verified empty collection.
export function localSourceReaders({storage,workspaceId,readCheckpoints}){
 if(!storage||typeof storage.getItem!=="function"||typeof workspaceId!=="string"||!/^[a-f0-9]{32}$/.test(workspaceId))throw Error("Invalid local source context");
 const read=key=>storage.getItem(key);
 function variants(keys,count){
  const snapshots=[];
  for(const [label,key] of keys){const raw=read(key);if(raw===null)continue;const value=parse(raw);snapshots.push({scope:label,value,count:count(value,label)});}
  if(!snapshots.length)throw Error("No local snapshot");
  return result({snapshots},snapshots.reduce((n,x)=>n+x.count,0));
 }
 return new Map([
  ["workspaceLocal",async()=>{
   const raw=parse(read(WORKSPACE));
   if(typeof raw.syncCode!=="string"||!new RegExp("^"+workspaceId+"\\.[a-f0-9]{64}$","i").test(raw.syncCode))throw Error("Workspace ownership not matched");
   const clean=workspace(raw);return result(clean,collectionCount(clean));
  }],
  ["stacksLocal",async()=>variants([["workspace",STACKS+":"+workspaceId],["unscoped",STACKS]],stackCount)],
  ["plannerLocal",async()=>variants([["workspace",PLANNER+":private:"+workspaceId],["unscopedPrivate",PLANNER+":private:local"],["unscoped",PLANNER]],(v,scope)=>{if(scope==="unscoped"){if(!object(v))throw Error("Invalid planner");return Object.keys(v).length;}return Object.keys(selections(v).selections).length;})],
  ["localRecovery",async()=>{
   if(typeof readCheckpoints!=="function")throw Error("Recovery checkpoints unavailable");
   const checkpoints=await readCheckpoints();
   if(!Array.isArray(checkpoints))throw Error("Invalid checkpoints");
   const safe=checkpoints.map(c=>{if(!object(c)||!Number.isSafeInteger(c.id)||typeof c.savedAt!=="string"||typeof c.reason!=="string")throw Error("Invalid checkpoint");return {id:c.id,savedAt:c.savedAt,reason:c.reason,backup:workspace(c.backup)};});
   const raw=read(WORKSPACE+".recovery");
   const recovery=raw===null?null:workspace(parse(raw));
   return result({checkpoints:safe,recovery},safe.length+(recovery?1:0));
  }],
  ["browserPreferences",async()=>{
   const difficulty=read(WORKSPACE+".90s-difficulty"),layout=read(PLANNER+":layout");
   if(difficulty!==null&&!["easy","medium","hard"].includes(difficulty.toLowerCase()))throw Error("Unknown difficulty");
   if(layout!==null&&!["grid","list"].includes(layout))throw Error("Unknown layout");
   const prefs={difficulty,layout};return result(prefs,Object.values(prefs).filter(x=>x!==null).length);
  }]
 ]);
}
