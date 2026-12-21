import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createSessionLifecycle} from "../account-sync/destination/session-lifecycle.mjs";
const options=owner=>async()=>({owner,getAccessToken:async()=>"test",draftEditsEnabled:true});
function fixture(){
 let opened=0,locked=0,edits=0,revision=0;
 const lifecycle=createSessionLifecycle(()=>{opened++;return {async unlock(){return {revision};},async refresh(){return {revision};},async edit(){edits++;return {ok:true,revision:++revision};},lock(){locked++;}};});
 return {lifecycle,counts:()=>({opened,locked,edits})};
}
test("same verified account shares one session; different account requires a new unlock",async()=>{
 const {lifecycle,counts}=fixture();
 await assert.rejects(lifecycle.unlock(options("a"),"test"),/unavailable/);
 lifecycle.setOwner("a");await assert.rejects(lifecycle.unlock(options("b"),"test"),/changed/);
 await lifecycle.unlock(options("a"),"test");lifecycle.setOwner("a");
 assert.equal((await lifecycle.edit("challengeName",{expectedRevision:0})).revision,1);
 assert.equal((await lifecycle.edit("feedText",{expectedRevision:1})).revision,2);
 assert.deepEqual(counts(),{opened:1,locked:0,edits:2});
 lifecycle.setOwner("b");await assert.rejects(lifecycle.refresh(),/locked/);
 await lifecycle.unlock(options("b"),"test");lifecycle.revoke();
 assert.deepEqual(counts(),{opened:2,locked:2,edits:2});
 await assert.rejects(lifecycle.edit("feedText",{expectedRevision:2}),/locked/);
});
test("revocation prevents a delayed verification from opening a session",async()=>{
 const {lifecycle,counts}=fixture();lifecycle.setOwner("a");
 let resolve;const pending=lifecycle.unlock(()=>new Promise(r=>{resolve=r}),"test");
 lifecycle.revoke();resolve({owner:"a"});await assert.rejects(pending,/changed/);
 assert.equal(counts().opened,0);
});
test("late decrypted results are discarded on account change",async()=>{
 let release,locked=false;
 const lifecycle=createSessionLifecycle(()=>({unlock:async()=>({revision:0}),refresh:()=>new Promise(r=>{release=r}),lock(){locked=true;}}));
 lifecycle.setOwner("a");await lifecycle.unlock(options("a"),"test");const pending=lifecycle.refresh();
 lifecycle.setOwner("b");release({revision:0});await assert.rejects(pending,/changed/);assert.equal(locked,true);
});
test("root provider owns the session without adding a new screen or storing private data",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const provider=read("src/GoogleAccount.tsx"),page=read("src/PublicPage.tsx"),lifecycle=read("account-sync/destination/session-lifecycle.mjs");
 assert.ok(provider.includes("createSessionLifecycle(openAccountSession)"));assert.ok(provider.includes("lifecycle.setOwner(owner)"));assert.ok(provider.includes("lifecycle.revoke();setSnapshot(null);setVerified(false)"));
 assert.ok(provider.includes('window.addEventListener("pagehide",hide)'));
 assert.ok(!lifecycle.includes("localStorage"));assert.ok(!lifecycle.includes("sessionStorage"));
 assert.ok(!page.includes("OriginalAccountFeed"));assert.ok(!page.includes("FeedWrapper"));
});

test("trusted device unlock is available only after verification and keeps revocation checks",async()=>{
 const calls=[];const lifecycle=createSessionLifecycle(()=>({unlock:async(code,remember)=>{calls.push([code,remember]);return {revision:0};},lock(){}}));
 await assert.rejects(lifecycle.unlock(options("a"),undefined),/unavailable/);
 lifecycle.setOwner("a");
 await assert.rejects(lifecycle.unlock(options("b"),undefined),/changed/);
 await lifecycle.unlock(options("a"),"recovery",true);
 lifecycle.lock();
 await lifecycle.unlock(options("a"),undefined);
 assert.deepEqual(calls,[["recovery",true],[undefined,false]]);
 lifecycle.revoke();
 await assert.rejects(lifecycle.unlock(options("a"),undefined),/unavailable/);
});


test("ordinary Google access presents one sign-in flow and no edit-recovery step on trusted devices",()=>{
 const provider=readFileSync(new URL("../src/GoogleAccount.tsx",import.meta.url),"utf8");
 assert.ok(provider.includes('await lifecycle.unlock(restoreSession,undefined)'));
 assert.ok(!provider.includes('Recuperando edición'));
 assert.ok(!provider.includes('Activar edición'));
 assert.ok(provider.includes('opening&&loginRequested?"Iniciando sesión…"'));
 assert.ok(provider.includes('const needsRecovery=account.verified&&!account.snapshot&&!account.busy'));
 assert.ok(provider.includes('needsRecovery&&<>{account.trusted&&'));
 assert.ok(provider.includes('<details className="account-device-options" id="account-recovery-options"><summary>Recuperar acceso</summary>{recoveryForm}</details>'));
 assert.ok(!provider.includes(':recoveryForm)}'));
 assert.ok(provider.includes('Recordar este dispositivo'));
 // Restoring a local encryption key cannot opt a shared browser back into
 // persistent OAuth storage; that setting is chosen at login or enrollment.
 const restoration=provider.slice(provider.indexOf('const key=await loadDeviceKey(deviceOwner)'),provider.indexOf('function retryDevice()'));
 assert.ok(!restoration.includes('setRemembered(true)'));
 assert.ok(provider.includes('if(epoch!==snapshotEpoch.current)throw Error("Session changed")'));
});

test("seasonal publication action exposes locked account state without publishing browser choices",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const planner=read("src/SeasonalPlanner.tsx"),page=read("src/PublicPage.tsx");
 assert.ok(planner.includes('disabled={!onPublish||syncBusy||!accountChoices||accountBlocked||hasPending}'));
 assert.ok(planner.includes('ownerAccess==="locked"'));
 assert.ok(planner.includes('onPublish(publicChoices(accountChoices))'));
 assert.ok(page.includes('account.snapshot?"ready":account.busy?undefined:"locked"'));
});

test("automatic session restoration is quiet, deduplicated and reuses only the current verified connection",()=>{
 const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
 const provider=read("src/GoogleAccount.tsx"),page=read("src/PublicPage.tsx");
 assert.ok(provider.includes('if(event==="INITIAL_SESSION"){setTimeout(initial,0);return;}'));
 assert.ok(provider.includes('if(!closed&&!initialStarted){initialStarted=true;void verify(client);}'));
 assert.ok(provider.includes('const quietOpening=opening&&!loginRequested'));
 assert.ok(provider.includes('visibility:"hidden"'));
 assert.ok(page.includes('account.verified&&!account.snapshot&&!account.busy?" mobile-account-open"'));
 assert.ok(provider.includes('restoreSession=()=>restoreAttempt===0?Promise.resolve(connection):getVerifiedFeedSession()'));
 assert.ok(provider.includes('if(!connection||connection.owner!==deviceOwner)throw Error("Session changed")'));
});
