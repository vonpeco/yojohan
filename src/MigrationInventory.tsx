import {useRef,useState} from "react";
import {inspectOwnerBrowser,prepareOwnerScopedBackup,openScopedBackup,previewOwnerMigration,type MigrationPreview,type ScopedArchive} from "../account-sync/staging/legacy-browser-inventory.mjs";
import "./migration-inventory.css";

const names:Record<string,string>={
 workspaceLocal:"Challenges, Feed y datos locales",workspaceCloud:"Espacio cifrado en la nube",
 stacksLocal:"Stacks locales",stacksCloud:"Stacks en la nube",plannerLocal:"Seasonal Planner local",plannerCloud:"Seasonal Planner en la nube",
 publications:"Publicaciones públicas",askQuestions:"Preguntas de Ask Peco",askSettings:"Ajustes de Ask Peco",
 feedLikes:"Likes del Feed",feedComments:"Comentarios del Feed",feedCommentSettings:"Ajustes de comentarios",
 mediaReferences:"Referencias de imágenes",mediaArchive:"Archivos multimedia",localRecovery:"Historial de respaldos locales",browserPreferences:"Preferencias del navegador"
};
type Report=Awaited<ReturnType<typeof inspectOwnerBrowser>>;
export default function MigrationInventory({hasWorkspace}:{hasWorkspace:boolean}){
 const [slug,setSlug]=useState("vonpeco-challenges");
 const [includePrivate,setIncludePrivate]=useState(false);
 const [busy,setBusy]=useState(false),[report,setReport]=useState<Report|null>(null),[error,setError]=useState("");
 const inFlight=useRef(false);
 const [excludeMedia,setExcludeMedia]=useState(false);
 const [sealed,setSealed]=useState<{recoveryCode:string;archive:ScopedArchive}|null>(null);
 const [confirmation,setConfirmation]=useState("");
 const [verifyCode,setVerifyCode]=useState("");
 const [verifyFile,setVerifyFile]=useState<File|null>(null);
 const [backupMessage,setBackupMessage]=useState("");
 const [preview,setPreview]=useState<MigrationPreview|null>(null);
 async function simulate(){
  if(inFlight.current||!verifyFile||!verifyCode.trim())return;
  inFlight.current=true;setBusy(true);setPreview(null);setBackupMessage("");
  try{if(verifyFile.size>64*1024*1024)throw Error("Archivo demasiado grande");setPreview(await previewOwnerMigration(verifyCode.trim(),JSON.parse(await verifyFile.text())));setBackupMessage("Simulación local terminada. No se importó ni modificó ningún dato.");}
  catch(e){const message=e instanceof Error?e.message:"";const safe=/^(Unsupported (legacy identity|workspace shape|collection|record payload|array record|workspace map|local\/cloud selections|selections)|Duplicate source record identity|Invalid external anime identity|Unknown or duplicate selection scope|Invalid stack|Invalid browser preferences|Verified backup required)$/.test(message)?message:"No se pudo abrir o interpretar el respaldo";setBackupMessage("Simulación bloqueada: "+safe+". No se modificaron los datos.");}
  finally{setVerifyCode("");setVerifyFile(null);inFlight.current=false;setBusy(false);}
 }
 async function prepare(){
  if(inFlight.current||!hasWorkspace||!excludeMedia)return;
  inFlight.current=true;setBusy(true);setSealed(null);setConfirmation("");setBackupMessage("");
  try{setSealed(await prepareOwnerScopedBackup({location:window.location,storage:window.localStorage,indexedDB:window.indexedDB,slug}));setBackupMessage("Las 15 fuentes del alcance coincidieron y el archivo cifrado pudo abrirse en memoria.");}
  catch{setBackupMessage("No se pudo preparar el respaldo: alguna fuente cambió o no está disponible. No se descargó ni modificó nada.");}
  finally{inFlight.current=false;setBusy(false);}
 }
 function download(){
  if(!sealed||confirmation.trim()!==sealed.recoveryCode)return;
  const blob=new Blob([JSON.stringify(sealed.archive)],{type:"application/json"}),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download="yojohan-respaldo-cifrado-"+sealed.archive.id+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  setSealed(null);setConfirmation("");setBackupMessage("Descarga iniciada. Verificá el archivo guardado con su clave de recuperación.");
 }
 async function verify(){
  if(inFlight.current||!verifyFile||!verifyCode.trim())return;
  inFlight.current=true;setBusy(true);setBackupMessage("");
  try{if(verifyFile.size>64*1024*1024)throw Error("Archivo demasiado grande");await openScopedBackup(verifyCode.trim(),JSON.parse(await verifyFile.text()));setBackupMessage("Archivo verificado: las 15 fuentes del alcance se descifraron y coinciden con sus hashes. Originales multimedia excluidos. No se restauraron datos en la aplicación.");}
  catch{setBackupMessage("No se pudo verificar el archivo. Comprobá la clave y el archivo seleccionado.");}
  finally{setVerifyCode("");setVerifyFile(null);inFlight.current=false;setBusy(false);}
 }
 async function inspect(){
  if(inFlight.current||!hasWorkspace||!/^[a-z0-9-]{3,48}$/.test(slug))return;
  inFlight.current=true;setBusy(true);setError("");setReport(null);
  try{setReport(await inspectOwnerBrowser({location:window.location,storage:window.localStorage,indexedDB:window.indexedDB,slug,includePrivate}));}
  catch{setError("No se pudo completar la consulta. Verificá que estés en el navegador de tu espacio yojohan. No se modificaron los datos desde este panel.");}
  finally{inFlight.current=false;setBusy(false);}
 }
 return <main className="migration-inventory">
  <header><p className="migration-kicker">四畳半 · YOJOHAN.</p><h1>Respaldo y migración</h1><p>Inventario previo · Solo lectura</p><a href="/yojohan/">Volver a yojohan</a></header>
  {!hasWorkspace?<section className="migration-panel"><h2>Espacio local no disponible</h2><p>Abrí esta pantalla en el navegador donde ya tenés configurada la sincronización cifrada. No ingreses ni compartas tu código de sincronización.</p></section>:<>
  <section className="migration-panel"><h2>Consultar fuentes</h2><p>Se comparan dos lecturas de los datos disponibles. No se importa, publica ni sincroniza ningún registro. No se descargan archivos todavía.</p>
  <label htmlFor="inventory-slug">Identificador de publicación</label><input id="inventory-slug" value={slug} maxLength={48} disabled={busy} onChange={e=>{setSlug(e.target.value);setReport(null);setError("");}}/>
  <label><input type="checkbox" checked={includePrivate} disabled={busy} onChange={e=>{setIncludePrivate(e.target.checked);setReport(null);}}/> Incluir interacciones privadas (solo lectura)</label>
  <button type="button" className="primary" disabled={busy||!/^[a-z0-9-]{3,48}$/.test(slug)} onClick={()=>void inspect()}>{busy?"Consultando fuentes…":"Consultar inventario"}</button>
  <p role="status" aria-live="polite">{busy?"Comparando dos lecturas. No cierres esta pestaña.":error}</p></section>
  {report&&<section className="migration-panel" aria-label="Resultado del inventario"><h2>Resultado del inventario</h2>
  <div className="migration-totals"><div><b>{report.stableSources}/16</b><span>Lecturas coincidentes</span></div><div><b>{report.unavailableSources.length}</b><span>No disponibles</span></div><div><b>{report.changedSources.length}</b><span>Con cambios</span></div></div>
  <p className="migration-warning">El respaldo completo todavía no está verificado. Las coincidencias no prueban que todas las fuentes estén completas ni que el respaldo sea atómico.</p>
  <ul className="migration-sources">{report.sources.map(row=><li key={row.source}><span>{names[row.source]??row.source}</span><span className={"migration-state "+row.state}>{row.state==="stable"?"Coincidente · "+row.recordCount+" registros":row.state==="changed"?"Cambió durante la consulta":"No disponible"}</span></li>)}</ul>
  {report.plannerCloudState==="not-created"&&<p className="migration-warning">Seasonal Planner: el servidor confirmó que no existe todavía una copia cifrada en esta cuenta. Se preservarán las selecciones locales.</p>}{report.plannerCloudState==="record-found"&&report.sources.some(r=>r.source==="plannerCloud"&&r.state!=="stable")&&<p className="migration-warning">Seasonal Planner: existe un registro remoto, pero no se pudo verificar una lectura estable. No se sobrescribirá.</p>}<p>Las interacciones privadas y el inventario completo de archivos multimedia requieren una conexión de exportación adicional. No se interpretan como colecciones vacías.</p></section>}
  <section className="migration-panel"><h2>Descargar respaldo cifrado</h2>
  <p>Incluye las fuentes de datos y referencias de imágenes. No incluye originales de Cloudinary. No autoriza una migración.</p>
  <label><input type="checkbox" checked={excludeMedia} disabled={busy||!!sealed} onChange={e=>setExcludeMedia(e.target.checked)}/> Acepto excluir los archivos multimedia originales.</label>
  <button type="button" disabled={busy||!excludeMedia||!!sealed} onClick={()=>void prepare()}>Preparar respaldo cifrado</button>
  {sealed&&<><p>Guardá esta clave de recuperación fuera de yojohan. No la compartas ni la pegues en un chat. No se guarda en el archivo.</p><code style={{overflowWrap:"anywhere",userSelect:"all"}}>{sealed.recoveryCode}</code><label>Repetí la clave que guardaste<input type="password" autoComplete="off" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label><button type="button" disabled={confirmation.trim()!==sealed.recoveryCode} onClick={download}>Descargar archivo cifrado</button><button type="button" onClick={()=>{setSealed(null);setConfirmation("");}}>Cancelar</button></>}
  <h2>Verificar archivo descargado</h2><input type="file" accept=".json,application/json" disabled={busy} onChange={e=>setVerifyFile(e.target.files?.[0]??null)}/><label>Clave del respaldo<input type="password" autoComplete="off" disabled={busy} value={verifyCode} onChange={e=>setVerifyCode(e.target.value)}/></label><button type="button" disabled={busy||!verifyFile||!verifyCode.trim()} onClick={()=>void verify()}>Verificar sin restaurar</button><button type="button" disabled={busy||!verifyFile||!verifyCode.trim()} onClick={()=>void simulate()}>Simular migración</button><p role="status">{backupMessage}</p>
  {preview&&<div aria-label="Resultado de simulación"><h2>Resultado de simulación</h2><div className="migration-totals"><div><b>{preview.records}</b><span>Registros candidatos</span></div><div><b>{preview.conflicts}</b><span>Diferencias sin resolver</span></div></div><p>Se conservan los registros exclusivos de cada fuente y todas las variantes. No se elige automáticamente una versión. Los originales multimedia siguen excluidos.</p><ul className="migration-sources">{preview.groups.map(g=><li key={g.collection}><span>{g.collection}</span><span>{g.records} registros · {g.conflicts} diferencias</span></li>)}</ul>{preview.differences.length>0&&<details><summary>Ver diferencias por origen</summary><ul className="migration-sources">{preview.differences.map(d=><li key={d.collection+":"+d.recordId}><span>{d.collection} · {d.recordId}</span><span>{d.variants.map(v=>v.sources.join(", ")).join(" / ")}</span></li>)}</ul></details>}<p>Conservado solo en respaldo: {preview.archiveOnly.map(s=>names[s]??s).join(", ")}.</p><p className="migration-warning">Migración todavía deshabilitada. No se ha comprobado la restauración en la cuenta nueva.</p></div>}
  </section>
  </>}
 </main>;
}
