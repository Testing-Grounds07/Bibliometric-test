import test from 'node:test';
import assert from 'node:assert/strict';
import {StudyTransfer} from './study-transfer.mjs';
import {canonical,digest} from './core.mjs';
import {preparePacket,recordKey} from './corpus-screening-core.mjs';
import {validateReview} from './screening-bulk-core.mjs';

function fixture(){
 const blobs=new Map(),files=[];const add=(name,value,format='json')=>{const bytes=Buffer.from(format==='json'?canonical(value):value),sha256=digest(bytes);blobs.set(sha256,value);const file={path:name,sha256,bytes:bytes.length,format,mediaType:format==='json'?'application/json':'application/zip'};files.push(file);return file;};
 const works=[{id:'W1',title:'Research software'},{id:'W1',title:'Physical duplicate'}],raw=add('jobs/corpus/raw-records.json',works);
 const corpus={id:'corpus',stage:'build_corpus',state:'completed',parameters:{eligibility:{}},artifacts:[raw]},corpusFile=add('jobs/corpus/result.json',corpus);add('jobs/corpus/result-integrity.json',{sha256:corpusFile.sha256});
 const audit={id:'audit',stage:'audit_corpus',state:'completed',parameters:{},result:{corpus_job:'corpus'},artifacts:[]},auditFile=add('jobs/audit/result.json',audit);add('jobs/audit/result-integrity.json',{sha256:auditFile.sha256});
 const ref={stage:'build_corpus',job_id:'corpus',result_sha256:corpusFile.sha256},auditRef={stage:'audit_corpus',job_id:'audit',result_sha256:auditFile.sha256};
 const protocol={id:'imported-study'};add('study-spec.json',protocol);const original=add('transfer-origin/execution/source.zip','original archive','zip');
 const packet=preparePacket(works,{question:'Research software?',inclusion:[],exclusion:[],context:{}}),descriptors=[];
 for(const choice of ['include','exclude']){const selected=structuredClone(packet);selected.decisions=[{record_key:recordKey(packet.source_records_sha256,0),decision:choice,note:'Recorded human '+choice}];
  const envelope={schema_version:'bnr.screening-supplement.v1',corpus:ref,binding:{mode:'original_source',record_indices:[0,1]},packet:selected},sha=digest(envelope),file=add('screening/'+sha+'.json',envelope);descriptors.push({...file,corpus:ref,target_sha256:packet.target_sha256});}
 const manifest={schema_version:'bnr.project-study-import.v1',execution_id:'execution',archive_sha256:original.sha256,archive_bytes:original.bytes,compute_executed:false,protocol,eligibility:{},files,total_bytes:files.reduce((n,f)=>n+f.bytes,0),results:[ref,auditRef],bootstrap:{corpus:ref,audit:auditRef},raw_records_path:raw.path,screening_bundles:descriptors};
 const payload={operation:'research-study-import',manifest,input_binding:{request:{execution_id:'execution',archive_sha256:original.sha256,archive_bytes:original.bytes,max_expanded_bytes:100000,corpus_job:'corpus',audit_job:'audit'}},typed_artifacts:files.map(f=>({checksum:f.sha256,bytes:f.bytes,format:f.format,mediaType:f.mediaType})),authorization:{userId:'user',projectId:'00000000-0000-0000-0000-000000000001'}};
 const adopted=[],writes=[];const tx={run:async(q,p)=>{writes.push({q,p});return {records:[]};}},integration={files:{get:async sha=>blobs.get(sha),verifyBytes:async sha=>({bytes:files.find(f=>f.sha256===sha).bytes}),put:async value=>({checksum:digest(value),bytes:Buffer.byteLength(canonical(value))})},store:{registerArtifact:async()=> 'artifact'},screening:{adopt:async(...args)=>{adopted.push(args);return {caseId:'case-'+adopted.length};}}};
 return {transfer:new StudyTransfer(integration),integration,payload,blobs,tx,adopted,writes,add};
}

test('portable screening verifies every exact corpus binding and rejects undeclared/tampered packets',async()=>{
 const f=fixture();await f.transfer.verify(f.payload);
 const undeclared=structuredClone(f.payload);undeclared.manifest.screening_bundles=[];await assert.rejects(f.transfer.verify(undeclared),/explicitly declared/);
 const descriptor=f.payload.manifest.screening_bundles[0],envelope=f.blobs.get(descriptor.sha256);envelope.packet.source_records_sha256='a'.repeat(64);await assert.rejects(f.transfer.verify(f.payload),/hashes/);
});
test('publication adopts conflicting historical decisions as distinct bound cases before transaction visibility',async()=>{
 const f=fixture();await f.transfer.publication(f.payload,f.tx,{id:'job'});assert.equal(f.adopted.length,2);
 assert.notEqual(f.adopted[0][5].scopeSuffix,f.adopted[1][5].scopeSuffix);
 for(const call of f.adopted){assert.equal(call[5].tx,f.tx);assert.equal(call[5].reference.artifact.checksum,call[2]);assert.match(call[5].scopeSuffix,/^portable:[a-f0-9]{64}$/);}
 const saved=f.writes.find(w=>w.q.includes('job.screeningCases'));assert.equal(JSON.parse(saved.p.screeningCases).length,2);
});
test('adoption failure propagates out of publication transaction without a visible result commit',async()=>{
 const f=fixture();f.integration.screening.adopt=async()=>{throw Error('source adoption failed');};await assert.rejects(f.transfer.publication(f.payload,f.tx,{id:'job'}),/source adoption failed/);assert(!f.writes.some(w=>w.q.includes('job.screeningCases')));
});
function withReview(){const f=fixture(),packet=f.blobs.get(f.payload.manifest.screening_bundles[0].sha256).packet,envelope={schema_version:'bnr.screening-review-supplement.v1',corpus:f.payload.manifest.bootstrap.corpus,review:{schema_version:'bnr.screening-review.v1',packet,batches:[]}},sha=digest(envelope),file=f.add('screening-review/'+sha+'.json',envelope);f.payload.manifest.screening_reviews=[{path:file.path,sha256:file.sha256,bytes:file.bytes,corpus:envelope.corpus,target_sha256:packet.target_sha256}];f.payload.manifest.total_bytes=f.payload.manifest.files.reduce((n,x)=>n+x.bytes,0);f.payload.typed_artifacts=f.payload.manifest.files.map(x=>({checksum:x.sha256,bytes:x.bytes,format:x.format,mediaType:x.mediaType}));f.reviewed=[];f.integration.screeningBulk={validateReview,adopt:async(...args)=>{f.reviewed.push(args);return {caseId:'review-case'};}};return f;}
test('portable review history is verified and adopted as an exact separate version within publication',async()=>{
 const f=withReview();await f.transfer.publication(f.payload,f.tx,{id:'job'});assert.equal(f.reviewed.length,1);assert.equal(f.reviewed[0][5].tx,f.tx);assert.match(f.reviewed[0][5].scopeSuffix,/^portable-review:[a-f0-9]{64}$/);
 const recorded=JSON.parse(f.writes.find(w=>w.q.includes('job.screeningCases')).p.screeningCases);assert.equal(recorded.at(-1).reviewSha256,f.payload.manifest.screening_reviews[0].sha256);
 const changed=structuredClone(f.payload);changed.manifest.screening_reviews=[];await assert.rejects(f.transfer.verify(changed),/explicitly declared/);
});
test('failed portable review adoption prevents visible result metadata publication',async()=>{
 const f=withReview();f.integration.screeningBulk.adopt=async()=>{throw Error('history refused');};await assert.rejects(f.transfer.publication(f.payload,f.tx,{id:'job'}),/history refused/);assert(!f.writes.some(w=>w.q.includes('job.screeningCases')));
});
