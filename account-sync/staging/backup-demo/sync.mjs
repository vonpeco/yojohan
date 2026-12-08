// Interactive outgoing sync demo with real queue encryption and coordination.
// Only synthetic in-memory storage and a fake server; no account traffic.
import {createAccountKey} from "../record-crypto.mjs";
import {createOfflineOutbox} from "../offline-outbox.mjs";
import {createSyncCoordinator} from "../sync-coordinator.mjs";
import {renderSyncStatus} from "../sync-status.mjs";
const $=id=>document.getElementById(id);
const owner="00000000-0000-4000-8000-000000000003";
async function setup(){
 const {key}=await createAccountKey(owner),rows=new Map(),remote=new Map();
 let online=true,conflict=false,counter=0,busy=false;
 const storage={async list(o){return [...rows.values()].filter(r=>r.owner===o);},async add(r){rows.set(r.id,structuredClone(r));},async remove(o,id){if(rows.get(id)?.owner===o)rows.delete(id);}};
 const client={async save(collection,id,expected,payload){
  if(!online)throw Error("offline");
  if(conflict||(remote.get(id)?.revision??0)!==expected)return {ok:false,conflict:true};
  remote.set(id,{revision:expected+1,payload});return {ok:true,revision:expected+1};
 },async remove(){throw Error("Not used by demo");}};
 const outbox=createOfflineOutbox({owner,key,storage,client}),events=new EventTarget();
 const sync=createSyncCoordinator({owner,outbox,events,online:()=>online,onState:update=>renderSyncStatus($("sync-status"),update)});
 async function run(fn){
  if(busy)return;busy=true;
  for(const id of ["sync-queue","sync-network","sync-conflict","sync-retry"])$(id).disabled=true;
  try{await fn();$("sync-count").textContent=(await outbox.pending()).length+" cambios conservados en la cola de prueba.";}
  catch{$("sync-count").textContent="No se pudo completar la operación de prueba.";}
  finally{busy=false;for(const id of ["sync-queue","sync-network","sync-conflict","sync-retry"])$(id).disabled=false;}
 }
 $("sync-network").addEventListener("click",()=>run(async()=>{
  online=!online;$("sync-network").textContent=online?"Simular desconexión":"Simular reconexión";
  events.dispatchEvent(new Event(online?"online":"offline"));await sync.syncNow();
 }));
 $("sync-conflict").addEventListener("change",()=>{conflict=$("sync-conflict").checked;});
 $("sync-queue").addEventListener("click",()=>run(async()=>{
  await outbox.enqueue({action:"save",collection:"feedPosts",recordId:"demo-"+(++counter),expectedRevision:0,payload:{text:"Edición ficticia "+counter}});
  await sync.syncNow();
 }));
 $("sync-retry").addEventListener("click",()=>run(()=>sync.syncNow()));
 sync.start();await sync.syncNow();
 for(const id of ["sync-queue","sync-network","sync-conflict","sync-retry"])$(id).disabled=false;
 window.addEventListener("pagehide",()=>sync.stop(),{once:true});
}
setup().catch(()=>{$("sync-status").textContent="Entorno de sincronización no disponible.";});
