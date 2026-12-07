import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import path from 'node:path';
import {canvasPacket,displayMembership} from '../public/conservative-atlas/study-results.js';
import {validateCanvasPacket} from './saved-canvas.mjs';
import {hasObservedLinks} from './cluster-visibility.mjs';
import {visibleHyperedges} from './hypergraph-view.mjs';
import {clusterStacks} from './hypergraph-3d-core.mjs';

const meta={id:'retained-result',projectId:'project',title:'Whole groups',optimizer:'bounded_single_vertex_greedy',objective:'direct_hypergraph_Q',run:0};
const graph=method=>({schema_version:'bnr.hypergraph.v1',representation:'hypergraph_incidence',spec:{method,min_support:1},nodes:['W1','W2','W3','W4'].map(id=>({id})),hyperedges:[{id:'h:1',members:['W1','W2','W3'],raw_support:2,weight:.75,evidence:method==='coupling_hypergraph'?['W99']:['W10','W11']},{id:'h:2',members:['W1','W2'],raw_support:1,weight:.25,evidence:method==='coupling_hypergraph'?['W98']:['W10']}],isolates:['W4'],weighting:'Exact recorded weight definition'});
const fit={W1:9,W2:9,W3:9,W4:null};

for(const method of ['co_citation_hypergraph','coupling_hypergraph'])test(method+' displays exact whole groups without inventing pair connections or changing frozen evidence',()=>{
 const source=graph(method),before=structuredClone(source),membership=structuredClone(fit),packet=canvasPacket(source,[],fit,meta),view=packet.graph;
 validateCanvasPacket(packet);assert.deepEqual(source,before);assert.deepEqual(fit,membership);assert.deepEqual(view.links,[]);assert.equal(view.networkModel,'hypergraph');assert.equal(view.order,'all');assert.equal(view.maximumOrder,3);assert.equal(view.stats.hyperedges,2);assert.equal(view.stats.isolated_nodes,1);assert.equal(packet.generation.maximumOrder,3);
 assert.deepEqual(view.nodes.map(node=>node.id),['W1','W2','W3','W4']);assert.deepEqual(view.nodes.map(node=>node.incidenceCount),[2,2,1,0]);assert.deepEqual(view.nodes.map(node=>hasObservedLinks(node,view.links)),[true,true,true,false]);assert.equal(view.nodes[3].cluster,0);assert.equal(view.nodes[3].engineCommunity,null);assert(view.nodes.every(node=>Number.isFinite(node.x)&&Number.isFinite(node.y)));
 for(const edge of source.hyperedges){const shown=view.hyperedges.find(row=>row.id===edge.id);for(const key of Object.keys(edge))assert.deepEqual(shown[key],edge[key]);}
 assert.equal(visibleHyperedges(view.hyperedges,view.nodes).total,1);assert.equal(clusterStacks(view.hyperedges,view.nodes).stacks[0].total,1);assert.match(view.studyDisplay.weight,/No paper-to-paper projection/);assert.match(view.studyDisplay.size,/whole-group memberships/);
 if(method==='coupling_hypergraph'){assert.equal(view.studyDisplay.hypergraphKind,'coupling');assert.equal(view.hyperedges[0].reference,'W99');assert(!Object.hasOwn(view.hyperedges[0],'articles'));assert.equal(view.canvasKind,undefined);}
 else{assert.equal(view.studyDisplay.hypergraphKind,'cocitation');assert.deepEqual(view.hyperedges[0].articles,['W10','W11']);}
});

test('distinct shared references with identical members remain separate retained groups',()=>{
 const source=graph('coupling_hypergraph');source.hyperedges[1].members=source.hyperedges[0].members.slice();const view=canvasPacket(source,[],fit,meta).graph;assert.equal(view.hyperedges.length,2);assert.equal(visibleHyperedges(view.hyperedges,view.nodes).total,2);assert.deepEqual(view.hyperedges.map(edge=>edge.evidence),[['W99'],['W98']]);
});

test('whole-group construction without a fit never invents communities; malformed incidence rejects explicitly',()=>{
 const source=graph('co_citation_hypergraph'),view=canvasPacket(source,[],null,meta).graph;assert(view.nodes.every(node=>node.cluster===0));assert.equal(view.clustering.algorithm,'not_requested');
 for(const mutate of [value=>value.hyperedges[0].members.push('W999'),value=>value.hyperedges[0].members.push('W1'),value=>value.hyperedges[0].weight=-1,value=>value.hyperedges[1].id='h:1',value=>value.nodes.push({id:'W1'})]){const changed=structuredClone(source);mutate(changed);assert.throws(()=>canvasPacket(changed,[],null,meta),/incidence|identities/);}
 assert.throws(()=>canvasPacket(source,[],{W1:0},meta),/exact graph node universe/);
});

test('incidence-bipartite fits display only exact retained original memberships and explicitly unassigned isolates',()=>{
 const source=graph('co_citation_hypergraph'),data={representation:'incidence_bipartite',runs:[{membership:{'node:W1':7,'node:W2':7,'node:W3':7,'group:h:1':7}}],original_memberships:[{W1:7,W2:7,W3:7}]},before=structuredClone(data),selected=displayMembership(data,0,0,source);
 assert.deepEqual(selected,{W1:7,W2:7,W3:7,W4:null});assert.deepEqual(data,before);assert.deepEqual(canvasPacket(source,[],selected,meta).graph.nodes.map(node=>node.engineCommunity),[7,7,7,null]);
 const missing=structuredClone(data);delete missing.original_memberships[0].W3;assert.throws(()=>displayMembership(missing,0,0,source),/connected original/);assert.throws(()=>displayMembership(data,1,0,source),/selected run/);
});

test('real core co-citation and coupling construction plus direct-Q memberships reach the retained group adapter',()=>{
 const python=process.env.BNR_TEST_PYTHON||path.resolve('../bibliometric-network-researcher/.venv/Scripts/python.exe'),script=`import json\nfrom bnr.hypergraph import build_hypergraph,optimize_hypergraph\nrecords=[{'id':'W1','references':['W10','W11','W12']},{'id':'W2','references':['W10','W11','W12']},{'id':'W3','references':['W10','W11','W12']},{'id':'W4','references':[]}]\nout=[]\nfor method in ('co_citation_hypergraph','coupling_hypergraph'):\n g=build_hypergraph(records,{'method':method,'min_size':2,'max_size':3,'min_support':1,'max_hyperedges':100,'max_memberships':1000},10000)\n a=optimize_hypergraph(g,{'gamma':1,'reward':'strict','seeds':[42],'max_passes':2},max_operations=100000)\n out.append({'graph':g,'analysis':a})\nprint(json.dumps(out))`;
 const run=spawnSync(python,['-c',script],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);for(const item of JSON.parse(run.stdout)){const membership=displayMembership(item.analysis,0,0,item.graph),view=canvasPacket(item.graph,[],membership,meta).graph;assert.equal(view.hyperedges.length,item.graph.hyperedges.length);assert.deepEqual(view.links,[]);assert.equal(view.nodes.length,item.graph.nodes.length);}
});

test('actual network reader accepts retained core whole groups and selects original incidence membership',async()=>{
 const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8'),start=source.indexOf('async function drawNetwork('),end=source.indexOf('\n}',start)+2,body=source.slice(start,end),saved=graph('co_citation_hypergraph'),installed=[],state={selection:1,navigationGeneration:2,manifest:{files:[]}},context={state,guard(){},canvasPacket,displayMembership,projects:{},window:{atlasSharedCanvas:{installCorpus:packet=>installed.push(packet)}}};
 vm.createContext(context);vm.runInContext(body,context);await context.drawNetwork({stage:'run_analysis'},{parameters:{optimizer:'leiden',objective:'bipartite_CPM'},execution_context:{spec:{dependencies:{construct_network:{job_id:'network'}}}}},{representation:'incidence_bipartite',runs:[{membership:{'node:W1':7}}],original_memberships:[{W1:7,W2:7,W3:7}]},{chosen:{resultId:'saved',step:'fit',run:0},manifest:state.manifest,selectedClient:{json:async()=>saved},ctx:{project:'project'},selection:1});
 assert.equal(installed.length,1);assert.deepEqual(installed[0].graph.links,[]);assert.deepEqual(installed[0].graph.nodes.map(node=>node.engineCommunity),[7,7,7,null]);assert.equal(installed[0].graph._studyView.step,'fit');
});

test('cited-work labels use exact retained metadata observations without adding citing sources or merging conflicts',()=>{
 const source=graph('co_citation_hypergraph'),metadata=[{id:'https://openalex.org/W1',display_name:'W1',publication_year:1900},{id:'W1',display_name:'First retained substantive title',publication_year:1998},{id:'W1',display_name:'Conflicting later title',publication_year:2001},{id:'W2',display_name:'https://openalex.org/W2'},{id:'W3',display_name:'Unmodified embedded title',publication_year:2002}],before=structuredClone(metadata);source.nodes[2].title='Existing graph title';
 const corpus=[{id:'W10',title:'Citing source',references:['W1']}],packet=canvasPacket(source,corpus,fit,{...meta,referenceMetadata:metadata,referenceMetadataPath:'jobs/exact-corpus/reference-metadata.json',referenceMetadataChecksum:'a'.repeat(64)}),first=packet.graph.nodes[0];
 assert.equal(first.title,'First retained substantive title');assert.equal(first.year,1998);assert.deepEqual(first.displayLabelEvidence.observationRows,[0,1,2]);assert.equal(first.displayLabelEvidence.row,1);assert.equal(first.displayLabelEvidence.artifactPath,'jobs/exact-corpus/reference-metadata.json');assert.equal(first.displayLabelEvidence.artifactChecksum,'a'.repeat(64));assert.equal(packet.graph.nodes[1].title,'W2');assert.equal(packet.graph.nodes[2].title,'Existing graph title');assert.deepEqual(packet.evidence.articles.map(row=>row.id),['W10']);assert.deepEqual(metadata,before);assert.deepEqual(first.engineNode,source.nodes[0]);
});

test('the actual reader binds labels to the graph’s own corpus metadata when several retained corpora exist',async()=>{
 const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8'),start=source.indexOf('async function drawNetwork('),end=source.indexOf('\n}',start)+2,saved={...graph('co_citation_hypergraph'),corpus_job:'selected-corpus'},installed=[],reads=[],manifest={files:[{path:'jobs/unrelated/corpus.json'},{path:'jobs/unrelated/reference-metadata.json',sha256:'wrong'},{path:'jobs/selected-corpus/corpus.json'},{path:'jobs/selected-corpus/reference-metadata.json',sha256:'exact-metadata-hash'}]},state={selection:1,navigationGeneration:2,manifest},context={state,guard(){},canvasPacket,displayMembership,projects:{},window:{atlasSharedCanvas:{installCorpus:packet=>installed.push(packet)}}};
 const client={json:async(id,current,name)=>{reads.push(name);if(name==='jobs/network/graph.json')return saved;if(name==='jobs/selected-corpus/corpus.json')return [{id:'W10',title:'Actual citing source',references:['W1']}];if(name==='jobs/selected-corpus/reference-metadata.json')return [{id:'W1',display_name:'Exact cited-work title',publication_year:1997}];assert.fail('Read outside selected graph corpus: '+name);}};
 vm.createContext(context);vm.runInContext(source.slice(start,end),context);await context.drawNetwork({stage:'run_analysis'},{parameters:{},execution_context:{spec:{dependencies:{construct_network:{job_id:'network'}}}}},{runs:[{membership:fit}]},{chosen:{resultId:'saved',step:'fit',run:0},manifest,selectedClient:client,ctx:{project:'project'},selection:1});
 assert.deepEqual(reads,['jobs/network/graph.json','jobs/selected-corpus/corpus.json','jobs/selected-corpus/reference-metadata.json']);assert.equal(installed[0].graph.nodes[0].title,'Exact cited-work title');assert.equal(installed[0].graph.nodes[0].displayLabelEvidence.artifactChecksum,'exact-metadata-hash');assert.deepEqual(installed[0].evidence.articles.map(row=>row.id),['W10']);
});
