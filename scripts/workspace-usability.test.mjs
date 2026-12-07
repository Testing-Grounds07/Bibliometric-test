import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync('public/conservative-atlas/workspace-usability.js','utf8');
function harness(document={}){const window={};vm.runInNewContext(source,{window,document});return window.ATLAS_USABILITY;}
test('new project never presents another project map or original baseline as its own',()=>{
 const api=harness(),project={id:'new',name:'New project'};
 for(const packet of [null,{projectId:'old',name:'Other project'}]){const state=api.presentation({project,packet,mapName:'Old saved finding'});assert.equal(state.empty,true);assert.equal(state.title,'New project · BiblioMap');}
 assert.equal(api.presentation({project,packet:{projectId:'new'},mapName:'Saved finding'}).title,'Saved finding · New project · BiblioMap');
 assert.equal(api.presentation({project:{...project,name:'Renamed'},packet:{projectId:'new'}}).title,'Renamed · BiblioMap');
 assert.equal(api.presentation({project,packet:null,original:true}).empty,false);
 assert.equal(api.presentation({project,packet:null,original:true}).title,'Adaptive leadership · BiblioMap');
});
test('filter impact distinguishes metadata records, final sources and method-specific nodes',()=>{
 const api=harness(),packet={counts:{included:52,excluded:148,unknown:0},evidence:{articles:Array(51).fill({})},graph:{method:'cocitation',nodes:Array(79),threshold:3,minimumSupport:2}};
 assert.match(api.filterImpact(packet),/52 source records included/);assert.match(api.filterImpact(packet),/51 frozen source records/);assert.match(api.filterImpact(packet),/79 cited works.*≥3.*≥2/);
 for(const kind of ['coupling','semantic','collaboration','historiography']){const text=api.filterImpact({...packet,graph:{canvasKind:kind,nodes:Array(4)}});assert.doesNotMatch(text,/cited works|undefined|≥/);assert.match(text,/4 items/);}
});
function hit(kind,id,svg){const item={dataset:{[kind]:id},owner:svg};return {closest:()=>item};}
test('overlap choices are independent of paint order and node/label duplicates collapse',()=>{
 const svg={contains:item=>item.owner===svg},a=hit('node','A',svg),b=hit('node','B',svg),label=hit('label','A',svg),edge=hit('edge','A|B',svg),other=hit('node','hidden',{}),api=harness();
 const read=items=>JSON.parse(JSON.stringify(api.hitCandidates(items,svg)));
 assert.deepEqual(read([b,edge,label,a,other]),[{kind:'node',id:'A'},{kind:'node',id:'B'}]);
 assert.deepEqual(read([other,a,label,edge,b]),read([b,edge,label,a,other]));
 assert.deepEqual(read([edge]),[{kind:'edge',id:'A|B'}]);
});
test('hit selection uses actual browser screen hit tests rather than line chords',()=>{
 let point;const svg={contains:item=>item.owner===svg},curve=hit('edge','curved|edge',svg),api=harness({elementsFromPoint:(x,y)=>{point=[x,y];return [curve];}});
 assert.equal(api.targets({clientX:120,clientY:90},svg)[0].id,'curved|edge');assert.deepEqual(point,[120,90]);
});
test('delayed saved-map response cannot install another project canvas',async()=>{
 const projects=readFileSync('public/conservative-atlas/workspace-projects.js','utf8');const start=projects.indexOf(' async function openSnapshot('),end=projects.indexOf('\n function updateProjectContext()',start);
 let complete;const context={project:{id:'old'},projectGeneration:1,snapshotGeneration:0,working:false,jobId:null,buildGeneration:0,message(){},api:()=>new Promise(resolve=>complete=resolve),window:{atlasSharedCanvas:{installSavedSnapshot(){throw Error('Stale map was installed');}}}};
 vm.createContext(context);vm.runInContext(projects.slice(start,end),context);const pending=context.openSnapshot('saved');context.project={id:'new'};context.projectGeneration++;complete({snapshot:{graph:{}},packet:{}});await pending;
 assert.equal(context.buildGeneration,0);
});
test('overlapping target chooser never selects until the exact choice is activated',()=>{
 const nodes=[],elements=[],svg={contains:item=>item.owner===svg};let selected=null,cleared=0,shown=null;
 function element(tag){const node={tag,children:[],append(...items){this.children.push(...items);},focus(){this.focused=true;},replaceChildren(...items){this.children=items;}};nodes.push(node);return node;}
 const detail=element('div'),document={elementsFromPoint:()=>elements,createElement:element,getElementById:()=>detail},window={atlasWorkspaceShell:{show:value=>shown=value}};
 vm.runInNewContext(source,{window,document});elements.push(hit('node','A',svg),hit('node','B',svg));
 window.ATLAS_USABILITY.choose({clientX:10,clientY:20},{kind:'node',id:'A'},{svg,valid:()=>true,clear:()=>cleared++,select:item=>selected=item.id,label:item=>item.id});
 assert.equal(selected,null);assert.equal(cleared,1);assert.equal(shown,'inspect');assert.equal(detail.children[0].focused,true);detail.children[2].children[1].onclick();assert.equal(selected,'B');
});
