import test from 'node:test';
import assert from 'node:assert/strict';
import {installListControls} from '../public/conservative-atlas/library-list-controls.js';
import {defaultListSettings} from '../public/conservative-atlas/library-list-options.js';
import {installStudyNavigation} from '../public/conservative-atlas/study-navigation.js';

class Element {
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.doc=doc;this.children=[];this.attributes={};this.dataset={};this.events=new Map();this.className='';this._text='';this.hidden=false;this.style={};this.value='';this.classList={add:value=>{if(!this.className.split(/\s+/).includes(value))this.className+=' '+value;}};}
 set textContent(value){this._text=value;this.replaceChildren();}get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
 append(...items){for(const item of items){if(item.parentElement){if(item.contains(this.doc.activeElement))this.doc.activeElement=null;item.parentElement.children=item.parentElement.children.filter(child=>child!==item);}item.parentElement=this;this.children.push(item);}}
 insertBefore(item,before){this.append(item);if(before){this.children.pop();this.children.splice(this.children.indexOf(before),0,item);}}
 replaceChildren(...items){for(const child of this.children){if(child.contains(this.doc.activeElement))this.doc.activeElement=null;child.parentElement=null;}this.children=[];this.append(...items);}
 setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}
 addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);}
 dispatch(type,details={}){for(const fn of this.events.get(type)||[])fn({target:this,preventDefault(){},stopPropagation(){},...details});}
 contains(node){return this===node||this.children.some(child=>child.contains(node));}
 matches(selector){const attr=selector.match(/\[data-([\w-]+)="([^"]*)"\]$/);if(attr)return this.matches(selector.slice(0,attr.index))&&this.dataset[attr[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]===attr[2];if(selector==='[hidden]')return this.hidden;return selector.startsWith('.')?this.className.split(/\s+/).includes(selector.slice(1)):selector.startsWith('#')?this.id===selector.slice(1):this.tagName===selector.toUpperCase();}
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;}
 get isConnected(){return this===this.doc.body||!!this.parentElement?.isConnected;}focus(){this.doc.activeElement=this;}
 getBoundingClientRect(){return this.rect||{left:100,bottom:70};}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}
}
function environment(){
 const doc={activeElement:null,events:new Map(),addEventListener(type,fn){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(fn);},dispatch(type,event){for(const fn of this.events.get(type)||[])fn({preventDefault(){},stopPropagation(){},...event});},createElement(tag){return new Element(tag,this);},getElementById(id){return this.body.querySelector('#'+id);}};doc.body=new Element('body',doc);
 const listeners=new Map(),win={innerWidth:1000,innerHeight:800,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);}};
 return {doc,win,dispatch(type,details){for(const fn of listeners.get(type)||[])fn({detail:details});}};
}
function widget(kind='clusters',env=environment()){
 const changes=[];let context='map-a',rows=[{tags:['First','Second']}],settings=defaultListSettings(kind),mapCalls=0,available=true;
 const api=installListControls({kind,label:kind,getRows:()=>rows,getSettings:()=>settings,onChange:patch=>{changes.push(patch);settings={...settings,...patch,filters:{...settings.filters,...patch.filters}};api.sync();},getContext:()=>context,extraFilter:kind==='clusters'?()=>mapCalls++:null,extraFilterAvailable:()=>available,...env});env.doc.body.append(api.element);
 return {...env,api,changes,button:section=>api.element.children[['filter','group','sort'].indexOf(section)],popup:env.doc.getElementById('studyListOptions-'+kind),field:name=>env.doc.getElementById('studyListOptions-'+kind+'-'+name),setContext:value=>{context=value;},setRows:value=>{rows=value;},setAvailable:value=>{available=value;},get settings(){return settings;},get mapCalls(){return mapCalls;}};
}

test('every popup field commits its own key after redraw and section switching, without replacing focused controls',()=>{
 const h=widget();h.button('filter').dispatch('click');
 for(const [key,value]of [['important','important'],['description','available'],['validation','checked'],['tag','tag:second']]){const select=h.field('filter-'+key);select.value=value;select.dispatch('change');assert.deepEqual(h.changes.at(-1),{filters:{[key]:value}});}
 const tag=h.field('filter-tag');tag.focus();h.api.sync();assert.equal(h.doc.activeElement,tag);assert.equal(h.field('filter-tag'),tag);
 h.button('group').dispatch('click');h.field('group').value='tag';h.field('group').dispatch('change');assert.deepEqual(h.changes.at(-1),{group:'tag'});
 h.button('sort').dispatch('click');h.field('sort').value='name';h.field('sort').dispatch('change');assert.deepEqual(h.changes.at(-1),{sort:'name'});
 h.button('filter').dispatch('click');h.field('filter-important').value='unmarked';h.field('filter-important').dispatch('change');assert.deepEqual(h.changes.at(-1),{filters:{important:'unmarked'}});
 assert.equal(h.button('filter').dataset.active,'true');assert.equal(h.button('filter').getAttribute('aria-expanded'),'true');assert.equal(h.popup.getAttribute('role'),'dialog');
 assert.equal(h.button('filter').getAttribute('aria-label'),'Filter clusters (4 active)');assert.equal(h.button('group').title,'Group clusters: First saved tag');assert.equal(h.button('sort').getAttribute('aria-label'),'Sort clusters: Name: A to Z');
});

test('stale contexts reject saved event handlers and reset changes filters only',()=>{
 const h=widget();h.button('filter').dispatch('click');const select=h.field('filter-important');h.setContext('map-b');select.value='important';select.dispatch('change');assert.equal(h.changes.length,0);assert.equal(h.popup.hidden,true);
 h.button('group').dispatch('click');h.field('group').value='tag';h.field('group').dispatch('change');h.button('filter').dispatch('click');select.value='important';select.dispatch('change');h.popup.querySelector('.study-list-option-reset').dispatch('click');
 assert.equal(h.settings.group,'tag');assert.deepEqual(h.settings.filters,defaultListSettings('clusters').filters);assert.equal(h.popup.querySelector('.study-list-option-reset').disabled,true);
 h.popup.querySelector('.study-list-map-filter').dispatch('click');assert.equal(h.mapCalls,1);assert.equal(h.popup.hidden,true);
});

test('one popup is open at a time; Escape returns focus and outside clicks dismiss without changing a list',()=>{
 const env=environment(),a=widget('projects',env),b=widget('maps',env);a.button('filter').dispatch('click');b.button('sort').dispatch('click');assert.equal(a.popup.hidden,true);assert.equal(b.popup.hidden,false);assert.equal(a.button('filter').getAttribute('aria-expanded'),'false');
 env.doc.dispatch('keydown',{key:'Escape'});assert.equal(b.popup.hidden,true);assert.equal(env.doc.activeElement,b.button('sort'));
 a.button('group').dispatch('click');env.doc.dispatch('click',{target:env.doc.body});assert.equal(a.popup.hidden,true);assert.deepEqual(a.changes,[]);
});

test('popup is bounded to the current visual viewport, including short mobile keyboard viewports',()=>{
 const h=widget();h.win.visualViewport={width:390,height:240,offsetLeft:10,offsetTop:120,addEventListener(){}};h.button('filter').rect={left:380,bottom:700};h.button('filter').dispatch('click');
 assert.equal(h.popup.style.width,'300px');assert.equal(h.popup.style.left,'88px');assert.equal(h.popup.style.top,'132px');assert.equal(h.popup.style.maxHeight,'216px');
});

test('a removed dynamic choice stays visible until reset and unavailable map shortcuts cannot act',()=>{
 const h=widget();h.button('filter').dispatch('click');const tag=h.field('filter-tag');tag.value='tag:second';tag.dispatch('change');h.setRows([]);h.api.sync();
 assert.equal(tag.value,'tag:second');assert.equal(tag.children.at(-1).textContent,'second (not in this list)');assert.equal(h.settings.filters.tag,'tag:second');
 h.setAvailable(false);h.api.sync();const shortcut=h.popup.querySelector('.study-list-map-filter');assert.equal(shortcut.hidden,true);shortcut.dispatch('click');assert.equal(h.mapCalls,0);
 h.popup.querySelector('.study-list-option-reset').dispatch('click');assert.equal(tag.value,'all');assert.equal(tag.children.length,1);
});

function navigation(withSearch=false){
 const env=environment(),{doc,win}=env,nav=doc.createElement('aside'),overview=doc.createElement('section'),container=doc.createElement('div');overview.id='clusterOverview';container.className='cluster-buttons';overview.append(container);doc.body.append(nav,overview);
 const all=doc.createElement('button');all.className='cluster-button';all.dataset.cluster='all';container.append(all);
 if(withSearch){const panel=doc.createElement('section'),body=doc.createElement('div'),query=doc.createElement('input');panel.id='searchPanel';body.className='shell-panel-body';query.id='query';body.append(query);panel.append(body);doc.body.append(panel);}
 const cards=[];for(const id of ['1','2']){const card=doc.createElement('div'),button=doc.createElement('button'),label=doc.createElement('span'),details=doc.createElement('details'),star=doc.createElement('button');card.className='important-cluster-card';button.className='cluster-button';button.dataset.cluster=id;label.textContent='C'+id;button.append(label);details.className='study-cluster-description';card.append(button,star,details);container.append(card);cards.push({card,button,details,star});}
 const graph={_projectId:'p',_legacyFindingId:'map',nodes:[{id:'W1',cluster:1},{id:'W2',cluster:1},{id:'W3',cluster:2}]},state={project:{id:'p',name:'P'},detail:{project:{id:'p'},findings:[],results:[]},graph,graphProjectId:'p',selection:null,networkAvailable:true};let status='unknown';win.ATLAS_INDICATORS={clusterReliability:(_graph,id)=>({status:id==='1'?status:'unknown'})};
 const api=installStudyNavigation({nav,readState:()=>state,readProjects:async()=>[],openProject:async()=>{},openMap:async()=>{},showResults(){},manage(){},...env});
 return {...env,api,graph,state,cards,container,setStatus:value=>{status=value;}};
}

test('cluster grouping keeps exact card/disclosure identity and restores focus after async group changes',async()=>{
 const h=navigation();await Promise.resolve();h.api.selectTab('clusters');h.api.controller.setListSettings('clusters',{group:'validation'});h.cards[0].details.open=true;h.cards[0].star.focus();h.setStatus('holding');h.api.sync();
 assert(h.doc.activeElement===h.cards[0].star,'the still-visible focused star must retain focus');assert.equal(h.cards[0].details.open,true);assert.equal(h.container.querySelectorAll('.important-cluster-card').length,2);assert.equal(h.container.querySelectorAll('.study-list-group').length,2);
 h.api.controller.setListSettings('clusters',{filters:{tag:'tag:missing'}});assert.equal(h.cards[0].card.hidden,true);assert.equal(h.container.querySelectorAll('.important-cluster-card').length,2);h.api.controller.resetFilters('clusters');h.api.sync();assert.equal(h.cards[0].card.hidden,false);assert.equal(h.cards[0].details.open,true);
});

test('connected moveBefore preserves focus without fallback and hidden cards never recapture it',async()=>{
 const h=navigation();await Promise.resolve();h.api.selectTab('clusters');let moves=0;h.container.moveBefore=function(node){assert(node.isConnected);moves++;node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=this;this.children.push(node);};
 h.cards[0].star.focus();h.api.controller.setListSettings('clusters',{group:'validation'});assert(moves>0);assert(h.doc.activeElement===h.cards[0].star);
 delete h.container.moveBefore;h.win.ATLAS_CLUSTER_TAGS={tags:(_graph,id)=>id==='2'?['Visible']:[]};h.cards[0].star.focus();h.api.controller.setListSettings('clusters',{filters:{tag:'tag:visible'}});assert(h.doc.activeElement===null,'hidden cards must not restore focus after a required move');assert.equal(h.cards[0].card.hidden,true);
});

test('local list tag filtering highlights exact saved chips without changing the global map filter or graph',async()=>{
 const h=navigation();await Promise.resolve();h.api.selectTab('clusters');const selected=['Map tag'];h.win.ATLAS_CLUSTER_TAGS={capture:()=>({tags:selected}),tags:(_graph,id)=>id==='1'?['First','Second']:['Third'],supported:()=>true};
 for(const {details}of h.cards){const summary=h.doc.createElement('summary'),region=h.doc.createElement('section');summary.className='study-cluster-description-toggle';region.className='study-cluster-tags';details.append(summary,region);}
 const before=JSON.stringify(h.graph);h.api.controller.setListSettings('clusters',{filters:{tag:'tag:second'}});
 const chips=h.cards[0].card.querySelectorAll('.study-cluster-tag'),matched=chips.find(chip=>chip.title==='Matches active list tag filter');assert(matched);assert.equal(matched.textContent,'✓Second');assert.equal(h.cards[0].card.hidden,false);assert.equal(h.cards[1].card.hidden,true);assert.deepEqual(selected,['Map tag']);assert.equal(JSON.stringify(h.graph),before);
 h.api.controller.resetFilters('clusters');h.api.sync();assert.equal(h.cards[0].card.querySelectorAll('.study-cluster-tag').some(chip=>chip.title==='Matches active list tag filter'),false);
});

test('switching to the embedded article finder closes a popup anchored to the hidden cluster search',async()=>{
 const h=navigation(true);await Promise.resolve();h.api.selectTab('clusters');const controls=h.doc.getElementById('studyLibraryClusters').querySelector('.study-list-controls'),popup=h.doc.getElementById('studyListOptions-clusters');controls.children[0].dispatch('click');assert.equal(popup.hidden,false);
 assert.equal(h.api.openSearch(),true);assert.equal(popup.hidden,true);assert.equal(h.doc.getElementById('studyClusterBrowse').hidden,true);
});
