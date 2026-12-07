// Independent reviewer fixtures. Storage is entirely in-memory; no app calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ReviewedDescriptions,prepareReviewedDescriptions} from './reviewed-descriptions.mjs';
import {canonical,digest} from './core.mjs';

const record=value=>({get:key=>value[key],toObject:()=>value});
function fixture(){
 const binding={projectId:'project-a',userId:'user-a'},target={findingId:'11111111-1111-4111-8111-111111111111'};
 const originalMap='{"id":"map-a"}',originalCorpus='{"works":[{"id":"W1"}]}';
 const selected={target,selectionChecksum:'a'.repeat(64),binding:{source:{findingPayloadChecksum:digest(originalMap),corpusId:'corpus-a',corpusChecksum:digest(originalCorpus)}},clusters:[{id:'1'}],frozen:{graph:{nodes:[{id:'W1',cluster:1}]},textWorks:[{id:'W1',display_name:'Training evaluation'}]}};
 const proposal={schema_version:'bibliomap.evidence-grounded-cluster-descriptions-proposal.v1',mapId:target.findingId,producerAgent:'/producer',clusters:[{clusterId:'1',status:'provisional_description',summary:{text:'The available title concerns training evaluation.'},claims:[{text:'The available title concerns training evaluation.',evidence:[{id:'W1',field:'title',quote:'Training evaluation'}]}],exceptions:[],coverage:{members:1,withRetainedTitle:1,withContiguousReconstructedAbstract:0,withSubstantiveUsableAbstract:0},limitations:['Title evidence only.']}]};
 const proposalSha256=digest(proposal),review={status:'accepted_provisional_descriptions',reviewer_actual_agent_id:'/reviewer',open_major_objections:[],proposalSha256};
 const reviewSha256=digest(review),ids=['d'.repeat(64),'e'.repeat(64)];
 const input={target,expectedSelectionChecksum:selected.selectionChecksum,idempotencyKey:'independent-fixture',proposal,proposalSha256,review,reviewSha256,evidenceArtifactIds:ids};
 const state={map:originalMap,corpus:originalCorpus,request:null,puts:[],publicationQueries:0,locks:[],queries:[],authCalls:[],dependencies:[{id:ids[0],scope:'project:project-a',checksum:proposalSha256,bytes:Buffer.byteLength(canonical(proposal))},{id:ids[1],scope:'project:project-a',checksum:reviewSha256,bytes:Buffer.byteLength(canonical(review))}]};
 const transaction={run:async(query,parameters)=>{
  state.queries.push({query,parameters});
  if(query.includes('BMReviewedDescriptionRequest')&&query.startsWith('MATCH'))return {records:state.request?[record(state.request)]:[]};
  if(query.includes('BMAnalysis'))return {records:[record({payload:state.map})]};
  if(query.includes('BMCorpus'))return {records:[record({payload:state.corpus})]};
  if(query.includes('MATCH(a:BMArtifact) WHERE'))return {records:state.dependencies.filter(a=>a.scope===parameters.scope&&parameters.ids.includes(a.id)).map(record)};
  if(query.startsWith('MATCH(h:BMReviewedDescriptionHead'))return {records:[]};
  if(query.includes('CREATE(v:BMReviewedDescriptionVersion')){state.publicationQueries++;return {records:[]};}
  if(query.includes('DEPENDS_ON'))return {records:[]};
  if(query.startsWith('CREATE(r:BMReviewedDescriptionRequest')){state.request={requestHash:parameters.requestHash,receipt:parameters.receipt};return {records:[]};}
  throw Error('Unexpected fixture query: '+query);
 }};
 const store={tx:async(write,callback)=>{assert.equal(write,true);return callback(transaction);},lock:async(tx,key)=>{assert.equal(tx,transaction);state.locks.push(key);},available:async tx=>assert.equal(tx,transaction),registerArtifact:async(tx,blob)=>{assert.equal(tx,transaction);return digest(blob.checksum);}};
 const integration={auth:{authorize:async(given,pid,compute,tx)=>{assert.equal(given,binding);assert.equal(pid,binding.projectId);assert.equal(compute,true);state.authCalls.push({compute,inTransaction:!!tx});}}};
 const api={integration,store,files:{put:async payload=>{state.puts.push(structuredClone(payload));return {checksum:digest(payload),bytes:Buffer.byteLength(canonical(payload))};}},resolve:async()=>structuredClone(selected),read:async checksum=>{if(checksum===proposalSha256)return structuredClone(proposal);if(checksum===reviewSha256)return structuredClone(review);throw Error('Unknown fixture artifact');}};
 return {binding,input,state,selected,api,service:new ReviewedDescriptions(api)};
}

test('independent import uses project lock, no model job, immutable version and replay without a second artifact',async()=>{
 const f=fixture(),first=await f.service.import(f.binding,f.input);assert.equal(first.descriptions.length,1);assert.equal(f.state.puts.length,1);assert.equal(f.state.publicationQueries,1);
 assert.deepEqual(f.state.locks.slice(0,2),['project:project-a','reviewed-descriptions:project-a']);
 assert.equal(f.state.puts[0].publication,'reviewed_annotation_import');assert.equal(f.state.puts[0].value.provenance.modelInferenceExecuted,false);
 assert(f.state.queries.every(item=>!item.query.includes('BMJob')));
 const replay=await f.service.import(f.binding,f.input);assert.deepEqual(replay,first);assert.equal(f.state.puts.length,1);assert.equal(f.state.publicationQueries,1);
});
test('independent admission rejects a changed finding before artifact or version writes',async()=>{
 const f=fixture();f.state.map='{"id":"changed"}';await assert.rejects(f.service.import(f.binding,f.input),{status:409});assert.equal(f.state.puts.length,0);assert.equal(f.state.publicationQueries,0);
});
test('independent admission rejects changed bound corpus before artifact or version writes',async()=>{
 const f=fixture();f.state.corpus='{"works":[]}';await assert.rejects(f.service.import(f.binding,f.input),{status:409});assert.equal(f.state.puts.length,0);assert.equal(f.state.publicationQueries,0);
});
test('independent idempotent replay still rechecks current finding and corpus',async()=>{
 for(const field of ['map','corpus']){const f=fixture();await f.service.import(f.binding,f.input);f.state[field]+=' ';await assert.rejects(f.service.import(f.binding,f.input),{status:409});assert.equal(f.state.puts.length,1);}
});
test('independent idempotency rejects a changed body with the same request key',async()=>{
 const f=fixture();await f.service.import(f.binding,f.input);const next=structuredClone(f.input);next.proposal.clusters[0].limitations.push('Different request body.');await assert.rejects(f.service.import(f.binding,next),{status:409});assert.equal(f.state.puts.length,1);
});
test('independent admission rejects a cross-project evidence artifact before publication',async()=>{
 const f=fixture();f.state.dependencies[1].scope='project:project-b';await assert.rejects(f.service.import(f.binding,f.input),{status:422});assert.equal(f.state.puts.length,0);assert.equal(f.state.publicationQueries,0);
});
test('independent admission rejects retained bytes that differ from submitted proposal',async()=>{
 const f=fixture();const original=f.api.read;f.api.read=async checksum=>checksum===f.input.proposalSha256?{...f.input.proposal,producerAgent:'/different'}:original(checksum);await assert.rejects(f.service.import(f.binding,f.input),{status:422});assert.equal(f.state.puts.length,0);
});
test('independent admission rejects a stale expected selection before opening a write transaction',async()=>{
 const f=fixture();f.input.expectedSelectionChecksum='b'.repeat(64);let opened=0;f.api.store.tx=async()=>{opened++;};await assert.rejects(f.service.import(f.binding,f.input),{status:422});assert.equal(opened,0);
});
const root='C:/Users/Austin/Documents/Codex/bibliometric-network-researcher/output';
const proposalPath=root+'/leadership-cluster-descriptions-20261030-v1/descriptions-proposed.json';
test('independent actual frozen twenty-cluster proposal passes safe preparation without source mutation',{skip:!fs.existsSync(proposalPath)},()=>{
 const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
 const proposal=read(proposalPath),review=read(root+'/leadership-cluster-descriptions-20261030-v1/methods-description-review.json');
 const baseline=read(root+'/leadership-cluster-descriptions-20261030-v1/independent-description-baseline.json');
 const text=read(root+'/leadership-initial-batch-tags-20261030-v1/selected-text-binding.json');
 const selected={target:baseline.target,clusters:baseline.preflight.clusters,frozen:text.frozen};
 const snapshot=canonical([selected,proposal,review]);const prepared=prepareReviewedDescriptions(selected,proposal,review);assert.equal(prepared.length,20);assert.equal(canonical([selected,proposal,review]),snapshot);
 for(const row of prepared){assert.equal(row.value.provenance.modelInferenceExecuted,false);assert(row.value.summary.text.length>0);if(['10','19','20'].includes(row.clusterId)){assert.equal(row.value.status,'insufficient-evidence');assert.deepEqual(row.value.concepts,[]);}}
 assert.equal(prepared.reduce((sum,row)=>sum+row.value.packet.documents.length,0),333);
});
