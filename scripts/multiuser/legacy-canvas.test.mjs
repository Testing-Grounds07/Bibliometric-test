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
// Shapes of the stored imported "Waller" views: a citation-history view and a text-theme view
// whose parent is a citation-history view. Both kept graph and historyView but omitted texts.
const historyView=()=>({graph:{canvasKind:'historiography',method:'direct_citation',directed:true,networkModel:'direct-citation',historiography:{version:1,settings:{core:1000}},nodes:[{id:'W1',key:'W1',label:'W1',cluster:1,x:490,y:90,year:2017},{id:'W2',key:'W2',label:'Two',cluster:1,x:40,y:0,year:null}],links:[{source:'W2',target:'W1',count:1,strength:1,articles:['W2']}],sourceCorpusId:'c'},evidenceCorpusId:'c',controls:{},state:{method:'historiography'},historyView:{reduced:true,zoom:1.5,tx:3,ty:4}});
const themeView=()=>({graph:{canvasKind:'semantic',method:'semantic',entityKind:'source',semantic:{kind:'embeddings',minimumSimilarity:0.65},nodes:[{id:'W1',key:'W1',label:'One',cluster:0,x:40,y:0}],links:[],sourceCorpusId:'c'},reference:{graph:historyView().graph,evidenceCorpusId:'c',controls:{},state:{method:'historiography'},historyView:{zoom:1}},evidenceCorpusId:'c',controls:{},state:{method:'semantic',name:'waller-backward-text-themes'},themeVisibility:true,importProvenance:{referenceGraphFile:'x'}});

test('imported citation-history and text-theme views open with the empty display layer native views keep',()=>{
 for(const stored of [historyView(),themeView()]){
  const before=JSON.stringify(stored);
  assert.throws(()=>prepareCanvasSnapshot(stored,{corpusId:'c'}),/missing required graph, controls or display state/);
  const completed=completeLegacySnapshot({name:'x',corpus_id:'c'},stored),restored=prepareCanvasSnapshot(completed,{corpusId:'c',completedBrowse:true});
  assert.equal(JSON.stringify(stored),before);assert.equal(completed.graph,stored.graph);
  assert.deepEqual(completed.texts,{});assert.deepEqual(completed.controls,{});assert.equal(restored.expanded,false);assert.ok(restored.hiddenClusters instanceof Set);
 }
 const history=completeLegacySnapshot({},historyView());
 assert.deepEqual(history.historyView,historyView().historyView);assert.equal(history.state.method,'historiography');assert.equal(history.state.view,'network');assert.equal(history.hideUnlinked,false);
 const theme=completeLegacySnapshot({},themeView());
 assert.equal(theme.state.method,'semantic');assert.equal(theme.state.name,'waller-backward-text-themes');assert.equal(theme.state.width,980);assert.equal(theme.hideUnlinked,true);assert.equal(theme.themeVisibility,true);
 assert.deepEqual(theme.reference.texts,{});assert.deepEqual(theme.reference.graph,themeView().reference.graph);
 // The stored Waller theme view's parent is a citation-history view over a different paper
 // collection: it is left out (it is its own saved finding) rather than failing the whole view.
 const foreign=themeView();foreign.reference.evidenceCorpusId='other';foreign.reference.graph={...foreign.reference.graph,sourceCorpusId:'other'};
 const opened=completeLegacySnapshot({},foreign);assert.equal(opened.reference,null);assert.equal(foreign.reference.evidenceCorpusId,'other');
 assert.throws(()=>prepareCanvasSnapshot({...opened,reference:completeLegacySnapshot({},foreign.reference)},{corpusId:'c'}),/different corpora/);
 prepareCanvasSnapshot(opened,{corpusId:'c'});assert.deepEqual(theme.reference.historyView,{zoom:1});
});

test('legacy coupling and direct-citation networks open on the display canvas under their own method',()=>{
 for(const [method,title,node]of [['bibliographic_coupling','Saved bibliographic coupling map','Source article'],['direct_citation','Saved direct citation map','Article']]){
  const record=legacyFixture();record.name='';record.network.method=method;record.network.bundles=[];record.corpus=[{id:'https://openalex.org/W1',display_name:'Embedded title',publication_year:2001}];
  const corpus=source(record),before=JSON.stringify([record,corpus]),{snapshot}=legacyNetworkCanvas(record,corpus),restored=prepareCanvasSnapshot(snapshot,{corpusId:corpus.id});
  assert.equal(JSON.stringify([record,corpus]),before);
  assert.equal(restored.graph.legacyMethod,method);assert.equal(restored.texts.methodTitle,title);assert.equal(restored.texts.nodeColumn,node);
  assert.deepEqual(restored.graph.nodes.map(n=>[n.id,n.cluster]),record.network.nodes.map((n,i)=>[n.id,[1,2,0][i]]));
  assert.equal(restored.graph.studyDisplay.plural,method==='direct_citation'?'articles':'source articles');assert.equal(restored.graph.studyDisplay.size,'Recorded occurrence');
  assert.deepEqual(restored.graph.nodes.map(n=>[n.engineNode,n.engineCommunity]),record.network.nodes.map(n=>[n,n.isolated?null:n.community]));
  assert.equal(restored.graph.nodes[0].label,'Embedded title');assert.equal(restored.graph.nodes[0].year,2001);
  // Citing-source attribution is co-citation only: nodes keep just their recorded edge evidence.
  assert.deepEqual(restored.graph.nodes[0].articles,['https://openalex.org/W90']);assert.deepEqual(restored.graph.nodes[2].articles,[]);
 }
 // Early trial networks record no order, representation or combined scores: they are pairwise.
 assert.equal(legacyNetworkCanvas(legacyFixture()).snapshot.graph.studyDisplay,undefined);assert.equal('engineNode' in legacyNetworkCanvas(legacyFixture()).snapshot.graph.nodes[0],false);
 const trial=legacyFixture();trial.parameters={};delete trial.network.representation;delete trial.network.edges[0].combined_score;
 assert.equal(legacyNetworkCanvas(trial).snapshot.graph.order,2);assert.equal(legacyNetworkCanvas(legacyFixture()).snapshot.graph.order,'all');
 const other=legacyFixture();other.network.method='collaboration';assert.throws(()=>legacyNetworkCanvas(other),/method-specific canvas adapter/);
});
