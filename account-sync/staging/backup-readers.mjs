// Staging-only orchestration. All adapters are injected; no production network binding.
// Create a fresh instance for each backup. Media references derive from exactly the
// same captured source bytes that are included in the encrypted archive.
import {requiredSources} from "./backup-manifest.mjs";
import {inventoryFeedMedia,archiveHostedMedia} from "./media-backup.mjs";
const inputs=requiredSources.filter(s=>s!=="mediaReferences"&&s!=="mediaArchive");
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
export function composeBackupReaders({workspaceId,sourceReaders,readProviderInventory,readImage}){
 if(typeof workspaceId!=="string"||!/^[a-f0-9]{32}$/.test(workspaceId)||!(sourceReaders instanceof Map)||typeof readProviderInventory!=="function"||typeof readImage!=="function")throw Error("Invalid backup configuration");
 for(const [source,read] of sourceReaders){if(!inputs.includes(source)||typeof read!=="function")throw Error("Unexpected source adapter");}
 const adapters=new Map(sourceReaders),cached=new Map();
 async function load(source){
  if(!cached.has(source)){
   cached.set(source,Promise.resolve().then(async()=>{
    const read=adapters.get(source);
    if(!read)throw Error("Source unavailable");
    const result=await read();
    if(result?.complete!==true||!(result.bytes instanceof Uint8Array)||!result.bytes.length||!Number.isSafeInteger(result.recordCount)||result.recordCount<0)throw Error("Incomplete source");
    return {complete:true,recordCount:result.recordCount,bytes:result.bytes.slice()};
   }));
  }
  const result=await cached.get(source);
  return {...result,bytes:result.bytes.slice()};
 }
 async function parse(source){return JSON.parse(dec.decode((await load(source)).bytes));}
 let inventoryPromise,archivePromise;
 function inventory(){
  inventoryPromise??=Promise.all(["workspaceLocal","workspaceCloud","publications","localRecovery"].map(parse)).then(([local,remote,publications,recovery])=>inventoryFeedMedia({workspaceId,local,remote,publications,recovery}));
  return inventoryPromise;
 }
 const readers=new Map(inputs.map(source=>[source,()=>load(source)]));
 readers.set("mediaReferences",async()=>{
  const result=await inventory();
  return {complete:true,recordCount:result.hosted.length+result.external.length,bytes:enc.encode(JSON.stringify(result))};
 });
 readers.set("mediaArchive",async()=>{
  archivePromise??=inventory().then(async refs=>archiveHostedMedia({workspaceId,inventory:refs,providerInventory:await readProviderInventory(),readImage}));
  const result=await archivePromise;
  return {...result,bytes:result.bytes.slice()};
 });
 return readers;
}
