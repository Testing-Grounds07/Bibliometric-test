// Display transport only. The canonical finding, source evidence and full audit
// stay unchanged and remain readable through the authenticated full-record URL.
export const SNAPSHOT_BROWSE_VERSION='bnr.saved-snapshot-browse.v1';

export function snapshotBrowsePayload(payload,{fullSnapshotHref}={}){
 if(!payload?.legacy||!payload.snapshot||typeof fullSnapshotHref!=='string')return payload;
 const analysis=payload.analysis,provenance={schema_version:SNAPSHOT_BROWSE_VERSION,scope:'Display transport; not a replacement scientific result.',findingId:analysis.id,projectId:analysis.project_id,fullSnapshotHref,retainedProvenance:analysis.view_state?.importProvenance||null,omittedAnalysisFields:['network','parameters','view_state.snapshot'],sourceEvidence:'Complete original evidence DTO, including all source IDs, reference lists, abstracts and authorships; no sampling or identity changes.'};
 const graphs=new WeakMap();
 function graph(value){
  if(!value||typeof value!=='object')return value;
  if(graphs.has(value))return graphs.get(value);
  const audit=value.autoCPM;
  if(!Array.isArray(audit?.candidates)||!audit.candidates.some(candidate=>Array.isArray(candidate.bootstraps))){graphs.set(value,value);return value;}
  const projected={...value,autoCPM:{...audit,candidates:audit.candidates.map(candidate=>{const {bootstraps,...retained}=candidate;return retained;}),browseTransport:{...provenance,omittedAuditFields:['autoCPM.candidates[*].bootstraps'],retainedAudit:'All candidate aggregates, memberships, full-data start summaries and primary CPM audit remain. Per-bootstrap records remain in the canonical full saved record.'}}};
  graphs.set(value,projected);return projected;
 }
 function snapshot(value){return{...value,graph:graph(value.graph),...(value.reference?{reference:snapshot(value.reference)}:{})};}
 const {network,parameters,view_state,...metadata}=analysis;
 const {snapshot:storedSnapshot,...viewMetadata}=view_state||{};
 return{...payload,analysis:{...metadata,view_state:viewMetadata,browseTransport:provenance},snapshot:snapshot(payload.snapshot),packet:payload.packet?{...payload.packet,graph:graph(payload.packet.graph)}:null,browseTransport:provenance};
}
