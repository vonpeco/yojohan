import {createDestinationKeyClient} from "../key-client.mjs";
import {createDestinationRecordClient} from "../record-client.mjs";
import {openScopedBackup} from "../../staging/scoped-backup.mjs";
import {rehearseScopedMigration} from "../../staging/migration-rehearsal.mjs";
import {runDestinationImport} from "../scoped-import.mjs";
import {worker} from "./auth.mjs";

export function mountOwnerPanel({owner,getAccessToken}){
 const el=id=>document.getElementById(id),panel=el("owner-panel"),message=el("owner-status");
 const controls=[...panel.querySelectorAll("button,input")];
 const keys=createDestinationKeyClient({origin:worker,owner,getAccessToken});
 let closed=false,busy=false,draft=null,key=null,records=null,review=null;
 const show=s=>{if(!closed)message.textContent=s;};
 function resetReview(){review=null;el("import-summary").textContent="";el("confirm-import").value="";el("import-run").hidden=true;}
 function clearDraft(){draft=null;el("new-code").textContent="";el("confirm-key").value="";el("new-key-area").hidden=true;}
 function clearKey(){key=null;records?.lock();records=null;resetReview();el("import-area").hidden=true;el("archive-file").value="";el("backup-code").value="";el("unlock-code").value="";}
 function unlocked(k){if(closed)return;clearDraft();clearKey();key=k;records=createDestinationRecordClient({origin:worker,owner,key,getAccessToken});el("import-area").hidden=false;el("unlock-area").hidden=true;el("new-key").hidden=true;show("Clave de cuenta desbloqueada. Revisá el respaldo antes de importar.");}
 async function action(fn){if(closed||busy)return;busy=true;controls.forEach(x=>x.disabled=true);try{await fn();}catch{show("Operación no completada. No se sobrescribieron datos. Si se interrumpió una importación, volvé a revisar el mismo archivo y retomala.");}finally{busy=false;if(!closed)controls.forEach(x=>x.disabled=false);}}
 function bind(id,fn){el(id).onclick=()=>void action(fn);}
 bind("key-check",async()=>{clearKey();clearDraft();const wrapped=await keys.read();if(closed)return;el("new-key").hidden=wrapped!==null;el("unlock-area").hidden=wrapped===null;show(wrapped===null?"Todavía no hay una clave definitiva.":"La clave definitiva ya existe.");});
 bind("new-key",async()=>{clearDraft();draft=await keys.prepare();if(closed){draft=null;return;}el("new-code").textContent=draft.recoveryCode;el("new-key-area").hidden=false;show("Guardá esta NUEVA clave fuera de yojohan. No la compartas.");});
 bind("enroll-key",async()=>{if(!draft||el("confirm-key").value.trim()!==draft.recoveryCode){show("La confirmación de la clave no coincide.");return;}el("confirm-key").value="";const k=await keys.enroll({draft,recoveryCodeConfirmed:true});unlocked(k);});
 bind("unlock-key",async()=>{const code=el("unlock-code").value.trim();el("unlock-code").value="";const k=await keys.unlock(code);unlocked(k);});
 bind("import-preview",async()=>{resetReview();if(!key)return;const file=el("archive-file").files?.[0],code=el("backup-code").value.trim();el("backup-code").value="";if(!file||!code||file.size>64*1024*1024){show("Elegí el respaldo cifrado y su clave original.");return;}const archive=JSON.parse(await file.text()),opened=await openScopedBackup(code,archive),plan=await rehearseScopedMigration(opened);if(closed)return;if(plan.conflicts||!plan.records.length){show("El respaldo tiene conflictos o no contiene registros. No se importará.");return;}review={archive,recoveryCode:code,reviewedPlanSha256:plan.planSha256,expectedCount:plan.records.length};el("import-summary").textContent=plan.records.length+" registros · 0 conflictos. Originales multimedia excluidos. Historial de respaldo local y referencias multimedia se conservan en el archivo original. No se publicará ni cambiará el sitio actual.";el("import-run").hidden=false;show("Respaldo verificado. Confirmá únicamente si contiene tus datos vigentes.");});
 bind("import-run",async()=>{if(!review||!key||!records||el("confirm-import").value.trim()!=="IMPORTAR"){show("Escribí IMPORTAR para confirmar.");return;}const input=review;el("confirm-import").value="";show("Verificando destino antes de importar…");try{const result=await runDestinationImport({...input,confirmed:true,owner,key,client:records,onProgress:p=>show("Importación: "+(p.created+p.reused)+" / "+p.total)});if(!closed){resetReview();el("archive-file").value="";show(result.verifiedRecords+" registros verificados mediante lectura y descifrado. Nuevos: "+result.created+". Recuperados de importación anterior: "+result.reused+". Sin activar la sincronización definitiva.");}}finally{resetReview();}});
 panel.hidden=false;
 return ()=>{closed=true;keys.lock();clearDraft();clearKey();controls.forEach(x=>{x.onclick=null;if(x.tagName==="INPUT")x.value="";});message.textContent="";panel.hidden=true;};
}
