// Create-only account metadata, encrypted by the existing record client.
// No legacy writes, revision updates, browser persistence, or automatic cutover.
import {readImportedSnapshot} from "./readonly-snapshot.mjs";
import {createOrderDescriptor,projectAccountWorkspace} from "./workspace-projection.mjs";
export const ORDER_ID="account:verified-order:v1";
const canonical=x=>Array.isArray(x)?x.map(canonical):x!==null&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
async function digest(rows){
 const sorted=[...rows].sort((a,b)=>{const x=JSON.stringify([a.collection,a.id]),y=JSON.stringify([b.collection,b.id]);return x<y?-1:x>y?1:0;});
 const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(canonical(sorted))));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
export function splitAccountOrder(rows){
 const imported=[],metadata=[];
 for(const row of rows)(row.collection==="settings"&&row.id===ORDER_ID?metadata:imported).push(row);
 if(metadata.length>1)throw Error("Duplicate order metadata");
 return {imported,metadata:metadata[0]?.payload??null};
}
async function verifyMetadata(imported,metadata){
 if(!metadata||Object.keys(metadata).sort().join(",")!=="count,descriptor,sha256"||metadata.count!==imported.length||metadata.sha256!==await digest(imported))throw Error("Account order snapshot mismatch");
 return projectAccountWorkspace(imported,metadata.descriptor);
}
export async function readAccountWithOrder(client,{pageSize=25}={}){
 const rows=await readImportedSnapshot(client,{includeDraft:true,pageSize});
 const draft=rows.find(row=>row.collection==="settings"&&row.id==="account:workspace-draft:v1")??null;
 const {imported,metadata}=splitAccountOrder(rows.filter(row=>row!==draft));
 if(draft&&!metadata)throw Error("Draft requires verified account order");
 return {imported,metadata,draft,projection:metadata?await verifyMetadata(imported,metadata):null};
}
export async function saveVerifiedOrder({client,imported,preview}){
 const descriptor=createOrderDescriptor(preview);
 projectAccountWorkspace(imported,descriptor);
 const payload={count:imported.length,sha256:await digest(imported),descriptor};
 const before=await readAccountWithOrder(client);
 if(!imported.length||before.imported.length!==imported.length||await digest(before.imported)!==payload.sha256)throw Error("Account changed before order save");
 if(before.metadata&&!same(before.metadata,payload))throw Error("Different order already saved; no overwrite");
 if(!before.metadata){
  const result=await client.save("settings",ORDER_ID,0,payload);
  if(!(result?.ok===true&&result.revision===1)&&result?.conflict!==true)throw Error("Order save not confirmed");
 }
 const after=await readAccountWithOrder(client);
 if(!same(after.metadata,payload)||!after.projection)throw Error("Order read-back verification failed");
 return {recordCount:after.imported.length,projection:after.projection,reused:!!before.metadata};
}
