// Staging-only automatic synchronization coordinator. The outbox remains the
// durable source of pending edits. Web Locks serialize flushes across tabs.
// Browsers without Web Locks fail closed instead of sending competing writes.
export function createSyncCoordinator({owner,outbox,locks=globalThis.navigator?.locks,events=globalThis,online=()=>globalThis.navigator?.onLine!==false,onState=()=>{},intervalMs=30000}){
 if(typeof owner!=="string"||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(owner)||!outbox||typeof outbox.flush!=="function"||typeof outbox.pending!=="function"||!Number.isSafeInteger(intervalMs)||intervalMs<1000)throw Error("Invalid sync coordinator");
 const name="yojohan-staging-outbox:"+owner.toLowerCase();
 let stopped=false,started=false,inFlight=null,timer=null,state="pending";
 function publish(next,detail={}){
  if(stopped)return;
  state=next;
  try{onState({state:next,...detail});}catch{}
 }
 async function cycle(){
  if(!online()){publish("offline");return;}
  if(!locks||typeof locks.request!=="function"){publish("blocked",{reason:"cross-tab-lock-unavailable"});return;}
  try{
   await locks.request(name,{mode:"exclusive",ifAvailable:true},async lock=>{
    if(stopped)return;
    if(!lock){publish("pending",{reason:"other-tab"});return;}
    if(!online()){publish("offline");return;}
    publish("syncing");
    const result=await outbox.flush();
    if(stopped)return;
    const pending=await outbox.pending();
    if(stopped)return;
    if(!online())publish("offline",{pending:pending.length});
    else if(result.conflicts.length)publish("conflict",{pending:pending.length,conflicts:result.conflicts.length});
    else if(result.paused)publish("pending",{pending:pending.length,reason:"retry"});
    else publish(pending.length?"pending":"synced",{pending:pending.length});
   });
  }catch{publish(online()?"pending":"offline",{reason:"retry"});}
 }
 function syncNow(){
  if(stopped)return Promise.resolve();
  if(inFlight)return inFlight;
  inFlight=cycle().finally(()=>{inFlight=null;});
  return inFlight;
 }
 const connected=()=>{void syncNow();};
 const disconnected=()=>publish("offline");
 const visible=()=>{if(events.document?.visibilityState!=="hidden")void syncNow();};
 return {
  start(){
   if(stopped)throw Error("Coordinator stopped");
   if(started)return;started=true;
   events.addEventListener?.("online",connected);
   events.addEventListener?.("offline",disconnected);
   events.document?.addEventListener?.("visibilitychange",visible);
   timer=setInterval(()=>{if(events.document?.visibilityState!=="hidden")void syncNow();},intervalMs);
   void syncNow();
  },
  syncNow,
  getState:()=>state,
  stop(){
   if(stopped)return;stopped=true;
   if(timer!==null)clearInterval(timer);
   events.removeEventListener?.("online",connected);
   events.removeEventListener?.("offline",disconnected);
   events.document?.removeEventListener?.("visibilitychange",visible);
   outbox.lock?.();
  }
 };
}
