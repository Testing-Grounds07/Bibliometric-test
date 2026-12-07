import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isImportedManifest,importedAdjustInput} from '../public/conservative-atlas/study-imported.js';
import {restoreRecipe,inferFamily} from '../public/conservative-atlas/study-model.js';

// Shapes copied from the retained imported "Leadership impact" coupling result (read-only).
const corpus='20261102T142037194932-1dd3e808',audit='20261102T142103389514-a94816a6',graph='20261102T143822222684-421c274f',groups='20261102T193559446728-0e754def',exec='d822cf8b-3c40-907a-28e3-3a6b7c16b1f0',archive='542f3a20810080317b421f01d025ba88c77665f3a68e7a43fa02c8484861a6d8';
const spec={schema_version:'bnr.study.v1',id:'leadership-coupling-U-auto-20261102-v2',question:'Which CPM scales show fixed-graph seed and resolution repeatability on the exact retained U bibliographic coupling network?',population:'Accepted semantic include selection of 5836 exact normalized OpenAlex IDs',scope:'Inherited exact sealed U source/audit/original graph jobs',construct:'Exploratory fixed-graph seed/resolution Auto CPM; unchanged bibliographic coupling graph',observable_proxy:'Distinct exact normalized OpenAlex reference IDs observed in retained frozen source records',time_range:'All observed publication dates',intended_claims:'Exploratory grouping of the selected observed evidence',unsupported_claims:'No causal inference or complete field coverage',alternatives:'Previous Python density/4 result remains preserved',stopping_rule:'Ten starts per fixed grid point; explicit failure without truncation',design:'exploratory',review_level:'exploratory',backend:'standalone',inclusion_rules:'Exact accepted include IDs',exclusion_rules:'No additional screening',planned_validation:['selected complete-trace replay binding'],budget:{max_disk_mb:4096,max_files:10,max_pairs:6000000,max_rows:10000,max_seconds:3600,memory_mb:8192,threads:2}};
const records={
 [corpus]:{id:corpus,stage:'build_corpus',parameters:{eligibility:{},files:['analytical-source-adapter.parquet'],query:{}},execution_context:{spec:{dependencies:{}}}},
 [audit]:{id:audit,stage:'audit_corpus',parameters:{},result:{corpus_job:corpus},execution_context:{spec:{dependencies:{build_corpus:{job_id:corpus}}}}},
 [graph]:{id:graph,stage:'native',parameters:{operation:'network',profile:'bibliomap_native_v1',settings:{method:'coupling',minimumCosine:0,minimumShared:2}},execution_context:{spec:{dependencies:{build_corpus:{job_id:corpus}}}}},
 [groups]:{id:groups,stage:'native',parameters:{native_graph_job:graph,operation:'clustering',profile:'bibliomap_native_v1',settings:{algorithm:'leiden',couplingAutoMode:'seed-resolution',cpmMaxIterations:100,cpmPatience:6,cpmTolerance:1e-9,networkModel:'pairwise',pairwiseBackend:'leidenalg',resolution:'auto',seed:42,trials:10}},execution_context:{spec:{dependencies:{build_corpus:{job_id:corpus}}}}}};
const results=[[corpus,'build_corpus'],[audit,'audit_corpus'],[graph,'native'],[groups,'native']].map(([job_id,stage])=>({job_id,stage,step_id:job_id,result_sha256:'0'.repeat(64)}));
const file=(p,sha='1'.repeat(64))=>({path:p,sha256:sha,bytes:1});
const manifest=(drop=[])=>({id:'r1',execution_id:exec,results,files:[file('import-receipt.json'),file('study-spec.json'),file(`transfer-origin/${exec}/source.zip`,archive),...Object.keys(records).map(id=>file(`jobs/${id}/result.json`))].filter(f=>!drop.includes(f.path))});
const evidence=[{id:'other',archive_sha256:'9'.repeat(64),createdAt:1},{id:'d9a73ac9',archive_sha256:archive,createdAt:1793649491361}];
const read=async p=>{if(p==='study-spec.json')return structuredClone(spec);const id=p.split('/')[1];if(records[id])return structuredClone(records[id]);throw Error('unexpected '+p);};
const build=(over={})=>importedAdjustInput({read,manifest:manifest(),evidence,result:{computedAt:1793649496672},stepId:groups,newId:()=>'fixed',...over});

test('only imported results without project-input.json are rebuilt',()=>{
 assert.equal(isImportedManifest(manifest()),true);
 assert.equal(isImportedManifest({files:[file('project-input.json'),file('import-receipt.json')]}),false);
 assert.equal(isImportedManifest({files:[file('project-input.json')]}),false);
});

test('imported coupling result yields an exact adjustable input',async()=>{
 const input=await build();
 assert.equal(input.exchange.parent.evidence_id,'d9a73ac9');
 assert.deepEqual(input.eligibility,{});
 assert.equal(input.protocol.question,spec.question);
 assert.equal(input.protocol.id,'interface-fixed');
 assert.deepEqual(input.protocol.budget,spec.budget);
 assert.deepEqual(input.plan.steps.map(s=>[s.id,s.stage,s.dependencies,s.job_bindings]),[
  ['imported-1-native','native',{build_corpus:'corpus',audit_corpus:'audit'},{}],
  ['imported-2-native','native',{build_corpus:'corpus',audit_corpus:'audit'},{native_graph_job:'imported-1-native'}]]);
 assert.deepEqual(input.plan.steps[1].parameters,{operation:'clustering',profile:'bibliomap_native_v1',settings:records[groups].parameters.settings});
 assert.equal('native_graph_job' in input.plan.steps[1].parameters,false);
 assert.deepEqual(input.imported,{archive_sha256:archive,source_step:groups,original_study_id:spec.id});
});

test('openAdjust keeps the exact imported plan and labels the draft with its real family',async()=>{
 const input=await build();
 // Pairwise Auto CPM is not reproducible by the guided recipe, so restoreRecipe declines and
 // openAdjust shows the exact advanced plan (customPlan=input.plan).
 assert.equal(restoreRecipe(input),null);
 assert.equal(inferFamily(input),'bibliographic_coupling');
});

test('inferFamily keeps its existing answers and maps native co-citation',()=>{
 const net=method=>({plan:{steps:[{stage:'native',parameters:{operation:'network',settings:{method}}}]}});
 assert.equal(inferFamily(net('cocitation')),'co_citation');
 assert.equal(inferFamily({plan:{steps:[{stage:'construct_network',parameters:{method:'collaboration'}}]}}),'collaboration');
 assert.equal(inferFamily({plan:{steps:[{stage:'bibliometrics',parameters:{operation:'rpys'}}]}}),'rpys');
 assert.equal(inferFamily({plan:{steps:[]}}),null);
});

test('missing pieces are named instead of a generic error',async()=>{
 await assert.rejects(importedAdjustInput({read,manifest:manifest(['study-spec.json']),evidence,stepId:groups}),/missing its original protocol \(study-spec\.json\)/);
 await assert.rejects(importedAdjustInput({read,manifest:manifest([`transfer-origin/${exec}/source.zip`]),evidence,stepId:groups}),/original uploaded archive/);
 await assert.rejects(build({evidence:[evidence[0]]}),/imported paper collection \(archive 542f3a208100…\) is not in this project/);
 await assert.rejects(build({stepId:corpus}),/choose one of its analysis steps/);
 await assert.rejects(build({manifest:{...manifest([`jobs/${graph}/result.json`])}}),/is referenced but not retained/);
});

test('rebuilt protocol and plan pass the shared engine validators',async t=>{
 const python=process.env.BNR_PYTHON||'C:/Users/Austin/Documents/Codex/bibliometric-network-researcher/.venv/Scripts/python.exe',src=process.env.BNR_SRC||'C:/Users/Austin/Documents/Codex/bibliometric-network-researcher/src';
 if(!existsSync(python)||!existsSync(src)){t.skip('bnr engine not available');return;}
 const input=await build(),dir=mkdtempSync(path.join(os.tmpdir(),'bm-imported-')),json=path.join(dir,'input.json');
 try{
  writeFileSync(json,JSON.stringify(input));
  const out=execFileSync(python,['-c',`import json,sys;sys.path.insert(0,sys.argv[1]);from bnr.contracts import validate_study;from bnr.plans import validate_plan;v=json.load(open(sys.argv[2],encoding='utf-8'));validate_study(v['protocol'],strict_budget=True);validate_plan(v['plan'],{'corpus':{},'audit':{}},allow_acquisition=False);print('ok',len(v['plan']['steps']))`,src,json],{encoding:'utf8'});
  assert.match(out,/^ok 2/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
