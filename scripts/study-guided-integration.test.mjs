import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import path from 'node:path';
import {defaults,recipe,eligibility,restoreRecipe,defaultResultStep,resultStepView} from '../public/conservative-atlas/study-model.js';
import {canvasPacket} from '../public/conservative-atlas/study-results.js';

const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8');
function production(name){const lines=source.split(/\r?\n/),start=lines.findIndex(line=>new RegExp('^(?:async )?function '+name+'\\(').test(line));assert(start>=0);for(let end=start;end<lines.length;end++){const candidate=lines.slice(start,end+1).join('\n');try{new vm.Script(candidate);return candidate;}catch{}}assert.fail(name);}
const meaning=(extra={})=>({...defaults('text_similarity'),text:'embeddings',encoderPreset:'pinned-minilm',minWeight:.63,...extra});

test('guided meaning uses an explicitly selected encoder and binds its exact cache into the existing native profile',()=>{
 const s=meaning({textMode:'short256',textCharacters:12000,textTimeout:45}),p=recipe(s),[encode,map]=p.steps;
 assert.deepEqual(encode.parameters,{operation:'encode',preset_id:'pinned-minilm',text_mode:'short256',max_total_characters:12000,timeout_seconds:45});
 assert.deepEqual(encode.dependencies,{build_corpus:'corpus',audit_corpus:'audit'});
 assert.deepEqual(map.job_bindings,{native_cache_job:'text-vectors'});assert.equal(map.parameters.settings.kind,'embeddings');assert.equal(map.parameters.settings.textScope,'titles-abstracts');assert.equal(map.parameters.settings.minimumSimilarity,.63);
 assert(!Object.hasOwn(map.parameters.settings,'minimumSupport'));assert(!Object.hasOwn(map.parameters.settings,'vocabularyLimit'));
 const input={protocol:{question:'Meaning'},plan:p,eligibility:eligibility(s)},before=structuredClone(input),recovered=restoreRecipe(input);
 assert(recovered);assert.deepEqual(recipe(recovered),p);assert.equal(recovered.encoderPreset,'pinned-minilm');assert.deepEqual(input,before);
 input.plan.steps[0].parameters.max_candidates_per_document=20;assert.equal(restoreRecipe(input),null,'A custom exact encoder plan must remain Advanced');
});

test('meaning comparison never guesses an encoder, changes text scope, or silently clamps a similarity setting',()=>{
 assert.throws(()=>recipe(meaning({encoderPreset:''})),/configured text encoder/);
 assert.throws(()=>recipe(meaning({textScope:'titles'})),/titles and available abstracts/);
 for(const minWeight of [0,.05,1.1,NaN])assert.throws(()=>recipe(meaning({minWeight})),/between 0.1 and 1/);
});

test('period meaning branches retain separate exact encoders and cache bindings and satisfy real engine contracts',()=>{
 const s=meaning({comparePeriods:true,periods:'2000–2004\n2005–2009'}),p=recipe(s);
 for(let i=1;i<=2;i++){const encode=p.steps.find(row=>row.id===`period-${i}-text-vectors`),map=p.steps.find(row=>row.id===`period-${i}-content-map`);assert.equal(encode.dependencies.build_corpus,`period-${i}-papers`);assert.equal(map.dependencies.build_corpus,encode.dependencies.build_corpus);assert.equal(map.job_bindings.native_cache_job,encode.id);}
 assert.deepEqual(recipe(restoreRecipe({plan:p,eligibility:{},protocol:{question:'Periods'}})),p);
 const python=process.env.BNR_TEST_PYTHON||path.resolve('../bibliometric-network-researcher/.venv/Scripts/python.exe'),run=spawnSync(python,['-c','import json,sys;from bnr.plans import validate_plan;[validate_plan(p,{"corpus":{},"audit":{}}) for p in json.load(sys.stdin)];print("admitted")'],{input:JSON.stringify([recipe(meaning()),p]),encoding:'utf8'});assert.equal(run.status,0,run.stderr);assert.equal(run.stdout.trim(),'admitted');
});

function options(s,availability={native_node:{configured:true},model_presets:{'installed-encoder':{operations:['encode']},'description-only':{operations:['describe']}}}){
 const fields=[],parent={append(){},querySelectorAll(){return [];},replaceChildren(){}},context={state:{catalog:{availability}},node:()=>({...parent}),field:()=>({...parent}),button:()=>({...parent}),editable:(target,settings,key,label,config={})=>{const control={...parent,key,label,config,events:{},addEventListener(name,fn){this.events[name]=fn;},querySelectorAll(){return (config.options||[]).map(([value])=>({value}));}};fields.push(control);return control;}};
 vm.createContext(context);vm.runInContext(production('drawOptions'),context);context.drawOptions(parent,s,false);return fields;
}
test('semantic controls expose only settings consumed by their selected profile and select configured encoders explicitly',()=>{
 const terms=options(defaults('text_similarity'));assert(terms.some(row=>row.key==='minSupport'));assert(!terms.some(row=>['minWeight','encoderPreset','seed','trials'].includes(row.key)));
 const topics=options({...defaults('text_similarity'),text:'topics'});assert(topics.some(row=>row.key==='minWeight'&&/topic score/.test(row.label)));assert(!topics.some(row=>row.key==='textScope'));
 const embeddings=options(meaning()),encoder=embeddings.find(row=>row.key==='encoderPreset');assert.deepEqual(JSON.parse(JSON.stringify(encoder.config.options)),[['','Choose a configured encoder'],['installed-encoder','installed-encoder']]);assert(encoder.config.required);assert(!embeddings.some(row=>['minSupport','textScope','seed','trials'].includes(row.key)));assert.equal(embeddings.find(row=>row.key==='minWeight').min,.1);
 for(const key of ['textMode','textCharacters','textTimeout'])assert(embeddings.some(row=>row.key===key));
});
test('connections-only and pinned SBM do not offer ignored repeatability settings; higher-order support does not offer a pairwise strength cutoff',()=>{
 for(const s of [{...defaults(),grouping:'none'},{...defaults(),model:'higher-order',grouping:'sbm'}])assert(!options(s).some(row=>['seed','trials'].includes(row.key)));
 assert(!options({...defaults(),model:'higher-order'}).some(row=>row.key==='minWeight'));
 assert(options({...defaults('bibliographic_coupling'),model:'hypergraph'}).some(row=>row.key==='minWeight'));
 assert(!options(defaults('direct_citation')).some(row=>row.key==='traversal'));
 assert(options({...defaults('direct_citation'),mainPath:true}).some(row=>row.key==='traversal'));
 const s={...defaults(),checks:true},controls=options(s);s.model='higher-order';controls.find(row=>row.key==='model').events.change();assert.equal(s.checks,false,'Pairwise check requests cannot silently survive switching to a model without that check step');
});

test('editing the research question preserves a custom exact advanced plan while updating its protocol',()=>{
 const customPlan={schema_version:'bnr.engine-plan.v1',steps:[{id:'custom-diagnostic',stage:'diagnostics',parameters:{operation:'structural_metrics',metrics:['degree']}}]},state={customPlan,protocolOverride:{question:'Original',scope:'Retained scope'}},s=defaults(),inputs=[];
 const context={state,field:(parent,label,value,options)=>{inputs.push(options);return {};}};vm.createContext(context);vm.runInContext(production('editable'),context);
 context.editable({},s,'question','Research question');inputs[0].onchange('Revised question');assert.equal(state.customPlan,customPlan);assert.equal(state.protocolOverride.question,'Revised question');assert.equal(state.protocolOverride.scope,'Retained scope');assert.equal(s.question,'Revised question');
 context.editable({},s,'resolution','Level of detail',{type:'number'});inputs[1].onchange('.3');assert.equal(state.customPlan,null);assert.equal(s.resolution,.3);
});

test('new checked analyses open their substantive result and graph steps use Network while non-network results use Chart',()=>{
 const rows=[{step_id:'connections',stage:'construct_network'},{step_id:'groups',stage:'run_analysis'},{step_id:'groups-check',stage:'validate'},{step_id:'report',stage:'report'}];assert.equal(defaultResultStep(rows).step_id,'groups');assert.equal(resultStepView(rows[1]),'network');assert.equal(resultStepView(rows[2]),'chart');
 for(const family of ['descriptive_performance','rpys','citation_tracing','thematic_mapping','thematic_evolution']){const definition={stage:'bibliometrics',step_id:family};assert.equal(resultStepView(definition),'chart');}
 assert.equal(defaultResultStep([{step_id:'standalone-check',stage:'validate'}]).step_id,'standalone-check');
 assert.equal(resultStepView({stage:'native'},{parameters:{operation:'semantic-network'}}),'network');assert.equal(resultStepView({stage:'native'},{parameters:{operation:'roles'}}),'chart');
 const custom=[...rows,{step_id:'centrality',stage:'diagnostics'}];assert.equal(defaultResultStep(custom).step_id,'centrality','An explicit substantive advanced calculation remains the default');
});

test('installed graph identity binds exact selected step, run and layer; only fresh submissions request automatic interpretation',async()=>{
 const installed=[],ctx={project:'project'},chosen={resultId:'saved-result',step:'groups',run:2,layer:4},graph={nodes:[{id:'W1'}],links:[],_autoInterpretation:true},state={selection:7,navigationGeneration:3,manifest:{files:[]}};
 const context={state,canvasPacket,guard(){},window:{atlasSharedCanvas:{installCorpus:packet=>installed.push(packet)}},projects:{},Error};vm.createContext(context);vm.runInContext(production('drawNetwork'),context);
 const args={chosen,manifest:state.manifest,selectedClient:{},ctx,selection:7};await context.drawNetwork({stage:'native'},{parameters:{}},graph,args);
 assert.deepEqual(JSON.parse(JSON.stringify(installed[0].graph._studyView)),{resultId:'saved-result',step:'groups',run:2,layer:4});assert(!Object.hasOwn(installed[0].graph,'_autoInterpretation'));
 await context.drawNetwork({stage:'native'},{parameters:{}},graph,{...args,autoInterpretation:true});assert.equal(installed[1].graph._autoInterpretation,true);assert.equal(graph._autoInterpretation,true,'Raw artifacts must remain unmodified');
 assert(source.includes('openResult(completed.resultId,{draft:s,autoInterpretation:true})'));assert(!source.includes('state.selected.autoInterpretation'));
});

test('shared canvas status is updated only after a successful still-current graph install',async()=>{
 const state={selection:1,navigationGeneration:0,manifest:{files:[]}},events=[],chosen={resultId:'result',step:'native-map',run:0,layer:0},args={chosen,manifest:state.manifest,selectedClient:{},ctx:{project:'project'},selection:1};
 const context={state,canvasPacket,guard(){},projects:{studyResultOpened:packet=>events.push(['status',packet.id])},window:{atlasSharedCanvas:{installCorpus:packet=>events.push(['install',packet.id])}},Error};vm.createContext(context);vm.runInContext(production('drawNetwork'),context);
 const graph={nodes:[{id:'W1'}],links:[]};await context.drawNetwork({stage:'native'},{parameters:{}},graph,args);assert.deepEqual(events,[['install','result'],['status','result']]);
 events.length=0;context.window.atlasSharedCanvas.installCorpus=()=>{events.push(['install','result']);state.selection++;};await assert.rejects(context.drawNetwork({stage:'native'},{parameters:{}},graph,args),/newer page or result/);assert.deepEqual(events,[['install','result']]);
});
