import test from 'node:test';
import assert from 'node:assert/strict';
import {arrangeClusterCards} from '../public/conservative-atlas/study-navigation.js';

class Element {
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.events={};this.className='';this.textContent='';this.open=false;this.classList={add:value=>{this.className+=' '+value;}};}
 append(...items){for(const item of items){if(item.parentElement)item.parentElement.children=item.parentElement.children.filter(node=>node!==item);item.parentElement=this;this.children.push(item);}}
 replaceChildren(...items){for(const child of this.children)child.parentElement=null;this.children=[];this.append(...items);}
 insertBefore(item,before){const parent=item.parentElement;if(parent)parent.children=parent.children.filter(node=>node!==item);item.parentElement=this;this.children.splice(this.children.indexOf(before),0,item);}
 matches(selector){return selector.startsWith('.')?this.className.split(/\s+/).includes(selector.slice(1)):this.tagName===selector.toUpperCase();}
 querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;}
 setAttribute(name,value){this.attributes[name]=value;}
 addEventListener(name,handler){this.events[name]=handler;}
 toggle(open){this.open=open;this.events.toggle?.();}
}
const make=(tag,className='',text='')=>Object.assign(new Element(tag),{className,textContent:text});
function fixture({graph={nodes:[]},supported=true}={}){
 const overview=make('section'),card=make('div','important-cluster-card'),button=make('button','cluster-button'),star=make('button','importance-star'),starHost=make('span','importance-control'),count=make('strong','','25 works'),rating=make('small','cluster-reliability-badge','Not checked');button.dataset.cluster='5';button.append(make('span','','C5 · Leadership'),count,rating);starHost.append(star);card.append(button,starHost);overview.append(card);
 const reads=[],selected=[];let current=graph;
 const win={atlasSharedCanvas:{graph:()=>current,selectSource:id=>selected.push(id)},ATLAS_PROJECT_NAMES:{supported:()=>supported,mount(parent,g,id,inspect){reads.push({graph:g,id,inspect});parent.append(make('p','','Saved summary'));return true;}}},doc={createElement:tag=>new Element(tag)};
 return {overview,card,button,star,count,rating,reads,selected,graph,win,doc,arrange:(options={})=>arrangeClusterCards(graph,overview,{win,doc,...options}),setCurrent:value=>{current=value;}};
}

test('real name and star controls stay separate, and count joins validation in the card footer',()=>{
 const h=fixture();let picked=0,starred=0;h.button.onclick=()=>picked++;h.star.onclick=()=>starred++;h.arrange();h.arrange();
 const footer=h.card.querySelector('.study-cluster-footer'),details=h.card.querySelector('.study-cluster-description');
 assert.equal(h.card.querySelectorAll('.study-cluster-description').length,1);assert.equal(h.button.parentElement,h.card);assert.equal(h.star.closest('.important-cluster-card'),h.card);assert.equal(h.star.closest('.cluster-button'),null);
 assert.deepEqual(footer.children,[h.rating,h.count]);assert.equal(details.parentElement,h.card);assert.equal(h.button.querySelector('strong'),null);assert.equal(h.button.querySelector('details'),null);
 h.star.onclick();assert.equal(starred,1);assert.equal(picked,0);h.button.onclick();assert.equal(picked,1);assert.deepEqual(h.reads,[],'collapsed cards do not mount descriptions');
});

test('descriptions mount lazily, retain disclosure state across rerenders and isolate other maps',()=>{
 const h=fixture();h.arrange();const details=h.card.querySelector('.study-cluster-description');details.toggle(true);details.toggle(true);assert.equal(h.reads.length,1);assert.equal(h.reads[0].graph,h.graph);assert.equal(h.reads[0].id,'5');assert.deepEqual(h.selected,[]);
 h.reads[0].inspect('W1');assert.deepEqual(h.selected,['W1']);
 const refreshed=fixture({graph:h.graph});refreshed.arrange();assert.equal(refreshed.card.querySelector('.study-cluster-description').open,true);assert.equal(refreshed.reads.length,1);
 refreshed.card.querySelector('.study-cluster-description').toggle(false);const collapsed=fixture({graph:h.graph});collapsed.arrange();assert.equal(collapsed.card.querySelector('.study-cluster-description').open,false);assert.deepEqual(collapsed.reads,[]);
 const another=fixture();another.arrange();assert.equal(another.card.querySelector('.study-cluster-description').open,false);
});

test('stale card toggles and evidence clicks cannot affect a newly selected graph',()=>{
 const h=fixture();h.arrange();const details=h.card.querySelector('.study-cluster-description');h.setCurrent({});details.toggle(true);assert.deepEqual(h.reads,[]);
 h.setCurrent(h.graph);details.toggle(true);assert.equal(h.reads.length,1);h.setCurrent({});h.reads[0].inspect('W2');assert.deepEqual(h.selected,[]);
});

test('standalone cards read saved text or show the missing-description state without starting inference',()=>{
 for(const saved of [null,{status:'limited-evidence',summary:{text:'Saved evidence-grounded text'}}]){
  const h=fixture({graph:{nodes:[],themeDescriptions:saved?{'5':{generated:saved}}:{}},supported:false});h.arrange();h.card.querySelector('.study-cluster-description').toggle(true);const body=h.card.querySelector('.study-cluster-description-body');assert.deepEqual(h.reads,[]);
  assert.equal(body.children.at(-1).textContent,saved?saved.summary.text:'No description has been saved for this cluster yet.');if(saved)assert.match(body.children[0].textContent,/provisional/);
 }
});

test('all saved tags are shown and search/filter highlights update without remounting an open summary',()=>{
 const h=fixture(),tags=['Leadership','Coaching','Third searchable tag','Other tag'];let filter=['OTHER TAG'];h.win.ATLAS_CLUSTER_TAGS={tags:()=>tags,capture:()=>({tags:filter})};h.arrange({query:'SEARCHABLE'});
 const details=h.card.querySelector('.study-cluster-description');details.toggle(true);const body=h.card.querySelector('.study-cluster-description-body'),summary=body.children[0];
 const chips=()=>h.card.querySelectorAll('.study-cluster-tag');assert.equal(chips().length,4);assert.equal(chips()[2].querySelector('mark').textContent,'Third searchable tag');assert.match(chips()[3].attributes['aria-label'],/active tag filter/);assert.equal(chips()[3].querySelector('.study-cluster-tag-check').textContent,'✓');assert.match(h.card.querySelector('.study-tag-match-hint').textContent,/2 matching tags/);
 filter=[];h.arrange({query:''});assert.equal(details.open,true);assert.equal(h.reads.length,1);assert.equal(body.children[0],summary);assert.equal(h.card.querySelectorAll('mark').length,0);assert.equal(h.card.querySelector('.study-tag-match-hint'),null);assert.equal(h.card.querySelector('.study-cluster-tag-check'),null);
});

test('missing tags hide the tag block without inventing names; tag highlights never alter the official name',()=>{
 const h=fixture();h.arrange({query:'anything'});assert.equal(h.card.querySelector('.study-cluster-tags').hidden,true);
 h.win.ATLAS_CLUSTER_TAGS={tags:()=>['<img src=x onerror=alert(1)>'],capture:()=>null};h.arrange({query:'ONERROR'});const mark=h.card.querySelector('mark');assert.equal(mark.textContent,'<img src=x onerror=alert(1)>');assert.equal(mark.children.length,0);assert.equal(h.button.querySelector('span').textContent,'C5 · Leadership');
});
