// Build a read-only view from destination payloads, using verified legacy order only.
// No fallback to arbitrary ID order, no storage writes, no legacy credentials in output.
import {compareCutoverRecords} from "./cutover-comparison.mjs";
const arrays=["categories","missions","challenges","criteriaPacks","feedPosts","externalEntries","ruleTemplates","activityLog","profiles","commands"];
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const identity=(collection,row)=>collection==="externalEntries"?String(row?.node?.id):row?.id;
const decode=(artifacts,name)=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(artifacts.get(name)));
function ids(collection,rows){
 if(!Array.isArray(rows))throw Error("Invalid order source");
 const result=rows.map(row=>identity(collection,row));
 if(result.some(id=>typeof id!=="string"||!id)||new Set(result).size!==result.length)throw Error("Invalid order identity");
 return result;
}
function selectionIds(snapshot){if(Array.isArray(snapshot))return ids("stacks",snapshot);if(!object(snapshot?.selections))throw Error("Invalid stacks order");return Object.keys(snapshot.selections);}
export function buildOrderedPreview({imported,plan,artifacts}){
 if(!compareCutoverRecords(imported,plan).recordsMatch)throw Error("Records differ; review before preview");
 const local=decode(artifacts,"workspaceLocal"),remote=decode(artifacts,"workspaceCloud").payload;
 const stacks=decode(artifacts,"stacksLocal").snapshots,cloudStacks=decode(artifacts,"stacksCloud").payload.selections;
 const source=stacks.find(s=>s.scope==="workspace")??stacks.find(s=>s.scope==="unscoped");
 if(!source||!object(cloudStacks))throw Error("Missing stack order");
 const groups=[],workspace={};
 const union=(...lists)=>[...new Set(lists.flat())];
 function ordered(collection,localIds,remoteIds,unwrap=false,extraSources=[]){
  const byId=new Map(imported.filter(r=>r.collection===collection).map(r=>[r.id,r.payload]));
  const covers=order=>order.length===byId.size&&order.every(id=>byId.has(id));
  const localComplete=covers(localIds);
  const cloudMatches=JSON.stringify(localIds)===JSON.stringify(remoteIds);
  const sourced=union(localIds,remoteIds,...extraSources);
  if(sourced.some(id=>!byId.has(id)))throw Error("Order refers to unverified record");
  let chosen=localIds,policy="local";
  if(collection==="activityLog"){
   // Legacy app prepends newly created activity. Chronological union preserves that behavior.
   if(covers(sourced)&&sourced.every(id=>typeof byId.get(id).at==="string"&&Number.isFinite(Date.parse(byId.get(id).at)))){
    chosen=[...sourced].sort((a,b)=>Date.parse(byId.get(b).at)-Date.parse(byId.get(a).at));policy="activity-chronological";
   }else if(!localComplete){chosen=[];policy="unresolved";}
  }else if(collection==="stacks"&&!localComplete){
   // Keep the active workspace first, then remote and remaining verified scopes in their own order.
   chosen=sourced;policy="stacks-local-first";
  }
  const complete=covers(chosen);
  const rows=complete?chosen.map(id=>{const payload=byId.get(id);if(unwrap&&!object(payload.value))throw Error("Invalid stack payload");return {id,payload:structuredClone(unwrap?payload.value:payload)};}):[];
  groups.push({collection,count:byId.size,complete,localComplete,cloudMatches,policy,rows});
  return rows.map(row=>row.payload);
 }
 for(const collection of arrays)workspace[collection]=ordered(collection,ids(collection,local[collection]??[]),ids(collection,remote[collection]??[]));
 const extraStackOrders=stacks.filter(s=>s!==source).map(s=>selectionIds(s.value));
 const stackRows=ordered("stacks",selectionIds(source.value),Object.keys(cloudStacks),true,extraStackOrders);
 for(const collection of ["favorites","dateOverrides","seasonalPlanner"]) {
  const entries=imported.filter(r=>r.collection===collection).map(r=>{if(!Object.hasOwn(r.payload,"value"))throw Error("Invalid map payload");return [r.id,structuredClone(r.payload.value)];});
  workspace[collection]=Object.fromEntries(entries);
 }
 for(const row of imported.filter(r=>r.collection==="settings")){if(["activeChallengeId","activeProfileId"].includes(row.id))workspace[row.id]=structuredClone(row.payload.value);}
 return {groups,workspace,stacks:stackRows,localOrderComplete:groups.every(g=>g.localComplete),resolvedOrderComplete:groups.every(g=>g.complete),cloudOrderMatches:groups.every(g=>g.cloudMatches),readyForCutover:false};
}
