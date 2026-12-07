import test from 'node:test';
import assert from 'node:assert/strict';
import {StudyTransfer,IMPORTED_EVIDENCE_RECORD_BYTES as limit} from './study-transfer.mjs';
import {canonical,digest} from './core.mjs';

function sizedRecords(bytes,id='W1'){
 const records=[{id,title:''}],overhead=Buffer.byteLength(canonical(records));
 records[0].title='x'.repeat(bytes-overhead);assert.equal(Buffer.byteLength(canonical(records)),bytes);return records;
}
function fixture(works,metadata){
 const blobs=new Map(),files=[],writes=[],published=[];
 const add=(path,value,format='json')=>{const raw=Buffer.from(format==='json'?canonical(value):value),file={path,sha256:digest(raw),bytes:raw.length,format,mediaType:format==='json'?'application/json':'application/zip'};files.push(file);blobs.set(file.sha256,{value,raw});return file;};
 const raw=add('jobs/corpus/raw-records.json',works),meta=metadata===undefined?null:add('jobs/corpus/reference-metadata.json',metadata);
 const corpus={id:'corpus',stage:'build_corpus',state:'completed',parameters:{eligibility:{}},artifacts:[raw,...(meta?[meta]:[])]},corpusFile=add('jobs/corpus/result.json',corpus);add('jobs/corpus/result-integrity.json',{sha256:corpusFile.sha256});
 const audit={id:'audit',stage:'audit_corpus',state:'completed',parameters:{},result:{corpus_job:'corpus'},artifacts:[]},auditFile=add('jobs/audit/result.json',audit);add('jobs/audit/result-integrity.json',{sha256:auditFile.sha256});
 const corpusRef={stage:'build_corpus',job_id:'corpus',result_sha256:corpusFile.sha256},auditRef={stage:'audit_corpus',job_id:'audit',result_sha256:auditFile.sha256},protocol={id:'bounded-import'};add('study-spec.json',protocol);const archive=add('transfer-origin/execution/source.zip','archived input','zip');
 const manifest={schema_version:'bnr.project-study-import.v1',execution_id:'execution',archive_sha256:archive.sha256,archive_bytes:archive.bytes,compute_executed:false,protocol,eligibility:{},files,total_bytes:files.reduce((n,f)=>n+f.bytes,0),results:[corpusRef,auditRef],bootstrap:{corpus:corpusRef,audit:auditRef},raw_records_path:raw.path,...(meta?{reference_metadata_path:meta.path}:{})};
 const payload={operation:'research-study-import',manifest,input_binding:{request:{execution_id:'execution',archive_sha256:archive.sha256,archive_bytes:archive.bytes,max_expanded_bytes:64*1024**2,corpus_job:'corpus',audit_job:'audit'}},typed_artifacts:files.map(f=>({checksum:f.sha256,bytes:f.bytes,format:f.format,mediaType:f.mediaType})),authorization:{userId:'owner',projectId:'00000000-0000-0000-0000-000000000001'}};
 const integration={files:{get:async sha=>{const value=blobs.get(sha);if(!value||digest(value.raw)!==sha)throw Error('Checksum changed');return value.value;},verifyBytes:async sha=>{const value=blobs.get(sha);if(!value||digest(value.raw)!==sha)throw Error('Checksum changed');return {bytes:value.raw.length};},put:async value=>{published.push(value);return {checksum:digest(value),bytes:Buffer.byteLength(canonical(value))};}},store:{registerArtifact:async()=> 'artifact'}};
 return {transfer:new StudyTransfer(integration),payload,raw,meta,blobs,published,writes,tx:{run:async(q,p)=>{writes.push({q,p});return {records:[]};}}};
}
test('portable evidence accepts exact records and separate metadata above the former2MiB limit',async()=>{
 const works=sizedRecords(4*1024**2),metadata=sizedRecords(3*1024**2,'W2'),f=fixture(works,metadata);
 await f.transfer.publication(f.payload,f.tx,{id:'job'});
 assert.deepEqual(f.published[0].works,works);assert.deepEqual(f.published[0].metadata,metadata);assert.equal(f.writes.length,1);
});
test('portable evidence accepts exact20MB boundaries without trimming either collection',async()=>{
 const works=sizedRecords(limit),metadata=sizedRecords(limit,'W2'),f=fixture(works,metadata);
 await f.transfer.publication(f.payload,f.tx,{id:'job'});
 assert.deepEqual(f.published[0].works,works);assert.deepEqual(f.published[0].metadata,metadata);
});
test('portable evidence rejects over20MB records or metadata before publishing',async()=>{
 for(const [works,metadata] of [[sizedRecords(limit+1),undefined],[[{id:'W1'}],sizedRecords(limit+1,'W2')]]){
  const f=fixture(works,metadata);await assert.rejects(f.transfer.publication(f.payload,f.tx,{id:'job'}),error=>error.status===413&&/20MB/.test(error.message));assert.equal(f.published.length,0);assert.equal(f.writes.length,0);
 }
});
test('portable evidence preserves the ten-thousand-row bound for both collections',async()=>{
 for(const [works,metadata] of [[Array.from({length:10001},(_,i)=>({id:'W'+(i+1)})),undefined],[[{id:'W1'}],Array.from({length:10001},(_,i)=>({id:'W'+(i+1)}))]]){
  const f=fixture(works,metadata);await assert.rejects(f.transfer.publication(f.payload,f.tx,{id:'job'}),error=>error.status===413);assert.equal(f.published.length,0);
 }
});
test('larger portable evidence still verifies the exact retained bytes before publication',async()=>{
 const f=fixture(sizedRecords(4*1024**2));f.blobs.get(f.raw.sha256).raw[32]^=1;
 await assert.rejects(f.transfer.publication(f.payload,f.tx,{id:'job'}),/Checksum changed/);assert.equal(f.published.length,0);assert.equal(f.writes.length,0);
});
