import {error} from './core.mjs';
import {evidenceDataset} from '../workspace-projects-core.mjs';

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const endpoint=value=>value&&typeof value==='object'?value.id:value;
const workKey=value=>typeof value==='string'?/^(?:https:\/\/openalex\.org\/)?(W[0-9]+)$/.exec(value)?.[1]:null;

// Display adaptation only: the retained partition, analytical weights and record stay untouched.
export function legacyNetworkCanvas(analysis,corpus=null){
 const network=analysis.network;
 if(!network||!Array.isArray(network.nodes)||!Array.isArray(network.edges||network.links))throw error('Legacy finding has no retained network or canvas snapshot.',422);
 if(!['co_citation','cocitation'].includes(network.method))throw error('This legacy network requires a method-specific canvas adapter.',422);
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
 for(const work of corpus?.works||[])for(const id of new Set(work.referenced_works||[]))articles.get(id)?.add(work.id);
 const nodes=sourceNodes.map((node,index)=>{
  const meta=analysis.cited_works?.[node.id],title=node.title||meta?.display_name||node.label||String(node.id),cluster=node.isolated===true?0:explicit?node.cluster:colors.get(node.community)||0;
  return {...node,key:node.key??node.id,title,label:node.label||title,cluster,citations:node.citations??node.occurrence??0,degree:node.degree??degree.get(node.id),articles:[...articles.get(node.id)],variants:node.variants||[],rules:node.rules||[],year:node.year??meta?.publication_year??null,x:finite(node.x)?node.x:Math.cos(index*2.399963229728653)*Math.sqrt(index+1)*32,y:finite(node.y)?node.y:Math.sin(index*2.399963229728653)*Math.sqrt(index+1)*32};
 });
 const aliases=new Map();for(const id of ids){const key=workKey(id);if(key)aliases.set(key,aliases.has(key)?null:id);}
 const memberId=id=>ids.has(id)?id:aliases.get(workKey(id));
 const rawBundles=network.bundles||[],bundles=rawBundles.filter(bundle=>Array.isArray(bundle.members)&&bundle.members.length>=2&&bundle.members.every(id=>memberId(id)!=null)&&new Set(bundle.members.map(memberId)).size===bundle.members.length).map(bundle=>({...bundle,members:bundle.members.map(memberId),articles:Array.isArray(bundle.articles)?bundle.articles:[]}));
 const order=network.order??parameters.order??(network.representation==='pairwise'?2:'all'),maximumOrder=network.maximumOrder??network.maximum_included_order??parameters.maximum_included_order??2;
 const {edges:originalEdges,auto_cpm:originalAuto,...recordedGraph}=network;
 const graph={...recordedGraph,method:'cocitation',nodes,links,bundles,order,maximumOrder,threshold:network.threshold??parameters.minimum_reference_occurrence,minimumSupport:network.minimumSupport??parameters.minimum_support,resolution:network.resolution??network.clustering?.resolution??parameters.clustering?.resolution,clustering:structuredClone(network.clustering||parameters.clustering||{}),autoCPM:network.autoCPM??network.auto_cpm??parameters.auto_cpm_audit,sourceCorpusId:corpusId,externalCorpus:true,networkModel:network.networkModel||(network.representation?.includes('projection')||order===2?'pairwise':'higher-order'),stats:{...network.stats,nodes:nodes.length,edges:links.length,clusters:new Set(nodes.map(n=>n.cluster).filter(Boolean)).size,isolated_nodes:nodes.filter(n=>!degree.get(n.id)).length},appliedSettings:{settings:{label:'Exact retained historical analysis; display adaptation only.'},validated:false},legacyCanvas:{version:1,layout:'retained coordinates where available; otherwise deterministic display spiral',refitted:false,unavailableBundles:rawBundles.length-bundles.length,sourceEvidenceAvailable:!!corpus}};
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
  const caveat='This opens the exact saved network and partition without recalculation. Positions are a display layout, not measured distances.'+(sourceEvidence?'':' Original source records are unavailable; source evidence cannot be inspected.')+(unavailableBundles?' Some saved combinations use unresolved member identities and cannot be drawn.':'');
  return {state:{name:analysis.name||analysis.id,method:'cocitation',selected:null,selectedEdge:null,zoom:1,tx:490,ty:350,view:'network',drag:null,moved:false,width:980,height:700,hover:null},controls,texts:{methodTitle:analysis.name||'Saved co-citation map',methodQuestion:'Explore the saved co-citation network',searchHeading:'Find cited works',groupLabel:'Cluster',edgeLabel:'Minimum co-citations',edgeHelp:'Display filter only',nodeColumn:'Cited work',sizeColumn:'Citing sources',groupColumn:'Cluster',analysisNote:caveat,mapCaption:caveat,labelHint:'Labels use recorded metadata where available.',interactionHint:'Select a node or connection to inspect the saved evidence.',orderStructure:order==='all'?'Combined orders':'Saved order '+order,orderSliderValue:String(order),maximumOrderValue:String(maximumOrder),cpmValue:String(graph.resolution??'Not recorded'),cpmHint:'Saved resolution; opening does not recalculate.'},hideUnlinked:false,minimumClusterSize:1,hiddenClusters:[],filteredClusters:null,pinnedCluster:null,includeConnected:false,activeBundle:null,expanded:false};
}

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
// Stored legacy snapshots from locally authorized compatibility imports kept the exact graph
// and partition but no display layer (texts, and empty state/controls). Fill only what is
// missing from the shared co-citation defaults; the network, partition and anything recorded are kept.
export function completeLegacySnapshot(analysis,snapshot){
 if(!record(snapshot)||!record(snapshot.graph)||!Array.isArray(snapshot.graph.nodes)||!Array.isArray(snapshot.graph.links))return snapshot;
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