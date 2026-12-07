import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasPacket} from '../public/conservative-atlas/study-results.js';
import {couplingCanvasGraph,COUPLING_METHOD} from './shared-canvas.mjs';

for(const declaration of [{method:'coupling'},{method:'bibliographic_coupling'},{canvasKind:'coupling'},{construction:{method:'bibliographic_coupling'}}])test('retained native coupling uses its existing canvas semantics: '+JSON.stringify(declaration),()=>{
 const source={...declaration,nodes:[{id:'W1',title:'First source',cluster:3,references:['R1','R2'],referenceCount:2},{id:'W2',title:'Second source',cluster:7,references:['R2','R3'],referenceCount:2},{id:'W3',title:'Unlinked source',cluster:0,references:[],referenceCount:0}],links:[{source:'W1',target:'W2',count:1,strength:.5,references:['R2']}],resolution:.025,clustering:{algorithm:'leiden',objective:'cpm'},minimumShared:1,minimumCosine:0};
 const before=structuredClone(source),packet=canvasPacket(source,[],null,{id:'fit',projectId:'project',title:'Retained'});
 assert.deepEqual(source,before,'the saved native result is never mutated');
 assert.equal(packet.graph.canvasKind,'coupling');assert.equal(packet.settings.method,'coupling');
 const displayed=couplingCanvasGraph(packet.graph,'Exact saved sources');
 assert.deepEqual(displayed.nodes.map(n=>[n.id,n.cluster]),source.nodes.map(n=>[n.id,n.cluster]));
 assert.deepEqual(displayed.links,source.links,'saved weights, support counts and shared-reference evidence are unchanged');
 assert.deepEqual(displayed.nodes.map(n=>n.citations),[2,2,0],'node display size means available references');
 assert.equal(displayed.resolution,source.resolution);assert.equal(displayed.stats.isolated_nodes,1);
 assert.equal(COUPLING_METHOD.title,'Bibliographic coupling');assert.equal(COUPLING_METHOD.node,'Source article');assert.equal(COUPLING_METHOD.edge,'Shared references');assert.equal(COUPLING_METHOD.size,'Available references');
});
test('native co-citation continues through its original canvas',()=>{
 const source={method:'cocitation',nodes:[{id:'W1',title:'Cited work',cluster:1,citations:9}],links:[]};
 const packet=canvasPacket(source,[],null,{id:'fit',projectId:'project',title:'Retained'});
 assert.equal(packet.graph.canvasKind,undefined);assert.equal(packet.settings.method,'cocitation');assert.equal(packet.graph.nodes[0].citations,9);
});
