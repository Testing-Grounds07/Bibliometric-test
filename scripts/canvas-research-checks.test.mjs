import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFile} from 'node:fs/promises';
import {RESEARCH_CHECK_VERSION,runResearchCheck} from './research-check-methods.mjs';
import {researchGraphDigest} from './retained-research-checks.mjs';
import {prepareCanvasSnapshot} from './saved-canvas.mjs';
import {compactSnapshotTransport,hydrateSnapshotTransport,snapshotSourceDigests} from './snapshot-transport.mjs';
import {rebindSnapshotCorpus} from './workspace-projects-core.mjs';
const source=await readFile('scripts/canvas-research-checks.mjs','utf8');
test('actual comparison selection handler ignores an earlier response arriving after a newer selection',async()=>{
 const requests=[],state={comparison:{value:'A'},comparisonTicket:0,choiceTicket:1,boundGraph:{sourceCorpusId:'c'},comparisonGraph:null,base:'http://localhost/conservative-atlas/',URL,progress:{},readiness(){},fetch:url=>new Promise(resolve=>requests.push({url,resolve}))};vm.createContext(state);
 const handler=vm.runInContext('('+source.split('comparison.onchange=')[1].split('\n reference.oninput=')[0].replace(/;\s*$/,'')+')',state);
 const a=handler();state.comparison.value='B';const b=handler();requests[1].resolve({ok:true,json:async()=>({snapshot:{graph:{id:'B'}}})});await b;requests[0].resolve({ok:true,json:async()=>({snapshot:{graph:{id:'A'}}})});await a;assert.equal(state.comparisonGraph.id,'B');
});
test('actual source adapter rejects a corpus mismatch instead of feeding previous project records',async()=>{
 const state={window:{atlasSharedCanvas:{currentCorpus:()=>({corpusId:'other',evidence:{sourceCorpusId:'other',articles:[{id:'old'}]}})}}};vm.createContext(state);const adapter=vm.runInContext('('+source.match(/async function sources\(graph\)\{[\s\S]*?\n \}/)[0]+')',state);await assert.rejects(adapter({sourceCorpusId:'current'}),/does not match/);
});
test('actual worker handler refuses incompatible results and cancellation during final identity check',async()=>{
 const graph={},active={},digest='pinned',result={version:RESEARCH_CHECK_VERSION,kind:'seed',status:'completed',executed:true,variants:[],createdAt:new Date().toISOString(),inputFingerprint:'hash'};
 for(const cancel of[false,true]){let resolveDigest;const state={graph,active,worker:active,boundGraph:graph,digest,publishing:false,input:{kind:'seed'},RESEARCH_CHECK_VERSION,Number,Date,Array,progress:{},researchGraphDigest:()=>new Promise(resolve=>{resolveDigest=resolve;}),readiness(){},renderRuns(){},window:{atlasSharedCanvas:{graph:()=>graph},atlasWorkspaceShell:{refresh(){}}},stop(message){state.worker=null;state.progress.textContent=message;}};vm.createContext(state);const handler=vm.runInContext('('+source.split('active.onmessage=')[1].split('\n  active.onerror=')[0].replace(/;\s*$/,'')+')',state);
  if(!cancel){await handler({data:{result:{...result,kind:'compare'}}});assert.equal(graph.researchCheckRuns,undefined);assert.match(state.progress.textContent,/protocol/);}
  else{state.worker=active;const pending=handler({data:{result}});state.stop('Cancelled.');resolveDigest(digest);await pending;assert.equal(graph.researchCheckRuns,undefined);assert.equal(state.progress.textContent,'Cancelled.');}
 }
});
test('fresh results survive full snapshot compaction, hydration and same-corpus restoration',async()=>{
 const corpusId='c',records=[{id:'https://openalex.org/W1',title:'First',references:[]},{id:'https://openalex.org/W2',title:'Second',references:[]}],graph={sourceCorpusId:corpusId,canvasKind:'coupling',method:'coupling',networkModel:'pairwise',nodes:records.map((r,i)=>({...r,cluster:i+1})),links:[],clustering:{algorithm:'leiden',objective:'modularity'}},digest=await researchGraphDigest(graph),result=await runResearchCheck({kind:'seed',graph,records});graph.researchCheckRuns=[{graph_sha256:digest,result}];
 const snapshot={graph,evidenceCorpusId:corpusId,controls:{},state:{},texts:{}},context={corpusId,evidenceId:corpusId},index=await snapshotSourceDigests(records,context),transport=await compactSnapshotTransport(snapshot,records,index),hydrated=transport.snapshotTransport?await hydrateSnapshotTransport(transport.snapshot,transport.snapshotTransport,records,context):transport.snapshot;
 const restored=prepareCanvasSnapshot(rebindSnapshotCorpus(hydrated,corpusId),{corpusId,completedBrowse:true});assert.equal(await researchGraphDigest(restored.graph),digest);assert.deepEqual(restored.graph.researchCheckRuns,graph.researchCheckRuns);restored.graph.nodes[0].cluster=99;assert.notEqual(await researchGraphDigest(restored.graph),digest);
});
test('actual result publisher refuses a canvas switch inside the sync debounce window',async()=>{
 const graph={},active={},result={version:RESEARCH_CHECK_VERSION,kind:'seed',status:'completed',executed:true,variants:[],createdAt:new Date().toISOString(),inputFingerprint:'hash'};let resolveDigest,current=graph;
 const state={graph,active,worker:active,boundGraph:graph,digest:'same',publishing:false,input:{kind:'seed'},RESEARCH_CHECK_VERSION,Number,Date,Array,progress:{},researchGraphDigest:()=>new Promise(resolve=>{resolveDigest=resolve;}),readiness(){},renderRuns(){},window:{atlasSharedCanvas:{graph:()=>current},atlasWorkspaceShell:{refresh(){}}},stop(message){state.worker=null;state.progress.textContent=message;}};vm.createContext(state);const handler=vm.runInContext('('+source.split('active.onmessage=')[1].split('\n  active.onerror=')[0].replace(/;\s*$/,'')+')',state);
 const pending=handler({data:{result}});current={id:'new-canvas'};resolveDigest('same');await pending;assert.equal(graph.researchCheckRuns,undefined);assert.match(state.progress.textContent,/Map changed/);
});

function sharedSyncHarness({viewer=false,legacy=false,digest=async()=> 'saved-digest'}={}){
 const graph={nodes:[{id:'W1'}],_studyView:{resultId:'saved',step:'groups',run:1,layer:0}},calls={publicIndex:0,sources:0,runs:0,tiles:0,refresh:0};let current=graph;
 if(legacy){delete graph._studyView;graph._legacyFindingId='original-finding';}
 const state={window:{BIBLIOMAP:{active:true,canCompute:!viewer},atlasSharedCanvas:{graph:()=>current},atlasWorkspaceShell:{refresh(){calls.refresh++;}}},document:{},
  researchGraphIdentity:g=>({nodes:g.nodes,selection:g._studyView}),researchGraphDigest:digest,boundGraph:null,boundDigest:'old',lastIdentity:'',ticket:0,choiceTicket:0,comparisonTicket:0,worker:null,remoteJob:null,entry:{oldPublicEntry:true},cache:{old:true},records:[{id:'old'}],typeMap:{old:true},comparisonGraph:{old:true},
  retained:{replaceChildren(){}},outputs:{replaceChildren(){}},status:{textContent:'Retained checks could not be loaded.'},run:{disabled:true},reason:{},select:{value:'seed'},reference:{},comparison:{},rank:{},countField:{},
  clearClusterMapChecks(){},resetTileContext(){},renderRuns(value){assert.equal(value,current);calls.runs++;},tileIndicators(){calls.tiles++;},
  readManifest(){calls.publicIndex++;throw Error('Public index must not be requested.');},sources(){calls.sources++;throw Error('Public source cache must not be requested.');},
  preflightResearchCheck(){throw Error('Protected readiness must use the shared-engine contract.');},checkInput(){throw Error('Public check input must not be built.');},stop(){throw Error('No active job should be stopped.');}};
 vm.createContext(state);vm.runInContext(source.match(/ function readiness\(\)\{[\s\S]*?\n \}/)[0],state);vm.runInContext(source.match(/ async function sync\(\)\{[\s\S]*?\n \}/)[0],state);
 return {state,graph,calls,replace(value){current=value;}};
}

test('protected saved-analysis sync clears public checks and readies exact engine work without public index or text reads',async()=>{
 for(const viewer of [false,true]){
  const h=sharedSyncHarness({viewer});await h.state.sync();
  assert.equal(h.state.entry,null);assert.equal(h.state.cache,null);assert.equal(h.state.records.length,0);assert.equal(h.state.boundDigest,'saved-digest');
  assert.match(h.state.status.textContent,/exact saved analysis.*selected run.*History/);assert.equal(h.state.run.disabled,viewer);assert.equal(h.calls.publicIndex,0);assert.equal(h.calls.sources,0);assert.equal(h.calls.runs,1);
  h.state.window.BIBLIOMAP.canCompute=false;await h.state.sync();assert.equal(h.state.run.disabled,true);assert.equal(h.calls.runs,1);
 }
});

test('a canvas switch while verifying protected checks cannot publish stale digest or readiness',async()=>{
 let resolve;const h=sharedSyncHarness({digest:()=>new Promise(done=>resolve=done)}),pending=h.state.sync();h.replace({nodes:[],_studyView:{resultId:'other'}});resolve('old-digest');await pending;
 assert.equal(h.state.boundDigest,null);assert.equal(h.state.run.disabled,true);assert.equal(h.calls.runs,0);assert.equal(h.calls.refresh,0);assert.equal(h.calls.publicIndex,0);assert.equal(h.calls.sources,0);
});

test('protected digest failure stays explicit and disabled without falling back to public data',async()=>{
 const h=sharedSyncHarness({digest:async()=>{throw Error('Graph identity changed');}});await h.state.sync();await h.state.sync();
 assert.match(h.state.status.textContent,/Could not verify.*Graph identity changed/);assert.equal(h.state.run.disabled,true);assert.equal(h.state.boundDigest,null);assert.equal(h.calls.publicIndex,0);assert.equal(h.calls.sources,0);
});

test('protected historical findings skip public index/text reads and cannot start fresh worker or service checks',async()=>{
 const h=sharedSyncHarness({legacy:true});await h.state.sync();
 assert.equal(h.state.boundDigest,'saved-digest');assert.equal(h.state.entry,null);assert.equal(h.calls.publicIndex,0);assert.equal(h.calls.sources,0);assert.equal(h.state.run.disabled,true);
 assert.match(h.state.status.textContent,/Historical finding.*recorded checks.*reusable analysis/);assert.match(h.state.reason.textContent,/Historical finding/);
 const choice=vm.runInContext('('+source.split(' select.onchange=')[1].split('\n comparison.onchange=')[0].replace(/;\s*$/,'')+')',h.state);
 h.state.select.value='text-neighbours';await choice();assert.equal(h.calls.sources,0);assert.equal(h.calls.publicIndex,0);
 const run=vm.runInContext('('+source.split(' run.onclick=')[1].split('\n window.ATLAS_RESEARCH_CHECKS=')[0].replace(/;\s*$/,'')+')',h.state);await run();assert.equal(h.state.run.disabled,true);assert.equal(h.calls.publicIndex,0);
});

test('public personal-map sync still verifies the public index and reads its matching source evidence',async()=>{
 const h=sharedSyncHarness();delete h.graph._studyView;h.state.window.BIBLIOMAP.active=false;
 h.state.readManifest=async()=>{h.calls.publicIndex++;return {maps:[]};};h.state.bytes=async()=>{throw Error('No indexed files selected');};h.state.bindRetainedChecks=async()=>null;h.state.sources=async()=>{h.calls.sources++;return [{id:'personal-source'}];};h.state.renderRetained=()=>{};h.state.checkInput=()=>({});h.state.preflightResearchCheck=()=>({budget:{nodes:1,fits:2}});
 await h.state.sync();assert.equal(h.calls.publicIndex,1);assert.equal(h.calls.sources,1);assert.equal(h.state.records[0].id,'personal-source');assert.equal(h.state.run.disabled,false);assert.match(h.state.status.textContent,/Run compatible app checks/);
});

test('protected project check inventory skips the public index while personal project inventory retains it',async()=>{
 let reads=0;const state={window:{BIBLIOMAP:{active:true}},projectEpoch:0,projectSection:{hidden:false},readManifest:async()=>{reads++;return {maps:[]};}};vm.createContext(state);
 vm.runInContext(source.slice(source.indexOf(' async function projectChecks('),source.indexOf('\n async function bytes(')),state);
 await state.projectChecks('private-project');assert.equal(reads,0);assert.equal(state.projectSection.hidden,true);
 state.window.BIBLIOMAP.active=false;await state.projectChecks('personal-project');assert.equal(reads,1);
});
