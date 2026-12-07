import {identity,digest,error} from './core.mjs';

export async function migrationReport(store){
 // Read scalar metadata: historical payloads can contain entire graphs and sources.
 const report=await store.tx(false,async transaction=>{
  const projects=(await transaction.run('MATCH (project:BMProject) WHERE project.deleted_at IS NULL AND NOT (:BMMembership)-[:IN_PROJECT]->(project) RETURN project.id AS id,project.name AS name ORDER BY id')).records.map(record=>record.toObject());
  const corpora=(await transaction.run('MATCH (corpus:BMRecord:BMCorpus) OPTIONAL MATCH (corpus)-[:OBSERVED]->(observation:BMObservation {role:"corpus"}) RETURN corpus.id AS id,corpus.project_id AS projectId,count(observation) AS works ORDER BY id')).records.map(record=>record.toObject());
  const legacyAnalyses=(await transaction.run('MATCH (analysis:BMRecord:BMAnalysis) RETURN analysis.id AS id,analysis.project_id AS projectId,analysis.name AS name ORDER BY id')).records.map(record=>record.toObject());
  return {projects,corpora,legacyAnalyses};
 });
 return {...report,policy:'Add owner memberships and project-private frozen evidence; preserve IDs, payloads, native networks, bundles and lineage. Legacy outputs are not equivalent reusable calculations.'};
}
export async function migrate(store,files,owner,{execute=false}={}){
 if(!owner.issuer||!owner.subject||!owner.email)throw error('Explicit owner issuer, subject and email are required.');
 const report=await migrationReport(store);if(!execute)return {...report,dryRun:true};
 const userId=identity(owner.issuer,owner.subject);
 await store.tx(true,async transaction=>{
  await store.lock(transaction,'migration');
  await transaction.run('MERGE (item:BMUser {id:$id}) ON CREATE SET item.issuer=$issuer,item.subject=$subject,item.email=$email,item.name=$name,item.enabled=true,item.admin=true,item.createdAt=$now',{id:userId,issuer:owner.issuer,subject:owner.subject,email:owner.email.toLowerCase(),name:owner.name||owner.email,now:Date.now()});
  for(const project of report.projects){await store.lock(transaction,'project:'+project.id);await transaction.run('MATCH (user:BMUser {id:$userId}),(project:BMProject {id:$projectId}) WHERE NOT (:BMMembership)-[:IN_PROJECT]->(project) SET project.migrationOwnerId=$userId MERGE (member:BMMembership {id:$id}) ON CREATE SET member.role="owner",member.projectId=$projectId,member.userId=$userId MERGE (user)-[:HAS_MEMBERSHIP]->(member) MERGE (member)-[:IN_PROJECT]->(project)',{id:digest([userId,project.id]),userId,projectId:project.id});}
 });
 // Updating a property can load a large legacy payload's property chain at commit.
 // Bound those writes independently; migration remains safely repeatable.
 for(const analysis of report.legacyAnalyses)await store.tx(true,transaction=>transaction.run('MATCH (project:BMProject {id:$projectId,migrationOwnerId:$userId}),(analysis:BMAnalysis {id:$id,project_id:$projectId}) WHERE NOT (analysis)-[:PINNED_RESULT]->() AND coalesce(analysis.legacy_snapshot,false)=false SET analysis.legacy_snapshot=true',{userId,projectId:analysis.projectId,id:analysis.id}));
 let imported=0;
 for(const summary of report.corpora){
  const eligible=await store.tx(false,async transaction=>(await transaction.run('MATCH (project:BMProject {id:$id,migrationOwnerId:$userId}) RETURN project',{id:summary.projectId,userId})).records.length>0);if(!eligible)continue;
  const corpus=await store.legacy.get('corpora',summary.id),snapshot={works:corpus.works,metadata:[],publicEvidence:false,importedAt:corpus.created_at,originalCorpusId:corpus.id,originalSearchId:corpus.search_id||null,decisions:corpus.decisions,complete:true,coverage:'Legacy metadata as saved; original completeness may be unknown.'},blob=await files.put(snapshot);
  const artifactId=await store.tx(true,transaction=>store.registerArtifact(transaction,{...blob,scope:'project:'+corpus.project_id,kind:'evidence'}));
  await store.projectLegacyEvidence(artifactId,snapshot);
  await store.attachEvidence(userId,corpus.project_id,artifactId,{query:corpus.name,retrieved:corpus.works.length,evidenceDate:corpus.created_at,legacy:true,originalCorpusId:corpus.id});imported++;
 }
 return {...report,dryRun:false,ownerId:userId,importedEvidence:imported};
}
export async function cleanupReport(store,files){
 const data=await store.tx(false,async transaction=>{
  const roots=(await transaction.run('MATCH (project:BMProject) WHERE project.deleted_at IS NULL OPTIONAL MATCH (project)-[:HAS_EVIDENCE]->(:BMEvidenceRef)-[:USES]->(evidence:BMArtifact) OPTIONAL MATCH (project)-[:HAS_RESULT]->(:BMResult)-[:USES_RUN]->(:BMJob)-[:PRODUCED]->(result:BMArtifact) OPTIONAL MATCH (project)-[:HAS_RESEARCH_RUN]->(:BMJob)-[:PRODUCED]->(research:BMArtifact) RETURN collect(DISTINCT evidence.id)+collect(DISTINCT result.id)+collect(DISTINCT research.id) AS ids')).records[0].get('ids');
  const needed=(await transaction.run('MATCH (subscription:BMSubscription {cancelled:false})-[:SUBSCRIBES]->(root:BMJob)-[:NEEDS*0..]->(job:BMJob) MATCH (:BMUser {id:subscription.userId,enabled:true})-[:HAS_MEMBERSHIP]->(:BMMembership {projectId:subscription.projectId})-[:IN_PROJECT]->(project:BMProject) WHERE project.deleted_at IS NULL AND root.state IN ["queued","running"] OPTIONAL MATCH (job)-[:INPUT|PRODUCED]->(artifact:BMArtifact) RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const uploads=(await transaction.run('MATCH (project:BMProject)-[:HAS_STUDY_UPLOAD]->(upload:BMStudyUpload)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL AND coalesce(upload.state,"open")<>"abandoned" RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const screening=(await transaction.run('MATCH (project:BMProject)-[:HAS_CORPUS_SCREENING]->(:BMScreeningCase)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const attempts=(await transaction.run('MATCH (project:BMProject),(subscription:BMSubscription {projectId:project.id})-[:SUBSCRIBES]->(job:BMJob {stage:"research-engine"})-[:INPUT]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL AND job.state IN ["failed","cancelled"] RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const bulkPreviews=(await transaction.run('MATCH (project:BMProject)-[:HAS_SCREENING_PREVIEW]->(preview)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL AND preview.expiresAt>$now RETURN collect(DISTINCT artifact.id) AS ids',{now:Date.now()})).records[0].get('ids');
  const tags=(await transaction.run('MATCH (project:BMProject)-[:HAS_CLUSTER_TAGS]->(:BMClusterTagsVersion)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const tagMetadata=(await transaction.run('MATCH (project:BMProject)-[:HAS_CLUSTER_TAG_METADATA]->(:BMClusterTagMetadata)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const displayMetadata=(await transaction.run('MATCH (project:BMProject)-[:HAS_DISPLAY_METADATA]->(:BMDisplayMetadata)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const highlights=(await transaction.run('MATCH (project:BMProject)-[:HAS_HIGHLIGHTS]->(:BMHighlightsVersion)-[:USES]->(artifact:BMArtifact) WHERE project.deleted_at IS NULL RETURN collect(DISTINCT artifact.id) AS ids')).records[0].get('ids');
  const preserved=(await transaction.run('MATCH (root:BMArtifact) WHERE root.id IN $roots MATCH (root)-[:DEPENDS_ON|COMPUTED_FROM*0..]->(artifact:BMArtifact) RETURN collect(DISTINCT artifact.id) AS ids',{roots:[...roots,...needed,...uploads,...screening,...bulkPreviews,...attempts,...tags,...tagMetadata,...displayMetadata,...highlights]})).records[0].get('ids');
  const all=(await transaction.run('MATCH (artifact:BMArtifact) RETURN artifact')).records.map(record=>record.get('artifact').properties);return {all,preserved};
 });
 const preserved=new Set(data.preserved),candidates=data.all.filter(item=>!preserved.has(item.id)),keptChecksums=new Set(data.all.filter(item=>preserved.has(item.id)).map(item=>item.checksum)),disk=await files.files();
 const removable=disk.filter(item=>!keptChecksums.has(item.checksum));
 return {artifacts:candidates.map(item=>({id:item.id,checksum:item.checksum,scope:item.scope,bytes:item.bytes})),files:removable,bytes:removable.reduce((sum,item)=>sum+item.bytes,0),pending:await files.pending(),policy:'Manual cleanup only. Referenced evidence/results and dependencies are retained. Pending writes are reported separately; removal requires explicit stopped-writer staging recovery. Semantic model/embedding caches and old .trials directories are excluded.'};
}
export async function cleanup(store,files,{execute=false,recoverStaging=false,writersStopped=false}={}){
 if(recoverStaging&&!writersStopped)throw error('Staging recovery requires the explicit stopped-writer assertion after stopping every app/worker writer.',409);
 if(!execute)return {...await cleanupReport(store,files),dryRun:true};
 await store.tx(true,async transaction=>{await store.lock(transaction,'maintenance');await transaction.run('MERGE (item:BMScheduler {id:"maintenance"}) SET item.enabled=true');});
 try{
  const active=await store.tx(false,async transaction=>(await transaction.run('MATCH (item:BMJob {state:"running"}) RETURN count(item) AS total')).records[0].get('total'));if(active)throw error('Stop workers and wait for running jobs to finish before cleanup.',409);
  const report=await cleanupReport(store,files),ids=report.artifacts.map(item=>item.id);
  await store.tx(true,async transaction=>{
   await store.lock(transaction,'scheduler');await transaction.run('MATCH (job:BMJob) WHERE job.artifactId IN $ids OR job.inputArtifact IN $ids SET job.state="purged"',{ids});
   await transaction.run('MATCH (item:BMArtifactNode) WHERE item.artifactId IN $ids DETACH DELETE item',{ids});await transaction.run('MATCH (item:BMArtifactBundle) WHERE item.artifactId IN $ids DETACH DELETE item',{ids});await transaction.run('MATCH (item:BMArtifact) WHERE item.id IN $ids DETACH DELETE item',{ids});
   for(const label of ['BMArtifactHyperedge','BMArtifactWork'])await transaction.run(`MATCH (item:${label}) WHERE item.artifactId IN $ids DETACH DELETE item`,{ids});
   await transaction.run('MATCH (item:BMReferenceIdentity) WHERE NOT (item)--() DELETE item');
   await transaction.run('MATCH (item:BMReferenceVersion) WHERE NOT (item)-[:USES]->(:BMArtifact) DETACH DELETE item');
  });
  for(const file of report.files)await files.remove(file.checksum);if(recoverStaging)for(const file of report.pending)await files.removePending(file.name);return {...report,dryRun:false,stagingRecovered:recoverStaging};
 }finally{await store.tx(true,transaction=>transaction.run('MATCH (item:BMScheduler {id:"maintenance"}) SET item.enabled=false'));}
}
