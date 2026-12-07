import test from 'node:test';import assert from 'node:assert/strict';
import {ResearchInterpretations} from './research-interpretations.mjs';
import {digest} from './core.mjs';
test('actual shared connections-only resolver retains exact graph/corpus and leaves all nodes unassigned',async()=>{
 const resultId='a'.repeat(64),target={resultId,step:'network',run:0,layer:0},documents=new Map(),files=[];
 const add=(path,value)=>{const sha=digest(value);documents.set(sha,value);files.push({path,sha256:sha,bytes:JSON.stringify(value).length,format:'json'});};
 const graph={spec:{method:'bibliographic_coupling'},corpus_job:'corpus',nodes:[{id:'W1',cluster:999},{id:'W2'}],edges:[{source:'W1',target:'W2',weight:1}]};
 add('jobs/network-job/graph.json',graph);add('jobs/network-job/result.json',{execution_context:{spec:{dependencies:{build_corpus:{job_id:'corpus'}}}}});add('jobs/corpus/corpus.json',[{id:'W1',source_metadata:{id:'W1',display_name:'First',referenced_works:[]},references:[],reference_status:'observed_empty'},{id:'W2',source_metadata:{id:'W2',display_name:'Second',referenced_works:[]},references:[],reference_status:'observed_empty'}]);
 const payload={operation:'research-unified',manifest:{results:[{step_id:'network',job_id:'network-job',stage:'construct_network'}],files}},root=digest(payload);documents.set(root,payload);let verified=0;
 const I={auth:{authorize:async()=>{}},store:{result:async()=>({artifact:{checksum:root,bytes:100,id:'artifact'}})},files:{},unified:{check:()=>{},verifyExecution:async()=>{verified++;}}},resolver=new ResearchInterpretations(I);resolver.read=async sha=>structuredClone(documents.get(sha));
 const selected=await resolver.resolve({userId:'u',projectId:'p'},target,{highlights:true});assert.equal(verified,1);assert.deepEqual(selected.frozen.graph.nodes,[{id:'W1',cluster:0},{id:'W2',cluster:0}]);assert.deepEqual(selected.originalGraph,graph);assert.deepEqual(selected.sources.map(row=>row.id),['W1','W2']);await assert.rejects(resolver.resolve({userId:'u',projectId:'p'},{...target,run:1},{highlights:true}),{status:422});await assert.rejects(resolver.resolve({userId:'u',projectId:'p'},target,{tags:true}),{status:422});
});
