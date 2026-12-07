import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyNetworkCanvas,completeLegacySnapshot} from './legacy-canvas.mjs';
import {prepareCanvasSnapshot,validateCanvasPacket} from '../saved-canvas.mjs';

export function legacyFixture(){return {id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',project_id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',corpus_id:'cccccccc-cccc-cccc-cccc-cccccccccccc',name:'Atlas s30_cap4 · CPM 0.023803834',parameters:{order:'all',maximum_included_order:4,minimum_support:5,minimum_reference_occurrence:30},view_state:{},network:{method:'co_citation',representation:'capped_all_order_weighted_pair_projection',nodes:[{id:'https://openalex.org/W1',occurrence:31,community:0,isolated:false,degree:1},{id:'https://openalex.org/W2',occurrence:32,community:2,isolated:false,degree:1},{id:'https://openalex.org/W3',occurrence:30,community:0,isolated:true,degree:0}],edges:[{source:'https://openalex.org/W1',target:'https://openalex.org/W2',raw_weight:8,normalized_weight:.0085,weight:.0085,articles:['https://openalex.org/W90'],combined_score:19.5,order_profile:[{order:2,support:8}],bundle_ids:['b1']}],bundles:[{id:'b1',members:['W1','W2'],articles:['https://openalex.org/W90']}],clustering:{algorithm:'leiden',objective:'cpm',resolution:.023803834,quality:7},auto_cpm:{enabled:true,selectedResolution:.023803834,candidates:[]}}};}
const source=record=>({id:record.corpus_id,project_id:record.project_id,works:[{id:'https://openalex.org/W90',display_name:'Exact retained source',referenced_works:['https://openalex.org/W1','https://openalex.org/W2']}]});

test('legacy display preserves the exact network/partition and restores a complete isolated canvas session',()=>{
 const record=legacyFixture(),corpus=source(record),before=JSON.stringify([record,corpus]),{snapshot,packet}=legacyNetworkCanvas(record,corpus);
 validateCanvasPacket(packet);const restored=prepareCanvasSnapshot(snapshot,{corpusId:corpus.id,completedBrowse:true});
 assert.equal(JSON.stringify([record,corpus]),before);assert.deepEqual(restored.graph.nodes.map(n=>[n.id,n.cluster]),record.network.nodes.map((n,i)=>[n.id,[1,2,0][i]]));
 assert.equal(restored.graph.links[0].strength,record.network.edges[0].normalized_weight);assert.equal(restored.graph.links[0].count,8);assert.deepEqual(restored.graph.links[0].orderProfile,record.network.edges[0].order_profile);
 assert.deepEqual(restored.graph.clustering,record.network.clustering);assert.deepEqual(restored.graph.autoCPM,record.network.auto_cpm);assert.equal(restored.graph.networkModel,'pairwise');assert.equal(restored.graph.order,'all');assert.equal(restored.graph.legacyCanvas.refitted,false);assert(restored.graph.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
 assert.deepEqual(restored.graph.bundles[0].members,['https://openalex.org/W1','https://openalex.org/W2']);assert.equal(restored.graph.legacyCanvas.unavailableBundles,0);assert.equal(packet.evidence.articles[0].title,'Exact retained source');assert.equal(snapshot.evidenceCorpusId,record.corpus_id);
});
test('missing sources stay an explicit empty evidence packet; no global demonstration data',()=>{const record=legacyFixture(),value=legacyNetworkCanvas(record);validateCanvasPacket(value.packet);assert.deepEqual(value.packet.evidence.articles,[]);assert.equal(value.packet.corpusId,record.corpus_id);assert.equal(value.snapshot.graph.legacyCanvas.sourceEvidenceAvailable,false);});
test('ambiguous aliases and missing bundle members are disclosed instead of guessed',()=>{const record=legacyFixture();record.network.nodes.push({id:'W1',community:2,isolated:false});record.network.bundles=[{id:'ambiguous',members:['https://openalex.org/W4','W2'],articles:[]}];const value=legacyNetworkCanvas(record);assert.equal(value.snapshot.graph.bundles.length,0);assert.equal(value.snapshot.graph.legacyCanvas.unavailableBundles,1);assert.equal(record.network.bundles.length,1);});
test('saved coordinates survive and invalid analytical weights/endpoints fail without recalculation',()=>{const record=legacyFixture();record.network.nodes[0].x=5;record.network.nodes[0].y=-2;assert.equal(legacyNetworkCanvas(record).snapshot.graph.nodes[0].x,5);delete record.network.edges[0].normalized_weight;delete record.network.edges[0].weight;assert.throws(()=>legacyNetworkCanvas(record),/recorded analytical weight/);record.network.edges[0].weight=.1;record.network.edges[0].target='missing';assert.throws(()=>legacyNetworkCanvas(record),/invalid endpoint/);});
test('cross-project evidence is never attached',()=>{const record=legacyFixture(),corpus=source(record);corpus.project_id='other';assert.throws(()=>legacyNetworkCanvas(record,corpus),{status:409});});
test('alias duplicates are not published as combinations and non-string node identities fail clearly',()=>{const record=legacyFixture();record.network.bundles=[{id:'duplicate-alias',members:['W1','https://openalex.org/W1'],articles:[]},{id:'single',members:['W2'],articles:[]}];const value=legacyNetworkCanvas(record);assert.deepEqual(value.snapshot.graph.bundles,[]);assert.equal(value.snapshot.graph.legacyCanvas.unavailableBundles,2);record.network.nodes[0].id=1;assert.throws(()=>legacyNetworkCanvas(record),e=>e.status===422&&/string node IDs/.test(e.message));});

// Shape of the stored "Screened Leadership Development" compatibility-import view: exact graph
// and partition retained, but no texts and empty state/controls (rejected before this fix).
const importedView=()=>({graph:{method:'cocitation',externalCorpus:true,order:2,threshold:5,minimumSupport:2,resolution:0.010275288,networkModel:'pairwise',clustering:{algorithm:'leiden',label:'Leiden CPM · Python'},sourceCorpusId:'cccccccc-cccc-cccc-cccc-cccccccccccc',bundles:[],nodes:[{id:'W1',cluster:1,title:'Case Study Research',publication_year:1984,x:32,y:0},{id:'W2',cluster:1,title:'Second work'},{id:'W3',cluster:2}],links:[{source:'W1',target:'W2',count:7,strength:0.5},{source:'W2',target:'W3',count:3,strength:0.2}]},evidenceCorpusId:'cccccccc-cccc-cccc-cccc-cccccccccccc',controls:{},state:{},importProvenance:{kind:'locally_authorized_compatibility_import'},displayMetadata:null});

test('a stored compatibility-import view without its display layer opens with legacy defaults and an untouched graph',()=>{
 const analysis={id:'f',project_id:'p',corpus_id:'cccccccc-cccc-cccc-cccc-cccccccccccc',name:'OpenAlex · Screened Leadership Development · Auto CPM'},stored=importedView(),before=JSON.stringify(stored);
 assert.throws(()=>prepareCanvasSnapshot(stored,{corpusId:analysis.corpus_id}),/missing required graph, controls or display state/);
 const completed=completeLegacySnapshot(analysis,stored),restored=prepareCanvasSnapshot(completed,{corpusId:analysis.corpus_id,completedBrowse:true});
 assert.equal(JSON.stringify(stored),before);
 const {nodes:_n,...rest}=completed.graph,{nodes:_s,...storedRest}=stored.graph;assert.deepEqual(rest,storedRest);
 assert.deepEqual(completed.graph.nodes.map(n=>[n.id,n.cluster,n.x,n.y,n.title]),stored.graph.nodes.map(n=>[n.id,n.cluster,n.x,n.y,n.title||n.id]));
 assert.deepEqual(completed.graph.nodes.map(n=>[n.label,n.year]),[['Case Study Research',1984],['Second work',null],['W3',null]]);assert.deepEqual(completed.importProvenance,stored.importProvenance);
 assert.equal(restored.texts.methodTitle,analysis.name);assert.equal(restored.state.method,'cocitation');assert.equal(restored.state.view,'network');
 assert.equal(restored.controls.minEdge.max,'7');assert.deepEqual(restored.controls.cluster.options,[['All clusters','all'],['Cluster 1','1'],['Cluster 2','2']]);
 assert.ok(restored.hiddenClusters instanceof Set);
});

test('complete stored views and non-co-citation views are returned unchanged',()=>{
 const {snapshot}=legacyNetworkCanvas(legacyFixture());
 assert.equal(completeLegacySnapshot({name:'x'},snapshot),snapshot);
 const coupling={...importedView(),graph:{...importedView().graph,method:'coupling'}};
 assert.equal(completeLegacySnapshot({name:'x'},coupling),coupling);
 const recorded={...importedView(),state:{method:'cocitation',view:'table',zoom:2}},done=completeLegacySnapshot({name:'x',corpus_id:'c'},recorded);
 assert.equal(done.state.view,'table');assert.equal(done.state.zoom,2);assert.equal(done.texts.methodTitle,'x');
});