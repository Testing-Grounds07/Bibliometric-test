import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {canvasContinuation,createStudyCanvasStage,readCanvasContext} from '../public/conservative-atlas/study-canvas-tools.js';

function context(native=false){
 const selection={resultId:'parent',step:'groups',run:1,layer:0};
 const manifest={checksum:'a'.repeat(64),results:[{step_id:'map',job_id:'network',stage:'construct_network'},{step_id:'groups',job_id:'fit',stage:native?'native':'run_analysis'}]};
 const record={parameters:native?{operation:'clustering'}:{representation:'weighted_pairwise',optimizer:'leiden',objective:'cpm',resolution:.02,seeds:[42,43],iterations:2,compute_metrics:false},execution_context:{spec:{dependencies:{construct_network:{job_id:'network'},build_corpus:{job_id:'root-corpus'},audit_corpus:{job_id:'root-audit'}}}}};
 const network={nodes:[{id:'a'},{id:'b'}],edges:[{source:'a',target:'b',weight:1}],directed:false,representation:'weighted_pairwise',corpus_job:'root-corpus',audit_job:'root-audit',spec:{method:'co_citation',counting:'full',normalization:'cosine',min_support:1,min_occurrence:1,min_weight:0}};
 return {selection,manifest,reference:manifest.results[1],record,network,networkJob:'network',networkRecord:{execution_context:{spec:{dependencies:record.execution_context.spec.dependencies}}},input:{exchange:{parent:{evidence_id:'evidence',evidence_checksum:'b'.repeat(64)}},protocol:{question:'Frozen pilot'},eligibility:{year_min:2000}}};
}

test('core roles bind the exact saved fit/run/layer and original analytical network without refitting',()=>{
 const ctx=context(),before=structuredClone(ctx),out=canvasContinuation(ctx,'scientific-roles',{paths:true,distance:'inverse-strength'}),s=out.plan.steps[0];
 assert.equal(s.stage,'diagnostics');assert.equal(s.parameters.operation,'frozen_partition_roles');
 assert.equal(s.parameters.run_index,1);assert.equal(s.parameters.layer_index,0);assert.equal(s.parameters.path_distance,'inverse_similarity');
 assert.deepEqual(s.job_bindings,{source_analysis_job:'canvas-parent'});assert.equal(s.dependencies.construct_network,'canvas-network');assert.equal(out.parentBindings['canvas-network'],'map');
 assert.deepEqual(ctx,before);assert.equal(JSON.stringify(out).includes('"source":"a"'),false);
});

test('a selected joint layer binds that layer rather than an arbitrary latest graph',()=>{
 const ctx=context();ctx.selection.layer=1;ctx.networkJob='layer2';ctx.manifest.results.push({step_id:'second-layer',job_id:'layer2',stage:'construct_network'});
 const out=canvasContinuation(ctx,'scientific-roles');assert.equal(out.parentBindings['canvas-network'],'second-layer');assert.equal(out.plan.steps[0].parameters.layer_index,1);
});
test('second-generation canvases bind retained ancestor jobs without a latest lookup',()=>{
 const ctx=context();ctx.manifest.results=ctx.manifest.results.filter(r=>r.stage==='run_analysis');ctx.manifest.files=[{path:'jobs/network/result.json'},{path:'jobs/root-corpus/result.json'},{path:'jobs/root-audit/result.json'}];
 const out=canvasContinuation(ctx,'scientific-roles');assert.equal(out.parentBindings['canvas-network'],'job:network');assert.equal(out.parentBindings['canvas-corpus'],'job:root-corpus');assert.equal(out.plan.steps[0].dependencies.build_corpus,'canvas-corpus');
});
test('compatible core clustering uses the frozen network and explicit method contract',()=>{
 const ctx=context(),out=canvasContinuation(ctx,'clustering',{algorithm:'infomap',networkModel:'pairwise',markovTime:2,trials:5});
 assert.equal(out.plan.steps[0].stage,'run_analysis');assert.equal(out.plan.steps[0].parameters.optimizer,'infomap');assert.equal(out.plan.steps[0].parameters.markov_time,2);assert.equal(out.plan.steps[0].dependencies.construct_network,'canvas-network');assert.equal(out.graphResult,true);assert.equal(out.typed,false);
 assert.throws(()=>canvasContinuation(ctx,'clustering',{algorithm:'leiden',networkModel:'hypergraph'}),/reconstructing/);
 assert.deepEqual(canvasContinuation(context(true),'clustering',{algorithm:'infomap',networkModel:'pairwise'}).plan.steps[0].parameters.settings,{algorithm:'infomap',networkModel:'pairwise',seed:42,trials:10,markovTime:1});
});

test('native roles and resampling retain native binding and schema-compatible settings',()=>{
 const ctx=context(true),out=canvasContinuation(ctx,'scientific-roles',{paths:false,distance:'unweighted'});
 assert.deepEqual(out.plan.steps[0].parameters.settings,{paths:false});assert.deepEqual(out.plan.steps[0].job_bindings,{native_graph_job:'canvas-parent'});assert.equal(out.typed,false);
 assert.deepEqual(canvasContinuation(ctx,'reliability',{samples:50,mode:'sources'}).plan.steps[0].parameters.settings,{samples:50,options:{mode:'sources',seedOffset:2000}});
 assert.equal(canvasContinuation(ctx,'drill',{mode:'strict',anchors:['a'],minimumSupport:1,order:2,cap:100}).plan.steps[1].job_bindings.native_bundles_job,'canvas-bundles');
 assert.equal('starts' in canvasContinuation(ctx,'temporal-series',{from:2000,to:2005,starts:3}).plan.steps[0].parameters.settings,false);
});
test('native text-neighbour checks follow the exact retained lineage and bind its cache',async()=>{
 const ctx=context(true);ctx.record.parameters.native_graph_job='original-content';ctx.manifest.files=[{path:'jobs/saved-vectors/result.json'}];
 const client={manifest:async()=>ctx.manifest,json:async(id,manifest,path)=>{
  if(path==='project-input.json')return ctx.input;if(path==='jobs/fit/result.json')return ctx.record;if(path==='jobs/fit/native-result.json')return {nodes:[],links:[]};if(path==='jobs/original-content/result.json')return {parameters:{native_cache_job:'saved-vectors'}};throw Error('Unexpected lookup '+path);
 }};
 const loaded=await readCanvasContext(client,{_resultId:'parent',_studyView:ctx.selection},{needCache:true});
 assert.equal(loaded.nativeCacheJob,'saved-vectors');
 const out=canvasContinuation(loaded,'research-check',{kind:'text-neighbours',options:{}});assert.equal(out.parentBindings['canvas-cache'],'job:saved-vectors');assert.equal(out.plan.steps[0].job_bindings.native_cache_job,'canvas-cache');
 assert.throws(()=>canvasContinuation({...loaded,nativeCacheJob:null},'research-check',{kind:'text-neighbours',options:{}}),/no exact retained text-vector cache/);
});
test('native cache lookup rejects cycles rather than selecting another project cache',async()=>{
 const ctx=context(true);ctx.record.parameters.native_graph_job='fit';
 const client={manifest:async()=>ctx.manifest,json:async(id,manifest,path)=>path==='project-input.json'?ctx.input:path.endsWith('native-result.json')?{nodes:[],links:[]}:ctx.record};
 await assert.rejects(readCanvasContext(client,{_resultId:'parent',_studyView:ctx.selection},{needCache:true}),/lineage contains a cycle/);
});

test('core windows execute every declared period, original construction and explicit CPM settings',()=>{
 const ctx=context(),out=canvasContinuation(ctx,'temporal-series',{from:2000,to:2009,width:5,step:5,universe:'changing',resolution:.123,seed:9,starts:3});
 assert.equal(out.plan.steps.length,8);assert.deepEqual(out.windows,[[2000,2004],[2005,2009]]);
 assert.equal(out.plan.steps[0].job_bindings.source_job,'corpus');
 assert.deepEqual(out.plan.steps[2].parameters,ctx.network.spec);assert.equal(out.plan.steps[3].parameters.resolution,.123);assert.deepEqual(out.plan.steps[3].parameters.seeds,[9,10,11]);assert.equal(out.plan.steps.at(-1).id,'canvas-tool');
 assert.throws(()=>canvasContinuation(ctx,'temporal-series',{from:2000,to:2009,width:5,step:0,universe:'changing'}),/whole years/);
 assert.throws(()=>canvasContinuation(ctx,'temporal-series',{from:2000,to:2009,width:5,step:5,universe:'fixed'}),/rebuild nodes/);
});

test('core equivalents retain their actual scientific scope and reject substitutions',()=>{
 const ctx=context();assert.equal(canvasContinuation(ctx,'reliability',{samples:10}).plan.steps[0].parameters.operation,'incidence_resampling');
 assert.equal(canvasContinuation(ctx,'research-check',{kind:'edge-audit',options:{}}).plan.steps[0].stage,'validate');
 const seeds=canvasContinuation(ctx,'research-check',{kind:'seed',options:{}}).plan.steps[0].parameters.settings[0].seeds;assert.deepEqual(seeds,[43,44,45,46,47]);
 assert.throws(()=>canvasContinuation(ctx,'publication-bursts',{}),/no equivalent/);
 assert.throws(()=>canvasContinuation({...ctx,network:{...ctx.network,representation:'hypergraph_incidence'}},'scientific-roles'),/incidence-aware/);
 assert.throws(()=>canvasContinuation({...ctx,network:{...ctx.network,spec:{...ctx.network.spec,method:'collaboration'}}},'incidence-null'),/does not test/);
});
test('every offered continuation plan passes the actual shared-engine contract',()=>{
 const plans=[],add=(ctx,kind,options={})=>{const out=canvasContinuation(ctx,kind,options);plans.push({plan:out.plan,inputs:{corpus:{},audit:{},...Object.fromEntries(Object.keys(out.parentBindings).map(key=>[key,{}]))}});};
 for(const kind of ['scientific-roles','reliability','incidence-null','construction-comparison','optimization-variability','validation','backbone','scan','sensitivity','coupling-scan'])add(context(),kind);
 for(const algorithm of ['leiden','infomap'])add(context(),'clustering',{algorithm,networkModel:'pairwise'});
 add(context(),'temporal-series',{from:2000,to:2009,width:5,step:5,universe:'changing',resolution:.02,seed:42});
 for(const kind of ['scientific-roles','reliability','incidence-null','construction-comparison','optimization-variability','role-sensitivity','sensitivity','coupling-scan'])add(context(true),kind);
 for(const algorithm of ['leiden','infomap','hypergraph','sbm'])add(context(true),'clustering',{algorithm,networkModel:algorithm==='hypergraph'?'hypergraph':'pairwise'});
 add(context(true),'research-check',{kind:'seed',options:{}});add(context(true),'drill',{mode:'strict',anchors:['a'],minimumSupport:1,order:2,cap:100});add(context(true),'temporal-series',{from:2000,to:2009,width:5,step:5,universe:'fixed',resolution:.02,seed:42,algorithm:'leiden',starts:3});
 const python=process.env.BNR_TEST_PYTHON||path.resolve('../bibliometric-network-researcher/.venv/Scripts/python.exe');
 const run=spawnSync(python,['-c','import sys,json;from bnr.plans import validate_plan;[validate_plan(p["plan"],p["inputs"]) for p in json.load(sys.stdin)];print("admitted")'],{input:JSON.stringify(plans),encoding:'utf8'});assert.equal(run.status,0,run.stderr);assert.equal(run.stdout.trim(),'admitted');
});

function harness({native=false,onWait=()=>{},onPost=()=>{}}={}){
 const ctx=context(native),selection=ctx.selection,graph={_resultId:'parent',_projectId:'project',_studyView:structuredClone(selection)},requests=[],presented=[],opened=[];let visible=graph,nav=0,refreshes=0;
 const remote={canCompute:true,selectionVersion:0},study={state:()=>({selection:visible._studyView,navigation:nav}),refresh:async()=>{refreshes++;},openResult:async(...args)=>{opened.push(args);}};
 const child={checksum:'c'.repeat(64),results:[{step_id:'canvas-tool',stage:native?'native':'diagnostics',job_id:'child-job'}]};
 class Client{
  async manifest(id){return structuredClone(id==='parent'?ctx.manifest:child);}
  async json(id,manifest,path){
   if(id==='child')return {status:'executed',metrics:[{id:'a',degree:1}]};
   if(path==='project-input.json')return structuredClone(ctx.input);
   if(path==='jobs/fit/result.json')return structuredClone(ctx.record);
   if(path==='jobs/network/result.json')return structuredClone(ctx.networkRecord);
   if(path==='jobs/network/graph.json')return structuredClone(ctx.network);
   if(path==='jobs/fit/analysis-results.json')return {runs:[{membership:{a:0,b:0}},{membership:{a:1,b:2}}]};
   if(path==='jobs/fit/native-result.json')return {nodes:ctx.network.nodes,links:[],minimumSupport:1};
   throw Error('Unexpected artifact '+path);
  }
  async api(route,method,body){requests.push({route,method,body});if(route==='engine/jobs'){await onPost();return {id:'job',status:'queued'};}return {};}
  async wait(created,progress){await onWait();return {status:'succeeded',resultId:'child'};}
 }
 const stage=createStudyCanvasStage({remote,canvas:{graph:()=>visible},study,projects:{activeProject:()=>({id:visible._projectId})},Client,uuid:()=> 'attempt',present:r=>presented.push(r)});
 return {stage,graph,requests,presented,opened,remote,replace(value){visible=value;},navigate(){nav++;},get refreshes(){return refreshes;}};
}

test('a canvas tool saves a child result with exact checksums and never submits display links',async()=>{
 const h=harness(),value=await h.stage(h.graph,'scientific-roles',{paths:false}).promise,body=h.requests[0].body;
 assert.equal(body.parentResultId,'parent');assert.equal(body.expectedParentChecksum,'a'.repeat(64));assert.equal(body.expectedEvidenceChecksum,'b'.repeat(64));assert.deepEqual(body.eligibility,{year_min:2000});
 assert.equal(body.plan.steps[0].parameters.run_index,1);assert.equal(body.graph,undefined);assert.equal(h.presented.length,1);assert.equal(value._studyContinuation.resultId,'child');assert.equal(h.graph._studyChecks.length,1);assert.equal(h.refreshes,1);
});

test('a run change during compute leaves completion in history but never attaches it to the newer canvas',async()=>{
 let h;h=harness({onWait(){h.replace({...h.graph,_studyView:{...h.graph._studyView,run:0}});}});
 await assert.rejects(h.stage(h.graph,'scientific-roles').promise,/selected result changed/);assert.equal(h.graph._studyChecks,undefined);assert.equal(h.presented.length,0);assert.equal(h.refreshes,1);
});

test('a navigation change during compute also withholds stale output',async()=>{
 let h;h=harness({onWait(){h.navigate();}});await assert.rejects(h.stage(h.graph,'scientific-roles').promise,/selected result changed/);assert.equal(h.presented.length,0);
});

test('cancel during admission cancels the late server job rather than merely abandoning the wait',async()=>{
 let release;const h=harness({onPost:()=>new Promise(r=>{release=r;})}),request=h.stage(h.graph,'scientific-roles');
 while(!release)await new Promise(r=>setImmediate(r));request.cancel();release();await assert.rejects(request.promise,/cancelled/);assert.equal(h.requests.at(-1).route,'jobs/job/cancel');assert.equal(h.presented.length,0);
});

test('view-only and unbound shared-engine canvases cannot submit work',async()=>{
 const h=harness();h.remote.canCompute=false;await assert.rejects(h.stage(h.graph,'scientific-roles').promise,/view-only/);assert.equal(h.requests.length,0);
 delete h.graph._studyView;h.remote.canCompute=true;await assert.rejects(h.stage(h.graph,'scientific-roles').promise,/exact step/);assert.equal(h.requests.length,0);
});
test('old naming calls cannot bypass the exact selected-run naming service',async()=>{
 const h=harness();await assert.rejects(h.stage(h.graph,'description',{cluster:1}).promise,/Use Name clusters/);assert.equal(h.requests.length,0);
});

test('an absent selected run fails before submission',async()=>{
 const h=harness();h.graph._studyView.run=5;await assert.rejects(h.stage(h.graph,'scientific-roles').promise,/saved run is absent/);assert.equal(h.requests.length,0);
});
