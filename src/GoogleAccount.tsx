import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {site,redirectTo,clientOptions,checkDestination,appReturnKey,supabaseUrl,supabasePublishableKey} from "../account-sync/destination/login/auth.mjs";

import {openAccountSession} from "../account-sync/destination/account-session.mjs";
import {createSessionLifecycle,type WorkspaceSession,type WorkspaceSnapshot} from "../account-sync/destination/session-lifecycle.mjs";

type WorkspaceAccess=WorkspaceSession;
const unavailable=async()=>{throw Error("Account unavailable");};
const lockedWorkspace:WorkspaceAccess={unlock:unavailable,refresh:unavailable,edit:unavailable,lock:()=>{}};
type Account={snapshot:WorkspaceSnapshot|null;workspace:WorkspaceAccess;enabled:boolean;verified:boolean;busy:boolean;error:string;login:()=>Promise<void>;logout:()=>Promise<void>};
const noop=async()=>{};
const defaultAccount:Account={snapshot:null,workspace:lockedWorkspace,enabled:false,verified:false,busy:false,error:"",login:noop,logout:noop};
const AccountContext=createContext<Account>(defaultAccount);
let clientPromise:Promise<SupabaseClient>|null=null;
function getClient(){
 return clientPromise??=import("@supabase/supabase-js").then(({createClient})=>createClient(supabaseUrl,supabasePublishableKey,clientOptions(sessionStorage)));
}
export async function getVerifiedFeedSession(){
 if(window.location.origin!==site||window.location.pathname!=="/yojohan/")throw Error("Account unavailable");
 const client=await getClient();
 const {data,error}=await client.auth.getSession();
 if(error||!data.session)throw Error("Session unavailable");
 const owner=data.session.user.id;
 const {draftEditsEnabled}=await checkDestination(client.auth,fetch,{capabilities:true});
 const getAccessToken=async()=>{
  const {data,error}=await client.auth.getSession();
  if(error||data.session?.user.id!==owner)throw Error("Session changed");
  return data.session.access_token;
 };
 await getAccessToken();
 return {owner,getAccessToken,draftEditsEnabled};
}
export function useGoogleAccount(){return useContext(AccountContext);}
export function GoogleAccountProvider({children}:{children:ReactNode}){
 const enabled=window.location.origin===site&&window.location.pathname==="/yojohan/"&&!new URLSearchParams(window.location.search).has("backup-inventory");
 const signingOut=useRef(false),snapshotEpoch=useRef(0);
 const [snapshot,setSnapshot]=useState<WorkspaceSnapshot|null>(null);
 const [lifecycle]=useState(()=>createSessionLifecycle(openAccountSession));
 const [verified,setVerified]=useState(false),[busy,setBusy]=useState(enabled),[error,setError]=useState("");
 useEffect(()=>{
  if(!enabled)return;
  let closed=false,generation=0,verifiedOwner:string|null=null,unsubscribe:()=>void=()=>{},removePageListeners:()=>void=()=>{};
  function revoke(){verifiedOwner=null;snapshotEpoch.current++;lifecycle.revoke();setSnapshot(null);setVerified(false);}
  async function verify(client:SupabaseClient){
   const current=++generation;
   if(closed||signingOut.current)return;
   setBusy(true);setError("");
   try{
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    if(closed||signingOut.current||current!==generation)return;
    if(!data.session){revoke();return;}
    const owner=data.session.user.id;
    if(verifiedOwner!==owner)revoke();
    await checkDestination(client.auth);
    if(!closed&&!signingOut.current&&current===generation){verifiedOwner=owner;lifecycle.setOwner(owner);setVerified(true);}
   }catch{if(!closed&&current===generation){revoke();setError("No se pudo verificar la cuenta.");}}
   finally{if(!closed&&current===generation)setBusy(false);}
  }
  void getClient().then(client=>{
   if(closed)return;
   const {data}=client.auth.onAuthStateChange((event,session)=>{
    if(closed)return;
    if(event==="SIGNED_OUT"){generation++;revoke();setBusy(false);setError("");return;}
    if(!session||session.user.id!==verifiedOwner){generation++;revoke();}
    setTimeout(()=>{if(!closed)void verify(client);},0);
   });
   unsubscribe=()=>data.subscription.unsubscribe();
   const hide=()=>{generation++;revoke();};
   const show=(event:PageTransitionEvent)=>{if(event.persisted&&!closed)void verify(client);};
   window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);
   removePageListeners=()=>{window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show);};
   void verify(client);
  }).catch(()=>{if(!closed){setBusy(false);setError("No se pudo iniciar el acceso.");}});
  return()=>{closed=true;generation++;snapshotEpoch.current++;lifecycle.revoke();unsubscribe();removePageListeners();};
 },[enabled,lifecycle]);
 async function login(){
  if(!enabled||busy)return;
  setBusy(true);setError("");
  try{
   const client=await getClient();
   sessionStorage.setItem(appReturnKey,"1");
   const {error}=await client.auth.signInWithOAuth({provider:"google",options:{redirectTo}});
   if(error)throw error;
  }catch{try{sessionStorage.removeItem(appReturnKey);}catch{}setBusy(false);setError("No se pudo iniciar sesión con Google.");}
 }
 async function logout(){
  if(!enabled||busy)return;
  signingOut.current=true;snapshotEpoch.current++;lifecycle.revoke();setSnapshot(null);setVerified(false);setBusy(true);setError("");
  try{const {error}=await (await getClient()).auth.signOut({scope:"local"});if(error)throw error;}
  catch{setError("No se pudo cerrar la sesión.");}
  finally{signingOut.current=false;setBusy(false);}
 }
 const workspace:WorkspaceAccess=verified?{
  unlock:async code=>{const epoch=snapshotEpoch.current,result=await lifecycle.unlock(getVerifiedFeedSession,code);if(epoch!==snapshotEpoch.current)throw Error("Session changed");setSnapshot(result);return result;},
  refresh:async()=>{const epoch=snapshotEpoch.current,result=await lifecycle.refresh();if(epoch!==snapshotEpoch.current)throw Error("Session changed");setSnapshot(result);return result;},
  edit:async(operation,input)=>{const epoch=snapshotEpoch.current,result=await lifecycle.edit(operation,input);if(epoch!==snapshotEpoch.current)throw Error("Session changed");if(result.ok)setSnapshot(result);return result;},
  lock:()=>{snapshotEpoch.current++;lifecycle.lock();setSnapshot(null);}
 }:lockedWorkspace;
 return <AccountContext.Provider value={{snapshot:verified?snapshot:null,workspace,enabled,verified,busy,error,login,logout}}>{children}</AccountContext.Provider>;
}
export function GoogleAccountButton(){
 const account=useGoogleAccount();
 const [showKey,setShowKey]=useState(false),[unlocking,setUnlocking]=useState(false),[unlockError,setUnlockError]=useState("");
 const key=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!account.verified){setShowKey(false);setUnlockError("");if(key.current)key.current.value="";}},[account.verified]);
 async function unlock(){const code=key.current?.value.trim()??"";if(!code||unlocking)return;if(key.current)key.current.value="";setUnlocking(true);setUnlockError("");
  try{await account.workspace.unlock(code);setShowKey(false);}catch{setUnlockError("No se pudo activar la edición. Revisá tu clave de cuenta.");}finally{setUnlocking(false);}
 }
 if(!account.enabled)return null;
 return <div className="account-inline-access"><button type="button" className="account-entry-link" disabled={account.busy} onClick={()=>void (account.verified?account.logout():account.login())}>{account.busy?"Comprobando…":account.verified?"Cerrar sesión":"Iniciar sesión con Google"}</button>{account.error&&<small role="status">{account.error}</small>}{account.verified&&!account.snapshot&&<><button type="button" className="account-entry-link" disabled={account.busy||unlocking} onClick={()=>setShowKey(v=>!v)}>{showKey?"Cancelar":"Activar edición"}</button>{showKey&&<form onSubmit={e=>{e.preventDefault();void unlock();}}><label htmlFor="account-edit-key">Clave de cuenta</label><input id="account-edit-key" type="password" ref={key} required autoComplete="off" spellCheck={false} disabled={unlocking}/><button type="submit" className="account-entry-link" disabled={unlocking}>{unlocking?"Abriendo…":"Activar"}</button>{unlockError&&<small role="alert">{unlockError}</small>}</form>}</>}</div>;
}
