import test from 'node:test';
import assert from 'node:assert/strict';
import {createInterpretations,interpretationTarget,installInterpretations} from '../public/conservative-atlas/project-interpretation.js';
import {readFileSync} from 'node:fs';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const graph=()=>({_projectId:'project',_studyView:{resultId:'retained-result',step:'groups',run:2,layer:1}});
const preflight=target=>({supported:true,target,selectionChecksum:'exact-checksum',clusters:[{id:'1'}],descriptions:{},modelConfigured:{keywords:true,description:true}});

test('leaving for an unsupported graph cancels the exact queued naming subscription and starts no further model work',async()=>{
 const original=graph(),waiting=deferred(),admitted=deferred(),requests=[];let active=original;
 const controller=createInterpretations({currentGraph:()=>active,canCompute:()=>true,key:()=> 'owned-key',pause:()=>waiting.promise,api:async(project,route,method,input)=>{
  requests.push({project,route,method,input});if(route==='interpretations/preflight')return preflight(interpretationTarget(original));
  if(route==='interpretations/jobs'){admitted.resolve();return {id:'exact-owned-subscription',status:'queued'};}
  if(route==='jobs/exact-owned-subscription/cancel')return {status:'cancelled'};
  throw Error('Unexpected route '+route);
 }});
 const state=controller.select(original);await state.loading;const running=controller.run(original);await admitted.promise;active={};controller.select(active);waiting.resolve();await running;
 assert(requests.some(row=>row.route==='jobs/exact-owned-subscription/cancel'),'A stale queue must keep its owned cancellation handle until cancellation is attempted');
 assert.equal(requests.filter(row=>row.route==='interpretations/jobs').length,1);assert.deepEqual(original.projectClusterNames,{});assert.equal(state.busy,false);
});

test('a successful connection retry clears its previous error for a read-only user',async()=>{
 const active=graph();let attempts=0;const controller=createInterpretations({currentGraph:()=>active,canCompute:()=>false,api:async()=>{if(++attempts===1)throw Error('Temporary connection failure');return preflight(interpretationTarget(active));}});
 const state=controller.select(active);await state.loading;assert.match(state.error,/Temporary/);controller.clear();state.preflight=null;await controller.select(active).loading;
 assert.equal(state.error,'');assert.equal(state.status,'Saved cluster names are ready.');
});

test('a job admitted after a map switch is cancelled without reading or repainting its result',async()=>{
 const original=graph(),queued=deferred(),admitted=deferred(),requests=[],repaints=[];let active=original;
 const controller=createInterpretations({currentGraph:()=>active,canCompute:()=>true,key:()=> 'key',changed:value=>repaints.push(value),api:async(project,route)=>{requests.push(route);if(route==='interpretations/preflight')return preflight(interpretationTarget(original));if(route==='interpretations/jobs'){admitted.resolve();return queued.promise;}if(route==='jobs/late-subscription/cancel')return {status:'cancelled'};throw Error(route);}});
 const state=controller.select(original);await state.loading;const running=controller.run(original);await admitted.promise;active={};const count=repaints.length;queued.resolve({id:'late-subscription',status:'queued'});await running;
 assert(requests.includes('jobs/late-subscription/cancel'));assert.equal(repaints.length,count);assert.deepEqual(original.projectClusterNames,{});
});

test('late cached descriptions cannot populate or repaint a map after another map is selected',async()=>{
 const original=graph(),cached=deferred(),reading=deferred(),repaints=[];let active=original;
 const controller=createInterpretations({currentGraph:()=>active,canCompute:()=>false,changed:value=>repaints.push(value),api:async(project,route)=>{if(route==='interpretations/preflight')return {...preflight(interpretationTarget(original)),descriptions:{'1':{resultId:'cached-description'}}};if(route==='interpretations/cached-description'){reading.resolve();return cached.promise;}throw Error(route);}});
 const state=controller.select(original);await reading.promise;active={};const count=repaints.length;cached.resolve({id:'cached-description',operation:'description',cluster:'1',binding:{target:interpretationTarget(original),selectionChecksum:'exact-checksum'},value:{heading:'Never display on another map',status:'shared-theme'}});await state.loading;
 assert.deepEqual(original.projectClusterNames,{});assert.equal(repaints.length,count);
});

test('actual naming status and controls stay beside the map across shell help refreshes',async()=>{
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.parentElement=null;this.textContent='';}
  append(...items){for(const item of items){item.remove?.();this.children.push(item);item.parentElement=this;}}
  replaceChildren(...items){for(const child of this.children)child.parentElement=null;this.children=[];this.append(...items);}
  setAttribute(key,value){this.attributes[key]=value;}
  addEventListener(){}
  remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}}
  querySelectorAll(selector){
   const direct=selector.startsWith(':scope > ');if(direct)selector=selector.slice(':scope > '.length);
   const match=element=>{
    const tag=/^[a-z]+/.exec(selector)?.[0];if(tag&&element.tagName!==tag.toUpperCase())return false;
    for(const [,name]of selector.matchAll(/\.([\w-]+)/g))if(!(element.className||'').split(/\s+/).includes(name))return false;
    for(const [,id]of selector.matchAll(/:not\(#([\w-]+)\)/g))if(element.id===id)return false;
    for(const [,name]of selector.matchAll(/:not\(\[data-([\w-]+)\]\)/g)){const key=name.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());if(Object.hasOwn(element.dataset,key))return false;}
    return true;
   };
   return this.children.flatMap(child=>[...(match(child)?[child]:[]),...(!direct?child.querySelectorAll(selector):[])]);
  }
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 }
 const previous=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const current=graph(),win={BIBLIOMAP:{active:true,canCompute:true,api:async()=>preflight(interpretationTarget(current))},ATLAS_PROJECTS:{activeProject:()=>({id:'project'})},atlasSharedCanvas:{graph:()=>current},addEventListener(){}};
  installInterpretations(win);
  const cluster=new Element('section'),help=new Element('section'),host=new Element('p'),explanation=new Element('p');
  host.className=explanation.className='cluster-help';explanation.textContent='Ordinary grouping help';cluster.append(host,explanation);
  win.ATLAS_PROJECT_NAMES.status(host,current);await win.ATLAS_PROJECT_NAMES.controller.select(current).loading;win.ATLAS_PROJECT_NAMES.status(host,current);
  let filterOpened=false;win.ATLAS_CLUSTER_TAGS={supported:()=>true,capture:()=>({tags:[]}),openFilter:g=>{assert.equal(g,current);filterOpened=true;}};
  const tagShortcut=readFileSync(new URL('../public/conservative-atlas/app.js',import.meta.url),'utf8').split(/\r?\n/).find(line=>line.includes("tagAction=text('button','Filter by tags'"));assert(tagShortcut);
  new Function('window','graph','text','panel',tagShortcut)(win,current,(tag,text='',className='')=>Object.assign(new Element(tag),{textContent:text,className}),cluster);
  const tagButton=cluster.children.find(child=>child.className?.includes('cluster-tag-filter-button'));assert(tagButton);
  assert.equal(host.dataset.projectNaming,'true');assert.equal(host.attributes.role,'status');assert(host.children.some(child=>child.tagName==='BUTTON'&&child.textContent==='Name clusters'));
  const shell=readFileSync(new URL('../public/conservative-atlas/workspace-shell.js',import.meta.url),'utf8'),start=shell.indexOf('  if (cluster) {',shell.indexOf(' function refresh()')),end=shell.indexOf("  if (byId('shellFoundationsAction'))",start);
  assert(start>=0&&end>start);const move=(element,parent)=>parent.append(element),byId=id=>[...cluster.querySelectorAll('*'),...help.querySelectorAll('*')].find(element=>element.id===id)||null;
  const refresh=new Function('cluster','help','byId','create','move','inspect','foundations',shell.slice(start,end));
  for(let iteration=0;iteration<2;iteration++){
   refresh(cluster,help,byId,(tag,text='',className='')=>Object.assign(new Element(tag),{textContent:text,className}),move,new Element('div'),new Element('div'));
   assert.equal(host.parentElement,cluster);assert.equal(host.children.find(child=>child.tagName==='BUTTON').textContent,'Name clusters');assert.equal(explanation.parentElement?.id,'shellClusterInfo');
   assert.equal(help.querySelectorAll('p').includes(host),false);
   assert.equal(tagButton.parentElement,cluster,'shell refresh must not move the tag shortcut into shared foundations');assert.equal(tagButton.textContent,'Filter by tags');
  }
  tagButton.onclick();assert.equal(filterOpened,true);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
