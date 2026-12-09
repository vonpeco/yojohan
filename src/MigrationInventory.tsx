import {useRef,useState} from "react";
import {inspectOwnerBrowser} from "../account-sync/staging/legacy-browser-inventory.mjs";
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
  </>}
 </main>;
}
