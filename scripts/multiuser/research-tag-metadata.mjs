// Frozen public title observations used only by cluster-tag annotations.
// This module exposes no HTTP endpoint accepting caller-authored paper text.
import {canonical,digest,error} from './core.mjs';
import {normalizedId} from './research-contracts.mjs';
import {INTERPRETATION} from './research-interpretations.mjs';

const VERSION='bnr.cluster-tag-metadata.v1';
const publicId=id=>typeof id==='string'&&/^W\d+$/.test(id);
const safeId=id=>{try{return normalizedId(id);}catch{return null;}};
const title=value=>typeof value==='string'&&value.trim()&&!/^(?:https?:\/\/openalex\.org\/)?W\d+\/?$/i.test(value.trim())?value.trim():'';
const isPaper=selected=>!selected.entityKind||['paper','source'].includes(selected.entityKind);
const absent=selected=>isPaper(selected)?selected.frozen.textWorks.filter(row=>!title(row.display_name||row.title)).map(row=>safeId(row.id)).filter(Boolean):[];

export async function supplementTagMetadata(I,binding,selected){
 const ids=absent(selected);if(!ids.length)return selected;
 await I.auth.authorize(binding,binding.projectId);
 const heads=await I.store.tx(false,async tx=>{
  await I.store.gate(binding.userId,binding.projectId,'viewer',tx);
  return (await tx.run('MATCH (:BMProject {id:$projectId})-[:HAS_CLUSTER_TAG_METADATA]->(item:BMClusterTagMetadata)-[:USES]->(artifact:BMArtifact) WHERE item.workId IN $ids RETURN item.workId AS workId,item.entryChecksum AS entryChecksum,artifact.checksum AS checksum,artifact.bytes AS bytes',{projectId:binding.projectId,ids})).records.map(row=>row.toObject());
 });
 if(!heads.length)return selected;
 const cache=new Map(),observations=new Map();
 for(const head of heads){
  if(!cache.has(head.checksum))cache.set(head.checksum,await I.interpretations.read(head.checksum,head.bytes));
  const packet=cache.get(head.checksum);if(packet.schema_version!==VERSION||packet.projectId!==binding.projectId)throw error('Tag title evidence belongs to a different project.',409);
  const record=packet.records.find(row=>row.id===head.workId);
  if(!record||digest(record)!==head.entryChecksum||!title(record.title))throw error('Frozen tag title observation changed.',409);
  observations.set(head.workId,{record,artifactChecksum:head.checksum,entryChecksum:head.entryChecksum});
 }
 const applied=[];
 const textWorks=selected.frozen.textWorks.map(row=>{
  if(title(row.display_name||row.title))return row;
  const value=observations.get(safeId(row.id));if(!value)return row;
  applied.push({id:row.id,entryChecksum:value.entryChecksum,artifactChecksum:value.artifactChecksum,source:'public_openalex_title'});
  return {...row,display_name:value.record.title,tag_title_observation:{entryChecksum:value.entryChecksum,artifactChecksum:value.artifactChecksum}};
 });
 if(!applied.length)return selected;
 const bindingValue={...selected.binding,textChecksum:digest(textWorks),tagTitleObservations:applied};
 await I.auth.authorize(binding,binding.projectId);
 return {...selected,binding:bindingValue,selectionChecksum:digest([INTERPRETATION,bindingValue]),frozen:{...selected.frozen,textWorks},tagMetadata:{source:'public_openalex_titles',observations:applied.length,originalSelectionChecksum:selected.selectionChecksum},coverage:{...selected.coverage,tagTitleObservations:applied.length}};
}

export async function tagMetadataPlan(I,binding,targets){
 await I.auth.authorize(binding,binding.projectId,true);
 if(!Array.isArray(targets)||targets.length>20000)throw error('Choose a bounded list of exact saved tag targets.',413);
 const selections=[],missing=new Set(),skipped=[];
 for(const target of targets){
  try{
   const base=await I.interpretations.resolve(binding,target,{tags:true});
   const selected=await supplementTagMetadata(I,binding,base);
   selections.push({target:base.target,selectionChecksum:base.selectionChecksum});
   for(const id of absent(selected))if(publicId(id))missing.add(id);
  }catch(problem){if(![409,413,422].includes(problem.status))throw problem;skipped.push({target,message:problem.message,status:problem.status});}
 }
 const plan={schema_version:VERSION+'.plan',projectId:binding.projectId,targets:selections,missingIds:[...missing].sort(),skipped};
 return {...plan,checksum:digest(plan)};
}

export async function freezeTagMetadata(I,binding,plan,pages){
 await I.auth.authorize(binding,binding.projectId,true);
 const {checksum,...body}=plan||{};
 if(body.schema_version!==VERSION+'.plan'||body.projectId!==binding.projectId||digest(body)!==checksum||!Array.isArray(body.targets)||!Array.isArray(body.missingIds)||!Array.isArray(pages)||pages.length>1000)throw error('Tag title preparation does not match its reviewed project plan.',409);
 // Revalidate the exact original grouping, not a browser-supplied membership.
 const eligible=new Set();
 for(const item of body.targets){const selected=await I.interpretations.resolve(binding,item.target,{tags:true});if(selected.selectionChecksum!==item.selectionChecksum)throw error('Saved grouping/text changed during title preparation.',409);for(const id of absent(selected))if(publicId(id))eligible.add(id);}
 const planned=new Set(body.missingIds);if(planned.size!==body.missingIds.length||[...planned].some(id=>!eligible.has(id)))throw error('Prepared title identities are outside the saved grouping.',409);
 const records=[],observed=new Set(),requested=new Set(),unmatchedProviderIds=[];
 for(const page of pages){
  if(page.provider!=='openalex'||page.endpoint!=='https://api.openalex.org/works'||!Array.isArray(page.ids)||!page.ids.length||page.ids.length>100||typeof page.responseJson!=='string'||Buffer.byteLength(page.responseJson)>4*1024**2||!Number.isFinite(Date.parse(page.retrievedAt)))throw error('Invalid public title provider receipt.',422);
  for(const id of page.ids){if(!planned.has(id)||requested.has(id))throw error('Public title request repeated or exceeded its exact planned IDs.',409);requested.add(id);}
  const parsed=JSON.parse(page.responseJson);if(!Array.isArray(parsed.results)||parsed.results.length>100)throw error('Invalid public title provider response.',502);
  const ids=new Set(page.ids),pageChecksum=digest(page.responseJson);
  for(const row of parsed.results){const id=normalizedId(row.id);if(!ids.has(id)){unmatchedProviderIds.push({id,pageChecksum,reason:'Provider returned an unrequested identity, potentially a merged work. Its title is not assigned to a requested member.'});continue;}if(observed.has(id))throw error('Public title response repeats an exact requested identity.',502);observed.add(id);const value=title(row.display_name);if(!value)continue;if(value.length>10000)throw error('Public title exceeds its text bound.',413);records.push({id,title:value,provenance:{provider:'openalex',endpoint:page.endpoint,retrievedAt:page.retrievedAt,pageChecksum}});}
 }
 if(requested.size!==planned.size)throw error('Title preparation is incomplete; missing requests were not silently omitted.',409);
 const packet={schema_version:VERSION,projectId:binding.projectId,planChecksum:checksum,records,pages,unmatchedProviderIds,createdAt:new Date().toISOString(),scope:'New title-only tag evidence. Original corpora, graph memberships and analytical results remain immutable.'};
 if(Buffer.byteLength(canonical(packet))>32*1024**2)throw error('Frozen public title evidence exceeds32MiB.',413);
 const result=await I.store.tx(true,async tx=>{
  await I.store.lock(tx,'cluster-tag-metadata:'+binding.projectId);await I.auth.authorize(binding,binding.projectId,true,tx);
  const retained=(await tx.run('MATCH (:BMProject {id:$projectId})-[:HAS_CLUSTER_TAG_METADATA]->(item:BMClusterTagMetadata)-[:USES]->(artifact:BMArtifact) WHERE item.workId IN $ids RETURN item.workId AS id,item.entryChecksum AS entryChecksum,artifact.id AS artifactId,artifact.checksum AS checksum',{projectId:binding.projectId,ids:[...planned]})).records.map(row=>row.toObject());
  const previous=new Map(retained.map(row=>[row.id,row]));
  const additions=records.filter(row=>!previous.has(row.id));
  let artifactId=null,blob=null;
  if(additions.length){
   const adoptedPacket={...packet,records:additions};
   blob=await I.files.put(adoptedPacket);
   artifactId=await I.store.registerArtifact(tx,{...blob,scope:'project:'+binding.projectId,kind:'cluster-tag-metadata'});
   for(const row of additions){
    const id=digest([VERSION,binding.projectId,row.id]),entryChecksum=digest(row);
    await tx.run('MATCH (project:BMProject {id:$projectId}),(artifact:BMArtifact {id:$artifactId}) CREATE (item:BMClusterTagMetadata {id:$id,projectId:$projectId,workId:$workId,checksum:$checksum,entryChecksum:$entryChecksum}) CREATE (project)-[:HAS_CLUSTER_TAG_METADATA]->(item) CREATE (item)-[:USES]->(artifact)',{projectId:binding.projectId,artifactId,id,workId:row.id,checksum:blob.checksum,entryChecksum});
    previous.set(row.id,{id:row.id,entryChecksum,artifactId,checksum:blob.checksum});
   }
  }
  return {artifactId,checksum:blob?.checksum||null,observedTitles:previous.size,addedTitles:additions.length,existingTitles:retained.length,requestedIds:requested.size,retained:[...previous.values()],missingTitles:[...planned].filter(id=>!previous.has(id)),unmatchedProviderIds};
 });
 return {...result,planChecksum:checksum};
}
