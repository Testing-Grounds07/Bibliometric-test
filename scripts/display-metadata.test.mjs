import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const app=fs.readFileSync('public/conservative-atlas/app.js','utf8');
function production(name){const lines=app.split(/\r?\n/),start=lines.findIndex(line=>line.startsWith('function '+name+'('));assert(start>=0);for(let end=start;end<lines.length;end++){const value=lines.slice(start,end+1).join('\n');try{new vm.Script(value);return value;}catch{}}throw Error('Unclosed '+name);}
function fixture(){
 const graph={_projectId:'p',_legacyFindingId:'f',nodes:[{id:'https://openalex.org/W1',title:'',label:'W1',cluster:1,citations:3,x:4,y:5},{id:'W2',title:'Retained title',label:'Retained title',cluster:1},{id:'W3',label:'W3',cluster:0}],links:[{source:'https://openalex.org/W1',target:'W2',count:2,strength:.5}],clusterTagAnnotation:{annotationId:'unchanged'}};
 const packet={schema_version:'bnr.display-metadata.v1',projectId:'p',findingId:'f',findingPayloadChecksum:'a'.repeat(64),checksum:'b'.repeat(64),provider:'openalex',records:[{id:'W1',title:'Recovered leadership title',year:2001,doi:'10.1234/test',authors:['Alice Example','Bob Example'],retrievedAt:'2026-10-31T00:00:00Z',providerId:'https://openalex.org/W1'},{id:'W2',title:'Provider alternative',year:2002,retrievedAt:'2026-10-31T00:00:00Z',providerId:'W2'}],unresolvedIds:['W3']};
 const window={},context=vm.createContext({window});vm.runInContext(fs.readFileSync('public/conservative-atlas/display-metadata.js','utf8'),context);return {window,context,graph,packet,api:window.ATLAS_DISPLAY_METADATA};
}
test('recovered labels are view-only copies, preserving all saved graph and annotation fields',()=>{
 const h=fixture(),before=JSON.stringify(h.graph);h.api.set(h.graph,h.packet);const node=h.api.view(h.graph,h.graph.nodes[0]);
 assert.notEqual(node,h.graph.nodes[0]);assert.equal(node.label,'Recovered leadership title');assert.equal(node.year,2001);assert.equal(node.yearLabel,'2001');assert.equal(node.authors,'Alice Example; Bob Example');assert.equal(node.cluster,1);assert.equal(node.x,4);assert.equal(JSON.stringify(h.graph),before);
 assert.equal(h.api.view(h.graph,h.graph.nodes[1]),h.graph.nodes[1],'retained substantive titles take precedence');assert.equal(h.api.view(h.graph,h.graph.nodes[2]).label,'W3','unresolved identities are not invented');
});
test('wrong project, finding, provider identity and unrelated or repeated records fail closed',()=>{
 const h=fixture();for(const change of [{projectId:'other'},{findingId:'other'},{records:[{...h.packet.records[0],providerId:'W99'}]},{records:[{...h.packet.records[0],id:'W99',providerId:'W99'}]},{records:[h.packet.records[0],h.packet.records[0]]},{unresolvedIds:['W1']}])assert.throws(()=>h.api.set(h.graph,{...h.packet,...change}),/metadata/);
 assert.throws(()=>h.api.set({...h.graph,nodes:[...h.graph.nodes,{id:'W1'}]},h.packet),/ambiguous/);
});
test('map identity changes, separate graphs and explicit clearing cannot borrow the metadata',()=>{
 const h=fixture();h.api.set(h.graph,h.packet);const other={...h.graph};assert.equal(h.api.view(other,other.nodes[0]).label,'W1');h.graph._legacyFindingId='new-finding';assert.equal(h.api.capture(h.graph),null);assert.equal(h.api.view(h.graph,h.graph.nodes[0]).label,'W1');h.graph._legacyFindingId='f';h.api.set(h.graph,null);assert.equal(h.api.view(h.graph,h.graph.nodes[0]).label,'W1');
});
test('capture and provenance are separate immutable copies rather than graph annotations',()=>{
 const h=fixture();h.api.set(h.graph,h.packet);const captured=h.api.capture(h.graph);captured.records[0].title='Changed copy';assert.equal(h.api.view(h.graph,h.graph.nodes[0]).label,'Recovered leadership title');const row=h.api.entry(h.graph,h.graph.nodes[0]);row.title='Another copy';assert.equal(h.api.entry(h.graph,h.graph.nodes[0]).providerId,'https://openalex.org/W1');assert.equal(h.graph.displayMetadata,undefined);
});
test('actual search and label functions use recovered text without altering their source records',()=>{
 const h=fixture();h.api.set(h.graph,h.packet);Object.assign(h.context,{graph:h.graph,displayNode:node=>h.api.view(h.graph,node),state:{method:'cocitation'},$:()=>({value:'articles'}),isCoupling:()=>false,foundationLabelsActive:()=>false});for(const name of ['matchesMapQuery','short','articleLabel'])vm.runInContext(production(name),h.context);
 assert.equal(h.context.matchesMapQuery(h.graph.nodes[0],'leadership'),true);assert.equal(h.context.short(h.graph.nodes[0]),'Recovered leadership title');assert.match(h.context.articleLabel(h.graph.nodes[0]),/Recovered leadership title/);assert.equal(h.graph.nodes[0].label,'W1');
});
test('actual exploded adapter retains original graph inputs and passes presentation copies only to its view',()=>{
 const h=fixture();h.api.set(h.graph,h.packet);let received;
 Object.assign(h.context,{graph:h.graph,data:{bundlesByScope:{}},displayNodes:()=>h.graph.nodes.map(node=>h.api.view(h.graph,node)),isEntityMap:()=>false,isCouplingGroup:()=>false,groupCaption:()=> 'C1',color:()=> '#123',sourceArticles(){},errorMessage:String});h.window.ATLAS_HYPERGRAPH_VIEW={forCluster(graph,bundles,cluster,nodes){assert.equal(graph,h.graph);assert.equal(nodes,h.graph.nodes);return {groups:[],total:0};}};h.window.openClusterCombinationLayers=value=>{received=value;};vm.runInContext(production('openClusterCombinations'),h.context);h.context.openClusterCombinations(1);
 assert.equal(received.nodes[0].label,'Recovered leadership title');assert.notEqual(received.nodes[0],h.graph.nodes[0]);assert.equal(h.graph.nodes[0].label,'W1');
});
test('actual individual-combination inspector and its exploded view use recovered titles',()=>{
 const h=fixture();h.api.set(h.graph,h.packet);let received;const items=[];
 const make=(tag,value='')=>({tag,textContent:value,children:[],append(...nodes){this.children.push(...nodes);},replaceChildren(){this.children=[];}}),detail=make('div');
 Object.assign(h.context,{graph:h.graph,index:new Map(h.graph.nodes.map(node=>[node.id,node])),data:{articles:{}},displayNode:node=>h.api.view(h.graph,node),displayNodes:()=>h.graph.nodes.map(node=>h.api.view(h.graph,node)),$:()=>detail,isCouplingGroup:()=>false,text:(...args)=>{const item=make(...args);items.push(item);return item;},document:{createElement:make},para(){},color(){},sourceArticles(){},selectNode(){}});h.window.openClusterCombinationLayers=value=>{received=value;};vm.runInContext(production('inspectHyperedge'),h.context);h.context.inspectHyperedge({id:'exact',members:['https://openalex.org/W1','W2'],articles:[]});
 assert(items.some(item=>item.tag==='button'&&item.textContent==='Recovered leadership title'));items.find(item=>item.textContent==='Explode this combination').onclick();assert.equal(received.nodes[0].label,'Recovered leadership title');assert.equal(h.graph.nodes[0].label,'W1');
});
