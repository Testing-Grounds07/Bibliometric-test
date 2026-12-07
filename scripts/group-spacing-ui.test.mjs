import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {couplingNodeRadius} from './shared-canvas.mjs';

const source=fs.readFileSync('public/conservative-atlas/app.js','utf8'),multiuser=fs.readFileSync('public/conservative-atlas/multiuser-workspace.js','utf8');
function production(name,text=source){const lines=text.split(/\r?\n/),start=lines.findIndex(line=>line.trimStart().startsWith('function '+name+'(')||line.trimStart().startsWith('async function '+name+'('));assert(start>=0,name);for(let end=start;end<lines.length;end++){const value=lines.slice(start,end+1).join('\n');try{new vm.Script(value);return value;}catch{}}throw Error(name);}
const graph=()=>({method:'cocitation',nodes:[{id:'a',cluster:1,citations:1e6,x:0,y:0},{id:'b',cluster:1,citations:4,x:10,y:0},{id:'c',cluster:2,citations:1e4,x:0,y:10}],links:[{source:'a',target:'c',strength:.3,count:2}],stats:{clusters:2},clustering:{algorithm:'leiden'},tags:['unchanged']});
const science=g=>JSON.stringify({...g,nodes:g.nodes.map(({x,y,...node})=>node)});
function fixture(g=graph()){
 const calls=[],events=[],controls=new Map(),get=id=>{if(!controls.has(id))controls.set(id,{value:id==='nodeScale'?'18':'',textContent:'',options:[],setAttribute(){},replaceChildren(...items){this.options=items;}});return controls.get(id);};
 const c={graph:g,nodes:g.nodes,index:new Map(g.nodes.map(n=>[n.id,n])),groupSpacing:'comfortable',groupArrangements:new WeakMap(),filteredClusters:null,pinnedCluster:null,includeConnected:false,activeBundle:null,state:{method:'cocitation',view:'network',selected:null,selectedEdge:null,zoom:1,tx:490,ty:350,width:980,height:700},$:get,Map,Set,WeakSet,structuredClone,Option:class{constructor(text,value){this.text=text;this.value=value;}},CustomEvent:class{constructor(type){this.type=type;}},cancelAnimationFrame(){},cameraFrame:0,transform(){calls.push('transform');},isPanel:()=>!!c.panel,isCoupling:()=>c.graph?.canvasKind==='coupling',isEntityMap:()=>['semantic','collaboration'].includes(c.graph?.canvasKind),atlasSharedCanvas:{},ATLAS_HISTORY:{active:()=>!!c.history},ATLAS_PROJECTS:{isBusy:()=>!!c.busy},ATLAS_EVIDENCE:{couplingNodeRadius},atlasWorkspaceShell:{refresh(){calls.push('refresh');}},dispatchEvent:event=>events.push(event.type),document:{getElementById:get,body:{classList:{contains:()=>false,toggle(){}}}},representation:{value:'network',replaceChildren(){}},externalPacket:{},themeData:null,mapVisibility:{hiddenClusters:new Set()},importedClusterLayouts:new WeakSet(),renderRetainedNativeAutoCPM(){},canvasMode(){},mountMapVisibility(){},view(){},render(){calls.push('render');},fit(){calls.push('fit');},overview(){},requestAnimationFrame(){},sourceThemeMap:()=>false,requestThemes(){},requestCouplingThemes(){},selectNode(){},selectEdge(){},restoredTagFilter:null,restoredImportanceFilter:null};c.window=c;vm.createContext(c);
 vm.runInContext(fs.readFileSync('public/conservative-atlas/cluster-layout.js','utf8'),c);vm.runInContext(fs.readFileSync('public/conservative-atlas/saved-cluster-layout.js','utf8'),c);
 for(const name of ['validGroupArrangement','separateClusters','nodeBaseRadius','radius','captureCanvas','restoreCanvas'])vm.runInContext(production(name),c);
 for(const name of ['canvasControlIds','canvasTextIds'])vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith('const '+name+'=')),c);
 for(const name of ['groupSpacing','groupArrangement','canArrangeGroups'])vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith('window.atlasSharedCanvas.'+name+'=')),c);
 vm.runInContext(source.match(/window\.atlasSharedCanvas\.setGroupSpacing=[\s\S]*?\r?\n\};/)[0],c);c.atlasSharedCanvas.captureProject=c.captureCanvas;c.atlasSharedCanvas.restore=c.restoreCanvas;c.atlasSharedCanvas.graph=()=>c.graph;
 return {c,calls,events,get};
}

test('explicit spacing changes arrange only the current geometry, report success and retain the scientific result',()=>{
 const h=fixture(),before=science(h.c.graph);assert.equal(h.c.atlasSharedCanvas.canArrangeGroups(),true);const receipt=h.c.atlasSharedCanvas.setGroupSpacing('spacious');assert.equal(receipt.gap,140);assert.equal(h.c.atlasSharedCanvas.groupSpacing(),'spacious');assert.equal(science(h.c.graph),before);assert.deepEqual(h.calls,['render','fit','refresh']);assert.deepEqual(h.events,['atlas:display-changed']);
});

test('timelines, inactive panels, loading maps and missing layout helpers never rearrange retained coordinates',()=>{
 for(const change of [c=>{c.history=true;},c=>{c.graph.historiography={};},c=>{c.graph.canvasKind='historiography';},c=>{c.panel=true;},c=>{c.busy=true;},c=>{c.ATLAS_CLUSTER_LAYOUT=undefined;},c=>{c.graph.nodes.forEach(n=>{n.cluster=1;});}]){const h=fixture();change(h.c);const before=structuredClone(h.c.graph);assert.equal(h.c.atlasSharedCanvas.canArrangeGroups(),false,String(change));assert.equal(h.c.atlasSharedCanvas.setGroupSpacing('compact'),false);assert.deepEqual(h.c.graph,before);assert.deepEqual(h.calls,[]);assert.deepEqual(h.events,[]);}
});

test('failed or invalid spacing leaves geometry, selected preset and saved-view events unchanged',()=>{
 const h=fixture();h.c.graph.nodes[1].x=NaN;const before=structuredClone(h.c.graph);assert.throws(()=>h.c.atlasSharedCanvas.setGroupSpacing('spacious'),/finite/);assert.deepEqual(h.c.graph,before);assert.equal(h.c.groupSpacing,'comfortable');assert.deepEqual(h.events,[]);assert.throws(()=>h.c.atlasSharedCanvas.setGroupSpacing('unknown'),/Choose Compact/);
});

test('full captured views preserve their chosen preset, custom positions and camera when restored',()=>{
 const h=fixture();h.c.atlasSharedCanvas.setGroupSpacing('compact');h.c.graph.nodes[0].x=777;h.c.state.zoom=2.5;h.c.state.tx=-30;h.c.state.ty=99;const saved=structuredClone(h.c.captureCanvas()),positions=saved.graph.nodes.map(n=>[n.x,n.y]);assert.equal(saved.groupSpacing,'compact');h.c.groupSpacing='spacious';h.calls.length=0;h.events.length=0;h.c.restoreCanvas(saved);assert.equal(h.c.groupSpacing,'compact');assert.deepEqual(h.c.graph.nodes.map(n=>[n.x,n.y]),positions);assert.equal(h.c.state.zoom,2.5);assert.equal(h.c.state.tx,-30);assert.equal(h.c.state.ty,99);assert.deepEqual(h.calls,['render','refresh']);assert.deepEqual(h.events,[]);
});

test('saved native display replays its own spacing silently before restoring its camera',()=>{
 const h=fixture();h.c.remote={};vm.runInContext(production('restoreDisplay',multiuser),h.c);h.c.restoreDisplay({groupSpacing:'spacious',groupArrangement:{version:1,spacing:'spacious',nodeScale:10},controls:{nodeScale:{value:'18'}},state:{zoom:1.25,tx:22,ty:33,width:980,height:700},threeDCamera:{position:[1,2,3]}});assert.equal(h.c.groupSpacing,'spacious');assert.equal(h.c.state.zoom,1.25);assert.equal(h.c.state.tx,22);assert.equal(h.c.state.ty,33);assert.equal(h.calls.filter(x=>x==='render').length,2);assert(!h.calls.includes('fit'));assert.deepEqual(h.events,[]);assert.deepEqual(h.c.remote.pendingCamera,{position:[1,2,3]});assert.equal(h.c.atlasSharedCanvas.groupArrangement().nodeScale,10);assert.equal(h.get('nodeScale').value,'18','the later glyph-size control is restored separately from arrangement scale');
});

test('an old spacing label without an arrangement recipe never rearranges saved custom coordinates',()=>{
 const h=fixture(),before=h.c.graph.nodes.map(n=>[n.x,n.y]);h.c.remote={};vm.runInContext(production('restoreDisplay',multiuser),h.c);h.c.restoreDisplay({groupSpacing:'comfortable',groupArrangement:null,controls:{nodeScale:{value:'6'}},state:{zoom:2,tx:3,ty:4}});assert.deepEqual(h.c.graph.nodes.map(n=>[n.x,n.y]),before);assert.equal(h.c.atlasSharedCanvas.groupArrangement(),null);assert.deepEqual(h.events,[]);
});

test('actual renderer and fit use the reserved world glyph sizes at normal and overview zoom',()=>{
 for(const coupling of [false,true]){const h=fixture();if(coupling)h.c.graph.canvasKind='coupling';h.c.ATLAS_CLUSTER_LAYOUT.layout(h.c.graph,{coupling,nodeScale:18});vm.runInContext(production('fit'),h.c);h.c.fit();assert(h.c.state.zoom>0&&h.c.state.zoom<1);
  for(const n of h.c.nodes){const r=h.c.radius(n),x=n.x*h.c.state.zoom+h.c.state.tx,y=n.y*h.c.state.zoom+h.c.state.ty;assert(x-r>=0&&x+r<=h.c.state.width,'node glyph fits horizontally');assert(y-r>=0&&y+r<=h.c.state.height,'node glyph fits vertically');}
  const node=h.c.nodes[0];h.c.state.zoom=.2;const base=h.c.nodeBaseRadius(node);assert.equal(h.c.radius(node),coupling?couplingNodeRadius(node.citations,18,.2):Math.max(.7,base*.2));
 }
});

test('legacy workspace spacing remains bound to the exact saved finding instead of an absent result id',async()=>{
 const h=fixture();h.c.graph._legacyFindingId='legacy-a';h.c.graph._projectId='p';Object.assign(h.c,{project:{id:'p'},packet:{corpusId:'evidence'},workspaceExtras:{},restoring:false,readOnly:true,busySaving:false,pendingSave:false,revision:0,evidenceId:'evidence',captureDisplay:()=>({groupSpacing:'spacious'}),errorMessage:e=>e.message,message(){}});let request;h.c.api=async(_path,_method,value)=>{request=value;return {revision:1};};vm.runInContext(production('saveWorkspace',multiuser),h.c);await h.c.saveWorkspace();assert.equal(request.state.findingId,'legacy-a');assert.equal(request.state.resultId,null);assert.equal(request.state.display.groupSpacing,'spacious');
});

test('3D saved camera is rearmed after the initial restore consumes it and before geometry replay',()=>{
 const h=fixture(),seen=[];h.c.remote={};const restore=h.c.atlasSharedCanvas.restore;h.c.atlasSharedCanvas.restore=value=>{restore(value);seen.push(structuredClone(h.c.remote.pendingCamera));h.c.remote.pendingCamera=null;};
 const arrange=h.c.atlasSharedCanvas.setGroupSpacing;h.c.atlasSharedCanvas.setGroupSpacing=(value,options)=>{seen.push(structuredClone(h.c.remote.pendingCamera));const result=arrange(value,options);h.c.remote.pendingCamera=null;return result;};
 vm.runInContext(production('restoreDisplay',multiuser),h.c);const camera={position:[2,4,8],target:[0,1,0]};h.c.restoreDisplay({groupArrangement:{version:1,spacing:'compact',nodeScale:10},threeDCamera:camera});assert.deepEqual(seen,[camera,camera]);assert.deepEqual(h.events,[]);assert(!h.calls.includes('fit'));
});

test('semantic setup captures the parent spacing before resetting a fresh child layout',()=>{
 const h=fixture();h.c.groupSpacing='spacious';h.c.semanticParent=null;h.c.ATLAS_EVIDENCE={showEntityWorkspace(){},cancelCanvasReliability(){}};h.c.entityAdapter=()=>({sync(){throw Error('stop after assigning the child');}});vm.runInContext(production('showSemanticCanvas'),h.c);
 assert.throws(()=>h.c.showSemanticCanvas({canvasKind:'semantic',nodes:[]}),/stop after/);assert.equal(h.c.semanticParent.groupSpacing,'spacious');assert.equal(h.c.groupSpacing,'comfortable');
});
