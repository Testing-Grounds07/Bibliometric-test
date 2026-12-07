// Consolidate presentation/navigation while retaining the original action nodes.
export function installStudyToolbar({shell,openTool,showResults=()=>{},readFiles=()=>false,openFiles=()=>{},doc=document,win=window}){
 const byId=id=>doc.getElementById(id),controls=byId('workspaceControls'),buttons=controls?.querySelector('.shell-panel-buttons'),view=byId('displayPanel')?.querySelector('.shell-panel-body'),analysis=byId('analysisPanel')?.querySelector('.shell-panel-body'),projects=byId('projectsPanel')?.querySelector('.shell-panel-body'),viewSwitch=controls?.querySelector('.view-switch'),exportGroup=byId('moreExport')?.parentElement,resources=byId('moreResources')?.parentElement,appearance=byId('moreAppearance')?.parentElement,validation=byId('validationMenu'),status=byId('validationStatus');
 if(!buttons||!view||!analysis||!projects||!viewSwitch||!exportGroup||!resources||!appearance||!validation||!status)return null;
 const make=(tag,text='',className='')=>{const el=doc.createElement(tag);el.textContent=text;if(className)el.className=className;return el;};
 const section=(parent,title)=>{const el=make('section','','study-toolbar-section');el.append(make('h3',title));parent.append(el);return el;};
 const move=(node,parent)=>{if(node&&node.parentElement!==parent)parent.append(node);};
 const namePanel=(id,label)=>{const toggle=byId('tool-'+id),panel=byId(id+'Panel');toggle.textContent=label;panel.setAttribute('aria-label',label);panel.querySelector('h2').textContent=label;panel.querySelector('.shell-panel-heading button:last-child').setAttribute('aria-label','Close '+label);return toggle;};
 const exportBody=shell.addTool('exports','Export'),exportToggle=byId('tool-exports'),viewToggle=namePanel('display','View'),analysisToggle=namePanel('analysis','Analysis tools');
 const validationLabel=make('span','Analysis tools');analysisToggle.replaceChildren(validationLabel,status);analysisToggle.classList.add('study-analysis-menu');
 status.classList.add('study-check-status');
 const modes=make('section','','study-toolbar-section');modes.append(make('h3','Choose a view'),viewSwitch);const expand=byId('expandMap');move(expand,modes);
 const spacingSection=make('section','','study-toolbar-section study-toolbar-spacing'),spacingLabel=make('label','Group spacing'),spacing=make('select'),rearrange=make('button','Rearrange groups'),spacingRow=make('div','','study-spacing-row'),spacingStatus=make('p','','field-note');
 spacing.id='groupSpacing';spacingLabel.setAttribute('for',spacing.id);spacing.setAttribute('aria-describedby','groupSpacingHelp');
 for(const [value,label]of [['compact','Compact'],['comfortable','Comfortable'],['spacious','Spacious']]){const option=make('option',label);option.value=value;spacing.append(option);}
 rearrange.type='button';rearrange.id='rearrangeGroups';spacingStatus.id='groupSpacingHelp';spacingStatus.setAttribute('aria-live','polite');spacingStatus.textContent='Moves the display only. Cluster membership stays the same.';
 const arrange=()=>{try{const result=win.atlasSharedCanvas?.setGroupSpacing?.(spacing.value);spacingStatus.textContent=result?'Groups rearranged. Cluster membership stays the same.':'Open a network map with at least two groups.';}catch(error){spacing.value=win.atlasSharedCanvas?.groupSpacing?.()||'comfortable';spacingStatus.textContent=error.message||'Could not rearrange this map.';}};
 spacing.onchange=arrange;rearrange.onclick=arrange;spacingRow.append(spacing,rearrange);spacingSection.append(spacingLabel,spacingRow,spacingStatus);view.prepend(modes,spacingSection,appearance);
 byId('moreAppearance').classList.add('study-toolbar-appearance');appearance.classList.add('study-toolbar-section');appearance.querySelector('h3').textContent='Theme & motion';
 const displayDetails=byId('canvasDisplay')?.parentElement;if(displayDetails?.tagName==='DETAILS')displayDetails.querySelector('summary').textContent='Labels, size & lines';
 validation.classList.add('study-toolbar-validation');validation.querySelector('summary').textContent='Validation checks';analysis.prepend(validation);
 const reliability=byId('reliabilityButton');if(reliability){reliability.textContent='Roles & reliability';analysis.prepend(validation,reliability);}
 exportBody.append(exportGroup);
 exportGroup.querySelector('h3').textContent='Download';
 const files=section(exportBody,'Saved analysis files'),filesButton=make('button','Files & report');filesButton.type='button';filesButton.onclick=()=>{if(readFiles())openFiles();};files.append(filesButton,make('p','Saved analysis versions include their original files and reports.','field-note'));
 const utilities=make('section','','study-project-utilities');utilities.append(make('h3','Project tools'));
 for(const [id,label]of [['research','Source documents & research'],['versions','Compare evidence versions'],['snapshots','Local snapshot discovery']]){
  const control=byId('tool-'+id);if(!control)continue;control.textContent=label;control.onclick=()=>openTool(id);utilities.append(control);
 }
 projects.prepend(utilities);projects.append(resources);
 const advanced=byId('tool-methods');if(advanced){advanced.textContent='Advanced network methods';advanced.onclick=()=>openTool('methods');}
 const advancedLinks=[...byId('moreResources').querySelectorAll('a')].filter(a=>/hypergraph-lab\.html|hypergraph-3d-test\.html/.test(a.getAttribute('href')||''));
 const inspect=namePanel('inspect','Details');inspect.hidden=true;
 let invoker=null,invokerGraph=null,invokerNode=null;
 const rememberInvoker=event=>{const target=event.target.closest?.('button,[data-node],[data-edge],[data-label]');if(target&&!byId('inspectPanel').contains(target)&&!controls.contains(target)){invoker=target;invokerGraph=win.atlasSharedCanvas?.graph();invokerNode=target.dataset.node||target.dataset.label||null;}};
 doc.addEventListener('click',rememberInvoker,true);
 doc.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' ')rememberInvoker(event);},true);
 doc.addEventListener('click',event=>{const cluster=event.target.closest?.('.cluster-button');if(cluster&&Number(cluster.dataset.cluster)>0)shell.show('inspect');});
 shell.setPanelAnchor('inspect',controls,{alignRight:true,returnFocus:()=>{
  const same=invokerGraph===win.atlasSharedCanvas?.graph(),current=invokerNode&&same?[...doc.querySelectorAll('[data-node],[data-label]')].find(node=>(node.dataset.node||node.dataset.label)===invokerNode):invoker;
  const live=same&&current?.isConnected&&current.getClientRects().length&&!current.closest('[hidden]');
  (live?current:viewToggle).focus({preventScroll:true});
 }});
 buttons.prepend(viewToggle,analysisToggle,exportToggle);
 const reset=byId('reset'),previousReset=reset?.onclick;if(reset)reset.onclick=event=>{previousReset?.call(reset,event);showResults();viewToggle.focus({preventScroll:true});};
 function placeProjectSettings(){const settings=byId('networkSettings'),projectSettings=byId('multiuserNetworkControls');if(settings&&projectSettings&&projectSettings.parentElement!==settings)settings.prepend(projectSettings);}
 const api={placeExpand:()=>move(expand,modes),sync(){filesButton.disabled=!readFiles();const enabled=!!win.atlasSharedCanvas?.canArrangeGroups?.();spacing.disabled=!enabled;rearrange.disabled=!enabled;spacing.value=win.atlasSharedCanvas?.groupSpacing?.()||'comfortable';placeProjectSettings();},mountAdvanced(parent){if(!advanced)return;const group=section(parent,'Advanced methods'),custom=parent.querySelector('.study-advanced-link');if(custom)group.append(custom);group.append(advanced,...advancedLinks);}};
 win.ATLAS_TOOLBAR=api;doc.body.classList.add('study-toolbar-consolidated');api.sync();shell.refresh();return api;
}
