import test from "node:test";
import assert from "node:assert/strict";
import {createSyncCoordinator} from "../account-sync/staging/sync-coordinator.mjs";
const owner="00000000-0000-4000-8000-000000000001";
function sharedLocks(){
 const held=new Set();
 return {async request(name,options,fn){
  assert.equal(options.mode,"exclusive");assert.equal(options.ifAvailable,true);
  if(held.has(name))return fn(null);
  held.add(name);try{return await fn({name});}finally{held.delete(name);}
 }};
}
function setup(options={}){
 const states=[],events=new EventTarget();events.document=new EventTarget();
 let online=true,flushes=0,locked=false;
 const outbox={async flush(){flushes++;return {synced:0,conflicts:[],paused:false};},async pending(){return [];},lock(){locked=true;}};
 const coordinator=createSyncCoordinator({owner,outbox,locks:sharedLocks(),events,online:()=>online,onState:s=>states.push(s),...options});
 return {coordinator,states,events,outbox,setOnline:v=>{online=v;},counts:()=>({flushes,locked})};
}
test("offline start, reconnection, conflict and successful retry report distinct states",async t=>{
 const f=setup();t.after(()=>f.coordinator.stop());
 f.setOnline(false);f.coordinator.start();await f.coordinator.syncNow();
 assert.equal(f.coordinator.getState(),"offline");assert.equal(f.counts().flushes,0);
 f.setOnline(true);f.events.dispatchEvent(new Event("online"));await f.coordinator.syncNow();
 assert.equal(f.coordinator.getState(),"synced");assert.equal(f.counts().flushes,1);
 f.outbox.flush=async()=>({synced:0,conflicts:["pending-id"],paused:false});
 f.outbox.pending=async()=>[{}];await f.coordinator.syncNow();
 assert.deepEqual(f.states.at(-1),{state:"conflict",pending:1,conflicts:1});
 f.outbox.flush=async()=>({synced:0,conflicts:[],paused:true});await f.coordinator.syncNow();
 assert.deepEqual(f.states.at(-1),{state:"pending",pending:1,reason:"retry"});
 f.coordinator.stop();assert.equal(f.counts().locked,true);
 const n=f.states.length;f.events.dispatchEvent(new Event("online"));await f.coordinator.syncNow();assert.equal(f.states.length,n);
});
test("one flush per account across tabs, including concurrent calls within a tab",async t=>{
 const locks=sharedLocks(),a=setup({locks}),b=setup({locks});
 t.after(()=>{a.coordinator.stop();b.coordinator.stop();});
 let release,entered;
 const gate=new Promise(r=>{release=r;}),started=new Promise(r=>{entered=r;});
 a.outbox.flush=async()=>{entered();await gate;return {synced:1,conflicts:[],paused:false};};
 const first=a.coordinator.syncNow();await started;
 assert.equal(a.coordinator.syncNow(),first);
 await b.coordinator.syncNow();
 assert.deepEqual(b.states.at(-1),{state:"pending",reason:"other-tab"});assert.equal(b.counts().flushes,0);
 release();await first;
 await b.coordinator.syncNow();assert.equal(b.counts().flushes,1);
});
test("missing lock capability blocks sync instead of allowing competing writes",async t=>{
 const f=setup({locks:null});t.after(()=>f.coordinator.stop());
 await f.coordinator.syncNow();assert.deepEqual(f.states.at(-1),{state:"blocked",reason:"cross-tab-lock-unavailable"});assert.equal(f.counts().flushes,0);
});
test("disconnect during flush and stop during flight cannot publish false success",async t=>{
 const f=setup();t.after(()=>f.coordinator.stop());
 let release;f.outbox.flush=()=>new Promise(r=>{release=r;});
 const work=f.coordinator.syncNow();f.setOnline(false);release({synced:1,conflicts:[],paused:false});await work;
 assert.equal(f.coordinator.getState(),"offline");
 f.setOnline(true);const second=f.coordinator.syncNow();f.coordinator.stop();const n=f.states.length;
 release({synced:1,conflicts:[],paused:false});await second;assert.equal(f.states.length,n);
});
