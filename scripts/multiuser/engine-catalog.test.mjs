import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,access} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {ResearchIntegration} from './research.mjs';
import {runnerConfiguration} from './research-runner.mjs';
import {createMultiuserServer} from './http.mjs';
import {error} from './core.mjs';

const engine=path.resolve('../bibliometric-network-researcher');
const python=process.env.BNR_TEST_PYTHON||path.join(engine,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
let available=true;try{await access(python);}catch{available=false;}

test('protected catalog uses actual shared engine and rejects unauthorized or revoked reads',{skip:!available},async()=>{
 const temporary=await mkdtemp(path.join(os.tmpdir(),'bm-engine-catalog-'));
 let server;
 try{
  const filename=path.join(temporary,'runner.json');await writeFile(filename,JSON.stringify({python,engineRoot:engine,workspace:path.join(temporary,'worker')}));
  const runner=await runnerConfiguration(filename),projectId='a'.repeat(8)+'-'+ 'a'.repeat(4)+'-'+ 'a'.repeat(4)+'-'+ 'a'.repeat(4)+'-'+ 'a'.repeat(12);
  const integration={runner,auth:{authorize:async(binding,id)=>{if(binding.userId!=='allowed'||id!==projectId)throw error('Project access denied.',403);}},engineCatalog:ResearchIntegration.prototype.engineCatalog,binding:session=>({userId:session.user.id,projectId})};
  const config={origin:'http://127.0.0.1:0',configured:true,issuer:'https://synthetic.invalid'};
  const authentication={handle:async()=>false,authenticate:async request=>{if(!request.headers['x-test-user'])throw error('Authentication required.',401);return {user:{id:request.headers['x-test-user']}};}};
  server=createMultiuserServer({store:{},files:{},computations:{},research:integration,authentication,config});server.listen(0,'127.0.0.1');await once(server,'listening');config.origin='http://127.0.0.1:'+server.address().port;
  const endpoint=config.origin+'/conservative-atlas/workspace-api/projects/'+projectId+'/research/engine/catalog';
  assert.equal((await fetch(endpoint)).status,401);
  assert.equal((await fetch(endpoint,{headers:{'x-test-user':'outsider'}})).status,403);
  const response=await fetch(endpoint,{headers:{'x-test-user':'allowed'}}),value=await response.json();
  assert.equal(response.status,200,JSON.stringify(value));assert.equal(value.engine.schema_version,'bnr.engine-catalog.v1');
  assert(value.engine.runtime.sources.some(source=>source.name==='engine.py'));
  assert.equal(value.hosted_explicit_execution,'project_evidence_plans');
  assert(value.engine.explicit_execution_stages.includes('construct_network'));
  assert(value.engine.configured_stages.includes('text_model'));
  let calls=0;integration.auth.authorize=async()=>{if(++calls>=3)throw error('Membership revoked.',403);};
  await assert.rejects(integration.engineCatalog({userId:'allowed',projectId}),/revoked/);
 }finally{
  if(server){server.close();await once(server,'close');}
  await rm(temporary,{recursive:true,force:true});
 }
});
