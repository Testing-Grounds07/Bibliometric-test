// Interpret exact saved memberships. Network fitting and saved maps stay immutable.
const copy=value=>JSON.parse(JSON.stringify(value));
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function interpretationTarget(graph){
 if(graph?._legacyFindingId)return {findingId:graph._legacyFindingId};
 if(graph?._studyView){const {resultId,step,run,layer=0}=graph._studyView;return {resultId,step,run,layer};}
 return graph?._resultId?{resultId:graph._resultId}:null;
}

export function createInterpretations({api,currentGraph,canCompute,changed=()=>{},pause=()=>new Promise(r=>setTimeout(r,1000)),key=()=>crypto.randomUUID(),batchLimit=20}){
 const states=new WeakMap();let selected=null;
 const alive=s=>selected===s&&currentGraph()===s.graph;
 const notify=s=>{if(alive(s))changed(s.graph);};
 async function stopSubscription(s,id=s.subscription){if(!id||s.subscription!==id)return;s.subscription=null;await api(s.project,'jobs/'+id+'/cancel','POST',{}).catch(()=>{});}
 async function value(s,id,operation,cluster){
  const result=await api(s.project,'interpretations/'+id);
  if(result.id!==id||result.operation!==operation||result.binding?.selectionChecksum!==s.preflight.selectionChecksum||!same(result.binding?.target,s.preflight.target)||operation==='description'&&String(result.cluster)!==String(cluster))throw Error('Saved names do not match this exact map and selected grouping.');
  return result.value;
 }
 async function refresh(s){
  s.error='';s.cacheLoaded=false;
  const preflight=await api(s.project,'interpretations/preflight','POST',{target:s.target});
  if(!alive(s))return;
  if(!preflight||!Array.isArray(preflight.clusters)||typeof preflight.supported!=='boolean')throw Error('The naming service returned an invalid selection.');
  s.preflight=preflight;s.graph.projectClusterNames={};
  for(const [cluster,summary]of Object.entries(preflight.descriptions||{})){
   const result=await value(s,summary.resultId,'description',cluster);if(!alive(s))return;
   s.graph.projectClusterNames[cluster]=result;
  }
  s.cacheLoaded=true;s.error='';s.status=preflight.supported?'Saved cluster names are ready.':preflight.message||'Names do not apply to this kind of map.';notify(s);
 }
 async function job(s,request){
  s.status=s.phase+' · checking the configured models and saved evidence…';notify(s);
  const created=await api(s.project,'interpretations/jobs','POST',{target:s.preflight.target,expectedSelectionChecksum:s.preflight.selectionChecksum,idempotencyKey:key(),...request});
  s.subscription=created.id;
  if(!alive(s)||s.cancelled){await stopSubscription(s,created.id);throw Error('Naming paused. Completed names remain saved.');}
  let result=created;
  while(!['succeeded','failed','cancelled'].includes(result.status)){
   s.status=s.phase+' · '+(result.message||result.status);notify(s);await pause();
   if(!alive(s)||s.cancelled){await stopSubscription(s,created.id);throw Error('Naming paused. Completed names remain saved.');}
   result=await api(s.project,'jobs/'+created.id);
  }
  s.subscription=null;
  if(result.status!=='succeeded')throw Error(result.message||'Naming '+result.status+'. Previously completed names remain saved.');
  if(!result.resultId)throw Error('The completed naming job has no retained result.');return result.resultId;
 }
 async function run(graph,clusterId=null){
  const s=states.get(graph);if(!s||!alive(s)||s.busy||s.loading&&!s.cacheLoaded||!canCompute())return;
  s.busy=true;s.cancelled=false;s.error='';notify(s);
  try{
   if(!s.preflight)await refresh(s);if(!alive(s))return;
   const p=s.preflight;if(!p.supported)throw Error(p.message||'Naming is unavailable for this map.');
   if(!p.modelConfigured?.keywords||!p.modelConfigured?.description)throw Error('The naming models are not configured. Existing saved names remain readable.');
   if(clusterId!==null&&!p.clusters.some(c=>String(c.id)===String(clusterId)))throw Error('This cluster is not part of the selected saved grouping.');
   const pending=p.clusters.filter(c=>(clusterId===null||String(c.id)===String(clusterId))&&!graph.projectClusterNames?.[String(c.id)]&&!p.descriptions?.[String(c.id)]);
   if(!pending.length){s.status='All saved groups have a retained naming result.';return;}
   const batch=pending.slice(0,batchLimit);s.batch={count:batch.length,total:pending.length};
   let keywords=p.keywordsResultId;
   if(!keywords){s.phase='Preparing keywords from the frozen article text';keywords=await job(s,{operation:'keywords'});if(!alive(s)||s.cancelled)return;p.keywordsResultId=keywords;}
   let done=0;const errors=[];
   for(const cluster of batch){
    if(!alive(s)||s.cancelled)return;s.phase='Naming group '+(++done)+' of '+batch.length;
    try{
     const id=await job(s,{operation:'description',cluster:String(cluster.id),keywordsResultId:keywords});
     const result=await value(s,id,'description',cluster.id);if(!alive(s)||s.cancelled)return;
     graph.projectClusterNames[String(cluster.id)]=result;p.descriptions||={};p.descriptions[String(cluster.id)]={resultId:id,heading:result.heading,status:result.status};notify(s);
    }catch(e){if(!alive(s)||s.cancelled)return;errors.push('Group '+cluster.id+': '+e.message);}
   }
   const remaining=p.clusters.length-Object.keys(graph.projectClusterNames||{}).length;
   s.status=remaining?remaining+' groups still need names. Each batch names up to '+batchLimit+' groups.':'All groups have retained naming results. Suggested themes still need researcher review.';
   if(errors.length)s.error=errors.join(' ');
  }catch(e){if(alive(s))s.error=e.message;}
  finally{s.busy=false;s.subscription=null;notify(s);}
 }
 function cancel(s){s.cancelled=true;s.status='Naming paused. Completed names remain saved.';void stopSubscription(s);notify(s);}
 function select(graph){
  if(selected&&selected.graph!==graph&&selected.busy)cancel(selected);
  const target=interpretationTarget(graph),project=graph?._projectId;if(!target||!project)return null;
  if(selected?.graph===graph)return selected;
  if(selected?.busy)cancel(selected);
  let s=states.get(graph);if(!s){s={graph,target:copy(target),project,preflight:null,status:'Checking saved cluster names…',error:'',busy:false,subscription:null,cancelled:false};states.set(graph,s);graph.projectClusterNames={};}
  selected=s;
  if(!s.loading&&!s.preflight){s.loading=refresh(s).then(()=>{if(alive(s)&&graph._autoInterpretation&&canCompute()&&s.preflight?.supported){delete graph._autoInterpretation;return run(graph);}}).catch(e=>{if(alive(s)){s.error=e.message;notify(s);}}).finally(()=>{s.loading=null;notify(s);});}
  return s;
 }
 return {select,run,retry(graph){const s=states.get(graph);if(!s||!alive(s)||s.loading||s.busy)return;s.loading=refresh(s).catch(e=>{if(alive(s)){s.error=e.message;notify(s);}}).finally(()=>{s.loading=null;notify(s);});return s.loading;},state:graph=>states.get(graph),cancel:graph=>{const s=states.get(graph);if(s)cancel(s);},clear(){if(selected?.busy)cancel(selected);selected=null;}};
}

const element=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e;};
function action(label,handler){const b=element('button',label);b.type='button';b.className='secondary';b.onclick=handler;return b;}
export async function openInterpretationResult(win,id){
 const project=win.ATLAS_PROJECTS?.activeProject()?.id;if(!project)throw Error('Open the interpretation’s project first.');
 const record=await win.BIBLIOMAP.api('/projects/'+project+'/research/interpretations/'+id),target=record.binding?.target;
 if(win.ATLAS_PROJECTS.activeProject()?.id!==project)throw Error('A different project was selected.');
 if(record.id!==id||!target)throw Error('This retained interpretation has no exact original map binding.');
 if(target.findingId)await win.ATLAS_PROJECTS.openSnapshot(target.findingId);
 else if(target.step!==undefined)await win.ATLAS_STUDY.openResult(target.resultId,{...target,view:'network'});
 else await win.ATLAS_PROJECTS.openResult(target.resultId);
 const graph=win.atlasSharedCanvas.graph(),source=record.binding.source||{},effective=target.findingId&&source.resultId?{resultId:source.resultId,...(source.step!==undefined?{step:source.step,run:source.run,layer:source.layer??0}:{})}:target;
 if(win.ATLAS_PROJECTS.activeProject()?.id!==project||graph?._projectId!==project||!same(interpretationTarget(graph),effective))throw Error('The original map selection changed while opening its interpretation.');
 win.ATLAS_STUDY.go('results');if(record.operation==='description')win.atlasSharedCanvas.inspectNamedCluster?.(record.cluster);
 return record;
}
export function installInterpretations(win=window){
 if(!win.BIBLIOMAP?.active)return;
 const controller=createInterpretations({api:(project,path,method='GET',value)=>win.BIBLIOMAP.api('/projects/'+project+'/research/'+path,method,value),currentGraph:()=>{const graph=win.atlasSharedCanvas?.graph();return win.ATLAS_PROJECTS?.activeProject()?.id===graph?._projectId?graph:null;},canCompute:()=>win.BIBLIOMAP.canCompute===true,changed:graph=>win.atlasSharedCanvas?.refreshInterpretations?.(graph)});
 win.ATLAS_PROJECT_NAMES={
  supported:graph=>!!interpretationTarget(graph)&&!!graph?._projectId,
  status(host,graph){
   const s=controller.select(graph);if(!s)return false;
   host.dataset.projectNaming='true';
   const p=s.preflight,named=Object.keys(graph.projectClusterNames||{}).length,total=p?.clusters.length,tagged=!!graph.clusterTagAnnotation?.clusters?.length;
   host.replaceChildren(element('span',s.error||(tagged&&!s.busy?'Cluster tags are saved.':s.status)));host.setAttribute('role','status');
   if(total!==undefined)host.append(element('small',tagged?' '+named+' of '+total+' groups have saved AI descriptions.':' '+named+' of '+total+' groups · AI suggestions from saved text, not validated themes.'));
   if(s.busy)host.append(action('Pause naming',()=>controller.cancel(graph)));
   else if(p?.supported&&win.BIBLIOMAP.canCompute===true&&named<total){
    const b=action(tagged?(named?'Describe remaining groups':'Describe clusters'):(named?'Name remaining groups':'Name clusters'),()=>controller.run(graph));b.disabled=!p.modelConfigured?.keywords||!p.modelConfigured?.description;host.append(b);
    if(b.disabled)host.append(element('small',tagged?' Description models are unavailable; tags remain searchable.':' Naming models are unavailable; saved names can still be read.'));
   }else if(!p&&!s.loading&&s.error)host.append(action('Retry naming connection',()=>{controller.clear();s.preflight=null;controller.select(graph);}));
   return true;
  },
  label(graph,cluster){const v=graph?.projectClusterNames?.[String(cluster)];return v&&['shared-theme','mixed-themes'].includes(v.status)?v.heading:null;},
  mount(parent,graph,cluster,inspect){
   const v=graph?.projectClusterNames?.[String(cluster)],s=controller.select(graph);
   if(!v){
    if(!s||!graph.nodes?.some(n=>String(n.cluster)===String(cluster))||String(cluster)==='0'||s.preflight?.supported===false)return false;
    const section=element('section');section.className='theme-description cluster-summary';section.setAttribute('aria-label','Cluster '+cluster+' summary');
    const retained=!!s.preflight?.descriptions?.[String(cluster)];
    section.append(element('p',s.error||(retained?(s.loading?'Loading saved summary…':'The saved summary could not be loaded.'):!s.preflight?'Checking saved descriptions…':s.busy?'Preparing cluster descriptions…':'No summary has been saved for this cluster yet.')));
    if(retained&&!s.loading){const retry=action('Retry saved summary',()=>controller.retry(graph));retry.disabled=s.busy;section.append(retry);}
    if(!retained&&s.preflight?.supported&&s.preflight.clusters.some(c=>String(c.id)===String(cluster))){
     if(win.BIBLIOMAP.canCompute===true){const button=action('Describe this cluster',()=>controller.run(graph,String(cluster)));button.disabled=!!s.loading||s.busy||!s.preflight.modelConfigured?.keywords||!s.preflight.modelConfigured?.description;section.append(button);if(!s.preflight.modelConfigured?.keywords||!s.preflight.modelConfigured?.description)section.append(element('small','Description models are unavailable. Saved tags remain usable.'));}
     else section.append(element('small','A project editor can add a description.'));
    }
    parent.append(section);return true;
   }
   const hasOfficial=!!win.ATLAS_CLUSTER_TAGS?.label(graph,cluster),section=element('section');section.className='theme-description cluster-summary';section.setAttribute('aria-label','Cluster '+cluster+' summary');if(!hasOfficial)section.append(element('h2',v.heading||'No shared theme established'));
   if(v.summary?.text)section.append(element('p',v.summary.text));
   const notice=v.status==='shared-theme'?null:v.status==='mixed-themes'?'Several related themes are represented.':v.status==='limited-evidence'?'Limited text evidence; this description is provisional.':'The saved text does not establish a shared theme.';
   if(notice){const note=element('small',notice);note.className='cluster-summary-notice';section.append(note);}
   const evidence=element('details');evidence.className='cluster-summary-evidence';evidence.append(element('summary','Evidence & Details'));
   evidence.append(element('p','AI-assisted interpretation from saved article text; human review is still needed.'));
   const coverage=v.packet?.coverage||v.coverage||{},parts=[];
   if(Number.isFinite(coverage.withText)&&Number.isFinite(coverage.members))parts.push(coverage.withText+' of '+coverage.members+' member works have text');
   if(Number.isFinite(coverage.sampled))parts.push(coverage.sampled+' member titles considered');
   if(Number.isFinite(coverage.sampledAbstracts))parts.push(coverage.sampledAbstracts+' abstracts considered');
   if(Number.isFinite(coverage.withAbstract)&&Number.isFinite(coverage.members))parts.push(coverage.withAbstract+' of '+coverage.members+' have abstracts');
   if(parts.length)evidence.append(element('p',parts.join(' · ')+'.'));
   for(const [label,claim] of [['Summary',v.summary],...(v.concepts||[]).map(c=>['Concept',c]),...(v.exceptions||[]).map(c=>['Exception',c]),['Comparison',v.contrast]].filter(([,claim])=>claim)){
    const item=element('section');item.className='cluster-summary-claim';item.append(element('strong',label));
    if(claim.text)item.append(element('p',claim.text));
    for(const citation of claim.evidence||[]){const document=v.packet?.documents?.find(d=>d.id===citation.id);item.append(element('blockquote',citation.quote||''));item.append(action(document?.title||citation.id,()=>inspect?.(citation.id)));item.append(element('small',citation.field+' · '+citation.id));}evidence.append(item);
   }
   for(const warning of [...(v.packet?.limitations||[]),...(v.evidenceWarnings||[])])evidence.append(element('p',warning));
   if(v.verification)evidence.append(element('p',v.verification));
   if(v.model)evidence.append(element('small',v.model));
   section.append(evidence);parent.append(section);return true;
  },
  run:(graph,clusterId=null)=>controller.run(graph,clusterId),openResult:id=>openInterpretationResult(win,id),clear:()=>controller.clear(),controller
 };
 win.addEventListener('atlas:project-opened',()=>{controller.clear();win.atlasSharedCanvas?.refreshInterpretations?.(win.atlasSharedCanvas?.graph());});
 win.atlasSharedCanvas?.refreshInterpretations?.(win.atlasSharedCanvas?.graph());
}
if(typeof window!=='undefined')installInterpretations(window);
