import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {FileArtifacts} from './artifacts.mjs';
import {verifiedParentBindings,UnifiedEngine} from './unified-engine.mjs';

async function fixture(fn){
 const root=await mkdtemp(path.join(tmpdir(),'bm-parent-binding-')),files=new FileArtifacts(root);await files.init();
 try{
  const graph=await files.put({nodes:[{id:'a'}],edges:[]}),record={id:'original-network',stage:'construct_network',state:'completed',execution_context:{spec:{stage:'construct_network'}},artifacts:[{path:'jobs/original-network/graph.json',sha256:graph.checksum,bytes:graph.bytes}]};
  const blob=await files.put(record),seal=await files.put({sha256:blob.checksum});
  const manifest={results:[{step_id:'new-fit',stage:'run_analysis',job_id:'second-generation-fit',result_sha256:'b'.repeat(64)}],files:[{path:'jobs/original-network/result.json',sha256:blob.checksum,bytes:blob.bytes,format:'json'},{path:'jobs/original-network/result-integrity.json',sha256:seal.checksum,bytes:seal.bytes,format:'json'},{path:'jobs/original-network/graph.json',sha256:graph.checksum,bytes:graph.bytes,format:'json'}]};
  await fn({files,manifest,record,blob,seal});
 }finally{await rm(root,{recursive:true,force:true});}
}

test('a second-generation parent can bind its inherited exact graph and current fit',async()=>fixture(async({files,manifest,blob})=>{
 const inputs=await verifiedParentBindings(manifest,{network:'job:original-network',fit:'new-fit'},files);
 assert.deepEqual(inputs.network,{stage:'construct_network',job_id:'original-network',result_sha256:blob.checksum});assert.equal(inputs.fit.job_id,'second-generation-fit');
 assert.equal(manifest.results.length,1);
}));

test('forged, missing, path-like and conflicting selectors cannot name external jobs',async()=>fixture(async({files,manifest})=>{
 for(const bindings of [{network:'job:foreign-network'},{network:'job:../foreign'},{network:'jobs/original-network/result.json'},{network:'job:/absolute'},{network:'job:original-network/../../x'},{corpus:'job:original-network'},{'../alias':'job:original-network'},{network:{job_id:'original-network'}}])await assert.rejects(verifiedParentBindings(manifest,bindings,files));
}));

test('inherited job state, eligible stage, ID and seal must agree with its exact descriptor',async()=>fixture(async({files,manifest,record})=>{
 for(const change of [{state:'failed'},{stage:'shell'},{id:'other'},{execution_context:{spec:{stage:'native'}}},{artifacts:[{path:'elsewhere',sha256:'c'.repeat(64),bytes:1}]}]){
  const altered={...record,...change},blob=await files.put(altered),seal=await files.put({sha256:blob.checksum}),copy=structuredClone(manifest);copy.files[0]={...copy.files[0],sha256:blob.checksum,bytes:blob.bytes};copy.files[1]={...copy.files[1],sha256:seal.checksum,bytes:seal.bytes};
  await assert.rejects(verifiedParentBindings(copy,{network:'job:original-network'},files),/binding changed/);
 }
 const copy=structuredClone(manifest);copy.files[1].sha256=(await files.put({sha256:'0'.repeat(64)})).checksum;
 await assert.rejects(verifiedParentBindings(copy,{network:'job:original-network'},files),/binding changed/);
}));

test('stored byte tampering fails before a prerequisite reference is produced',async()=>fixture(async({files,manifest,blob})=>{
 await writeFile(files.location(blob.checksum),'{}');await assert.rejects(verifiedParentBindings(manifest,{network:'job:original-network'},files),/integrity check/);
}));

test('parent result lookup remains confined to the authorized project before reading any bytes',async()=>{
 const seen=[];let read=false;const engine=new UnifiedEngine({auth:{authorize:async(binding,project)=>{assert.equal(project,'selected-project');}},store:{result:async(user,project,id)=>{seen.push({user,project,id});throw Object.assign(Error('Foreign result denied'),{status:404});}},files:{get:async()=>{read=true;}}});
 await assert.rejects(engine.result({userId:'user',projectId:'selected-project'},'foreign-result'),/Foreign result denied/);assert.deepEqual(seen,[{user:'user',project:'selected-project',id:'foreign-result'}]);assert.equal(read,false);
});
