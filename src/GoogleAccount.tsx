import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {isAccountAppLocation,redirectTo,clientOptions,createAuthStorage,verifiedSessionOptions,appReturnKey,supabaseUrl,supabasePublishableKey} from "../account-sync/destination/login/auth.mjs";

import {loadDeviceKey,forgetDeviceKey} from "../account-sync/destination/trusted-device.mjs";
import {openAccountSession} from "../account-sync/destination/account-session.mjs";
import {createSessionLifecycle,type WorkspaceSession,type WorkspaceSnapshot,type SessionOptions} from "../account-sync/destination/session-lifecycle.mjs";

type WorkspaceAccess=WorkspaceSession;
const unavailable=async()=>{throw Error("Account unavailable");};
const lockedWorkspace:WorkspaceAccess={unlock:unavailable,refresh:unavailable,edit:unavailable,lock:()=>{}};
type Account={snapshot:WorkspaceSnapshot|null;workspace:WorkspaceAccess;enabled:boolean;verified:boolean;busy:boolean;error:string;login:(remember?:boolean)=>Promise<void>;logout:()=>Promise<void>;trusted:boolean;forgetDevice:()=>Promise<void>;retryDevice:()=>void};
const noop=async()=>{};
const defaultAccount:Account={snapshot:null,workspace:lockedWorkspace,enabled:false,verified:false,busy:false,error:"",login:noop,logout:noop,trusted:false,forgetDevice:noop,retryDevice:()=>{}};
const AccountContext=createContext<Account>(defaultAccount);
let clientPromise:Promise<SupabaseClient>|null=null;
const authStorage=()=>createAuthStorage(sessionStorage,localStorage);
function getClient(){
 return clientPromise??=import("@supabase/supabase-js").then(({createClient})=>createClient(supabaseUrl,supabasePublishableKey,clientOptions(authStorage())));
}
export async function getVerifiedFeedSession(){
 if(!isAccountAppLocation(window.location.origin,window.location.pathname,window.location.search))throw Error("Account unavailable");
 const client=await getClient();
 const {data,error}=await client.auth.getSession();
 if(error||!data.session)throw Error("Session unavailable");
 return verifiedSessionOptions(client.auth,data.session.user.id);
}
export function useGoogleAccount(){return useContext(AccountContext);}
export function GoogleAccountProvider({children}:{children:ReactNode}){
 const enabled=isAccountAppLocation(window.location.origin,window.location.pathname,window.location.search);
 const signingOut=useRef(false),snapshotEpoch=useRef(0),verifiedConnection=useRef<SessionOptions|null>(null);
 const [snapshot,setSnapshot]=useState<WorkspaceSnapshot|null>(null);
 const [lifecycle]=useState(()=>createSessionLifecycle(openAccountSession));
 const [deviceOwner,setDeviceOwner]=useState<string|null>(null),[trusted,setTrusted]=useState(false),[restoring,setRestoring]=useState(false);
 const [verified,setVerified]=useState(false),[busy,setBusy]=useState(enabled),[error,setError]=useState("");
 const [restoreAttempt,setRestoreAttempt]=useState(0);
 useEffect(()=>{
  if(!enabled)return;
  let closed=false,generation=0,verifiedOwner:string|null=null,unsubscribe:()=>void=()=>{},removePageListeners:()=>void=()=>{};
  function revoke(){verifiedOwner=null;verifiedConnection.current=null;snapshotEpoch.current++;lifecycle.revoke();setSnapshot(null);setVerified(false);setDeviceOwner(null);setTrusted(false);setRestoring(false);}
  async function verify(client:SupabaseClient){
   const current=++generation;
   if(closed||signingOut.current)return;
   if(!verifiedOwner)setBusy(true);setError("");
   try{
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    if(closed||signingOut.current||current!==generation)return;
    if(!data.session){revoke();return;}
    const owner=data.session.user.id;
    if(verifiedOwner!==owner)revoke();
    const connection=await verifiedSessionOptions(client.auth,owner);
    if(!closed&&!signingOut.current&&current===generation){const first=verifiedOwner!==owner;verifiedConnection.current=connection;verifiedOwner=owner;lifecycle.setOwner(owner);if(first)setRestoring(true);setDeviceOwner(owner);setVerified(true);}
   }catch{if(!closed&&current===generation){revoke();setError("No se pudo verificar la cuenta.");}}
   finally{if(!closed&&current===generation)setBusy(false);}
  }
  void getClient().then(client=>{
   if(closed)return;
   let initialStarted=false;
   const initial=()=>{if(!closed&&!initialStarted){initialStarted=true;void verify(client);}};
   const {data}=client.auth.onAuthStateChange((event,session)=>{
    if(closed)return;
    if(event==="INITIAL_SESSION"){setTimeout(initial,0);return;}
    if(event==="SIGNED_OUT"){generation++;revoke();setBusy(false);setError("");return;}
    if(!session||session.user.id!==verifiedOwner){generation++;revoke();}
    setTimeout(()=>{if(!closed)void verify(client);},0);
   });
   unsubscribe=()=>data.subscription.unsubscribe();
   const hide=()=>{generation++;revoke();};
   const show=(event:PageTransitionEvent)=>{if(event.persisted&&!closed)void verify(client);};
   window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);
   removePageListeners=()=>{window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show);};
   initial();
  }).catch(()=>{if(!closed){setBusy(false);setError("No se pudo iniciar el acceso.");}});
  return()=>{closed=true;generation++;verifiedConnection.current=null;snapshotEpoch.current++;lifecycle.revoke();unsubscribe();removePageListeners();};
 },[enabled,lifecycle]);
 useEffect(()=>{
  if(!deviceOwner||!verified)return;
  let cancelled=false;const epoch=snapshotEpoch.current;
  const active=()=>!cancelled&&epoch===snapshotEpoch.current&&!signingOut.current;
  setRestoring(true);setError("");
  void (async()=>{
   try{
    const key=await loadDeviceKey(deviceOwner);
    if(!active())return;
    setTrusted(!!key);
    if(!key)return;
    // Restoring a device key must not override the current Google session preference.
    const connection=verifiedConnection.current;
    if(!connection||connection.owner!==deviceOwner)throw Error("Session changed");
    // Initial restoration uses the verification just completed above; retries recheck.
    const restoreSession=()=>restoreAttempt===0?Promise.resolve(connection):getVerifiedFeedSession();
    const result=await lifecycle.unlock(restoreSession,undefined);
    if(active())setSnapshot(result);
   }catch{if(active())setError("No se pudo abrir la sesión recordada. Reintentá antes de volver a ingresar la clave.");}
   finally{if(active())setRestoring(false);}
  })();
  return()=>{cancelled=true;};
 },[deviceOwner,verified,lifecycle,restoreAttempt]);
 function retryDevice(){if(verified&&deviceOwner&&trusted&&!snapshot&&!busy&&!restoring){setRestoring(true);setError("");setRestoreAttempt(n=>n+1);}}
 async function forgetDevice(){
  if(!verified||!deviceOwner||busy||restoring)return;
  setRestoring(true);setError("");
  const epoch=++snapshotEpoch.current;lifecycle.lock();setSnapshot(null);
  try{await forgetDeviceKey(deviceOwner);authStorage().setRemembered(false);if(epoch===snapshotEpoch.current)setTrusted(false);}
  catch{if(epoch===snapshotEpoch.current)setError("No se pudo olvidar este dispositivo. Borrá los datos del sitio en el navegador o reintentá.");}
  finally{if(epoch===snapshotEpoch.current)setRestoring(false);}
 }
 async function login(remember=false){
  if(!enabled||busy)return;
  setBusy(true);setError("");
  try{
   authStorage().setRemembered(remember);
   const client=await getClient();
   sessionStorage.setItem(appReturnKey,window.location.pathname);
   const {error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo}});
   if(error)throw error;
  }catch{try{sessionStorage.removeItem(appReturnKey);}catch{}setBusy(false);setError("No se pudo iniciar sesión con Google.");}
 }
 async function logout(){
  if(!enabled||busy)return;
  signingOut.current=true;verifiedConnection.current=null;snapshotEpoch.current++;lifecycle.revoke();setSnapshot(null);setVerified(false);setDeviceOwner(null);setTrusted(false);setRestoring(false);setBusy(true);setError("");
  try{const {error}=await (await getClient()).auth.signOut({scope:"local"});if(error)throw error;}
  catch{setError("No se pudo cerrar la sesión.");}
  finally{signingOut.current=false;setBusy(false);}
 }
 const workspace:WorkspaceAccess=verified?{
  unlock:async(code,remember=false)=>{if(restoring||!deviceOwner)throw Error("Account unavailable");const epoch=snapshotEpoch.current,result=await lifecycle.unlock(getVerifiedFeedSession,code,remember);if(epoch!==snapshotEpoch.current)throw Error("Session changed");setSnapshot(result);if(remember){const saved=await loadDeviceKey(deviceOwner);if(epoch===snapshotEpoch.current){setTrusted(!!saved);if(saved){try{authStorage().setRemembered(true);}catch{setError("La edición quedó recordada, pero el navegador no pudo conservar Google.");}}if(!saved)setError("Sesión abierta. El navegador no pudo recordar este dispositivo.");}}return result;},
  refresh:async()=>{const epoch=snapshotEpoch.current,result=await lifecycle.refresh();if(epoch!==snapshotEpoch.current)throw Error("Session changed");setSnapshot(result);return result;},
  edit:async(operation,input)=>{const epoch=snapshotEpoch.current,result=await lifecycle.edit(operation,input);if(epoch!==snapshotEpoch.current)throw Error("Session changed");if(result.ok)setSnapshot(result);return result;},
  lock:()=>{snapshotEpoch.current++;lifecycle.lock();setSnapshot(null);}
 }:lockedWorkspace;
 return <AccountContext.Provider value={{snapshot:verified?snapshot:null,workspace,enabled,verified,busy:busy||restoring,error,login,logout,trusted,forgetDevice,retryDevice}}>{children}</AccountContext.Provider>;
}
export function GoogleAccountButton(){
 const account=useGoogleAccount();
 // A personal device can keep the login and the separate non-extractable key.
 // The owner can opt out before OAuth, including on a shared browser.
 const [keepLogin,setKeepLogin]=useState(true),[loginRequested,setLoginRequested]=useState(false);
 const [remember,setRemember]=useState(false);
 const [unlocking,setUnlocking]=useState(false),[unlockError,setUnlockError]=useState("");
 const key=useRef<HTMLInputElement>(null);
 useEffect(()=>{
  if(account.verified){setRemember(authStorage().remembered());}
  else {setUnlockError("");if(key.current)key.current.value="";}
 },[account.verified,account.trusted]);
 async function unlock(){
  const code=key.current?.value.trim()??"";
  if(!code||unlocking||account.busy)return;
  if(key.current)key.current.value="";
  setUnlocking(true);setUnlockError("");
  try{await account.workspace.unlock(code,remember);}
  catch{setUnlockError("No se pudo abrir la cuenta. Revisá la clave o reintentá.");}
  finally{setUnlocking(false);}
 }
 if(!account.enabled)return null;
 const opening=account.busy&&!account.snapshot;
 const quietOpening=opening&&!loginRequested;
 const needsRecovery=account.verified&&!account.snapshot&&!account.busy;
 const recoveryForm=<form className="account-recovery-form" onSubmit={e=>{e.preventDefault();void unlock();}}>
  <small>Usá tu clave solo si este dispositivo no puede abrir tus datos guardados.</small>
  <label htmlFor="account-edit-key">Clave de recuperación</label>
  <input id="account-edit-key" type="password" ref={key} required autoComplete="off" spellCheck={false} disabled={unlocking||account.busy}/>
  <label className="account-remember"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)} disabled={unlocking||account.busy}/>Recordar este dispositivo</label>
  <button type="submit" className="account-entry-link" disabled={unlocking||account.busy}>{unlocking?"Abriendo…":"Abrir cuenta"}</button>
  {unlockError&&<small role="alert">{unlockError}</small>}
 </form>;
 return <div className="account-inline-access" aria-busy={opening||unlocking} style={quietOpening?{visibility:"hidden"}:undefined}>
  <button type="button" className="account-entry-link" disabled={account.busy||unlocking} onClick={()=>{if(account.verified){void account.logout();return;}setLoginRequested(true);void account.login(keepLogin);}}>{opening&&loginRequested?"Iniciando sesión…":account.verified?"Cerrar sesión":"Iniciar sesión con Google"}</button>
  {!account.verified&&!account.busy&&<label className="account-remember"><input type="checkbox" checked={keepLogin} onChange={e=>setKeepLogin(e.target.checked)}/>Mantener sesión en este dispositivo</label>}
  {account.error&&<small role="status">{account.error}</small>}
  {account.verified&&account.snapshot&&account.trusted&&<details className="account-device-options"><summary>Dispositivo</summary><button type="button" className="account-entry-link" disabled={account.busy||unlocking} onClick={()=>{if(window.confirm("Olvidar este dispositivo? Necesitarás tu clave para volver a abrir la cuenta."))void account.forgetDevice();}}>Olvidar este dispositivo</button></details>}
  {needsRecovery&&<>{account.trusted&&<button type="button" className="account-entry-link" disabled={unlocking} onClick={account.retryDevice}>Reintentar acceso</button>}<details className="account-device-options" id="account-recovery-options"><summary>Recuperar acceso</summary>{recoveryForm}</details></>}
 </div>;
}
