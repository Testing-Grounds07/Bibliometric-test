import {normalizeTag,normalizeTags,decorateClusterLabels,matchesClusterTags} from './cluster-tags.js';
import {clusterTagMatch,paintTagQuery} from './cluster-tag-display.js?v=1';

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const copy=value=>JSON.parse(JSON.stringify(value));
export function tagTarget(graph){
 if(graph?._legacyFindingId)return {findingId:graph._legacyFindingId};
 if(graph?._studyView){const {resultId,step,run,layer=0}=graph._studyView;return {resultId,step,run,layer};}
 return graph?._resultId?{resultId:graph._resultId}:null;
}
export const tagBinding=graph=>graph?._projectId&&tagTarget(graph)?{projectId:graph._projectId,target:tagTarget(graph)}:null;
export function tagRow(graph,cluster){return graph?.clusterTagAnnotation?.clusters?.find(row=>String(row.clusterId)===String(cluster))||null;}
export function tagSearch(graph,cluster,query){const row=tagRow(graph,cluster);return !!row&&matchesClusterTags(row,{query});}
export function tagFilterMatches(graph,cluster,selected=[]){const row=tagRow(graph,cluster);return !selected.length||!!row&&selected.some(tag=>matchesClusterTags(row,{tags:[tag]}));}
export const needsLabelReview=(graph,cluster)=>tagRow(graph,cluster)?.labelReview?.needsReview===true;
export function labelReviewText(row){
 const review=row?.labelReview;if(!review?.needsReview)return '';
 const identical=review.identicalTagSet,peers=identical?review.identicalTagSetPeers:review.displayPairPeers,count=identical?review.identicalTagSetPeerCount:review.displayPairPeerCount;
 const related=Array.isArray(peers)&&peers.length?' with '+peers.map(id=>'C'+id).join(', ')+(count>peers.length?' and '+(count-peers.length)+' more':''):'';
 return identical?'Identical full tag set'+related+'.':review.displayPairCollision?'Shared label tags'+related+'.':'These label tags also occur in another cluster’s full tag set.';
}
function filterTags(values){if(!Array.isArray(values))return [];const unique=new Map();for(const value of values){const tag=normalizeTag(value);if(!unique.has(tag.toLowerCase()))unique.set(tag.toLowerCase(),tag);}return [...unique.values()];}

// Exact-map annotations and view filters are separate from the retained analytical graph.
export function createClusterTags({api,currentGraph,canEdit,changed=()=>{},key=()=>crypto.randomUUID()}){
 const states=new WeakMap();let selected=null;
 const alive=s=>selected===s&&currentGraph()===s.graph&&same(tagBinding(s.graph),s.binding);
 function publish(s,envelope){
  if(!alive(s))return;
  if(envelope?.schema_version!=='bnr.cluster-tags.v1')throw Error('The saved cluster tags have an invalid format.');
  if(!same(envelope.target,s.binding.target)||typeof envelope.selectionChecksum!=='string'||!Array.isArray(envelope.clusters))throw Error('Saved tags do not match this exact map and grouping.');
  const clusters=new Set(s.graph.nodes.map(n=>String(n.cluster))),seen=new Set();
  const decorated=decorateClusterLabels(envelope.clusters,{mapId:envelope.mapId});
  for(const [index,row] of envelope.clusters.entries()){const expected=decorated.clusters[index];if(!clusters.has(String(row.clusterId))||seen.has(String(row.clusterId))||typeof row.membershipChecksum!=='string'||!Array.isArray(row.tags)||row.tags.length>8||!same(normalizeTags(row.tags),row.tags)||['officialName','labelTags','mapId','clusterKey','labelReview'].some(key=>!same(row[key],expected[key])))throw Error('Saved tags do not match this map’s groups.');seen.add(String(row.clusterId));}
  if(!same(envelope.labelReviewGroups??(envelope.missing?[]:undefined),decorated.labelReviewGroups))throw Error('Saved label reviews do not match this map’s groups.');
  s.graph.clusterTagAnnotation=copy(envelope);s.error='';s.status=envelope.clusters.some(row=>row.tags.length)?'Search any tag, including tags beyond the two in each name.':'No cluster tags are saved for this map.';changed(s.graph);
 }
 async function load(s){
  try{
   let result=await api(s.binding.projectId,'tags/read','POST',{target:s.binding.target});if(!alive(s))return;
   s.lastEditAllowed=canEdit();s.missing=!!result?.missing;
   if(result?.supported===false){s.status=result.message||'This view has no saved groups to tag.';changed(s.graph);return;}
   if((result?.missing||!result?.annotationId||result?.needsLabelMigration)&&s.lastEditAllowed)result=await api(s.binding.projectId,'tags/ensure','POST',{target:s.binding.target,expectedSelectionChecksum:result?.selectionChecksum,idempotencyKey:key()});
   if(result?.stale){s.status='Tags changed with this grouping. Open its current saved version to see tags.';changed(s.graph);return;}
   publish(s,result);
   if(result?.missing){s.status='No saved cluster tags yet.';changed(s.graph);}
  }catch(e){if(alive(s)){s.error=e.message;s.status='Tags could not be loaded.';changed(s.graph);}}
 }
 function select(graph){
  const binding=tagBinding(graph);if(!binding||currentGraph()!==graph){selected=null;return null;}
  let s=states.get(graph);if(!s||!same(s.binding,binding)){s={graph,binding,selectedTags:[],reviewOnly:false,status:'Loading saved cluster tags…',error:'',loading:null};states.set(graph,s);delete graph.clusterTagAnnotation;}
  selected=s;if(s.loaded&&s.missing&&!s.lastEditAllowed&&canEdit())s.loaded=false;
  if(!s.loading&&!s.loaded){s.loading=load(s).finally(()=>{s.loaded=alive(s);s.loading=null;});}return s;
 }
 return {select,state:graph=>states.get(graph),capture(graph){const s=states.get(graph);return s?{binding:copy(s.binding),tags:[...s.selectedTags],reviewOnly:s.reviewOnly}:null;},restore(graph,saved){const s=select(graph);if(s){const bound=saved&&same(saved.binding,s.binding);try{s.selectedTags=bound?filterTags(saved.tags):[];s.reviewOnly=bound&&saved.reviewOnly===true;}catch{s.selectedTags=[];s.reviewOnly=false;}}},setFilter(graph,tags){const s=select(graph);if(s){s.selectedTags=filterTags(tags);changed(graph);}},setReviewFilter(graph,value){const s=select(graph);if(s){s.reviewOnly=value===true;changed(graph);}},accepts(graph,cluster){const s=states.get(graph);return tagFilterMatches(graph,cluster,s?.selectedTags||[])&&(!s?.reviewOnly||needsLabelReview(graph,cluster));},retry(graph){const s=states.get(graph);if(s&&!s.loading){s.loaded=false;select(graph);}},clear(){selected=null;}};
}

const element=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e;};
export function installClusterTags(win=window){
 if(!win.BIBLIOMAP?.active)return;
 const graph=()=>{const value=win.atlasSharedCanvas?.graph();return value?._projectId===win.ATLAS_PROJECTS?.activeProject()?.id?value:null;};
 let host=null,lastDraw=null;
 const redraw=target=>{if(graph()!==target)return;win.atlasSharedCanvas?.refreshTags?.(target);draw(target);};
 const controller=createClusterTags({api:(project,path,method,value)=>win.BIBLIOMAP.api('/projects/'+project+'/research/'+path,method,value),currentGraph:graph,canEdit:()=>win.BIBLIOMAP.canCompute===true,changed:redraw});
 function changed(target,tags){if(graph()!==target)return;controller.setFilter(target,tags);win.ATLAS_PROJECTS?.saveStudyDisplay?.();}
 function draw(target){
  const s=controller.select(target),query=document.getElementById('query');if(!query)return;
  if(!host){host=element('details');host.id='clusterTagFilters';host.className='cluster-tag-filters';query.closest('.search-wrap').after(host);}
  host.hidden=!s;if(!s)return;
  query.setAttribute('aria-description','Search paper details or any saved cluster tag. Tag filters combine with this search.');if(!query.placeholder.includes('cluster tag'))query.placeholder=query.placeholder.replace(/…$/,'')+' or cluster tag…';
  const signature=JSON.stringify([s.binding,s.selectedTags,s.reviewOnly,s.error,s.status,target.clusterTagAnnotation?.annotationId,target.clusterTagAnnotation?.revision]);if(signature===lastDraw)return;lastDraw=signature;
  const wasOpen=host.open;host.replaceChildren(element('summary','Filter by cluster tags'+(s.selectedTags.length?' · '+s.selectedTags.length+' selected':'')+(s.reviewOnly?' · Needs label review':'')));host.open=wasOpen;
  const note=element('p',s.error||s.status);note.className='field-note';note.setAttribute('role','status');host.append(note);
  const reviewLabel=element('label'),reviewInput=element('input');reviewLabel.className='cluster-review-filter';reviewInput.type='checkbox';reviewInput.checked=s.reviewOnly;reviewInput.onchange=()=>{controller.setReviewFilter(target,reviewInput.checked);win.ATLAS_PROJECTS?.saveStudyDisplay?.();host.querySelector('.cluster-review-filter input')?.focus();};reviewLabel.append(reviewInput,element('span','Needs label review'));host.append(reviewLabel);
  if(s.error){const retry=element('button','Retry tags');retry.type='button';retry.onclick=()=>controller.retry(target);host.append(retry);}
  const tags=filterTags((target.clusterTagAnnotation?.clusters||[]).flatMap(row=>row.tags).concat(s.selectedTags)).sort((a,b)=>a.localeCompare(b));
  if(tags.length){const find=element('input');find.type='search';find.setAttribute('aria-label','Find a cluster tag');find.placeholder='Find a tag…';find.value=s.choiceQuery||'';const list=element('div');list.className='cluster-tag-choices';list.setAttribute('role','group');list.setAttribute('aria-label','Cluster tags · match any selected tag');
   const choices=[];
   function paintChoices(){for(const {tag,label,text}of choices){label.hidden=!!find.value.trim()&&!clusterTagMatch(tag,{query:find.value}).searched;paintTagQuery(text,tag,find.value);}}
   for(const tag of tags){const label=element('label'),input=element('input'),text=element('span');input.type='checkbox';input.value=tag;input.checked=s.selectedTags.some(value=>value.toLowerCase()===tag.toLowerCase());input.onchange=()=>{changed(target,input.checked?[...s.selectedTags,tag]:s.selectedTags.filter(value=>value.toLowerCase()!==tag.toLowerCase()));[...host.querySelectorAll('input[type=checkbox]')].find(item=>item.value===tag)?.focus();};label.append(input,text);list.append(label);choices.push({tag,label,text});}paintChoices();find.oninput=()=>{s.choiceQuery=find.value;paintChoices();};host.append(find,list);
   const clear=element('button','Clear tag filter');clear.type='button';clear.disabled=!s.selectedTags.length;clear.onclick=()=>changed(target,[]);host.append(clear,element('p','Matches any selected tag. Paper search and other map filters still apply.'));
  }
 }
 win.ATLAS_CLUSTER_TAGS={controller,select:target=>{controller.select(target);draw(target);},label:(target,cluster)=>tagRow(target,cluster)?.officialName||null,tags:(target,cluster)=>tagRow(target,cluster)?.tags||[],review:(target,cluster)=>{const row=tagRow(target,cluster);return row?.labelReview?.needsReview?labelReviewText(row):null;},search:tagSearch,accepts:(target,cluster)=>controller.accepts(target,cluster),capture:target=>controller.capture(target),restore:(target,saved)=>controller.restore(target,saved),mount(parent,target,cluster){const row=tagRow(target,cluster);if(!row)return false;const section=element('section');section.className='cluster-tags-card';section.append(element('h2',row.officialName));if(row.labelReview?.needsReview){const notice=element('p','Needs label review · '+labelReviewText(row));notice.className='cluster-label-review';section.append(notice);}const list=element('ul');list.setAttribute('aria-label','All cluster tags');for(const tag of row.tags){const item=element('li'),button=element('button',tag);button.type='button';button.onclick=()=>changed(target,[tag]);item.append(button);list.append(item);}section.append(list,element('p',row.tags.length?'The name combines its cluster number with up to two tags. Every tag remains searchable and reusable.':'No tags are set for this cluster.'));const source=element('details');source.append(element('summary','Map identity and tag source'));if(row.mapId)source.append(element('p','Map: '+row.mapId));if(row.clusterKey)source.append(element('p','Cluster key: '+row.clusterKey));source.append(element('pre',JSON.stringify(row.provenance||{},null,2)));section.append(source);parent.append(section);return true;}};
 win.ATLAS_CLUSTER_TAGS.supported=target=>!!tagBinding(target);
 win.ATLAS_CLUSTER_TAGS.openFilter=target=>{if(graph()!==target)return;draw(target);if(!host||host.hidden)return;host.open=true;win.atlasWorkspaceShell?.reveal(host);host.querySelector('input[type=search]')?.focus({preventScroll:true});};
 win.addEventListener('atlas:project-opened',()=>{controller.clear();draw(graph());});
 const pending=win.atlasSharedCanvas?.consumePendingTagFilter?.();if(pending)controller.restore(graph(),pending);
 win.ATLAS_CLUSTER_TAGS.select(graph());win.atlasSharedCanvas?.refreshTags?.(graph());
}
if(typeof window!=='undefined')installClusterTags(window);
