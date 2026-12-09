// Read-only preflight for legacy backup. Never returns raw data, credentials or
// an import authorization. A missing or changing source is not an empty source.
import {captureSources} from "./backup-archive.mjs";
import {requiredSources} from "./backup-manifest.mjs";
export async function captureStableLegacySources(makeReaders){
 if(typeof makeReaders!=="function")throw Error("Source factory required");
 const first=await captureSources(await makeReaders());
 const second=await captureSources(await makeReaders());
 const rows=requiredSources.map(source=>{
  const a=first.manifest.sources.find(s=>s.source===source),b=second.manifest.sources.find(s=>s.source===source);
  if(a.state!=="captured"||b.state!=="captured")return {source,state:"unavailable"};
  if(a.sha256!==b.sha256||a.recordCount!==b.recordCount||a.byteLength!==b.byteLength)return {source,state:"changed"};
  return {source,state:"stable",recordCount:b.recordCount,byteLength:b.byteLength};
 });
 // Two matching observations do not prove an atomic snapshot or provider completeness.
 const report={sources:rows,stableSources:rows.filter(r=>r.state==="stable").length,unavailableSources:rows.filter(r=>r.state==="unavailable").map(r=>r.source),changedSources:rows.filter(r=>r.state==="changed").map(r=>r.source),atomicSnapshotVerified:false,readyForCutover:false};
 return {report,manifest:second.manifest,artifacts:second.artifacts};
}
export async function inspectLegacySources(makeReaders){return (await captureStableLegacySources(makeReaders)).report;}

