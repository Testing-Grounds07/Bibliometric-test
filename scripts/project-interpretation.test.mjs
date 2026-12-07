import test from 'node:test';
import assert from 'node:assert/strict';
import {createInterpretations,interpretationTarget,openInterpretationResult} from '../public/conservative-atlas/project-interpretation.js';

const graph=()=>({_resultId:'a'.repeat(64),_projectId:'project',_studyView:{resultId:'a'.repeat(64),step:'groups',run:1,layer:2}});
function harness({viewer=false,cached=false,clusters=2,limit=20,failCluster=null}={}){
 let visible=graph(),requests=[],count=0;const target=interpretationTarget(visible),checksum='b'.repeat(64),values=new Map();
 const preflight={supported:true,target,selectionChecksum:checksum,clusters:Array.from({length:clusters},(_,i)=>({id:String(i+1),members:3,withText:3,withAbstract:0})),coverage:{members:clusters*3},keywordsResultId:cached?'keywords':null,descriptions:cached?{'1':{resultId:'cached'}}:{},modelConfigured:{keywords:true,description:true}};
 const entry=(operation,cluster)=>({id:'result-'+(++count),operation,cluster:cluster??null,binding:{target:{layer:2,run:1,step:'groups',resultId:target.resultId},selectionChecksum:checksum},value:{heading:'Suggested '+cluster,status:'shared-theme',packet:{documents:[]}}});
 if(cached)values.set('cached',{...entry('description','1'),id:'cached'});
 const api=async(project,path,method='GET',input)=>{
  requests.push({project,path,method,input});assert.equal(project,'project');
  if(path==='interpretations/preflight')return structuredClone(preflight);
  if(path==='interpretations/jobs'){
   assert(!viewer);assert.deepEqual(input.target,target);assert.equal(input.expectedSelectionChecksum,checksum);
   if(input.cluster===failCluster)return {id:'failed-job',status:'failed',message:'Model failure'};
   const value=entry(input.operation,input.cluster);values.set(value.id,value);return {id:'job-'+count,status:'succeeded',resultId:value.id};
  }
  if(path.startsWith('interpretations/'))return values.get(path.slice('interpretations/'.length));
  if(path.endsWith('/cancel'))return {status:'cancelled'};
  throw Error('Unexpected route: '+path);
 };
 const controller=createInterpretations({api,currentGraph:()=>visible,canCompute:()=>!viewer,batchLimit:limit,pause:async()=>{},key:()=>String(++count)});
 return {controller,get graph(){return visible;},set graph(value){visible=value;},requests,preflight,values};
}

test('targets keep exact run/layer and legacy finding identity, not an incidental active result',()=>{
 assert.deepEqual(interpretationTarget(graph()),{resultId:'a'.repeat(64),step:'groups',run:1,layer:2});
 assert.deepEqual(interpretationTarget({...graph(),_legacyFindingId:'legacy'}),{findingId:'legacy'});
 assert.deepEqual(interpretationTarget({_resultId:'native'}),{resultId:'native'});assert.equal(interpretationTarget({}),null);
});
test('viewers reopen matching saved names without inference, including differently ordered binding keys',async()=>{
 const h=harness({viewer:true,cached:true});const s=h.controller.select(h.graph);await s.loading;
 assert.equal(h.graph.projectClusterNames['1'].heading,'Suggested 1');await h.controller.run(h.graph);
 assert.equal(h.requests.filter(r=>r.path==='interpretations/jobs').length,0);
});
test('new results automatically prepare keywords then save each exact cluster name; saved reopen does not',async()=>{
 const h=harness();h.graph._autoInterpretation=true;const s=h.controller.select(h.graph);await s.loading;
 assert.deepEqual(h.requests.filter(r=>r.path==='interpretations/jobs').map(r=>r.input.operation),['keywords','description','description']);
 assert.equal(Object.keys(h.graph.projectClusterNames).length,2);assert.equal(h.graph._autoInterpretation,undefined);
 h.controller.clear();h.controller.select(h.graph);assert.equal(h.requests.filter(r=>r.path==='interpretations/jobs').length,3);
 const saved=harness();await saved.controller.select(saved.graph).loading;assert.equal(saved.requests.filter(r=>r.path==='interpretations/jobs').length,0);
});
test('automatic naming has a visible batch bound and a subsequent action completes remaining groups',async()=>{
 const h=harness({clusters:3,limit:2});h.graph._autoInterpretation=true;const s=h.controller.select(h.graph);await s.loading;
 assert.equal(Object.keys(h.graph.projectClusterNames).length,2);assert.match(s.status,/1 groups still need names/);
 await h.controller.run(h.graph);assert.equal(Object.keys(h.graph.projectClusterNames).length,3);
 assert.equal(h.requests.filter(r=>r.input?.operation==='keywords').length,1);
});
test('one model failure retains other completed names and exposes retry status',async()=>{
 const h=harness({failCluster:'1'});const s=h.controller.select(h.graph);await s.loading;await h.controller.run(h.graph);
 assert.equal(h.graph.projectClusterNames['1'],undefined);assert.equal(h.graph.projectClusterNames['2'].heading,'Suggested 2');assert.match(s.error,/Group 1: Model failure/);assert.equal(s.busy,false);
});

test('describing one selected cluster reuses exact saved keywords and leaves other clusters untouched',async()=>{
 const h=harness({clusters:3});const s=h.controller.select(h.graph);await s.loading;
 await h.controller.run(h.graph,'2');
 assert.deepEqual(h.requests.filter(r=>r.path==='interpretations/jobs').map(r=>[r.input.operation,r.input.cluster]),[['keywords',undefined],['description','2']]);
 assert.deepEqual(Object.keys(h.graph.projectClusterNames),['2']);
 await h.controller.run(h.graph,'3');
 assert.equal(h.requests.filter(r=>r.input?.operation==='keywords').length,1);
 assert.deepEqual(Object.keys(h.graph.projectClusterNames),['2','3']);
 const before=h.requests.filter(r=>r.path==='interpretations/jobs').length;await h.controller.run(h.graph,'2');assert.equal(h.requests.filter(r=>r.path==='interpretations/jobs').length,before);
});

test('an unknown cluster cannot start keyword or description work',async()=>{
 const h=harness();const s=h.controller.select(h.graph);await s.loading;await h.controller.run(h.graph,'99');
 assert.match(s.error,/not part of the selected saved grouping/);assert.equal(h.requests.filter(r=>r.path==='interpretations/jobs').length,0);
});
test('wrong retained grouping bindings are rejected before displaying a cached name',async()=>{
 const h=harness({cached:true});h.values.get('cached').binding.selectionChecksum='wrong';const s=h.controller.select(h.graph);await s.loading;
 assert.match(s.error,/exact map/);assert.deepEqual(h.graph.projectClusterNames,{});
});
test('switching maps during preflight cannot start automatic work for the old map',async()=>{
 let release,active=graph(),writes=0;const old=active;old._autoInterpretation=true;
 const controller=createInterpretations({currentGraph:()=>active,canCompute:()=>true,api:async(project,path)=>{if(path==='interpretations/preflight')return new Promise(r=>{release=r;});writes++;throw Error('Unexpected write');}});
 const s=controller.select(old);active={...graph(),_resultId:'another'};
 release({supported:true,target:interpretationTarget(old),selectionChecksum:'x',clusters:[],descriptions:{},modelConfigured:{keywords:true,description:true}});await s.loading;assert.equal(writes,0);assert.deepEqual(old.projectClusterNames,{});
});

test('a stale polling task cancels only its owned subscription even when the next graph has no naming support',async()=>{
 let release,active=graph(),requests=[],repaints=0;
 const old=active,target=interpretationTarget(old),controller=createInterpretations({currentGraph:()=>active,canCompute:()=>true,changed:()=>{repaints++;},key:()=> 'one',pause:()=>new Promise(resolve=>{release=resolve;}),api:async(project,path,method,input)=>{
  requests.push(path);if(path==='interpretations/preflight')return {supported:true,target,selectionChecksum:'x',clusters:[{id:'1'}],descriptions:{},modelConfigured:{keywords:true,description:true}};
  if(path==='interpretations/jobs')return {id:'owned-job',status:'queued'};
  if(path==='jobs/owned-job/cancel')return {status:'cancelled'};
  throw Error('Unexpected stale request: '+path);
 }});
 await controller.select(old).loading;const run=controller.run(old);while(!release)await new Promise(r=>setImmediate(r));
 active={};controller.select(active);const before=repaints;release();await run;
 assert.equal(requests.filter(p=>p==='jobs/owned-job/cancel').length,1);assert.equal(repaints,before);
 assert.equal(requests.filter(p=>p==='interpretations/jobs').length,1);assert.deepEqual(old.projectClusterNames,{});
});

test('a successful connection retry clears the old error for viewers without submitting work',async()=>{
 const visible=graph();let attempts=0;const controller=createInterpretations({currentGraph:()=>visible,canCompute:()=>false,api:async(project,path)=>{
  assert.equal(path,'interpretations/preflight');if(++attempts===1)throw Error('Temporarily unavailable');
  return {supported:true,target:interpretationTarget(visible),selectionChecksum:'x',clusters:[],descriptions:{},modelConfigured:{keywords:false,description:false}};
 }});
 const s=controller.select(visible);await s.loading;assert.match(s.error,/Temporarily unavailable/);
 controller.clear();await controller.select(visible).loading;assert.equal(s.error,'');assert.equal(attempts,2);
});

test('saved naming results reopen the exact original run and select their own cluster',async()=>{
 let current=null,selected=null,page=null;const target=interpretationTarget(graph()),record={id:'name',operation:'description',cluster:'2',binding:{target,source:{}}};
 const win={BIBLIOMAP:{api:async()=>record},ATLAS_PROJECTS:{activeProject:()=>({id:'project'})},ATLAS_STUDY:{openResult:async(id,view)=>{assert.equal(id,target.resultId);assert.equal(view.run,1);assert.equal(view.layer,2);current=graph();},go:p=>{page=p;}},atlasSharedCanvas:{graph:()=>current,inspectNamedCluster:c=>{selected=c;}}};
 await openInterpretationResult(win,'name');assert.equal(selected,'2');assert.equal(page,'results');
 win.ATLAS_STUDY.openResult=async()=>{current={...graph(),_studyView:{...target,run:0}};};selected=null;
 await assert.rejects(openInterpretationResult(win,'name'),/selection changed/);assert.equal(selected,null);
});
