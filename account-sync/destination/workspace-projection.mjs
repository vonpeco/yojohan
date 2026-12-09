// Pure account workspace projection. No storage, network, or edit side effects.
// An order descriptor contains IDs only; it must be encrypted before future persistence.
const orderedCollections=["categories","missions","challenges","criteriaPacks","feedPosts","externalEntries","ruleTemplates","activityLog","profiles","commands","stacks"];
const mapCollections=["favorites","dateOverrides","seasonalPlanner","settings"];
const otherCollections=["publications","askPeco","askSettings","feedLikes","feedComments","feedCommentSettings"];
const allowed=new Set([...orderedCollections,...mapCollections,...otherCollections]);
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function createOrderDescriptor(preview){
 if(preview?.resolvedOrderComplete!==true||!Array.isArray(preview.groups))throw Error("Complete verified order required");
 const orders=Object.fromEntries(preview.groups.map(g=>{
  if(!g.complete||g.count!==g.rows.length)throw Error("Incomplete group");
  return [g.collection,g.rows.map(r=>r.id)];
 }));
 if(!exact(orders,orderedCollections)||preview.groups.length!==orderedCollections.length)throw Error("Invalid order groups");
 return {format:"yojohan-account-order",version:1,orders};
}
export function projectAccountWorkspace(rows,descriptor){
 if(!Array.isArray(rows)||!exact(descriptor,["format","version","orders"])||descriptor.format!=="yojohan-account-order"||descriptor.version!==1||!exact(descriptor.orders,orderedCollections))throw Error("Invalid workspace descriptor");
 const grouped=new Map([...allowed].map(c=>[c,new Map()]));
 for(const row of rows){
  if(!allowed.has(row?.collection)||typeof row.id!=="string"||!row.id.trim()||!object(row.payload))throw Error("Invalid account record");
  const group=grouped.get(row.collection);
  if(group.has(row.id))throw Error("Duplicate account record");
  group.set(row.id,row.payload);
 }
 const workspace={},sections={};
 for(const collection of orderedCollections){
  const group=grouped.get(collection),order=descriptor.orders[collection];
  if(!Array.isArray(order)||order.length!==group.size||new Set(order).size!==order.length||order.some(id=>typeof id!=="string"||!group.has(id)))throw Error("Order does not cover "+collection);
  sections[collection]=order.map(id=>{
   const p=group.get(id),value=collection==="stacks"?p.value:p;
   if(!object(value)||(collection==="externalEntries"?String(value.node?.id):value.id)!==id)throw Error("Record identity mismatch");
   return {id,payload:structuredClone(value)};
  });
  workspace[collection]=sections[collection].map(r=>r.payload);
 }
 for(const collection of mapCollections){
  const group=grouped.get(collection);
  for(const p of group.values())if(!exact(p,["value"]))throw Error("Invalid map payload");
  workspace[collection]=Object.fromEntries([...group].map(([id,p])=>[id,structuredClone(p.value)]));
 }
 for(const collection of otherCollections)sections[collection]=[...grouped.get(collection)].map(([id,payload])=>({id,payload:structuredClone(payload)}));
 for(const k of ["activeChallengeId","activeProfileId"])if(Object.hasOwn(workspace.settings,k))workspace[k]=workspace.settings[k];
 return {workspace,sections,recordCount:rows.length,readOnly:true};
}
