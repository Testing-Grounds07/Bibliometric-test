// Exact bounded portable studies. Historical code/reviews remain evidence only.
import {createReadStream} from 'node:fs';
import {copyFile,lstat,realpath} from 'node:fs/promises';
import path from 'node:path';
import {canonical,digest,error} from './core.mjs';
import {runEngine} from './research-runner.mjs';
import {inspectPacket,recordKey} from './corpus-screening-core.mjs';

const uuid=value=>{const h=digest(value);return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20,32)}`;};
const strict=(value,keys)=>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k)))throw error('Exact portable study arguments required.',422);};
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const maximum=512*1024**2;
// Match the shared engine's bounded JSON corpus reader without trimming texts.
export const IMPORTED_EVIDENCE_RECORD_BYTES=20_000_000;

export class StudyTransfer{
 constructor(integration){this.integration=integration;this.store=integration.store;this.files=integration.files;}
 async init(){await this.store.driver.executeQuery('CREATE CONSTRAINT bmstudyupload_id IF NOT EXISTS FOR (item:BMStudyUpload) REQUIRE item.id IS UNIQUE',{},{database:this.store.database});}
 async upload(binding,operation,input){
  await this.integration.auth.authorize(binding,binding.projectId,true);
  if(!this.integration.runner)throw error('Shared engine is unavailable.',503);
  if(operation==='begin'){
   strict(input,['idempotencyKey','archive_sha256','archive_bytes','max_expanded_bytes']);
   if(typeof input.idempotencyKey!=='string'||!input.idempotencyKey.length||input.idempotencyKey.length>160||!hash(input.archive_sha256)||!Number.isSafeInteger(input.archive_bytes)||input.archive_bytes<1||input.archive_bytes>maximum||!Number.isSafeInteger(input.max_expanded_bytes)||input.max_expanded_bytes<input.archive_bytes||input.max_expanded_bytes>maximum)throw error('Specify exact archive checksum and compressed/expanded byte bounds up to512MiB.',422);
   const id=uuid([binding.userId,binding.projectId,'study-upload',input.idempotencyKey]),specification=canonical(input);
   return this.store.tx(true,async tx=>{await this.integration.auth.authorize(binding,binding.projectId,true,tx);await this.store.lock(tx,'study-upload:'+id);const record=(await tx.run('MATCH (item:BMStudyUpload {id:$id}) RETURN item',{id})).records[0]?.get('item').properties;
    if(record){if(record.specification!==specification)throw error('Upload key changed exact archive selection.',409);return {id,received:record.received,archive_bytes:input.archive_bytes};}
    await tx.run('MATCH (project:BMProject {id:$projectId}) CREATE (item:BMStudyUpload {id:$id,projectId:$projectId,userId:$userId,specification:$specification,received:0,chunks:"[]",state:"open",createdAt:$now}) MERGE (project)-[:HAS_STUDY_UPLOAD]->(item)',{id,projectId:binding.projectId,userId:binding.userId,specification,now:Date.now()});return {id,received:0,archive_bytes:input.archive_bytes};});
  }
  strict(input,operation==='chunk'?['uploadId','offset','data_base64']:operation==='abandon'?['uploadId']:['uploadId','corpusJobId','auditJobId','idempotencyKey']);
  if(typeof input.uploadId!=='string'||!/^([a-f0-9-]{36})$/.test(input.uploadId))throw error('Select an exact owned upload.',422);
  let blob;
  if(operation==='chunk'){
   if(!Number.isSafeInteger(input.offset)||input.offset<0||typeof input.data_base64!=='string'||input.data_base64.length>350000)throw error('Upload chunks need an exact offset and up to256KiB of bytes.',422);
   const bytes=Buffer.from(input.data_base64,'base64');if(!bytes.length||bytes.length>256*1024||bytes.toString('base64')!==input.data_base64)throw error('Use canonical complete base64 chunks up to256KiB.',422);
   blob=await this.files.putBytes(bytes,{format:'bytes',mediaType:'application/octet-stream',maxBytes:256*1024});
  }else if(operation!=='abandon'&&(operation!=='finish'||typeof input.idempotencyKey!=='string'||!input.idempotencyKey.length||input.idempotencyKey.length>160||![input.corpusJobId,input.auditJobId].every(id=>typeof id==='string'&&/^[A-Za-z0-9._-]{1,80}$/.test(id))))throw error('Finish requires an explicit key and exact retained corpus/audit job IDs.',422);
  const selected=await this.store.tx(true,async tx=>{await this.integration.auth.authorize(binding,binding.projectId,true,tx);await this.store.lock(tx,'study-upload:'+input.uploadId);const record=(await tx.run('MATCH (item:BMStudyUpload {id:$id,projectId:$projectId,userId:$userId}) RETURN item',{id:input.uploadId,projectId:binding.projectId,userId:binding.userId})).records[0]?.get('item').properties;
   if(!record)throw error('Owned upload not found.',404);if(operation==='abandon'){await tx.run('MATCH (item:BMStudyUpload {id:$id}) SET item.state="abandoned"',{id:input.uploadId});return {id:input.uploadId,state:'abandoned'};}if(record.state==='abandoned')throw error('Upload was explicitly abandoned.',409);const spec=JSON.parse(record.specification),chunks=JSON.parse(record.chunks);
   if(operation==='finish'){if(record.received!==spec.archive_bytes)throw error('Upload is incomplete; no import started.',409);return {spec,chunks};}
   if(input.offset!==record.received){const old=chunks.find(chunk=>chunk.offset===input.offset);if(old?.checksum===blob.checksum&&old.bytes===blob.bytes)return {id:input.uploadId,received:record.received,replayed:true};throw error('Chunk offset differs from the retained exact upload.',409);}
   if(record.received+blob.bytes>spec.archive_bytes||chunks.length>=4096)throw error('Chunk exceeds declared archive bytes or chunk count.',413);
   const artifactId=await this.store.registerArtifact(tx,{...blob,scope:'project:'+binding.projectId,kind:'study-upload-chunk'});chunks.push({offset:input.offset,...blob,artifactId});
   await tx.run('MATCH (item:BMStudyUpload {id:$id}),(artifact:BMArtifact {id:$artifactId}) SET item.received=$received,item.chunks=$chunks MERGE (item)-[:USES]->(artifact)',{id:input.uploadId,artifactId,received:record.received+blob.bytes,chunks:JSON.stringify(chunks)});return {id:input.uploadId,received:record.received+blob.bytes};});
  if(operation==='chunk'||operation==='abandon')return selected;
  const execution_id=uuid([binding.userId,binding.projectId,'study-import',input.idempotencyKey]),request={operation:'study_import',execution_id,archive_sha256:selected.spec.archive_sha256,archive_bytes:selected.spec.archive_bytes,max_expanded_bytes:selected.spec.max_expanded_bytes,corpus_job:input.corpusJobId,audit_job:input.auditJobId};
  const payload={operation:'research-study-import',execution_id,request,chunks:selected.chunks,authorization:binding,engine_identity:this.integration.runner.identity};
  const inputBlob=await this.files.put(payload),artifactId=await this.store.tx(true,async tx=>{await this.integration.auth.authorize(binding,binding.projectId,true,tx);const id=await this.store.registerArtifact(tx,{...inputBlob,scope:'project:'+binding.projectId,kind:'study-import-input'});for(const chunk of selected.chunks)await tx.run('MATCH (a:BMArtifact {id:$id}),(b:BMArtifact {id:$child}) MERGE (a)-[:DEPENDS_ON]->(b)',{id,child:chunk.artifactId});return id;});
  const response=await this.integration.auth.submit(binding,'study-import:'+input.idempotencyKey,payload,{id:artifactId});return this.integration.status(binding,response.id);
 }
 check(payload){
  const manifest=payload.manifest,request=payload.input_binding?.request;
  if(payload.operation!=='research-study-import'||manifest?.schema_version!=='bnr.project-study-import.v1'||manifest.execution_id!==request?.execution_id||manifest.archive_sha256!==request.archive_sha256||manifest.archive_bytes!==request.archive_bytes||manifest.compute_executed!==false||!Array.isArray(manifest.files)||manifest.files.length!==payload.typed_artifacts?.length||manifest.total_bytes>request.max_expanded_bytes)throw error('Portable study import binding changed.',409);
  const seen=new Set();let total=0;
  for(let index=0;index<manifest.files.length;index++){const file=manifest.files[index],typed=payload.typed_artifacts[index];if(typeof file.path!=='string'||!file.path||file.path.includes('\\')||file.path.includes(':')||file.path.split('/').some(part=>!part||part==='.'||part==='..')||seen.has(file.path)||!hash(file.sha256)||!Number.isSafeInteger(file.bytes)||file.bytes<0||typed.checksum!==file.sha256||typed.bytes!==file.bytes||typed.format!==file.format||typed.mediaType!==file.mediaType)throw error('Imported artifact identity changed.',409);seen.add(file.path);total+=file.bytes;}
  const original=manifest.files.find(file=>file.path===`transfer-origin/${request.execution_id}/source.zip`);if(original?.sha256!==request.archive_sha256||original.bytes!==request.archive_bytes)throw error('Original uploaded archive is not retained exactly.',409);
  if(total!==manifest.total_bytes)throw error('Imported byte accounting changed.',409);
  for(const [stage,ref]of Object.entries(manifest.bootstrap)){if(ref.stage!==(stage==='corpus'?'build_corpus':'audit_corpus')||manifest.files.find(file=>file.path===`jobs/${ref.job_id}/result.json`)?.sha256!==ref.result_sha256)throw error('Imported corpus/audit selection changed.',409);}
  return payload;
 }
 async run(job,input,signal){
  const authorize=()=>this.integration.auth.authorize(input.authorization,input.authorization.projectId,true);await authorize();
  if(canonical(input.engine_identity)!==canonical(this.integration.runner.identity))throw error('Import engine changed; use a fresh key.',409);
  const self=this;async function* chunks(){for(const chunk of input.chunks){signal?.throwIfAborted();await authorize();await self.files.verifyBytes(chunk.checksum,{maxBytes:chunk.bytes});yield* createReadStream(self.files.location(chunk.checksum));}}
  const archive=await this.files.putStream(chunks(),{format:'zip',mediaType:'application/zip',maxBytes:input.request.archive_bytes});if(archive.checksum!==input.request.archive_sha256||archive.bytes!==input.request.archive_bytes)throw error('Uploaded archive checksum/size differs.',409);
  const workspace=await realpath(this.integration.runner.workspace),staged=path.join(workspace,'study-upload-'+input.execution_id+'.zip');
  try{await copyFile(this.files.location(archive.checksum),staged,1);}catch(problem){if(problem.code!=='EEXIST')throw problem;}
  if((await lstat(staged)).isSymbolicLink()||await realpath(staged)!==staged)throw error('Import staging alias forbidden.',409);
  const manifest=await runEngine(this.integration.runner,input.request,signal,value=>this.store.checkpoint(job,value),authorize),root=await realpath(path.join(workspace,'imported-'+input.execution_id));
  if(root!==path.join(workspace,'imported-'+input.execution_id))throw error('Imported directory alias forbidden.',409);
  const typed_artifacts=[];
  this.check({operation:input.operation,manifest,input_binding:{request:input.request},typed_artifacts:manifest.files.map(file=>({checksum:file.sha256,bytes:file.bytes,format:file.format,mediaType:file.mediaType}))});
  for(const file of manifest.files){signal?.throwIfAborted();await authorize();const target=path.join(root,file.path);if((await lstat(target)).isSymbolicLink()||!(await realpath(target)).startsWith(root+path.sep))throw error('Imported artifact escaped its owner.',409);const stored=await this.files.putStream(createReadStream(target),{format:file.format,mediaType:file.mediaType,maxBytes:file.bytes});if(stored.checksum!==file.sha256||stored.bytes!==file.bytes)throw error('Imported artifact changed during ingestion.',409);typed_artifacts.push(stored);}
  return this.check({operation:input.operation,manifest,typed_artifacts,input_binding:{request:input.request,engine_identity:input.engine_identity},authorization:input.authorization});
 }
 async verify(payload){
  this.check(payload);const {manifest}=payload,byPath=new Map(manifest.files.map(file=>[file.path,file]));
  const read=async(name,maximum=32*1024**2)=>{const file=byPath.get(name);if(!file||file.format!=='json'||file.bytes>maximum)throw error('Imported sealed metadata is absent/oversized.',409);return this.files.get(file.sha256);};
  if(canonical(await read('study-spec.json'))!==canonical(manifest.protocol))throw error('Imported original protocol changed.',409);
  const jobs=new Map();
  for(const ref of manifest.results){const name=`jobs/${ref.job_id}/result.json`,record=await read(name),seal=await read(`jobs/${ref.job_id}/result-integrity.json`);if(byPath.get(name)?.sha256!==ref.result_sha256||seal.sha256!==ref.result_sha256||record.id!==ref.job_id||record.stage!==ref.stage||record.state!=='completed')throw error('Imported job seal/parameters/state changed.',409);if(record.execution_context){if(byPath.get(`jobs/${ref.job_id}/parameters.json`)?.sha256!==record.parameters_sha256||canonical(await read(`jobs/${ref.job_id}/parameters.json`))!==canonical(record.parameters))throw error('Imported parameters differ from archived execution bytes.',409);}
   for(const file of record.artifacts)if(byPath.get(file.path)?.sha256!==file.sha256||byPath.get(file.path)?.bytes!==file.bytes)throw error('Imported declared artifact changed.',409);jobs.set(ref.job_id,record);}
  for(const record of jobs.values()){const spec=record.execution_context?.spec;for(const ref of [...Object.values(spec?.dependencies||{}),...(spec?.related_jobs||[])]){const retained=manifest.results.find(item=>item.job_id===ref.job_id);if(!retained||retained.stage!==ref.stage||retained.result_sha256!==ref.result_sha256)throw error('Imported prerequisite closure changed.',409);}}
  if(manifest.bootstrap.corpus.job_id!==payload.input_binding.request.corpus_job||manifest.bootstrap.audit.job_id!==payload.input_binding.request.audit_job||!jobs.has(manifest.bootstrap.corpus.job_id)||!jobs.has(manifest.bootstrap.audit.job_id))throw error('Imported explicit corpus/audit selection changed.',409);
  const corpus=jobs.get(manifest.bootstrap.corpus.job_id),audit=jobs.get(manifest.bootstrap.audit.job_id),bound=audit.execution_context?.spec?.dependencies?.build_corpus?.job_id||audit.result?.corpus_job;
  if(manifest.reference_metadata_path&&manifest.reference_metadata_path!==`jobs/${corpus.id}/reference-metadata.json`)throw error('Imported metadata corpus selection changed.',409);
  if(bound!==corpus.id||canonical(corpus.parameters.eligibility||{})!==canonical(manifest.eligibility)||manifest.raw_records_path!==`jobs/${corpus.id}/raw-records.json`)throw error('Imported population/audit binding changed.',409);
  const screening=manifest.screening_bundles||[];
  if(!Array.isArray(screening)||screening.length>1000)throw error('Imported screening inventory exceeds its bound.',409);
  const declared=new Set();
  for(const descriptor of screening){
   const file=byPath.get(descriptor.path);if(!/^screening\/[a-f0-9]{64}\.json$/.test(descriptor.path||'')||declared.has(descriptor.path)||!file||file.sha256!==descriptor.sha256||file.bytes!==descriptor.bytes||file.sha256!==descriptor.path.slice(10,-5))throw error('Imported screening descriptor changed.',409);declared.add(descriptor.path);
   const value=await read(descriptor.path,35*1024**2),source=jobs.get(value.corpus?.job_id),ref=manifest.results.find(item=>item.job_id===value.corpus?.job_id);
   if(value.schema_version!=='bnr.screening-supplement.v1'||source?.stage!=='build_corpus'||value.corpus?.stage!=='build_corpus'||ref?.result_sha256!==value.corpus?.result_sha256||canonical(value.corpus)!==canonical(descriptor.corpus))throw error('Imported screening corpus reference changed.',409);
   const checked=inspectPacket(value.packet),raw=await read(`jobs/${source.id}/raw-records.json`),mode=value.binding?.mode;
   if(value.packet.target_sha256!==descriptor.target_sha256||canonical(checked.target.eligibility)!==canonical(source.parameters.eligibility||{}))throw error('Imported screening target or eligibility changed.',409);
   const excluded=new Set(checked.decisions.filter(row=>row.decision==='exclude').map(row=>row.record_key)),indices=checked.records.map((_,index)=>index).filter(index=>mode==='original_source'||!excluded.has(recordKey(value.packet.source_records_sha256,index)));
   if(!['original_source','explicit_human_selection'].includes(mode)||canonical(indices)!==canonical(value.binding.record_indices)||canonical(indices.map(index=>checked.records[index]))!==canonical(raw))throw error('Imported screening source values/order or explicit selection changed.',409);
  }
  const present=manifest.files.filter(file=>/^screening\/[a-f0-9]{64}\.json$/.test(file.path));if(present.length!==declared.size||present.some(file=>!declared.has(file.path)))throw error('Imported screening supplements must be explicitly declared.',409);
  const policies=manifest.screening_source_policies||[],targets=new Set(screening.map(item=>item.target_sha256)),policyPaths=new Set();
  if(!Array.isArray(policies)||policies.length>1000)throw error('Imported screening source policy inventory exceeds its bound.',409);
  for(const descriptor of policies){const file=byPath.get(descriptor.path),target=descriptor.target_sha256;if(!targets.has(target)||descriptor.path!==`screening-policy/${target}.json`||policyPaths.has(descriptor.path)||!file||file.sha256!==descriptor.sha256||file.bytes!==descriptor.bytes)throw error('Imported screening source policy descriptor changed.',409);policyPaths.add(descriptor.path);const value=await read(descriptor.path,10000),expected={schema_version:'bnr.screening-source-policy.v1',target_sha256:target,source:'skill_subagent',localAiAllowed:false,execution_attestation:'Source reservation only; no subagent execution asserted'};if(canonical(value)!==canonical(expected))throw error('Imported screening source reservation changed.',409);}
  const policyFiles=manifest.files.filter(file=>file.path.startsWith('screening-policy/'));if(policyFiles.length!==policyPaths.size||policyFiles.some(file=>!policyPaths.has(file.path)))throw error('Imported screening source policies must be explicitly declared.',409);
  const reviews=manifest.screening_reviews||[],reviewPaths=new Set();
  if(!Array.isArray(reviews)||reviews.length>1000)throw error('Imported screening review inventory exceeds its bound.',409);
  for(const descriptor of reviews){const file=byPath.get(descriptor.path);if(!/^screening-review\/[a-f0-9]{64}\.json$/.test(descriptor.path||'')||reviewPaths.has(descriptor.path)||!file||file.sha256!==descriptor.sha256||file.bytes!==descriptor.bytes||descriptor.path!==`screening-review/${file.sha256}.json`)throw error('Imported screening review descriptor changed.',409);reviewPaths.add(descriptor.path);
   const value=await read(descriptor.path,66*1024**2),source=jobs.get(value.corpus?.job_id),ref=manifest.results.find(item=>item.job_id===value.corpus?.job_id);
   if(value.schema_version!=='bnr.screening-review-supplement.v1'||source?.stage!=='build_corpus'||ref?.result_sha256!==value.corpus?.result_sha256||canonical(value.corpus)!==canonical(descriptor.corpus)||!this.integration.screeningBulk)throw error('Imported screening review requires its exact retained corpus and review service.',409);
   const checked=this.integration.screeningBulk.validateReview(value.review),packet=value.review.packet,raw=await read(`jobs/${source.id}/raw-records.json`),excluded=new Set(packet.decisions.filter(r=>r.decision==='exclude').map(r=>r.record_key)),selected=checked.records.filter((_,index)=>!excluded.has(recordKey(packet.source_records_sha256,index)));
   if(packet.target_sha256!==descriptor.target_sha256||canonical(checked.target.eligibility)!==canonical(source.parameters.eligibility||{})||canonical(raw)!==canonical(checked.records)&&canonical(raw)!==canonical(selected))throw error('Imported screening review source or recorded selection changed.',409);
  }
  const reviewFiles=manifest.files.filter(file=>file.path.startsWith('screening-review/'));if(reviewFiles.length!==reviewPaths.size||reviewFiles.some(file=>!reviewPaths.has(file.path)))throw error('Imported screening reviews must be explicitly declared.',409);
  return payload;
 }
 async publication(payload,tx,job){
  await this.verify(payload);for(const file of payload.typed_artifacts){const checked=await this.files.verifyBytes(file.checksum,{maxBytes:file.bytes});if(checked.bytes!==file.bytes)throw error('Imported artifact changed before publication.',409);}
  const raw=payload.manifest.files.find(file=>file.path===payload.manifest.raw_records_path);
  if(!raw||raw.bytes>IMPORTED_EVIDENCE_RECORD_BYTES)throw error('Imported physical records exceed20MB project evidence profile.',413);
  const works=await this.files.get(raw.sha256);if(!Array.isArray(works)||works.length>10000)throw error('Imported raw works exceed project evidence profile.',413);
  let metadata;if(payload.manifest.reference_metadata_path){const selected=payload.manifest.files.find(file=>file.path===payload.manifest.reference_metadata_path);if(!selected||selected.bytes>IMPORTED_EVIDENCE_RECORD_BYTES)throw error('Imported separate metadata exceeds20MB.',413);metadata=await this.files.get(selected.sha256);if(!Array.isArray(metadata)||metadata.length>10000)throw error('Imported metadata exceeds project profile.',413);}
  const snapshot={works,...(metadata?{metadata}:{}),specification:{kind:'portable_study',archive_sha256:payload.manifest.archive_sha256,original_study_id:payload.manifest.protocol.id,eligibility:payload.manifest.eligibility},publicEvidence:false,exhausted:false,total:null,retrievedAt:null};
  const blob=await this.files.put(snapshot),artifactId=await this.store.registerArtifact(tx,{...blob,scope:'project:'+payload.authorization.projectId,kind:'portable-study-evidence'}),id=digest([payload.authorization.projectId,artifactId]);
  await tx.run('MATCH (project:BMProject {id:$projectId}),(artifact:BMArtifact {id:$artifactId}),(job:BMJob {id:$jobId}) MERGE (ref:BMEvidenceRef {id:$id}) ON CREATE SET ref.projectId=$projectId,ref.artifactId=$artifactId,ref.details=$details,ref.createdAt=$now MERGE (project)-[:HAS_EVIDENCE]->(ref) MERGE (ref)-[:USES]->(artifact) MERGE (artifact)-[:DEPENDS_ON_RUN]->(job) SET job.importEvidenceId=$id',{projectId:payload.authorization.projectId,artifactId,jobId:job.id,id,details:JSON.stringify({query:'Imported portable study',retrieved:works.length,archive_sha256:payload.manifest.archive_sha256}),now:Date.now()});
  const caseIds=[],screeningCases=[];
  for(const descriptor of payload.manifest.screening_bundles||[]){
   if(descriptor.corpus.job_id!==payload.manifest.bootstrap.corpus.job_id)continue;
   if(!this.integration.screening)throw error('Screening service is required to adopt retained recommendations before publishing this result.',503);
   const value=await this.files.get(descriptor.sha256),summary=await this.integration.screening.adopt(payload.authorization,id,blob.checksum,value.packet,'portable-'+digest([job.id,descriptor.sha256]),{tx,reference:{id,artifact:{id:artifactId,checksum:blob.checksum,scope:'project:'+payload.authorization.projectId}},snapshot,scopeSuffix:'portable:'+descriptor.sha256});caseIds.push(summary.caseId);screeningCases.push({caseId:summary.caseId,bundlePath:descriptor.path,bundleSha256:descriptor.sha256,targetSha256:descriptor.target_sha256});
  }
  for(const descriptor of payload.manifest.screening_reviews||[]){
   if(descriptor.corpus.job_id!==payload.manifest.bootstrap.corpus.job_id)continue;
   if(!this.integration.screeningBulk)throw error('Screening review service is required before publishing retained review history.',503);
   const value=await this.files.get(descriptor.sha256),summary=await this.integration.screeningBulk.adopt(payload.authorization,id,blob.checksum,value.review,'portable-review-'+digest([job.id,descriptor.sha256]),{tx,reference:{id,artifact:{id:artifactId,checksum:blob.checksum,scope:'project:'+payload.authorization.projectId}},snapshot,scopeSuffix:'portable-review:'+descriptor.sha256});caseIds.push(summary.caseId);screeningCases.push({caseId:summary.caseId,reviewPath:descriptor.path,reviewSha256:descriptor.sha256,targetSha256:descriptor.target_sha256});
  }
  if(caseIds.length)await tx.run('MATCH (job:BMJob {id:$id}) SET job.screeningCaseIds=$caseIds,job.screeningCases=$screeningCases',{id:job.id,caseIds:JSON.stringify([...new Set(caseIds)]),screeningCases:JSON.stringify(screeningCases)});
 }
}
