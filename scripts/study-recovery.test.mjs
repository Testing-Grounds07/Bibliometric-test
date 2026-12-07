import test from 'node:test';
import assert from 'node:assert/strict';
import {FAMILIES,defaults,recipe,eligibility,restoreRecipe} from '../public/conservative-atlas/study-model.js';

const reorder=value=>Array.isArray(value)?value.map(reorder):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().reverse().map(key=>[key,reorder(value[key])])):value;
function settings(family,extra={}){return {...defaults(family),question:'Retained '+family,minYear:1995,maxYear:2023,minSupport:3,minOccurrence:2,minWeight:.17,resolution:.043,seed:71,trials:3,markovTime:1.4,checks:true,seeds:'W9, W2',direction:'backward',depth:3,expansions:200,attribution:'fractional',dimensions:['year','country'],rpysFrom:1890,rpysThrough:2020,referenceYears:{W7:[{year:1922,source:'explicit-year-evidence'}]},periods:'1995–2004\n2005–2023',overlap:'jaccard',minimumOverlap:.35,...extra};}
function frozen(s){return {protocol:{question:s.question},plan:reorder(recipe(s)),eligibility:reorder(eligibility(s))};}
function roundtrip(s){const input=frozen(s),before=structuredClone(input),recovered=restoreRecipe(input);assert(recovered,'Expected recoverable '+s.family+' '+s.model+' '+s.grouping);assert.equal(recovered.family,s.family);assert.equal(recovered.question,s.question);assert.deepEqual(recipe(recovered),recipe(s));assert.deepEqual(eligibility(recovered),eligibility(s));assert.deepEqual(input,before,'Recovery must not alter frozen input');return recovered;}

for(const {id}of FAMILIES)test(`reopened ${id} recovers nondefault executed settings`,()=>{
 const s=settings(id,id==='direct_citation'?{grouping:'infomap',mainPath:true,traversal:'spnp'}:{}),r=roundtrip(s);
 if(id==='rpys')assert.deepEqual(r.referenceYears,s.referenceYears);
 if(id==='citation_tracing')assert.deepEqual(recipe(r).steps[0].parameters.seeds,['W9','W2']);
});
for(const {id}of FAMILIES)test(`reopened ${id} also recovers the default unfiltered population`,()=>{const s=defaults(id);if(id==='citation_tracing')s.seeds='W1';if(id==='thematic_mapping'){s.minYear=2000;s.maxYear=2009;}roundtrip(s);});
for(const grouping of ['none','cpm','modularity','infomap'])test(`core ${grouping} grouping settings round trip`,()=>roundtrip(settings('bibliographic_coupling',{grouping,normalization:'jaccard'})));
for(const [family,model,groupings]of [['co_citation','higher-order',['none','cpm','auto','infomap','sbm']],['co_citation','hypergraph',['none','cpm','auto','infomap','direct']],['bibliographic_coupling','hypergraph',['none','cpm','auto','infomap','direct']]])for(const grouping of groupings)test(`native ${family} ${model} ${grouping} settings round trip`,()=>roundtrip(settings(family,{model,grouping})));
for(const [family,extra]of [['co_citation',{}],['co_citation',{model:'higher-order',grouping:'infomap'}],['co_citation',{model:'hypergraph',grouping:'direct'}],['bibliographic_coupling',{}],['bibliographic_coupling',{model:'hypergraph'}],['direct_citation',{grouping:'none',mainPath:true}],['collaboration',{actor:'institution'}],['text_similarity',{text:'topics'}]])test(`independent-period ${family} ${extra.model||'pairwise'} recovers exact period branches`,()=>{const r=roundtrip(settings(family,{...extra,comparePeriods:true}));assert.equal(r.comparePeriods,true);});
for(const actor of ['author','institution','country'])test(`collaboration ${actor} attribution settings round trip`,()=>{const r=roundtrip(settings('collaboration',{actor}));assert.equal(r.actor,actor);assert.equal(r.attribution,'fractional');});
for(const text of ['terms','topics'])test(`semantic ${text} executed settings round trip`,()=>{const r=roundtrip(settings('text_similarity',{text,textScope:'titles'}));assert.equal(r.text,text);});
for(const mutation of ['custom-operation','custom-alias','custom-eligibility','custom-fit-seeds','ordered-steps','extra-parameter','custom-binding'])test(`${mutation} retains exact Advanced instead of a lossy friendly recipe`,()=>{
 const input=frozen(settings('co_citation'));
 if(mutation==='custom-operation')input.plan.steps[0].parameters.method='literal_terms';
 if(mutation==='custom-alias')input.plan.steps[0].id='my-independent-name';
 if(mutation==='custom-eligibility')input.eligibility.types=['article'];
 if(mutation==='custom-fit-seeds')input.plan.steps.find(row=>row.stage==='run_analysis').parameters.seeds=[71,99,104];
 if(mutation==='ordered-steps')input.plan.steps.reverse();
 if(mutation==='extra-parameter')input.plan.steps[0].parameters.custom_analysis_choice=true;
 if(mutation==='custom-binding')input.plan.steps[0].artifact_bindings.external={step_id:'operator-cache',path:'cache.json'};
 const before=structuredClone(input);assert.equal(restoreRecipe(input),null);assert.deepEqual(input,before);
});
test('periods with different executed settings remain Advanced',()=>{const input=frozen(settings('co_citation',{comparePeriods:true}));input.plan.steps.filter(row=>row.stage==='run_analysis')[1].parameters.resolution=.9;assert.equal(restoreRecipe(input),null);});
