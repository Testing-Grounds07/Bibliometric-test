import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createMultiuserServer} from './http.mjs';
import {ResearchIntegration} from './research.mjs';
import {digest,error} from './core.mjs';

// Synthetic retained artifacts only: these exercise HTTP/auth/view bindings,
// without a database, solver, live project or scientific validity claim.
const project='11111111-1111-1111-1111-111111111111',resultId='a'.repeat(64);
const exactView=()=>({resultId,step:'fit',run:1,layer:1,view:'table'});
async function fixture(check){
 const state={role:'editor',revoked:false,revokeRead:false,tamper:false,reads:0,saved:[]},documents=[{parameters:{layer_job_ids:['graph-a','graph-b']},note:'μ🧪'},{runs:[{slice_memberships:[{W1:1},{W1:2}]},{slice_memberships:[{W1:3},{W1:4}]}]}],raw=documents.map(value=>Buffer.from(JSON.stringify(value))),paths=['jobs/job-a/result.json','jobs/job-a/analysis-results.json'];
 const result={id:resultId,backend:'unified-bnr',manifest:{results:[{step_id:'fit',stage:'run_analysis',job_id:'job-a'},{step_id:'overview',stage:'bibliometrics',job_id:'job-b'}],files:raw.map((bytes,index)=>({path:paths[index],format:'json',bytes:bytes.length,sha256:digest(bytes)}))}};
 const authorize=async(binding,id,write=false)=>{if(state.revoked||binding.projectId!==project||id!==project||binding.userId!=='synthetic')throw error('Unauthorized project.',403);if(write&&state.role!=='editor')throw error('Read only.',403);};
 const research={auth:{authorize,bearer:async(_token,id,write)=>{const binding={userId:'synthetic',issuer:'fixture',projectId:id};await authorize(binding,id,write);return binding;}},result:async(binding,id)=>{await authorize(binding,project);if(id!==resultId)throw error('Result not found.',404);return result;},store:{
  tx:async(_write,callback)=>callback({}),gate:async(user,id)=>authorize({userId:user,projectId:id},id),legacy:{listIn:async()=>state.saved},
  saveFinding:async(user,id,input)=>{await authorize({userId:user,projectId:id},id,true);const record={id:'saved-'+state.saved.length,name:input.name,view_state:{resultId:input.resultId,findings:input.findings,display:input.display}};state.saved.push(record);return record;}
 },unified:{bytes:async(binding,id,index,offset,maximum)=>{state.reads++;if(state.revokeRead)state.revoked=true;await authorize(binding,project);const bytes=raw[index],end=Math.min(bytes.length,offset+Math.min(maximum,13)),part=bytes.subarray(offset,end);return {id,index,path:paths[index],bytes:bytes.length,checksum:digest(bytes),offset,next_offset:end<bytes.length?end:null,data_base64:(state.tamper?Buffer.from('tampered'):part).toString('base64'),chunk_sha256:digest(part)};}}};
 research.saveFinding=ResearchIntegration.prototype.saveFinding.bind(research);research.findings=ResearchIntegration.prototype.findings.bind(research);
 const config={configured:true,issuer:'fixture',origin:'http://127.0.0.1:0'},server=createMultiuserServer({store:{maintenance:async()=>true},files:{},computations:{},research,config,authentication:{handle:async()=>false}});server.listen(0,'127.0.0.1');await once(server,'listening');config.origin='http://127.0.0.1:'+server.address().port;
 const call=(method,payload)=>fetch(config.origin+'/conservative-atlas/workspace-api/projects/'+project+'/research/findings',{method,headers:{Authorization:'Bearer synthetic-token','Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})});
 try{await check({state,call,result});}finally{server.close();await once(server,'close');}
}
const finding=view=>({resultId,name:'Synthetic selected view',findings:'Software test only',...(view?{view}:{})});

test('actual protected finding HTTP preserves and reads back the exact retained step/run/layer',()=>fixture(async({call,state})=>{
 const view=exactView(),saved=await call('POST',finding(view));assert.equal(saved.status,201);assert(state.reads>2,'Retained view validation must read and verify all byte pages');
 const response=await call('GET'),page=await response.json();assert.equal(response.status,200);assert.deepEqual(page.findings[0].view,view);assert.match(page.findings[0].status,/not scientific expert approval/);assert.equal(page.findings[0].result_id,resultId);
}));
test('nonexistent steps, runs, layers and mismatched result identities reject without saving',()=>fixture(async({call,state})=>{
 for(const view of [exactView(),{...exactView(),step:'unknown'},{...exactView(),run:2},{...exactView(),layer:2},{...exactView(),resultId:'b'.repeat(64)},{...exactView(),step:'overview',run:1,layer:0},{...exactView(),step:'overview',run:0,layer:1}].slice(1)){const response=await call('POST',finding(view));assert.equal(response.status,422,JSON.stringify(view));}
 assert.equal(state.saved.length,0);
}));
test('legacy finding HTTP without a selected view remains compatible',()=>fixture(async({call,state})=>{
 const saved=await call('POST',finding());assert.equal(saved.status,201);assert.equal(state.reads,0);const page=await(await call('GET')).json();assert.equal(page.findings[0].view,undefined);
}));
test('read-only members can read findings but cannot save, and revoked artifact access cannot save',()=>fixture(async({call,state})=>{
 state.role='viewer';assert.equal((await call('GET')).status,200);assert.equal((await call('POST',finding(exactView()))).status,403);assert.equal(state.reads,0);
 state.role='editor';state.revokeRead=true;assert.equal((await call('POST',finding(exactView()))).status,403);assert.equal(state.saved.length,0);
}));
test('changed retained view bytes reject before finding publication',()=>fixture(async({call,state})=>{
 state.tamper=true;assert.equal((await call('POST',finding(exactView()))).status,409);assert.equal(state.saved.length,0);
}));
