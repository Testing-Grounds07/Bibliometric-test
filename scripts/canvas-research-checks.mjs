import {bindRetainedChecks,researchGraphDigest,researchGraphIdentity,researchTypeMap,assertLegacyCountEvidence} from './retained-research-checks.mjs';
import {preflightResearchCheck,RESEARCH_CHECK_LIMITS,RESEARCH_CHECK_VERSION} from './research-check-methods.mjs';
import {clusterMapChecks,syncClusterMapChecks,clearClusterMapChecks} from './cluster-research-indicators.mjs';

if(typeof window!=='undefined'&&window.atlasSharedCanvas&&window.atlasWorkspaceShell){
 const make=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;},base=new URL('/conservative-atlas/',location.href);
 const panel=make('details');panel.id='researchChecks';panel.className='research-checks';panel.append(make('summary','Research checks'));
 const status=make('p');status.setAttribute('role','status');const tileContext=make('p');tileContext.id='clusterResearchCheckContext';tileContext.className='cluster-check-context';tileContext.hidden=true;const retained=make('div'),fresh=make('details');fresh.append(make('summary','Run a research check'));
 panel.append(status,tileContext,retained,fresh);document.querySelector('#analysisPanel .shell-panel-body')?.append(panel);
 const notice=make('p','These checks compare maps and constructions. They do not give per-cluster confidence, approve AI names or establish article quality. Opening a saved map does not rerun them.');fresh.append(notice);
 const select=make('select');select.id='researchCheckKind';select.setAttribute('aria-label','Research check');
 const names={'seed':'Optimizer seeds','threshold':'Edge thresholds','article-only':'Article-only restriction','reference-ablation':'Remove influential references','text-neighbours':'Text neighbour counts','compare':'Compare another saved map','edge-audit':'Audit coupling edges','rank-cutoff':'Candidate rank cutoffs'};
 for(const [value,label]of Object.entries(names))select.append(new Option(label,value));
 const reference=make('input');reference.id='researchCheckReferences';reference.placeholder='One or two OpenAlex reference IDs, separated by commas';reference.setAttribute('aria-label','References to remove');
 const comparison=make('select');comparison.id='researchCheckComparison';comparison.setAttribute('aria-label','Saved map to compare');
 const rank=make('select');rank.id='researchCheckRankMetric';rank.setAttribute('aria-label','Ranking measure');for(const [value,label]of[['strength','Coupling / network strength'],['incoming','Observed citations from this corpus'],['global-citations','Retained global citation counts']])rank.append(new Option(label,value));
 const countField=make('select');countField.id='researchCheckCountField';countField.setAttribute('aria-label','Source field containing global citation counts');for(const value of['citedBy','cited_by_count'])countField.append(new Option('Source field: '+value,value));
 const reason=make('p'),run=make('button','Run check'),cancel=make('button','Cancel check'),progress=make('p'),outputs=make('div');run.type=cancel.type='button';cancel.hidden=true;progress.setAttribute('role','status');
 fresh.append(select,reference,comparison,rank,countField,reason,run,cancel,progress,outputs);
 let manifestPromise,entry=null,boundGraph=null,boundDigest=null,lastIdentity='',ticket=0,comparisonTicket=0,choiceTicket=0,worker=null,remoteJob=null,timer=null,records=[],cache=null,typeMap=null,comparisonGraph=null,projectMaps=[],pending=null;
 const verified=new Map();
 function resetTileContext(){tileContext.hidden=true;tileContext.textContent='';panel.querySelector('summary').removeAttribute('aria-describedby');for(const row of retained.querySelectorAll('[data-study-context]'))row.hidden=false;}
 function showChecks(graph=null,cluster=null){
  if(graph){if(graph!==boundGraph||window.atlasSharedCanvas.graph()!==graph)return;if(JSON.stringify(researchGraphIdentity(graph))!==lastIdentity){clearClusterMapChecks(document);resetTileContext();window.ATLAS_RESEARCH_CHECKS.sync();return;}const info=clusterMapChecks(graph,cluster,{entry,digest:boundDigest});if(!info)return;tileContext.textContent=`Cluster ${cluster} · ${info.members} works. These checks apply to the whole map, not a stability rating for this cluster. A global agreement score does not establish how this individual cluster holds together.`;tileContext.hidden=false;panel.querySelector('summary').setAttribute('aria-describedby',tileContext.id);for(const row of retained.querySelectorAll('[data-study-context]'))row.hidden=true;}
  else resetTileContext();
  window.atlasWorkspaceShell.show('analysis');panel.open=true;panel.querySelector('summary').focus({preventScroll:true});panel.scrollIntoView({block:'nearest'});
 }
 function tileIndicators(identity=null){const graph=window.atlasSharedCanvas.graph();if(graph!==boundGraph||(identity||JSON.stringify(researchGraphIdentity(graph)))!==lastIdentity)return clearClusterMapChecks(document);syncClusterMapChecks(document,graph,{entry,digest:boundDigest},showChecks);}
 document.getElementById('validationResultsDetails')?.addEventListener('click',resetTileContext);
 const projectSection=make('details');projectSection.id='projectResearchChecks';projectSection.className='project-section project-disclosure';projectSection.hidden=true;const projectBody=make('div');projectBody.className='project-section-body';projectSection.append(make('summary','Research checks'),projectBody);document.getElementById('projectResearchReports')?.after(projectSection);let projectEpoch=0;
 async function projectChecks(projectId){const epoch=++projectEpoch;projectSection.hidden=true;if(!projectId||window.BIBLIOMAP?.active)return;try{const manifest=await readManifest();if(epoch!==projectEpoch)return;const maps=manifest.maps.filter(m=>m.project_id===projectId);if(!maps.length)return;projectBody.replaceChildren(make('p',`Original research checks are indexed for ${maps.length} saved maps in this project. Opening a map verifies its exact graph and supporting files before showing results.`));const button=make('button','View current map’s checks');button.type='button';button.onclick=()=>showChecks();projectBody.append(button,make('p','Includes optimizer seeds, construction thresholds, article restriction, influential-reference removals, text/citation comparisons and candidate-discovery checks. Source appraisal and review limits are retained separately.'));projectSection.hidden=false;}catch{/* Current-map panel exposes any index error without blocking Projects. */}}
 async function bytes(path){if(!verified.has(path))verified.set(path,fetch(new URL(path,base),{cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error('Supporting research file could not be loaded.');const data=await r.arrayBuffer();if(data.byteLength>8000000)throw Error('Supporting file exceeds display budget.');return data;}).catch(e=>{verified.delete(path);throw e;}));return verified.get(path);}
 const readManifest=()=>manifestPromise||(manifestPromise=fetch(new URL('ai-research/research-checks-v1.json',base),{cache:'no-cache'}).then(async r=>{if(!r.ok)throw Error('Retained checks could not be loaded.');const raw=await r.text();if(raw.length>3000000)throw Error('Research index exceeds its display budget.');return JSON.parse(raw);}).catch(e=>{manifestPromise=null;throw e;}));
 function stop(message='Cancelled. No partial result was saved.'){worker?.terminate();worker=null;remoteJob?.cancel();remoteJob=null;clearTimeout(timer);cancel.hidden=true;run.disabled=false;progress.textContent=message;}
 function link(path,label){const a=make('a',label);a.href=new URL(path,base).href;a.target='_blank';a.rel='noopener';return a;}
 function download(value,name){const button=make('button','Download results');button.type='button';button.onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=make('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};return button;}
 function renderRetained(){
  retained.replaceChildren();if(!entry)return;
  retained.append(make('h3','Retained research results'),make('p',`${entry.nodes} works · ${entry.edges.toLocaleString()} edges · ${entry.isolates} isolates. Exact saved graph and supporting files matched.`));
  retained.append(make('p','ARI (adjusted Rand index) compares two groupings on the same named works: 1 means identical, values near 0 mean little agreement beyond chance. It is not a cluster stability rating.'));
  for(const check of entry.checks){const row=make('details');if(check.relationship.startsWith('Study context'))row.dataset.studyContext='true';row.append(make('summary',(check.relationship.startsWith('Study context')?'Study context · ':'')+check.title),make('p',check.relationship),make('p',check.scope),make('p',check.summary),link(check.artifact,'Read original numerical results'));const raw=make('pre',JSON.stringify(check.result,null,2));row.append(raw);retained.append(row);}
  const limits=make('details');limits.append(make('summary','Not assessed by the original research'));for(const item of entry.not_assessed)limits.append(make('p',item));retained.append(limits);
  const appraisal=make('div');appraisal.dataset.studyContext='true';appraisal.append(make('p',entry.source_appraisal.scope),link(entry.source_appraisal.report,'Read source appraisal and interpretation'));retained.append(appraisal,download(entry,'retained-research-checks.json'));
 }
 function renderRuns(graph){
  outputs.replaceChildren();const matching=(graph.researchCheckRuns||[]).filter(item=>item.graph_sha256===boundDigest);
  for(const item of matching){const row=make('details');row.append(make('summary',names[item.result.kind]+' · '+new Date(item.result.createdAt).toLocaleString()),make('p',item.sharedEngine?'Shared-engine diagnostic saved as a separate result in History. Its result artifact retains the exact frozen input binding.':'Fresh app diagnostic, separate from the retained original study. Saved with this map only when you use Save current map.'));
   const settings=item.result.actualSettings;row.append(make('p',typeof item.result.implementation==='string'?item.result.implementation:JSON.stringify(item.result.implementation)),make('p','Settings: '+JSON.stringify(settings)));
   const agreement=(host,value)=>{for(const [key,label]of[['commonFullUniverse','All common works'],['baselineConnectedCommonUniverse','Common works connected in the baseline'],['bothConnectedCommonUniverse','Common works connected in both maps']]){const v=value?.[key];if(v)host.append(make('p',`${label}: ${v.count} works; ARI ${v.adjustedRandIndex===null?'not defined for fewer than two works':v.adjustedRandIndex.toFixed(3)}.`));}};
   const variants=item.result.variants||[];for(const variant of variants){const d=make('details');d.append(make('summary',variant.definition.label||JSON.stringify(variant.definition)));for(const fit of variant.runs||[]){d.append(make('p',`Seed ${fit.seed} · ${fit.connectedCommunities} connected groups · ${fit.isolates} isolates · ${fit.edges} edges`));if(fit.comparison)agreement(d,fit.comparison);}row.append(d);}
   if(item.result.results){const r=item.result.results;if(item.result.kind==='compare')agreement(row,r.comparison);if(item.result.kind==='edge-audit')row.append(make('p',r.status==='verified'?`Edge audit verified ${r.expectedEdges} expected edges with zero discrepancies.`:`Edge audit found ${r.mismatchCount} discrepancies. Inspect the exact results before interpreting this construction.`));if(item.result.kind==='rank-cutoff')row.append(make('p',r.definition));const exact=make('details');exact.append(make('summary','Exact numerical results and populations'),make('pre',JSON.stringify(r,null,2)));row.append(exact);}for(const limit of item.result.limitations||[])row.append(make('p',limit));row.append(download(item.result,'research-check-'+item.result.kind+'.json'));outputs.append(row);
  }
  if((graph.researchCheckRuns||[]).length>matching.length)outputs.append(make('p','Some saved app checks were withheld because their graph identity no longer matches.'));
 }
 function options(){return{...(select.value==='article-only'&&typeMap?{typeMap}:{}),...(select.value==='reference-ablation'?{referenceIds:reference.value.split(',').map(x=>x.trim()).filter(Boolean)}:{}),...(select.value==='rank-cutoff'?{rankMetric:rank.value,...(rank.value==='global-citations'?{globalCitationField:countField.value}:{})}:{})};}
 function checkInput(graph=boundGraph){const input={kind:select.value,graph,records,cache,comparisonGraph,options:options()};assertLegacyCountEvidence(graph,records,entry,input);return input;}
 function readiness(){
  reference.hidden=select.value!=='reference-ablation';comparison.hidden=select.value!=='compare';rank.hidden=select.value!=='rank-cutoff';countField.hidden=rank.hidden||rank.value!=='global-citations';if(worker||remoteJob){run.disabled=true;return;}
  if(window.BIBLIOMAP?.active&&boundGraph?._studyView){reason.textContent='Runs against the exact saved engine step and selected run. Completed checks are saved as separate results; unsupported mathematical combinations are explained before submission.';run.disabled=window.BIBLIOMAP.canCompute===false;if(select.value==='compare'){reason.textContent='Comparing two saved results requires an explicit plan binding both originals. This single-parent canvas control cannot provide that binding.';run.disabled=true;}return;}
  if(window.BIBLIOMAP?.active&&boundGraph?._legacyFindingId){reason.textContent='Historical finding: recorded checks remain available; create a reusable analysis from saved evidence to run new checks.';run.disabled=true;return;}
  try{const p=preflightResearchCheck(checkInput());reason.textContent=`${p.budget.nodes.toLocaleString()} works; up to ${p.budget.fits} fits. Exact retained evidence, no sampling. Maximum 3 minutes; Cancel stops the worker.`;run.disabled=false;}
  catch(e){reason.textContent=e.message;run.disabled=true;}
 }
 async function sources(graph){
  const packet=window.atlasSharedCanvas.currentCorpus?.();
  if(packet?.evidence?.articles){if(packet.corpusId!==graph.sourceCorpusId||packet.evidence.sourceCorpusId!==graph.sourceCorpusId)throw Error('Current source packet does not match this graph.');return Object.values(packet.evidence.articles);}
  const dataset=await window.ATLAS_EVIDENCE.prepareDataset();if(dataset.sourceCorpusId!==graph.sourceCorpusId)throw Error('Current source evidence does not match this graph.');return Object.values(dataset.articles||{});
 }
 async function sync(){
  const graph=window.atlasSharedCanvas.graph();if(!graph?.nodes)return;
  let identity;try{identity=JSON.stringify(researchGraphIdentity(graph));}catch{return;}
  if(graph===boundGraph&&identity===lastIdentity){if(window.BIBLIOMAP?.active&&(graph._studyView||graph._legacyFindingId)&&boundDigest)readiness();tileIndicators(identity);return;}
  const id=++ticket;if(worker||remoteJob)stop('Map changed. The check was cancelled; completed results remain in History.');
  clearClusterMapChecks(document);resetTileContext();boundDigest=null;boundGraph=graph;lastIdentity=identity;entry=null;cache=null;typeMap=null;comparisonGraph=null;records=[];choiceTicket++;comparisonTicket++;retained.replaceChildren();outputs.replaceChildren();status.textContent=graph.importedStandalone?'Matching retained research checks…':'No retained original study is attached to this map.';run.disabled=true;
  if(window.BIBLIOMAP?.active&&(graph._studyView||graph._legacyFindingId)){
   status.textContent='Checking this saved analysis…';
   try{
    const digest=await researchGraphDigest(graph);if(id!==ticket||graph!==boundGraph||window.atlasSharedCanvas.graph()!==graph)return;
    boundDigest=digest;status.textContent=graph._studyView?'Checks use this exact saved analysis and selected run. Completed checks are saved separately in History.':'Historical finding: recorded checks remain available; create a reusable analysis from saved evidence to run new checks.';
    renderRuns(graph);readiness();tileIndicators();window.atlasWorkspaceShell.refresh();
   }catch(e){if(id===ticket&&graph===boundGraph&&window.atlasSharedCanvas.graph()===graph){status.textContent='Could not verify this saved analysis: '+e.message;run.disabled=true;}}
   return;
  }
  try{
   const digest=await researchGraphDigest(graph);const manifest=await readManifest();const found=await bindRetainedChecks(graph,manifest,bytes);if(id!==ticket)return;boundDigest=digest;entry=found;
   status.textContent=entry?'Retained map-level checks available. Per-cluster stability was not assessed.':'No retained original study is attached to this map. Run compatible app checks below.';renderRetained();
   let types=null;if(entry){const file=entry.artifacts.find(a=>a.path.endsWith('/work-theme-map.csv'));if(file)types=researchTypeMap(new TextDecoder().decode(await bytes(file.path)));}
   const source=await sources(graph);if(id!==ticket||graph!==boundGraph)return;records=source;typeMap=types;renderRuns(graph);readiness();tileIndicators();window.atlasWorkspaceShell.refresh();
  }catch(e){if(id!==ticket)return;entry=null;retained.replaceChildren();status.textContent=e.message;let source=[];try{source=await sources(graph);}catch{}if(id===ticket&&graph===boundGraph){const digest=await researchGraphDigest(graph);if(id!==ticket||graph!==boundGraph)return;boundDigest=digest;records=source;renderRuns(graph);readiness();tileIndicators();window.atlasWorkspaceShell.refresh();}}
 }
 select.onchange=async()=>{const epoch=++choiceTicket,g=boundGraph,projectId=window.ATLAS_PROJECTS?.activeProject()?.id;comparisonTicket++;comparisonGraph=null;readiness();if(window.BIBLIOMAP?.active&&(g?._studyView||g?._legacyFindingId))return;if(select.value==='text-neighbours'&&!cache){progress.textContent='Loading exact embedding cache…';try{const r=await fetch(new URL('workspace-api/corpora/'+encodeURIComponent(g.sourceCorpusId)+'/themes',base));if(!r.ok)throw Error('Embedding cache unavailable.');const data=await r.json();if(g!==boundGraph||epoch!==choiceTicket)return;cache=data;progress.textContent='Embedding cache loaded; preflight checks its exact text and model identity.';}catch(e){if(epoch===choiceTicket)progress.textContent=e.message;}readiness();}
  if(select.value==='compare'){comparison.replaceChildren(new Option('Loading saved maps…',''));try{if(!projectId)throw Error('Open a project first.');const r=await fetch(new URL('workspace-api/projects/'+projectId,base));if(!r.ok)throw Error('Could not load saved maps.');const data=await r.json();if(epoch!==choiceTicket||g!==boundGraph||window.ATLAS_PROJECTS?.activeProject()?.id!==projectId)return;projectMaps=data.analyses||[];comparison.replaceChildren(new Option('Choose saved map…',''),...projectMaps.map(m=>new Option(m.name,m.id)));}catch(e){if(epoch===choiceTicket)progress.textContent=e.message;}}
 };
 comparison.onchange=async()=>{const epoch=++comparisonTicket,choice=choiceTicket,selected=comparison.value,g=boundGraph;comparisonGraph=null;readiness();if(!selected)return;try{const r=await fetch(new URL('workspace-api/snapshots/'+encodeURIComponent(selected),base));if(!r.ok)throw Error('Could not load comparison snapshot.');const packet=await r.json();if(g!==boundGraph||epoch!==comparisonTicket||choice!==choiceTicket||selected!==comparison.value)return;comparisonGraph=packet.snapshot.graph;readiness();}catch(e){if(epoch===comparisonTicket)progress.textContent=e.message;}};
 reference.oninput=readiness;rank.onchange=readiness;countField.onchange=readiness;cancel.onclick=()=>stop();
 run.onclick=async()=>{
  if(window.BIBLIOMAP?.active&&boundGraph?._legacyFindingId&&!boundGraph._studyView){readiness();return;}
  if(window.BIBLIOMAP?.active&&boundGraph?._studyView){
   if(worker||remoteJob||window.atlasSharedCanvas.graph()!==boundGraph)return;const graph=boundGraph,epoch=ticket;run.disabled=true;cancel.hidden=false;
   const request=remoteJob=window.BIBLIOMAP.stage(graph,'research-check',{kind:select.value,options:options()},message=>{if(remoteJob===request)progress.textContent=message;});
   try{const result=await request.promise;if(remoteJob!==request||epoch!==ticket||graph!==boundGraph||window.atlasSharedCanvas.graph()!==graph)return;if(!result?._studyContinuation){graph.researchCheckRuns=[...(graph.researchCheckRuns||[]).filter(r=>r.graph_sha256===boundDigest).slice(-9),{graph_sha256:boundDigest,result,sharedEngine:true}];renderRuns(graph);}progress.textContent='Completed and saved in shared-engine History. The exact scope and limitations are retained with the result.';}
   catch(e){if(remoteJob===request)progress.textContent='No completed check: '+e.message;}
   finally{if(remoteJob===request){remoteJob=null;cancel.hidden=true;readiness();}}return;
  }
  if(worker||!boundGraph||window.atlasSharedCanvas.graph()!==boundGraph)return;const graph=boundGraph,digest=await researchGraphDigest(graph);if(worker||graph!==boundGraph||window.atlasSharedCanvas.graph()!==graph)return;if(digest!==boundDigest){lastIdentity='';await sync();return;}
  let input;try{input=checkInput(structuredClone(graph));preflightResearchCheck(input);}catch(e){progress.textContent=e.message;return;}
  worker=new Worker(new URL('research-check-worker.js?v=research-checks-1',base));const active=worker;run.disabled=true;cancel.hidden=false;progress.textContent='Starting bounded research check…';timer=setTimeout(()=>stop('Time budget reached. No partial result was saved.'),RESEARCH_CHECK_LIMITS.milliseconds);
  let publishing=false;
  active.onmessage=async event=>{if(worker!==active||publishing)return;const data=event.data;if(data.progress){progress.textContent=data.progress.message;return;}if(data.error){stop('Check failed: '+data.error);return;}if(data.result){
   const result=data.result;if(result.version!==RESEARCH_CHECK_VERSION||result.kind!==input.kind||result.status!=='completed'||result.executed!==true||!Array.isArray(result.variants)||!Number.isFinite(Date.parse(result.createdAt))||typeof result.inputFingerprint!=='string'){stop('Check result was withheld: worker protocol or version mismatch.');return;}
   publishing=true;progress.textContent='Checking completed result identity…';const currentDigest=await researchGraphDigest(graph);if(worker!==active)return;if(graph!==boundGraph||window.atlasSharedCanvas.graph()!==graph||currentDigest!==digest){stop('Map changed. Completed result withheld.');return;}stop('Completed. Save current map to retain this app check, or download its results.');graph.researchCheckRuns=[...(graph.researchCheckRuns||[]).filter(r=>r.graph_sha256===digest).slice(-9),{graph_sha256:digest,result}];renderRuns(graph);readiness();window.atlasWorkspaceShell.refresh();}};
  active.onerror=e=>stop('Check failed: '+e.message);active.postMessage(input);
 };
 window.ATLAS_RESEARCH_CHECKS={sync(){if(!pending)pending=setTimeout(()=>{pending=null;sync();},150);},summary(graph){return graph===boundGraph&&entry?{label:'Research checks',detail:'Matched retained map-level sensitivity checks. No per-cluster bootstrap rating.'}:null;},current:()=>entry};
 window.addEventListener('atlas:project-opening',()=>{projectEpoch++;projectSection.hidden=true;});for(const name of['atlas:project-opened','atlas:project-reports-ready'])window.addEventListener(name,event=>projectChecks(event.detail?.projectId));
 projectChecks(window.ATLAS_PROJECTS?.activeProject()?.id);
 for(const name of['atlas:map-opened','atlas:project-opening','atlas:project-opened'])window.addEventListener(name,()=>{ticket++;choiceTicket++;comparisonTicket++;if(worker||remoteJob)stop('Map or project changed. The check was cancelled; completed results remain in History.');clearClusterMapChecks(document);resetTileContext();entry=null;boundDigest=null;lastIdentity='';run.disabled=true;window.ATLAS_RESEARCH_CHECKS.sync();});
 window.ATLAS_RESEARCH_CHECKS.sync();
}
