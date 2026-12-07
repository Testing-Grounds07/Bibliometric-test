import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ResearchInterpretations,frozenInterpretation,INTERPRETATION} from './research-interpretations.mjs';
import {FileArtifacts} from './artifacts.mjs';
import {canonical,digest} from './core.mjs';
import {researchResource,ResearchStore} from './research-store.mjs';
import {createMultiuserServer} from './http.mjs';
import {once} from 'node:events';
import {ResearchIntegration} from './research.mjs';
import {Computations} from './computations.mjs';

const targetId='a'.repeat(64),keywordId='b'.repeat(64),projectId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',findingId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const binding={userId:'owner',projectId,sessionId:'session-fixture',issuer:'https://issuer.invalid'};
const record=value=>({get:key=>value[key],toObject:()=>value});
const graph=()=>({method:'cocitation',nodes:[{id:'W1',cluster:1,title:'First source'},{id:'W2',cluster:1,title:'Second source'}],links:[{source:'W1',target:'W2',strength:.5}]});
const sources=()=>[{id:'W1',display_name:'First source',referenced_works:null},{id:'W2',display_name:'Second source',referenced_works:[]}];
async function fixture(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'bm-interpretations-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const files=new FileArtifacts(root);await files.init();const results=new Map(),records=new Map(),cache=[],submitted=[],children=[],queries=[];let allowed=true,modelCalls=0;
 const store={gate:async()=>{if(!allowed)throw Object.assign(Error('Denied'),{status:404});},result:async(user,project,id)=>{assert.equal(project,projectId);await store.gate();if(!results.has(id))throw Object.assign(Error('Absent'),{status:404});return results.get(id);},
  tx:async(write,callback)=>callback({run:async(query,params)=>{queries.push({query,params});if(query.includes('interpretationSelection'))return {records:cache.map(record)};if(query.includes('RETURN item.payload')){assert.equal(params.projectId,projectId);return {records:records.has(params.id)?[record({payload:records.get(params.id)})]:[]};}return {records:[]};}}),
  registerArtifact:async(tx,blob)=>blob.checksum};
 const I={store,files,runner:{identity:{fixture:'frozen'},nativeModels:{keywords:{},description:{}}},
  auth:{authorize:async(current,project,compute=false)=>{assert.equal(current.projectId,project);if(!allowed||compute&&I.viewer)throw Object.assign(Error('Denied'),{status:403});},
   submit:async(current,key,input,artifact)=>{submitted.push({current,key,input,artifact});return {id:'cccccccc-cccc-cccc-cccc-cccccccccccc',status:'queued'};}},
  status:async(current,id)=>({id,status:'queued'}),unified:{check:()=>{},verifyExecution:async()=>{I.verified=(I.verified||0)+1;}},
  computations:{modelProfile:async()=>{modelCalls++;return 'f'.repeat(64);},child:async(job,stage,input,settings)=>{children.push({job,stage,input,settings});return {artifact:{id:'model-artifact'},value:stage==='keywords'?{sourceCorpusId:input.sourceCorpusId,documents:{}}:{version:'grounded-clusters-14',keywordVersion:'sibling-source-contrast-1',heading:'Retained suggested name',status:'insufficient-evidence',packet:{documents:[],coverage:{members:2}},summary:null,concepts:[],exceptions:[]}};}}};
 const api=new ResearchInterpretations(I);I.interpretations=api;
 const put=async(id,value,stage='analysis')=>{const blob=await files.put(value);results.set(id,{id,artifact:{...blob,id:'artifact-'+id},job:{stage}});return blob;};
 return {api,I,store,files,results,records,cache,submitted,children,queries,put,modelCalls:()=>modelCalls,deny:()=>{allowed=false;}};
}

test('frozen text uses exact members, separates reference/source roles and excludes identity-only titles',()=>{
 const input={target:{findingId},graph:{nodes:[{id:'W10',cluster:1,title:'https://openalex.org/W10'},{id:'W11',cluster:1,title:'W11'}]},sources:sources(),metadata:[{id:'W10',display_name:'Exact retained cited-work title',referenced_works:null}],binding:{findingId}};
 const before=canonical(input),value=frozenInterpretation(input);
 assert.equal(value.coverage.withText,1);assert.equal(value.frozen.textWorks[1].display_name,'');assert.equal(Object.hasOwn(value.frozen.textWorks[1],'referenced_works'),false);
 assert.deepEqual(value.frozen.works.map(row=>row.referenced_works),[null,[]]);assert.equal(value.frozen.textWorks[0].display_name,'Exact retained cited-work title');assert.equal(value.frozen.textWorks.some(row=>row.display_name==='First source'),false);assert.equal(canonical(input),before);
 assert.throws(()=>frozenInterpretation({...input,membership:{W10:1}}),/partition/);
 assert.throws(()=>frozenInterpretation({...input,graph:{...input.graph,entityKind:'term'}}),/Term, topic and actor/);
 assert.throws(()=>frozenInterpretation({...input,sources:[...sources(),sources()[0]]}),/Repeated/);
 const hypergraph=frozenInterpretation({...input,graph:{...input.graph,representation:'hypergraph_incidence',spec:{method:'co_citation_hypergraph'}}});assert.equal(hypergraph.kind,'cocitation');assert.equal(hypergraph.frozen.graph.method,'cocitation');
 for(const retained of [{spec:{method:'higher_order_pair_projection',hypergraph_spec:{method:'co_citation_hypergraph'}}},{spec:{method:'native_graph'},node_universe:'cited_works'}])assert.equal(frozenInterpretation({...input,graph:{...input.graph,...retained}}).kind,'cocitation');
 assert.equal(frozenInterpretation({...input,graph:{...input.graph,spec:{method:'native_graph'},node_universe:'eligible_source_works'}}).kind,'coupling');
 assert.throws(()=>frozenInterpretation({...input,graph:{...input.graph,semantic:{},entityKind:'term'}}),/Term, topic and actor/);
 assert.equal(frozenInterpretation({...input,graph:{...input.graph,spec:{method:'semantic_similarity'},entityKind:'source'}}).kind,'coupling');
});

test('preflight resolves native saved graph without inference and reads shared cache with models absent',async t=>{
 const h=await fixture(t);await h.put(targetId,{graph:graph(),prepared:{works:sources(),metadata:[]}});
 h.I.runner.nativeModels={};h.I.viewer=true;
 const first=await h.api.preflight(binding,{target:{resultId:targetId}});
 assert(first.supported);assert.equal(first.clusters[0].members,2);assert.equal(first.clusters[0].withText,2);assert.equal(first.keywordsResultId,null);assert.equal(h.modelCalls(),0);
 h.cache.push({id:keywordId,operation:'keywords',cluster:'',summary:'{}'},{id:'d'.repeat(64),operation:'description',cluster:'1',summary:'{"heading":"Cached label","status":"shared-theme"}'});
 const cached=await h.api.preflight(binding,{target:{resultId:targetId}});
 assert.equal(cached.selectionChecksum,first.selectionChecksum);assert.equal(cached.keywordsResultId,keywordId);assert.equal(cached.descriptions['1'].heading,'Cached label');assert.equal(h.modelCalls(),0);
 assert.deepEqual(cached.modelConfigured,{keywords:false,description:false});
 await assert.rejects(h.api.submit(binding,{target:{resultId:targetId},expectedSelectionChecksum:first.selectionChecksum,idempotencyKey:'viewer',operation:'keywords'}),{status:403});
});

test('legacy finding resolves only its pinned corpus and exact retained graph; originals stay byte-identical',async t=>{
 const h=await fixture(t),corpusId='dddddddd-dddd-dddd-dddd-dddddddddddd',g=graph();g.sourceCorpusId=corpusId;
 const saved=canonical({id:findingId,project_id:projectId,corpus_id:corpusId,cited_works:{},view_state:{snapshot:{graph:g,evidenceCorpusId:corpusId}}}),corpus=canonical({id:corpusId,project_id:projectId,works:sources()});
 h.records.set(findingId,saved);h.records.set(corpusId,corpus);
 const value=await h.api.preflight(binding,{target:{findingId}});assert(value.supported);assert.equal(value.target.findingId,findingId);assert.equal(h.records.get(findingId),saved);assert.equal(h.records.get(corpusId),corpus);assert.equal(h.modelCalls(),0);
 const changed=JSON.parse(saved);changed.view_state.snapshot.graph.nodes[0].cluster=2;h.records.set(findingId,canonical(changed));
 assert.notEqual((await h.api.preflight(binding,{target:{findingId}})).selectionChecksum,value.selectionChecksum);
 h.deny();await assert.rejects(h.api.preflight(binding,{target:{findingId}}),{status:403});
});

async function unified(h,{joint=false,reviewed=false,native=false,converted=false,receiptCorpus='corpus',hypergraph=null,missingOriginal=false}={}){
 const files=[];async function file(name,value){const blob=await h.files.put(value);files.push({path:name,sha256:blob.checksum,bytes:blob.bytes,format:'json'});}
 await file('jobs/fit/result.json',{parameters:joint?{layer_job_ids:['network'],mode:'shared_node_multiplex'}:{},execution_context:{spec:{dependencies:{construct_network:{job_id:'network'}}}}});
 await file('jobs/fit/analysis-results.json',{runs:[{membership:hypergraph==='incidence'?{'original:W1':9,'helper:H1':3}:hypergraph?{W1:9}:{W1:9,W2:9},...(joint?{slice_memberships:[{W1:9,W2:9}]}:{})}],...(hypergraph==='incidence'?{representation:'incidence_bipartite',...(!missingOriginal?{original_memberships:[{W1:9}]}:{})}:{})});
 await file('jobs/network/graph.json',{spec:{method:'bibliographic_coupling'},nodes:[{id:'W1'},{id:'W2'}],edges:[],...(hypergraph?{representation:'hypergraph_incidence',hyperedges:[{id:'H1',members:['W1']}],isolates:['W2']}:{})});
 await file('jobs/network/result.json',{execution_context:{spec:{dependencies:{build_corpus:{job_id:'corpus'}}}}});
 await file('jobs/corpus/corpus.json',sources().map((row,index)=>({id:row.id,references:index?[]:['W9'],reference_status:index?'observed_empty':'observed_nonempty',source_metadata:reviewed&&index===0?{...row,id:'W100',referenced_works:['W99'],display_name:'Selected alias title'}:row})));
 await file('jobs/corpus/reference-metadata.json',[]);
 if(native||converted){
  await file('jobs/native/result.json',{execution_context:{spec:{dependencies:{build_corpus:{job_id:'corpus'}}}}});
  await file('jobs/native/native-result.json',graph());
  await file('jobs/native/native-receipt.json',{source_ids:['W1'],input_bindings:{corpus:{job_id:receiptCorpus}}});
  await file('jobs/native/native-workset.json',{works:[{id:'W1',display_name:'Exact prepared title',referenced_works:['W8'],_bnr_reference_status:'observed_nonempty'}]});
  if(converted){
   const original=files.find(file=>file.path==='jobs/network/graph.json'),graph=await h.files.get(original.sha256),blob=await h.files.put({...graph,spec:{method:'native_graph'},node_universe:'cited_works',native_binding:{profile:'bnr_native_graph_v1',job_id:'native',sha256:files.find(file=>file.path==='jobs/native/native-result.json').sha256,source_ids:['W1']}});
   Object.assign(original,{sha256:blob.checksum,bytes:blob.bytes});
  }
 }
 await h.put(targetId,{operation:'research-unified',manifest:{results:[{step_id:'groups',stage:native?'native':'run_analysis',job_id:native?'native':'fit'}],files}},'research-engine');
}
test('shared engine requires exact saved step/run/layer and maps the retained partition like its display',async t=>{
 const h=await fixture(t);await unified(h,{joint:true});
 assert.equal((await h.api.preflight(binding,{target:{resultId:targetId}})).supported,false);
 assert.equal((await h.api.preflight(binding,{target:{resultId:targetId,step:'groups',run:0}})).supported,false);
 const value=await h.api.preflight(binding,{target:{resultId:targetId,step:'groups',run:0,layer:0}});
 assert(value.supported);assert.deepEqual(value.clusters,[{id:'1',members:2,withText:2,withAbstract:null,retainedLabel:9}]);assert(h.I.verified>=2);
 assert.equal((await h.api.preflight(binding,{target:{resultId:targetId,step:'groups',run:1,layer:0}})).supported,false);
});

test('reviewed aliases use the selected representative text with canonical references and no raw reference union',async t=>{
 const h=await fixture(t);await unified(h,{reviewed:true});
 const selected=await h.api.resolve(binding,{resultId:targetId,step:'groups',run:0});
 assert.equal(selected.frozen.works[0].id,'W1');assert.equal(selected.frozen.works[0].display_name,'Selected alias title');
 assert.deepEqual(selected.frozen.works[0].referenced_works,['W9']);assert.equal(selected.frozen.works[0]._bnr_reference_status,'observed_nonempty');
 assert.equal(selected.frozen.textWorks[0].display_name,'Selected alias title');assert.equal(selected.frozen.works.some(row=>row.id==='W100'),false);
 assert.equal(selected.binding.source.sourceArtifactId,'artifact-'+targetId);
});

test('native shared results use exact prepared worksets instead of reconstructing text or source references',async t=>{
 const h=await fixture(t);await unified(h,{native:true,reviewed:true});
 const selected=await h.api.resolve(binding,{resultId:targetId,step:'groups',run:0});
 assert.equal(selected.frozen.works.length,1);assert.equal(selected.frozen.works[0].display_name,'Exact prepared title');assert.deepEqual(selected.frozen.works[0].referenced_works,['W8']);
 assert.equal(selected.frozen.textWorks[0].display_name,'Exact prepared title');assert.equal(selected.frozen.textWorks[1].display_name,'Second source');
});

test('core fits over converted native graphs preserve the exact native workset, receipt and source scope',async t=>{
 const h=await fixture(t);await unified(h,{converted:true,reviewed:true});
 const selected=await h.api.resolve(binding,{resultId:targetId,step:'groups',run:0});
 assert.equal(selected.kind,'cocitation');assert.equal(selected.frozen.works.length,1);assert.equal(selected.frozen.works[0].display_name,'Exact prepared title');
 assert.deepEqual(selected.frozen.works[0].referenced_works,['W8']);assert.equal(selected.frozen.textWorks[1].display_name,'');
 assert.equal(selected.binding.source.nativeSourceJob,'native');assert.match(selected.binding.source.nativeWorksetChecksum,/^[a-f0-9]{64}$/);
 const bad=await fixture(t);await unified(bad,{converted:true,receiptCorpus:'different-corpus'});
 await assert.rejects(bad.api.resolve(binding,{resultId:targetId,step:'groups',run:0}),/different corpus/);
});

test('incidence and direct hypergraph fits name exact original memberships and retain explicit unassigned isolates',async t=>{
 for(const hypergraph of ['incidence','direct']){
  const h=await fixture(t);await unified(h,{hypergraph});
  const selected=await h.api.resolve(binding,{resultId:targetId,step:'groups',run:0});
  assert.deepEqual(selected.frozen.graph.nodes,[{id:'W1',cluster:1},{id:'W2',cluster:0}]);
  assert.deepEqual(selected.clusters,[{id:'1',members:1,withText:1,withAbstract:null,retainedLabel:9}]);
 }
 const h=await fixture(t);await unified(h,{hypergraph:'incidence',missingOriginal:true});
 await assert.rejects(h.api.resolve(binding,{resultId:targetId,step:'groups',run:0}),/original-work membership/);
});

test('submissions bind checksum and prior keywords; common model children get exact frozen text and session authority',async t=>{
 const h=await fixture(t);await h.put(targetId,{graph:graph(),prepared:{works:sources(),metadata:[]}});
 const preflight=await h.api.preflight(binding,{target:{resultId:targetId}});
 await assert.rejects(h.api.submit(binding,{target:{resultId:targetId},expectedSelectionChecksum:'0'.repeat(64),idempotencyKey:'wrong',operation:'keywords'}),{status:409});
 await assert.rejects(h.api.submit(binding,{target:{resultId:targetId},expectedSelectionChecksum:preflight.selectionChecksum,idempotencyKey:'client-graph',operation:'keywords',graph:graph()}),/Unsupported/);
 const request={target:{resultId:targetId},expectedSelectionChecksum:preflight.selectionChecksum,idempotencyKey:'keywords-1',operation:'keywords'};
 assert.equal((await h.api.submit(binding,request)).status,'queued');
 const input=h.submitted[0].input,controller=new AbortController(),job={id:'model-parent',scope:'project:'+projectId,controller};
 assert.equal(input.evidenceArtifactId,'artifact-'+targetId);
 const retained=await h.api.run(job,input,controller.signal);assert.equal(retained.value.sourceCorpusId,preflight.selectionChecksum);assert.deepEqual(h.children[0].input.researchAuthorization,binding);assert.deepEqual(h.children[0].input.works.map(row=>row.id),['W1','W2']);assert.equal(researchResource(input),'coordinator');
 await h.put(keywordId,retained,'research-engine');
 const unrelated=structuredClone(retained);unrelated.binding.target={resultId:'c'.repeat(64)};unrelated.bindingChecksum=digest(unrelated.binding);unrelated.selectionChecksum=digest([INTERPRETATION,unrelated.binding]);await h.put('d'.repeat(64),unrelated,'research-engine');
 await assert.rejects(h.api.submit(binding,{...request,idempotencyKey:'wrong-cache',operation:'description',cluster:'1',keywordsResultId:'d'.repeat(64)}),{status:409});
 await h.api.submit(binding,{...request,idempotencyKey:'description-1',operation:'description',cluster:'1',keywordsResultId:keywordId});
 const description=await h.api.run(job,h.submitted[1].input,controller.signal);assert.equal(description.value.heading,'Retained suggested name');assert.deepEqual(h.children[1].input.works.map(row=>row.referenced_works),[null,[]]);assert.equal(h.api.check(description),description);
 const malformed={...description,selectionChecksum:'0'.repeat(64)};assert.throws(()=>h.api.check(malformed),{status:409});
 h.I.runner.identity={fixture:'changed'};await assert.rejects(h.api.run(job,input,controller.signal),{status:409});
});

test('generic interpretation reads expose a typed marker and exact artifact pages rather than attempting graph rendering',async t=>{
 const h=await fixture(t);await h.put(targetId,{graph:graph(),prepared:{works:sources(),metadata:[]}});
 const selected=await h.api.preflight(binding,{target:{resultId:targetId}});
 await h.api.submit(binding,{target:{resultId:targetId},expectedSelectionChecksum:selected.selectionChecksum,idempotencyKey:'typed-read',operation:'keywords'});
 const controller=new AbortController(),payload=await h.api.run({id:'model-parent',scope:'project:'+projectId,controller},h.submitted[0].input,controller.signal);
 payload.value.typed_artifacts=[{path:'output.json',checksum:'f'.repeat(64),bytes:12,format:'json'}];await h.put(keywordId,payload,'research-engine');
 const integration={auth:h.I.auth,store:h.store,files:h.files,interpretations:h.api};integration.result=(...args)=>ResearchIntegration.prototype.result.call(integration,...args);
 const summary=await ResearchIntegration.prototype.resultPage.call(integration,binding,keywordId);
 assert.equal(summary.operation,'keywords');assert.equal(summary.value,undefined);
 const artifacts=await ResearchIntegration.prototype.resultPage.call(integration,binding,keywordId,'artifacts');assert.equal(artifacts.values[0].path,'output.json');
 await assert.rejects(ResearchIntegration.prototype.resultPage.call(integration,binding,keywordId,'nodes'),{status:422});
 const computations={store:h.store,files:h.files,researchIntegration:{interpretations:h.api}};
 const marker=await Computations.prototype.result.call(computations,binding.userId,projectId,keywordId);
 assert.equal(marker.backend,'bibliomap-interpretation');assert.equal(marker.graph,undefined);
});

test('retained artifact corruption fails before graph text is shown or model admission',async t=>{
 const h=await fixture(t),blob=await h.put(targetId,{graph:graph(),prepared:{works:sources(),metadata:[]}});
 await writeFile(h.files.location(blob.checksum),'{"tampered":true}');
 await assert.rejects(h.api.preflight(binding,{target:{resultId:targetId}}),{status:409});assert.equal(h.modelCalls(),0);
});

test('real ResearchStore admission receives stable complete execution identity and defined Neo4j parameters',async t=>{
 const h=await fixture(t);await h.put(targetId,{graph:graph(),prepared:{works:sources(),metadata:[]}});
 const preview=await h.api.preflight(binding,{target:{resultId:targetId}});
 const calls=[],assertDefined=value=>{assert.notEqual(value,undefined,'Undefined driver parameter');if(value&&typeof value==='object')for(const child of Object.values(value))assertDefined(child);};
 const store={tx:async(write,callback)=>callback({run:async(query,params)=>{assertDefined(params);calls.push({query,params});return {records:[]};}}),lock:async()=>{},ensureJob:async(tx,spec,artifact,user)=>{assert.equal(spec.specification.stage,'research-engine');assert.equal(spec.specification.settings.resource,'coordinator');return {id:'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',state:'queued'};}};
 const real=new ResearchStore(store);real.authorize=async(current,project,compute)=>{assert.equal(current,binding);assert.equal(project,projectId);assert.equal(compute,true);};
 h.I.auth.submit=(...args)=>real.submit(...args);
 const request={target:{resultId:targetId},expectedSelectionChecksum:preview.selectionChecksum,idempotencyKey:'real-admission',operation:'keywords'};
 await h.api.submit(binding,request);await h.api.submit(binding,request);
 const executions=calls.filter(call=>call.query.includes('CREATE (item:BMResearchRequest')).map(call=>call.params.executionId);
 assert.equal(executions.length,2);assert.match(executions[0],/^[a-f0-9-]{36}$/);assert.equal(executions[0],executions[1]);
});

test('actual protected routes allow viewer preflight/cache reads, deny compute and enforce exact selection at submission',async t=>{
 const h=await fixture(t);await h.put(targetId,{graph:graph(),prepared:{works:sources(),metadata:[]}});
 const config={origin:'http://127.0.0.1:0',configured:true,issuer:binding.issuer},authentication={handle:async()=>false,authenticate:async(request,write)=>{if(write&&request.headers['x-csrf-token']!=='fixture')throw Object.assign(Error('CSRF required'),{status:403});return {user:{id:binding.userId},session:{id:binding.sessionId}};}};
 h.store.maintenance=async()=>true;h.I.binding=()=>binding;
 const server=createMultiuserServer({store:h.store,files:h.files,computations:{},config,authentication,research:h.I});
 server.listen(0,'127.0.0.1');await once(server,'listening');config.origin='http://127.0.0.1:'+server.address().port;t.after(()=>new Promise(resolve=>server.close(resolve)));
 const request=async(suffix,value,csrf=true)=>{const response=await fetch(config.origin+'/conservative-atlas/workspace-api/projects/'+projectId+'/research/'+suffix,{method:value?'POST':'GET',headers:{...(value?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':'fixture'}:{})},body:value?JSON.stringify(value):undefined});return {status:response.status,value:await response.json()};};
 h.I.viewer=true;
 assert.equal((await request('interpretations/preflight',{target:{resultId:targetId}},false)).status,403);
 const preview=await request('interpretations/preflight',{target:{resultId:targetId}});assert.equal(preview.status,200);assert(preview.value.supported);assert.equal(h.modelCalls(),0);
 const input={target:{resultId:targetId},expectedSelectionChecksum:preview.value.selectionChecksum,idempotencyKey:'http-fixture',operation:'keywords'};
 assert.equal((await request('interpretations/jobs',input)).status,403);
 h.I.viewer=false;
 assert.equal((await request('interpretations/jobs',{...input,expectedSelectionChecksum:'0'.repeat(64)})).status,409);
 assert.equal((await request('interpretations/jobs',input)).status,202);assert.equal(h.submitted.length,1);
 const controller=new AbortController(),retained=await h.api.run({id:'fixture-parent',scope:'project:'+projectId,controller},h.submitted[0].input,controller.signal);await h.put(keywordId,retained,'research-engine');
 h.I.viewer=true;h.I.runner.nativeModels={};
 const cached=await request('interpretations/'+keywordId+'?section=summary');assert.equal(cached.status,200);assert.equal(cached.value.operation,'keywords');assert.equal(cached.value.value,undefined);assert(cached.value.evidenceRead);assert.equal(cached.value.binding.selectionChecksum,preview.value.selectionChecksum);
 assert.equal((await request('interpretations/'+keywordId+'?arbitrary=1')).status,422);
 h.deny();assert.equal((await request('interpretations/'+keywordId)).status,403);
});
