import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');
function production(name){const lines=source.split(/\r?\n/),start=lines.findIndex(line=>new RegExp('^\\s*(?:async )?function '+name+'\\(').test(line));assert(start>=0);for(let end=start;end<lines.length;end++){const candidate=lines.slice(start,end+1).join('\n');try{new vm.Script(candidate);return candidate;}catch{}}assert.fail(name);}
function fixture(){
 const graph={_backend:'independent-bnr-unified',_projectId:'project',_resultId:'shared-result',_studyView:{resultId:'shared-result',step:'fit',run:1,layer:0}},retained={id:'legacy-result',backend:'native',settings:{method:'cocitation'},graph:{legacy:true}},calls=[],context={project:{id:'project'},packet:retained,readOnly:true,window:{atlasSharedCanvas:{graph:()=>graph}},permissions(){context.permissionRefreshes++;},permissionRefreshes:0,setChip:(...args)=>calls.push(['chip',...args]),message:value=>calls.push(['message',value]),chipBody:{querySelector:()=>({remove:()=>calls.push(['remove-date'])})}};
 vm.createContext(context);vm.runInContext(production('studyResultOpened'),context);return {graph,retained,calls,context,next:()=>({id:'shared-result',projectId:'project',backend:'independent-bnr-unified',graph:structuredClone(graph)})};
}
test('shared result status follows the exact installed graph without adopting its packet or changing historical read-only state',()=>{
 const h=fixture();assert.equal(h.context.studyResultOpened(h.next()),true);assert.equal(h.context.permissionRefreshes,1);assert.deepEqual(h.calls,[['chip','Saved shared-engine result','succeeded'],['remove-date'],['message','']]);assert.equal(h.context.packet,h.retained);assert.equal(h.context.readOnly,true);assert.deepEqual(h.retained.graph,{legacy:true});
});
test('stale project, result, step and run installs cannot relabel the current canvas',()=>{
 for(const mutate of [h=>h.context.project.id='elsewhere',h=>h.graph._projectId='elsewhere',h=>h.graph._resultId='other',h=>h.graph._studyView.step='other',h=>h.graph._studyView.run=2,h=>h.graph._backend='native',h=>h.graph._studyView=null]){
  const h=fixture(),next=h.next();mutate(h);assert.equal(h.context.studyResultOpened(next),false);assert.deepEqual(h.calls,[]);
 }
});
test('legacy recompute, coupling and model changes inspect the actual shared canvas before any old packet or read-only shortcut',async()=>{
 for(const overrides of [{},{method:'coupling'},{networkModel:'hypergraph'},{resolution:.1}])for(const readOnly of [false,true]){
  const h=fixture();h.context.readOnly=readOnly;Object.assign(h.context,{api:()=>assert.fail('No old-packet computation is allowed'),evidenceId:'evidence'});vm.runInContext(production('rebuild'),h.context);await h.context.rebuild(overrides,true);assert.deepEqual(h.calls,[['message','Use Adjust analysis to change this saved shared-engine result. To start a separate native analysis, explicitly choose its evidence and corpus filter.']]);assert.equal(h.context.packet,h.retained);assert.equal(h.context.readOnly,readOnly);
 }
});
test('explicit separate-native selection bypasses only the shared guard and preserves the existing historical read-only guard',async()=>{
 const h=fixture();h.context.evidenceId='evidence';vm.runInContext(production('rebuild'),h.context);await h.context.rebuild({explicitNativeSelection:true});assert.deepEqual(h.calls,[]);assert.equal(h.context.packet,h.retained);assert.equal(h.context.readOnly,true);
});

test('actual installed shared canvas locks legacy controls while permitting exact naming and an explicit new native analysis',()=>{
 for(const role of ['owner','editor','viewer']){
  const h=fixture(),input={dataset:{}},nativeInput={dataset:{allowImportedNative:'true'}},model={dataset:{}},network={dataset:{}},recompute={dataset:{}},nativeButton={dataset:{allowImportedNative:'true'}},namesButton={dataset:{allowImportedNative:'true'}},rename={dataset:{}},buttons=[recompute,nativeButton,namesButton,rename],local=new Set([recompute,nativeButton,namesButton]);
  Object.assign(h.context,{project:{id:'project',role},remote:{},controls:{contains:node=>local.has(node),querySelectorAll:()=>[input,nativeInput]},document:{querySelectorAll:()=>buttons,getElementById:id=>id==='clusteringMethod'?model:network},sharing:{},nativeImport:{},skillConnect:{},skillDisconnect:{},connectingSkill:false,skillGrants:new Map()});
  vm.runInContext(production('permissions'),h.context);h.context.permissions();
  assert.equal(h.context.remote.canCompute,role!=='viewer');assert.equal(recompute.disabled,true);assert.equal(input.disabled,true);assert.equal(model.disabled,true);assert.equal(network.disabled,true);
  for(const allowed of [nativeInput,nativeButton,namesButton,rename])assert.equal(allowed.disabled,role==='viewer');
  assert.equal(h.context.nativeImport.hidden,false);assert.equal(h.context.packet,h.retained);
  let timelineReady;h.context.window.addEventListener=(name,handler)=>{assert.equal(name,'bibliomap:time-ready');timelineReady=handler;};h.context.saveWorkspace=()=>{};
  vm.runInContext(source.split(/\r?\n/).find(line=>line.includes("window.addEventListener('bibliomap:time-ready'")),h.context);timelineReady();assert.equal(recompute.disabled,true);assert.equal(namesButton.disabled,role==='viewer');
  // Returning to a genuinely native result restores its existing editor controls.
  h.graph._backend='native';h.context.permissions();assert.equal(recompute.disabled,role==='viewer');assert.equal(input.disabled,role==='viewer');assert.equal(h.context.nativeImport.hidden,true);
 }
});

function events(){
 const callbacks={},timers=[],network={addEventListener:(name,handler)=>{callbacks['network:'+name]=handler;}},context={document:{addEventListener:(name,handler)=>{callbacks['document:'+name]=handler;},getElementById:id=>{assert.equal(id,'network');return network;}},controls:{contains:()=>false},panel:{contains:()=>false},clearTimeout(){},setTimeout:handler=>{timers.push(handler);return timers.length;},saveTimer:null,saveWorkspace:()=>{context.saved++;},saved:0};
 vm.createContext(context);vm.runInContext(source.slice(source.indexOf(' const studyShellEvent='),source.indexOf("\n window.addEventListener('atlas:project-evidence-changed'")),context);
 return {context,callbacks,timers,target:selector=>({closest:query=>query.split(',').includes(selector)?{}:null}),flush:()=>{while(timers.length)timers.shift()();}};
}
test('draft edits, drawer controls, source dialogs, sidebar and top-menu navigation never autosave a legacy canvas',()=>{
 for(const selector of ['.study-content','.study-drawer','.study-sidebar','.study-topbar','.study-observation','.study-list-popup'])for(const kind of ['change','click']){const h=events();h.callbacks['document:'+kind]({target:h.target(selector)});h.flush();assert.equal(h.context.saved,0,selector+' '+kind);}
});
test('real canvas filters, network zoom and pointer edits retain their existing autosave behavior',()=>{
 for(const kind of ['document:change','document:click','network:wheel','network:pointerup']){const h=events();h.callbacks[kind]({target:h.target('.canvas-filter')});h.flush();assert.equal(h.context.saved,1,kind);}
 for(const selector of ['#historyNetwork','.network-stage'])for(const kind of ['document:wheel','document:pointerup']){const h=events();h.callbacks[kind]({target:h.target(selector)});h.flush();assert.equal(h.context.saved,1,selector+' '+kind);}
});

test('embedded article controls retain display autosave only for the current owned map, excluding library navigation',()=>{
 for(const [owner,current,expected]of [['project',true,1],['other',true,0],['project',false,0]])for(const kind of ['change','click']){
  const h=events();h.context.project={id:'project'};h.context.window={atlasSharedCanvas:{graph:()=>({_projectId:owner})},ATLAS_LIBRARY:{searchCurrent:()=>current}};
  const target={closest:selector=>selector.includes('.study-sidebar')||selector==='#studyLibraryClusters #searchPanel'?{}:null};h.callbacks['document:'+kind]({target});h.flush();assert.equal(h.context.saved,expected,owner+' '+current+' '+kind);
 }
});
