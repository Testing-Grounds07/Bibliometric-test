import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8');
const production=source.slice(source.indexOf('async function resolveParent('),source.indexOf('\nfunction reviewSpecial('));
const checksum='a'.repeat(64),sha='b'.repeat(64),artifactSha='c'.repeat(64);
function harness(inherited=true){
 const ref={job_id:'original-network',stage:'construct_network',result_sha256:sha};
 const input={parent:{result_checksum:checksum,inputs:{network:ref}}};
 const record={id:ref.job_id,stage:ref.stage,state:'completed',execution_context:{spec:{stage:ref.stage}},artifacts:[{path:'jobs/original-network/graph.json',sha256:artifactSha,bytes:3}]};
 const seal={sha256:sha},reads=[];
 const manifest={checksum,results:inherited?[{step_id:'new-fit',job_id:'second-fit',stage:'run_analysis',result_sha256:'d'.repeat(64)}]:[{step_id:'original-map',...ref}],files:[
  {path:'jobs/original-network/result.json',sha256:sha,bytes:400,format:'json'},
  {path:'jobs/original-network/result-integrity.json',sha256:'e'.repeat(64),bytes:80,format:'json'},
  {path:'jobs/original-network/graph.json',sha256:artifactSha,bytes:3,format:'json'}]};
 const state={detail:{results:[{id:'parent-result',checksum}]}},ctx={project:'selected-project'};
 const context={state,context:()=>ctx,guard:actual=>assert.equal(actual,ctx),client:{manifest:async id=>{assert.equal(id,'parent-result');return manifest;},json:async(id,actual,path)=>{assert.equal(id,'parent-result');assert.equal(actual,manifest);reads.push(path);return path.endsWith('/result.json')?record:seal;}}};
 vm.createContext(context);vm.runInContext(production,context);
 return {input,ref,record,seal,manifest,state,reads,context,run:()=>context.resolveParent(input)};
}

test('second-generation adjustment keeps the exact current parent step alias without extra artifact reads',async()=>{
 const h=harness(false),value=await h.run();assert.deepEqual(JSON.parse(JSON.stringify(value)),{resultId:'parent-result',checksum,bindings:{network:'original-map'}});assert.deepEqual(h.reads,[]);
});
test('third-generation adjustment verifies retained inherited result and seal before producing a job selector',async()=>{
 const h=harness(),value=await h.run();assert.equal(value.bindings.network,'job:original-network');assert.deepEqual(h.reads,['jobs/original-network/result.json','jobs/original-network/result-integrity.json']);assert.equal(h.manifest.results.length,1);
});
test('missing files, mismatched SHA and duplicate descriptors fail before retained result reads',async()=>{
 for(const mutate of [h=>h.manifest.files.shift(),h=>h.manifest.files[0].sha256='0'.repeat(64),h=>h.manifest.files.push({...h.manifest.files[0]}),h=>h.manifest.files[0].bytes=33*1024**2,h=>h.manifest.files[1].format='text']){
  const h=harness();mutate(h);await assert.rejects(h.run(),/unavailable|ambiguous|descriptor changed/);assert.deepEqual(h.reads,[]);
 }
});
test('inherited ID, stage, state, execution stage, seal and exact artifact bindings must all agree',async()=>{
 for(const mutate of [h=>h.record.id='foreign-job',h=>h.record.stage='native',h=>h.record.state='failed',h=>h.record.execution_context.spec.stage='native',h=>h.seal.sha256='0'.repeat(64),h=>h.record.artifacts[0].sha256='0'.repeat(64),h=>h.record.artifacts[0].bytes=4,h=>h.manifest.files.push({...h.manifest.files[2]})]){
  const h=harness();mutate(h);await assert.rejects(h.run(),/identity|binding changed|ambiguous/);
 }
});
test('ambiguous current steps, step aliases and parent history entries are rejected',async()=>{
 for(const mutate of [h=>h.manifest.results.push({...h.manifest.results[0],step_id:'other'}),h=>h.manifest.results.push({...h.manifest.results[0],job_id:'unrelated'}),h=>h.state.detail.results.push({id:'another-result',checksum})]){
  const h=harness(false);mutate(h);await assert.rejects(h.run(),/ambiguous/);
 }
});
test('checksummed artifact loading errors and project changes cannot produce inherited selectors',async()=>{
 const h=harness();h.context.client.json=async()=>{throw Error('The downloaded file failed its integrity check.');};await assert.rejects(h.run(),/integrity/);
 const moved=harness();let reads=0;moved.context.guard=()=>{if(++reads===2)throw Error('The selected project changed.');};await assert.rejects(moved.run(),/project changed/);assert.deepEqual(moved.reads,['jobs/original-network/result.json']);
});
test('path-like job IDs and malformed reference checksums are rejected',async()=>{
 for(const mutate of [h=>h.ref.job_id='../foreign',h=>h.ref.result_sha256='bad',h=>h.ref.stage='shell']){const h=harness();mutate(h);await assert.rejects(h.run(),/invalid identity/);assert.deepEqual(h.reads,[]);}
});
