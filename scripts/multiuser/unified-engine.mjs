import {createReadStream} from 'node:fs';
import {lstat,realpath,mkdir,copyFile,readFile} from 'node:fs/promises';
import path from 'node:path';
import {canonical,digest,error} from './core.mjs';
import {createHash} from 'node:crypto';
import {evidenceExchange} from './research-contracts.mjs';
import {runEngine} from './research-runner.mjs';
import {inspectPacket} from './corpus-screening-core.mjs';

const uuid=value=>{const h=digest(value);return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20,32)}`;};
const inside=(root,file)=>{const relative=path.relative(root,file);return relative!==''&&!relative.startsWith('..')&&!path.isAbsolute(relative);};
const parentStages=new Set('audit_corpus construct_network run_analysis validate diagnostics temporal identity report build_corpus text_model review interpretation export bibliometrics native'.split(' '));

// Called only after project authorization and full verification of this exact parent.
// Inherited jobs remain addressable across generations even though results lists only fresh steps.
export async function verifiedParentBindings(manifest,bindings,files){
 if(!bindings||typeof bindings!=='object'||Array.isArray(bindings)||Object.keys(bindings).length>100)throw error('Provide at most 100 explicit parent aliases.',422);
 const available=new Map(manifest.results.map(result=>[result.step_id,result])),descriptors=new Map(manifest.files.map(file=>[file.path,file])),inputs={};
 for(const [alias,selector]of Object.entries(bindings)){
  if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(alias)||['corpus','audit'].includes(alias)||typeof selector!=='string')throw error('Invalid parent step alias.',422);
  if(available.has(selector)){const ref=available.get(selector);inputs[alias]={stage:ref.stage,job_id:ref.job_id,result_sha256:ref.result_sha256};continue;}
  const match=/^job:([A-Za-z0-9][A-Za-z0-9._-]{0,79})$/.exec(selector);if(!match)throw error('Invalid parent step alias.',422);
  const id=match[1],descriptor=descriptors.get(`jobs/${id}/result.json`),seal=descriptors.get(`jobs/${id}/result-integrity.json`);
  if(!descriptor||!seal||descriptor.format!=='json'||seal.format!=='json'||descriptor.bytes>32*1024**2||seal.bytes>1000000)throw error('Selected prerequisite is not retained in this parent result.',422);
  const record=await files.get(descriptor.sha256),integrity=await files.get(seal.sha256);
  if(record.id!==id||record.state!=='completed'||!parentStages.has(record.stage)||integrity.sha256!==descriptor.sha256||record.execution_context&&record.execution_context.spec?.stage!==record.stage||!Array.isArray(record.artifacts)||record.artifacts.some(artifact=>{const file=descriptors.get(artifact.path);return !file||file.sha256!==artifact.sha256||file.bytes!==artifact.bytes;}))throw error('Retained prerequisite identity, state or artifact binding changed.',409);
  inputs[alias]={stage:record.stage,job_id:id,result_sha256:descriptor.sha256};
 }
 return inputs;
}

export class UnifiedEngine{
 constructor(integration){this.integration=integration;this.store=integration.store;this.files=integration.files;}
 async submit(binding,input){
  const integration=this.integration;await integration.auth.authorize(binding,binding.projectId,true);
  if(!integration.runner)throw error('Shared engine is not configured.',503);
  if(!input||Object.keys(input).some(k=>!['evidenceId','expectedEvidenceChecksum','idempotencyKey','protocol','eligibility','plan','parentResultId','expectedParentChecksum','parentBindings','retryOf','screening'].includes(k))||typeof input.idempotencyKey!=='string'||!input.idempotencyKey.length||input.idempotencyKey.length>160||!/^[a-f0-9]{64}$/.test(input.expectedEvidenceChecksum||''))throw error('Provide explicit evidence/checksum, protocol, plan and idempotency key.',422);
  const evidence=await this.store.evidence(binding.userId,binding.projectId,input.evidenceId);
  if(evidence.artifact.checksum!==input.expectedEvidenceChecksum)throw error('Selected evidence checksum changed.',409);
  const snapshot=await this.files.get(evidence.artifact.checksum),exchange=evidenceExchange(evidence,snapshot,{});
  if(input.screening!==undefined&&(!input.screening||typeof input.screening!=='object'||Array.isArray(input.screening)||Object.keys(input.screening).some(key=>!['caseId','caseChecksum','revision'].includes(key))||!/^[a-f0-9]{64}$/.test(input.screening.caseId||'')||input.screening.caseChecksum!==undefined&&!/^[a-f0-9]{64}$/.test(input.screening.caseChecksum)||input.screening.revision!==undefined&&(!Number.isSafeInteger(input.screening.revision)||input.screening.revision<0)))throw error('Choose an exact screening case reference.',422);
  if((input.screening||snapshot.screening)&&!integration.screening)throw error('Screening service is unavailable; the retained review cannot be silently omitted.',503);
  const screening=integration.screening?await integration.screening.forSubmission(binding,input.screening,evidence,snapshot,input.protocol,input.eligibility||{}):null;
  if(screening)inspectPacket(screening.packet);
  const profile=await runEngine(integration.runner,{operation:'engine_catalog'},undefined,async()=>{},()=>integration.auth.authorize(binding,binding.projectId,true));
  let parent,parentArtifactId;
  if(input.parentResultId){
   const {reference,payload}=await this.result(binding,input.parentResultId);await this.verifyExecution(payload);
   parentArtifactId=reference.artifact.id;
   if(reference.artifact.checksum!==input.expectedParentChecksum)throw error('Parent result checksum changed.',409);
   const imported=payload.operation==='research-study-import';
   if(imported){const raw=payload.manifest.files.find(file=>file.path===payload.manifest.raw_records_path);if(!raw||canonical(await this.files.get(raw.sha256))!==canonical(snapshot.works)||payload.manifest.reference_metadata_path&&canonical(await this.files.get(payload.manifest.files.find(file=>file.path===payload.manifest.reference_metadata_path).sha256))!==canonical(snapshot.metadata||[])||canonical(payload.manifest.eligibility)!==canonical(input.eligibility||{}))throw error('Imported continuation requires the same exact physical evidence and eligibility.',409);}
   else{const previous=JSON.parse(payload.input_binding.request.input_json);if(previous.exchange.parent.evidence_checksum!==evidence.artifact.checksum||canonical(previous.eligibility)!==canonical(input.eligibility||{}))throw error('Parent continuation requires the same frozen evidence and eligibility.',409);}
   if(!input.parentBindings||typeof input.parentBindings!=='object'||Array.isArray(input.parentBindings))throw error('Provide explicit parent step aliases.',422);
   const inputs=await verifiedParentBindings(payload.manifest,input.parentBindings,this.files);
   parent={result_checksum:reference.artifact.checksum,execution_id:payload.manifest.execution_id,files:payload.manifest.files,total_bytes:payload.manifest.total_bytes,bootstrap:payload.manifest.bootstrap,inputs,...(imported?{origin:'portable_archive'}:{})};
  }else if(input.expectedParentChecksum!==undefined||input.parentBindings!==undefined)throw error('Parent options require an explicit result.',422);
  let retry,retryArtifactId;
  if(input.retryOf!==undefined){
   if(typeof input.retryOf!=='string'||!/^([a-f0-9-]{36})$/.test(input.retryOf))throw error('Retry requires an exact owned failed/cancelled subscription.',422);
   const selected=await this.store.subscription(binding.userId,input.retryOf);if(selected.subscription.projectId!==binding.projectId||!['failed','cancelled'].includes(selected.job.state))throw error('Retry requires a terminal attempt in this project.',409);
   const original=await this.store.artifact(selected.job.inputArtifact),prior=await this.files.get(original.checksum);
   if(prior.operation!=='research-unified'||prior.authorization.userId!==binding.userId||prior.authorization.projectId!==binding.projectId)throw error('Select your original shared-engine attempt.',409);
   const specification=JSON.parse(prior.request.input_json);
   if(specification.exchange.parent.evidence_checksum!==evidence.artifact.checksum||canonical(specification.eligibility)!==canonical(input.eligibility||{}))throw error('Retry requires the same exact evidence/eligibility; use a distinct analysis otherwise.',409);
   retryArtifactId=original.id;retry={subscription_id:input.retryOf,job_id:selected.job.id,execution_id:prior.execution_id,input_sha256:original.checksum,request_sha256:prior.request.input_sha256,state:selected.job.state};
  }
  const input_json=canonical({exchange,protocol:input.protocol,eligibility:input.eligibility||{},plan:input.plan,profile:{engine_sha256:profile.runtime.sha256,operator_sha256:profile.operator_identity},...(parent?{parent}:{}),...(retry?{retry}:{}),...(screening?.review?{screening_review:screening.review}:screening?{screening:screening.packet}:{})});
  const request={operation:'unified',execution_id:uuid([binding.userId,binding.projectId,'unified',input.idempotencyKey]),input_json,input_sha256:digest(input_json)};
  await runEngine(integration.runner,{...request,operation:'unified_preflight'},undefined,async()=>{},()=>integration.auth.authorize(binding,binding.projectId,true));
  if(parent){
   const root=path.join(await realpath(integration.runner.workspace),'parent-'+request.execution_id);await mkdir(root,{recursive:true});if(await realpath(root)!==root)throw error('Parent staging alias denied.',409);
   for(const descriptor of parent.files){
    await integration.auth.authorize(binding,binding.projectId,true);const file=path.join(root,descriptor.path);await mkdir(path.dirname(file),{recursive:true});
    const directory=await realpath(path.dirname(file));if(directory!==root&&!inside(root,directory))throw error('Parent staging directory escaped its owner.',409);
    await this.files.verifyBytes(descriptor.sha256,{maxBytes:descriptor.bytes});
    try{await copyFile(this.files.location(descriptor.sha256),file,1);}catch(problem){if(problem.code!=='EEXIST')throw problem;}
    if((await lstat(file)).isSymbolicLink()||!inside(root,await realpath(file)))throw error('Parent staging bytes changed.',409);
    const hash=createHash('sha256');let bytes=0;for await(const chunk of createReadStream(file)){bytes+=chunk.length;if(bytes>descriptor.bytes)throw error('Parent staging byte bound exceeded.',409);hash.update(chunk);}if(bytes!==descriptor.bytes||hash.digest('hex')!==descriptor.sha256)throw error('Parent staging bytes changed.',409);
   }
  }
  const payload={operation:'research-unified',execution_id:request.execution_id,request,engine_identity:integration.runner.identity,authorization:binding,evidenceArtifactId:evidence.artifact.id,...(parentArtifactId?{parentArtifactId}:{}),...(retryArtifactId?{retryArtifactId}:{}),...(screening?{screeningCaseIds:screening.caseIds,screeningHistory:screening.history||null}:{})};
  const blob=await this.files.put(payload),artifactId=await this.store.tx(true,tx=>this.store.registerArtifact(tx,{...blob,scope:'project:'+binding.projectId,kind:'unified-input'}));
  const response=await integration.auth.submit(binding,'unified:'+input.idempotencyKey,payload,{id:artifactId});return integration.status(binding,response.id);
 }
 check(payload){
  if(payload.operation==='research-study-import')return this.integration.transfer.check(payload);
  const manifest=payload.manifest,request=payload.input_binding?.request;
  if(payload.operation!=='research-unified'||manifest?.schema_version!=='bnr.project-engine-result.v1'||manifest.execution_id!==request?.execution_id||manifest.input_sha256!==request.input_sha256||digest(request.input_json)!==request.input_sha256||!Array.isArray(payload.typed_artifacts)||!Array.isArray(manifest.files)||manifest.files.length!==payload.typed_artifacts.length)throw error('Unified result input/manifest binding failed.',409);
  const names=new Set();let bytes=0;
  for(let index=0;index<manifest.files.length;index++){
   const file=manifest.files[index],stored=payload.typed_artifacts[index];
   if(typeof file.path!=='string'||!file.path||file.path.includes('\\')||file.path.includes(':')||file.path.split('/').some(part=>!part||part==='.'||part==='..')||names.has(file.path)||!Number.isSafeInteger(file.bytes)||file.bytes<0||!/^[a-f0-9]{64}$/.test(file.sha256)||stored.checksum!==file.sha256||stored.bytes!==file.bytes||stored.format!==file.format||stored.mediaType!==file.mediaType)throw error('Unified artifact descriptor changed.',409);
   names.add(file.path);bytes+=file.bytes;
  }
  if(bytes!==manifest.total_bytes)throw error('Unified result byte accounting failed.',409);
  if(manifest.files.find(file=>file.path==='project-input.json')?.sha256!==request.input_sha256||!Array.isArray(manifest.results)||manifest.results.some(result=>manifest.files.find(file=>file.path===`jobs/${result.job_id}/result.json`)?.sha256!==result.result_sha256))throw error('Unified executed-job or input-file evidence is missing.',409);
  const input=JSON.parse(request.input_json),steps=input.plan.steps;
  if(manifest.runtime?.sha256!==input.profile.engine_sha256||manifest.results.length!==steps.length||steps.some((step,index)=>manifest.results[index].step_id!==step.id||manifest.results[index].stage!==step.stage))throw error('Unified result does not execute the exact requested plan.',409);
  return payload;
 }
 async verifyExecution(payload){
  if(payload.operation==='research-study-import')return this.integration.transfer.verify(payload);
  this.check(payload);const {manifest}=payload,input=JSON.parse(payload.input_binding.request.input_json),files=new Map(manifest.files.map((file,index)=>[file.path,{...file,index}]));
  const read=async name=>{const file=files.get(name);if(!file||file.bytes>32*1024**2||file.format!=='json')throw error('Missing or over-budget engine metadata: '+name,409);return this.files.get(file.sha256);};
  const protocol={...input.protocol,id:'unified-'+manifest.execution_id,budget:{...input.protocol.budget,max_seconds:input.protocol.budget.max_seconds||300,max_disk_mb:input.protocol.budget.max_disk_mb||512}};
  if(canonical(await read('study-spec.json'))!==canonical(protocol))throw error('Executed protocol differs from admission.',409);
  const expectedSources=new Map(payload.input_binding.engine_identity.sources),references={...manifest.bootstrap,...(input.parent?.inputs||{})},parentFiles=new Map((input.parent?.files||[]).map(file=>[file.path,file]));
  if(input.retry&&canonical(await read('retry-binding.json'))!==canonical(input.retry))throw error('Retry lineage changed.',409);
  if(input.parent){
   if(canonical(await read('parent-binding.json'))!==canonical(input.parent))throw error('Parent binding differs from admission.',409);
   for(const [name,original]of parentFiles){const target=name.startsWith('jobs/')?name:'parent-origin/'+name;if(files.get(target)?.sha256!==original.sha256||files.get(target)?.bytes!==original.bytes)throw error('Inherited parent artifact changed.',409);}
  }
  const runtimeBody={...manifest.runtime};delete runtimeBody.sha256;
  if(files.get('engine-identity.json')?.sha256!==input.profile.engine_sha256||canonical(await read('engine-identity.json'))!==canonical(runtimeBody)||input.profile.operator_sha256!==null&&files.get('operator-identity.json')?.sha256!==input.profile.operator_sha256)throw error('Runtime identity body does not hash to admission.',409);
  if(Object.keys(manifest.bootstrap).sort().join(',')!=='audit,corpus')throw error('Execution bootstrap evidence missing.',409);
  const checked=new Set();
  const verifyJob=async ref=>{
   if(!ref||!/^[A-Za-z0-9._-]{1,80}$/.test(ref.job_id)||checked.has(ref.job_id))throw error('Repeated or invalid engine job.',409);checked.add(ref.job_id);
   const name=`jobs/${ref.job_id}/result.json`,record=await read(name),integrity=await read(`jobs/${ref.job_id}/result-integrity.json`);
   if(files.get(name).sha256!==ref.result_sha256||integrity.sha256!==ref.result_sha256||record.id!==ref.job_id||record.stage!==ref.stage||record.state!=='completed')throw error('Engine job identity/state differs.',409);
   const sourceName=source=>source.path.replace(/^runtime-source\/(?:bnr\/)?/,'');
   const inherited=parentFiles.has(name);
   if(!Array.isArray(record.runtime_source)||!inherited&&(record.runtime_source.length!==expectedSources.size||new Set(record.runtime_source.map(sourceName)).size!==expectedSources.size)||record.runtime_source.some(source=>!inherited&&expectedSources.get(sourceName(source))!==source.sha256||files.get(`jobs/${ref.job_id}/${source.path}`)?.sha256!==source.sha256))throw error('Executed runtime source differs from admission.',409);
   const versions=record.software_versions;
   if(!inherited&&(!versions||Object.keys(versions).sort().join(',')!=='duckdb,igraph,leidenalg,networkx,pyarrow'||Object.entries(versions).some(([name,version])=>manifest.runtime.software_versions[name]!==version)||record.python_version!==manifest.runtime.python_version||record.platform!==manifest.runtime.platform))throw error('Executed dependency versions differ from admission.',409);
   if(!Array.isArray(record.artifacts)||record.artifacts.some(artifact=>files.get(artifact.path)?.sha256!==artifact.sha256||files.get(artifact.path)?.bytes!==artifact.bytes))throw error('Declared job artifacts are missing or changed.',409);
   if(record.execution_context){
    const prefix=`jobs/${ref.job_id}/`;
    if(files.get(prefix+'execution-context.json')?.sha256!==record.execution_context_sha256||files.get(prefix+'execution-spec.json')?.sha256!==record.execution_context.spec_sha256||files.get(prefix+'parameters.json')?.sha256!==record.parameters_sha256||canonical(await read(prefix+'execution-context.json'))!==canonical(record.execution_context)||canonical(await read(prefix+'execution-spec.json'))!==canonical(record.execution_context.spec)||canonical(await read(prefix+'parameters.json'))!==canonical(record.parameters))throw error('Execution context/parameter hashes disagree with original bytes.',409);
   }
   return record;
  };
  const corpus=await verifyJob(references.corpus),audit=await verifyJob(references.audit);
  if(corpus.stage!=='build_corpus'||audit.stage!=='audit_corpus'||(input.parent?.origin==='portable_archive'?canonical(corpus.parameters.eligibility||{})!==canonical(input.eligibility):canonical(corpus.parameters)!==canonical({format:'bibliomap_exchange',evidence_sha256:input.exchange.records_sha256,eligibility:input.eligibility}))||audit.result?.corpus_job!==corpus.id)throw error('Execution bootstrap is not bound to selected evidence.',409);
  if(canonical(await read(`jobs/${corpus.id}/raw-records.json`))!==canonical(JSON.parse(input.exchange.records_json)))throw error('Imported raw observations changed.',409);
  if(files.has(`jobs/${corpus.id}/reference-metadata.json`)&&canonical(await read(`jobs/${corpus.id}/reference-metadata.json`))!==canonical(input.exchange.reference_metadata_json?JSON.parse(input.exchange.reference_metadata_json):[]))throw error('Separate retained reference metadata changed.',409);
  const expectedSpec=(stage,parameters,dependencies,related_jobs)=>({schema_version:'bnr.execution-spec.v1',engine_identity:input.profile.engine_sha256,protocol_sha256:files.get('study-spec.json').sha256,stage,parameters,dependencies,related_jobs,...(input.profile.operator_sha256===null?{}:{operator_identity:input.profile.operator_sha256})});
  const auditSpec=expectedSpec('audit_corpus',{}, {build_corpus:references.corpus},[]);
  if(canonical(audit.execution_context?.spec)!==canonical(auditSpec))throw error('Audit input context changed.',409);
  for(let index=0;index<input.plan.steps.length;index++){
   const step=input.plan.steps[index],ref=manifest.results[index],record=await verifyJob(ref),parameters=structuredClone(step.parameters),related=[...step.related_jobs];
   for(const [field,value]of Object.entries(step.job_bindings)){const aliases=Array.isArray(value)?value:[value];related.push(...aliases);parameters[field]=Array.isArray(value)?aliases.map(alias=>references[alias].job_id):references[value].job_id;}
   for(const [field,artifact]of Object.entries(step.artifact_bindings)){const ref=references[artifact.step_id];related.push(artifact.step_id);const source=files.get(`jobs/${ref.job_id}/${artifact.artifact_name}`);if(!source)throw error('Referenced plan artifact missing.',409);parameters[field]={job_id:ref.job_id,artifact_name:artifact.artifact_name,sha256:source.sha256};}
   const spec=expectedSpec(step.stage,parameters,Object.fromEntries(Object.entries(step.dependencies).map(([stage,alias])=>[stage,references[alias]])),[...new Set(related)].map(alias=>references[alias]));
   if(canonical(record.parameters)!==canonical(parameters)||canonical(record.execution_context?.spec)!==canonical(spec)||canonical(record.execution_context?.runtime)!==canonical(manifest.runtime))throw error('Executed settings, inputs or runtime differ from requested step.',409);
   references[step.id]={stage:ref.stage,job_id:ref.job_id,result_sha256:ref.result_sha256};
  }
  return payload;
 }
 async run(job,input,signal){
  const integration=this.integration,authorize=()=>integration.auth.authorize(input.authorization,input.authorization.projectId,true);
  await authorize();
  if(canonical(input.engine_identity)!==canonical(integration.runner.identity))throw error('Shared engine identity changed.',409);
  const manifest=await runEngine(integration.runner,input.request,signal,value=>this.store.checkpoint(job,value),authorize);
  if(manifest?.schema_version!=='bnr.project-engine-result.v1'||manifest.execution_id!==input.execution_id||manifest.input_sha256!==input.request.input_sha256||!Array.isArray(manifest.files)||manifest.files.length>100000)throw error('Invalid unified worker manifest.',409);
  this.check({operation:'research-unified',manifest,input_binding:{request:input.request},typed_artifacts:manifest.files.map(file=>({checksum:file.sha256,bytes:file.bytes,format:file.format,mediaType:file.mediaType}))});
  const maximum=(JSON.parse(input.request.input_json).protocol.budget.max_disk_mb||512)*1024**2;
  if(manifest.total_bytes>maximum)throw error('Worker artifacts exceed the selected disk budget.',413);
  const expected=new Map(integration.runner.identity.sources),sources=manifest.runtime?.sources;
  if(!Array.isArray(sources)||sources.length!==expected.size||sources.some(source=>expected.get(source.name)!==source.sha256)||manifest.runtime.python_sha256!==integration.runner.identity.python_sha256)throw error('Worker runtime differs from the pinned engine.',409);
  const workspace=await realpath(integration.runner.workspace),root=await realpath(path.join(workspace,'unified-'+input.execution_id));
  if(!inside(workspace,root))throw error('Execution workspace escaped configured storage.',409);
  const typed_artifacts=[];
  for(const file of manifest.files){
   signal?.throwIfAborted();await authorize();
   if(typeof file.path!=='string'||file.path.includes('\\')||file.path.includes(':')||file.path.split('/').some(part=>!part||part==='.'||part==='..')||!Number.isSafeInteger(file.bytes)||file.bytes<0)throw error('Invalid engine output path or length.',409);
   const target=path.resolve(root,file.path);if(!inside(root,target)||(await lstat(target)).isSymbolicLink()||!inside(root,await realpath(target)))throw error('Engine output escaped its execution.',409);
   const stored=await this.files.putStream(createReadStream(target),{format:file.format,mediaType:file.mediaType,maxBytes:file.bytes});
   if(stored.bytes!==file.bytes||stored.checksum!==file.sha256)throw error('Engine output bytes changed during ingestion.',409);
   typed_artifacts.push(stored);
  }
  return this.verifyExecution({operation:'research-unified',manifest,typed_artifacts,input_binding:{request:input.request,engine_identity:input.engine_identity},authorization:input.authorization,evidenceArtifactId:input.evidenceArtifactId,...(input.parentArtifactId?{parentArtifactId:input.parentArtifactId}:{}),...(input.retryArtifactId?{retryArtifactId:input.retryArtifactId}:{}),...(input.screeningCaseIds?{screeningCaseIds:input.screeningCaseIds,screeningHistory:input.screeningHistory||null}:{})});
 }
 async publication(payload){
  const profile=await runEngine(this.integration.runner,{operation:'engine_catalog'},undefined,async()=>{},()=>this.integration.auth.authorize(payload.authorization,payload.authorization.projectId,true)),admitted=JSON.parse(payload.input_binding.request.input_json).profile;
  if(profile.runtime.sha256!==admitted.engine_sha256||profile.operator_identity!==admitted.operator_sha256)throw error('Engine/operator assets changed before publication.',409);
  await this.verifyExecution(payload);for(const file of payload.typed_artifacts){const verified=await this.files.verifyBytes(file.checksum,{maxBytes:file.bytes});if(verified.bytes!==file.bytes)throw error('Staged artifact changed before publication.',409);}
 }
 async result(binding,id){
  await this.integration.auth.authorize(binding,binding.projectId);
  const reference=await this.store.result(binding.userId,binding.projectId,id),payload=this.check(await this.files.get(reference.artifact.checksum));
  await this.integration.auth.authorize(binding,binding.projectId);return {reference,payload};
 }
 async page(binding,id,offset=0,limit=25){
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw error('Choose a bounded manifest page.',422);
  const {reference,payload}=await this.result(binding,id),manifest=payload.manifest;
  const caseIds=payload.screeningCaseIds||JSON.parse(reference.job?.screeningCaseIds||'[]'),cases=JSON.parse(reference.job?.screeningCases||'[]');
  return {id,checksum:reference.artifact.checksum,execution_id:manifest.execution_id,input_sha256:manifest.input_sha256,runtime:manifest.runtime?.sha256??null,results:manifest.results,scientific_assurance:manifest.scientific_assurance,...(caseIds.length?{screening:{caseIds,cases,bundles:manifest.screening_bundles||[],reviews:manifest.screening_reviews||[],history:payload.screeningHistory||null}}:{}),total:manifest.files.length,total_bytes:manifest.total_bytes,offset,files:manifest.files.slice(offset,offset+limit).map((file,index)=>({index:offset+index,...file})),next_offset:offset+limit<manifest.files.length?offset+limit:null};
 }
 async bytes(binding,id,index,offset=0,maxBytes=32000){
  if(!Number.isSafeInteger(index)||index<0)throw error('Choose a manifest artifact index.',422);
  const {payload}=await this.result(binding,id),file=payload.typed_artifacts[index];if(!file)throw error('Artifact not found in this result.',404);
  const page=await this.files.readBytes(file.checksum,{offset,maxBytes,verificationMaxBytes:file.bytes});await this.integration.auth.authorize(binding,binding.projectId);
  return {id,index,path:payload.manifest.files[index].path,format:file.format,mediaType:file.mediaType,...page};
 }
}
