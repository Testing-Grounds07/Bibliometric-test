import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasPacket} from '../public/conservative-atlas/study-results.js';

test('native saved views recover ID-only titles from exact retained metadata without changing the fit',()=>{
 const source={method:'cocitation',nodes:[{id:'https://openalex.org/W1',label:'W1',title:'W1',cluster:7,citations:21,x:3,y:4},{id:'W2',title:'Existing Title',cluster:2},{id:'W3',label:'W3',cluster:0}],links:[{source:'https://openalex.org/W1',target:'W2',count:3,strength:.75,articles:['W9']}],resolution:.063,clustering:{algorithm:'leiden',objective:'CPM'},stats:{nodes:3,edges:1,clusters:2,isolated_nodes:1}};
 const metadata=[{id:'W1',title:'W1',abstract:'This title-free observation must not supply other fields.',publication_year:1900},{id:'https://openalex.org/W1',display_name:'Leadership Training Outcomes',publication_year:2017},{id:'W1',title:'A Different Observation',publication_year:2020},{id:'W2',title:'Do Not Replace Existing Title',publication_year:2025}];
 const before=structuredClone({source,metadata}),meta={id:'result',projectId:'project',title:'Native',referenceMetadata:metadata,referenceMetadataPath:'jobs/corpus/reference-metadata.json',referenceMetadataChecksum:'a'.repeat(64)};
 const packet=canvasPacket(source,[],null,meta),view=packet.graph;
 assert.deepEqual({source,metadata},before,'frozen scientific graph and physical observations are unchanged');
 assert.equal(view.nodes[0].title,'Leadership Training Outcomes');
 assert.equal(view.nodes[0].year,2017);
 assert.deepEqual(view.nodes[0].displayLabelEvidence,{artifactPath:meta.referenceMetadataPath,artifactChecksum:meta.referenceMetadataChecksum,row:1,observationRows:[0,1,2],selection:'First retained physical reference-metadata observation with a substantive title; no observation fields are merged.'});
 assert.equal(view.nodes[1].title,'Existing Title');
 assert.equal(view.nodes[1].displayLabelEvidence,undefined);
 assert.equal(view.nodes[2].title,'W3','missing text remains unresolved');
 assert.deepEqual(view.nodes.map(({id,cluster,citations,x,y})=>({id,cluster,citations,x,y})),source.nodes.map((n,i)=>({id:n.id,cluster:n.cluster,citations:n.citations??0,x:n.x??Math.cos(i*2.399963)*32*Math.sqrt(i+1),y:n.y??Math.sin(i*2.399963)*32*Math.sqrt(i+1)})));
 assert.deepEqual(view.links,source.links);
 assert.deepEqual(view.stats,source.stats);
 assert.deepEqual(view.clustering,source.clustering);
 assert.equal(view.resolution,source.resolution);
 assert.equal(packet.evidence.referenceLabels['https://openalex.org/W1'],'Leadership Training Outcomes');
});

test('native labels cannot borrow unrelated or identifier-only metadata',()=>{
 const source={nodes:[{id:'W1',label:'W1'}],links:[]},packet=canvasPacket(source,[],null,{id:'r',projectId:'p',title:'Native',referenceMetadata:[{id:'W1',title:'https://openalex.org/W1'},{id:'W2',title:'Unrelated Title'}]});
 assert.equal(packet.graph.nodes[0].title,'W1');
 assert.equal(packet.graph.nodes[0].displayLabelEvidence,undefined);
});
