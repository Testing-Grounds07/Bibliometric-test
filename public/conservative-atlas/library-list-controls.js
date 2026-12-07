import {listOptions,defaultListSettings} from './library-list-options.js';

let opened=null;
const icons={filter:'<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',group:'<rect x="3" y="3" width="7" height="5" rx="1"/><path d="M14 5h7M14 7h5"/><rect x="3" y="12" width="7" height="5" rx="1"/><path d="M14 14h7M14 16h5M3 21h18"/>',sort:'<path d="M4 5h14M4 10h10M4 15h6M19 11v10m-3-3 3 3 3-3"/>'};

export function installListControls({kind,label,getRows,getSettings,onChange,getContext=()=>null,extraFilter,extraFilterAvailable=()=>true,doc=document,win=window}){
 const make=(tag,text='',className='')=>{const node=doc.createElement(tag);node.textContent=text;if(className)node.className=className;return node;};
 const element=make('div','','study-list-controls');element.setAttribute('role','group');element.setAttribute('aria-label',label+' list options');
 const buttons=new Map(),fields=new Map();let active=null,context=null;
 const popup=make('section','','study-list-popup');popup.id='studyListOptions-'+kind;popup.hidden=true;popup.setAttribute('role','dialog');
 const heading=make('header'),title=make('h3'),closeButton=make('button','×','study-list-popup-close'),body=make('div','','study-list-popup-body');closeButton.type='button';closeButton.setAttribute('aria-label','Close list options');heading.append(title,closeButton);popup.append(heading,body);doc.body.append(popup);
 function close(focus=false){const old=active;active=null;popup.hidden=true;for(const button of buttons.values())button.setAttribute('aria-expanded','false');if(opened===api)opened=null;if(focus&&old)buttons.get(old).focus({preventScroll:true});}
 function position(){
  if(!active)return;const anchor=buttons.get(active).getBoundingClientRect(),viewport=win.visualViewport,width=viewport?.width||win.innerWidth,height=viewport?.height||win.innerHeight,left=viewport?.offsetLeft||0,top=viewport?.offsetTop||0,popupWidth=Math.min(300,Math.max(0,width-24)),minimum=Math.min(260,Math.max(0,height-24));
  const x=Math.max(left+12,Math.min(anchor.left,left+width-popupWidth-12)),y=Math.max(top+12,Math.min(anchor.bottom+8,top+height-minimum-12));
  popup.style.width=popupWidth+'px';popup.style.left=x+'px';popup.style.top=y+'px';popup.style.maxHeight=Math.max(0,top+height-y-12)+'px';
 }
 function field(key,text,choices,value,change){
  let saved=fields.get(key);if(!saved){const wrap=make('label',text,'study-list-option-field'),select=make('select');select.id=popup.id+'-'+key;wrap.htmlFor=select.id;wrap.append(select);select.addEventListener('change',()=>{if(getContext()!==context){close();return;}change(select.value);});body.append(wrap);saved={wrap,select,signature:''};fields.set(key,saved);}
  const available=choices.some(option=>option.value===value)?choices:[...choices,{value,label:(String(value).startsWith('tag:')?String(value).slice(4):String(value))+' (not in this list)'}];
  const signature=JSON.stringify(available);if(signature!==saved.signature){saved.signature=signature;saved.select.replaceChildren(...available.map(option=>{const node=make('option',option.label);node.value=option.value;return node;}));}
  saved.select.value=value;return saved;
 }
 function draw(){
  if(!active)return;const settings=getSettings(),options=listOptions(kind,getRows()),section=active,caption=({filter:'Filter',group:'Group',sort:'Sort'})[section];title.textContent=caption+' '+label.toLowerCase();popup.setAttribute('aria-label',title.textContent);
  for(const saved of fields.values())saved.wrap.hidden=true;
  if(section==='filter')for(const filter of options.filters){const saved=field('filter-'+filter.key,filter.label,filter.options,settings.filters[filter.key]??'all',value=>onChange({filters:{[filter.key]:value}}));saved.wrap.hidden=false;}
  else{const saved=field(section,section==='group'?'Group by':'Sort by',options[section],settings[section],value=>onChange({[section]:value}));saved.wrap.hidden=false;}
  let note=body.querySelector('.study-list-option-note');if(!note){note=make('p','','study-list-option-note');body.append(note);}note.textContent=section==='group'&&kind==='clusters'&&settings.group==='tag'?'Uses the first tag shown in each cluster name. Each cluster appears once.':'Changes this list only; the map and analysis stay unchanged.';
  let reset=body.querySelector('.study-list-option-reset');if(!reset){reset=make('button','Reset filters','study-list-option-reset');reset.type='button';reset.addEventListener('click',()=>{if(getContext()!==context){close();return;}onChange({filters:{...defaultListSettings(kind).filters}});});body.append(reset);}reset.hidden=section!=='filter';reset.disabled=!Object.values(settings.filters).some(value=>value!=='all');
  if(extraFilter){let action=body.querySelector('.study-list-map-filter');if(!action){action=make('button','Filter map by cluster tags…','study-list-map-filter');action.type='button';action.addEventListener('click',()=>{if(getContext()!==context){close();return;}if(!extraFilterAvailable())return;close();extraFilter();});body.append(action);}action.hidden=section!=='filter'||!extraFilterAvailable();}
  position();
 }
 for(const [key,caption]of [['filter','Filter'],['group','Group'],['sort','Sort']]){
  const button=make('button','','study-list-icon');button.type='button';button.setAttribute('aria-label',caption+' '+label.toLowerCase());button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls',popup.id);button.setAttribute('aria-expanded','false');button.title=caption+' '+label.toLowerCase();
  const icon=make('span');icon.setAttribute('aria-hidden','true');icon.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg>';button.append(icon);element.append(button);buttons.set(key,button);
  button.addEventListener('click',()=>{if(active===key){close(true);return;}opened?.close();opened=api;active=key;context=getContext();for(const [id,item]of buttons)item.setAttribute('aria-expanded',String(id===key));popup.hidden=false;draw();[...fields.values()].find(row=>!row.wrap.hidden)?.select.focus({preventScroll:true});});
 }
 closeButton.addEventListener('click',()=>close(true));
 doc.addEventListener?.('click',event=>{if(active&&!popup.contains(event.target)&&!element.contains(event.target))close();});
 doc.addEventListener?.('keydown',event=>{if(active&&event.key==='Escape'){event.preventDefault();event.stopPropagation();close(true);}});
 win.addEventListener?.('resize',position);win.addEventListener?.('scroll',position,true);win.visualViewport?.addEventListener('resize',position);win.visualViewport?.addEventListener('scroll',position);
 const api={element,close,sync(){const settings=getSettings(),defaults=defaultListSettings(kind),options=listOptions(kind);for(const [id,button]of buttons){const count=Object.values(settings.filters).filter(value=>value!=='all').length;button.dataset.active=String(id==='filter'?count>0:settings[id]!==defaults[id]);const caption=id==='filter'?'Filter '+label.toLowerCase()+(count?' ('+count+' active)':''):(id==='group'?'Group ':'Sort ')+label.toLowerCase()+': '+(options[id].find(option=>option.value===settings[id])?.label||'Not recorded');button.setAttribute('aria-label',caption);button.title=caption;}if(active){if(getContext()!==context)close();else draw();}}};return api;
}
