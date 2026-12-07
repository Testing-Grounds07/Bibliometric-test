import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';

const context=vm.createContext({});vm.runInContext(fs.readFileSync('public/conservative-atlas/cluster-layout.js','utf8'),context);const layout=context.ATLAS_CLUSTER_LAYOUT.layout;
const science=g=>({...g,nodes:g.nodes.map(({x,y,...node})=>node)});
const footprint=(node,{coupling=false,nodeScale=10,uniform=false}={})=>(uniform?5+nodeScale/3:4+Math.sqrt(node.citations??0)*nodeScale/(coupling?12:6))+4;
const source=()=>({method:'cocitation',nodes:[
 {id:'a',cluster:1,citations:100,x:0,y:0},{id:'b',cluster:1,citations:1,x:10,y:0},{id:'c',cluster:1,citations:20,x:0,y:20},
 {id:'d',cluster:2,citations:1000000,x:0,y:0},{id:'e',cluster:2,citations:10,x:15,y:7},
 {id:'f',cluster:3,citations:4000000,x:0,y:0},{id:'u',cluster:0,citations:2,x:0,y:0},{id:'v',cluster:0,citations:10000,x:0,y:0}
 ],links:[{source:'b',target:'d',strength:.5,count:2},{source:'f',target:'c',strength:1e-300,count:1}],stats:{clusters:3},clustering:{resolution:.02,membership:'exact'},tags:['retained'],source:{checksum:'unchanged'}});
function verify(g,receipt,options={}){
 const groups=new Map(receipt.groups.map(group=>[group.id,group]));
 for(const node of g.nodes){assert(Number.isFinite(node.x)&&Number.isFinite(node.y));if(node.cluster>0){const group=groups.get(node.cluster);assert(Math.hypot(node.x-group.x,node.y-group.y)+footprint(node,options)<=group.radius+1e-6,'group disk includes its complete node glyph');}}
 for(let a=0;a<g.nodes.length;a++)for(let b=a+1;b<g.nodes.length;b++){
  const one=g.nodes[a],two=g.nodes[b];if(one.cluster&&one.cluster===two.cluster)continue;
  const clearance=Math.hypot(one.x-two.x,one.y-two.y)-footprint(one,options)-footprint(two,options);assert(clearance>=receipt.gap-1e-6,'different groups and unassigned glyphs have the selected positive gap');
 }
 for(let a=0;a<receipt.groups.length;a++)for(let b=a+1;b<receipt.groups.length;b++){const one=receipt.groups[a],two=receipt.groups[b];assert(Math.hypot(one.x-two.x,one.y-two.y)-one.radius-two.radius>=receipt.gap,'group boundary circles are disjoint');}
}

test('real node footprints, large citation counts and singleton groups have verified positive clearance',()=>{
 for(const spacing of ['compact','comfortable','spacious']){const g=source(),receipt=layout(g,{spacing,nodeScale:18});assert.equal(receipt.groupCount,3);assert.equal(receipt.unassignedCount,2);assert.equal(receipt.policy,'cluster-disks-v1');assert(receipt.minGroupClearance>=receipt.gap);verify(g,receipt,{nodeScale:18});}
});

test('citation layout preserves relative within-group geometry by uniform scale and translation',()=>{
 const g=source();layout(g);const [a,b,c]=g.nodes,scale=(b.x-a.x)/10;
 assert(scale>0);assert(Math.abs(b.y-a.y)<1e-8);assert(Math.abs(c.x-a.x)<1e-8);assert(Math.abs((c.y-a.y)-20*scale)<1e-8);
});

test('layout mutates only x/y, retaining all object, array, membership and analytical fields',()=>{
 const g=source(),before=structuredClone(science(g)),nodes=[...g.nodes],links=[...g.links],nodeArray=g.nodes,linkArray=g.links;Object.freeze(g);Object.freeze(g.nodes);Object.freeze(g.links);Object.freeze(g.clustering);Object.freeze(g.stats);for(const edge of g.links)Object.freeze(edge);
 layout(g);assert.deepEqual(science(g),before);assert.strictEqual(g.nodes,nodeArray);assert.strictEqual(g.links,linkArray);g.nodes.forEach((node,index)=>assert.strictEqual(node,nodes[index]));g.links.forEach((edge,index)=>assert.strictEqual(edge,links[index]));
});

test('identical inputs yield identical geometry and receipts, including disconnected and zero-distance centers',()=>{
 const original={nodes:Array.from({length:30},(_,i)=>({id:'w'+i,cluster:i+1,citations:10,x:0,y:0})),links:[]},a=structuredClone(original),b=structuredClone(original),ra=layout(a),rb=layout(b);assert.deepEqual(a,b);assert.deepEqual(ra,rb);verify(a,ra);
});

test('coupling uses deterministic reference-count ordering and reserves uncapped world-space glyph bases',()=>{
 const a=source(),b=source();b.nodes.forEach((node,index)=>{node.x=index*1000;node.y=-index*800;});const ra=layout(a,{coupling:true,nodeScale:18}),rb=layout(b,{coupling:true,nodeScale:18});assert.deepEqual(a,b);assert.deepEqual(ra,rb);verify(a,ra,{coupling:true,nodeScale:18});assert(ra.groups.some(group=>group.radius>22),'screen cap22 must not be mistaken for a world-space boundary');
});

test('empty, one-group and all-unassigned graphs have honest bounded results',()=>{
 assert.equal(layout({nodes:[],links:[]}),null);
 for(const cluster of [0,1]){const g={nodes:Array.from({length:4},(_,i)=>({id:'x'+i,cluster,citations:10**i,x:i*2,y:i})),links:[]},r=layout(g);assert.equal(r.groupCount,cluster?1:0);assert.equal(r.unassignedCount,cluster?0:4);assert.equal(r.minGroupClearance,null);verify(g,r);}
});

test('uniform-size analytical views use their actual renderer footprint without changing counts',()=>{
 const g=source();g.studyDisplay={uniformSize:true};g.nodes[5].citations=1e12;const r=layout(g,{nodeScale:18});verify(g,r,{nodeScale:18,uniform:true});assert(r.groups.every(group=>group.radius<200));assert.equal(g.nodes[5].citations,1e12);
});

test('invalid positions, weights, endpoints, options and unwritable coordinates fail before any mutation',()=>{
 for(const mutate of [g=>{g.nodes[1].x=NaN;},g=>{g.nodes[2].y=Infinity;},g=>{g.nodes[4].citations=-1;},g=>{g.nodes[2].cluster='01';},g=>{g.links[0].strength=NaN;},g=>{g.links[0].target='foreign';},g=>{g.nodes[1].id=g.nodes[0].id;},g=>{Object.defineProperty(g.nodes[4],'x',{writable:false});}]){
  const g=source();mutate(g);const before=structuredClone(g);assert.throws(()=>layout(g),/Cluster display layout/);assert.deepEqual(g,before);
 }
 for(const options of [{spacing:'unknown'},{nodeScale:NaN},{nodeScale:0}]){const g=source(),before=structuredClone(g);assert.throws(()=>layout(g,options),/Cluster display layout/);assert.deepEqual(g,before);}
});

test('very weak intergroup links and extreme finite weight scales do not produce NaNs',()=>{
 const g=source();g.links=[{source:'a',target:'d',strength:1e300},{source:'c',target:'f',strength:1e-300},{source:'a',target:'a',strength:0}];const r=layout(g);verify(g,r);
});

test('6000 nodes and 400 groups complete within the intended direct-JavaScript budget',()=>{
 const g={nodes:Array.from({length:6000},(_,i)=>({id:'n'+i,cluster:Math.floor(i/15)+1,citations:10+i%200,x:Math.cos(i)*Math.sqrt(i+1),y:Math.sin(i)*Math.sqrt(i+1)})),links:Array.from({length:399},(_,i)=>({source:'n'+i*15,target:'n'+(i+1)*15,strength:(i%13+1)/13}))};
 const start=performance.now(),r=layout(g),elapsed=performance.now()-start;assert.equal(r.groupCount,400);assert(r.minGroupClearance>=r.gap);assert(elapsed<5000,`layout took ${elapsed.toFixed(0)}ms`);assert(g.nodes.every(node=>Number.isFinite(node.x)&&Number.isFinite(node.y)));
});
