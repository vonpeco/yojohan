// Standalone demo: no auth, account data, storage or network adapters.
import {createEncryptedBackup,openEncryptedBackup} from "../backup-archive.mjs";
import {composeBackupReaders} from "../backup-readers.mjs";
import {requiredSources} from "../backup-manifest.mjs";
const $=id=>document.getElementById(id);
const owner="00000000-0000-4000-8000-000000000001",workspaceId="a".repeat(32);
const media={kind:"cloudinary",format:"png",mediaId:"feed/"+workspaceId+"/00000000-0000-4000-8000-000000000001"};
const enc=new TextEncoder();
const post={id:"demo-post",text:"Publicación ficticia",media};
const labels={workspaceLocal:"Espacio local",workspaceCloud:"Espacio en la nube",stacksLocal:"Stacks locales",stacksCloud:"Stacks en la nube",plannerLocal:"Planner local",plannerCloud:"Planner en la nube",publications:"Publicaciones",askQuestions:"Ask Peco",askSettings:"Configuración de Ask Peco",feedLikes:"Likes",feedComments:"Comentarios",feedCommentSettings:"Moderación",mediaReferences:"Referencias multimedia",mediaArchive:"Imágenes alojadas",localRecovery:"Historial local",browserPreferences:"Preferencias"};
function readers(){
 const values={workspaceLocal:{feedPosts:[post]},workspaceCloud:{version:1,payload:{feedPosts:[post]}},publications:[{slug:"demo",publication:{feedPosts:[post]}}],localRecovery:{checkpoints:[],recovery:null}};
 const sourceReaders=new Map(requiredSources.filter(s=>!["mediaReferences","mediaArchive"].includes(s)).map(s=>[s,async()=>({complete:true,recordCount:Object.hasOwn(values,s)?1:0,bytes:enc.encode(JSON.stringify(values[s]??[]))})]));
 // Tiny synthetic PNG; no production service is accessed.
 const png=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII="),c=>c.charCodeAt(0));
 return composeBackupReaders({workspaceId,sourceReaders,readProviderInventory:async()=>({complete:true,assets:[media]}),readImage:async()=>png});
}
let generated=null,busy=false;
function status(message){$("status").textContent=message;}
function refresh(){
 $("generate").disabled=busy;
 $("verify").disabled=busy;
 $("clear").disabled=busy;
 $("confirmed").disabled=busy;
 $("download").disabled=busy||!generated||!$("confirmed").checked;
}
function discard(){
 generated=null;$("recovery").textContent="";$("confirmed").checked=false;$("generated").hidden=true;refresh();
}
function clearPreview(){$("sources").replaceChildren();$("preview").hidden=true;}
$("confirmed").addEventListener("change",refresh);
$("clear").addEventListener("click",()=>{discard();status("Copia descartada de la interfaz.");});
$("generate").addEventListener("click",async()=>{
 if(busy)return;discard();busy=true;refresh();status("Generando copia de prueba…");
 try{
  const result=await createEncryptedBackup(owner,readers());
  if(!result.ok)throw Error("Incomplete backup");
  generated=result.archive;
  $("recovery").textContent=result.recoveryCode;$("generated").hidden=false;
  status("Copia cifrada generada. Guardá la clave antes de descargar.");
 }catch{status("No se pudo generar una copia completa.");}
 finally{busy=false;refresh();}
});
$("download").addEventListener("click",()=>{
 if(busy||!generated||!$("confirmed").checked)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(generated)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="yojohan-respaldo-DEMO.json";document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 status("Descarga iniciada. Conservá la clave por separado.");
});
$("file").addEventListener("change",clearPreview);
$("code").addEventListener("input",clearPreview);
$("verify").addEventListener("click",async()=>{
 if(busy)return;clearPreview();const file=$("file").files?.[0],code=$("code").value.trim();
 $("code").value="";
 if(!file||file.size>64*1024*1024||! /^[a-f0-9]{64}$/i.test(code)){status("Seleccioná un archivo válido y su clave.");return;}
 busy=true;refresh();status("Verificando integridad…");
 try{
  const restored=await openEncryptedBackup(owner,code,JSON.parse(await file.text()));
  if(!restored.verification.artifactsVerified)throw Error("Not verified");
  for(const item of restored.manifest.sources){const li=document.createElement("li");li.textContent=(labels[item.source]??item.source)+" · "+item.recordCount+" registros";$("sources").append(li);}
  $("preview").hidden=false;status("Respaldo verificado: 16 fuentes. No se restauró ningún registro.");
 }catch{clearPreview();status("No se pudo verificar: archivo alterado, incompatible o clave incorrecta.");}
 finally{busy=false;refresh();}
});
refresh();
