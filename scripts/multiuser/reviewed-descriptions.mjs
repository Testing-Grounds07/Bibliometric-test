// Authored, reviewed annotations. They are never model jobs or new network fits.
import {canonical,digest,error} from './core.mjs';
import {exact} from './research-contracts.mjs';

export const REVIEWED_DESCRIPTIONS='bibliomap.reviewed-cluster-descriptions.v1';
const opaque=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const requireValue=(condition,message)=>{if(!condition)throw error(message,422);};
function documentText(row){
 const candidate=row.display_name||row.title||'',title=/^(?:https?:\/\/openalex.org\/)?W\d+$/i.test(candidate.trim())?'':candidate;
 let abstract=typeof row.abstract==='string'?row.abstract:'';
 if(!abstract&&row.abstract_inverted_index){const words=[];let valid=true;for(const [word,positions]of Object.entries(row.abstract_inverted_index)){if(!Array.isArray(positions)){valid=false;break;}for(const p of positions){if(!Number.isSafeInteger(p)||p<0||p>200000||words[p]!==undefined){valid=false;break;}words[p]=word;}}if(valid&&Object.keys(words).length===words.length)abstract=words.join(' ');}
 return {id:row.id,role:'member',title,abstract};
}
export function prepareReviewedDescriptions(selected,proposal,review){
 requireValue(proposal?.schema_version==='bibliomap.evidence-grounded-cluster-descriptions-proposal.v1','A bound authored-description proposal is required.');
 requireValue(selected.target.findingId===proposal.mapId,'Descriptions must name their exact saved map.');
 requireValue(typeof proposal.producerAgent==='string'&&proposal.producerAgent.length<200,'Record the actual description authoring context.');
 requireValue(review?.status==='accepted_provisional_descriptions'&&Array.isArray(review.open_major_objections)&&review.open_major_objections.length===0,'Descriptions need their completed scoped review.');
 requireValue(typeof review.reviewer_actual_agent_id==='string'&&review.reviewer_actual_agent_id!==proposal.producerAgent,'Record a separate review context.');
 requireValue(Array.isArray(proposal.clusters)&&proposal.clusters.length===selected.clusters.length&&new Set(proposal.clusters.map(c=>c.clusterId)).size===proposal.clusters.length,'Provide each exact saved cluster once.');
 const documents=new Map(selected.frozen.textWorks.map(row=>[row.id,documentText(row)]));
 return proposal.clusters.map(row=>{
  requireValue(typeof row.clusterId==='string'&&selected.clusters.some(c=>c.id===row.clusterId),'Unknown saved cluster.');
  const members=selected.frozen.graph.nodes.filter(n=>String(n.cluster)===row.clusterId).map(n=>documents.get(n.id));
  const index=new Map(members.map(d=>[d.id,d]));
  const withText=members.filter(d=>d.title||d.abstract).length,withAbstract=members.filter(d=>d.abstract).length;
  requireValue(typeof row.summary?.text==='string'&&row.summary.text.trim()&&row.summary.text.length<=4000,'A concise authored summary is required.');
  requireValue(Array.isArray(row.claims)&&row.claims.length<=8&&Array.isArray(row.exceptions)&&row.exceptions.length<=12,'Retain bounded claim and boundary evidence.');
  const validate=claim=>{
   requireValue(typeof claim.text==='string'&&claim.text.trim()&&claim.text.length<=2000&&Array.isArray(claim.evidence)&&claim.evidence.length>0&&claim.evidence.length<=20,'Each substantive sentence needs member evidence.');
   for(const citation of claim.evidence){const member=index.get(citation.id);requireValue(member&&['title','abstract'].includes(citation.field)&&typeof citation.quote==='string'&&citation.quote.trim()&&citation.quote.length<=6000&&member[citation.field].includes(citation.quote),'A quotation must match the exact cited member and text field.');}
  };
  if(withText){row.claims.forEach(validate);row.exceptions.forEach(validate);requireValue(row.claims.length>0&&row.summary.text===row.claims.map(c=>c.text).join(' '),'Every summary sentence must be retained as an evidenced claim.');}
  else requireValue(row.status==='insufficient_text'&&row.summary.text==='No retained member titles or usable abstracts are available to support a substantive description of this cluster.'&&row.exceptions.length===0&&row.claims.every(c=>c.text===row.summary.text&&Array.isArray(c.evidence)&&c.evidence.length===0),'Missing text permits only the factual coverage message, never substantive claims.');
  requireValue(row.coverage?.members===members.length&&row.coverage.withRetainedTitle===members.filter(d=>d.title).length&&row.coverage.withContiguousReconstructedAbstract===withAbstract,'Description coverage must match the frozen member texts.');
  const status=!withText?'insufficient-evidence':row.status==='single_known_member'||withText/members.length<.5?'limited-evidence':row.status==='mixed_themes'?'mixed-themes':'shared-theme';
  const evidence=row.claims.flatMap(c=>c.evidence),seen=new Set();
  const unique=evidence.filter(c=>{const key=canonical(c);if(seen.has(key))return false;seen.add(key);return true;});
  return {clusterId:row.clusterId,value:{version:REVIEWED_DESCRIPTIONS,heading:'Cluster '+row.clusterId+' description',status,summary:{text:row.summary.text,evidence:unique},concepts:withText?row.claims:[],exceptions:row.exceptions,contrast:null,packet:{documents:members,coverage:{members:members.length,withText,withAbstract,sampled:members.filter(d=>d.title).length,sampledAbstracts:withAbstract,substantiveAbstracts:row.coverage.withSubstantiveUsableAbstract},limitations:row.limitations||[]},provenance:{method:'skill_agent_authored_reviewed_annotation',producerAgent:proposal.producerAgent,reviewerAgent:review.reviewer_actual_agent_id,originalStatus:row.status,semanticReview:'completed_scoped_provisional',humanExpertValidation:'not_assessed',modelInferenceExecuted:false},verification:'Member identities and literal quotations checked; scoped AI review is not human expert validation.'}};
 });
}

export class ReviewedDescriptions{
 constructor(interpretations){this.api=interpretations;this.I=interpretations.integration;this.store=interpretations.store;this.files=interpretations.files;}
 async cached(binding,selectionChecksum){return this.store.tx(false,async tx=>{await this.I.auth.authorize(binding,binding.projectId,false,tx);return (await tx.run('MATCH(:BMProject{id:$projectId})-[:HAS_REVIEWED_DESCRIPTIONS]->(head:BMReviewedDescriptionHead{projectId:$projectId,selectionChecksum:$selectionChecksum})-[:CURRENT]->(version:BMReviewedDescriptionVersion)-[:USES]->(artifact:BMArtifact) RETURN version.id AS id,artifact.checksum AS checksum,version.cluster AS cluster,version.summary AS summary ORDER BY version.createdAt DESC,version.id',{projectId:binding.projectId,selectionChecksum})).records.map(r=>({...r.toObject(),operation:'description',reviewed:true}));});}
 async result(binding,id){
  const ref=await this.store.tx(false,async tx=>{await this.I.auth.authorize(binding,binding.projectId,false,tx);return (await tx.run('MATCH(:BMProject{id:$projectId})-[:HAS_REVIEWED_DESCRIPTION_VERSION]->(version:BMReviewedDescriptionVersion{id:$id,projectId:$projectId})-[:USES]->(artifact:BMArtifact) RETURN artifact.checksum AS checksum,artifact.bytes AS bytes',{projectId:binding.projectId,id})).records[0]?.toObject();});
  if(!ref)return null;
  const payload=this.api.check(await this.api.read(ref.checksum,ref.bytes));
  if(payload.authorization.projectId!==binding.projectId||payload.publication!=='reviewed_annotation_import')throw error('Reviewed description belongs to another scope.',409);
  return {checksum:ref.checksum,payload};
 }
 async import(binding,input){
  exact(input,['target','expectedSelectionChecksum','idempotencyKey','proposal','proposalSha256','review','reviewSha256','evidenceArtifactIds']);await this.I.auth.authorize(binding,binding.projectId,true);
  requireValue(typeof input.idempotencyKey==='string'&&/^[a-zA-Z0-9._-]{1,100}$/.test(input.idempotencyKey),'Use an explicit description import request key.');
  requireValue(opaque(input.proposalSha256)&&opaque(input.reviewSha256)&&input.review?.proposalSha256===input.proposalSha256,'Bind the exact reviewed proposal bytes.');
  requireValue(Array.isArray(input.evidenceArtifactIds)&&input.evidenceArtifactIds.length>=2&&input.evidenceArtifactIds.length<=20&&input.evidenceArtifactIds.every(opaque),'Retain proposal and review artifacts in this project.');
  if(Buffer.byteLength(canonical(input))>3*1024**2)throw error('Reviewed description input exceeds3MiB.',413);
  const selected=await this.api.resolve(binding,input.target);requireValue(selected.target.findingId&&selected.selectionChecksum===input.expectedSelectionChecksum,'Review the exact current saved-map text selection before importing.');
  const values=prepareReviewedDescriptions(selected,input.proposal,input.review),requestHash=digest(input),requestId=digest([REVIEWED_DESCRIPTIONS,binding.projectId,binding.userId,input.idempotencyKey]);
  return this.store.tx(true,async tx=>{
   await this.store.lock(tx,'project:'+binding.projectId);await this.store.lock(tx,'reviewed-descriptions:'+binding.projectId);await this.I.auth.authorize(binding,binding.projectId,true,tx);await this.store.available(tx);
   const previous=(await tx.run('MATCH(r:BMReviewedDescriptionRequest{id:$id,projectId:$projectId}) RETURN r.requestHash AS requestHash,r.receipt AS receipt',{id:requestId,projectId:binding.projectId})).records[0]?.toObject();if(previous&&previous.requestHash!==requestHash)throw error('Description import key was reused with different content.',409);
   const saved=(await tx.run('MATCH(a:BMRecord:BMAnalysis{id:$id,project_id:$projectId}) RETURN a.payload AS payload',{id:selected.target.findingId,projectId:binding.projectId})).records[0]?.get('payload');if(typeof saved!=='string'||digest(saved)!==selected.binding.source.findingPayloadChecksum)throw error('The saved map changed before annotation publication.',409);
   const source=selected.binding.source;if(source.corpusId){const raw=(await tx.run('MATCH(c:BMRecord:BMCorpus{id:$id,project_id:$projectId}) WHERE size(c.payload)<=$maximum RETURN c.payload AS payload',{id:source.corpusId,projectId:binding.projectId,maximum:32*1024**2})).records[0]?.get('payload');if(typeof raw!=='string'||digest(raw)!==source.corpusChecksum)throw error('The saved source corpus changed before annotation publication.',409);}
   if(previous)return JSON.parse(previous.receipt);
   const dependencies=(await tx.run('MATCH(a:BMArtifact) WHERE a.id IN $ids AND a.scope=$scope RETURN a.id AS id,a.checksum AS checksum,a.bytes AS bytes',{ids:input.evidenceArtifactIds,scope:'project:'+binding.projectId})).records.map(r=>r.toObject());requireValue(dependencies.length===new Set(input.evidenceArtifactIds).size&&dependencies.some(a=>a.checksum===input.proposalSha256)&&dependencies.some(a=>a.checksum===input.reviewSha256),'Proposal and review must be retained under the same project.');
   for(const dependency of dependencies)if([input.proposalSha256,input.reviewSha256].includes(dependency.checksum)){const content=await this.api.read(dependency.checksum,dependency.bytes);requireValue(canonical(content)===canonical(dependency.checksum===input.proposalSha256?input.proposal:input.review),'Retained review/proposal bytes differ from submitted content.');}
   const receipts=[];
   for(const {clusterId,value}of values){
    const headId=digest([REVIEWED_DESCRIPTIONS,binding.projectId,selected.target,selected.selectionChecksum,clusterId]),revision=((await tx.run('MATCH(h:BMReviewedDescriptionHead{id:$id,projectId:$projectId}) RETURN h.revision AS revision',{id:headId,projectId:binding.projectId})).records[0]?.get('revision')||0)+1,id=digest([headId,revision,input.proposalSha256,input.reviewSha256]);
    const payload={operation:'research-interpretation',schema_version:'bibliomap.cluster-interpretation.v1',interpretationOperation:'description',selectionChecksum:selected.selectionChecksum,binding:selected.binding,bindingChecksum:digest(selected.binding),cluster:clusterId,value,authorization:{projectId:binding.projectId},publication:'reviewed_annotation_import',provenance:{producerAgent:input.proposal.producerAgent,reviewerAgent:input.review.reviewer_actual_agent_id,proposalSha256:input.proposalSha256,reviewSha256:input.reviewSha256,evidenceArtifactIds:input.evidenceArtifactIds},scientific_assurance:'not_assessed'};
    const blob=await this.files.put(payload),artifactId=await this.store.registerArtifact(tx,{...blob,scope:'project:'+binding.projectId,kind:'reviewed-cluster-description'}),summary=JSON.stringify({heading:value.heading,status:value.status});
    await tx.run('MATCH(p:BMProject{id:$projectId}),(a:BMArtifact{id:$artifactId}) MERGE(h:BMReviewedDescriptionHead{id:$headId}) SET h.projectId=$projectId,h.selectionChecksum=$selectionChecksum,h.revision=$revision MERGE(p)-[:HAS_REVIEWED_DESCRIPTIONS]->(h) CREATE(v:BMReviewedDescriptionVersion{id:$id,projectId:$projectId,cluster:$cluster,revision:$revision,createdAt:$now,summary:$summary}) CREATE(p)-[:HAS_REVIEWED_DESCRIPTION_VERSION]->(v) CREATE(v)-[:USES]->(a) WITH h,v OPTIONAL MATCH(h)-[old:CURRENT]->() DELETE old WITH DISTINCT h,v CREATE(h)-[:CURRENT]->(v)',{projectId:binding.projectId,artifactId,headId,selectionChecksum:selected.selectionChecksum,revision,id,cluster:clusterId,now:Date.now(),summary});
    for(const dependency of input.evidenceArtifactIds)await tx.run('MATCH(a:BMArtifact{id:$artifactId}),(d:BMArtifact{id:$dependency}) MERGE(a)-[:DEPENDS_ON]->(d)',{artifactId,dependency});
    receipts.push({id,cluster:clusterId,revision,checksum:blob.checksum,artifactId});
   }
   const receipt={schema_version:REVIEWED_DESCRIPTIONS,projectId:binding.projectId,target:selected.target,selectionChecksum:selected.selectionChecksum,proposalSha256:input.proposalSha256,reviewSha256:input.reviewSha256,descriptions:receipts,modelInferenceExecuted:false,newOptimizerFits:0};
   await tx.run('CREATE(r:BMReviewedDescriptionRequest{id:$id,projectId:$projectId,requestHash:$requestHash,receipt:$receipt})',{id:requestId,projectId:binding.projectId,requestHash,receipt:JSON.stringify(receipt)});return receipt;
  });
 }
}
