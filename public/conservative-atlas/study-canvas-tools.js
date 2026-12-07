import {clone,plan,step} from './study-model.js';
import {StudyClient,node,button,table,resultSections,canvasPacket} from './study-results.js';

const sameView=(a,b)=>!!a&&!!b&&a.resultId===b.resultId&&a.step===b.step&&(a.run||0)===(b.run||0)&&(a.layer||0)===(b.layer||0);
const fail=message=>{throw Error(message);};
const graphResults=new Set(['clustering','coupling','history','temporal','semantic-network','collaboration-network','drill']);

// Only retained manifest steps become prerequisites. Display nodes/links never enter a request.
export function canvasContinuation(context,kind,options={}){
 const {manifest,selection,record,reference,network,networkRecord}=context;
 const parentBindings={'canvas-parent':selection.step},steps=[];
 const alias=(job,name,fallback)=>{const ref=manifest.results.find(r=>r.job_id===job);if(ref){parentBindings[name]=ref.step_id;return name;}if(job&&manifest.files?.some(f=>f.path===`jobs/${job}/result.json`)){parentBindings[name]='job:'+job;return name;}if(fallback)return fallback;fail('The exact prerequisite is not retained in this saved result. Open its original network version first.');};
 const deps=networkRecord?.execution_context?.spec?.dependencies||record.execution_context?.spec?.dependencies||{};
 const base={build_corpus:alias(network?.corpus_job||deps.build_corpus?.job_id,'canvas-corpus','corpus'),audit_corpus:alias(network?.audit_job||deps.audit_corpus?.job_id,'canvas-audit','audit')};
 const native=reference.stage==='native';let title=kind.replaceAll('-',' '),windows=null;
 if(native){
  let settings=clone(options),operation=kind;
  if(kind==='scientific-roles')settings={paths:options.paths===true,...(options.paths?{distance:options.distance||'inverse-strength'}:{})};
  if(kind==='incidence-null')settings={samples:Number(options.samples||50),seed:20261019,...(options.attempts?{attempts:options.attempts}:{})};
  if(kind==='reliability')settings={samples:Number(options.samples||10),options:{mode:options.mode||'evidence',seedOffset:options.mode==='sources'?2000:0}};
  if(kind==='role-sensitivity')settings={samples:Number(options.samples||10)};
  if(kind==='construction-comparison'||kind==='optimization-variability')settings={};
  if(kind==='sensitivity'||kind==='coupling-scan')settings={};
  if(kind==='semantic-sensitivity'||kind==='collaboration-sensitivity')settings={};
  if(kind==='publication-bursts'){if(settings.kind!=='topics')delete settings.minimumScore;if(settings.kind!=='terms')delete settings.textScope;}
  if(kind==='semantic-network'){
   if(settings.kind==='topics'){delete settings.minimumSimilarity;delete settings.textScope;delete settings.useCachedAbstracts;}else delete settings.minimumScore;
   if(settings.kind==='embeddings'){delete settings.vocabularyLimit;delete settings.minimumSupport;}
  }
  if(kind==='temporal-series'){delete settings.starts;}
  if(kind==='clustering'){
   const algorithm=options.algorithm||network?.clustering?.algorithm||'leiden',networkModel=options.networkModel||network?.networkModel||'pairwise';
   settings={algorithm,networkModel,seed:algorithm==='sbm'?42:Number(options.seed??42),trials:Number(options.trials??(algorithm==='infomap'?10:3)),...(algorithm==='leiden'?{resolution:options.resolution??network.resolution??.02}:algorithm==='infomap'?{markovTime:Number(options.markovTime??network?.clustering?.markovTime??1)}:algorithm==='sbm'?{selectedLevel:Number(options.selectedLevel??0)}:{hypergraphObjective:options.hypergraphObjective||network?.clustering?.hypergraphObjective||'linear',hypergraphSearch:options.hypergraphSearch||network?.clustering?.hypergraphSearch||'mixed',hypergraphResolution:Number(options.hypergraphResolution??network?.clustering?.hypergraphResolution??1)})};
  }
  if(kind==='coupling'){operation='network';settings={method:'coupling',minimumShared:Number(options.minimumShared||options.support||1),minimumCosine:Number(options.minimumCosine??0)};}
  const bindings={native_graph_job:'canvas-parent'};
  if(kind==='semantic-network'&&settings.kind==='embeddings'||kind==='semantic-sensitivity'&&context.nativeCacheJob||kind==='research-check'&&options.kind==='text-neighbours'){
   if(!context.nativeCacheJob)fail('This result has no exact retained text-vector cache. Build a meaning comparison with a configured encoder first.');
   bindings.native_cache_job=alias(context.nativeCacheJob,'canvas-cache');
  }
  if(kind==='drill'){steps.push(step('canvas-bundles','native',{profile:'bibliomap_native_v1',operation:'bundles',settings:{support:Number(network?.minimumSupport||1)}},base,{native_graph_job:'canvas-parent'}));bindings.native_bundles_job='canvas-bundles';}
  if(kind==='research-check'&&options.kind==='compare')fail('Comparing another result requires an explicit two-input comparison plan. Its graph cannot replace this result’s exact bound inputs.');
  steps.push(step('canvas-tool','native',{profile:'bibliomap_native_v1',operation,settings},base,bindings));
 }else{
  if(!Array.isArray(network?.edges)||network.representation==='hypergraph_incidence')fail('This tool requires a retained pairwise network. Whole-group analysis needs an incidence-aware diagnostic; its display projection will not be substituted.');
  const net=reference.stage==='construct_network'?'canvas-parent':alias(context.networkJob,'canvas-network');
  const dependencies={...base,construct_network:net};let parameters,stage='diagnostics',bindings={};
  if(kind==='clustering'){
   if(options.networkModel&&options.networkModel!=='pairwise')fail('Changing to whole groups requires reconstructing the selected evidence with that model. Use Adjust settings; this saved pairwise graph will not be relabeled.');
   const algorithm=options.algorithm||record.parameters?.optimizer||'leiden',seed=Number(options.seed??record.parameters?.seeds?.[selection.run||0]??42);
   stage='run_analysis';title='Updated grouping on the exact saved network';
   if(algorithm==='leiden'){
    if(network.directed)fail('Leiden CPM requires an undirected network. Choose directed Infomap for citation arrows.');
    if(options.resolution==='auto')fail('Compare detail levels first, then choose an explicit level in Adjust settings.');
    parameters={representation:'weighted_pairwise',optimizer:'leiden',objective:'cpm',resolution:Number(options.resolution??record.parameters?.resolution??.02),seeds:[seed],iterations:2,compute_metrics:false};
   }else if(algorithm==='infomap')parameters={representation:'weighted_pairwise',optimizer:'infomap',objective:'map_equation',seeds:[Math.max(1,seed)],flow_model:network.directed?'directed':'undirected',two_level:true,markov_time:Number(options.markovTime??record.parameters?.markov_time??1),trials:Number(options.trials??10)};
   else fail('Choose this optimizer in Adjust settings so its complete method-specific contract can be reviewed. No alternate optimizer was substituted.');
  }else if(kind==='scientific-roles'||kind==='roles'){
   if(network.directed){title='Directed structural positions';parameters={operation:'structural_metrics',metrics:['degree','pagerank'],pagerank:{alpha:.85,tolerance:1e-10,max_iterations:1000},...(options.paths?{path_distance:options.distance==='unweighted'?'unweighted':'inverse_similarity',metrics:['degree','pagerank','betweenness']}: {})};}
   else if(reference.stage==='run_analysis'){title='Positions in the selected saved grouping';parameters={operation:'frozen_partition_roles',run_index:selection.run||0,layer_index:selection.layer||0,...(options.paths?{path_distance:options.distance==='unweighted'?'unweighted':'inverse_similarity'}:{})};bindings.source_analysis_job='canvas-parent';}
   else{title='Structural positions · no grouping requested';parameters={operation:'structural_metrics',metrics:['degree','k_core'],...(options.paths?{metrics:['degree','k_core','betweenness'],path_distance:options.distance==='unweighted'?'unweighted':'inverse_similarity'}:{})};}
  }else if(kind==='reliability'){
   if(!['co_citation','bibliographic_coupling'].includes(network.spec?.method))fail('Source-incidence resampling applies here to citation networks. Use this method’s construction check instead.');
   if(options.mode==='sources')fail('Source-paper sampling is different from incidence-event resampling. This saved engine method requires an explicit source-sampling plan; no reference-event check was substituted.');
   title=(network.spec.method==='bibliographic_coupling'?'Shared-reference':'Source')+' incidence resampling · fixed saved nodes';parameters={operation:'incidence_resampling',seed:20261019,draws:Number(options.samples||10),universe_policy:'fixed_original_nodes'};
  }else if(kind==='incidence-null'){
   if(network.spec?.method!=='co_citation')fail('This incidence-switch null is defined for co-citation events. It does not test this construction.');
   title='Source–reference incidence null';parameters={operation:'switch_null',seed:20261019,draws:Number(options.samples||50),burnin_attempts:1000,thinning_attempts:100};
  }else if(kind==='construction-comparison'){
   if(!['co_citation','bibliographic_coupling'].includes(network.spec?.method))fail('The normalization comparison requires co-citation or bibliographic coupling.');
   title='Connection normalization sensitivity';parameters={operation:'construction_sensitivity',variants:['raw','cosine','association_strength_unscaled'].map(normalization=>({...clone(network.spec),normalization}))};
  }else if(kind==='optimization-variability'){
   if(reference.stage!=='run_analysis'||!['leiden','infomap'].includes(record.parameters?.optimizer)||record.parameters?.layer_job_ids)fail('Repeat-search checks require a saved single-network Leiden or Infomap fit. This optimizer requires its own explicit check.');
   const settings=clone(record.parameters);settings.seeds=Array.from({length:5},(_,i)=>Math.max(settings.optimizer==='infomap'?1:0,Number(record.parameters.seeds?.[selection.run||0]||0))+i);if(settings.optimizer==='leiden')settings.compute_metrics=false;delete settings.path_distance;delete settings.max_exact_path_nodes;
   title='Repeated searches at the saved settings';parameters={operation:'settings_scan',settings:[settings]};
  }else if(kind==='scan'){
   if(options.compareObjectives)fail('Cross-objective comparison requires separate explicit plans; quality scores cannot select an objective automatically.');
   if(record.parameters?.optimizer!=='leiden'||record.parameters?.objective!=='cpm'||record.parameters?.layer_job_ids)fail('This detail-level comparison requires a saved single-network Leiden CPM fit.');
   const current=record.parameters.resolution;title='Detail-level comparison · no automatic recommendation';parameters={operation:'settings_scan',settings:[.5,1,2].map(scale=>({...clone(record.parameters),resolution:current*scale,compute_metrics:false}))};for(const point of parameters.settings){delete point.path_distance;delete point.max_exact_path_nodes;}
  }else if(kind==='sensitivity'||kind==='coupling-scan'){
   if(!['co_citation','bibliographic_coupling'].includes(network.spec?.method))fail('These evidence-threshold controls require a co-citation or coupling construction.');
   title='Evidence-support threshold sensitivity';parameters={operation:'construction_sensitivity',variants:[0,1,2].map(offset=>({...clone(network.spec),min_support:Number(network.spec.min_support||1)+offset}))};
  }else if(kind==='validation'){
   if(!['co_citation','bibliographic_coupling'].includes(network.spec?.method))fail('Degree-stratified citation-overlap significance is defined for co-citation and bibliographic coupling. It does not test this network construction.');
   title='Connection overlap significance · exact saved node universe';parameters={operation:'overlap_test',alpha:Number(options.alpha??.05),universe_policy:'fixed_original_nodes'};
  }else if(kind==='independent-check'){title='Independent network construction check';stage='validate';parameters={max_verifier_nodes:2000};}
  else if(kind==='backbone'){title='Disparity mask · analytical network unchanged';parameters={operation:'disparity_mask',alpha:Number(options.alpha??.05),endpoint_rule:options.endpoint_rule||'or'};}
  else if(kind==='temporal-series'){
   if(options.universe!=='changing')fail('These publication windows rebuild nodes in each period. Choose “Reselect within parent scope”; fixed-parent windows require a separately declared method.');
   const from=Number(options.from),to=Number(options.to),width=Number(options.width),increment=Number(options.step);
   if(![from,to,width,increment].every(Number.isInteger)||width<1||increment<1||from>to)fail('Choose ordered whole years and positive window width and step.');
   if(network.directed)fail('These publication-window controls request undirected Leiden CPM. Use the directed-citation period recipe with directed Infomap instead.');
   if(!Number.isFinite(Number(options.resolution))||Number(options.resolution)<=0||!Number.isInteger(Number(options.seed))||Number(options.seed)<0)fail('Choose a positive CPM detail level and a nonnegative whole-number seed.');
   windows=[];for(let y=from;y<=to;y+=increment){windows.push([y,Math.min(to,y+width-1)]);if(windows.length>15)fail('Choose at most 15 windows per run; increase the year step for a longer span.');}
   title='Publication windows · independent Leiden CPM fits';
   windows.forEach(([year_min,year_max],i)=>{const prefix='window-'+(i+1),c=prefix+'-papers',a=prefix+'-audit',g=prefix+'-network',fit=i===windows.length-1?'canvas-tool':prefix+'-groups';steps.push(step(c,'build_corpus',{eligibility:{year_min,year_max}},{},{source_job:base.build_corpus}),step(a,'audit_corpus',{},{build_corpus:c}),step(g,'construct_network',clone(network.spec),{build_corpus:c,audit_corpus:a}),step(fit,'run_analysis',{representation:'weighted_pairwise',optimizer:'leiden',objective:'cpm',resolution:Number(options.resolution),seeds:[Number(options.seed),Number(options.seed)+1,Number(options.seed)+2],iterations:2,compute_metrics:false},{construct_network:g}));});
  }else if(kind==='research-check'&&options.kind==='seed')return canvasContinuation(context,'optimization-variability',{});
  else if(kind==='research-check'&&options.kind==='edge-audit')return canvasContinuation(context,'independent-check',{});
  else if(kind==='research-check'&&options.kind==='threshold'){
   if(!['co_citation','bibliographic_coupling'].includes(network.spec?.method))fail('This threshold check applies to citation networks.');
   title='Recorded-support threshold sensitivity';parameters={operation:'construction_sensitivity',variants:[1,2,3].map(offset=>({...clone(network.spec),min_support:Number(network.spec.min_support||1)+offset}))};
  }else if(kind==='drill'&&options.anchors?.length===1){title='Exact network neighborhood';parameters={operation:'ego',root:options.anchors[0],hops:1};}
  else fail('“'+title+'” has no equivalent for this saved engine method with these controls. The exact graph and grouping are preserved. Use a method-specific plan rather than converting the display into a different scientific model.');
  if(!windows)steps.push(step('canvas-tool',stage,parameters,dependencies,bindings));
 }
 return {plan:plan(steps),parentBindings,title,windows,typed:!native&&kind!=='clustering',native,graphResult:native&&graphResults.has(kind)||kind==='clustering'};
}

export async function readCanvasContext(client,graph,{needCache=false}={}){
 const selection=graph._studyView?clone(graph._studyView):null;if(!selection||selection.resultId!==graph._resultId)fail('Reopen this saved study result to bind its exact step and run.');
 const manifest=await client.manifest(selection.resultId),reference=manifest.results.find(r=>r.step_id===selection.step);
 if(!reference)fail('The selected saved analysis step is absent.');
 const input=await client.json(selection.resultId,manifest,'project-input.json');
 const record=await client.json(selection.resultId,manifest,`jobs/${reference.job_id}/result.json`);
 let networkJob=reference.job_id,networkRecord=record,network,nativeCacheJob;
 if(reference.stage==='native'){
  const value=await client.json(selection.resultId,manifest,`jobs/${reference.job_id}/native-result.json`);network=value.graph||value;
  if(needCache){let current=record;const seen=new Set();for(let depth=0;depth<32;depth++){if(current.parameters?.native_cache_job){nativeCacheJob=current.parameters.native_cache_job;break;}const parent=current.parameters?.native_graph_job;if(!parent)break;if(seen.has(parent))fail('The retained native graph lineage contains a cycle.');seen.add(parent);current=await client.json(selection.resultId,manifest,`jobs/${parent}/result.json`);if(depth===31)fail('The retained text-cache lineage exceeds the bounded lookup. Open the original meaning comparison first.');}}
 }
 else{
  if(reference.stage==='run_analysis'){
   const saved=await client.json(selection.resultId,manifest,`jobs/${reference.job_id}/analysis-results.json`);if(!saved.runs?.[selection.run||0])fail('The selected saved run is absent.');
   networkJob=record.parameters?.layer_job_ids?.[selection.layer||0]||record.execution_context?.spec?.dependencies?.construct_network?.job_id;if(!networkJob)fail('The selected analysis has no exact network binding.');
   networkRecord=await client.json(selection.resultId,manifest,`jobs/${networkJob}/result.json`);
  }else if(reference.stage!=='construct_network')fail('Open a saved network or grouping before using a canvas tool.');
  network=await client.json(selection.resultId,manifest,`jobs/${networkJob}/graph.json`);
 }
 return {selection,manifest,input,reference,record,network,networkJob,networkRecord,nativeCacheJob};
}

export function createStudyCanvasStage({remote,canvas,study,projects,Client=StudyClient,uuid=()=>crypto.randomUUID(),present=showStudyContinuation,notify=()=>{}}){
 return (graph,kind,settings={},progress=()=>{})=>{
  const controller=new AbortController(),selection=graph._studyView?clone(graph._studyView):null,projectId=graph._projectId,selectionVersion=remote.selectionVersion||0,navigation=study.state().navigation;let jobId;
  const cancelled=()=>{if(controller.signal.aborted)fail('Request cancelled. Any completed version remains in History.');};
  const fenced=()=>{cancelled();if(!selection)fail('Reopen this saved study result to bind its exact step and run.');if(remote.canCompute===false)fail('This project is view-only.');if(canvas.graph()?._projectId!==projectId||!sameView(canvas.graph()?._studyView,selection)||!sameView(study.state().selection,selection)||(remote.selectionVersion||0)!==selectionVersion||study.state().navigation!==navigation)fail('The selected result changed. Any completed check remains in History.');};
  const promise=(async()=>{
   fenced();if(['drill','temporal-series','coupling-scan'].includes(kind)&&graph.clustering?.pairwiseBackend==='leidenalg')fail("These tools refit with the earlier JavaScript clustering, which would not match this map: it was clustered with the Python CPM solver. They are unavailable here; the map itself and its other checks are unaffected.");if(['description','keywords','theme-headings'].includes(kind))fail('Use Name clusters for this saved study. Its naming controls bind the selected run and retained text through the shared interpretation service.');
   const client=new Client(remote,projectId),context=await readCanvasContext(client,graph,{needCache:kind==='semantic-sensitivity'||kind==='semantic-network'&&settings.kind==='embeddings'||kind==='research-check'&&settings.kind==='text-neighbours'});fenced();
   const continuation=canvasContinuation(context,kind,settings),parent=context.input?.exchange?.parent;
   if(!parent?.evidence_id||!parent.evidence_checksum)fail('This imported study lacks an admitted evidence binding. Use its reviewed continuation controls first.');
   const created=await client.api('engine/jobs','POST',{evidenceId:parent.evidence_id,expectedEvidenceChecksum:parent.evidence_checksum,idempotencyKey:uuid(),protocol:clone(context.input.protocol),eligibility:clone(context.input.eligibility||{}),plan:continuation.plan,parentResultId:selection.resultId,expectedParentChecksum:context.manifest.checksum,parentBindings:continuation.parentBindings});
   jobId=created.id;if(controller.signal.aborted){await client.api('jobs/'+jobId+'/cancel','POST',{});cancelled();}
   const finished=await client.wait(created,progress,controller.signal);cancelled();
   if(projects.activeProject?.()?.id===projectId)await study.refresh();
   fenced();const manifest=await client.manifest(finished.resultId),reference=manifest.results.find(r=>r.step_id==='canvas-tool');if(!reference)fail('The completed check has no retained output step.');
   const name=continuation.native?'native-result.json':reference.stage==='validate'?'validation-report.json':reference.stage==='run_analysis'?'analysis-results.json':reference.stage==='temporal'?'temporal-results.json':'diagnostics.json';
   let value=await client.json(finished.resultId,manifest,`jobs/${reference.job_id}/${name}`);fenced();
   if(continuation.windows){const windows=[];for(let i=0;i<continuation.windows.length;i++){const prefix='window-'+(i+1),fitStep=i===continuation.windows.length-1?'canvas-tool':prefix+'-groups',fit=manifest.results.find(r=>r.step_id===fitStep),net=manifest.results.find(r=>r.step_id===prefix+'-network'),saved=await client.json(finished.resultId,manifest,`jobs/${fit.job_id}/analysis-results.json`),graph=await client.json(finished.resultId,manifest,`jobs/${net.job_id}/graph.json`);windows.push({years:continuation.windows[i],network_step:net.step_id,grouping_step:fit.step_id,nodes:graph.nodes.length,edges:graph.edges.length,groups:new Set(Object.values(saved.runs[0]?.membership||{}).filter(v=>v!==null)).size});}value={windows,settings:clone(settings),last_window_analysis:value,limitations:['Independent publication-year windows; not historical citation snapshots or joint temporal optimization','Each window reconstructs and fits its own recorded evidence; missing publication years are excluded','Use the saved result’s analysis-step selector to inspect every period']};fenced();}
   const receipt={resultId:finished.resultId,checksum:manifest.checksum,step:reference.step_id,source:selection,title:continuation.title};graph._studyChecks=[...(graph._studyChecks||[]),receipt];
   if(continuation.typed){const wrapper={_studyContinuation:receipt,value};present(wrapper,study);progress('Completed and saved: '+continuation.title+'. Scientific validation remains separate.');return wrapper;}
   if(continuation.graphResult){
    const next=continuation.native?value.graph||value:context.network,membership=continuation.native?null:value.runs?.[0]?.membership;let corpus=[];const record=await client.json(finished.resultId,manifest,`jobs/${reference.job_id}/result.json`),corpusJob=next.corpus_job||record.execution_context?.spec?.dependencies?.build_corpus?.job_id;if(corpusJob)corpus=await client.json(finished.resultId,manifest,`jobs/${corpusJob}/corpus.json`);
    const params=continuation.plan.steps.at(-1).parameters,packet=canvasPacket(next,corpus,membership,{id:finished.resultId,projectId,title:continuation.title,optimizer:params.optimizer,objective:params.objective,resolution:params.resolution});packet.graph._studyView={resultId:finished.resultId,step:'canvas-tool',run:0,layer:0};fenced();
    await study.openResult(finished.resultId,{step:'canvas-tool',view:'network'});return packet.graph;
   }
   if(kind==='temporal-series')graph.temporalSeries=value;if(kind==='publication-bursts')graph.burstReport=value;
   notify({id:finished.resultId,source:graph,value,study:receipt});return value;
  })();
  return {promise,cancel(){controller.abort();if(jobId)new Client(remote,projectId).api('jobs/'+jobId+'/cancel','POST',{}).catch(()=>{});}};
 };
}

export function showStudyContinuation(result,study=window.ATLAS_STUDY){
 const receipt=result._studyContinuation,dialog=node('dialog'),content=node('div');dialog.className='study-inspector';dialog.append(content);
 content.append(node('h2',receipt.title),node('p','Completed in the shared engine and saved as a separate result. The original network and selected grouping are unchanged. Scientific interpretation and expert review remain unassessed.'));
 for(const section of resultSections(result.value))content.append(node('h3',section.name.replaceAll('_',' ')),table(section.rows,()=>{},section.name));
 const exact=node('details');exact.append(node('summary','Exact output and provenance'),node('pre',JSON.stringify(result,null,2)));content.append(exact,button('Open saved result',async()=>{dialog.close();await study.openResult(receipt.resultId,{step:receipt.step,view:'table'});}),button('Close',()=>dialog.close()));
 dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
}

export function installStudyCanvasTools(){
 const remote=window.BIBLIOMAP,study=window.ATLAS_STUDY;if(!remote||!study)return;
 study.canvasStage=createStudyCanvasStage({remote,study,canvas:window.atlasSharedCanvas,projects:window.ATLAS_PROJECTS,notify:detail=>window.dispatchEvent(new CustomEvent('bibliomap:derived',{detail}))});
}
