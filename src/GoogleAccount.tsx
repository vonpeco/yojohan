import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {site,redirectTo,clientOptions,checkDestination,appReturnKey,supabaseUrl,supabasePublishableKey} from "../account-sync/destination/login/auth.mjs";

type Account={enabled:boolean;verified:boolean;busy:boolean;error:string;login:()=>Promise<void>;logout:()=>Promise<void>};
const noop=async()=>{};
const defaultAccount:Account={enabled:false,verified:false,busy:false,error:"",login:noop,logout:noop};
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
 const [verified,setVerified]=useState(false),[busy,setBusy]=useState(enabled),[error,setError]=useState("");
 useEffect(()=>{
  if(!enabled)return;
  let closed=false,generation=0,unsubscribe:()=>void=()=>{};
  async function verify(client:SupabaseClient){
   const current=++generation;
   if(closed)return;
   setVerified(false);setBusy(true);setError("");
   try{
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    if(!data.session)return;
    await checkDestination(client.auth);
    if(!closed&&current===generation)setVerified(true);
   }catch{if(!closed&&current===generation)setError("No se pudo verificar la cuenta.");}
   finally{if(!closed&&current===generation)setBusy(false);}
  }
  void getClient().then(client=>{
   if(closed)return;
   const {data}=client.auth.onAuthStateChange(event=>{
    if(closed)return;
    if(event==="SIGNED_OUT"){generation++;setVerified(false);setBusy(false);setError("");return;}
    setTimeout(()=>{if(!closed)void verify(client);},0);
   });
   unsubscribe=()=>data.subscription.unsubscribe();
   void verify(client);
  }).catch(()=>{if(!closed){setBusy(false);setError("No se pudo iniciar el acceso.");}});
  return()=>{closed=true;generation++;unsubscribe();};
 },[enabled]);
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
  setVerified(false);setBusy(true);setError("");
  try{const {error}=await (await getClient()).auth.signOut({scope:"local"});if(error)throw error;}
  catch{setError("No se pudo cerrar la sesión.");}
  finally{setBusy(false);}
 }
 return <AccountContext.Provider value={{enabled,verified,busy,error,login,logout}}>{children}</AccountContext.Provider>;
}
export function GoogleAccountButton(){
 const account=useGoogleAccount();
 if(!account.enabled)return null;
 return <div className="account-inline-access"><button type="button" className="account-entry-link" disabled={account.busy} onClick={()=>void (account.verified?account.logout():account.login())}>{account.busy?"Comprobando…":account.verified?"Cerrar sesión":"Iniciar sesión con Google"}</button>{account.error&&<small role="status">{account.error}</small>}</div>;
}
