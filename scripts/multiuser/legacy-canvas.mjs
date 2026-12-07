import {error} from './core.mjs';
import {evidenceDataset} from '../workspace-projects-core.mjs';

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const endpoint=value=>value&&typeof value==='object'?value.id:value;
// Legacy network methods with a display adapter. Coupling and direct-citation networks are
// drawn on the same canvas as co-citation (display only); their texts name the real method.
const LEGACY_METHODS={co_citation:'co_citation',cocitation:'co_citation',bibliographic_coupling:'bibliographic_coupling',direct_citation:'direct_citation'};
const workKey=value=>typeof value==='string'?/^(?:https:\/\/openalex\.org\/)?(W[0-9]+)$/.exec(value)?.[1]:null;

// Display adaptation only: the retained partition, analytical weights and record stay untouched.
export function legacyNetworkCanvas(analysis,corpus=null){
 const network=analysis.network;
 if(!network||!Array.isArray(network.nodes)||!Array.isArray(network.edges||network.links))throw error('Legacy finding has no retained network or canvas snapshot.',422);
 const legacyMethod=LEGACY_METHODS[network.method];
 if(!legacyMethod)throw error('This legacy network requires a method-specific canvas adapter.',422);
 if(corpus&&(corpus.project_id!==analysis.project_id||corpus.id!==analysis.corpus_id))throw error('The saved finding corpus belongs to a different project or evidence identity.',409);
 const corpusId=analysis.corpus_id||'legacy-finding:'+analysis.id;
 if(corpus&&!Array.isArray(corpus.works))throw error('The saved corpus has no retained source-record array.',422);
 const parameters=analysis.parameters||{},sourceNodes=network.nodes,ids=new Set(sourceNodes.map(node=>node.id));
 if(ids.size!==sourceNodes.length||sourceNodes.some(node=>typeof node.id!=='string'||!node.id))throw error('The legacy network has invalid or repeated node identities; string node IDs are required.',422);
 // Same first-occurrence remap as the tag resolver; community zero is a real group.
 const communities=[...new Set(sourceNodes.filter(n=>n.isolated!==true&&n.community!=null).map(n=>n.community))],colors=new Map(communities.map((value,index)=>[value,index+1]));
 const explicit=sourceNodes.some(node=>Object.hasOwn(node,'cluster'));
 if(explicit&&sourceNodes.some(node=>!Number.isInteger(node.cluster)||node.cluster<0))throw error('The saved network has an incomplete explicit partition.',422);
 const articles=new Map(sourceNodes.map(node=>[node.id,new Set(Array.isArray(node.articles)?node.articles:[])])),degree=new Map(sourceNodes.map(node=>[node.id,0]));
 const links=(network.edges||network.links).map(edge=>{
  const source=endpoint(edge.source),target=endpoint(edge.target),count=edge.raw_weight??edge.count,strength=edge.normalized_weight??edge.weight??edge.strength;
  if(!ids.has(source)||!ids.has(target)||!finite(count)||!finite(strength)||count<0||strength<0)throw error('The legacy network has an invalid endpoint or missing recorded analytical weight.',422);
  const evidence=Array.isArray(edge.articles)?[...edge.articles]:[];
  for(const id of evidence){articles.get(source).add(id);articles.get(target).add(id);}degree.set(source,degree.get(source)+1);degree.set(target,degree.get(target)+1);
  return {...edge,source,target,count,strength,articles:evidence,bundleIds:edge.bundleIds||edge.bundle_ids||[],combinedScore:edge.combinedScore??edge.combined_score,orderProfile:edge.orderProfile??edge.order_profile,maximumOrderByArticle:edge.maximumOrderByArticle??edge.maximum_order_by_article};
 });
 // Citing-source evidence for a node is a co-citation concept; other methods keep only recorded edge evidence.
 if(legacyMethod==='co_citation')for(const work of corpus?.works||[])for(const id of new Set(work.referenced_works||[]))articles.get(id)?.add(work.id);
 const embedded=new Map((Array.isArray(analysis.corpus)?analysis.corpus:[]).filter(work=>work&&typeof work.id==='string').map(work=>[work.id,work]));
 const nodes=sourceNodes.map((node,index)=>{
  const meta=analysis.cited_works?.[node.id]||embedded.get(node.id),title=node.title||meta?.display_name||node.label||String(node.id),cluster=node.isolated===true?0:explicit?node.cluster:colors.get(node.community)||0;
  const shown={...node,key:node.key??node.id,title,label:node.label||title,cluster,citations:node.citations??node.occurrence??0,degree:node.degree??degree.get(node.id),articles:[...articles.get(node.id)],variants:node.variants||[],rules:node.rules||[],year:node.year??meta?.publication_year??null,x:finite(node.x)?node.x:Math.cos(index*2.399963229728653)*Math.sqrt(index+1)*32,y:finite(node.y)?node.y:Math.sin(index*2.399963229728653)*Math.sqrt(index+1)*32};
  // Frozen-result display (studyDisplay) inspects the exact recorded node and community.
  if(legacyMethod!=='co_citation')Object.assign(shown,{engineNode:structuredClone(node),engineCommunity:node.isolated===true?null:node.community??null});
  return shown;
 });
 const aliases=new Map();for(const id of ids){const key=workKey(id);if(key)aliases.set(key,aliases.has(key)?null:id);}
 const memberId=id=>ids.has(id)?id:aliases.get(workKey(id));
 const rawBundles=network.bundles||[],bundles=rawBundles.filter(bundle=>Array.isArray(bundle.members)&&bundle.members.length>=2&&bundle.members.every(id=>memberId(id)!=null)&&new Set(bundle.members.map(memberId)).size===bundle.members.length).map(bundle=>({...bundle,members:bundle.members.map(memberId),articles:Array.isArray(bundle.articles)?bundle.articles:[]}));
 // A network with no recorded order, representation or combined scores is a plain pairwise
 // network (the early trial networks); 'all' would require combined scores it never had.
 const plainPairwise=network.representation==null&&!links.some(edge=>edge.combinedScore!=null);
 const order=network.order??parameters.order??(network.representation==='pairwise'||plainPairwise?2:'all'),maximumOrder=network.maximumOrder??network.maximum_included_order??parameters.maximum_included_order??2;
 const {edges:originalEdges,auto_cpm:originalAuto,...recordedGraph}=network;
 const graph={...recordedGraph,method:'cocitation',legacyMethod,nodes,links,bundles,order,maximumOrder,threshold:network.threshold??parameters.minimum_reference_occurrence,minimumSupport:network.minimumSupport??parameters.minimum_support,resolution:network.resolution??network.clustering?.resolution??parameters.clustering?.resolution,clustering:structuredClone(network.clustering||parameters.clustering||{}),autoCPM:network.autoCPM??network.auto_cpm??parameters.auto_cpm_audit,sourceCorpusId:corpusId,externalCorpus:true,networkModel:network.networkModel||(network.representation?.includes('projection')||order===2?'pairwise':'higher-order'),stats:{...network.stats,nodes:nodes.length,edges:links.length,clusters:new Set(nodes.map(n=>n.cluster).filter(Boolean)).size,isolated_nodes:nodes.filter(n=>!degree.get(n.id)).length},appliedSettings:{settings:{label:'Exact retained historical analysis; display adaptation only.'},validated:false},legacyCanvas:{version:1,layout:'retained coordinates where available; otherwise deterministic display spiral',refitted:false,unavailableBundles:rawBundles.length-bundles.length,sourceEvidenceAvailable:!!corpus}};
 // Coupling and direct citation have no co-citation evidence panels; show them as frozen results
 // under their own method so no co-citation wording or empty "supporting articles" appears.
 if(legacyMethod!=='co_citation'){
  const coupling=legacyMethod==='bibliographic_coupling',normalization=network.normalization||parameters.normalization||'see recorded settings';
  graph.studyDisplay={title:coupling?'Bibliographic coupling':'Direct citation',node:coupling?'source article':'article',plural:coupling?'source articles':'articles',size:'Recorded occurrence',group:'Cluster',edge:coupling?'shared references':'citation links',lineMetric:coupling?'shared references':'citation links',clustered:true,uniformSize:false,
   explanation:coupling?'Source articles are joined when their reference lists share references.':'Articles are joined when one cites the other. Citation direction is not drawn.',
   weight:'Line strength is the exact saved analytical weight (normalization: '+normalization+'); raw support is the recorded '+(coupling?'number of shared references':'citation count')+'.',
   caveat:'This is a display of a frozen historical result. Layout distance is not a measured similarity; isolated items remain unassigned.'};
 }
 const snapshot={graph,evidenceCorpusId:corpusId,...legacyDisplay(analysis,graph,{sourceEvidence:!!corpus,unavailableBundles:rawBundles.length-bundles.length})};
 return {snapshot,packet:{projectId:analysis.project_id,corpusId,graph,evidence:evidenceDataset(corpus?.works||[],corpusId,{},[],false),legacyCanvas:graph.legacyCanvas}};
}

// Display layer (state, controls, texts) for a retained co-citation graph. Shared by the
// legacy network adapter and by stored legacy snapshots whose display layer was never saved.
function legacyDisplay(analysis,graph,{sourceEvidence=true,unavailableBundles=0}={}){
  const order=graph.order??2,maximumOrder=graph.maximumOrder??2,links=graph.links,nodes=graph.nodes;
  const controls=Object.fromEntries(Object.entries({hypergraphRepresentation:'network',clusteringMethod:graph.clustering?.algorithm||'leiden',networkModel:graph.networkModel,query:'',cluster:'all',canvasLabelMode:'articles',couplingLabelMode:'sources',minEdge:'0',nodeScale:'10',labelSize:'12',edgeDisplay:'all',colorMode:'cluster',threshold:String(graph.threshold??''),orderMode:order==='all'?'combined':'single',orderSlider:String(order==='all'?2:order),maximumOrder:String(maximumOrder),coCitationOrder:String(order),modelResolution:String(graph.resolution??''),cpmSlider:'0'}).map(([key,value])=>[key,{value}]));
  controls.minEdge={value:'0',min:'0',max:String(links.reduce((maximum,edge)=>Math.max(maximum,Number.isFinite(edge.count)?edge.count:0),1))};
  controls.cluster.options=[['All clusters','all'],...[...new Set(nodes.map(n=>n.cluster))].sort((a,b)=>a-b).map(id=>[id?'Cluster '+id:'Unassigned',String(id)])];
  controls.labels={checked:true};controls.clusterHover={checked:false};
  const words={
   co_citation:{title:'Saved co-citation map',question:'Explore the saved co-citation network',search:'Find cited works',edge:'Minimum co-citations',node:'Cited work',size:'Citing sources',note:''},
   bibliographic_coupling:{title:'Saved bibliographic coupling map',question:'Explore the saved bibliographic coupling network',search:'Find a source article',edge:'Minimum shared references',node:'Source article',size:'Recorded occurrence',note:' Lines join source articles that share references; line counts are the recorded shared-reference counts.'},
   direct_citation:{title:'Saved direct citation map',question:'Explore the saved direct citation network',search:'Find an article',edge:'Minimum citations',node:'Article',size:'Recorded occurrence',note:' Lines join an article and a work it cites; citation direction is not drawn.'}}[graph.legacyMethod||'co_citation'];
  const caveat='This opens the exact saved network and partition without recalculation. Positions are a display layout, not measured distances.'+words.note+(sourceEvidence?'':' Original source records are unavailable; source evidence cannot be inspected.')+(unavailableBundles?' Some saved combinations use unresolved member identities and cannot be drawn.':'');
  return {state:{name:analysis.name||analysis.id,method:'cocitation',selected:null,selectedEdge:null,zoom:1,tx:490,ty:350,view:'network',drag:null,moved:false,width:980,height:700,hover:null},controls,texts:{methodTitle:analysis.name||words.title,methodQuestion:words.question,searchHeading:words.search,groupLabel:'Cluster',edgeLabel:words.edge,edgeHelp:'Display filter only',nodeColumn:words.node,sizeColumn:words.size,groupColumn:'Cluster',analysisNote:caveat,mapCaption:caveat,labelHint:'Labels use recorded metadata where available.',interactionHint:'Select a node or connection to inspect the saved evidence.',orderStructure:order==='all'?'Combined orders':'Saved order '+order,orderSliderValue:String(order),maximumOrderValue:String(maximumOrder),cpmValue:String(graph.resolution??'Not recorded'),cpmHint:'Saved resolution; opening does not recalculate.'},hideUnlinked:false,minimumClusterSize:1,hiddenClusters:[],filteredClusters:null,pinnedCluster:null,includeConnected:false,activeBundle:null,expanded:false};
}

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
// Stored legacy snapshots from locally authorized compatibility imports kept the exact graph
// and partition but no display layer (texts, and empty state/controls). Fill only what is
// missing from the shared co-citation defaults; the network, partition and anything recorded are kept.
export function completeLegacySnapshot(analysis,snapshot){
 if(!record(snapshot)||!record(snapshot.graph)||!Array.isArray(snapshot.graph.nodes)||!Array.isArray(snapshot.graph.links))return snapshot;
 const kind=snapshot.graph.canvasKind;
 if(kind==='historiography'||kind==='semantic')return completeWorkspaceSnapshot(analysis,snapshot,kind);
 if(record(snapshot.texts)&&record(snapshot.state)&&record(snapshot.controls)&&Object.keys(snapshot.state).length&&Object.keys(snapshot.controls).length)return snapshot;
 if(!['co_citation','cocitation'].includes(snapshot.graph.method))return snapshot;
 // Node display fields the canvas reads (label, year, variants, rules), filled exactly as the
 // legacy network adapter does. Identities, clusters, positions and links are unchanged.
 const nodes=snapshot.graph.nodes.map(node=>{const title=node.title||node.label||String(node.id);return {...node,key:node.key??node.id,title,label:node.label||title,year:node.year??node.publication_year??null,variants:node.variants||[],rules:node.rules||[]};});
 const graph={...snapshot.graph,nodes};
 const display=legacyDisplay(analysis,graph,{sourceEvidence:!!analysis.corpus_id});
 const {state,controls,texts,...flags}=display;
 return {...flags,...snapshot,graph,state:{...state,...(record(snapshot.state)?snapshot.state:{})},controls:{...controls,...(record(snapshot.controls)?snapshot.controls:{})},texts:{...texts,...(record(snapshot.texts)?snapshot.texts:{})}};
}

// Citation-history and text-theme maps draw their own controls and headings when opened
// (the citation-history browser from historyView; the theme canvas from its graph), so a
// saved view of either keeps empty controls and texts, as natively saved ones do. Imported
// views omitted texts and most of state and the visibility flags. Fill only those gaps,
// with the values the opening canvas itself would set, and complete a parent view the same
// way. Recorded values and the graph are never changed.
function completeWorkspaceSnapshot(analysis,snapshot,kind){
 const history=kind==='historiography';
 const state=history?{method:'historiography',name:'citation-history',selected:null,selectedEdge:null,zoom:1,tx:0,ty:0,view:'network'}
  :{name:'semantic-'+(snapshot.graph.semantic?.kind||'themes'),method:'cocitation',selected:null,selectedEdge:null,zoom:1,tx:0,ty:0,view:'network',drag:null,moved:false,width:980,height:700,hover:null};
 const flags={hideUnlinked:!history,minimumClusterSize:1,hiddenClusters:[],filteredClusters:null,pinnedCluster:null,includeConnected:false,activeBundle:null,expanded:false};
 // An imported parent view built over a different paper collection cannot open with this
 // view's evidence (the loader rejects mixed corpora). It is not drawn here; the parent stays
 // its own saved finding (e.g. graph.textStudy.parentFindingId) and the stored record is unchanged.
 const corpus=snapshot.evidenceCorpusId||snapshot.graph.sourceCorpusId,parent=snapshot.reference;
 const foreign=record(parent)&&!!corpus&&[parent.evidenceCorpusId,parent.graph?.sourceCorpusId].some(id=>id&&id!==corpus);
 const reference=foreign?null:record(parent)?completeLegacySnapshot(analysis,parent):parent;
 const completed={...flags,...snapshot,state:{...state,...(record(snapshot.state)?snapshot.state:{})},controls:record(snapshot.controls)?snapshot.controls:{},texts:record(snapshot.texts)?snapshot.texts:{}};
 if(reference!==undefined)completed.reference=reference;
 return completed;
}