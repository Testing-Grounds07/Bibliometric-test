import {digest,error} from './core.mjs';

export const DISPLAY_METADATA_VERSION='bnr.display-metadata.v1';
const exactId=value=>typeof value==='string'&&/^(?:https?:\/\/openalex\.org\/)?W\d+$/.test(value)?value.replace(/^https?:\/\/openalex\.org\//,''):null;
const text=value=>typeof value==='string'&&!!value.trim()&&!exactId(value.trim());
const nodes=analysis=>analysis.view_state?.snapshot?.graph?.nodes||[];

// Provider observations are annotations, never amendments to the retained analysis.
export function buildDisplayMetadata(analysis,pages){
 const missing=new Set(nodes(analysis).filter(n=>!text(n.title)&&!text(n.label)).map(n=>exactId(n.id)).filter(Boolean)),requested=new Set(),records=new Map(),unmatchedProviderIds=[];
 if(!Array.isArray(pages)||!pages.length)throw error('Exact provider observations are required.',422);
 for(const page of pages){
  if(page.provider!=='openalex'||page.endpoint!=='https://api.openalex.org/works'||!Array.isArray(page.ids)||!page.ids.length||page.ids.length>100||typeof page.responseJson!=='string'||!Number.isFinite(Date.parse(page.retrievedAt)))throw error('Invalid display metadata provider page.',422);
  const ids=new Set();for(const id of page.ids){if(exactId(id)!==id||!missing.has(id)||requested.has(id))throw error('Metadata requests must cover each missing exact ID once.',422);requested.add(id);ids.add(id);}
  let response;try{response=JSON.parse(page.responseJson);}catch{throw error('Invalid provider JSON.',422);}
  if(!response||!Array.isArray(response.results)||response.results.length>100||Number(response.meta?.count??response.results.length)!==response.results.length)throw error('Provider page is incomplete or invalid.',422);
  const observed=new Set();
  for(const row of response.results){
   if(!row||typeof row!=='object')throw error('Invalid provider work record.',422);
   const id=exactId(row.id);if(!id||!ids.has(id)){unmatchedProviderIds.push(row.id??null);continue;}
   if(observed.has(id)||records.has(id))throw error('Duplicate exact provider identity.',422);observed.add(id);
   if(!text(row.display_name))continue;
   records.set(id,{id,title:row.display_name.trim(),year:Number.isInteger(row.publication_year)&&row.publication_year>0&&row.publication_year<=9999?row.publication_year:null,doi:typeof row.doi==='string'&&/^https:\/\/doi\.org\/\S+$/i.test(row.doi)?row.doi:null,authors:(Array.isArray(row.authorships)?row.authorships:[]).map(a=>a?.author?.display_name).filter(text).join('; '),retrievedAt:page.retrievedAt,providerId:row.id});
  }
 }
 if(requested.size!==missing.size)throw error('Metadata observations do not cover the exact missing-ID plan.',409);
 return {schema_version:DISPLAY_METADATA_VERSION,projectId:analysis.project_id,findingId:analysis.id,findingPayloadChecksum:digest(analysis),pages,records:[...records.values()].sort((a,b)=>a.id.localeCompare(b.id)),unresolvedIds:[...missing].filter(id=>!records.has(id)).sort(),unmatchedProviderIds};
}

export function applyDisplayMetadata(analysis,snapshot,packet){
 if(packet.schema_version!==DISPLAY_METADATA_VERSION||packet.projectId!==analysis.project_id||packet.findingId!==analysis.id||packet.findingPayloadChecksum!==digest(analysis))throw error('Display metadata does not match this exact saved finding.',409);
 // Re-derive every admitted field from the archived provider pages.
 if(digest(buildDisplayMetadata(analysis,packet.pages))!==digest(packet))throw error('Display metadata failed its observation check.',409);
 return {...snapshot,displayMetadata:{schema_version:packet.schema_version,projectId:packet.projectId,findingId:packet.findingId,checksum:digest(packet),findingPayloadChecksum:packet.findingPayloadChecksum,records:packet.records,unresolvedIds:packet.unresolvedIds,provider:'openalex',purpose:'Display labels only; retained analysis and interpretation evidence are unchanged.'}};
}

export async function readDisplayMetadata(store,files,userId,analysis,snapshot){
 await store.gate(userId,analysis.project_id);
 const result=await store.tx(false,tx=>tx.run('MATCH (:BMProject {id:$projectId})-[:HAS_DISPLAY_METADATA]->(item:BMDisplayMetadata {findingId:$findingId,findingPayloadChecksum:$binding})-[:USES]->(artifact:BMArtifact {scope:$scope,state:"succeeded"}) RETURN artifact.checksum AS checksum ORDER BY item.createdAt DESC LIMIT 1',{projectId:analysis.project_id,findingId:analysis.id,binding:digest(analysis),scope:'project:'+analysis.project_id}));
 if(!result.records.length)return {...snapshot,displayMetadata:null};
 const packet=await files.get(result.records[0].get('checksum'));
 await store.gate(userId,analysis.project_id);
 return applyDisplayMetadata(analysis,snapshot,packet);
}

export async function saveDisplayMetadata(store,files,userId,analysis,packet,guard){
 if(typeof guard!=='function')throw error('A current authenticated-session guard is required.',401);
 applyDisplayMetadata(analysis,analysis.view_state.snapshot,packet);
 await store.gate(userId,analysis.project_id,'editor');
 const blob=await files.put(packet);
 return store.tx(true,async tx=>{
  await store.lock(tx,'display-metadata:'+analysis.project_id+':'+analysis.id);
  await store.gate(userId,analysis.project_id,'editor',tx);
  await guard(tx);
  const live=await tx.run('MATCH (item:BMRecord:BMAnalysis {id:$findingId,project_id:$projectId}) RETURN item.payload AS payload',{findingId:analysis.id,projectId:analysis.project_id});
  if(live.records.length!==1||digest(JSON.parse(live.records[0].get('payload')))!==packet.findingPayloadChecksum)throw error('The saved finding changed before metadata admission.',409);
  const artifactId=await store.registerArtifact(tx,{...blob,scope:'project:'+analysis.project_id,kind:'display-metadata'}),id=digest([DISPLAY_METADATA_VERSION,analysis.project_id,analysis.id,blob.checksum]);
  await tx.run('MATCH (project:BMProject {id:$projectId}),(artifact:BMArtifact {id:$artifactId}) MERGE (item:BMDisplayMetadata {id:$id}) ON CREATE SET item.projectId=$projectId,item.findingId=$findingId,item.findingPayloadChecksum=$binding,item.createdAt=$now,item.createdBy=$userId MERGE (project)-[:HAS_DISPLAY_METADATA]->(item) MERGE (item)-[:USES]->(artifact)',{projectId:analysis.project_id,findingId:analysis.id,binding:packet.findingPayloadChecksum,id,artifactId,now:Date.now(),userId});
  return {id,checksum:blob.checksum,recovered:packet.records.length,unresolvedIds:packet.unresolvedIds};
 });
}
