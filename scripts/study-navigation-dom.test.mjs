import test from 'node:test';
import assert from 'node:assert/strict';
import {installStudyNavigation} from '../public/conservative-atlas/study-navigation.js';

class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.dataset={};this.events=new Map();this.className='';this.textContent='';this.hidden=false;this.classList={add:value=>{this.className+=' '+value;}};}
 append(...items){for(const item of items){if(item.parentElement)item.parentElement.children=item.parentElement.children.filter(child=>child!==item);item.parentElement=this;this.children.push(item);}}
 insertBefore(item,before){this.append(item);if(before){this.children.pop();this.children.splice(this.children.indexOf(before),0,item);}}
 replaceChildren(...items){for(const child of this.children)child.parentElement=null;this.children=[];this.append(...items);}
 setAttribute(key,value){this.attributes[key]=String(value);}
 getAttribute(key){return this.attributes[key]??null;}
 addEventListener(type,callback){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(callback);}
 matches(selector){return selector.startsWith('.')?this.className.split(/\s+/).includes(selector.slice(1)):selector.startsWith('#')?this.id===selector.slice(1):this.tagName===selector.toUpperCase();}
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;}
 focus(){this.focused=true;}
}
function fixture(withSearch=false){
 const root=new Element('body'),nav=new Element('aside'),overview=new Element('section');overview.id='clusterOverview';
 for(const id of ['all','1','2']){const button=new Element('button');button.className='cluster-button';button.dataset.cluster=id;button.textContent=id==='all'?'All clusters':'Cluster '+id;overview.append(button);}
 root.append(nav,overview);
 if(withSearch){const search=new Element('section'),heading=new Element('div'),body=new Element('div'),rail=new Element('aside'),query=new Element('input'),history=new Element('section'),find=new Element('button');search.id='searchPanel';heading.className='shell-panel-heading';body.className='shell-panel-body';rail.className='control-rail';query.id='query';history.id='historySearch';history.append(new Element('input'));find.id='tool-search';rail.append(query);body.append(rail,history);search.append(heading,body);root.append(search,find);}
 const document={body:root,createElement:tag=>new Element(tag),getElementById:id=>root.querySelector('#'+id)};
 const listeners=new Map(),win={addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(callback);}};
 const detail={project:{id:'p',name:'Project'},findings:[{id:'legacy-a',name:'Map A'},{id:'pinned-b',name:'Pinned B'}],results:[{id:'result-b',method:'rpys'},{id:'native-c',method:'cocitation'}]};
 let state={project:detail.project,detail,graph:{_projectId:'p',_legacyFindingId:'legacy-a'},graphProjectId:'p',selection:null,page:'results',networkAvailable:true};
 const api=installStudyNavigation({nav,readState:()=>state,readProjects:async()=>[{id:'p',name:'Project'}],openProject:async()=>{},openMap:async()=>{},showResults:()=>{},manage:()=>{},win,doc:document});
 return {api,overview,document,get state(){return state;},set state(value){state=value;},dispatch(type,detail){for(const callback of listeners.get(type)||[])callback({detail});},current(){return document.getElementById('studyLibraryMaps').querySelectorAll('.study-library-row').filter(row=>row.getAttribute('aria-current')==='true').map(row=>row.getAttribute('aria-label'));}};
}

test('actual rail marks the chart result current instead of its retained legacy canvas',()=>{
 const h=fixture();h.dispatch('atlas:map-opened',{projectId:'p',mapId:'legacy-a'});assert.deepEqual(h.current(),['Open saved map Map A']);
 h.state={...h.state,selection:{resultId:'result-b',step:'rpys',run:0,layer:0,view:'chart'}};h.api.sync();
 assert.deepEqual(h.current(),['Open analysis version rpys']);assert.equal(h.overview.hidden,true);
});

test('pinned typed finding uses its event analysis binding and remains the source while changing presentation',()=>{
 const h=fixture(),view={resultId:'result-b',step:'spectrum',run:1,layer:0,view:'chart'};
 h.dispatch('atlas:map-opened',{projectId:'p',mapId:'pinned-b',studyView:view});
 h.state={...h.state,selection:{...view}};h.api.sync();assert.deepEqual(h.current(),['Open saved map Pinned B']);
 h.state={...h.state,selection:{...view,view:'table'}};h.api.sync();assert.deepEqual(h.current(),['Open saved map Pinned B']);assert.equal(h.overview.hidden,true);
 for(const change of [{step:'another'},{run:2},{layer:1},{resultId:'native-c'}]){
  h.state={...h.state,selection:{...view,...change}};h.api.sync();assert.equal(h.current().includes('Open saved map Pinned B'),false,JSON.stringify(change));
 }
});

test('a network opened after a chart owns both its map row and its actual cluster list',()=>{
 const h=fixture();h.dispatch('atlas:map-opened',{projectId:'p',mapId:'legacy-a'});
 h.state={...h.state,selection:{resultId:'result-b',step:'rpys',run:0,view:'chart'}};h.api.sync();
 h.state={...h.state,selection:null,graph:{_projectId:'p',_resultId:'native-c'}};h.dispatch('atlas:native-result-opened',{projectId:'p',resultId:'native-c'});
 assert.deepEqual(h.current(),['Open analysis version cocitation']);assert.equal(h.overview.hidden,false);
 assert.equal(h.overview.parentElement.id,'studyLibraryClusters');
});

test('a separate history or legacy panel canvas cannot expose the previous cluster DOM',()=>{
 const h=fixture();h.state={...h.state,networkAvailable:false};h.api.selectTab('clusters');
 assert.equal(h.overview.hidden,true);assert.deepEqual(h.current(),[]);
});

test('moving actual cluster controls is idempotent and tabs keep accessible selected state',()=>{
 const h=fixture();for(let count=0;count<3;count++){h.api.placeClusters(h.overview);h.api.sync();}
 assert.equal(h.document.getElementById('studyLibraryClusters').children.filter(child=>child===h.overview).length,1);
 h.api.selectTab('clusters');for(const label of ['Projects','Maps','Clusters']){const tab=h.document.getElementById('studyLibraryTab'+label),panel=h.document.getElementById('studyLibrary'+label);assert.equal(tab.getAttribute('aria-selected'),String(label==='Clusters'));assert.equal(tab.tabIndex,label==='Clusters'?0:-1);assert.equal(panel.hidden,label!=='Clusters');}
});

test('Clusters owns the one original article finder and history controls; no duplicate query or hidden handlers',()=>{
 const h=fixture(true),panel=h.document.getElementById('searchPanel'),query=h.document.getElementById('query'),body=panel.querySelector('.shell-panel-body');
 assert(h.api.searchEmbedded);assert.equal(panel.parentElement.id,'studyArticleBrowse');assert.equal(h.document.getElementById('tool-search').hidden,true);assert.equal(query.closest('#searchPanel'),panel);assert.equal(h.document.getElementById('historySearch').parentElement,body);
 h.api.selectTab('clusters');assert.equal(h.document.getElementById('studyClusterBrowse').hidden,false);assert.equal(h.document.getElementById('studyArticleBrowse').hidden,true);
 assert.equal(h.api.openSearch(),true);assert.equal(h.document.getElementById('studyLibraryClusters').hidden,false);assert.equal(h.document.getElementById('studyArticleBrowse').hidden,false);assert.equal(h.document.getElementById('studyClusterBrowse').hidden,true);
 for(let i=0;i<3;i++)h.api.sync();assert.strictEqual(h.document.getElementById('query'),query);assert.equal(h.document.getElementById('studyLibraryClusters').querySelectorAll('#query').length,1);assert.equal(panel.hidden,false);
 const clusterButton=h.document.getElementById('studyLibraryClusters').querySelectorAll('.study-library-browse-button').find(b=>b.textContent==='Clusters');for(const callback of clusterButton.events.get('click'))callback();assert.equal(h.document.getElementById('studyClusterBrowse').hidden,false);
});

test('article browsing cannot reveal a chart or another project’s retained canvas, and new maps reset the browse mode',()=>{
 const h=fixture(true);h.api.openSearch();
 h.state={...h.state,selection:{resultId:'chart',step:'spectrum',view:'chart'}};h.api.sync();assert.equal(h.document.getElementById('studyArticleBrowse').hidden,true);assert.equal(h.api.openSearch(),false);
 h.state={...h.state,selection:null,graphProjectId:'other'};h.api.sync();assert.equal(h.api.searchCurrent(),false);assert.equal(h.api.openSearch(),false);
 h.state={...h.state,graphProjectId:'p',graph:{_projectId:'p',_legacyFindingId:'new-map'}};h.api.sync();assert.equal(h.document.getElementById('studyArticleBrowse').hidden,true);assert.equal(h.document.getElementById('studyClusterBrowse').hidden,false);assert.equal(h.api.openSearch(),true);
 h.dispatch('atlas:project-opening',{projectId:'next'});assert.equal(h.api.searchCurrent(),false);assert.equal(h.document.getElementById('studyArticleBrowse').hidden,true);h.dispatch('atlas:project-open-failed',{});assert.equal(h.api.openSearch(),true);
});

test('personal same-project report refresh restores browsing after its alternate completion event',()=>{
 const h=fixture(true);assert.equal(h.api.openSearch(),true);
 h.dispatch('atlas:project-opening',{projectId:'p'});assert.equal(h.api.searchCurrent(),false);assert.equal(h.document.getElementById('studyArticleBrowse').hidden,true);
 h.dispatch('atlas:project-reports-ready',{projectId:'other'});assert.equal(h.api.searchCurrent(),false);
 h.dispatch('atlas:project-reports-ready',{projectId:'p'});assert.equal(h.api.openSearch(),true);assert.equal(h.document.getElementById('studyArticleBrowse').hidden,false);
});

test('exact current citation history retains its finder without exposing previous network clusters',()=>{
 const h=fixture(true),history=h.document.getElementById('historySearch');
 h.state={...h.state,graph:{_projectId:'p',_resultId:'history-result',historiography:{}},networkAvailable:false,historyActive:true};h.api.sync();
 assert.equal(h.api.searchCurrent(),true);assert.equal(h.api.openSearch(),true);assert.equal(h.document.getElementById('studyArticleBrowse').hidden,false);assert.equal(h.document.getElementById('studyClusterBrowse').hidden,true);assert.equal(h.overview.hidden,true);assert.strictEqual(h.document.getElementById('historySearch'),history);assert.strictEqual(history.closest('#searchPanel'),h.document.getElementById('searchPanel'));h.api.focusSearch();assert.equal(history.querySelector('input').focused,true);assert.notEqual(h.document.getElementById('query').focused,true);
 for(const change of [{graphProjectId:'another-project'},{selection:{resultId:'chart-result',step:'spectrum',view:'chart'}},{historyActive:false}]){h.state={...h.state,graphProjectId:'p',selection:null,historyActive:true,...change};h.api.sync();assert.equal(h.api.openSearch(),false,JSON.stringify(change));assert.equal(h.document.getElementById('studyArticleBrowse').hidden,true);}
});
