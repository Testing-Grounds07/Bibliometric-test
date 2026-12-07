import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {FAMILIES,pruneSettings,eligibility,defaults,recipe,restoreRecipe,defaultResultStep,resultStepView} from '../public/conservative-atlas/study-model.js';
import {canvasPacket,displayMembership,flows,bars,resultSections} from '../public/conservative-atlas/study-results.js';

// Execute the production functions with controlled asynchronous reads. The fake
// DOM is only a rendering boundary; none of the concurrency logic is re-created.
const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8');
function production(name,body=source){
 const lines=body.split(/\r?\n/),start=lines.findIndex(line=>new RegExp('^(?:async )?function '+name+'\\(').test(line.trimStart()));
 assert(start>=0,`Missing production function ${name}`);
 for(let end=start;end<lines.length;end++){
  const candidate=lines.slice(start,end+1).join('\n');
  try{new vm.Script(candidate);return candidate;}catch(problem){if(!(problem instanceof SyntaxError))throw problem;}
 }
 assert.fail(`Missing complete production function ${name}`);
}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}

for(const [firstKind,secondKind]of [['finding','finding'],['finding','native'],['native','finding'],['native','native']])test('rapid '+firstKind+' then '+secondKind+' browsing leaves the newer opener in control',async()=>{
 const h=harness(),waits={A:deferred(),B:deferred()},moves=[];h.state.navigationGeneration=0;
 h.context.go=(page,options={})=>{moves.push({page,preserve:options.preserveNavigation===true});if(!options.preserveNavigation)h.state.navigationGeneration++;};
 const listeners=new Map();h.context.window.addEventListener=(name,fn)=>listeners.set(name,fn);
 const eventLine=source.split(/\r?\n/).find(line=>line.startsWith("window.addEventListener('atlas:map-opened'"));vm.runInContext(eventLine,h.context);
 h.context.projects.studyState=()=>({view:null});
 const delegate=async id=>{await waits[id].promise;if(id==='A')return;listeners.get('atlas:map-opened')({detail:{projectId:'project-a',navigationVersion:0}});return {backend:'native'};};
 h.context.projects.openSnapshot=delegate;h.context.projects.openResult=delegate;h.context.isUnified=()=>false;
 h.load('openSavedFinding');h.load('openHistoryItem');
 const open=(kind,id)=>kind==='finding'?h.context.openSavedFinding({id}):h.context.openHistoryItem({id});
 const first=open(firstKind,'A'),second=open(secondKind,'B');waits.A.resolve();assert.equal(await first,false);assert.equal(moves.length,0,'a cancelled older delegate must not navigate');assert.equal(h.state.navigationGeneration,0);
 waits.B.resolve();assert.equal(await second,true);assert.equal(h.state.navigationGeneration,1,'successful map events may change selection, while the current wrapper owns its final transition');assert.deepEqual(moves,[{page:'results',preserve:true},{page:'results',preserve:false}]);
});
test('an open adjustment drawer exposes admission and cancellable running status without clearing a failure',async()=>{
 class StatusElement{
  constructor(text='',className=''){this.text=text;this.className=className;this.children=[];this.hidden=false;}
  append(...items){for(const item of items){item.parent=this;this.children.push(item);}}
  replaceChildren(...items){this.children=[];this.append(...items);}
  querySelector(selector){return this.children.find(item=>'.'+item.className===selector)||null;}
  setAttribute(name,value){this[name]=value;}
  remove(){this.parent.children=this.parent.children.filter(item=>item!==this);}
 }
 const footer=new StatusElement(),runNotice=new StatusElement(),calls=[];
 const env={state:{job:{admitting:true}},drawer:{open:true},drawerFooter:footer,runNotice,projects:{},message(){},node:(_tag,text,className)=>new StatusElement(text,className),button:(label,callback)=>Object.assign(new StatusElement(label),{callback})};
 vm.createContext(env);vm.runInContext(production('jobStatus'),env);
 env.jobStatus('Verifying saved inputs and configured engine…');
 assert.equal(footer.children.length,1);assert.equal(footer.children[0].role,'status');assert.match(footer.children[0].children[0].text,/Verifying saved inputs/);assert.equal(footer.children[0].children.length,1);
 env.state.job={id:'original-job',client:{api:async(...args)=>calls.push(args)}};env.jobStatus('Running');
 assert.equal(footer.children.length,1);assert.equal(footer.children[0].children[1].text,'Cancel request');await footer.children[0].children[1].callback();assert.deepEqual(JSON.parse(JSON.stringify(calls)),[['jobs/original-job/cancel','POST',{}]]);
 const failure=new StatusElement('Actual engine error');footer.replaceChildren(failure);env.jobStatus('');assert.equal(footer.children[0],failure);assert.equal(runNotice.hidden,true);
});
class Element{
 constructor(...children){this.childNodes=children;this.dataset={};this.disabled=false;this.open=false;this.classes=new Set();this.classList={contains:v=>this.classes.has(v),add:v=>this.classes.add(v),remove:v=>this.classes.delete(v),toggle:(v,on)=>{if(on??!this.classes.has(v))this.classes.add(v);else this.classes.delete(v);}};}
 replaceChildren(...children){this.childNodes=children;}
 append(...children){this.childNodes.push(...children);}
 setAttribute(){}
 addEventListener(){}
 showModal(){this.open=true;}
 reportValidity(){return true;}
 querySelector(){return null;}
 querySelectorAll(){return [];}
 close(){this.open=false;}
}
function harness(){
 const state={project:{id:'project-a',role:'editor'},generation:1,selection:1,selected:{resultId:'old-result',step:'old-step',run:0,view:'table'},manifest:{files:[]},input:{protocol:{question:'Original'}},draft:{family:'co_citation'},evidenceChoice:'evidence-a'};
 const body=new Element();body.dataset.studyView='table';body.classList.add('study-unified');
 const resultLabel=new Element('original label'),resultTabs=new Element('original tabs'),resultPage=new Element('original view');
 const installed=[],restored=[],persisted=[],messages=[],statuses=[];
 let active=state.project;
 const context={state,body,resultLabel,resultTabs,remote:{},snapshotTransfer:null,AbortController,views:new Map([['results',resultPage],['analyze',new Element()]]),clone:structuredClone,JSON,Error,crypto:{randomUUID:()=> 'fixture-request'},
  context:()=>({project:state.project.id,generation:state.generation}),currentProject:()=>active,
  guard:ctx=>{if(active.id!==ctx.project||ctx.generation!==state.generation)throw Error('The selected project changed.');},
  node:(tag,text)=>new Element(text),button:(label,callback)=>Object.assign(new Element(label),{callback}),field:()=>new Element(),
  closeScreening(){},personalControls(){},message:(...value)=>messages.push(value),jobStatus:value=>statuses.push(value),canCompute:()=>true,
  drawer:new Element(),drawerFooter:new Element(),adjust:new Element(),saveFindingControl:new Element(),go(){},refresh:async()=>{},catalog:async()=>{},restoreRecipe,defaultResultStep,resultStepView,renderOverview(){},renderHistory(){},renderPapers(){},protocol:()=>({id:'fixture'}),eligibility:()=>({}),
  client:{manifest:async()=>({files:[],results:[{step_id:'new-step'}]}),json:async()=>[]},
  projects:{setStudyView:async view=>persisted.push(view)},
  canvasPacket:(graph,corpus,membership,meta)=>({...meta,graph,corpus,membership}),displayMembership,
  window:{atlasSharedCanvas:{captureProject:()=>({graph:'original canvas'}),restore:snapshot=>restored.push(snapshot),installCorpus:packet=>installed.push(packet)}}};
 vm.createContext(context);
 return {context,state,body,resultLabel,resultTabs,resultPage,installed,restored,persisted,messages,statuses,setActive:project=>{active=project;state.project=project;},load:name=>vm.runInContext(production(name),context)};
}
const graph=()=>({nodes:[{id:'W1'}],edges:[],corpus_job:'corpus-a'});
const fit=()=>({runs:[{membership:{W1:1}},{membership:{W1:2}}]});
const record=()=>({parameters:{},execution_context:{spec:{dependencies:{construct_network:{job_id:'graph-a'}}}}});
function networkArgs(h,selectedClient){return {chosen:{resultId:'result-a',run:0,step:'fit'},manifest:{files:[{path:'jobs/corpus-a/corpus.json'}]},selectedClient,ctx:h.context.context(),selection:h.state.selection};}

for(const boundary of ['graph','corpus'])for(const change of ['project','step','run']){
 test(`a stale ${boundary} read cannot install after changing ${change}`,async()=>{
  const h=harness(),hold=deferred();h.load('drawNetwork');
  h.state.manifest={files:[{path:'jobs/corpus-a/corpus.json'}]};
  const selectedClient={json:async(_id,_manifest,path)=>path.endsWith('/graph.json')?(boundary==='graph'?hold.promise:graph()):(boundary==='corpus'?hold.promise:[])};
  const pending=h.context.drawNetwork({stage:'run_analysis'},record(),fit(),networkArgs(h,selectedClient));
  // Allow the immediate graph read to enter the delayed corpus read.
  await Promise.resolve();await Promise.resolve();
  if(change==='project'){h.setActive({id:'project-b'});h.state.generation++;}
  else{h.state.selection++;h.state.selected={resultId:'result-a',step:change==='step'?'other-step':'fit',run:change==='run'?1:0};}
  hold.resolve(boundary==='graph'?graph():[]);
  await assert.rejects(pending,/changed|newer (?:page or )?result/i);
  assert.equal(h.installed.length,0);
 });
}
test('a current network read installs only its captured exact result and project',async()=>{
 const h=harness();h.load('drawNetwork');h.state.manifest={files:[{path:'jobs/corpus-a/corpus.json'}]};
 const selectedClient={json:async(_id,_manifest,path)=>path.endsWith('/graph.json')?graph():[{id:'W1'}]};
 await h.context.drawNetwork({stage:'run_analysis'},record(),fit(),networkArgs(h,selectedClient));
 assert.equal(h.installed.length,1);assert.equal(h.installed[0].id,'result-a');assert.equal(h.installed[0].projectId,'project-a');
 assert.deepEqual(JSON.parse(JSON.stringify(h.installed[0].membership)),{W1:1});
});
test('failed artifact loading restores the previous identity, rendered view and canvas',async()=>{
 const h=harness();h.load('openResult');const before=structuredClone(h.state.selected);
 h.context.drawResult=async()=>{h.body.dataset.studyView='chart';h.resultPage.replaceChildren('partial new view');throw Error('Fixture artifact read failed');};
 await assert.rejects(h.context.openResult('new-result'),/artifact read failed/);
 assert.deepEqual(h.state.selected,before);assert.equal(h.body.dataset.studyView,'table');assert.deepEqual(h.resultLabel.childNodes,['original label']);assert.deepEqual(h.resultTabs.childNodes,['original tabs']);assert.deepEqual(h.resultPage.childNodes,['original view']);
 assert.equal(h.restored.length,1);assert.deepEqual(h.restored[0],{graph:'original canvas'});assert.equal(h.persisted.length,0);
});
test('an older failed opener cannot roll back the newer completed result',async()=>{
 const h=harness(),old=deferred();h.load('openResult');
 h.context.client.manifest=async id=>id==='slow-a'?old.promise:{files:[],results:[{step_id:'b'}]};
 h.context.drawResult=async()=>{h.resultPage.replaceChildren(h.state.selected.resultId);};
 const first=h.context.openResult('slow-a');
 await h.context.openResult('completed-b');old.reject(Error('Older failed request'));
 await assert.rejects(first,/Older failed/);assert.equal(h.state.selected.resultId,'completed-b');assert.deepEqual(h.resultPage.childNodes,['completed-b']);assert.equal(h.restored.length,0);
 assert(!h.messages.some(([text])=>text==='Older failed request'));
});
test('submission and polling retain the original project client across a project switch',async()=>{
 const h=harness(),submitted=deferred(),started=deferred(),callsA=[],callsB=[];h.load('runAnalysis');
 h.context.drawer.open=true;
 h.context.client={api:async(path)=>{callsA.push(path);if(path.startsWith('evidence/'))return {parent:{evidence_checksum:'fixture'}};started.resolve();return submitted.promise;},wait:async created=>{callsA.push('wait/'+created.id);throw Error('A ended after project switch');}};
 const pending=h.context.runAnalysis({steps:[]},false,new Element());await started.promise;
 h.setActive({id:'project-b'});h.state.generation++;h.context.client={api:async path=>callsB.push(path),wait:async()=>callsB.push('wait')};h.context.drawerFooter.replaceChildren('project-b drawer');
 submitted.resolve({id:'subscription-a'});await pending;
 assert.deepEqual(callsA,['evidence/evidence-a?limit=1','engine/jobs','wait/subscription-a']);assert.deepEqual(callsB,[]);assert.deepEqual(h.context.drawerFooter.childNodes,['project-b drawer']);
 assert(!h.messages.some(([text])=>text==='A ended after project switch'));
});
test('view changes commit an explicit next step and run rather than a detached clone',async()=>{
 const h=harness();h.load('changeResultView');h.state.renderedSelection=structuredClone(h.state.selected);const before=h.state.selection;
 h.context.drawResult=async()=>{h.state.renderedSelection=structuredClone(h.state.selected);};
 await h.context.changeResultView({resultId:'old-result',step:'second-step',run:1,view:'network'});
 assert.equal(h.state.selection,before+1);assert.equal(h.state.selected.step,'second-step');assert.equal(h.state.selected.run,1);assert.equal(h.state.selected.view,'network');assert.equal(h.persisted.length,1);
});
test('a failed view artifact read retains the previously rendered tabs and result identity',async()=>{
 const h=harness();h.state.manifest={results:[{step_id:'old-step',job_id:'job-a'}],files:[]};h.state.renderedSelection=structuredClone(h.state.selected);
 h.load('drawResult');h.load('changeResultView');h.context.client.json=async()=>{throw Error('Fixture view artifact failed');};
 await h.context.changeResultView({...h.state.selected,view:'network'});
 assert.equal(h.state.selected.view,'table');assert.deepEqual(h.resultTabs.childNodes,['original tabs']);assert.deepEqual(h.resultPage.childNodes,['original view']);assert.equal(h.body.dataset.studyView,'table');assert.equal(h.persisted.length,0);
});
test('reopening the first non-network result preserves studyView without a prior native canvas',async()=>{
 const multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');
 const saved={resultId:'a'.repeat(64),step:'overview',run:0,view:'table'},patches=[];
 const detail={project:{id:'project-a',name:'A',role:'editor'},workspace:{revision:4,evidenceId:'evidence-a',studyView:saved},evidence:[],findings:[]};
 const input=()=>({value:'',textContent:''});
 const c={projectGeneration:0,requestGeneration:0,remote:{},snapshotTransfer:null,restoring:false,project:null,projectName:input(),projectSelect:input(),revision:0,controls:new Element(),packet:null,readOnly:false,workspaceExtras:{},evidenceId:null,preset:input(),threshold:input(),support:input(),order:input(),manualResolution:'auto',busySaving:false,pendingSave:false,
  api:async(path,method,value)=>{if(method==='PATCH'){patches.push({path,value:structuredClone(value)});return {revision:5};}return detail;},refreshHistory:async()=>detail,captureDisplay:()=>({view:'network',query:'previous canvas'}),setChip(){},message(){},errorMessage:e=>e.message,
  document:{querySelector:()=>null},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},
  window:{atlasWorkspaceShell:{refresh(){}},ATLAS_HISTORY:{deactivate(){}},atlasSharedCanvas:{graph:()=>({}),installCorpus(){}},dispatchEvent(){}},openResult:async()=>{throw Error('No native result should be opened');},openSnapshot:async()=>{throw Error('No snapshot should be opened');},restoreDisplay(){},setTimeout};
 vm.createContext(c);vm.runInContext(production('saveWorkspace',multiuser),c);vm.runInContext(production('openProject',multiuser),c);
 await c.openProject('project-a');
 assert.equal(patches.length,1);assert.deepEqual(patches[0].value.state.studyView,saved);assert.equal(patches[0].value.state.evidenceId,'evidence-a');assert.equal(patches[0].value.revision,4);assert.equal(c.revision,5);
});
test('a routed legacy finding clears unified controls and invalidates its pending opener',async()=>{
 const h=harness(),pending=deferred(),listeners=new Map();h.load('openResult');h.context.client.manifest=async()=>pending.promise;h.context.drawResult=async()=>assert.fail('A stale opener must not draw over the legacy finding');
 h.context.window.addEventListener=(type,callback)=>listeners.set(type,callback);
 const registration=source.split(/\r?\n/).find(line=>line.startsWith("window.addEventListener('atlas:map-opened'"));assert(registration);vm.runInContext(registration,h.context);
 const opening=h.context.openResult('slow-unified');const version=h.state.selection;
 listeners.get('atlas:map-opened')({detail:{projectId:'project-a',mapId:'legacy-finding'}});
 assert(h.state.selection>version);assert.equal(h.state.selected,null);assert.equal(h.state.input,null);assert.equal(h.body.classList.contains('study-unified'),false);assert.deepEqual(h.resultTabs.childNodes,[]);
 pending.resolve({files:[],results:[{step_id:'late-step'}]});await opening;assert.equal(h.state.selected,null);assert.equal(h.persisted.length,0);
});

for(const eventName of ['atlas:native-result-opened','atlas:map-opened'])test(`${eventName} removes stale typed selectors while preserving restoring navigation`,()=>{
 const h=harness(),listeners=new Map();h.context.window.addEventListener=(name,listener)=>listeners.set(name,listener);vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith(`window.addEventListener('${eventName}'`)),h.context);
 h.resultPage.replaceChildren(new Element('select'),new Element('p'));h.resultTabs.replaceChildren(new Element('button'));listeners.get(eventName)({detail:{restoring:true}});assert.equal(h.resultPage.childNodes.length,2);
 listeners.get(eventName)({detail:{}});assert.equal(h.resultPage.childNodes.length,0);assert.equal(h.resultTabs.childNodes.length,0);assert.equal(h.state.selected,null);assert.equal(h.state.input,null);
});
for(const [kind,stage,settings]of [
 ['semantic','semantic-network',{kind:'terms',textScope:'titles',minimumSupport:3,vocabularyLimit:80,minimumSimilarity:.2,resolution:.03}],
 ['collaboration','collaboration-network',{kind:'author',counting:'fractional-pair',minimumPublications:3,minimumSupport:2,resolution:.06,seed:123,identityScenario:{note:'Explicit reviewed test',merges:[{into:'A1',from:['A2']}]}}],
 ['historiography','history',{core:3,limit:50,from:2001,through:2024,includeUndated:true}]
])test(`adjusting ${kind} dispatches its exact native family and preserves recorded settings`,async()=>{
 const h=harness(),calls=[],shown=[],events=[];h.load('openSpecial');h.load('reviewSpecial');
 const frozen={_projectId:'project-a',_resultId:'old-native',[kind]:kind==='historiography'?{settings:structuredClone(settings)}:{...structuredClone(settings),coverage:{ignored:'display evidence'},...(kind==='semantic'?{supplementalText:{checksum:'pinned-cache'}}:{})}};
 const before=structuredClone(frozen),expected={...settings,...(kind==='semantic'?{useCachedAbstracts:true}:{})};
 const contract={type:'object',properties:Object.fromEntries(Object.keys(expected).map(key=>[key,{}])),additionalProperties:false};
 h.state.catalog={operation_contracts:{stages:{native:{oneOf:[{properties:{operation:{const:stage},settings:contract}}]}}}};
 Object.assign(h.context,{pruneSettings,catalog:async()=>{},drawerBody:new Element(),schemaForm(){},CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},remote:{stage:(graph,operation,value,_progress,force)=>{calls.push({graph,operation,value,force});return {promise:Promise.resolve({...graph,_resultId:'new-native'}),cancel(){}};}}});
 h.context.projects.studyState=()=>({legacyReadOnly:false});h.context.window.atlasSharedCanvas.showSemantic=graph=>shown.push(graph);h.context.window.atlasSharedCanvas.showCollaboration=graph=>shown.push(graph);h.context.window.ATLAS_HISTORY={open:async({graph})=>shown.push(graph)};h.context.window.dispatchEvent=event=>events.push(event);
 await h.context.openSpecial(frozen);assert.equal(h.state.specialStage,stage);assert.deepEqual(JSON.parse(JSON.stringify(h.state.specialSettings)),expected);assert.equal(h.context.drawer.open,true);
 const review=new Element();h.context.reviewSpecial(review);await review.childNodes.at(-1).callback();
 assert.equal(calls.length,1);assert.equal(calls[0].graph,frozen);assert.equal(calls[0].operation,stage);assert.equal(calls[0].force,true);assert.deepEqual(JSON.parse(JSON.stringify(calls[0].value)),expected);assert.deepEqual(frozen,before);assert.equal(shown[0]._resultId,'new-native');assert.equal(events[0].type,kind==='historiography'?'bibliomap:history-ready':`bibliomap:${kind}-ready`);
});
test('changing settings after review cannot submit the formerly reviewed plan',async()=>{
 const h=harness(),calls=[];h.load('runAnalysis');h.context.reviewSignature=()=> 'current settings';h.context.client.api=async route=>calls.push(route);
 await h.context.runAnalysis({steps:[]},false,new Element(),'previous settings');
 assert.deepEqual(calls,[]);assert.equal(h.state.job,undefined);assert(h.messages.some(([text])=>text.includes('Settings changed after review')));
});
test('a rejected second run does not clear the first run ownership or status',async()=>{
 const h=harness(),owner={id:'already-running',project:'project-a'};h.load('runAnalysis');h.state.job=owner;h.context.client.api=async()=>assert.fail('A second request must not be submitted');
 await h.context.runAnalysis({steps:[]},false,new Element());
 assert.equal(h.state.job,owner);assert.deepEqual(h.statuses,[]);assert(h.messages.some(([text])=>text.includes('already running')));
});
test('native and typed-network display snapshots remain separately bound during autosave',async()=>{
 const multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8'),patches=[];
 const nativeDisplay={controls:{query:{value:'native query'}},threeDCamera:{zoom:2}},typedDisplay={controls:{query:{value:'typed query'}},threeDCamera:{zoom:9}};
 const c={project:{id:'project-a'},packet:{id:'native-result'},snapshotTransfer:null,readOnly:false,workspaceExtras:{canvasResultId:'native-result',canvasDisplay:nativeDisplay,studyView:{resultId:'typed-result',step:'fit',run:0,view:'network'}},restoring:false,busySaving:false,pendingSave:false,revision:7,evidenceId:'frozen-evidence',captureDisplay:()=>typedDisplay,message(){},errorMessage:e=>e.message,window:{atlasSharedCanvas:{graph:()=>({_resultId:'typed-result'})}},api:async(path,method,value)=>{patches.push(structuredClone(value));return {revision:8};},setTimeout};
 vm.createContext(c);vm.runInContext(production('saveWorkspace',multiuser),c);await c.saveWorkspace();
 assert.equal(patches[0].state.resultId,'native-result');assert.deepEqual(patches[0].state.display,nativeDisplay);assert.deepEqual(patches[0].state.studyView.display,typedDisplay);assert.deepEqual(c.workspaceExtras.canvasDisplay,nativeDisplay);
});
test('the reviewed protocol and exact parent stay frozen while evidence admission is pending',async()=>{
 const h=harness(),evidence=deferred(),requests=[];h.load('runAnalysis');h.state.protocolOverride={id:'reviewed-protocol',budget:{max_seconds:30}};h.state.input={parent:{resultId:'parent-a',checksum:'checksum-a',bindings:{prior:'fit-a'}}};
 h.context.client={api:async(path,_method,value)=>{if(path.startsWith('evidence/'))return evidence.promise;requests.push(value);return {id:'submitted'};},wait:async()=>{throw Error('Fixture end after captured submit');}};
 const pending=h.context.runAnalysis({steps:[]},true,new Element());
 h.state.protocolOverride={id:'unreviewed-protocol',budget:{max_seconds:300}};h.state.input={parent:{resultId:'parent-b',checksum:'checksum-b',bindings:{prior:'fit-b'}}};
 evidence.resolve({parent:{evidence_checksum:'frozen-evidence'}});await pending;
 assert.equal(requests.length,1);assert.deepEqual(requests[0].protocol,{id:'reviewed-protocol',budget:{max_seconds:30}});assert.equal(requests[0].parentResultId,'parent-a');assert.equal(requests[0].expectedParentChecksum,'checksum-a');assert.deepEqual(requests[0].parentBindings,{prior:'fit-a'});
});
test('a same-result tab round trip preserves the latest autosaved network display',async()=>{
 const h=harness();h.load('changeResultView');const latest={controls:{query:{value:'changed after rendering'}},threeDCamera:{zoom:17}},initial={controls:{query:{value:'initial'}},threeDCamera:{zoom:1}};
 h.state.selected={resultId:'old-result',step:'fit',run:0,layer:0,view:'network',display:initial};h.state.renderedSelection=structuredClone(h.state.selected);
 h.context.projects.studyState=()=>({view:{...h.state.selected,display:latest}});h.context.drawResult=async()=>{h.state.renderedSelection=structuredClone(h.state.selected);};
 await h.context.changeResultView({...h.state.selected,view:'table'});
 assert.deepEqual(h.persisted.at(-1).display,latest);
 await h.context.changeResultView({...h.state.selected,view:'network'});
 assert.deepEqual(h.persisted.at(-1).display,latest);assert.deepEqual(h.state.selected.display,latest);
});
test('clearing optional publication years removes their eligibility filters',()=>{
 const h=harness(),fields=new Map();h.load('editable');h.context.field=(_parent,label,_value,config)=>{fields.set(label,config);return new Element();};const settings={minYear:2000,maxYear:2020};
 h.context.editable(new Element(),settings,'minYear','From publication year',{type:'number'});h.context.editable(new Element(),settings,'maxYear','Through publication year',{type:'number'});
 fields.get('From publication year').onchange('');fields.get('Through publication year').onchange('');
 assert.equal(settings.minYear,'');assert.equal(settings.maxYear,'');assert.deepEqual(eligibility(settings),{});
});
test('conditional collaboration branches remove incompatible retained identity settings',()=>{
 const schema={type:'object',properties:{kind:{enum:['author','institution']},institutionPolicy:{enum:['direct','recorded-parent']},parentInstitutionId:{},identityScenario:{}},allOf:[{if:{properties:{kind:{const:'author'}}},then:{properties:{institutionPolicy:{const:'direct'},parentInstitutionId:{const:null}}},else:{properties:{identityScenario:{const:null}}}}]};
 const authors={kind:'author',institutionPolicy:'direct',parentInstitutionId:null,identityScenario:{note:'Reviewed authors',merges:[{into:'A1',from:['A2']}]}};
 assert.equal(pruneSettings({...authors,kind:'institution'},schema).identityScenario,null);
 const institutions={kind:'institution',institutionPolicy:'recorded-parent',parentInstitutionId:'I1',identityScenario:null};
 const next=pruneSettings({...institutions,kind:'author'},schema);assert.equal(next.institutionPolicy,'direct');assert.equal(next.parentInstitutionId,null);
});
test('raw provider metadata cannot replace canonical corpus IDs in canvas evidence',()=>{
 const graph={nodes:[{id:'W1',denominator:1}],edges:[],isolates:['W1'],spec:{method:'bibliographic_coupling',normalization:'cosine'}},raw={id:'https://openalex.org/W1',display_name:'Provider title',referenced_works:['https://openalex.org/W2']};
 const corpus=[{id:'W1',title:'Pinned title',publication_year:2001,references:['W2'],source_metadata:raw}],before=structuredClone(corpus);
 const packet=canvasPacket(graph,corpus,null,{id:'result',projectId:'project-a',title:'Pinned coupling'});
 assert.equal(packet.evidence.articles[0].id,'W1');assert.equal(packet.graph.nodes[0].id,packet.evidence.articles[0].id);assert.equal(packet.evidence.articles[0].title,'Pinned title');assert.deepEqual(packet.evidence.articles[0].references,['W2']);assert.deepEqual(packet.evidence.articles[0].source_metadata,raw);assert.deepEqual(corpus,before);
});
test('a delayed continuation adjustment cannot open over a newly selected result',async()=>{
 const h=harness(),parent=deferred(),setups=[];h.load('openAdjust');
 const input=id=>({protocol:{question:id},eligibility:{},plan:{schema_version:'bnr.engine-plan.v1',steps:[{id}]},exchange:{parent:{evidence_id:'evidence-'+id}},parent:{result_checksum:'parent-'+id}});
 h.state.selected={resultId:'result-a'};h.state.input=input('a');Object.assign(h.context,{document:{activeElement:new Element()},drawerBody:new Element(),defaults:()=>({family:'co_citation'}),inferFamily:()=> 'co_citation',resolveParent:()=>parent.promise,drawSetup:()=>setups.push(h.state.input.protocol.question)});
 const pending=h.context.openAdjust();h.state.selection++;h.state.selected={resultId:'result-b'};h.state.input=input('b');
 parent.resolve({resultId:'parent-a',checksum:'checksum-a',bindings:{prior:'old-fit'}});await pending;
 assert.equal(h.context.drawer.open,false);assert.deepEqual(setups,[]);assert.equal(h.state.selected.resultId,'result-b');
});
// openSnapshot loads saved views through the chunked transport module (covered by its own
// tests). These race tests concern navigation ownership, so the extracted production opener
// gets a stand-in module whose loader reads the whole saved view through the same api seam.
function openerSource(name,body){const code=production(name,body),dynamic="await import('./snapshot-parts.js')";if(name!=='openSnapshot')return code;assert(code.includes(dynamic),'openSnapshot no longer loads snapshot-parts.js');return code.replace(dynamic,'await snapshotPartsModule()');}
const snapshotPartsModule=async()=>({loadSnapshotParts:async({findingId,request,assertCurrent})=>{const saved=await request('/snapshots/'+findingId);assertCurrent();return saved;}});
function markerHarness(){
 const h=harness(),listeners=new Map(),opened=[],legacy=[];
 Object.assign(h.context,{snapshotPartsModule,project:{id:'project-a'},remote:{},restoring:false,requestGeneration:0,workspaceExtras:{},packet:null,readOnly:false,URLSearchParams,findingName:{value:''},notes:{value:''},setChip(){},saveWorkspace:async()=>{},install:async()=>assert.fail('A unified marker must not enter the native graph installer'),CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}}});
 h.context.projects.studyState=()=>({view:h.context.workspaceExtras.studyView||null});h.context.window.ATLAS_STARTUP_NAVIGATION={saved(){}};
 h.context.window.addEventListener=(type,callback)=>listeners.set(type,callback);h.context.window.dispatchEvent=event=>listeners.get(event.type)?.(event);
 h.context.window.atlasSharedCanvas.installSavedSnapshot=async(...value)=>legacy.push(value);
 h.context.window.ATLAS_STUDY={refresh:async()=>{},openResult:async(id,view)=>{opened.push({id,view});h.state.selected={resultId:id,step:'retained-step',run:0,view:'table',...view};h.body.classList.add('study-unified');h.body.dataset.studyView=h.state.selected.view;},state:()=>({selection:h.state.selected})};
 const registration=source.split(/\r?\n/).find(line=>line.startsWith("window.addEventListener('atlas:map-opened'"));vm.runInContext(registration,h.context);
 return {...h,opened,legacy};
}
test('typed finding marker opens its exact retained view and a later legacy finding clears it',async()=>{
 const h=markerHarness(),multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');
 vm.runInContext(openerSource('openSnapshot',multiuser),h.context);
 const savedView={resultId:'typed-result',step:'saved-step',run:2,layer:1,view:'chart',display:{threeDCamera:{zoom:3}}};
 h.context.api=async route=>route.endsWith('/typed-finding')?{analysis:{project_id:'project-a',name:'Typed finding',view_state:{findings:'Typed notes'}},packet:{id:'typed-result',backend:'unified-bnr'},display:{studyView:savedView}}:{analysis:{project_id:'project-a',name:'Legacy finding',view_state:{findings:'Legacy notes'}},legacy:true,snapshot:{graph:{id:'legacy'}},packet:null};
 await h.context.openSnapshot('typed-finding');
 assert.equal(h.opened.length,1);assert.equal(h.opened[0].id,'typed-result');assert.equal(h.state.selected.step,'saved-step');assert.equal(h.state.selected.run,2);assert.equal(h.state.selected.layer,1);assert.equal(h.state.selected.view,'chart');assert.equal(h.body.classList.contains('study-unified'),true);
 await h.context.openSnapshot('legacy-finding');
 assert.equal(h.legacy.length,1);assert.equal(h.state.selected,null);assert.equal(h.context.workspaceExtras.studyView,null);assert.equal(h.body.classList.contains('study-unified'),false);assert.equal(h.context.notes.value,'Legacy notes');
});
test('old unified history without summary metadata delegates through the backend marker',async()=>{
 const h=markerHarness(),multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');
 vm.runInContext(production('openResult',multiuser),h.context);h.context.projects.openResult=(...args)=>h.context.openResult(...args);h.load('isUnified');h.load('openHistoryItem');h.load('historyRow');
 h.context.api=async()=>({id:'old-unified',projectId:'project-a',backend:'unified-bnr'});
 const row=h.context.historyRow({id:'old-unified',stage:'research-engine',computedAt:0});await row.childNodes.at(-1).callback();
 assert.equal(h.opened.length,1);assert.equal(h.state.selected.resultId,'old-unified');assert.equal(h.context.workspaceExtras.studyView.resultId,'old-unified');assert.equal(h.body.classList.contains('study-unified'),true);
});
test('the actual computation result reader recognizes unified and portable markers without a legacy exchange',async()=>{
 const code=readFileSync(new URL('./multiuser/computations.mjs',import.meta.url),'utf8'),lines=code.split(/\r?\n/),start=lines.findIndex(line=>line.trimStart().startsWith('async result(userId,projectId,')),end=lines.findIndex((line,index)=>index>start&&line===' }');assert(start>=0&&end>start);
 const c={nativeEngine:async()=>({}),structuredClone};vm.createContext(c);vm.runInContext(lines.slice(start,end+1).join('\n').replace('async result(','async function result('),c);
 for(const operation of ['research-unified','research-study-import']){
  const service={researchIntegration:{runner:{}},store:{result:async()=>({job:{stage:'research-engine',completedAt:123},artifact:{checksum:'frozen'}})},files:{get:async()=>({operation,manifest:{results:[]}})}};
  const value=await c.result.call(service,'user','project-a','result-a');assert.equal(value.backend,'unified-bnr');assert.equal(value.id,'result-a');assert.equal(value.operation,operation);assert.equal(value.projectId,'project-a');
 }
});
for(const operation of ['openResult','openSnapshot'])test(`a stale ${operation} marker cannot delegate after another selection during refresh`,async()=>{
 const h=markerHarness(),multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8'),refresh=deferred(),started=deferred();vm.runInContext(openerSource(operation,multiuser),h.context);
 h.context.api=async()=>operation==='openResult'?{id:'stale-a',backend:'unified-bnr'}:{analysis:{project_id:'project-a',name:'A',view_state:{findings:''}},packet:{id:'stale-a',backend:'unified-bnr'},display:{studyView:{step:'fit',run:0,view:'chart'}}};
 h.context.window.ATLAS_STUDY.refresh=()=>{started.resolve();return refresh.promise;};
 const pending=h.context[operation]('stale-a');await started.promise;
 h.context.requestGeneration++;h.state.selection++;h.state.selected={resultId:'newer-b',step:'b',run:0,view:'table'};
 refresh.resolve();await pending;
 assert.equal(h.opened.length,0);assert.equal(h.state.selected.resultId,'newer-b');assert.equal(h.context.workspaceExtras.studyView,undefined);
});
test('the newest method setup wins when catalog reads finish in reverse order',async()=>{
 const h=harness(),first=deferred(),second=deferred(),firstStarted=deferred(),rendered=[];h.load('setup');h.context.views.set('analyze',new Element());h.context.remote={};h.context.defaults=defaults;h.context.drawSetup=()=>rendered.push(h.state.draft.family);let call=0;h.context.catalog=()=>{if(++call===1){firstStarted.resolve();return first.promise;}return second.promise;};
 const a=h.context.setup('co_citation');await firstStarted.promise;const b=h.context.setup('rpys');second.resolve();await b;first.resolve();await a;
 assert.equal(h.state.draft.family,'rpys');assert.deepEqual(rendered,['rpys']);
});
test('navigating away invalidates a pending method setup',async()=>{
 const h=harness(),catalog=deferred(),rendered=[];h.load('setup');h.load('go');h.context.views.set('analyze',new Element());h.context.views.set('overview',new Element());
 Object.assign(h.context,{remote:{},defaults,catalog:()=>catalog.promise,drawSetup:()=>rendered.push(true),navigation:{querySelectorAll:()=>[]},title:new Element(),eyebrow:new Element(),subtitle:new Element(),headerActions:new Element(),pageName:id=>id,resultBar:new Element(),requestAnimationFrame(){},fitCanvasToShell(){},renderOverview(){},content:new Element()});
 const pending=h.context.setup('co_citation');assert.match(h.context.views.get('analyze').childNodes[0].childNodes.join(''),/Checking available analysis tools.*few minutes/);h.context.go('overview');catalog.resolve();await pending;assert.deepEqual(rendered,[]);assert.equal(h.state.page,'overview');
});
for(const change of ['collection','draft','project'])test(`RPYS metadata cannot commit after changing ${change}`,async()=>{
 const h=harness(),page=deferred(),draft={referenceYears:{manual:[{year:1990,source:'retained'}]}};h.load('loadYears');h.state.draft=draft;h.context.client.api=()=>page.promise;const status=new Element(),before=structuredClone(draft.referenceYears);
 const pending=h.context.loadYears(draft,status);
 if(change==='collection')h.state.evidenceChoice='evidence-b';else if(change==='draft')h.state.draft={referenceYears:{}};else{h.setActive({id:'project-b'});h.state.generation++;}
 h.context.client={api:async()=>assert.fail('Metadata must retain its original client')};page.resolve({records:[{id:'W1',publication_year:2000}],next_offset:null});await pending;
 assert.deepEqual(draft.referenceYears,before);assert.match(status.textContent,/changed/i);
});
test('RPYS year evidence locators use physical row indices across filtered pages',async()=>{
 const h=harness(),draft={referenceYears:{}};h.load('loadYears');h.state.draft=draft;h.context.client.api=async path=>path.endsWith('offset=0')?{records:[{id:'W1',publication_year:1990},{id:'W2'},{id:'W3',publication_year:1992}],next_offset:3}:{records:[{id:'W4',publication_year:1993}],next_offset:null};
 await h.context.loadYears(draft,new Element());
 assert.deepEqual(Object.values(draft.referenceYears).flat().map(row=>row.source),['frozen_reference_metadata:evidence-a:0','frozen_reference_metadata:evidence-a:2','frozen_reference_metadata:evidence-a:3']);
});
test('an older project refresh cannot replace newer project details',async()=>{
 const h=harness(),first=deferred(),second=deferred();h.load('refresh');let calls=0;h.state.page='history';Object.assign(h.context,{remote:{api:()=>++calls===1?first.promise:second.promise},document:{querySelector:()=>null},eyebrow:new Element()});
 const a=h.context.refresh(),b=h.context.refresh();second.resolve({project:{id:'project-a',name:'Newest'}});await b;first.resolve({project:{id:'project-a',name:'Older'}});await a;assert.equal(h.state.detail.project.name,'Newest');
});
test('canvas sizing remains bounded and updates its CSS height without touching camera state',()=>{
 const h=harness(),values=new Map(),writes=[];h.load('fitCanvasToShell');h.body.dataset.studyPage='results';h.body.dataset.studyView='network';Object.assign(h.context,{scrollY:50,innerHeight:900,document:{querySelector:()=>({getBoundingClientRect:()=>({top:250}),style:{getPropertyValue:key=>values.get(key),setProperty:(key,value)=>{values.set(key,value);writes.push(value);}}})}});
 const before=structuredClone(h.state.selected);h.context.fitCanvasToShell();h.context.fitCanvasToShell();assert.deepEqual(writes,['526px']);h.context.innerHeight=500;h.context.fitCanvasToShell();assert.deepEqual(writes,['526px','260px']);assert.deepEqual(h.state.selected,before);
});
test('theme flow widths use the retained selected overlap metric',()=>{
 class SvgElement extends Element{constructor(tag){super();this.tag=tag;this.attributes={};}setAttribute(key,value){this.attributes[key]=value;}}
 const prior=globalThis.document;globalThis.document={createElement:tag=>new SvgElement(tag),createElementNS:(_namespace,tag)=>new SvgElement(tag)};
 try{const result={periods:[{window:[2000,2009]},{window:[2010,2019]}],nodes:[{id:'a',period:0,theme:{terms:['a']}},{id:'b',period:1,theme:{terms:['b']}}],links:[{source:'a',target:'b',shared_terms:['shared'],inclusion:.8,jaccard:.25,weighted_inclusion:.5}]};const chart=flows(result,()=>{},'jaccard').childNodes[0],path=chart.childNodes.find(child=>child.tag==='path');assert.equal(path.attributes['stroke-width'],'3');}finally{if(prior===undefined)delete globalThis.document;else globalThis.document=prior;}
});
function enableNavigation(h){
 h.load('go');for(const page of ['analyze','overview','history'])h.context.views.set(page,new Element());
 Object.assign(h.context,{shell:{show(){}},navigation:{querySelectorAll:()=>[]},title:new Element(),eyebrow:new Element(),subtitle:new Element(),headerActions:new Element(),pageName:id=>id,resultBar:new Element(),requestAnimationFrame(){},fitCanvasToShell(){},renderOverview(){},renderChooser(){},renderHistory(){},content:new Element()});
}
test('initial restoration cannot navigate after the user chooses a page during refresh',async()=>{
 const h=harness(),refresh=deferred(),started=deferred();enableNavigation(h);h.load('restoreInitialWorkspace');Object.assign(h.context,{location:{pathname:'/conservative-atlas/index.html'},refresh:()=>{started.resolve();return refresh.promise;}});h.context.projects.ready=Promise.resolve();h.context.projects.studyState=()=>({view:null});
 const pending=h.context.restoreInitialWorkspace();await started.promise;h.context.go('analyze');refresh.resolve();await pending;assert.equal(h.state.page,'analyze');
});
test('the project-opened refresh cannot override a newer page choice',async()=>{
 const h=harness(),refresh=deferred(),started=deferred(),listeners=new Map();enableNavigation(h);h.context.refresh=()=>{started.resolve();return refresh.promise;};h.context.window.addEventListener=(name,callback)=>listeners.set(name,callback);h.context.projects.studyState=()=>({view:null});
 const registration=source.split(/\r?\n/).find(line=>line.startsWith("window.addEventListener('atlas:project-opened'"));vm.runInContext(registration,h.context);
 const pending=listeners.get('atlas:project-opened')({detail:{projectId:'project-a'}});await started.promise;h.context.go('analyze');refresh.resolve();await pending;assert.equal(h.state.page,'analyze');
});

for(const remote of [null,{}])for(const routeAtStart of [true,false])test(`project-opened yields to linked route across refresh; protected=${!!remote}, routeAtStart=${routeAtStart}`,async()=>{
 const h=harness(),refresh=deferred(),started=deferred(),listeners=new Map();enableNavigation(h);h.state.page='results';h.state.navigationGeneration=0;let navigating=routeAtStart;
 h.context.remote=remote;h.context.refresh=()=>{started.resolve();return refresh.promise;};h.context.window.ATLAS_STARTUP_NAVIGATION={state:()=>({navigating})};h.context.window.addEventListener=(name,callback)=>listeners.set(name,callback);h.context.projects.studyState=()=>({view:null});
 vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith("window.addEventListener('atlas:project-opened'")),h.context);
 const pending=listeners.get('atlas:project-opened')({detail:{projectId:'project-a',navigationVersion:0}});await started.promise;navigating=!routeAtStart;refresh.resolve();await pending;assert.equal(h.state.page,'results');assert.equal(h.state.navigationGeneration,0);
});

for(const remote of [null,{}])test(`initial shell waits for linked route readiness; protected=${!!remote}`,async()=>{
 const h=harness();enableNavigation(h);h.load('restoreInitialWorkspace');h.state.page='analyze';h.context.remote=remote;h.context.projects.ready=Promise.resolve();h.context.projects.studyState=()=>({view:null});h.context.window.ATLAS_STARTUP_NAVIGATION={ready:()=>false};h.context.location={pathname:'/conservative-atlas/projects/project-a/maps/saved-map'};await h.context.restoreInitialWorkspace();assert.equal(h.state.page,'analyze');
});
test('a pending saved-result opener cannot pull the user back after navigating away',async()=>{
 const h=harness(),manifest=deferred();enableNavigation(h);h.load('openResult');h.context.client.manifest=()=>manifest.promise;h.context.drawResult=async()=>{};
 const pending=h.context.openResult('saved-a');h.context.go('analyze');manifest.resolve({files:[],results:[{step_id:'saved-step'}]});await pending;
 assert.equal(h.state.page,'analyze');assert.equal(h.persisted.length,0);
});
test('column geometry observation and viewport resize recompute the expanded canvas height',()=>{
 const h=harness(),styles=new Map(),writes=[],events=new Map(),column={};let top=300,observer;h.load('fitCanvasToShell');h.body.dataset.studyPage='results';h.body.dataset.studyView='network';
 const stage={getBoundingClientRect:()=>({top}),style:{getPropertyValue:key=>styles.get(key),setProperty:(key,value)=>{styles.set(key,value);writes.push(value);}}};Object.assign(h.context,{innerHeight:900,scrollY:0,document:{querySelector:selector=>selector==='.map-column'?column:stage},requestAnimationFrame:callback=>callback(),ResizeObserver:class{constructor(callback){observer=callback;}observe(target){assert.equal(target,column);}}});h.context.window.addEventListener=(name,callback)=>events.set(name,callback);
 const registration=source.split(/\r?\n/).find(line=>line.startsWith('new ResizeObserver('));vm.runInContext(registration,h.context);observer();top=178;observer();h.context.innerHeight=700;events.get('resize')();
 assert.deepEqual(writes,['526px','648px','448px']);
});

test('a successful delegated typed opener persists its own Results navigation',async()=>{
 const h=markerHarness(),multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8'),saved=[];
 enableNavigation(h);h.load('openResult');h.context.window.ATLAS_STUDY.openResult=h.context.openResult;h.context.drawResult=async()=>{};
 vm.runInContext(production('openResult',multiuser),h.context);h.context.api=async()=>({id:'typed-a',backend:'unified-bnr'});
 h.context.saveWorkspace=async()=>saved.push(structuredClone(h.context.workspaceExtras));
 await h.context.openResult('typed-a');
 assert.equal(h.context.workspaceExtras.studyView?.resultId,'typed-a');assert.equal(saved.length,1);
});

test('a delayed finding response cannot open after the user navigates away',async()=>{
 const h=markerHarness(),multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8'),response=deferred();enableNavigation(h);
 vm.runInContext(openerSource('openSnapshot',multiuser),h.context);h.context.api=()=>response.promise;
 const pending=h.context.openSnapshot('saved-finding');h.context.go('analyze');
 response.resolve({analysis:{project_id:'project-a',name:'Finding A',view_state:{findings:''}},packet:{id:'typed-a',backend:'unified-bnr'},display:{studyView:{step:'fit',view:'table'}}});
 // A superseded open stops explicitly, so link routing never reports it as restored.
 await assert.rejects(pending,{name:'AbortError'});
 assert.equal(h.opened.length,0);assert.equal(h.state.page,'analyze');assert.equal(h.context.workspaceExtras.studyView,undefined);
});
test('a saved finding superseded by navigation is not reported as an error in the findings list',async()=>{
 const h=harness();h.load('openSavedFinding');h.load('findingRow');
 h.context.projects.openSnapshot=async()=>{throw Object.assign(Error('Map navigation changed. The incomplete view was not installed.'),{name:'AbortError'});};
 await h.context.findingRow({id:'finding-a',name:'A'}).childNodes.at(-1).callback();assert.deepEqual(h.messages,[]);
 h.context.projects.openSnapshot=async()=>{throw Error('Saved map is unavailable');};
 await h.context.findingRow({id:'finding-a',name:'A'}).childNodes.at(-1).callback();assert.deepEqual(h.messages,[['Saved map is unavailable',true]]);
});

test('a saved native history finishing preparation cannot override later navigation',async()=>{
 const h=markerHarness(),multiuser=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8'),history=deferred(),started=deferred(),saved=[],listeners=new Map();enableNavigation(h);
 Object.assign(h.context,{evidenceId:'evidence-a',manualResolution:'auto',permissions(){},restoreDisplay(){},Option:class{},element:()=>new Element(),chipBody:{querySelector:()=>null,prepend(){}},saveWorkspace:async()=>saved.push(true)});
 for(const name of ['preset','threshold','support','order','maximumOrder','cpm','cpmValue'])h.context[name]=new Element();h.context.workspaceExtras.methodSettings={};
 h.context.window.ATLAS_HISTORY={deactivate(){},open(){started.resolve();return history.promise;}};h.context.window.atlasSharedCanvas.installCorpus=()=>{};
 h.context.window.addEventListener=(name,listener)=>listeners.set(name,listener);h.context.window.dispatchEvent=event=>listeners.get(event.type)?.(event);
 vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith("window.addEventListener('atlas:native-result-opened'")),h.context);
 vm.runInContext(production('install',multiuser),h.context);vm.runInContext(production('openResult',multiuser),h.context);
 h.context.api=async()=>({id:'native-history',projectId:'project-a',graph:{historiography:{settings:{}}},settings:{method:'cocitation'},generation:{maximumOrder:2}});
 const pending=h.context.openResult('native-history');await started.promise;h.context.go('analyze');history.resolve();await pending;
 assert.equal(h.state.page,'analyze');assert.equal(saved.length,0);
});

for(const page of ['overview','history','papers','analyze','results'])test(`arriving project detail refreshes only the active ${page} page`,async()=>{
 const h=harness(),renders=[];h.load('refresh');h.state.page=page;h.state.chooserProject='project-a';
 Object.assign(h.context,{remote:{api:async()=>({project:{id:'project-a',name:'Fresh project'},evidence:[],results:[],findings:[]})},document:{querySelector:()=>null},eyebrow:new Element(),renderOverview:()=>renders.push('overview'),renderHistory:()=>renders.push('history'),renderPapers:()=>renders.push('papers')});
 await h.context.refresh();assert.deepEqual(renders,['overview','history','papers'].includes(page)?[page]:[]);assert.equal(h.state.detail.project.name,'Fresh project');
});

function reorderedKeys(value){return Array.isArray(value)?value.map(reorderedKeys):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().reverse().map(key=>[key,reorderedKeys(value[key])])):value;}
for(const alteration of ['keys','array-order','value'])test(`guided adjustment preserves structural identity for ${alteration}`,async()=>{
 const h=harness(),draft={...defaults('co_citation'),question:'Saved guided question',minYear:2000,maxYear:2020},plan=reorderedKeys(recipe(draft)),shown=[];h.load('sameDefinition');h.load('openAdjust');
 if(alteration==='array-order')plan.steps.reverse();if(alteration==='value')plan.steps[0].id+='-changed';
 h.state.savedDraft=draft;h.state.input={protocol:{question:draft.question},eligibility:reorderedKeys(eligibility(draft)),plan,exchange:{parent:{evidence_id:'evidence-a'}}};
 Object.assign(h.context,{document:{activeElement:new Element()},drawerBody:new Element(),defaults,recipe,eligibility,inferFamily:()=> 'co_citation',resolveParent:async()=>null,drawSetup:(_parent,_adjust,advanced)=>shown.push(advanced)});
 await h.context.openAdjust();assert.deepEqual(shown,[alteration!=='keys']);assert.equal(h.state.customPlan===null,alteration==='keys');
});

test('a reopened result without draft metadata loads its catalog before restoring the guided editor',async()=>{
 const h=harness(),loaded=deferred(),started=deferred(),shown=[],draft={...defaults('bibliographic_coupling'),normalization:'jaccard',minSupport:3};h.load('sameDefinition');h.load('openAdjust');
 h.state.savedDraft=null;h.state.catalog=null;h.state.input={protocol:{question:'Reopened result'},eligibility:eligibility(draft),plan:recipe(draft),exchange:{parent:{evidence_id:'evidence-a'}}};
 Object.assign(h.context,{document:{activeElement:new Element()},drawerBody:new Element(),defaults,recipe,eligibility,inferFamily:()=>null,resolveParent:async()=>null,catalog:async()=>{started.resolve();await loaded.promise;h.state.catalog={operation_contracts:{stages:{}}};},drawSetup:(_parent,_adjust,advanced)=>{assert(h.state.catalog.operation_contracts);shown.push(advanced);}});
 const pending=h.context.openAdjust();await started.promise;assert.equal(h.context.drawer.open,false);loaded.resolve();await pending;
 assert.deepEqual(shown,[false]);assert.equal(h.state.customPlan,null);assert.equal(h.state.draft.family,'bibliographic_coupling');assert.equal(h.state.draft.normalization,'jaccard');
});

test('a delayed adjustment catalog cannot open over a newer result',async()=>{
 const h=harness(),loaded=deferred(),started=deferred();h.load('openAdjust');h.state.input={protocol:{question:'A'},eligibility:{},plan:recipe(defaults()),exchange:{parent:{evidence_id:'evidence-a'}}};
 Object.assign(h.context,{document:{activeElement:new Element()},catalog:()=>{started.resolve();return loaded.promise;},resolveParent:()=>assert.fail('A superseded adjustment must not resolve its parent'),drawSetup:()=>assert.fail('A superseded adjustment must not render')});
 const pending=h.context.openAdjust();await started.promise;h.state.selection++;h.state.selected={resultId:'newer-b'};loaded.resolve();await pending;assert.equal(h.context.drawer.open,false);assert.equal(h.state.selected.resultId,'newer-b');
});

test('viewer refresh keeps both adjustment and saving a finding disabled',async()=>{
 const h=harness();h.load('refresh');h.context.canCompute=()=>false;Object.assign(h.context,{remote:{api:async()=>({project:{id:'project-a',name:'Read only',role:'viewer'},evidence:[],results:[],findings:[]})},document:{querySelector:()=>null},eyebrow:new Element()});await h.context.refresh();
 assert.equal(h.context.adjust.disabled,true);assert.equal(h.context.saveFindingControl.disabled,true);
});

test('navigating away during adjustment catalog loading cancels the drawer',async()=>{
 const h=harness(),loaded=deferred(),started=deferred();enableNavigation(h);h.load('openAdjust');h.state.input={protocol:{question:'A'},eligibility:{},plan:recipe(defaults()),exchange:{parent:{evidence_id:'evidence-a'}}};
 Object.assign(h.context,{document:{activeElement:new Element()},catalog:()=>{started.resolve();return loaded.promise;},resolveParent:()=>assert.fail('Navigation must cancel parent loading'),drawSetup:()=>assert.fail('Navigation must cancel the drawer')});
 const pending=h.context.openAdjust();await started.promise;h.context.go('analyze');loaded.resolve();await pending;assert.equal(h.context.drawer.open,false);assert.equal(h.state.page,'analyze');
});

test('a completed analysis stays in History when the user has navigated away',async()=>{
 const h=harness(),completed=deferred(),started=deferred(),opened=[];enableNavigation(h);h.load('runAnalysis');h.context.openResult=async id=>opened.push(id);
 h.context.client={api:async path=>path.startsWith('evidence/')?{parent:{evidence_checksum:'frozen'}}:{id:'queued-a'},wait:()=>{started.resolve();return completed.promise;}};
 const pending=h.context.runAnalysis({steps:[]},false,new Element());await started.promise;h.context.go('analyze');completed.resolve({resultId:'completed-a'});await pending;
 assert.deepEqual(opened,[]);assert.equal(h.state.page,'analyze');assert.equal(h.state.job,null);assert(h.messages.some(([text])=>text.includes('Open the new version from History')));
});

for(const change of ['navigation','result','project'])test(`an opener superseded by ${change} quietly handles its actual draw cancellation`,async()=>{
 const h=harness(),record=deferred(),started=deferred(),original=structuredClone(h.state.selected);enableNavigation(h);h.load('drawResult');h.load('openResult');
 h.context.client.manifest=async()=>({files:[],results:[{step_id:'waiting-step',job_id:'waiting-job',stage:'bibliometrics'}]});h.context.client.json=()=>{started.resolve();return record.promise;};
 const pending=h.context.openResult('waiting-result');await started.promise;
 if(change==='navigation')h.context.go('analyze');else if(change==='result'){h.state.selection++;h.state.selected={resultId:'newer-result'};}else{h.setActive({id:'project-b'});h.state.generation++;}
 record.resolve({parameters:{}});await assert.doesNotReject(pending);assert.equal(h.persisted.length,0);assert(!h.messages.some(([_text,error])=>error));
 if(change==='navigation'){assert.equal(h.state.page,'analyze');assert.deepEqual(h.state.selected,original);assert.deepEqual(h.resultPage.childNodes,['original view']);assert.equal(h.restored.length,1);}
 else assert.equal(h.restored.length,0);
 if(change==='result')assert.equal(h.state.selected.resultId,'newer-result');
});

test('a genuine artifact error still rejects after the opener loses navigation ownership',async()=>{
 const h=harness(),record=deferred(),started=deferred();enableNavigation(h);h.load('drawResult');h.load('openResult');
 h.context.client.manifest=async()=>({files:[],results:[{step_id:'waiting-step',job_id:'waiting-job',stage:'bibliometrics'}]});h.context.client.json=()=>{started.resolve();return record.promise;};
 const pending=h.context.openResult('waiting-result');await started.promise;h.context.go('analyze');record.reject(Error('Artifact checksum verification failed'));
 await assert.rejects(pending,/checksum verification failed/);assert.equal(h.state.page,'analyze');assert.equal(h.persisted.length,0);
});

function chartDocument(check){
 class SvgElement extends Element{constructor(tag){super();this.tag=tag;this.attributes={};this.events=new Map();}setAttribute(key,value){this.attributes[key]=value;}addEventListener(name,callback){this.events.set(name,callback);}}
 const previous=globalThis.document;globalThis.document={createElement:tag=>new SvgElement(tag),createElementNS:(_namespace,tag)=>new SvgElement(tag)};
 try{return check();}finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
}
test('the full 127-year RPYS chart includes 2026 and preserves its observation interaction',()=>chartDocument(()=>{
 const rows=Array.from({length:127},(_,i)=>({year:1900+i,count:i+1})),before=structuredClone(rows),selected=[],figure=bars(rows,'year','count',row=>selected.push(row),'Reference years',{chronological:true}),rects=figure.childNodes[0].childNodes.filter(child=>child.tag==='rect');
 assert.equal(rects.length,127);assert.equal(rects.at(-1).attributes['aria-label'],'2026: 127');assert.equal(figure.childNodes[1].textContent,'Reference years');assert(rects.every(rect=>Number(rect.attributes.width)>=.5));rects.at(-1).events.get('click')();assert.equal(selected[0],rows[126]);assert.deepEqual(rows,before);
}));
test('category charts keep the 100-category cap and disclose it',()=>chartDocument(()=>{
 const figure=bars(Array.from({length:127},(_,i)=>({name:'Actor '+i,count:i})),'name','count',()=>{},'Authors'),rects=figure.childNodes[0].childNodes.filter(child=>child.tag==='rect');assert.equal(rects.length,100);assert.match(figure.childNodes[1].textContent,/First 100 categories; the table contains every row/);
 const small=bars([{name:'One actor',count:1}],'name','count',()=>{},'Authors');assert.equal(small.childNodes[1].textContent,'Authors');
}));
test('chronological charts disclose the 1000-year boundary only when exceeded',()=>chartDocument(()=>{
 const rows=Array.from({length:1001},(_,i)=>({year:i,count:1})),figure=bars(rows,'year','count',()=>{},'Years',{chronological:true});assert.equal(figure.childNodes[0].childNodes.filter(child=>child.tag==='rect').length,1000);assert.match(figure.childNodes[1].textContent,/First 1000 years; the table contains every row/);
 const exact=bars(rows.slice(0,1000),'year','count',()=>{},'Years',{chronological:true});assert.equal(exact.childNodes[1].textContent,'Years');
}));
for(const section of ['spectrum','year','author'])test(`actual ${section} result rendering chooses the correct chart limit`,()=>{
 const h=harness(),calls=[];h.load('drawData');Object.assign(h.context,{resultSections,bars:(_rows,_label,_value,_select,_title,options)=>{calls.push(options);return new Element();},table:()=>new Element(),inspectResultRow(){}});
 const rows=[{year:2026,id:'2026',count:1}],data=section==='spectrum'?{spectrum:rows}:{tables:{[section]:rows}};h.context.drawData(new Element(),data,'chart');assert.equal(calls.length,1);assert.equal(calls[0].chronological,section!=='author');
});

test('leaving a dedicated tool closes its overlay before showing History',()=>{
 const h=harness(),calls=[];enableNavigation(h);h.body.classList.add('study-tools-open');h.context.shell={show:target=>{assert.equal(h.body.classList.contains('study-tools-open'),true);calls.push(target);}};
 h.context.go('history');assert.deepEqual(calls,[null]);assert.equal(h.body.classList.contains('study-tools-open'),false);assert.equal(h.state.page,'history');
 h.context.go('results');assert.deepEqual(calls,[null],'The subsequent saved-result navigation must not close an ordinary canvas tool again');
});

test('ordinary network navigation does not close its canvas tool state',()=>{
 const h=harness(),calls=[];enableNavigation(h);h.context.shell={show:target=>calls.push(target)};h.body.dataset.studyView='network';
 h.context.go('history');h.context.go('results');assert.deepEqual(calls,[]);assert.equal(h.state.page,'results');
});

test('a chooser opened before project detail arrives gains all ten method cards',async()=>{
 const h=harness(),detail=deferred();h.load('renderChooser');h.load('refresh');h.state.project=null;h.state.page='analyze';
 Object.assign(h.context,{FAMILIES,card:title=>new Element(title),StudyClient:class{},remote:{api:()=>detail.promise},document:{querySelector:()=>null},eyebrow:new Element()});
 h.context.renderChooser();assert.equal(h.state.chooserProject,undefined);assert.equal(h.context.views.get('analyze').childNodes[0].childNodes[0],'Choose a project first');
 const pending=h.context.refresh();detail.resolve({project:{id:'project-a',name:'Loaded project'},evidence:[{id:'evidence-a'}],results:[],findings:[]});await pending;
 assert.equal(h.state.chooserProject,'project-a');assert.equal(h.context.views.get('analyze').childNodes[0].childNodes.filter(child=>child instanceof Element).length,10);assert.equal(h.state.page,'analyze');
});

test('arriving project detail never replaces an existing analysis form',async()=>{
 const h=harness(),page=h.context.views.get('analyze'),form=new Element('Unsaved settings');h.load('refresh');h.state.page='analyze';h.state.chooserProject='earlier-project';page.replaceChildren(form);page.querySelector=selector=>selector==='form'?form:null;
 Object.assign(h.context,{remote:{api:async()=>({project:{id:'project-a',name:'Loaded project'},evidence:[],results:[],findings:[]})},document:{querySelector:()=>null},eyebrow:new Element(),renderChooser:()=>assert.fail('An active form must not be repainted')});
 await h.context.refresh();assert.equal(page.childNodes[0],form);assert.equal(h.state.draft.family,'co_citation');
});

test('method setup waits for refreshed evidence detail before catalog and editor',async()=>{
 const h=harness(),detail=deferred(),started=deferred(),calls=[];h.load('setup');Object.assign(h.context,{defaults,remote:{},refresh:async()=>{calls.push('detail');started.resolve();h.state.detail=await detail.promise;},catalog:async()=>{assert.equal(h.state.detail.evidence[0].id,'just-loaded');calls.push('catalog');},drawSetup:()=>{assert.equal(h.state.detail.evidence[0].id,'just-loaded');calls.push('editor');}});
 const pending=h.context.setup('rpys');await started.promise;assert.deepEqual(calls,['detail']);detail.resolve({evidence:[{id:'just-loaded'}]});await pending;assert.deepEqual(calls,['detail','catalog','editor']);assert.equal(h.state.draft.family,'rpys');
});

test('setup cannot render before a newer refresh has supplied the initial project detail',async()=>{
 const h=harness(),first=deferred(),latest=deferred(),shown=[];h.load('refresh');h.load('setup');h.state.page='analyze';h.state.chooserProject='project-a';h.state.detail=null;let calls=0;
 Object.assign(h.context,{defaults,remote:{api:()=>++calls===1?first.promise:latest.promise},document:{querySelector:()=>null},eyebrow:new Element(),catalog:async()=>{},drawSetup:()=>shown.push(h.state.detail?.evidence[0]?.id)});
 const setup=h.context.setup('rpys'),refresh=h.context.refresh();first.resolve({project:{id:'project-a',name:'Older'},evidence:[{id:'older-evidence'}]});await new Promise(resolve=>setImmediate(resolve));const beforeLatest=shown.length;
 latest.resolve({project:{id:'project-a',name:'Newest'},evidence:[{id:'latest-evidence'}]});await Promise.all([setup,refresh]);assert.equal(beforeLatest,0);assert.deepEqual(shown,['latest-evidence']);
});

test('superseded refreshes follow a forward chain through the newest complete detail task',async()=>{
 const h=harness(),responses=[deferred(),deferred(),deferred()],settled=[];h.load('refresh');h.state.page='results';let call=0;
 Object.assign(h.context,{remote:{api:()=>responses[call++].promise},document:{querySelector:()=>null},eyebrow:new Element()});
 const a=h.context.refresh().then(()=>settled.push('a')),b=h.context.refresh().then(()=>settled.push('b'));responses[0].resolve({project:{id:'project-a',name:'A'}});await new Promise(resolve=>setImmediate(resolve));
 const c=h.context.refresh().then(()=>settled.push('c'));responses[1].resolve({project:{id:'project-a',name:'B'}});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(settled,[]);
 responses[2].resolve({project:{id:'project-a',name:'C'}});await Promise.all([a,b,c]);assert.equal(settled.length,3);assert.equal(h.state.detail.project.name,'C');
});

test('the newest refresh failure reaches superseded waiters without installing older detail',async()=>{
 const h=harness(),first=deferred(),latest=deferred();h.load('refresh');h.state.detail=null;h.state.page='results';let call=0;Object.assign(h.context,{remote:{api:()=>++call===1?first.promise:latest.promise},document:{querySelector:()=>null},eyebrow:new Element()});
 const a=h.context.refresh(),b=h.context.refresh(),checkA=assert.rejects(a,/Newest detail failed/),checkB=assert.rejects(b,/Newest detail failed/);
 first.resolve({project:{id:'project-a',name:'Older'}});latest.reject(Error('Newest detail failed'));await Promise.all([checkA,checkB]);assert.equal(h.state.detail,null);
});

test('refresh chaining cannot import an old project response after switching projects',async()=>{
 const h=harness(),first=deferred(),latest=deferred();h.load('refresh');h.state.page='results';let call=0;Object.assign(h.context,{remote:{api:()=>++call===1?first.promise:latest.promise},document:{querySelector:()=>null},eyebrow:new Element()});
 const a=h.context.refresh(),checkA=assert.rejects(a,/selected project changed/i);h.setActive({id:'project-b'});h.state.generation++;const b=h.context.refresh();
 first.resolve({project:{id:'project-a',name:'Old project'}});latest.resolve({project:{id:'project-b',name:'New project'}});await Promise.all([checkA,b]);assert.equal(h.state.detail.project.id,'project-b');assert.equal(h.state.project.id,'project-b');
});

test('an imported portable result opens the exact advanced adjustment over its imported collection',async()=>{
 const {importedAdjustInput,isImportedManifest}=await import('../public/conservative-atlas/study-imported.js');const {inferFamily}=await import('../public/conservative-atlas/study-model.js');
 const h=harness(),shown=[],exec='e1',archive='a'.repeat(64),f=(path,sha='1'.repeat(64))=>({path,sha256:sha,bytes:1});h.load('sameDefinition');h.load('openAdjust');
 const records={c:{stage:'build_corpus',parameters:{eligibility:{}},execution_context:{spec:{dependencies:{}}}},a:{stage:'audit_corpus',parameters:{},result:{corpus_job:'c'},execution_context:{spec:{dependencies:{build_corpus:{job_id:'c'}}}}},g:{stage:'native',parameters:{operation:'network',profile:'bibliomap_native_v1',settings:{method:'coupling',minimumShared:2,minimumCosine:0}},execution_context:{spec:{dependencies:{build_corpus:{job_id:'c'}}}}},k:{stage:'native',parameters:{native_graph_job:'g',operation:'clustering',profile:'bibliomap_native_v1',settings:{algorithm:'leiden',networkModel:'pairwise',resolution:'auto',seed:42,trials:10}},execution_context:{spec:{dependencies:{build_corpus:{job_id:'c'}}}}}};
 h.state.input=null;h.state.savedDraft=null;h.state.selected={resultId:'imported-r',step:'k'};
 h.state.manifest={execution_id:exec,results:['c','a','g','k'].map(id=>({job_id:id,step_id:id,stage:records[id].stage})),files:[f('import-receipt.json'),f('study-spec.json'),f('transfer-origin/'+exec+'/source.zip',archive),...Object.keys(records).map(id=>f('jobs/'+id+'/result.json'))]};
 h.state.detail={evidence:[{id:'imported-evidence',archive_sha256:archive,createdAt:5}],results:[{id:'imported-r',computedAt:6}]};
 h.context.client={json:async(_id,_manifest,path)=>path==='study-spec.json'?{schema_version:'bnr.study.v1',id:'orig',question:'Imported question',budget:{max_rows:10000,memory_mb:8192,threads:2}}:structuredClone(records[path.split('/')[1]])};
 Object.assign(h.context,{isImportedManifest,importedAdjustInput,inferFamily,document:{activeElement:new Element()},drawerBody:new Element(),defaults,recipe,eligibility,resolveParent:async()=>null,drawSetup:(_parent,_adjust,advanced)=>shown.push(advanced)});
 await h.context.openAdjust();
 assert.deepEqual(shown,[true],'the exact advanced plan is shown because pairwise Auto CPM is not a guided recipe');
 assert.equal(h.context.drawer.open,true);assert.equal(h.state.evidenceChoice,'imported-evidence');assert.equal(h.state.draft.family,'bibliographic_coupling');assert.equal(h.state.draft.question,'Imported question');
 assert.deepEqual(h.state.customPlan.steps.map(s=>[s.id,s.job_bindings]),[['imported-1-native',{}],['imported-2-native',{native_graph_job:'imported-1-native'}]]);
 assert.equal(h.state.protocolOverride.question,'Imported question');assert.notEqual(h.state.protocolOverride.id,'orig');assert.equal(h.state.continuation,null);
});

test('a non-imported result without saved inputs keeps the original adjustment message',async()=>{
 const {importedAdjustInput,isImportedManifest}=await import('../public/conservative-atlas/study-imported.js');
 const h=harness();h.load('openAdjust');h.state.input=null;h.state.manifest={files:[{path:'jobs/x/result.json'}],results:[]};
 Object.assign(h.context,{isImportedManifest,importedAdjustInput:()=>assert.fail('not imported'),document:{activeElement:new Element()},drawSetup:()=>assert.fail('must not open')});
 await h.context.openAdjust();assert.equal(h.context.drawer.open,false);assert(h.messages.some(m=>/Open a saved result before adjusting it/.test(String(m[0]))),JSON.stringify(h.messages));
});