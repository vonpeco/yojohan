import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app=readFileSync(new URL("../src/App.tsx",import.meta.url),"utf8");
const start=app.indexOf("  // Keep the current sync callback");
const end=app.indexOf("  const stats = useMemo",start);
assert.ok(start>=0&&end>start,"Find the cloud sync scheduling effects");
// Exercise the actual effect bodies with deterministic timers and React-like
// dependency comparison; the production TS annotations are removed here.
const effects=app.slice(start,end)
  .replace("useRef<(onlyChanged?:boolean)=>Promise<void>>","useRef")
  .replace("let timer:number;","let timer;");
const fields=["allCategories","allMissions","challenges","activeChallengeId","criteriaPacks","favorites","feedPosts","externalEntries","entries","ruleTemplates","activityLog","dateOverrides","profiles","activeProfileId","commands"];

function harness(options={}){
  let next=0, calls=0, now=0, effectIndex=0, refIndex=0, timers=new Map(), listeners=new Map(), previous=[], refs=[];
  const document={visibilityState:"visible",addEventListener:(key,fn)=>listeners.set(key,fn),removeEventListener:(key,fn)=>{if(listeners.get(key)===fn)listeners.delete(key);}};
  const add=(fn,ms,repeat)=>{const id=++next;timers.set(id,{fn,ms,repeat,due:now+ms});return id;};
  const ctx={
    publicView:false,storageReady:true,storageWritable:true,syncCode:"fixture",isOnline:true,loading:false,cloudVersion:1,cloudConflict:null,cloudBusy:false,lastSyncedSnapshot:"initial",
    cloudSyncInFlight:{current:false},backupInFlight:{current:false},document,
    window:{setTimeout:(f,ms)=>add(f,ms,false),clearTimeout:id=>timers.delete(id),setInterval:(f,ms)=>add(f,ms,true),clearInterval:id=>timers.delete(id)},
    useRef:value=>refs[refIndex++]??(refs[refIndex-1]={current:value}),
    useEffect:(fn,deps)=>{const i=effectIndex++;const old=previous[i];if(old&&deps&&old.deps&&deps.length===old.deps.length&&deps.every((d,j)=>Object.is(d,old.deps[j])))return;old?.cleanup?.();previous[i]={deps,cleanup:fn()};},
    workspacePayload:()=>({revision:ctx.revision}),hashWorkspaceSnapshot:async value=>JSON.parse(value).revision,workspaceMatches:payload=>payload.revision===ctx.revision,
    syncCloud:async()=>{calls++;},revision:"initial",
    ...Object.fromEntries(fields.map(k=>[k,[]])),...options
  };
  const sandbox=vm.createContext(ctx);
  const script=new vm.Script("(function(){"+effects+"})()");
  function render(updates={}){Object.assign(ctx,updates);effectIndex=0;refIndex=0;script.runInContext(sandbox);}
  async function advance(ms){
    const end=now+ms;
    while(true){
      const pending=[...timers].filter(([,t])=>t.due<=end).sort((a,b)=>a[1].due-b[1].due)[0];
      if(!pending)break;
      const [id,t]=pending;now=t.due;if(t.repeat)t.due+=t.ms;else timers.delete(id);t.fn();await Promise.resolve();await Promise.resolve();
    }
    now=end;await Promise.resolve();await Promise.resolve();
  }
  function visibility(state){document.visibilityState=state;listeners.get("visibilitychange")?.();}
  render();
  return {render,advance,visibility,ctx,calls:()=>calls};
}

test("sync completion alone does not trigger another request",async()=>{
  const h=harness();assert.equal(h.calls(),1);
  h.render({cloudBusy:true});h.render({cloudBusy:false});
  await h.advance(20_000);assert.equal(h.calls(),1);
  await h.advance(280_000);assert.equal(h.calls(),2);
});

test("workspace edits are debounced and unchanged snapshots do not fetch",async()=>{
  const h=harness();await h.advance(1500);assert.equal(h.calls(),1);
  h.render({revision:"edit1",feedPosts:[1]});await h.advance(700);
  h.render({revision:"edit2",feedPosts:[2]});await h.advance(1499);assert.equal(h.calls(),1);
  await h.advance(1);assert.equal(h.calls(),2);
  h.render({lastSyncedSnapshot:"edit2",cloudBusy:false});await h.advance(10_000);assert.equal(h.calls(),2);
});

test("an edit pending during an in-flight request is retried after completion",async()=>{
  const h=harness();await h.advance(1500);
  h.ctx.cloudSyncInFlight.current=true;
  h.render({revision:"edit",feedPosts:[1]});await h.advance(1500);assert.equal(h.calls(),1);
  h.ctx.cloudSyncInFlight.current=false;await h.advance(1500);assert.equal(h.calls(),2);
});

test("hidden tabs and public pages do not automatically sync",async()=>{
  const h=harness();h.visibility("hidden");await h.advance(600_000);assert.equal(h.calls(),1);
  h.visibility("visible");assert.equal(h.calls(),2);
  const p=harness({publicView:true});await p.advance(600_000);assert.equal(p.calls(),0);
});

test("offline and conflicting workspaces stop automatic requests",async()=>{
  const h=harness({isOnline:false});await h.advance(600_000);assert.equal(h.calls(),0);
  h.render({isOnline:true});assert.equal(h.calls(),1);
  h.render({cloudConflict:{version:2}});await h.advance(600_000);assert.equal(h.calls(),1);
});

test("favorite edits are synchronized",async()=>{
  const h=harness();await h.advance(1500);h.render({revision:"favorite",favorites:[1]});await h.advance(1500);assert.equal(h.calls(),2);
});

test("resolving a conflict does not immediately fetch again",async()=>{
  const h=harness({cloudConflict:{version:1}});assert.equal(h.calls(),0);
  h.render({cloudConflict:null,cloudVersion:2});await h.advance(10_000);assert.equal(h.calls(),0);
  await h.advance(290_000);assert.equal(h.calls(),1);
});
