import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=fs.readFileSync('public/conservative-atlas/app.js','utf8');
const helper=fs.readFileSync('public/conservative-atlas/saved-cluster-layout.js','utf8');
function production(name){const lines=app.split(/\r?\n/),start=lines.findIndex(line=>line.startsWith('function '+name+'('));assert(start>=0,name);for(let end=start;end<lines.length;end++){const source=lines.slice(start,end+1).join('\n');try{new vm.Script(source);return source;}catch{}}throw Error(name);}
function graph(step=2.39996){
 return {method:'cocitation',legacyCanvas:{version:1,refitted:false},nodes:Array.from({length:7},(_,i)=>({id:'W'+(i+1),cluster:i<3?1:i<6?2:0,x:Math.cos(i*step)*Math.sqrt(i+1)*32,y:Math.sin(i*step)*Math.sqrt(i+1)*32,citations:i+1,title:'Retained title '+i})),links:[{source:'W1',target:'W2',strength:.25,count:2,articles:['S1']},{source:'W2',target:'W4',strength:.5,count:3,articles:['S1','S2']}],stats:{nodes:7,edges:2,clusters:2},clustering:{algorithm:'leiden',quality:12.5,resolution:.1052},bundles:[{id:'b',members:['W1','W2','W4'],articles:['S1']}],clusterTagAnnotation:{annotationId:'original',clusters:[{clusterId:'1',tags:['Saved','Tags']}]} };
}
const science=g=>JSON.stringify({...g,nodes:g.nodes.map(({x,y,...node})=>node)});
const positions=g=>g.nodes.map(node=>[node.x,node.y]);
function fixture(){
 const controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{value:'',options:[],textContent:'',checked:false,setAttribute(){},replaceChildren(...items){this.options=items;}});return controls.get(id);};
 const sequence=[],context={graph:null,index:null,state:{selected:null,selectedEdge:null,method:'cocitation',view:'network',zoom:1,tx:490,ty:350,width:980,height:700},Map,Set,WeakSet,structuredClone,console,$:control,Option:class{constructor(text,value){this.text=text;this.value=value;}},externalPacket:{},representation:{value:'network',replaceChildren(){}},themeData:null,mapVisibility:{hiddenClusters:new Set()},importedClusterLayouts:new WeakSet(),document:{body:{classList:{toggle(){},contains(){return false;}}}},restoredImportanceFilter:null,restoredTagFilter:null,isCoupling:()=>context.graph?.canvasKind==='coupling',isEntityMap:()=>['semantic','collaboration'].includes(context.graph?.canvasKind),renderRetainedNativeAutoCPM(){},canvasMode(){},mountMapVisibility(){},view(){},render(){sequence.push('render');},fit(){sequence.push('fit');context.state.zoom=.5;context.state.tx=400;context.state.ty=300;},overview(){},sourceThemeMap:()=>false,requestThemes(){},requestCouplingThemes(){},requestAnimationFrame(){},selectNode(){},selectEdge(){}};
 context.window=context;context.groupArrangements=new WeakMap();vm.createContext(context);vm.runInContext(helper,context);vm.runInContext(production('validGroupArrangement'),context);vm.runInContext(production('separateClusters'),context);
 const actual=context.separateClusters;context.separateClusters=()=>{sequence.push('layout');actual();};
 for(const declaration of ['canvasControlIds','canvasTextIds'])vm.runInContext(app.split(/\r?\n/).find(line=>line.startsWith('const '+declaration+'=')),context);
 vm.runInContext(production('captureCanvas'),context);vm.runInContext(production('restoreCanvas'),context);
 return {context,sequence,api:context.ATLAS_SAVED_CLUSTER_LAYOUTS,restore(saved){context.restoreCanvas(saved);},arrange(g){context.graph=g;context.index=new Map(g.nodes.map(node=>[node.id,node]));return ()=>context.separateClusters();}};
}
const session=g=>({graph:g,controls:{},texts:{},state:{selected:null,selectedEdge:null,view:'network',zoom:1,tx:490,ty:350,width:980,height:700},hiddenClusters:[],hideUnlinked:false,minimumClusterSize:1});

test('both exact historical initializers use the actual display layout while analytical fields remain unchanged',()=>{
 for(const step of [2.39996,2.399963229728653]){
  const h=fixture(),g=graph(step),before=science(g),old=positions(g),saved=session(g);assert.equal(h.api.restore(saved,h.arrange(g)),true);assert.notDeepEqual(positions(g),old);assert.equal(science(g),before);assert(g.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
  const center=id=>{const members=g.nodes.filter(n=>n.cluster===id);return {x:members.reduce((a,n)=>a+n.x,0)/members.length,y:members.reduce((a,n)=>a+n.y,0)/members.length};},one=center(1),two=center(2);assert(Math.hypot(one.x-two.x,one.y-two.y)>100,'saved groups have separate visual centers');
  assert.equal(h.api.capture(g).source,step===2.39996?'workspace-spiral':'legacy-spiral');assert.equal(Object.hasOwn(g,'clusterLayout'),false);
 }
});

test('legacy repair preserves any genuinely moved coordinate and rejects mixed initializer formulas',()=>{
 for(const coordinate of ['x','y']){const h=fixture(),g=graph();g.nodes[3][coordinate]+=.01;const before=structuredClone(g);assert.equal(h.api.restore(session(g),()=>assert.fail('edited positions must survive')),false);assert.deepEqual(g,before);}
 const h=fixture(),g=graph(),other=graph(2.399963229728653);g.nodes[4].x=other.nodes[4].x;g.nodes[4].y=other.nodes[4].y;assert.equal(h.api.restore(session(g),()=>assert.fail('one initializer must explain every node')),false);
});

test('ordinary saved maps, missing stats, single-group maps and method-specific layouts are excluded',()=>{
 const variants=[g=>{delete g.legacyCanvas;},g=>{delete g.stats;},g=>{g.stats.clusters=1;},g=>{for(const n of g.nodes)n.cluster=1;},g=>{g.canvasKind='historiography';g.method='direct_citation';},g=>{g.historiography={};},g=>{g.canvasKind='semantic';},g=>{g.canvasKind='collaboration';},g=>{g.studyDisplay={};g.engineDefinition={method:'direct_citation'};},g=>{g.nodes[2].x=NaN;}];
 for(const mutate of variants){const h=fixture(),g=graph();mutate(g);assert.equal(h.api.restore(session(g),()=>assert.fail('out-of-scope map must not be laid out')),false);assert.equal(h.api.capture(g),null);}
});

test('older saved findings without an adapter flag require both exact finding and project identities',()=>{
 const h=fixture(),g=graph();delete g.legacyCanvas;g._legacyFindingId='finding';g._projectId='project';assert.equal(h.api.restore(session(g),h.arrange(g)),true);
 for(const missing of ['_legacyFindingId','_projectId']){const h=fixture(),g=graph();delete g.legacyCanvas;g._legacyFindingId='finding';g._projectId='project';delete g[missing];assert.equal(h.api.restore(session(g),()=>assert.fail('both saved-finding identities are required')),false);}
});

test('saved entity initializer recognition uses original assigned-node indices and preserves packed clone markers',()=>{
 for(const kind of ['semantic','collaboration']){
  const h=fixture(),g=graph();delete g.legacyCanvas;g.canvasKind=kind;g[kind]={kind:kind==='semantic'?'topics':'authors'};
  g.nodes.forEach((node,index)=>{node.x=Math.cos(index*2.399963229728653)*40*Math.sqrt(index+1);node.y=Math.sin(index*2.399963229728653)*40*Math.sqrt(index+1);});g.nodes[1].cluster=0;g.nodes[1].x=1000;g.nodes[1].y=1000;g.nodes[6].x=-1000;g.nodes[6].y=1000;
  const before=science(g);assert.equal(h.api.restore(session(g),h.arrange(g)),true);assert.equal(science(g),before);const marker=h.api.capture(g);assert.equal(marker.source,'entity-spiral');const clone=structuredClone({...session(g),clusterLayout:marker});clone.graph.nodes[0].x=555;clone.state.zoom=4;assert.equal(h.api.restore(clone,()=>assert.fail('completed entity markers survive a clone')),false);assert.equal(h.api.capture(clone.graph).source,'entity-spiral');assert.equal(clone.graph.nodes[0].x,555);
 }
});

test('saved entity custom coordinates, custom cameras and unsupported layouts never enter citation packing',()=>{
 for(const change of [g=>{g.nodes[2].x+=.01;},(_g,s)=>{s.state.zoom=2;},g=>{delete g.stats;},g=>{g.historiography={};}]){
  const h=fixture(),g=graph();g.canvasKind='semantic';g.semantic={kind:'topics'};g.nodes.forEach((node,index)=>{node.x=Math.cos(index*2.399963229728653)*40*Math.sqrt(index+1);node.y=Math.sin(index*2.399963229728653)*40*Math.sqrt(index+1);});const saved=session(g);change(g,saved);assert.equal(h.api.restore(saved,()=>assert.fail('custom entity view must be preserved')),false);
 }
});

test('old unmarked legacy cameras are preserved unless absent or explicitly neutral with known dimensions',()=>{
 for(const change of [{zoom:2},{tx:123},{ty:100},{width:0},{height:null},{zoom:'1'},{width:undefined},{height:undefined}]){
  const h=fixture(),saved=session(graph());Object.assign(saved.state,change);const before=structuredClone(saved);assert.equal(h.api.restore(saved,()=>assert.fail('deliberately saved or unverifiable camera must survive')),false);assert.deepEqual(saved,before);
 }
 for(const state of [undefined,{}, {zoom:1,width:980,height:700},{tx:490,ty:350,width:980,height:700}]){const h=fixture(),g=graph();assert.equal(h.api.restore({graph:g,state},h.arrange(g)),true);}
 const h=fixture(),saved=session(graph());saved.state.zoom=2;h.restore(saved);assert.deepEqual(h.sequence,['render']);assert.equal(h.context.state.zoom,2);assert.equal(h.context.state.tx,490);assert.equal(h.context.state.ty,350);
});

test('cloned session markers preserve coordinates and bind exact memberships while ignoring title changes',()=>{
 const h=fixture(),g=graph();h.api.restore(session(g),h.arrange(g));const marker=h.api.capture(g),cloned=structuredClone({graph:g,clusterLayout:marker});cloned.graph.nodes[0].x=777;cloned.graph.nodes[0].title='Display title changed';const before=positions(cloned.graph);assert.equal(h.api.restore(cloned,()=>assert.fail('captured layout is already applied')),false);assert.deepEqual(positions(cloned.graph),before);assert.equal(h.api.capture(cloned.graph).membershipKey,marker.membershipKey);
 const changed=graph();changed.nodes[0].cluster=2;assert.equal(h.api.restore({graph:changed,clusterLayout:marker},h.arrange(changed)),true,'a marker for a different grouping cannot suppress the recognized initial layout');assert.notEqual(h.api.capture(changed).membershipKey,marker.membershipKey);
});

test('failed or nonfinite display layout rolls back positions and remains eligible for an explicit retry',()=>{
 const h=fixture(),g=graph(),before=positions(g);assert.throws(()=>h.api.restore(session(g),()=>{g.nodes[0].x=99;g.nodes[1].y=Infinity;}),/invalid display positions/);assert.deepEqual(positions(g),before);assert.equal(h.api.capture(g),null);
 assert.throws(()=>h.api.restore(session(g),()=>{g.nodes[0].y=123;throw Error('layout failed');}),/layout failed/);assert.deepEqual(positions(g),before);assert.equal(h.api.restore(session(g),h.arrange(g)),true);
});

test('actual app restoration arranges before rendering once and captures the marker outside the scientific graph',()=>{
 const h=fixture(),g=graph(),before=science(g);h.restore(session(g));assert.deepEqual(h.sequence,['layout','render','fit']);assert.equal(science(g),before);const captured=h.context.captureCanvas();assert.equal(captured.clusterLayout.policy,'saved-cluster-pack-v1');assert.equal(captured.graph,g);assert.equal(Object.hasOwn(captured.graph,'clusterLayout'),false);
});

test('actual capture → clone → restore preserves later user positions and camera without a second layout or fit',()=>{
 const h=fixture();h.restore(session(graph()));h.context.graph.nodes[0].x=1234;h.context.state.zoom=2.75;h.context.state.tx=-42;h.context.state.ty=987;const captured=structuredClone(h.context.captureCanvas()),before=positions(captured.graph);h.sequence.length=0;h.restore(captured);assert.deepEqual(h.sequence,['render']);assert.deepEqual(positions(h.context.graph),before);assert.equal(h.context.state.zoom,2.75);assert.equal(h.context.state.tx,-42);assert.equal(h.context.state.ty,987);
 const again=structuredClone(h.context.captureCanvas());h.sequence.length=0;h.restore(again);assert.deepEqual(h.sequence,['render']);assert.deepEqual(positions(h.context.graph),before);assert.equal(h.context.state.zoom,2.75);
});

test('unmarked standalone imports retain historical first-open policy; captured markers prevent subsequent clone relayout',()=>{
 const h=fixture(),g=graph();delete g.legacyCanvas;g._backend='independent-bnr-standalone';g.importedStandalone={objective:'modularity'};g.canvasKind='coupling';g.nodes[0].x=999;
 const saved=session(g);saved.state.zoom=3;assert.equal(h.api.restore(saved,h.arrange(g)),true,'standalone compatibility is intentionally broader than the new legacy repair');const clone=structuredClone({graph:g,clusterLayout:h.api.capture(g)});clone.graph.nodes[0].x=555;assert.equal(h.api.restore(clone,()=>assert.fail('new standalone saves carry the applied marker')),false);assert.equal(clone.graph.nodes[0].x,555);
});
