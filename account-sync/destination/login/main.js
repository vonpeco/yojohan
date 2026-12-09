import {createClient} from "@supabase/supabase-js";
import {site,redirectTo,clientOptions,checkDestination} from "./auth.mjs";
const status=document.querySelector("#status"),login=document.querySelector("#login"),logout=document.querySelector("#logout");
const show=s=>{status.textContent=s;};
async function start(){
 if(location.origin!==site||location.pathname!=="/yojohan/account/")throw Error("Abrí la dirección oficial de acceso.");
 const {auth}=createClient("https://lqkgpctqfhlsdkcpftci.supabase.co","sb_publishable_mB7Rm-Z9fcW-koizK2n-_w_ZANXFw-8",clientOptions(sessionStorage));
 let generation=0;
 async function render(){
  const current=++generation;
  const {data,error}=await auth.getSession();
  if(current!==generation)return;
  if(error){show("No se pudo recuperar la sesión.");login.hidden=false;return;}
  if(!data?.session){show("Iniciá sesión para comprobar tu cuenta.");login.hidden=false;logout.hidden=true;return;}
  login.hidden=true;logout.hidden=false;show("Verificando acceso…");
  try{await checkDestination(auth);if(current===generation)show("Cuenta Google y base definitiva verificadas. No se importaron datos.");}
  catch(e){if(current===generation)show(e instanceof Error?e.message:"No se pudo comprobar el acceso.");}
 }
 login.onclick=async()=>{login.disabled=true;try{const {error}=await auth.signInWithOAuth({provider:"google",options:{redirectTo}});if(error)throw error;}catch{show("No se pudo iniciar el acceso con Google.");login.disabled=false;}};
 logout.onclick=async()=>{++generation;logout.disabled=true;try{const {error}=await auth.signOut({scope:"local"});if(error)throw error;await render();}catch{show("No se pudo cerrar la sesión.");}finally{logout.disabled=false;}};
 auth.onAuthStateChange(()=>{setTimeout(()=>void render(),0);});
 await render();
}
void start().catch(()=>show("No se pudo iniciar el acceso."));
