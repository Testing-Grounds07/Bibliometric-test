import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createClusterTags,installClusterTags,tagTarget,tagBinding,tagRow,tagSearch,tagFilterMatches,labelReviewText} from '../public/conservative-atlas/cluster-tags-ui.js';
import {officialName,decorateClusterLabels} from '../public/conservative-atlas/cluster-tags.js';

const graph=()=>({_projectId:'p',_studyView:{resultId:'a'.repeat(64),step:'groups',run:2,layer:1},nodes:[{id:'a',cluster:1,label:'First paper',degree:1},{id:'b',cluster:2,label:'Second paper',degree:1}],links:[{source:'a',target:'b',count:3}]});
const decorate=rows=>({mapId:'b'.repeat(64),...decorateClusterLabels(rows,{mapId:'b'.repeat(64)})});
const envelope=g=>({schema_version:'bnr.cluster-tags.v1',target:tagTarget(g),selectionChecksum:'bound',revision:1,annotationId:'tags-1',...decorate([{clusterId:'1',membershipChecksum:'one',tags:['Shared foundations','Group practice','Third searchable tag','Fourth tag'],provenance:{method:'retained-text'}},{clusterId:'2',membershipChecksum:'two',tags:['Other studies'],provenance:{method:'retained-text'}}])});
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function harness({edit=false,response,read}={}){let active=graph();const requests=[],paint=[];const controller=createClusterTags({currentGraph:()=>active,canEdit:()=>edit,key:()=> 'key',changed:g=>paint.push(g),api:async(project,path,method,input)=>{requests.push({project,path,method,input});return read?read(active,path,input):response||envelope(active);}});return {controller,requests,paint,get graph(){return active;},set graph(g){active=g;}};}

test('tag bindings preserve exact project/result/step/run/layer and legacy finding identity',()=>{
 const g=graph();assert.deepEqual(tagBinding(g),{projectId:'p',target:{resultId:'a'.repeat(64),step:'groups',run:2,layer:1}});
 assert.deepEqual(tagTarget({...g,_legacyFindingId:'saved-finding'}),{findingId:'saved-finding'});assert.equal(tagBinding({}),null);
 assert.equal(officialName([],7),'C7');assert.equal(officialName(['Only one'],7),'C7 · Only one');assert.equal(officialName(['A','B','C'],7),'C7 · A / B');
});
test('viewer reads saved official names with all tags searchable and no generation request',async()=>{
 const h=harness(),before=JSON.stringify({nodes:h.graph.nodes,links:h.graph.links});await h.controller.select(h.graph).loading;
 assert.equal(tagRow(h.graph,1).officialName,'C1 · Shared foundations / Group practice');assert.equal(tagSearch(h.graph,1,'third SEARCHABLE'),true);assert.equal(tagSearch(h.graph,2,'third'),false);
 assert.equal(tagFilterMatches(h.graph,1,['no match','Fourth tag']),true);assert.equal(tagFilterMatches(h.graph,2,['Fourth tag']),false);assert.equal(h.requests.length,1);assert.equal(h.requests[0].path,'tags/read');assert.equal(JSON.stringify({nodes:h.graph.nodes,links:h.graph.links}),before);
});
test('editor creates only missing annotations using the read selection checksum',async()=>{
 const h=harness({edit:true,read:async(g,path,input)=>path==='tags/read'?{...envelope(g),annotationId:null,clusters:[]}:envelope(g)});await h.controller.select(h.graph).loading;
 assert.deepEqual(h.requests.map(r=>r.path),['tags/read','tags/ensure']);assert.equal(h.requests[1].input.expectedSelectionChecksum,'bound');assert.equal(h.requests[1].input.idempotencyKey,'key');
 const saved=harness({edit:true});await saved.controller.select(saved.graph).loading;assert.deepEqual(saved.requests.map(r=>r.path),['tags/read']);
});
test('late tag reads cannot paint or attach the prior project/result selection',async()=>{
 const waiting=deferred(),h=harness({edit:true,read:()=>waiting.promise}),old=h.graph,s=h.controller.select(old);h.graph={...graph(),_projectId:'different'};h.controller.select({});waiting.resolve(envelope(old));await s.loading;
 assert.equal(old.clusterTagAnnotation,undefined);assert.equal(h.graph.clusterTagAnnotation,undefined);assert.equal(h.paint.length,0);assert.equal(h.requests.length,1);
});
test('wrong target, unknown/duplicate groups, changed official name, and invalid ordered tags fail closed',async()=>{
 for(const alter of [e=>e.target.run=0,e=>e.clusters[0].clusterId='9',e=>e.clusters.push(e.clusters[0]),e=>e.clusters[0].officialName='Unrelated AI name',e=>e.clusters[0].tags=[' tag '],e=>delete e.clusters[0].membershipChecksum]){
  const h=harness(),e=envelope(h.graph);alter(e);const bad=harness({response:e}),s=bad.controller.select(bad.graph);await s.loading;assert.match(s.error,/match|format|Composite labels|Tags must|Choose at/);assert.equal(bad.graph.clusterTagAnnotation,undefined);
 }
});
test('filters restore only for the exact result selection and remain separate from scientific settings',async()=>{
 const h=harness();await h.controller.select(h.graph).loading;h.controller.setFilter(h.graph,['Fourth tag']);const saved=h.controller.capture(h.graph);assert.equal(h.controller.accepts(h.graph,1),true);assert.equal(h.controller.accepts(h.graph,2),false);
 const reopened=structuredClone(h.graph);h.graph=reopened;h.controller.restore(reopened,saved);await h.controller.state(reopened).loading;assert.deepEqual(h.controller.capture(reopened),saved);
 h.graph={...graph(),_studyView:{...graph()._studyView,run:3}};h.controller.restore(h.graph,saved);await h.controller.state(h.graph).loading;assert.deepEqual(h.controller.capture(h.graph).tags,[]);assert.equal(h.controller.accepts(h.graph,2),true);assert.equal(h.graph.appliedSettings,undefined);
});
test('an unsupported map clears selection and cannot borrow prior tags',async()=>{
 const h=harness();await h.controller.select(h.graph).loading;h.controller.setFilter(h.graph,['Fourth tag']);h.graph={nodes:[]};assert.equal(h.controller.select(h.graph),null);assert.equal(h.controller.capture(h.graph),null);assert.equal(tagSearch(h.graph,1,'Fourth'),false);
});
test('missing viewer tags are an honest empty state, while late editor capability permits exact preparation',async()=>{
 let editable=false,active=graph();const calls=[];const controller=createClusterTags({currentGraph:()=>active,canEdit:()=>editable,key:()=> 'fresh-key',api:async(project,path)=>{calls.push(path);return path==='tags/read'?{...envelope(active),annotationId:null,revision:0,clusters:[],missing:true,supported:true}:envelope(active);}});
 const state=controller.select(active);await state.loading;assert.equal(state.status,'No saved cluster tags yet.');assert.deepEqual(calls,['tags/read']);editable=true;await controller.select(active).loading;assert.deepEqual(calls,['tags/read','tags/read','tags/ensure']);assert.equal(tagRow(active,1).tags.length,4);
});
test('a graph from another active project cannot initiate reads or tag preparation',()=>{
 const h=harness({edit:true}),old=h.graph;h.graph={...graph(),_projectId:'next'};assert.equal(h.controller.select(old),null);assert.equal(h.requests.length,0);
});

const source=fs.readFileSync('public/conservative-atlas/app.js','utf8');
function production(name){const lines=source.split(/\r?\n/),start=lines.findIndex(line=>line.startsWith('function '+name+'('));assert(start>=0,name);for(let end=start;end<lines.length;end++){const candidate=lines.slice(start,end+1).join('\n');try{new vm.Script(candidate);return candidate;}catch{}}assert.fail(name);}
test('actual map query matches third tags, and tag filters intersect existing cluster/size/edge restrictions',()=>{
 const g=graph();g.clusterTagAnnotation=envelope(g);const controls={query:{value:''},cluster:{value:'all'},minEdge:{value:'1'},edgeDisplay:{value:'all'}};
 const context={displayNode:node=>node,graph:g,nodes:[],links:[],window:{ATLAS_CLUSTER_TAGS:{search:tagSearch,accepts:(value,cluster)=>tagFilterMatches(value,cluster,['Fourth tag'])},ATLAS_EVIDENCE:{clusterSizeFilter:()=>({hiddenClusters:new Set()})}},$:id=>controls[id],mapVisibility:{minimumClusterSize:1,hiddenClusters:new Set()},isMapNodeVisible:()=>true,filteredClusters:null,isEntityMap:()=>false,isFocusBridge:()=>false,isBundleEdge:()=>false,Set,Map};
 vm.createContext(context);vm.runInContext(production('matchesMapQuery')+'\n'+production('visible'),context);
 assert.equal(context.matchesMapQuery(g.nodes[0],'third searchable'),true);assert.equal(context.matchesMapQuery(g.nodes[1],'second paper'),true);assert.equal(context.matchesMapQuery(g.nodes[1],'third'),false);
 context.visible();assert.deepEqual([...context.nodes].map(n=>n.id),['a']);assert.equal(context.links.length,0,'no dangling links across the tag filter');controls.cluster.value='2';context.visible();assert.equal(context.nodes.length,0,'cluster selection intersects tags');
});
test('actual central label and semantic map label use the two-tag name without the previous AI heading',()=>{
 const g=graph();g.clusterTagAnnotation=envelope(g);g.projectClusterNames={1:{heading:'Previous AI heading'}};
 const context={graph:g,window:{ATLAS_CLUSTER_TAGS:{label:(value,cluster)=>tagRow(value,cluster)?.officialName,tags:(value,cluster)=>tagRow(value,cluster)?.tags},ATLAS_PROJECT_NAMES:{label:()=>{throw Error('Old AI name must not become official');}}},$:id=>({value:id==='query'?'':'ai'}),state:{selected:null,hover:null},titleCase:s=>s,legacyGroupName:c=>'Cluster '+c};
 vm.createContext(context);vm.runInContext(source.split(/\r?\n/).filter(line=>line.startsWith('const groupName=')||line.startsWith('const groupCaption=')).join('\n')+'\n'+production('semanticLabel')+'\nthis.name=groupName(1);this.caption=groupCaption(1);',context);
 assert.equal(context.name,'C1 · Shared foundations / Group practice');assert.equal(context.caption,'C1 · Shared foundations / Group practice');const label=context.semanticLabel(g.nodes[0]);assert.equal(label.heading,context.name);assert.match(label.summary,/Third searchable tag/);
});
test('actual canvas capture stores exact tag filter beside display settings, not in analysis settings',()=>{
 const g=graph(),bound={binding:tagBinding(g),tags:['Third searchable tag'],reviewOnly:false},context={graph:g,state:{},window:{ATLAS_CLUSTER_TAGS:{capture:value=>{assert.equal(value,g);return bound;}}},restoredTagFilter:null,restoredImportanceFilter:null,canvasControlIds:[],canvasTextIds:[],mapVisibility:{hideUnlinked:true,minimumClusterSize:2,hiddenClusters:new Set([9])},filteredClusters:null,pinnedCluster:null,includeConnected:false,activeBundle:null,document:{body:{classList:{contains:()=>false}}},Object,Set};
 vm.createContext(context);vm.runInContext(production('captureCanvas'),context);const captured=context.captureCanvas();assert.equal(captured.clusterTagFilter,bound);assert.deepEqual([...captured.hiddenClusters],[9]);assert.equal(captured.graph,g);assert.equal(g.appliedSettings,undefined);
});
test('a delayed tags module consumes the actual saved-display handoff exactly once before repainting',async()=>{
 const g=graph(),saved={binding:tagBinding(g),tags:['Third searchable tag'],reviewOnly:false},waiting=deferred(),controls=new Map(),control=id=>{if(!controls.has(id))controls.set(id,{value:'',setAttribute(){}});return controls.get(id);};
 const context={window:{atlasSharedCanvas:{}},graph:null,restoredTagFilter:null,restoredImportanceFilter:null,representation:{value:'network',replaceChildren(){}},index:null,state:{},$:control,externalPacket:null,mapVisibility:{},filteredClusters:null,pinnedCluster:null,includeConnected:false,activeBundle:null,document:{body:{classList:{toggle(){}}}},Option:class{},Map,Set,themeData:null,isCoupling:()=>false,isEntityMap:()=>false,importedClusterLayouts:new WeakSet(),canvasMode(){},mountMapVisibility(){},view(){},render(){},fit(){},sourceThemeMap:()=>false,requestCouplingThemes(){},requestThemes(){},overview(){},requestAnimationFrame(){}};
 context.groupArrangements=new WeakMap();vm.createContext(context);vm.runInContext(production('validGroupArrangement'),context);vm.runInContext(production('restoreCanvas'),context);context.restoreCanvas({graph:g,state:{view:'network'},controls:{},texts:{},hiddenClusters:[],clusterTagFilter:saved});assert.equal(context.restoredTagFilter,saved);
 vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith('window.atlasSharedCanvas.consumePendingTagFilter=')),context);
 const shared=context.window.atlasSharedCanvas,win={BIBLIOMAP:{active:true,canCompute:false,api:()=>waiting.promise},ATLAS_PROJECTS:{activeProject:()=>({id:'p'})},atlasSharedCanvas:shared,addEventListener(){}};shared.graph=()=>context.graph;let firstPaint;
 shared.refreshTags=()=>{firstPaint??=win.ATLAS_CLUSTER_TAGS.controller.capture(g);};const previous=globalThis.document;globalThis.document={getElementById:()=>null};
 try{installClusterTags(win);assert.deepEqual(firstPaint,saved);assert.equal(context.restoredTagFilter,null);assert.equal(shared.consumePendingTagFilter(),null);waiting.resolve(envelope(g));await win.ATLAS_CLUSTER_TAGS.controller.state(g).loading;assert.deepEqual(win.ATLAS_CLUSTER_TAGS.capture(g),saved);assert.equal(win.ATLAS_CLUSTER_TAGS.accepts(g,2),false);}finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
test('actual 3D selection, hover hint and asynchronous label refresh use the same official cluster caption',()=>{
 const three=fs.readFileSync('scripts/hypergraph-3d.mjs','utf8'),context={clusterName:()=> 'C1 · First tag / Second tag',selectedGroups:[],active:0,activeCluster:'1',details:{},layers:{},articleDetails:{},tracked:null,selection:{},placements:new Map(),renderRail(){},decks:[{cluster:'1',groups:[{}]}],expanded:true,hoveredCluster:'',wheelRemainder:0,hoverHint:{},sceneHost:{dataset:{}},hitAt:()=>({cluster:'1'}),captions:[],clusterSelect:{options:[{value:'1',text:''}]}};
 vm.createContext(context);vm.runInContext(three.split(/\r?\n/).find(line=>line.trim().startsWith('function updateSelection()')),context);context.updateSelection();assert.equal(context.selection.textContent,'C1 · First tag / Second tag · No complete combinations');
 vm.runInContext(three.split(/\r?\n/).find(line=>line.trim().startsWith('const hoverCluster='))+'\nthis.hover=hoverCluster;',context);context.hover({});assert.equal(context.hoverHint.textContent,'C1 · First tag / Second tag · wheel to explore 1 layers');
 context.clusterName=()=> 'C1 · Updated tag / Other tag';const refresh=three.match(/refreshLabels\(\)\{([\s\S]*?)\},captureCamera\(\)/);assert(refresh);vm.runInContext('(function(){'+refresh[1]+'})()',context);assert.match(context.selection.textContent,/^C1 · Updated tag \/ Other tag/);assert.equal(context.clusterSelect.options[0].text,'C1 · Updated tag / Other tag · 1 layers');
});

test('a third ranked tag distinguishes overlapping pairs while identical unordered full sets are flagged',async()=>{
 const h=harness(),g=h.graph;g.nodes.push({id:'c',cluster:3},{id:'d',cluster:4},{id:'e',cluster:5});
 const rows=[['Leadership','Practice','Adaptive'],['Leadership','Practice','Teams'],['Shared','Topics'],['topics','shared'],[]].map((tags,i)=>({clusterId:String(i+1),membershipChecksum:'members-'+i,tags}));
 const e={...envelope(g),...decorate(rows)},fixed=harness({response:e});fixed.graph=g;await fixed.controller.select(g).loading;
 assert.equal(tagRow(g,1).officialName,'C1 · Leadership / Adaptive');assert.equal(tagRow(g,2).officialName,'C2 · Leadership / Teams');
 assert.equal(tagSearch(g,1,'adaptive'),true);assert.equal(tagRow(g,3).labelReview.identicalTagSet,true);assert.match(labelReviewText(tagRow(g,3)),/Identical full tag set with C4/);
 fixed.controller.setReviewFilter(g,true);assert.equal(fixed.controller.accepts(g,1),false);assert.equal(fixed.controller.accepts(g,3),true);assert.equal(fixed.controller.accepts(g,4),true);assert.equal(fixed.controller.accepts(g,5),false);
 fixed.controller.setFilter(g,['Shared']);assert.equal(fixed.controller.accepts(g,3),true);assert.equal(fixed.controller.accepts(g,4),true);
 const saved=fixed.controller.capture(g);assert.equal(saved.reviewOnly,true);const reopened=structuredClone(g);fixed.graph=reopened;fixed.controller.restore(reopened,saved);await fixed.controller.state(reopened).loading;assert.deepEqual(fixed.controller.capture(reopened),saved);
 fixed.graph={...reopened,_studyView:{...reopened._studyView,run:99}};fixed.controller.restore(fixed.graph,saved);assert.equal(fixed.controller.capture(fixed.graph).reviewOnly,false);assert.deepEqual(fixed.controller.capture(fixed.graph).tags,[]);
});

test('viewer receives presentation-only composite labels without migration writes; editor persists exact migration',async()=>{
 const read=(g,path)=>({...envelope(g),storedLabelVersion:path==='tags/read'?1:2,needsLabelMigration:path==='tags/read',labelPresentationOnly:path==='tags/read'});
 const viewer=harness({read});await viewer.controller.select(viewer.graph).loading;assert.equal(tagRow(viewer.graph,1).clusterKey,'b'.repeat(64)+':C1');assert.deepEqual(viewer.requests.map(r=>r.path),['tags/read']);
 const editor=harness({edit:true,read});await editor.controller.select(editor.graph).loading;assert.deepEqual(editor.requests.map(r=>r.path),['tags/read','tags/ensure']);assert.equal(editor.requests[1].input.expectedSelectionChecksum,'bound');
});

test('composite metadata is rejected when name, selected tags, map, cluster key, peers or shared groups are altered',async()=>{
 for(const alter of [e=>e.clusters[0].labelTags.reverse(),e=>e.clusters[0].mapId='c'.repeat(64),e=>e.clusters[0].clusterKey='other:C1',e=>e.clusters[0].labelReview.needsReview=true,e=>e.labelReviewGroups.push({id:'fake',kind:'identical_tag_set',clusterIds:['1','2']})]){
  const e=envelope(graph());alter(e);const h=harness({response:e}),s=h.controller.select(h.graph);await s.loading;assert.match(s.error,/match/);assert.equal(h.graph.clusterTagAnnotation,undefined);
 }
});

test('missing viewer response can omit review groups without inventing a label or review flag',async()=>{
 const e={schema_version:'bnr.cluster-tags.v1',labelVersion:2,mapId:'b'.repeat(64),target:tagTarget(graph()),selectionChecksum:'bound',revision:0,annotationId:null,clusters:[],missing:true,supported:true,status:'missing'};
 const h=harness({response:e});await h.controller.select(h.graph).loading;assert.equal(h.controller.state(h.graph).error,'');assert.equal(tagRow(h.graph,1),null);h.controller.setReviewFilter(h.graph,true);assert.equal(h.controller.accepts(h.graph,1),false);
});

test('actual inspector shows one composite heading, full reusable tags, peers and exact map identity',async()=>{
 const g=graph(),e={...envelope(g),...decorate(['1','2'].map(clusterId=>({clusterId,membershipChecksum:'m'+clusterId,tags:['Shared','Topics']})))},make=tag=>({tag,textContent:'',children:[],append(...items){this.children.push(...items);},setAttribute(){}}),previous=globalThis.document;
 globalThis.document={createElement:make,getElementById:()=>null};
 const win={BIBLIOMAP:{active:true,canCompute:false,api:async()=>e},ATLAS_PROJECTS:{activeProject:()=>({id:'p'})},atlasSharedCanvas:{graph:()=>g,refreshTags(){}},addEventListener(){}};
 try{installClusterTags(win);await win.ATLAS_CLUSTER_TAGS.controller.state(g).loading;const parent=make('div');assert.equal(win.ATLAS_CLUSTER_TAGS.mount(parent,g,1),true);const entries=[];function visit(node){entries.push(node);for(const child of node.children||[])visit(child);}visit(parent);
  assert.deepEqual(entries.filter(n=>n.tag==='h2').map(n=>n.textContent),['C1 · Shared / Topics']);assert.equal(entries.some(n=>n.tag==='small'),false);assert.deepEqual(entries.filter(n=>n.tag==='button').map(n=>n.textContent),['Shared','Topics']);assert(entries.some(n=>n.textContent.includes('Identical full tag set with C2')));assert(entries.some(n=>n.textContent==='Map: '+'b'.repeat(64)));assert(entries.some(n=>n.textContent==='Cluster key: '+'b'.repeat(64)+':C1'));
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
