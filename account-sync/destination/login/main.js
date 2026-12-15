import {mountOwnerPanel} from "./owner-panel.js";
import {createClient} from "@supabase/supabase-js";
import {site,appBase,accountPath,redirectTo,clientOptions,createAuthStorage,checkDestination,consumeAppReturnPath,appReturnKey,supabaseUrl,supabasePublishableKey} from "./auth.mjs";
const status=document.querySelector("#status"),login=document.querySelector("#login"),logout=document.querySelector("#logout");
const show=s=>{status.textContent=s;};
async function start(){
 if(location.origin!==site||location.pathname!==accountPath)throw Error("Abrí la dirección oficial de acceso.");
 const oauthCallback=new URLSearchParams(location.search).has("code");
 const {auth}=createClient(supabaseUrl,supabasePublishableKey,clientOptions(createAuthStorage(sessionStorage,localStorage)));
 let generation=0,activeOwner=null,closePanel=null;
 function clearPanel(){closePanel?.();closePanel=null;activeOwner=null;}
 async function render(){
  const current=++generation;
  const {data,error}=await auth.getSession();
  if(current!==generation)return;
  if(error){clearPanel();show("No se pudo recuperar la sesión.");login.hidden=false;return;}
  if(!data?.session){clearPanel();show("Iniciá sesión para comprobar tu cuenta.");login.hidden=false;logout.hidden=true;return;}
  login.hidden=true;logout.hidden=false;
  const owner=data.session.user.id;
  if(activeOwner===owner&&closePanel)return;
  clearPanel();show("Verificando acceso…");
  try{const capabilities=await checkDestination(auth,fetch,{capabilities:true});if(current===generation){const returnPath=consumeAppReturnPath(sessionStorage);if(returnPath){location.replace(site+returnPath);return;}if(oauthCallback){location.replace(site+appBase);return;}show("Cuenta Google y base definitiva verificadas.");activeOwner=owner;closePanel=mountOwnerPanel({owner,draftEditsEnabled:capabilities.draftEditsEnabled,getAccessToken:async()=>{const {data,error}=await auth.getSession();if(error||activeOwner!==owner||data?.session?.user.id!==owner)throw Error("Session changed");return data.session.access_token;}});}}
  catch(e){if(current===generation)show(e instanceof Error?e.message:"No se pudo comprobar el acceso.");}
 }
 login.onclick=async()=>{login.disabled=true;try{sessionStorage.setItem(appReturnKey,"1");const {error}=await auth.signInWithOAuth({provider:"google",options:{redirectTo}});if(error)throw error;}catch{try{sessionStorage.removeItem(appReturnKey);}catch{}show("No se pudo iniciar el acceso con Google.");login.disabled=false;}};
 logout.onclick=async()=>{++generation;clearPanel();logout.disabled=true;try{const {error}=await auth.signOut({scope:"local"});if(error)throw error;await render();}catch{show("No se pudo cerrar la sesión.");}finally{logout.disabled=false;}};
 auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT")clearPanel();setTimeout(()=>void render(),0);});
 window.addEventListener("pagehide",clearPanel);
 await render();
}
void start().catch(()=>show("No se pudo iniciar el acceso."));
