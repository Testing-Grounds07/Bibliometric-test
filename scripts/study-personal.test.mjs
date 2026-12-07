import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {PERSONAL_METHODS,personalDetail,personalRead,personalPreview} from '../public/conservative-atlas/study-personal.js';

const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8');
const legacy=readFileSync(new URL('../public/conservative-atlas/workspace-projects.js',import.meta.url),'utf8');
const projectId='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',searchId='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
function production(name,body=source){
 const lines=body.split(/\r?\n/),start=lines.findIndex(line=>new RegExp('^(?:async )?function '+name+'\\(').test(line.trimStart()));
 assert(start>=0,name);
 for(let end=start;end<lines.length;end++){const candidate=lines.slice(start,end+1).join('\n');try{new vm.Script(candidate);return candidate;}catch(error){if(!(error instanceof SyntaxError))throw error;}}
 assert.fail('Incomplete function '+name);
}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
class Element{
 constructor(text=''){this.textContent=text;this.children=[];this.hidden=false;this.open=false;this.disabled=false;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 close(){this.open=false;}
 showModal(){this.open=true;}
 setAttribute(){}
}
function harness(graph={}){
 const state={project:{id:projectId},generation:1,selection:0,navigationGeneration:4,page:'history',detail:{old:true},evidenceChoice:searchId};
 let active=state.project,packet={projectId};const classes=new Set(),elements=new Map(),revealed=[],tools=[],messages=[],moves=[],listeners=new Map();
 for(const id of ['semanticControls','collaborationControls','historySettings','evidence-workspace','projectReferenceControls','projectSaveFinding','projectSearchHistory'])elements.set(id,Object.assign(new Element(),{id}));
 const context={state,remote:undefined,client:null,PERSONAL_METHODS,personalDetail,personalPreview,personalRead,
  body:{classList:{contains:value=>classes.has(value),remove:value=>classes.delete(value)}},
  projects:{activeCorpus:()=>packet,activeProject:()=>active,studyState:()=>({})},
  currentProject:()=>active,context:()=>({project:state.project?.id,generation:state.generation}),
  guard(ctx){if(active?.id!==ctx.project||ctx.generation!==state.generation)throw Error('The selected project changed.');},
  document:{getElementById:id=>elements.get(id),querySelector:()=>null},
  window:{atlasSharedCanvas:{graph:()=>graph},ATLAS_USABILITY:{reveal:node=>revealed.push(node.id)},ATLAS_EVIDENCE:{showCouplingControls:()=>tools.push('coupling-controls')},addEventListener:(name,handler)=>listeners.set(name,handler)},
  tool:id=>tools.push(id),message:text=>messages.push(text),go:id=>moves.push(id),
  node:(_tag,text)=>new Element(text),button:(label,callback)=>Object.assign(new Element(label),{callback}),
  drawer:new Element(),inspector:new Element(),inspection:new Element(),inspect(){},table:rows=>new Element(rows[0]?.id||''),resultLabel:new Element(),resultTabs:new Element(),adjust:new Element(),saveFindingControl:new Element(),eyebrow:new Element(),
  views:new Map(['overview','papers','history','analyze','results'].map(id=>[id,new Element()])),
  renderOverview(){},renderPapers(){},renderHistory(){},renderChooser(){}};
 vm.createContext(context);
 const load=name=>vm.runInContext(production(name),context);
 load('personalReady');load('personalControls');
 return {state,context,elements,revealed,tools,messages,moves,listeners,classes,load,
  setActive:value=>{active=value;},setPacket:value=>{packet=value;},
  register(name){const line=source.split(/\r?\n/).find(value=>value.startsWith("window.addEventListener('"+name+"'"));assert(line);vm.runInContext(line,context);return listeners.get(name);}};
}

test('personal projection retains stored searches/maps without inventing results or editor identity',()=>{
 const raw={project:{id:projectId,name:'Existing'},searches:[{id:searchId,name:'Old search',result_count:17,query:{query:'leadership',retrieved:13},created_at:'2026-10-24'}],analyses:[{id:'saved',parameters:{workspaceVersion:1},findings:'Kept'},{id:'older',parameters:{}}]};
 const before=structuredClone(raw),detail=personalDetail(raw);assert.equal(detail.project.role,undefined);assert.deepEqual(detail.results,[]);assert.equal(detail.evidence[0].retrieved,13);assert.equal(detail.findings.length,1);assert.equal(detail.findings[0].id,'saved');assert.deepEqual(raw,before);assert.throws(()=>personalDetail({...raw,searches:null}),/incomplete/);
});
test('personal reads use only existing read routes and propagate server failures',async()=>{
 const calls=[];await personalRead('/projects/'+projectId,async(url,options)=>{calls.push({url,options});return new Response('{}');});assert.equal(calls[0].url,'/conservative-atlas/workspace-api/projects/'+projectId);assert.equal(calls[0].options.method,undefined);assert.equal(calls[0].options.cache,'no-store');
 for(const route of ['/search','/engine/jobs','/projects/'+projectId+'/research','//example.com'])await assert.rejects(personalRead(route,()=>{throw Error('Must not fetch');}),/existing saved/);
 await assert.rejects(personalRead('/searches/'+searchId,async()=>new Response('{"error":"Unavailable"}',{status:503})),/Unavailable/);
});
test('preview preserves exact ten-record limit and full-export identity while rejecting another project',()=>{
 const record={id:searchId,project_id:projectId,result_snapshot:{examples:Array.from({length:10},(_,i)=>({id:'W'+i})),retrieved:200,total:900,exhausted:false}},preview=personalPreview(record,projectId);assert.equal(preview.records.length,10);assert.equal(preview.retrieved,200);assert.equal(preview.partial,true);assert.equal(preview.exportUrl,'/conservative-atlas/workspace-api/searches/'+searchId+'/export');assert.throws(()=>personalPreview(record,'other'),/different project/);
});
for(const [name,graph,target] of [['co-citation',{},'projectReferenceControls'],['coupling',{canvasKind:'coupling'},'evidence-workspace'],['semantic',{semantic:{kind:'topics'}},'semanticControls'],['collaboration',{collaboration:{kind:'author'}},'collaborationControls'],['history',{historiography:{settings:{}}},'historySettings']]){
 test('personal Adjust reveals exact '+name+' controls without execution',()=>{const h=harness(graph);h.load('personalAdjust');h.context.personalAdjust();assert.deepEqual(h.revealed,[target]);assert.equal(h.tools[0],'analysis');assert.equal(h.tools.includes('coupling-controls'),name==='coupling');});
}
for(const graph of [{temporalSelection:{}},{trial:{}},{collaboration:{ego:{seedId:'W1'}}}])test('personal Adjust scopes focused views without offering another method',()=>{const h=harness(graph);h.load('personalAdjust');h.context.personalAdjust();assert.deepEqual(h.revealed,[]);assert.match(h.messages.at(-1),/full parent/);});
test('personal controls remain disabled during loading and for another project canvas',()=>{const h=harness();h.context.personalControls();assert.equal(h.context.adjust.disabled,false);h.state.openingProject=true;h.context.personalControls();assert.equal(h.context.adjust.disabled,true);h.state.openingProject=false;h.setPacket({projectId:'other'});h.context.personalControls();assert.equal(h.context.saveFindingControl.disabled,true);});
test('personal Save reveals existing form and focuses name without saving',()=>{const h=harness();let focused=false;h.context.document.querySelector=()=>({focus:()=>focused=true});h.load('personalSave');h.context.personalSave();assert.deepEqual(h.tools,['projects']);assert.deepEqual(h.revealed,['projectSaveFinding']);assert(focused);});
for(const boundary of ['before-completion-event','during-detail-refresh'])test('project completion preserves later navigation '+boundary,async()=>{
 const h=harness(),hold=deferred();h.context.refresh=()=>hold.promise;const opening=h.register('atlas:project-opening'),opened=h.register('atlas:project-opened');opening({detail:{projectId:'new-project'}});assert.equal(h.state.projectOpeningNavigation,4);assert.equal(h.state.evidenceChoice,null);assert.equal(h.context.adjust.disabled,true);
 if(boundary==='before-completion-event')h.state.navigationGeneration++;
 const pending=opened({detail:{projectId:'new-project'}});if(boundary==='during-detail-refresh')h.state.navigationGeneration++;hold.resolve();await pending;assert.deepEqual(h.moves,[]);
});
for(const completeDuringRefresh of [false,true])test('route-owned project refresh never replaces linked map presentation; route completed='+completeDuringRefresh,async()=>{
 const h=harness(),hold=deferred();let navigating=true;h.context.window.ATLAS_STARTUP_NAVIGATION={state:()=>({navigating})};h.context.refresh=()=>hold.promise;
 const opened=h.register('atlas:project-opened'),mapOpened=h.register('atlas:map-opened');const pending=opened({detail:{projectId}});
 if(completeDuringRefresh){mapOpened({detail:{projectId,navigationVersion:4}});navigating=false;}
 hold.resolve();await pending;assert.deepEqual(h.moves,completeDuringRefresh?['results']:[]);assert.equal(h.state.navigationGeneration,4);
});
for(const ready of [false,true])test('initial personal shell defers to pending routing; ready='+ready,async()=>{
 const h=harness();h.load('restoreInitialWorkspace');h.context.projects.ready=Promise.resolve();h.context.refresh=async()=>{};h.context.location={pathname:'/conservative-atlas/index.html'};h.context.window.ATLAS_STARTUP_NAVIGATION={ready:()=>ready};await h.context.restoreInitialWorkspace();assert.deepEqual(h.moves,ready?['overview']:[]);
});
test('personal history opens the exact saved map through the legacy reader only',async()=>{
 const h=harness(),opened=[];h.context.projects.openSnapshot=async id=>opened.push(id);h.load('openSavedFinding');h.load('findingRow');const row=h.context.findingRow({id:'exact-map',name:'Original'});assert.equal(row.children[1].textContent,'Open saved map');await row.children[1].callback();assert.deepEqual(opened,['exact-map']);assert.deepEqual(h.moves,['results']);
});
test('a superseded saved-map read cannot reach the actual legacy installer',async()=>{
 const hold=deferred();let navigation=4,installed=0;const context={working:false,jobId:null,project:{id:projectId},projectGeneration:1,snapshotGeneration:0,buildGeneration:0,message(){},api:()=>hold.promise,window:{ATLAS_STUDY:{state:()=>({navigation})},atlasSharedCanvas:{installSavedSnapshot(){installed++;}}}};vm.createContext(context);vm.runInContext(production('openSnapshot',legacy),context);const pending=context.openSnapshot('exact-map');navigation++;hold.resolve({snapshot:{graph:{}},packet:{}});await pending;assert.equal(installed,0);assert.equal(context.buildGeneration,0);
});
test('a saved-map request started before shell mounting still respects later shell navigation',async()=>{
 const hold=deferred();let installed=0;const context={working:false,jobId:null,project:{id:projectId},projectGeneration:1,snapshotGeneration:0,buildGeneration:0,message(){},api:()=>hold.promise,window:{atlasSharedCanvas:{installSavedSnapshot(){installed++;}}}};vm.createContext(context);vm.runInContext(production('openSnapshot',legacy),context);
 const pending=context.openSnapshot('exact-map');context.window.ATLAS_STUDY={state:()=>({navigation:1})};hold.resolve({snapshot:{graph:{}},packet:{}});await pending;assert.equal(installed,0);assert.equal(context.buildGeneration,0);
});
test('out-of-order personal inventory refresh cannot restore an old project',async()=>{
 const h=harness(),old=deferred();h.load('refresh');h.context.personalRead=()=>old.promise;const pending=h.context.refresh();h.setActive({id:'new-project'});h.state.generation++;old.resolve({project:{id:projectId},searches:[],analyses:[]});await assert.rejects(pending,/project changed/);assert.deepEqual(h.state.detail,{old:true});
});
for(const change of ['navigation','project'])test('personal search guidance quietly stops after '+change+' changes',async()=>{
 const h=harness(),hold=deferred();h.load('personalExplore');h.context.projects.openSearch=()=>hold.promise;const pending=h.context.personalExplore('co_citation',searchId);
 if(change==='navigation')h.state.navigationGeneration++;else{h.setActive({id:'other'});h.state.generation++;}
 hold.resolve();await pending;assert.deepEqual(h.revealed,[]);assert.deepEqual(h.messages,[]);
});
test('personal search request failure remains visible in its owning project',async()=>{
 const h=harness();h.load('personalExplore');h.context.projects.openSearch=async()=>{throw Error('Search unavailable');};await h.context.personalExplore('co_citation',searchId);assert.deepEqual(h.messages,['Search unavailable']);
});
const previewRecord=(id=searchId)=>({id,project_id:projectId,result_snapshot:{examples:[{id}],retrieved:1,total:1,exhausted:true}});
test('delayed personal preview cannot open after navigating away',async()=>{
 const h=harness(),hold=deferred();h.load('readEvidence');h.context.personalRead=()=>hold.promise;const pending=h.context.readEvidence(searchId);h.state.navigationGeneration++;hold.resolve(previewRecord());await pending;assert.equal(h.context.inspector.open,false);assert.deepEqual(h.context.inspection.children,[]);
});
test('an older personal preview cannot replace the newer selected preview',async()=>{
 const h=harness(),old=deferred(),newer=deferred();h.load('readEvidence');h.context.personalRead=route=>route.endsWith(searchId)?old.promise:newer.promise;
 const first=h.context.readEvidence(searchId),second=h.context.readEvidence('cccccccc-cccc-cccc-cccc-cccccccccccc');newer.resolve(previewRecord('cccccccc-cccc-cccc-cccc-cccccccccccc'));await second;const latest=h.context.inspection.children;assert.equal(h.context.inspector.open,true);old.resolve(previewRecord());await first;assert.equal(h.context.inspection.children,latest);
});
test('an obsolete preview failure cannot replace current page guidance',async()=>{
 const h=harness(),hold=deferred();h.load('readEvidence');h.context.personalRead=()=>hold.promise;const pending=h.context.readEvidence(searchId);h.state.navigationGeneration++;hold.reject(Error('Old preview unavailable'));await pending;assert.deepEqual(h.messages,[]);
});
