(() => {
 'use strict';
 function presentation({project,packet,original=false,mapName=''}) {
  const empty=!!project&&!original&&packet?.projectId!==project.id;
  const study=original||!project&&!packet?'Adaptive leadership':project?.name||packet?.name||'Research map';
  return {empty,title:[mapName&&!empty?mapName:'',study,'BiblioMap'].filter(Boolean).join(' · ')};
 }
 function filterImpact(packet){
  if(!packet)return 'Source filters decide which papers contribute. Reference and joint-support cutoffs decide which connections remain. Changing these settings rebuilds the network; display filters only hide items.';
  const graph=packet.graph,counts=packet.counts;
  const metadata=counts?`Metadata filter: ${counts.included} source records included; ${counts.excluded} excluded; ${counts.unknown} uncertain. `:'';
  const sources=`Analysis uses ${packet.evidence.articles.length} frozen source records after any recorded cleanup. `;
  const citation=['cocitation','co_citation'].includes(graph.method)&&!graph.semantic&&!graph.collaboration&&graph.canvasKind!=='coupling'&&graph.canvasKind!=='historiography'&&!graph.directed&&Number.isFinite(graph.threshold)&&Number.isFinite(graph.minimumSupport);
  const construction=citation?`${graph.nodes.length} cited works meet reference support ≥${graph.threshold} and joint support ≥${graph.minimumSupport}. Lower cutoffs can reveal more evidence. `:`${graph.nodes.length} items in the retained ${graph.canvasKind||graph.method||'network'} result. `;
  return metadata+sources+construction+'Changing analytical settings rebuilds connections. Display filters only hide items. Metadata filtering and connected groups do not establish topical relevance.';
 }
 // Browser hit testing follows the actual visible SVG curves, including their
 // transforms and stroke widths. Do not approximate curved lines with chords.
 function hitCandidates(elements,svg) {
  const found=new Map();
  for(const element of elements){
   const item=element.closest?.('[data-node],[data-label],[data-edge]');
   if(!item||!svg.contains(item))continue;
   const kind=item.dataset.node||item.dataset.label?'node':'edge',id=item.dataset.node||item.dataset.label||item.dataset.edge;
   found.set(kind+':'+id,{kind,id});
  }
  const candidates=[...found.values()],nodes=candidates.filter(item=>item.kind==='node');
  return (nodes.length?nodes:candidates).sort((a,b)=>a.id.localeCompare(b.id));
 }
 const targets=(event,svg)=>Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)?hitCandidates(document.elementsFromPoint(event.clientX,event.clientY),svg):[];
 function choose(event,fallback,options) {
  const candidates=targets(event,options.svg).filter(options.valid);
  if(!candidates.length)candidates.push(fallback);
  if(candidates.length===1){options.select(candidates[0]);return;}
  options.clear();
  const detail=document.getElementById('details');
  const heading=document.createElement('h2');heading.textContent='Choose what to inspect';heading.tabIndex=-1;
  const help=document.createElement('p');help.textContent='These items overlap here. Choose an exact work or connection below.';
  const list=document.createElement('div');list.className='network-pick-list';
  for(const candidate of candidates){const button=document.createElement('button');button.type='button';button.textContent=options.label(candidate);button.onclick=()=>options.select(candidate);list.append(button);}
  detail.replaceChildren(heading,help,list);window.atlasWorkspaceShell.show('inspect');heading.focus({preventScroll:true});
 }
 let emptyState,emptyTitle,emptyHelp,footerText=null,latest=null;
 const inertBefore=new Map();
 function reveal(node){
  if(!node)return;window.atlasWorkspaceShell.reveal(node);
  node.scrollIntoView({block:'nearest'});
  const focus=node.matches('input,button,select,textarea,summary')?node:node.querySelector('summary,input,button,select,textarea');
  focus?.focus({preventScroll:true});
 }
 function sync(context){
  latest=context;const view=presentation(context);document.title=view.title;
  if(!emptyState){
   emptyState=document.createElement('section');emptyState.id='projectEmptyState';emptyState.className='project-empty-state';emptyState.setAttribute('aria-label','Project has no open map');emptyState.hidden=true;
   emptyTitle=document.createElement('h2');emptyHelp=document.createElement('p');
   const action=document.createElement('button');action.type='button';action.textContent='Search for papers';action.onclick=()=>reveal(document.getElementById('projectNewSearch'));
   emptyState.append(emptyTitle,emptyHelp,action);document.querySelector('.shell-surface').prepend(emptyState);
  }
  emptyState.hidden=!view.empty;document.body.classList.toggle('project-without-map',view.empty);
  emptyTitle.textContent=context.loading?'Opening '+context.project.name+'…':'No map open in '+(context.project?.name||'this project');
  emptyHelp.textContent=context.loading?'Loading saved searches and maps.':'Search for papers to build a map, or open a saved map from Projects.';
  emptyState.querySelector('button').disabled=!!context.loading;
  const selectors='.network-stage,#clusterOverview,#details,#workList,#tableBody,#exportData,#exportSvg,#workspace-coupling,#workspace-semantic,#workspace-collaboration,#workspace-history,#workspace-time,#tool-analysis,#tool-display,#tool-search,#tool-inspect,#validationMenu,.shell-method,.shell-score,.shell-search,.view-switch,#expandMap,#projectSaveFinding .project-save-actions';
  if(view.empty){
   window.ATLAS_EVIDENCE?.cancelCanvasReliability();window.ATLAS_EXTENSIONS?.cancel();
   for(const node of document.querySelectorAll(selectors)){if(!inertBefore.has(node))inertBefore.set(node,node.inert);node.inert=true;}
   const footer=document.querySelector('.status-bar');if(footer&&!footerText)footerText=[...footer.children].map(node=>node.textContent);
   if(footer){footer.children[0].textContent='No map open in this project';if(footer.children[1])footer.children[1].textContent='Choose or build a map to inspect its evidence';}
  }else{
   for(const [node,inert] of inertBefore)if(!inert)node.inert=false;inertBefore.clear();
   const footer=document.querySelector('.status-bar');if(footerText&&footer){[...footer.children].forEach((node,index)=>{if(node.textContent.startsWith('No map open')||node.textContent.startsWith('Choose or build'))node.textContent=footerText[index]||'';});}footerText=null;
  }
  const save=document.getElementById('quickSaveMap');if(save)save.disabled=view.empty||!context.project;
  const navigation=document.querySelector('.shell-check-navigation'),explanation=document.querySelector('.check-dimensions');
  if(navigation&&explanation&&navigation.parentElement.firstElementChild!==navigation)navigation.parentElement.prepend(navigation,explanation);
 }
 function mount(){
  const buttons=document.querySelector('.shell-panel-buttons');if(!buttons)return;
  const save=document.createElement('button');save.id='quickSaveMap';save.type='button';save.textContent='Save map';save.disabled=true;
  save.onclick=()=>{reveal(document.getElementById('projectSaveFinding'));const name=document.querySelector('#projectSaveFinding input');name?.focus({preventScroll:true});};
  buttons.append(save);
  const evidence=document.getElementById('viewTable');if(evidence){evidence.textContent='Evidence list';evidence.title='Choose a work by its exact title, without selecting overlapping map items.';}
  const analysis=document.querySelector('#analysisPanel .shell-panel-body'),navigation=document.createElement('nav');navigation.className='shell-check-navigation';navigation.setAttribute('aria-label','Analysis checks');
  for(const [kind,label] of [['evidence','Change the papers'],['repeat','Repeat the grouping'],['other','Other checks']]){const action=document.createElement('button');action.type='button';action.textContent=label;action.onclick=()=>revealCheck(kind);navigation.append(action);}
  analysis.prepend(navigation);
  const explanation=document.createElement('p');explanation.className='check-dimensions';explanation.textContent='Change the papers checks how groups respond to different evidence. Repeat the grouping keeps the evidence fixed and tests the search algorithm. Neither check establishes that a theme is correct.';navigation.after(explanation);
 }
 function revealCheck(kind){
  const target=kind==='repeat'?document.getElementById('canvasScience'):kind==='other'?document.getElementById('researchChecks'):document.getElementById('canvasReliability');
  if(!target){window.atlasWorkspaceShell.show('analysis');return;}
  for(const id of ['canvasReliability','canvasScience','canvasSettings','researchChecks']){const section=document.getElementById(id);if(section&&section!==target&&!section.contains(target))section.open=false;}
  reveal(target);
  if(kind==='repeat'){const button=[...target.querySelectorAll('button')].find(node=>/^Repeat optimization/.test(node.textContent));if(button)reveal(button);}
 }
 window.ATLAS_USABILITY={presentation,filterImpact,hitCandidates,targets,choose,reveal,revealCheck,sync,mount,context:()=>latest};
})();
