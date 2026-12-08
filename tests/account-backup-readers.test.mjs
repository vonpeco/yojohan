import test from "node:test";
import assert from "node:assert/strict";
import {composeBackupReaders} from "../account-sync/staging/backup-readers.mjs";
import {createEncryptedBackup,openEncryptedBackup} from "../account-sync/staging/backup-archive.mjs";
import {requiredSources} from "../account-sync/staging/backup-manifest.mjs";
const workspaceId="a".repeat(32),owner="00000000-0000-4000-8000-000000000001";
const image=n=>({kind:"cloudinary",mediaId:"feed/"+workspaceId+"/00000000-0000-4000-8000-"+String(n).padStart(12,"0"),format:"png"});
const png=new Uint8Array([137,80,78,71,13,10,26,10,1]);
const enc=new TextEncoder(),dec=new TextDecoder();
const result=(data,count=1)=>({complete:true,recordCount:count,bytes:enc.encode(JSON.stringify(data))});
function fixture(){
 const values={
 workspaceLocal:{feedPosts:[{id:"draft",draft:true,media:image(1),cloudGallery:[image(2)]}]},
 workspaceCloud:{version:1,payload:{feedPosts:[{id:"private",media:image(1)}]}},
 publications:[{slug:"vonpeco",publication:{feedPosts:[{id:"public",media:image(2)}]}}],
 localRecovery:{checkpoints:[{id:1,backup:{feedPosts:[{id:"old",media:image(3)}]}}],recovery:null}
 };
 const calls=new Map();
 const sourceReaders=new Map(requiredSources.filter(s=>!["mediaReferences","mediaArchive"].includes(s)).map(source=>[source,async()=>{
  calls.set(source,(calls.get(source)??0)+1);
  return result(values[source]??[]);
 }]));
 let providerCalls=0,imageCalls=0;
 const options={workspaceId,sourceReaders,readProviderInventory:async()=>{providerCalls++;return {complete:true,assets:[1,2,3,4].map(image)};},readImage:async()=>{imageCalls++;return png;}};
 return {options,calls,counts:()=>({providerCalls,imageCalls})};
}
test("all sixteen sources and hosted media restore from the same captured snapshots",async()=>{
 const f=fixture(),readers=composeBackupReaders(f.options);
 const backup=await createEncryptedBackup(owner,readers);
 assert.equal(backup.ok,true);
 const restored=await openEncryptedBackup(owner,backup.recoveryCode,JSON.parse(JSON.stringify(backup.archive)));
 assert.equal(restored.verification.artifactsVerified,true);
 assert.equal(restored.artifacts.size,16);
 const refs=JSON.parse(dec.decode(restored.artifacts.get("mediaReferences")));
 const images=JSON.parse(dec.decode(restored.artifacts.get("mediaArchive"))).images;
 assert.equal(refs.hosted.length,3);assert.equal(images.length,4);
 assert.ok(images.some(a=>a.mediaId===image(4).mediaId));
 assert.deepEqual(Buffer.from(images[0].bytes,"base64"),Buffer.from(png));
 assert.ok([...f.calls.values()].every(n=>n===1));
 assert.deepEqual(f.counts(),{providerCalls:1,imageCalls:4});
});
test("missing hosted image or unreadable feed prevents a complete backup",async()=>{
 const f=fixture();
 const readers=composeBackupReaders({...f.options,readProviderInventory:async()=>({complete:true,assets:[image(1)]})});
 const backup=await createEncryptedBackup(owner,readers);
 assert.deepEqual(backup,{ok:false,missing:["mediaArchive"]});
 f.options.sourceReaders.delete("workspaceCloud");
 const missing=await createEncryptedBackup(owner,composeBackupReaders(f.options));
 assert.deepEqual(missing,{ok:false,missing:["workspaceCloud","mediaReferences","mediaArchive"]});
});
test("duplicate reads do not re-fetch media or expose mutable captured source bytes",async()=>{
 const f=fixture(),r=composeBackupReaders(f.options);
 const first=await r.get("workspaceLocal")();first.bytes.fill(0);
 const second=await r.get("workspaceLocal")();assert.ok(JSON.parse(dec.decode(second.bytes)).feedPosts.length);
 await Promise.all([r.get("mediaArchive")(),r.get("mediaArchive")()]);
 assert.deepEqual(f.counts(),{providerCalls:1,imageCalls:4});
 assert.equal(f.calls.get("workspaceLocal"),1);
});
