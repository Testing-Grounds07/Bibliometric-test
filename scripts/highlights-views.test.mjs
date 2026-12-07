import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const sources=Object.fromEntries(['hypergraph-3d','exploded-view','historiography-browser'].map(name=>[name,fs.readFileSync(new URL('./'+name+'.mjs',import.meta.url),'utf8')]));
function actual(module,name){const lines=sources[module].split(/\r?\n/),start=lines.findIndex(line=>line.trimStart().startsWith('function '+name+'('));assert(start>=0,name);for(let end=start;end<lines.length;end++){const source=lines.slice(start,end+1).join('\n');try{new vm.Script(source);return source;}catch{}}assert.fail(name);}
function load(module,name,context){vm.createContext(context);vm.runInContext(actual(module,name),context);return context[name];}
function element(tag,text='',className=''){return {tag,textContent:text,className,children:[],dataset:{},attributes:{},append(...items){this.children.push(...items);},setAttribute(k,v){this.attributes[k]=v;},querySelector(){return null;},classList:{toggle(){}},focus(){}};}

test('3D article stars are separate controls and cannot change the tracked article',()=>{
 const graph={nodes:[{id:'paper',label:'A paper'}]},calls=[],highlights={mountArticle(parent,value,id){assert.equal(value,graph);const button=element('button','★');button.onclick=()=>calls.push('star:'+id);parent.append(button);},decorateRow(){}};
 const context={graph,make:element,window:{ATLAS_HIGHLIGHTS:highlights},document:{createTextNode:text=>({text})},byId:new Map(graph.nodes.map(n=>[n.id,n])),articleNumbers:new Map([['paper',1]]),tracked:'',highlightArticle(){},trackArticle:id=>calls.push('track:'+id),rail:{querySelector(){}},CSS:{escape:v=>v},svgNode:()=>({}),connectors:[]};
 const row=load('hypergraph-3d','articleRow',context)('paper');assert.equal(row.children[0].tag,'button');assert.equal(row.children[1].tag,'span');assert.equal(row.children[1].dataset.highlightArticle,'paper');row.children[1].children[0].onclick();assert.deepEqual(calls,['star:paper']);row.children[0].onclick();assert.deepEqual(calls,['star:paper','track:paper']);
});

test('3D refresh updates gold rings and saved captions without rebuilding or moving the camera',()=>{
 const graph={nodes:[{id:'p',cluster:1}]},camera={position:[1,2,3],target:[4,5,6]},calls=[],marker={id:'p',important:false,outline:{material:{color:{copy:v=>calls.push(v)}}}},rail={scrollTop:47,contains:()=>false},context={graph,camera,markers:[marker],byId:new Map([['p',graph.nodes[0]]]),window:{atlasSharedCanvas:{graph:()=>graph},ATLAS_HIGHLIGHTS:{important:()=>true}},destroyed:false,gold:'gold',ink:()=> 'ink',rail,document:{activeElement:{}},captions:[{heading:true,paint:()=>calls.push('caption')}],clusterSelect:{options:[{value:'1'}]},decks:[{cluster:'1',groups:[{},{}]}],clusterName:()=> '★ C1 · One / Two',updateSelection(){calls.push('selection');rail.scrollTop=0;},leadersDirty:false,rebuild(){throw Error('Must not rebuild');},resetCamera(){throw Error('Must not reset camera');}};
 const refresh=load('hypergraph-3d','refreshHighlights',context);refresh();assert.equal(marker.important,true);assert.equal(calls[0],'gold');assert.equal(rail.scrollTop,47);assert.equal(context.clusterSelect.options[0].text,'★ C1 · One / Two · 2 layers');assert.deepEqual(camera,{position:[1,2,3],target:[4,5,6]});assert.equal(context.leadersDirty,true);
 context.window.atlasSharedCanvas.graph=()=>({});calls.length=0;refresh();assert.deepEqual(calls,[],'stale graph receives no repaint');
});

test('exploded article stars remain siblings of the locate control',()=>{
 const graph={},node={id:'p',label:'Paper'},calls=[],context={graph,make:element,index:new Map([['p',node]]),providedGroups:[{}],edge:null,trackedArticle:null,memberLabel:()=> '1',document:{createTextNode:text=>({text})},window:{ATLAS_HIGHLIGHTS:{mountArticle(parent,g,id){assert.equal(g,graph);const star=element('button','★');star.onclick=()=>calls.push('star:'+id);parent.append(star);},decorateRow(){}}},focusArticle:id=>calls.push('focus:'+id),centerLayer:()=>calls.push('center'),selected:2};
 const row=load('exploded-view','articleRow',context)('p');assert.equal(row.tag,'li');assert.equal(row.attributes.role,undefined);assert.equal(row.children[0].tag,'button');assert.equal(row.children[1].tag,'span');row.children[1].children[0].onclick();assert.deepEqual(calls,['star:p']);row.children[0].onclick();assert.deepEqual(calls,['star:p','center','focus:p']);
});

test('exploded SVG highlight is translated to its retained node position without changing layout',()=>{
 const graph={},point={x:120,y:80},node={id:'p'},calls=[],wrapper=element('g'),context={graph,points:new Map([['p',point]]),index:new Map([['p',node]]),window:{ATLAS_HIGHLIGHTS:{decorateNode:(...args)=>calls.push(args)}},svgElement(tag,attrs,parent){Object.assign(wrapper.attributes,attrs);parent.append(wrapper);return wrapper;}};
 const marker=element('g');let removed=0;marker.querySelector=()=>({remove(){removed++;}});load('exploded-view','decorateLayerHighlight',context)(marker,'p',7);assert.equal(removed,1);assert.equal(wrapper.attributes.transform,'translate(120 80)');assert.equal(wrapper.attributes['pointer-events'],'none');assert.deepEqual(calls,[[wrapper,graph,node,7]]);assert.deepEqual(point,{x:120,y:80});
});

test('exploded highlight refresh preserves layer and scroll state and rejects a replaced graph',()=>{
 const graph={},stage={scrollTop:600,querySelectorAll:()=>[]},details={scrollTop:90,contains:()=>false,querySelectorAll:()=>[]},calls=[],context={graph,stage,details,closing:false,trackedArticle:'paper',selected:3,document:{activeElement:{}},window:{atlasSharedCanvas:{graph:()=>graph},ATLAS_HIGHLIGHTS:{mountCluster:(...args)=>calls.push(args)}},clusterHighlight:{contains:()=>false,replaceChildren(){}},clusterId:'2',scheduleConnectors(){calls.push('connectors');},reset(){throw Error('Must not reset layers');}};
 const refresh=load('exploded-view','refreshHighlights',context);refresh();assert.equal(calls[0][1],graph);assert.equal(calls[0][2],'2');assert.equal(stage.scrollTop,600);assert.equal(details.scrollTop,90);assert.equal(context.selected,3);assert.equal(context.trackedArticle,'paper');calls.length=0;context.window.atlasSharedCanvas.graph=()=>({});refresh();assert.deepEqual(calls,[]);
});

test('history borrows verified parent authorization only for articles, never its saved map identity',()=>{
 const parent={_projectId:'project',_legacyFindingId:'finding',_studyView:{resultId:'stale'},sourceCorpusId:'corpus'},target={sourceCorpusId:'corpus',nodes:[{id:'p'}]},before=structuredClone(target),bind=load('historiography-browser','historyHighlightGraph',{structuredClone});
 const result=bind(target,parent);assert.equal(result._projectId,'project');assert.deepEqual(JSON.parse(JSON.stringify(result._highlightSourceTarget)),{findingId:'finding'});assert.equal(result._legacyFindingId,undefined);assert.equal(result._studyView,undefined);assert.equal(result._resultId,undefined);assert.deepEqual(target,before);
 assert.equal(bind(target,{...parent,sourceCorpusId:'another'}),target);const wrong={...target,_projectId:'another'};assert.equal(bind(wrong,parent),wrong);assert.equal(bind(target,{sourceCorpusId:'corpus',_projectId:'project'}),target);
 const saved={...target,_resultId:'own',_projectId:'project'};assert.equal(bind(saved,parent),saved);const savedWithoutProject={...target,_resultId:'own'},own=bind(savedWithoutProject,parent);assert.equal(own._resultId,'own');assert.equal(own._highlightSourceTarget,undefined);
});

test('history article links mount their own paper identity without changing the saved record',()=>{
 const graph={},article={id:'https://openalex.org/W1',title:'Exact title'},before=structuredClone(article),parent=element('p'),calls=[],context={graph,make:element,window:{ATLAS_HIGHLIGHTS:{mountArticle:(...args)=>calls.push(args)}}};load('historiography-browser','linkFor',context)(parent,article);assert.equal(parent.children[0].href,article.id);assert.equal(calls[0][0],parent);assert.equal(calls[0][1],graph);assert.equal(calls[0][2],article.id);assert.deepEqual(article,before);
});

test('actual history display filters Important articles before keeping exact saved edges',()=>{
 const line=sources['historiography-browser'].split(/\r?\n/).find(line=>line.trimStart().startsWith('nodes = graph.nodes.filter(')),edgeLine=sources['historiography-browser'].split(/\r?\n/).find(line=>line.trimStart().startsWith('links = graph.links.filter('));
 const graph={nodes:[{id:'a',cluster:1,degree:1},{id:'b',cluster:1,degree:2},{id:'c',cluster:2,degree:1}],links:[{source:'a',target:'b'},{source:'b',target:'c'}]},context={graph,nodes:null,links:null,window:{ATLAS_HIGHLIGHTS:{accepts:(g,node)=>{assert.equal(g,graph);return node.id==='b'||node.id==='c';}}},view:{hideUnlinked:true,hidden:[],minimum:1,component:'all',reduced:false},size:new Map([[1,2],[2,1]]),citationKey:edge=>edge.source+'|'+edge.target};vm.createContext(context);vm.runInContext(line+'\nconst ids=new Set(nodes.map(node=>node.id)),keep=new Set();\n'+edgeLine,context);assert.deepEqual([...context.nodes].map(n=>n.id),['b','c']);assert.deepEqual([...context.links].map(e=>context.citationKey(e)),['b|c']);assert.equal(graph.nodes.length,3);assert.equal(graph.links.length,2);
});
