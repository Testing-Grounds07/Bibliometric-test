// Interpret frozen paper clusters without rebuilding their network or partition.
import {createReadStream} from 'node:fs';
import {canonical,digest,error} from './core.mjs';
import {exact,normalizedId} from './research-contracts.mjs';
import {ReviewedDescriptions} from './reviewed-descriptions.mjs';

export const INTERPRETATION='bibliomap.cluster-interpretation.v1';
const opaque=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const uuid=value=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
const boundary=32*1024**2;
const substantiveTitle=value=>typeof value==='string'&&value.trim()&&!/^(?:https?:\/\/openalex\.org\/)?W[0-9]+\/?$/i.test(value.trim())?value:'';
const executionId=value=>{const hash=digest(value);return [hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');};
export function targetSpec(target){
 exact(target,['resultId','findingId','step','run','layer']);
 if(uuid(target.findingId)&&Object.keys(target).length===1)return {...target};
 if(!opaque(target.resultId)||target.findingId!==undefined)throw error('Choose one exact saved result or finding.',422);
 if(target.step!==undefined&&(typeof target.step!=='string'||!/^[a-zA-Z0-9._-]{1,80}$/.test(target.step)))throw error('Choose an exact saved engine step.',422);
 for(const key of ['run','layer'])if(target[key]!==undefined&&(!Number.isInteger(target[key])||target[key]<0||target[key]>99))throw error('Choose an exact saved run and layer.',422);
 return {...target};
}
function indexRecords(records){
 if(!Array.isArray(records)||records.length>20000)throw error('Frozen text population exceeds20000 records.',413);
 const result=new Map();
 for(const row of records){
  if(!row||typeof row!=='object'||Array.isArray(row))throw error('Frozen text records are malformed.',409);
  const id=normalizedId(row.id);
  if(result.has(id))throw error('Repeated frozen work identities need an explicit resolved text population.',422);
  result.set(id,row);
 }
 return result;
}
function supportedGraph(graph){
 const method=graph.spec?.method||graph.method;
 if(graph.collaboration||['collaboration','coauthorship','institutions','countries'].includes(method)||graph.semantic&&graph.entityKind!=='source'||['term','topic','author','institution','country'].includes(graph.entityKind)||['literal_terms','classifier_topics'].includes(method))throw error('Cluster naming currently describes paper or cited-work text. Term, topic and actor nodes retain their recorded labels.',422);
 if(graph.temporalSelection)throw error('Name an explicitly retained full graph or selected engine layer; transient temporal windows remain read-only.',422);
 if(!Array.isArray(graph.nodes)||!graph.nodes.length||graph.nodes.length>20000)throw error('Choose a retained paper graph with1..20000 nodes.',422);
}
export function frozenInterpretation({target,graph,sources,metadata=[],binding,membership=null}){
 supportedGraph(graph);
 const sourceIndex=indexRecords(sources),metadataIndex=indexRecords(metadata),seen=new Set();
 if(membership&&(Object.keys(membership).length!==graph.nodes.length||graph.nodes.some(node=>!Object.hasOwn(membership,node.id))))throw error('The selected partition does not cover the exact retained graph.',409);
 const labels=membership?[...new Set(Object.values(membership).filter(value=>value!==null))]:null;
 const colors=membership?new Map(labels.map((value,i)=>[value,i+1])):null;
 const textWorks=[],nodes=[],origins=[],clusters=new Map();
 for(const node of graph.nodes){
  if(typeof node.id!=='string'||seen.has(normalizedId(node.id)))throw error('The retained graph has ambiguous work identities.',409);
  const identity=normalizedId(node.id);seen.add(identity);
  const cluster=membership?(membership[node.id]===null?0:colors.get(membership[node.id])):node.cluster??0;
  if(!Number.isInteger(cluster)||cluster<0||cluster>99999)throw error('The retained graph has no supported explicit partition.',422);
  const source=sourceIndex.get(identity),metadataRow=metadataIndex.get(identity),original=source||metadataRow;
  // A saved graph's own full title is frozen evidence, never public-cache text.
  const title=substantiveTitle(node.title);
  const row=original?{...original,id:node.id}:{id:node.id,display_name:title};
  if(row.display_name&&!substantiveTitle(row.display_name))row.display_name='';
  if(row.title&&!substantiveTitle(row.title))row.title='';
  textWorks.push(row);nodes.push({id:node.id,cluster});
  origins.push({id:node.id,origin:source?'source_record':metadataRow?'reference_metadata':'retained_graph_title'});
  if(cluster>0){
   const id=String(cluster);if(!clusters.has(id))clusters.set(id,{id,members:0,withText:0,withAbstract:null,retainedLabel:membership?labels[cluster-1]:cluster});
   const item=clusters.get(id);item.members++;
   if(substantiveTitle(row.display_name||row.title)||typeof row.abstract==='string'&&row.abstract.trim())item.withText++;
  }
 }
 if(!clusters.size)throw error('This graph has no retained assigned clusters to name. Group the papers first.',422);
 const method=graph.spec?.method||graph.method;
 const kind=graph.node_universe==='cited_works'||['co_citation','co_citation_hypergraph','cocitation'].includes(method)||method==='higher_order_pair_projection'&&graph.spec?.hypergraph_spec?.method==='co_citation_hypergraph'?'cocitation':'coupling';
 const nodeIds=new Map(graph.nodes.map(node=>[normalizedId(node.id),node.id]));
 const works=[...sourceIndex].map(([identity,row])=>({...row,id:nodeIds.get(identity)||identity}));
 const selectedGraph={nodes,method:kind==='coupling'?'coupling':'cocitation'};
 const coverage={nodes:nodes.length,clusters:clusters.size,sourceRecords:works.length,withText:[...clusters.values()].reduce((sum,item)=>sum+item.withText,0),withAbstract:null,
  definition:'Conservative preflight text coverage counts retained nonempty titles or already-extracted plain abstracts. Shared-engine admission parses available abstract observations and explicitly omits malformed/gapped text; abstract coverage is not assessed here.',
  textOrigins:origins.reduce((value,item)=>(value[item.origin]=(value[item.origin]||0)+1,value),{})};
 const frozen={graph:selectedGraph,works,textWorks};
 if(Buffer.byteLength(canonical(frozen))>12*1024**2)throw error('This exact text population exceeds the12MiB interpretation input budget. Select a smaller retained network.',413);
 const selected={target,source:binding,kind,clusters:[...clusters.values()],coverage,membershipChecksum:digest(nodes),textChecksum:digest(textWorks),sourceChecksum:digest(works),textOrigins:origins};
 return {supported:true,message:'Names are separately retained AI suggestions on this exact frozen grouping; network weights, memberships and original findings stay unchanged.',target,kind,clusters:selected.clusters,coverage,selectionChecksum:digest([INTERPRETATION,selected]),binding:selected,frozen};
}

export function frozenTagSelection(parameters){
 const {target,graph,sources=[],metadata=[],binding,membership=null}=parameters;
 try{return frozenInterpretation(parameters);}catch(problem){if(![422,413].includes(problem.status))throw problem;}
 if(!Array.isArray(graph.nodes)||!graph.nodes.length||graph.nodes.length>20000||graph.temporalSelection&&!target.findingId)throw error('Choose an exact retained grouped graph, not a transient temporal view.',422);
 const labels=membership?[...new Set(Object.values(membership).filter(v=>v!==null))]:null,colors=membership?new Map(labels.map((v,i)=>[v,i+1])):null;
 if(membership&&(Object.keys(membership).length!==graph.nodes.length||graph.nodes.some(n=>!Object.hasOwn(membership,n.id))))throw error('Selected tags require the complete exact saved membership.',409);
 const identity=id=>String(id).replace(/^https?:\/\/openalex\.org\//i,'');
 const index=new Map([...metadata,...sources].map(row=>[identity(row.id),row])),nodes=[],textWorks=[],clusters=new Map(),seen=new Set();
 const method=graph.spec?.method||graph.method,entityKind=graph.entityKind||(['collaboration','coauthorship','institutions','countries'].includes(method)||graph.collaboration?'actor':['literal_terms','classifier_topics'].includes(method)?'term':'paper');
 for(const node of graph.nodes){if(typeof node.id!=='string'||seen.has(node.id))throw error('Ambiguous retained node identities.',409);seen.add(node.id);const cluster=membership?(membership[node.id]===null?0:colors.get(membership[node.id])):node.cluster??0;if(!Number.isInteger(cluster)||cluster<0)throw error('The saved graph has no explicit display partition.',422);nodes.push({id:node.id,cluster});const source=entityKind==='paper'?index.get(identity(node.id)):null;textWorks.push(source?{...source,id:node.id}:{id:node.id,title:node.title||node.label||node.name||(method==='literal_terms'?node.id.replace(/^term:/,''):''),_tagTextOrigin:'retained_node_label'});if(cluster>0){const id=String(cluster);if(!clusters.has(id))clusters.set(id,{id,members:0,retainedLabel:membership?labels[cluster-1]:cluster});clusters.get(id).members++;}}
 if(!clusters.size)throw error('This graph has no saved assigned clusters to tag.',422);
 const selected={target,source:binding,entityKind,clusters:[...clusters.values()],membershipChecksum:digest(nodes),textChecksum:digest(textWorks),sourceChecksum:digest(sources)};
 return {supported:true,target,kind:entityKind,entityKind,clusters:selected.clusters,coverage:{nodes:nodes.length,clusters:clusters.size,textScope:entityKind==='paper'?'exact retained member records or node titles':'exact retained node labels'},selectionChecksum:digest(['bnr.cluster-tags.selection.v1',selected]),binding:selected,frozen:{graph:{nodes,method},works:sources,textWorks}};
}

// Attention markers need exact identities/partitions but no interpretation text
// and remain available on an ungrouped retained graph.
export function frozenHighlightSelection({target,graph,sources=[],binding,membership=null}){
 if(!Array.isArray(graph?.nodes)||graph.nodes.length>20000||graph.temporalSelection&&!target.findingId)throw error('Choose an exact retained graph of at most20000 nodes.',422);
 const labels=membership?[...new Set(Object.values(membership).filter(value=>value!==null))]:null,colors=membership?new Map(labels.map((value,index)=>[value,index+1])):null;
 if(membership&&(Object.keys(membership).length!==graph.nodes.length||graph.nodes.some(node=>!Object.hasOwn(membership,node.id))))throw error('Highlights require the complete exact saved partition.',409);
 const seen=new Set(),nodes=graph.nodes.map(node=>{if(typeof node.id!=='string'||!node.id||seen.has(node.id))throw error('Retained graph identities are ambiguous.',409);seen.add(node.id);const cluster=membership?(membership[node.id]===null?0:colors.get(membership[node.id])):node.cluster??0;if(!Number.isInteger(cluster)||cluster<0)throw error('The saved partition is malformed.',409);return {id:node.id,cluster};});
 const method=graph.spec?.method||graph.method,entityKind=graph.entityKind||(['collaboration','coauthorship','institutions','countries'].includes(method)||graph.collaboration?'actor':['literal_terms','classifier_topics'].includes(method)?'term':'paper');
 const selected={target,source:binding,membershipChecksum:digest(nodes)};
 return {supported:true,target,entityKind,binding:selected,frozen:{graph:{nodes}},sources};
}

export class ResearchInterpretations{
 constructor(integration){this.integration=integration;this.store=integration.store;this.files=integration.files;this.reviewed=new ReviewedDescriptions(this);}
 async read(checksum,bytes,tagMode=false){
  const limit=tagMode?256*1024**2:boundary;
  if(!opaque(checksum)||!Number.isSafeInteger(bytes)||bytes<0||bytes>limit)throw error(tagMode?'Retained tag input exceeds256MiB.':'Retained interpretation input exceeds32MiB.',413);
  const chunks=[];let length=0;
  for await(const chunk of createReadStream(this.files.location(checksum))){length+=chunk.length;if(length>bytes||length>limit)throw error('Retained input byte bound changed.',409);chunks.push(chunk);}
  const raw=Buffer.concat(chunks);if(length!==bytes||digest(raw)!==checksum)throw error('Retained interpretation input checksum changed.',409);return JSON.parse(raw.toString('utf8'));
 }
 async resolve(binding,requested,options={}){
  const tagMode=options.tags||options.highlights,freeze=options.highlights?frozenHighlightSelection:options.tags?frozenTagSelection:frozenInterpretation,support=tagMode?()=>{}:supportedGraph;
  const target=targetSpec(requested),I=this.integration;await I.auth.authorize(binding,binding.projectId);
  if(target.findingId){
   const saved=await this.store.tx(false,async tx=>(await tx.run('MATCH (item:BMRecord:BMAnalysis {id:$id,project_id:$projectId}) RETURN item.payload AS payload',{id:target.findingId,projectId:binding.projectId})).records[0]?.get('payload'));
   if(!saved)throw error('Saved finding not found in this project.',404);
   if(Buffer.byteLength(saved)>128*1024**2)throw error('Saved finding exceeds the bounded interpretation reader.',413);
   const record=JSON.parse(saved);
   if(record.view_state?.resultId){
    const view=record.view_state.display?.studyView,inner=await this.resolve(binding,view?{resultId:record.view_state.resultId,step:view.step,run:view.run,...(view.layer!==undefined?{layer:view.layer}:{})}:{resultId:record.view_state.resultId},options);
    if(!inner.supported)return {...inner,target};
    return {...freeze({target,graph:inner.originalGraph,sources:inner.sources,metadata:inner.metadata,binding:{...inner.binding.source,findingId:target.findingId,findingPayloadChecksum:digest(saved)},membership:inner.membership}),...(options.highlights?{originalGraph:inner.originalGraph,sources:inner.sources,metadata:inner.metadata,membership:inner.membership}:{})};
   }
   let graph=record.view_state?.snapshot?.reference?.graph||record.view_state?.snapshot?.graph;
   if(!graph&&tagMode&&Array.isArray(record.network?.nodes)){const network=record.network,explicit=network.nodes.some(node=>Object.hasOwn(node,'cluster'));if(explicit&&network.nodes.some(node=>!Number.isInteger(node.cluster)||node.cluster<0))throw error('The saved network has an incomplete explicit partition.',422);const groups=[...new Set(network.nodes.filter(n=>n.isolated!==true&&n.community!==null&&n.community!==undefined).map(n=>n.community))],colors=new Map(groups.map((v,i)=>[v,i+1]));graph={...network,nodes:network.nodes.map(node=>({...node,cluster:node.isolated===true?0:explicit?node.cluster:colors.get(node.community)||0})),links:network.edges||network.links||[]};}
   if(!graph)throw error('The finding has no exact retained graph to interpret.',422);support(graph);
   if(tagMode){
    let retainedSources=[],corpusChecksum=null,textScope='retained_graph_titles_and_cited_metadata';
    const sourceBindingMismatch=!!(record.corpus_id&&(graph.sourceCorpusId&&graph.sourceCorpusId!==record.corpus_id||record.view_state?.snapshot?.evidenceCorpusId&&record.view_state.snapshot.evidenceCorpusId!==record.corpus_id));
    if(sourceBindingMismatch)textScope='retained_graph_titles_only_source_binding_mismatch';
    else if(record.corpus_id){const raw=await this.store.tx(false,async tx=>(await tx.run('MATCH (item:BMRecord:BMCorpus {id:$id,project_id:$projectId}) RETURN item.payload AS payload',{id:record.corpus_id,projectId:binding.projectId})).records[0]?.get('payload'));if(raw&&Buffer.byteLength(raw)<=(options.highlights?256*1024**2:boundary)){const corpus=JSON.parse(raw);retainedSources=Array.isArray(corpus.works)?corpus.works:[];corpusChecksum=digest(raw);textScope='same_project_exact_member_records_and_retained_graph_titles';}}
    else if(Array.isArray(record.corpus))retainedSources=record.corpus;
    const metadata=sourceBindingMismatch?[]:Object.entries(record.cited_works||{}).map(([id,row])=>({...row,id:row?.id||id}));
    return {...freeze({target,graph,sources:retainedSources,metadata,binding:{findingId:target.findingId,findingPayloadChecksum:digest(saved),corpusId:record.corpus_id||null,corpusChecksum,textScope,...(sourceBindingMismatch?{sourceBindingMismatch:{recordCorpusId:record.corpus_id,graphCorpusId:graph.sourceCorpusId||null,evidenceCorpusId:record.view_state?.snapshot?.evidenceCorpusId||null}}:{}),...(graph.temporalSelection?{savedTemporalView:graph.temporalSelection}:{})}}),originalGraph:graph,sources:retainedSources,metadata};
   }
   let sources=record.corpus;
   let corpusChecksum=null;
   if(record.corpus_id){
    const raw=await this.store.tx(false,async tx=>(await tx.run('MATCH (item:BMRecord:BMCorpus {id:$id,project_id:$projectId}) RETURN item.payload AS payload',{id:record.corpus_id,projectId:binding.projectId})).records[0]?.get('payload'));
    if(!raw)throw error('The exact saved source corpus is unavailable in this project.',409);
    if(Buffer.byteLength(raw)>boundary)throw error('The saved source corpus exceeds32MiB.',413);
    const corpus=JSON.parse(raw);sources=corpus.works;corpusChecksum=digest(raw);
    if(graph.sourceCorpusId&&graph.sourceCorpusId!==record.corpus_id||record.view_state.snapshot.evidenceCorpusId&&record.view_state.snapshot.evidenceCorpusId!==record.corpus_id)throw error('Saved graph/source corpus binding differs.',409);
   }
   const metadata=Object.entries(record.cited_works||{}).map(([id,row])=>({...row,id:row?.id||id}));
   return {...freeze({target,graph,sources,metadata,binding:{findingId:target.findingId,findingPayloadChecksum:digest(saved),corpusId:record.corpus_id||null,corpusChecksum}}),originalGraph:graph,sources,metadata};
  }
  const reference=await this.store.result(binding.userId,binding.projectId,target.resultId),payload=await this.read(reference.artifact.checksum,reference.artifact.bytes,tagMode);
  if(!['research-unified','research-study-import'].includes(payload.operation)){
   if(target.step!==undefined||target.run!==undefined||target.layer!==undefined||reference.job.stage==='research-engine')throw error('This result has no supported selected paper-network view.',422);
   if(!payload.graph||!Array.isArray(payload.prepared?.works))throw error('The result has no exact retained graph/text population.',422);
   const sources=payload.prepared.works,metadata=payload.prepared.metadata||[];
   return {...freeze({target,graph:payload.graph,sources,metadata,binding:{resultId:target.resultId,resultChecksum:reference.artifact.checksum,sourceArtifactId:reference.artifact.id}}),originalGraph:payload.graph,sources,metadata};
  }
  if(target.step===undefined||target.run===undefined)throw error('Shared-engine naming requires an explicit saved step and run.',422);
  I.unified.check(payload);await I.unified.verifyExecution(payload);
  const manifest=payload.manifest,selected=manifest.results.find(item=>item.step_id===target.step);if(!selected)throw error('The selected engine step does not exist.',422);
  const files=new Map(manifest.files.map(file=>[file.path,file])),read=async name=>{const file=files.get(name);if(!file||file.format!=='json')throw error('Exact retained interpretation input is absent: '+name,409);return this.read(file.sha256,file.bytes,tagMode);};
  const record=await read('jobs/'+selected.job_id+'/result.json');let graphJob=selected.job_id,graph,membership=null,sourceIds,nativeWorks,nativeReceipt,nativeSourceJob;
  if(selected.stage==='run_analysis'){
   const fit=await read('jobs/'+selected.job_id+'/analysis-results.json'),run=fit.runs?.[target.run];if(!run)throw error('The selected retained analysis run is absent.',422);
   const layers=record.parameters?.layer_job_ids;
   if(layers){if(target.layer===undefined||!layers[target.layer])throw error('Joint analyses require an exact retained layer.',422);graphJob=layers[target.layer];membership=run.slice_memberships?.[target.layer]??(record.parameters.mode==='shared_node_multiplex'?run.membership:null);}
   else{if((target.layer??0)!==0)throw error('This analysis has no additional layer.',422);graphJob=record.execution_context?.spec?.dependencies?.construct_network?.job_id;membership=run.membership;}
   if(!graphJob||!membership)throw error('The exact retained graph/membership binding is absent.',409);
   graph=await read('jobs/'+graphJob+'/graph.json');
   if(graph.representation==='hypergraph_incidence'){
    if(fit.representation==='incidence_bipartite'){
     if(!fit.original_memberships?.[target.run])throw error('The retained incidence fit has no exact original-work membership.',409);
     membership={...fit.original_memberships[target.run]};
    }else membership={...membership};
    // Only explicitly retained analytical isolates may be unassigned. Preserve
    // the recorded membership order used to assign the display cluster colors.
    for(const id of graph.isolates||[])if(!Object.hasOwn(membership,id))membership[id]=null;
   }
  }else if(selected.stage==='construct_network'&&options.highlights){
   if(target.run!==0||(target.layer??0)!==0)throw error('This connections-only graph has no search run or extra layer.',422);
   graph=await read('jobs/'+graphJob+'/graph.json');
   // Construction alone has no assigned partition, even if the retained node
   // metadata happens to contain a field called cluster.
   membership=Object.fromEntries(graph.nodes.map(node=>[node.id,null]));
  }else if(selected.stage==='native'){
   if(target.run!==0||(target.layer??0)!==0)throw error('This native graph has no selected search run or layer.',422);
   graph=await read('jobs/'+graphJob+'/native-result.json');graph=graph.graph||graph;
   nativeSourceJob=graphJob;nativeReceipt=await read('jobs/'+graphJob+'/native-receipt.json');sourceIds=nativeReceipt.source_ids;
   nativeWorks=(await read('jobs/'+graphJob+'/native-workset.json')).works;
   if(!Array.isArray(sourceIds)||!Array.isArray(nativeWorks))throw error('Native source population is malformed.',409);
  }else throw error('Choose a retained grouped analysis or native grouped paper graph.',422);
  support(graph);
  const graphRecord=await read('jobs/'+graphJob+'/result.json'),corpusJob=graphRecord.execution_context?.spec?.dependencies?.build_corpus?.job_id||graph.corpus_job;
  if(!corpusJob)throw error('The exact retained source corpus binding is absent.',409);
  if(graph.native_binding){
   const native=graph.native_binding;nativeSourceJob=native.job_id;
   if(native.profile!=='bnr_native_graph_v1'||typeof nativeSourceJob!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(nativeSourceJob)||files.get('jobs/'+nativeSourceJob+'/native-result.json')?.sha256!==native.sha256)throw error('Converted native graph lost its exact source binding.',409);
   nativeReceipt=await read('jobs/'+nativeSourceJob+'/native-receipt.json');
   if(canonical(native.source_ids)!==canonical(nativeReceipt.source_ids))throw error('Converted native source identities differ from their retained receipt.',409);
   sourceIds=nativeReceipt.source_ids;nativeWorks=(await read('jobs/'+nativeSourceJob+'/native-workset.json')).works;
  }
  if(nativeSourceJob&&(nativeReceipt?.input_bindings?.corpus?.job_id!==corpusJob||!Array.isArray(sourceIds)||!Array.isArray(nativeWorks)))throw error('Native source workset belongs to a different corpus or is unavailable.',409);
  const prefix='jobs/'+corpusJob+'/',rawPath=prefix+'raw-records.json',corpus=await read(prefix+'corpus.json');
  let raw;
  const representatives=async()=>{
   const result=[];
   for(const row of corpus){
    let metadata=row.source_metadata;
    if(!metadata||typeof metadata!=='object'||Array.isArray(metadata)){
     raw??=await read(rawPath);metadata=raw[row.raw_row_index];
    }
    if(!metadata||typeof metadata!=='object'||Array.isArray(metadata)||!Array.isArray(row.references)||typeof row.reference_status!=='string')throw error('The exact selected representative/canonical references are unavailable.',409);
    // Match common-engine native ingestion: canonical identity/references come
    // from the selected corpus row, never a union of raw alias observations.
    result.push({...metadata,id:row.id,referenced_works:row.references,_bnr_reference_status:row.reference_status});
   }
   return result;
  };
  let sources=nativeWorks??await representatives();
  if(sourceIds){
   if(!Array.isArray(nativeWorks)||!Array.isArray(sourceIds)||new Set(sourceIds.map(normalizedId)).size!==sourceIds.length)throw error('Native source population is malformed.',409);
   const ids=new Set(sourceIds.map(normalizedId));sources=sources.filter(row=>ids.has(normalizedId(row.id)));
   if(sources.length!==nativeWorks.length||new Set(sources.map(row=>normalizedId(row.id))).size!==ids.size||sources.length!==ids.size)throw error('Native source population is not fully retained.',409);
  }else{
   const ids=new Set(corpus.map(row=>normalizedId(row.id)));sources=sources.filter(row=>ids.has(normalizedId(row.id)));
   if(new Set(sources.map(row=>normalizedId(row.id))).size!==ids.size)throw error('Selected source population is not fully retained.',409);
  }
  const metadata=files.has(prefix+'reference-metadata.json')?await read(prefix+'reference-metadata.json'):[];
  return {...freeze({target,graph,sources,metadata,membership,binding:{resultId:target.resultId,resultChecksum:reference.artifact.checksum,sourceArtifactId:reference.artifact.id,step:target.step,run:target.run,layer:target.layer??null,graphJob,graphChecksum:files.get('jobs/'+graphJob+'/'+(selected.stage==='native'?'native-result.json':'graph.json'))?.sha256,sourceJob:corpusJob,...(nativeSourceJob?{nativeSourceJob,nativeWorksetChecksum:files.get('jobs/'+nativeSourceJob+'/native-workset.json').sha256,nativeReceiptChecksum:files.get('jobs/'+nativeSourceJob+'/native-receipt.json').sha256}:{})}}),originalGraph:graph,sources,metadata,membership};
 }
 async cached(binding,checksum){
  return this.store.tx(false,async tx=>{
   await this.store.gate(binding.userId,binding.projectId,'viewer',tx);
   return (await tx.run('MATCH (:BMProject {id:$projectId})-[:HAS_RESULT]->(result:BMResult)-[:USES_RUN]->(job:BMJob {state:"succeeded"})-[:PRODUCED]->(artifact:BMArtifact {interpretationSelection:$checksum}) RETURN result.id AS id,artifact.checksum AS checksum,artifact.interpretationOperation AS operation,artifact.interpretationCluster AS cluster,artifact.summary AS summary ORDER BY job.completedAt DESC,job.id',{projectId:binding.projectId,checksum})).records.map(row=>row.toObject());
  });
 }
 async preflight(binding,input){
  exact(input,['target']);let selected;try{selected=await this.resolve(binding,input.target);}catch(problem){if(![413,422].includes(problem.status))throw problem;return {schema_version:INTERPRETATION,supported:false,message:problem.message,target:targetSpec(input.target),selectionChecksum:null,clusters:[],coverage:{},keywordsResultId:null,descriptions:{},modelConfigured:{keywords:!!this.integration.runner?.nativeModels?.keywords,description:!!this.integration.runner?.nativeModels?.description}};}
  const cache=[...await this.reviewed.cached(binding,selected.selectionChecksum),...await this.cached(binding,selected.selectionChecksum)],keywords=cache.find(item=>item.operation==='keywords'),descriptions={};
  for(const row of cache)if(row.operation==='description'&&!descriptions[row.cluster]){const summary=JSON.parse(row.summary||'{}');descriptions[row.cluster]={resultId:row.id,heading:summary.heading,status:summary.status};}
  await this.integration.auth.authorize(binding,binding.projectId);
  return {schema_version:INTERPRETATION,...Object.fromEntries(['supported','message','target','selectionChecksum','kind','clusters','coverage'].map(key=>[key,selected[key]])),keywordsResultId:keywords?.id||null,descriptions,modelConfigured:{keywords:!!this.integration.runner?.nativeModels?.keywords,description:!!this.integration.runner?.nativeModels?.description}};
 }
 check(payload){
  if(payload.operation!=='research-interpretation'||payload.schema_version!==INTERPRETATION||!['keywords','description'].includes(payload.interpretationOperation)||!opaque(payload.selectionChecksum)||digest(payload.binding)!==payload.bindingChecksum||digest([INTERPRETATION,payload.binding])!==payload.selectionChecksum)throw error('Saved cluster interpretation binding is invalid.',409);
  return payload;
 }
 async result(binding,id,section='complete'){
  await this.integration.auth.authorize(binding,binding.projectId);const reviewed=await this.reviewed.result(binding,id),reference=reviewed?{artifact:{checksum:reviewed.checksum}}:await this.store.result(binding.userId,binding.projectId,id),payload=reviewed?.payload||this.check(await this.read(reference.artifact.checksum,reference.artifact.bytes));
  if(payload.authorization.projectId!==binding.projectId)throw error('Interpretation belongs to another project.',404);
  const result={id,checksum:reference.artifact.checksum,binding:{...payload.binding,selectionChecksum:payload.selectionChecksum},operation:payload.interpretationOperation,cluster:payload.cluster??null};
  if(section==='summary')return {...result,binding:{target:payload.binding.target,selectionChecksum:payload.selectionChecksum,kind:payload.binding.kind,coverage:payload.binding.coverage,membershipChecksum:payload.binding.membershipChecksum,textChecksum:payload.binding.textChecksum,sourceChecksum:payload.binding.sourceChecksum},summary:{heading:payload.value.heading||null,status:payload.value.status||null,coverage:payload.value.packet?.coverage||payload.value.coverage||null,scientific_assurance:'not_assessed'},artifacts:(payload.value.typed_artifacts||[]).map((file,index)=>({index,path:file.path,bytes:file.bytes,checksum:file.checksum,format:file.format,mediaType:file.mediaType})),evidenceRead:reviewed?'The authored proposal, scoped review and exact member quotations are retained as annotation dependencies; no local model job was executed for this import.':'Full original model output and execution/input receipts remain available via bounded artifact_text pages; summary does not replace the full evidence.'};
  if(section!=='complete')throw error('Choose complete or summary interpretation output.',422);
  return {...result,value:payload.value};
 }
 async submit(binding,input){
  exact(input,['target','expectedSelectionChecksum','idempotencyKey','operation','cluster','keywordsResultId']);
  await this.integration.auth.authorize(binding,binding.projectId,true);
  if(!['keywords','description'].includes(input.operation)||typeof input.idempotencyKey!=='string'||!/^[a-zA-Z0-9._-]{1,100}$/.test(input.idempotencyKey))throw error('Choose keyword preparation or one cluster description with an explicit request key.',422);
  const selected=await this.resolve(binding,input.target);
  if(!opaque(input.expectedSelectionChecksum)||input.expectedSelectionChecksum!==selected.selectionChecksum)throw error('The selected frozen graph/text binding changed. Review it again before naming.',409);
  let keywords,keywordsArtifactId;
  if(input.operation==='description'){
   if(typeof input.cluster!=='string'||!selected.clusters.some(row=>row.id===input.cluster)||!opaque(input.keywordsResultId))throw error('Choose an exact retained cluster and matching keyword result.',422);
   keywords=await this.result(binding,input.keywordsResultId);
   if(keywords.operation!=='keywords'||keywords.binding.selectionChecksum!==selected.selectionChecksum)throw error('Keywords belong to a different frozen graph/text selection.',409);
   keywordsArtifactId=(await this.store.result(binding.userId,binding.projectId,input.keywordsResultId)).artifact.id;
  }else if(input.cluster!==undefined||input.keywordsResultId!==undefined)throw error('Keyword preparation has no cluster or prior keyword selector.',422);
  if(!this.integration.runner?.nativeModels?.[input.operation])throw error('The pinned shared-engine model profile for this operation is not configured.',503);
  const operatorIdentity=await this.integration.computations.modelProfile();
  const frozen={...selected.frozen,...(keywords?{themes:keywords.value}:{})};
  if(Buffer.byteLength(canonical(frozen))>13*1024**2)throw error('The exact frozen naming input exceeds13MiB. Select a smaller retained grouping.',413);
  const payload={operation:'research-interpretation',execution_id:executionId([binding.userId,binding.projectId,'interpretation',input.idempotencyKey]),schema_version:INTERPRETATION,interpretationOperation:input.operation,selectionChecksum:selected.selectionChecksum,binding:selected.binding,bindingChecksum:digest(selected.binding),frozen,operatorIdentity,authorization:binding,engine_identity:this.integration.runner.identity,...(input.cluster?{cluster:input.cluster}:{}),...(keywordsArtifactId?{parentArtifactId:keywordsArtifactId}:{}),...(selected.binding.source.sourceArtifactId?{evidenceArtifactId:selected.binding.source.sourceArtifactId}:{}),...(selected.binding.source.resultId?{sourceResultId:selected.binding.source.resultId}:{})};
  const blob=await this.files.put(payload),id=await this.store.tx(true,tx=>this.store.registerArtifact(tx,{...blob,scope:'project:'+binding.projectId,kind:'interpretation-input'}));
  const created=await this.integration.auth.submit(binding,'interpretation:'+input.idempotencyKey,payload,{id});
  return this.integration.status(binding,created.id);
 }
 async run(job,input,signal){
  const I=this.integration,authorize=()=>I.auth.authorize(input.authorization,input.authorization.projectId,true);
  await authorize();if(canonical(input.engine_identity)!==canonical(I.runner.identity)||input.operatorIdentity!==await I.computations.modelProfile())throw error('Naming implementation/model identity changed; submit a fresh request.',409);
  if(digest(input.binding)!==input.bindingChecksum)throw error('Queued naming binding changed.',409);
  const operation=input.interpretationOperation,modelInput={...(operation==='keywords'?{works:input.frozen.textWorks,sourceCorpusId:input.selectionChecksum}:{graph:input.frozen.graph,themes:input.frozen.themes,works:input.frozen.works}),researchAuthorization:input.authorization};
  const timer=setInterval(()=>authorize().catch(()=>job.controller?.abort()),500);timer.unref();
  let produced;try{signal?.throwIfAborted();produced=await I.computations.child(job,operation,modelInput,operation==='description'?{cluster:input.cluster}:{},false);await authorize();signal?.throwIfAborted();}finally{clearInterval(timer);}
  const result={operation:'research-interpretation',execution_id:input.execution_id,schema_version:INTERPRETATION,interpretationOperation:operation,selectionChecksum:input.selectionChecksum,binding:input.binding,bindingChecksum:input.bindingChecksum,cluster:input.cluster??null,value:produced.value,authorization:input.authorization,operatorIdentity:input.operatorIdentity,...(input.parentArtifactId?{parentArtifactId:input.parentArtifactId}:{}),...(input.evidenceArtifactId?{evidenceArtifactId:input.evidenceArtifactId}:{}),sourceResultId:input.sourceResultId||null,scientific_assurance:'not_assessed'};
  if(Buffer.byteLength(canonical(result))>boundary)throw error('Exact interpretation output exceeds32MiB; no evidence was truncated.',413);
  return result;
 }
 async publication(job,payload,tx){
  this.check(payload);if(payload.operatorIdentity!==await this.integration.computations.modelProfile())throw error('Naming model changed before publication.',409);
  const id=digest([payload.authorization.projectId,job.id]);
  await tx.run('MATCH (project:BMProject {id:$projectId}),(job:BMJob {id:$jobId}) MERGE (result:BMResult {id:$id}) ON CREATE SET result.projectId=$projectId,result.jobId=$jobId,result.createdAt=$now MERGE (project)-[:HAS_RESULT]->(result) MERGE (result)-[:USES_RUN]->(job)',{projectId:payload.authorization.projectId,jobId:job.id,id,now:Date.now()});
 }
}
