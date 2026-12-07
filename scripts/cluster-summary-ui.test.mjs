import test from 'node:test';
import assert from 'node:assert/strict';
import {installInterpretations,interpretationTarget} from '../public/conservative-atlas/project-interpretation.js';

const element=tag=>({tag,textContent:'',children:[],attributes:{},append(...items){this.children.push(...items);},setAttribute(name,value){this.attributes[name]=value;}});
const descendants=node=>[node,...(node.children||[]).flatMap(descendants)];

async function setup({cached=false,viewer=false,waitForCache=false,readDescription=null}={}){
 const graph={_projectId:'project',_resultId:'retained-map',nodes:[{id:'W1',cluster:1},{id:'W2',cluster:2}]},target=interpretationTarget(graph),requests=[];
 const value={status:'shared-theme',heading:'Earlier AI heading',summary:{text:'These studies examine whether leadership training changes workplace behavior and how those changes are measured. They compare participant ratings with assessments made after training.',evidence:[{id:'W1',field:'title',quote:'Leadership training'}]},packet:{coverage:{members:12,withText:8,sampled:6,sampledAbstracts:4,withAbstract:5},documents:[{id:'W1',title:'Leadership training review'}]}};
 const saved={id:'saved-description',operation:'description',cluster:'1',binding:{target,selectionChecksum:'exact-selection'},value};
 const preflight={supported:true,target,selectionChecksum:'exact-selection',clusters:[{id:'1'},{id:'2'}],keywordsResultId:'keywords',descriptions:cached?{'1':{resultId:saved.id}}:{},modelConfigured:{keywords:true,description:true}};
 const win={BIBLIOMAP:{active:true,canCompute:!viewer,api:async(path,method,input)=>{requests.push({path,method,input});if(path.endsWith('/preflight'))return preflight;if(path.endsWith('/interpretations/jobs'))return {id:'job',status:'succeeded',resultId:saved.id};if(path.endsWith('/'+saved.id))return readDescription?readDescription(saved):saved;throw Error('Unexpected route '+path);}},ATLAS_PROJECTS:{activeProject:()=>({id:'project'})},ATLAS_CLUSTER_TAGS:{label:()=> 'C1 · Training / Evaluation'},atlasSharedCanvas:{graph:()=>graph},addEventListener(){}};
 installInterpretations(win);const state=win.ATLAS_PROJECT_NAMES.controller.select(graph);if(waitForCache)await new Promise(resolve=>setImmediate(resolve));else await state.loading;
 return {win,graph,requests,value,state};
}

test('a tagged cluster shows its saved summary immediately while supporting evidence stays expandable',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:element};
 try{
  const h=await setup({cached:true,viewer:true}),parent=element('div');let inspected;
  assert.equal(h.win.ATLAS_PROJECT_NAMES.mount(parent,h.graph,1,id=>{inspected=id;}),true);
  const section=parent.children[0],all=descendants(section);assert.equal(section.tag,'section');assert.equal(section.attributes['aria-label'],'Cluster 1 summary');
  assert(section.children.some(n=>n.tag==='p'&&n.textContent===h.value.summary.text),'the summary is visible without expanding a disclosure');
  assert(!section.children.some(n=>n.textContent==='Earlier AI heading'),'the official tag label stays separate from older AI headings');
  assert.deepEqual(section.children.map(n=>n.tag),['p','details'],'a supported summary shows only its prose and one closed evidence disclosure');
  assert(!all.some(n=>n.tag==='h3'||n.textContent.startsWith('Saved interpretation only.')||n.textContent.startsWith('AI suggestion from')));
  const evidence=section.children[1];assert.equal(evidence.children[0].textContent,'Evidence & Details');assert(!evidence.open);
  assert.equal(all.filter(n=>n.tag==='details').length,1,'supporting claims need no additional nested disclosures');
  assert(descendants(evidence).some(n=>n.textContent==='8 of 12 member works have text · 6 member titles considered · 4 abstracts considered · 5 of 12 have abstracts.'));
  await all.find(n=>n.tag==='button'&&n.textContent==='Leadership training review').onclick();assert.equal(inspected,'W1');
  assert.equal(h.requests.filter(r=>r.path.endsWith('/jobs')).length,0,'opening a saved summary never reruns inference');
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('limited or mixed evidence stays explicit while exceptions and quotations remain in Details',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:element};
 try{
  const h=await setup({cached:true,viewer:true});h.value.status='limited-evidence';h.value.evidenceWarnings=['One candidate concept was not supported.'];h.value.packet.limitations=['Titles and available abstracts only.'];h.value.exceptions=[{text:'Some studies use short-term participant ratings.',evidence:[{id:'W1',field:'title',quote:'Leadership training'}]}];
  const parent=element('div');h.win.ATLAS_PROJECT_NAMES.mount(parent,h.graph,1);const section=parent.children[0],evidence=section.children.at(-1);
  assert.equal(section.children[0].textContent,h.value.summary.text);assert.equal(section.children[1].textContent,'Limited text evidence; this description is provisional.');
  assert(descendants(evidence).some(n=>n.textContent==='Exception'));assert(descendants(evidence).some(n=>n.textContent===h.value.exceptions[0].text));
  assert(descendants(evidence).some(n=>n.tag==='blockquote'&&n.textContent==='Leadership training'));assert(descendants(evidence).some(n=>n.textContent===h.value.evidenceWarnings[0]));assert(descendants(evidence).some(n=>n.textContent===h.value.packet.limitations[0]));
  h.value.status='mixed-themes';const mixed=element('div');h.win.ATLAS_PROJECT_NAMES.mount(mixed,h.graph,1);assert.equal(mixed.children[0].children[1].textContent,'Several related themes are represented.');
  h.value.status='insufficient-evidence';h.value.summary=null;const missing=element('div');h.win.ATLAS_PROJECT_NAMES.mount(missing,h.graph,1);assert.equal(missing.children[0].children[0].textContent,'The saved text does not establish a shared theme.');
  assert.equal(h.requests.filter(r=>r.path.endsWith('/jobs')).length,0);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('saved summary prose is rendered literally, never converted into HTML',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:element};
 try{const h=await setup({cached:true,viewer:true});h.value.summary.text='<script>untrusted article text</script>';const parent=element('div');h.win.ATLAS_PROJECT_NAMES.mount(parent,h.graph,1);assert.equal(parent.children[0].children[0].textContent,h.value.summary.text);assert(!descendants(parent).some(n=>n.tag==='script'));}
 finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('loading or failed retained summaries never offer replacement inference and can be retried read-only',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:element};let release;
 try{
  let fail=true;const h=await setup({cached:true,waitForCache:true,readDescription:saved=>fail?new Promise((resolve,reject)=>{release=()=>reject(Error('Saved summary temporarily unavailable'));}):saved});
  const pending=element('div');h.win.ATLAS_PROJECT_NAMES.mount(pending,h.graph,1);assert(descendants(pending).some(n=>n.textContent==='Loading saved summary…'));assert(!descendants(pending).some(n=>n.textContent==='Describe this cluster'));
  await h.win.ATLAS_PROJECT_NAMES.controller.run(h.graph,'1');assert.equal(h.requests.filter(r=>r.path.endsWith('/jobs')).length,0);
  release();await h.state.loading;const failed=element('div');h.win.ATLAS_PROJECT_NAMES.mount(failed,h.graph,1);assert(!descendants(failed).some(n=>n.textContent==='No summary has been saved for this cluster yet.'));assert(!descendants(failed).some(n=>n.textContent==='Describe this cluster'));
  await h.win.ATLAS_PROJECT_NAMES.controller.run(h.graph,'1');assert.equal(h.requests.filter(r=>r.path.endsWith('/jobs')).length,0);
  const refreshed=element('div');h.win.ATLAS_PROJECT_NAMES.mount(refreshed,h.graph,1);assert(descendants(refreshed).some(n=>n.textContent==='The saved summary could not be loaded.'));
  fail=false;await descendants(refreshed).find(n=>n.textContent==='Retry saved summary').onclick();assert.equal(h.graph.projectClusterNames['1'].summary.text,h.value.summary.text);assert.equal(h.requests.filter(r=>r.path.endsWith('/jobs')).length,0);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('an empty summary has an exact-cluster action; viewers and unlinked groups cannot start inference',async()=>{
 const previous=globalThis.document;globalThis.document={createElement:element};
 try{
  const h=await setup(),parent=element('div');h.win.ATLAS_PROJECT_NAMES.mount(parent,h.graph,1);
  const button=descendants(parent).find(n=>n.tag==='button'&&n.textContent==='Describe this cluster');assert(button);assert.equal(button.disabled,false);await button.onclick();
  assert.deepEqual(h.requests.filter(r=>r.path.endsWith('/interpretations/jobs')).map(r=>[r.input.operation,r.input.cluster]),[['description','1']]);
  assert.deepEqual(Object.keys(h.graph.projectClusterNames),['1']);
  const viewer=await setup({viewer:true}),readOnly=element('div');viewer.win.ATLAS_PROJECT_NAMES.mount(readOnly,viewer.graph,1);assert.equal(descendants(readOnly).filter(n=>n.tag==='button').length,0);assert(descendants(readOnly).some(n=>n.textContent==='A project editor can add a description.'));
  h.graph.nodes.push({id:'W3',cluster:0});assert.equal(h.win.ATLAS_PROJECT_NAMES.mount(element('div'),h.graph,0),false);assert.equal(h.win.ATLAS_PROJECT_NAMES.mount(element('div'),h.graph,'all'),false);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
