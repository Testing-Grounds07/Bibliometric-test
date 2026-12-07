// Browse saved work through the existing project and result controllers.
import {clusterTagMatch,paintTagQuery} from './cluster-tag-display.js?v=1';
import {defaultListSettings,listOptions,presentLibraryRows,libraryRowDate} from './library-list-options.js';
import {installListControls} from './library-list-controls.js';
const normalized=value=>String(value??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const time=item=>libraryRowDate('maps',item)??0;
const matches=(query,...values)=>!normalized(query)||values.some(value=>normalized(value).includes(normalized(query)));
const expandedDescriptions=new WeakMap();
const tagDisplays=new WeakMap();

// Keep selection, importance and disclosure controls as separate interactive nodes.
export function arrangeClusterCards(graph,overview,{win=window,doc=document,query='',selectedTags=[]}={}){
 if(!graph||!overview)return;
 let expanded=expandedDescriptions.get(graph);if(!expanded){expanded=new Set();expandedDescriptions.set(graph,expanded);}
 const make=(tag,text='',className='')=>{const item=doc.createElement(tag);item.textContent=text;if(className)item.className=className;return item;};
 const mapTags=win.ATLAS_CLUSTER_TAGS?.capture?.(graph)?.tags||[],selected=[...mapTags,...selectedTags];
 function updateTags(card,id){
  const region=card.querySelector('.study-cluster-tags'),summary=card.querySelector('.study-cluster-description-toggle');if(!region||!summary)return;
  const tags=win.ATLAS_CLUSTER_TAGS?.tags?.(graph,id)||graph.clusterTagAnnotation?.clusters?.find(row=>String(row.clusterId)===id)?.tags||[],signature=JSON.stringify([tags,query,selected]);
  if(tagDisplays.get(region)===signature)return;tagDisplays.set(region,signature);region.hidden=!tags.length;
  const list=make('ul','','study-cluster-tags-list');list.setAttribute('aria-label','All tags for cluster C'+id);let count=0;
  for(const tag of tags){
   const match=clusterTagMatch(tag,{query,selected}),item=make('li','','study-cluster-tag'+(match.searched?' is-search-match':'')+(match.selected?' is-filter-match':'')),label=make('span');
   if(match.searched||match.selected)count++;
   const reason=[match.searched?'Matches cluster search':'',clusterTagMatch(tag,{selected:mapTags}).selected?'Matches active tag filter (map)':'',clusterTagMatch(tag,{selected:selectedTags}).selected?'Matches active list tag filter':''].filter(Boolean).join(' · ');item.setAttribute('aria-label',tag+(reason?' · '+reason:''));item.title=reason;
   if(match.selected){const check=make('span','✓','study-cluster-tag-check');check.setAttribute('aria-hidden','true');item.append(check);}
   paintTagQuery(label,tag,query,doc);item.append(label);list.append(item);
  }
  region.replaceChildren(make('p','All tags','study-cluster-tags-heading'),list);
  summary.replaceChildren(make('span','Description'));
  if(count)summary.append(make('span',count+' matching tag'+(count===1?'':'s'),'study-tag-match-hint'));
 }
 for(const button of overview.querySelectorAll('.cluster-button')){
  const id=button.dataset.cluster;if(!(Number(id)>0))continue;
  let card=button.closest('.important-cluster-card');
  if(card?.querySelector('.study-cluster-description')){updateTags(card,id);continue;}
  if(!card){card=make('div','','important-cluster-card');button.parentElement.insertBefore(card,button);card.append(button);}
  card.classList.add('study-cluster-card');
  const footer=make('div','','study-cluster-footer'),rating=button.querySelector('.cluster-reliability-badge'),count=button.querySelector('strong');
  if(rating)footer.append(rating);if(count){count.classList.add('study-cluster-count');footer.append(count);}
  const details=make('details','','study-cluster-description'),summary=make('summary','Description','study-cluster-description-toggle'),tags=make('section','','study-cluster-tags'),content=make('div','','study-cluster-description-body');details.setAttribute('aria-label','Cluster C'+id+' description');details.append(summary,content,tags);
  let mounted=false;
  function mount(){
   if(mounted||win.atlasSharedCanvas?.graph?.()!==graph)return;mounted=true;
   const inspect=article=>{if(win.atlasSharedCanvas?.graph?.()===graph)win.atlasSharedCanvas.selectSource?.(article);};
   if(win.ATLAS_PROJECT_NAMES?.supported?.(graph)&&win.ATLAS_PROJECT_NAMES.mount(content,graph,id,inspect))return;
   const saved=graph.projectClusterNames?.[id]||graph.themeDescriptions?.[id]?.generated;
   if(saved?.summary?.text){content.append(make('p',saved.status==='limited-evidence'?'Limited text evidence: this description is provisional.':saved.status==='mixed-themes'?'Mixed themes: one name may not represent the whole group.':'Saved AI interpretation; researcher review is still needed.'),make('p',saved.summary.text));}
   else content.append(make('p','No description has been saved for this cluster yet.'));
  }
  details.addEventListener('toggle',()=>{if(win.atlasSharedCanvas?.graph?.()!==graph)return;if(details.open){expanded.add(id);mount();}else expanded.delete(id);});
  card.append(details,footer);updateTags(card,id);details.open=expanded.has(id);if(details.open)mount();
 }
}

export async function readLibraryProjects(remote,fetcher=fetch){
 let value;
 if(remote)value=await remote.api('/projects');
 else{const response=await fetcher('/conservative-atlas/workspace-api/projects',{cache:'no-store'});value=await response.json();if(!response.ok)throw Error(value.error||'Projects could not be loaded.');}
 if(!Array.isArray(value?.projects)||value.projects.some(item=>typeof item.id!=='string'||typeof item.name!=='string'))throw Error('The project list is incomplete. Try refreshing it.');
 return remote?value.projects:value.projects.map(item=>({...item,role:item.role||'personal'}));
}
export function libraryMapItems(detail){
 const findings=(detail?.findings||[]).map(item=>({kind:'finding',id:item.id,name:item.name||'Saved map',item}));
 const results=(detail?.results||[]).filter(item=>!/interpretation|cluster[-_]tags|highlights|screening|snapshot[-_]acquisition/i.test(item.operation||'')).map(item=>({kind:'result',id:item.id,name:item.question||item.method||'Saved analysis',item}));
 return [...findings,...results].sort((a,b)=>time(b.item)-time(a.item)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
}
export function libraryGraphMatches(state){
 const {graph,selection,project,graphProjectId}=state;if(state.networkAvailable===false||!project?.id||!graph||graphProjectId!==project.id)return false;
 if(selection){if(selection.view!=='network'||graph._resultId!==selection.resultId)return false;const saved=graph._studyView;if(!saved||saved.resultId!==selection.resultId||['step','run','layer'].some(key=>(saved[key]??0)!==(selection[key]??0)))return false;}
 return true;
}
export function libraryArticleMatches(state){
 return libraryGraphMatches(state)||!!(state.historyActive&&state.graph?.historiography&&libraryGraphMatches({...state,networkAvailable:true}));
}
export function libraryFindingMatches(state,finding){
 if(!finding||finding.project!==state.project?.id)return false;
 if(finding.selection){const selected=state.selection;if(!selected)return false;return ['resultId','step','run','layer'].every(key=>(finding.selection[key]??0)===(selected[key]??0));}
 return !state.selection&&libraryGraphMatches(state)&&finding.graph===state.graph;
}
// Read presentation metadata without changing memberships or saved annotations.
export function libraryClusterRows(graph,overview,win){
 if(!graph||!overview)return [];
 const sizes=new Map();for(const node of graph.nodes||[]){const id=String(node.cluster);sizes.set(id,(sizes.get(id)||0)+1);}
 const marks=win.ATLAS_HIGHLIGHTS?.controller?.state?.(graph),names=win.ATLAS_PROJECT_NAMES?.controller?.state?.(graph);
 return [...overview.querySelectorAll('.cluster-button')].filter(button=>Number(button.dataset.cluster)>0).map(button=>{
  const id=button.dataset.cluster,annotation=graph.clusterTagAnnotation?.clusters?.find(row=>String(row.clusterId)===id),tags=win.ATLAS_CLUSTER_TAGS?.tags?.(graph,id)||annotation?.tags||[];
  const summary=graph.projectClusterNames?.[id]?.summary?.text||graph.themeDescriptions?.[id]?.generated?.summary?.text;
  return {id,name:[...button.children].find(child=>child.tagName==='SPAN'&&!child.className.split(/\s+/).includes('cluster-swatch'))?.textContent||annotation?.officialName||button.textContent,size:sizes.get(id)??null,important:marks?.annotation?!!win.ATLAS_HIGHLIGHTS.cluster(graph,id):null,validation:win.ATLAS_INDICATORS?.clusterReliability?.(graph,id)?.status||'unknown',described:summary?true:names?.cacheLoaded?false:null,tags:[...new Set([...(annotation?.labelTags||[]),...tags])],node:button.closest('.important-cluster-card')||button};
 });
}
export function createLibraryController({readState,readProjects,openProject,openMap,changed=()=>{},preferences={}}){
 let inventory=[],tab=readState().project?.id?'maps':'projects',loading=false,error='',request=0,operation=0,tabVersion=0,busy=null;
 const queries={projects:'',maps:'',clusters:''};
 const settings=Object.fromEntries(Object.keys(queries).map(kind=>{const value=defaultListSettings(kind),options=listOptions(kind),saved=preferences.read?.(kind);for(const key of ['group','sort'])if(options[key].some(option=>option.value===saved?.[key]))value[key]=saved[key];return [kind,value];}));
 function resetFilters(kind){settings[kind].filters={...defaultListSettings(kind).filters};}
 const notify=()=>changed();
 const snapshot=()=>{const state=readState(),detail=state.detail?.project?.id===state.project?.id?state.detail:null;return {...state,detail,inventory,tab,loading,error,busy,queries:{...queries},listSettings:structuredClone(settings),maps:libraryMapItems(detail)};};
 async function load(){const ticket=++request;loading=true;error='';notify();try{const values=await readProjects();if(ticket!==request)return;inventory=values;}catch(e){if(ticket===request)error=e.message;}finally{if(ticket===request){loading=false;notify();}}}
 async function chooseProject(id){
  if(!inventory.some(item=>item.id===id))throw Error('Choose a project from your current list.');
  const ticket=++operation,view=tabVersion;busy={kind:'project',id};error='';notify();
  try{await openProject(id);if(ticket===operation&&readState().project?.id===id){if(view===tabVersion)tab='maps';queries.maps='';queries.clusters='';}}
  catch(e){if(ticket===operation)error=e.message;}
  finally{if(ticket===operation){busy=null;notify();}}
 }
 async function chooseMap(entry){
  const before=snapshot(),project=before.project?.id;if(!project||!before.maps.some(row=>row.kind===entry.kind&&row.id===entry.id))throw Error('This saved map is no longer in the selected project.');
  const ticket=++operation,view=tabVersion;busy={kind:'map',id:entry.id,project};error='';notify();
  try{const opened=await openMap(entry);if(ticket===operation&&readState().project?.id===project&&opened!==false){if(view===tabVersion)tab=libraryGraphMatches(readState())?'clusters':'maps';queries.clusters='';}}
  catch(e){if(ticket===operation&&readState().project?.id===project)error=e.message;}
  finally{if(ticket===operation){busy=null;notify();}}
 }
 return {snapshot,load,chooseProject,chooseMap,sync:notify,resetFilters,setListSettings(kind,patch){if(!Object.hasOwn(settings,kind))return;const options=listOptions(kind);for(const key of ['group','sort'])if(options[key].some(option=>option.value===patch[key]))settings[kind][key]=patch[key];if(patch.filters)for(const key of Object.keys(settings[kind].filters))if(typeof patch.filters[key]==='string')settings[kind].filters[key]=patch.filters[key];preferences.write?.(kind,{group:settings[kind].group,sort:settings[kind].sort});notify();},setTab(value){if(!Object.hasOwn(queries,value))return;tab=value;tabVersion++;notify();},search(kind,value){if(!Object.hasOwn(queries,kind))return;queries[kind]=String(value);notify();}};
}

export function installStudyNavigation({nav,readState,readProjects,openProject,openMap,showResults,manage,win=window,doc=document}){
 const make=(tag,text='',className='')=>{const el=doc.createElement(tag);el.textContent=text;if(className)el.className=className;return el;};
 const action=(text,handler,className='')=>{const el=make('button',text,className);el.type='button';el.addEventListener('click',()=>Promise.resolve(handler()).catch(error=>{status.textContent=error.message;}));return el;};
 nav.classList.add('study-library-rail');
 const root=make('section');root.id='studyLibrary';root.setAttribute('aria-label','Research library');const tabs=make('div','','study-library-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Browse projects, maps or clusters');root.append(tabs);
 const panels=new Map(),tabButtons=new Map(),lists=new Map(),searches=new Map(),contexts=new Map(),listControls=new Map(),searchRows=new Map();let controller,activeFinding=null,lastProject='',lastScope='',renderKey='',projectOpening=false;
 const status=make('p','','study-library-status');status.setAttribute('role','status');
 for(const [id,label]of [['projects','Projects'],['maps','Maps'],['clusters','Clusters']]){
  const tab=action(label,()=>controller.setTab(id));tab.id='studyLibraryTab'+label;tab.setAttribute('role','tab');tab.setAttribute('aria-controls','studyLibrary'+label);tabs.append(tab);tabButtons.set(id,tab);
  const panel=make('section','','study-library-panel');panel.id='studyLibrary'+label;panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby',tab.id);panel.tabIndex=0;
  const context=make('p','','study-library-context'),search=make('input','','study-library-search'),searchRow=make('div','','study-list-search-row');search.type='search';search.placeholder='Search '+label.toLowerCase()+(id==='clusters'?' or tags…':'…');search.setAttribute('aria-label',id==='clusters'?'Search cluster list by name or tag':'Search '+label.toLowerCase());search.addEventListener('input',()=>controller.search(id,search.value));searchRow.append(search);searchRows.set(id,searchRow);panel.append(context,searchRow);
  contexts.set(id,context);searches.set(id,search);panels.set(id,panel);root.append(panel);
  if(id!=='clusters'){const list=make('ul','','study-library-list');list.setAttribute('aria-label',label);panel.append(list);lists.set(id,list);}
 }
 const clusterPanel=panels.get('clusters'),searchPanel=doc.getElementById('searchPanel');
 const browseButtons=new Map();let browse='clusters',clusterContent=clusterPanel,articleContent=null,browseControls=null;
 if(searchPanel){
  browseControls=make('div','','study-library-browse');browseControls.setAttribute('role','group');browseControls.setAttribute('aria-label','Browse this map');
  clusterContent=make('section','','study-cluster-browse');clusterContent.id='studyClusterBrowse';clusterContent.setAttribute('aria-label','Clusters in this map');clusterContent.append(searchRows.get('clusters'));
  articleContent=make('section','','study-article-browse');articleContent.id='studyArticleBrowse';articleContent.setAttribute('aria-label','Articles in this map');articleContent.append(searchPanel);
  for(const [id,label,target]of [['clusters','Clusters','studyClusterBrowse'],['articles','Articles','studyArticleBrowse']]){const control=action(label,()=>{if(browse!==id)clusterPanel.scrollTop=0;browse=id;draw();},'study-library-browse-button');control.setAttribute('aria-controls',target);browseControls.append(control);browseButtons.set(id,control);}
  clusterPanel.append(browseControls,clusterContent,articleContent);searchPanel.hidden=false;
  const find=doc.getElementById('tool-search');if(find){find.hidden=true;find.setAttribute('aria-expanded','false');}
  doc.body?.classList.add('study-search-in-library');
 }
 const emptyClusters=make('p','','study-library-status');clusterPanel.append(emptyClusters);root.append(status);
 const switcher=nav.querySelector('.study-switcher');if(switcher){switcher.textContent='Manage projects';nav.insertBefore(root,switcher);}else nav.append(root);
 const projectActions=make('div','','study-library-actions');projectActions.append(action('New / manage project',manage),action('Refresh list',()=>controller.load()));panels.get('projects').append(projectActions);
 const mapActions=make('div','','study-library-actions');mapActions.append(action('All analysis history',()=>win.ATLAS_STUDY?.go('history')));panels.get('maps').append(mapActions);
 tabs.addEventListener('keydown',event=>{const ids=[...tabButtons.keys()],current=ids.findIndex(id=>tabButtons.get(id)===event.target);if(current<0)return;let next;if(event.key==='ArrowRight')next=(current+1)%ids.length;else if(event.key==='ArrowLeft')next=(current+ids.length-1)%ids.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=ids.length-1;else return;event.preventDefault();controller.setTab(ids[next]);tabButtons.get(ids[next]).focus();});
 function placeClusters(overview){if(!overview)return false;if(overview.parentElement!==clusterContent)clusterContent.append(overview);return true;}
 function filterClusters(state){
  const overview=doc.getElementById('clusterOverview'),valid=libraryGraphMatches(state)&&!state.busy&&!projectOpening;placeClusters(overview);if(overview)overview.hidden=!valid;
  const articlesValid=libraryArticleMatches(state)&&!state.busy&&!projectOpening;
  searches.get('clusters').hidden=!valid;emptyClusters.hidden=articleContent?articlesValid:valid;
  if(articleContent){if(articlesValid&&!valid)browse='articles';browseControls.hidden=!articlesValid;clusterContent.hidden=!valid||browse!=='clusters';articleContent.hidden=!articlesValid||browse!=='articles';for(const [id,control]of browseButtons){control.setAttribute('aria-pressed',String(id===browse));control.disabled=id==='clusters'&&!valid;}}
  emptyClusters.textContent=state.busy||projectOpening?'Opening saved work…':!state.project?'Choose a project, then open a map.':state.networkAvailable===false||state.selection?.view&&state.selection.view!=='network'?'This view does not use the cluster list. Open a grouped network map to browse clusters.':'Open a map in this project to browse its clusters.';
  contexts.get('clusters').textContent=valid?(libraryFindingMatches(state,activeFinding)?activeFinding.name:'Clusters in the open map'):articlesValid?'Articles in the current citation history':'Clusters belong to the selected map.';
  if(!valid||!overview)return;
  const localTag=state.listSettings.clusters.filters.tag;arrangeClusterCards(state.graph,overview,{win,doc,query:state.queries.clusters,selectedTags:localTag.startsWith('tag:')?[localTag.slice(4)]:[]});
  const rows=libraryClusterRows(state.graph,overview,win),groups=presentLibraryRows('clusters',rows.filter(row=>matches(state.queries.clusters,row.name,...row.tags)),state.listSettings.clusters),visible=new Set(groups.flatMap(group=>group.rows.map(row=>row.node))),container=overview.querySelector('.cluster-buttons');
  for(const row of rows)row.node.hidden=!visible.has(row.node);
  // Reuse cards and headings; avoid moving focused controls on routine syncs.
  if(container){
   const headers=new Map([...container.querySelectorAll('.study-list-group')].map(node=>[node.dataset.group,node])),desired=[],all=container.querySelector('.cluster-button[data-cluster="all"]'),unlinked=container.querySelector('.cluster-button[data-cluster="0"]');
   if(all){all.hidden=false;desired.push(all);}
   for(const group of groups){if(group.label){let header=headers.get(group.key);if(!header){header=make('h4','','study-list-group');header.dataset.group=group.key;}header.textContent=group.label+' · '+group.rows.length;desired.push(header);}desired.push(...group.rows.map(row=>row.node));}
   // Hidden cards remain mounted, so their independent controls retain state.
   desired.push(...rows.filter(row=>!visible.has(row.node)).map(row=>row.node));if(unlinked){unlinked.hidden=!matches(state.queries.clusters,unlinked.textContent);desired.push(unlinked);}
   const retained=new Set(desired);for(const header of headers.values())if(!retained.has(header))header.remove();
   if(desired.length!==container.children.length||desired.some((node,index)=>container.children[index]!==node)){
    const focused=container.contains(doc.activeElement)?doc.activeElement:null;
    for(const node of desired){if(typeof container.moveBefore==='function'&&node.isConnected)container.moveBefore(node,null);else container.append(node);}
    if(focused?.isConnected&&doc.activeElement!==focused&&!focused.closest('[hidden]'))focused.focus({preventScroll:true});
   }
  }
  const count=visible.size,filtering=state.queries.clusters||Object.values(state.listSettings.clusters.filters).some(value=>value!=='all');
  if(filtering)contexts.get('clusters').textContent=count+' of '+rows.length+' clusters · list filters only.';
  let empty=overview.querySelector('.study-list-empty');if(!empty){empty=make('p','','study-list-empty');overview.append(empty);}empty.hidden=count>0;empty.textContent='No clusters match these list filters. Reset filters or change the search.';
  const oldTags=overview.querySelector('.cluster-tag-filter-button');if(oldTags&&listControls.has('clusters'))oldTags.hidden=true;
 }
 function draw(){
  if(!controller)return;let state=controller.snapshot();const project=state.project?.id||'';
  if(project!==lastProject){lastProject=project;activeFinding=null;lastScope='';controller.resetFilters('maps');controller.resetFilters('clusters');state=controller.snapshot();}
  const scope=libraryArticleMatches(state)?JSON.stringify([project,state.graph._legacyFindingId,state.graph._studyView,state.graph._resultId,!!state.historyActive]):'';
  if(scope!==lastScope){lastScope=scope;browse='clusters';controller.resetFilters('clusters');state=controller.snapshot();if(state.queries.clusters){controller.search('clusters','');return;}}
  for(const [id,controls]of listControls){if(state.tab!==id||state.busy||projectOpening)controls.close();controls.sync();}
  for(const [id,panel]of panels){const selected=id===state.tab;panel.hidden=!selected;const tab=tabButtons.get(id);tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;searches.get(id).value=state.queries[id];}
  status.textContent=state.error||(state.busy?'Opening '+(state.busy.kind==='project'?'project':'saved map')+'…':state.loading?'Refreshing projects…':'');
  const active=libraryFindingMatches(state,activeFinding)?activeFinding.id:!state.selection&&libraryGraphMatches(state)?state.graph?._legacyFindingId:null;
  const key=JSON.stringify([project,state.inventory,state.maps,state.listSettings.projects,state.listSettings.maps,state.queries.projects,state.queries.maps,state.busy,active,state.selection?.resultId,state.graph?._resultId]);
  if(key!==renderKey){
   renderKey=key;
   const projectList=lists.get('projects');projectList.replaceChildren();
   const projects=presentLibraryRows('projects',state.inventory.filter(item=>matches(state.queries.projects,item.name)),state.listSettings.projects),projectCount=projects.reduce((n,g)=>n+g.rows.length,0);
   contexts.get('projects').textContent=projectCount+' of '+state.inventory.length+' projects';
   for(const group of projects){if(group.label)projectList.append(make('li',group.label+' · '+group.rows.length,'study-list-group'));for(const item of group.rows){
    const li=make('li'),b=action('',()=>controller.chooseProject(item.id),'study-library-row');b.setAttribute('aria-label','Open project '+item.name);b.setAttribute('aria-current',String(item.id===project));b.append(make('span',item.name,'study-library-row-title'),make('span',item.role||'Role not recorded','study-library-row-meta'));li.append(b);projectList.append(li);
   }}
   if(!projectCount)projectList.append(make('li',state.loading?'Loading projects…':state.inventory.length?'No projects match. Change the search or reset filters.':'No projects available.','study-library-status'));
   const mapList=lists.get('maps');mapList.replaceChildren();
   const entries=presentLibraryRows('maps',state.maps.filter(entry=>matches(state.queries.maps,entry.name,entry.item.method)),state.listSettings.maps),mapCount=entries.reduce((n,g)=>n+g.rows.length,0);
   contexts.get('maps').textContent=state.project?state.project.name+' · '+mapCount+' of '+state.maps.length+' saved items':'Choose a project first.';
   for(const group of entries){if(group.label)mapList.append(make('li',group.label+' · '+group.rows.length,'study-list-group'));for(const entry of group.rows){
    const li=make('li'),b=action('',()=>controller.chooseMap(entry),'study-library-row'),date=time(entry.item),label=entry.kind==='finding'?'Saved map':'Analysis version';b.setAttribute('aria-label','Open '+label.toLowerCase()+' '+entry.name);const selected=entry.kind==='finding'?entry.id===active:!active&&entry.id===(state.selection?.resultId||state.graph?._resultId);b.setAttribute('aria-current',String(selected));b.append(make('span',entry.name,'study-library-row-title'),make('span',label+(date?' · '+new Date(date).toLocaleDateString():''),'study-library-row-meta'));li.append(b);mapList.append(li);
   }}
   if(!mapCount)mapList.append(make('li',!state.project?'Choose a project to see its maps.':!state.detail?'Loading saved maps…':state.maps.length?'No maps match. Change the search or reset filters.':'No saved maps yet. Start an analysis or save the current map.','study-library-status'));
  }
  filterClusters(state);
 }
 const preferenceKey='bibliomap.library-list-options.v1';
 const preferences={read(kind){try{return JSON.parse(win.localStorage?.getItem(preferenceKey)||'{}')[kind];}catch{return null;}},write(kind,value){try{const saved=JSON.parse(win.localStorage?.getItem(preferenceKey)||'{}');saved[kind]=value;win.localStorage?.setItem(preferenceKey,JSON.stringify(saved));}catch{}}};
 controller=createLibraryController({readState,readProjects,openProject,openMap,changed:draw,preferences});
 for(const [kind,label]of [['projects','Projects'],['maps','Maps'],['clusters','Clusters']]){
  const controls=installListControls({kind,label,getRows:()=>{const state=controller.snapshot();return kind==='projects'?state.inventory:kind==='maps'?state.maps:libraryGraphMatches(state)?libraryClusterRows(state.graph,doc.getElementById('clusterOverview'),win):[];},getSettings:()=>controller.snapshot().listSettings[kind],onChange:patch=>controller.setListSettings(kind,patch),getContext:()=>{const state=controller.snapshot();return JSON.stringify([state.tab,kind==='projects'?null:state.project?.id,kind==='clusters'?[lastScope,browse]:null,!!state.busy,projectOpening]);},extraFilter:kind==='clusters'?()=>{const state=controller.snapshot();if(libraryGraphMatches(state)&&win.ATLAS_CLUSTER_TAGS?.supported?.(state.graph))win.ATLAS_CLUSTER_TAGS?.openFilter?.(state.graph);}:null,extraFilterAvailable:()=>{const state=controller.snapshot();return libraryGraphMatches(state)&&!!win.ATLAS_CLUSTER_TAGS?.supported?.(state.graph);},doc,win});
  searchRows.get(kind).append(controls.element);listControls.set(kind,controls);
 }
 const searchCurrent=()=>!!articleContent&&libraryArticleMatches(readState())&&!controller.snapshot().busy&&!projectOpening;
 const api={sync:draw,placeClusters,syncClusters(graph,overview){placeClusters(overview);draw();},selectTab:id=>controller.setTab(id),searchEmbedded:!!articleContent,searchCurrent,openSearch(){
  if(!searchCurrent())return false;
  if(readState().page!=='results'||readState().toolsOpen)showResults();
  controller.setTab('clusters');if(browse!=='articles')clusterPanel.scrollTop=0;browse='articles';draw();return true;
 },focusSearch(){if(!searchCurrent())return;const field=readState().historyActive?doc.getElementById('historySearch')?.querySelector('input'):doc.getElementById('query');field?.focus({preventScroll:true});},controller};win.ATLAS_LIBRARY=api;
 panels.get('clusters').addEventListener('click',event=>{if(event.target.closest?.('.cluster-button')&&(readState().page!=='results'||readState().toolsOpen))showResults();},true);
 win.addEventListener('atlas:map-opened',event=>{const state=readState();if(event.detail?.projectId!==state.project?.id)return;activeFinding={id:event.detail.mapId,project:state.project.id,graph:state.graph,selection:event.detail.studyView?{...event.detail.studyView}:null,name:state.detail?.findings?.find(item=>item.id===event.detail.mapId)?.name||'Clusters in this saved map'};renderKey='';draw();});
 win.addEventListener('atlas:native-result-opened',()=>{activeFinding=null;draw();});
 win.addEventListener('atlas:project-opened',()=>{projectOpening=false;draw();void controller.load();});
 win.addEventListener('atlas:project-reports-ready',event=>{if(event.detail?.projectId!==readState().project?.id)return;projectOpening=false;draw();});
 win.addEventListener('atlas:project-opening',()=>{projectOpening=true;activeFinding=null;draw();});
 win.addEventListener('atlas:project-open-failed',()=>{projectOpening=false;draw();});
 win.addEventListener('atlas:map-saved',()=>{renderKey='';draw();});
 draw();void controller.load();return api;
}
