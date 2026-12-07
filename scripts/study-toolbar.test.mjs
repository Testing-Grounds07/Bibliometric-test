import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {installStudyToolbar} from '../public/conservative-atlas/study-toolbar.js';

class Element{
 constructor(tag,text='',className=''){this.tagName=tag.toUpperCase();this._text=text;this.className=className;this.children=[];this.attributes={};this.dataset={};this.events=new Map();this.hidden=false;this.classList={add:value=>{if(!this.className.split(/\s+/).includes(value))this.className+=' '+value;},contains:value=>this.className.split(/\s+/).includes(value)};}
 set textContent(value){this.replaceChildren();this._text=value;}get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
 append(...items){for(const item of items){if(item.parentElement)item.parentElement.children=item.parentElement.children.filter(child=>child!==item);item.parentElement=this;this.children.push(item);}}
 prepend(...items){this.append(...items);this.children=[...items,...this.children.filter(child=>!items.includes(child))];}
 replaceChildren(...items){for(const child of this.children)child.parentElement=null;this.children=[];this._text='';this.append(...items);}
 setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
 contains(node){return this===node||this.children.some(child=>child.contains(node));}
 matches(selector){if(selector.endsWith(':last-child'))return this.matches(selector.slice(0,-11))&&this.parentElement?.children.at(-1)===this;if(selector.startsWith('.'))return this.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector==='[hidden]')return this.hidden;if(selector.startsWith('[data-'))return selector.slice(6,-1).replace(/-([a-z])/g,(_m,c)=>c.toUpperCase()) in this.dataset;return this.tagName===selector.toUpperCase();}
 querySelectorAll(selector){const selectors=selector.split(',');const match=node=>selectors.some(value=>{const parts=value.trim().split(/\s+/),last=parts.pop();if(!node.matches(last))return false;let ancestor=node.parentElement;while(parts.length){const part=parts.pop();while(ancestor&&!ancestor.matches(part))ancestor=ancestor.parentElement;if(!ancestor)return false;ancestor=ancestor.parentElement;}return true;});return this.children.flatMap(child=>[...(match(child)?[child]:[]),...child.querySelectorAll(selector)]);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}closest(selector){return selector.split(',').some(part=>this.matches(part.trim()))?this:this.parentElement?.closest(selector)||null;}
 addEventListener(type,fn,capture=false){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push({fn,capture});}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}
 get isConnected(){return this.tagName==='BODY'||!!this.parentElement?.isConnected;}getClientRects(){return this.isConnected&&!this.closest('[hidden]')?[{}]:[];}focus(){this.focused=true;}
 get nextElementSibling(){const siblings=this.parentElement?.children||[];return siblings[siblings.indexOf(this)+1]||null;}
}
const shellSource=fs.readFileSync('public/conservative-atlas/workspace-shell.js','utf8');
function production(name){const lines=shellSource.split(/\r?\n/),start=lines.findIndex(line=>line.trimStart().startsWith('function '+name+'('));assert(start>=0);for(let end=start;end<lines.length;end++){const value=lines.slice(start,end+1).join('\n');try{new vm.Script(value);return value;}catch{}}throw Error(name);}
function fixture({projectControls=false}={}){
 const doc=new Element('body');doc.body=doc;doc.createElement=tag=>new Element(tag);doc.getElementById=id=>doc.querySelector('#'+id);
 const make=(tag,text='',className='')=>new Element(tag,text,className),controls=make('div','','workspace-controls'),buttons=make('div','','shell-panel-buttons'),toolbar=make('div','','map-toolbar'),viewSwitch=make('div','','view-switch'),oldExports=make('div','','export-actions'),panels=make('div'),oldMenu=make('div');controls.id='workspaceControls';controls.append(buttons,toolbar);toolbar.append(viewSwitch,oldExports);doc.append(controls,panels);
 const byId=id=>doc.getElementById(id),calls=[],anchors=new Map();
 const addTool=(id,label)=>{const toggle=make('button',label),panel=make('section'),heading=make('div','','shell-panel-heading'),body=make('div','','shell-panel-body'),close=make('button','Close');toggle.id='tool-'+id;panel.id=id+'Panel';heading.append(make('h2',label),close);panel.append(heading,body);buttons.append(toggle);panels.append(panel);toggle.onclick=()=>calls.push(['original',id]);return body;};
 const bodies={};for(const id of ['display','analysis','inspect','projects','research','versions','snapshots','methods'])bodies[id]=addTool(id,id);
 const nativeContext={create:make};vm.createContext(nativeContext);vm.runInContext(production('fieldGroup'),nativeContext);const fieldGroup=nativeContext.fieldGroup;
 oldExports.append(oldMenu);const appearance=fieldGroup(oldMenu,'Appearance','moreAppearance'),exports=fieldGroup(oldMenu,'Export','moreExport'),resources=fieldGroup(oldMenu,'Resources','moreResources');
 const control=(id,parent,tag='button')=>{const el=make(tag,id);el.id=id;el.onclick=()=>calls.push(['action',id]);parent.append(el);return el;};
 const networkSettings=fieldGroup(bodies.analysis,'Network settings','networkSettings'),networkHeading=networkSettings.parentElement.querySelector('h3');
 const addProjectControls=()=>{const group=make('section','','project-section'),label=make('label','Corpus filter'),input=make('select'),button=make('button','Recompute analysis');group.id='multiuserNetworkControls';group.hidden=true;input.disabled=true;button.disabled=true;button.onclick=()=>calls.push(['native-request']);label.append(input);group.append(label,button);bodies.analysis.prepend(group);return {group,label,input,button,handler:button.onclick};};
 const initialProjectControls=projectControls?addProjectControls():null;
 for(const id of ['viewNetwork','viewTable','view3D'])control(id,viewSwitch);for(const id of ['themeToggle','motionToggle'])control(id,appearance);for(const id of ['exportSvg','exportData'])control(id,exports);control('expandMap',oldExports);control('reliabilityButton',oldExports);control('reset',resources);for(const href of ['report.html','hypergraph-lab.html','hypergraph-3d-test.html']){const el=make('a',href);el.setAttribute('href',href);resources.append(el);}
 const validation=make('details'),summary=make('summary','Validation'),status=make('span','Not checked');validation.id='validationMenu';status.id='validationStatus';summary.append(status);validation.append(summary);buttons.append(validation);
 let available=false,currentGraph={id:'current-map'};const win={atlasSharedCanvas:{graph:()=>currentGraph}},shell={addTool,setPanelAnchor:(id,anchor,options)=>anchors.set(id,{anchor,...options}),show:id=>calls.push(['show',id]),refresh:()=>calls.push(['refresh'])};const original={viewSwitch,appearance,exports,resources,validation,status,expand:byId('expandMap'),reset:byId('reset'),exportButton:byId('exportData'),exportHandler:byId('exportData').onclick,reliability:byId('reliabilityButton'),reliabilityHandler:byId('reliabilityButton').onclick};
 const api=installStudyToolbar({shell,openTool:id=>calls.push(['tool',id]),showResults:()=>calls.push(['results']),readFiles:()=>available,openFiles:()=>calls.push(['files']),doc,win});
 return{doc,byId,controls,buttons,bodies,original,calls,anchors,api,win,networkSettings,networkHeading,addProjectControls,initialProjectControls,setGraph:value=>{currentGraph=value;},setFiles:value=>{available=value;},click(node){for(const {fn,capture}of doc.events.get('click')||[])if(capture)fn({target:node});node.onclick?.({target:node});for(const {fn,capture}of doc.events.get('click')||[])if(!capture)fn({target:node});}};
}
test('actual fieldGroup structure installs three menus and retains complete original nodes and handlers',()=>{
 const h=fixture();assert(h.api,'production fieldGroup IDs must resolve');assert(h.doc.classList.contains('study-toolbar-consolidated'));assert.equal(h.original.viewSwitch.parentElement.parentElement,h.bodies.display);assert.equal(h.original.appearance.parentElement.parentElement,h.bodies.display);assert.equal(h.original.exports.parentElement.parentElement,h.byId('exportsPanel').querySelector('.shell-panel-body'));assert.equal(h.original.validation.parentElement,h.bodies.analysis);assert.equal(h.original.status.parentElement,h.byId('tool-analysis'));assert.equal(h.byId('tool-inspect').hidden,true);assert.strictEqual(h.byId('exportData'),h.original.exportButton);assert.strictEqual(h.byId('exportData').onclick,h.original.exportHandler);assert.strictEqual(h.byId('reliabilityButton'),h.original.reliability);assert.strictEqual(h.original.reliability.onclick,h.original.reliabilityHandler);assert.equal(h.original.reliability.parentElement,h.bodies.analysis);h.click(h.original.reliability);assert(h.calls.some(call=>call[0]==='action'&&call[1]==='reliabilityButton'));h.click(h.byId('exportData'));assert(h.calls.some(call=>call[0]==='action'&&call[1]==='exportData'));
});
test('later history controls and coupling exports remain in the retained View and Export containers',()=>{
 const h=fixture(),history=new Element('div','Timeline','history-view-switch');h.original.viewSwitch.append(history);assert(h.bodies.display.contains(history));
 const late=new Element('button','Export coupling');late.className='shell-coupling-action';h.original.exports.append(late);assert(h.byId('exportsPanel').contains(late));h.api.sync();assert(h.byId('exportsPanel').contains(late));assert.equal(h.original.exports.querySelectorAll('.shell-coupling-action').length,1);
 h.doc.append(h.original.expand);h.api.placeExpand();assert.equal(h.original.expand.parentElement,h.original.viewSwitch.parentElement,'resize hook keeps Expand in View');
});

test('project settings sit below the original heading on startup and late arrival without changing handlers or guards',()=>{
 for(const initial of [true,false]){
  const h=fixture({projectControls:initial}),project=initial?h.initialProjectControls:h.addProjectControls(),heading=h.networkHeading;
  for(let i=0;i<3;i++)h.api.sync();
  assert.strictEqual(h.byId('networkSettingsHeading'),heading);assert.equal(heading.textContent,'Network settings');assert.equal(heading.nextElementSibling,h.networkSettings);
  assert.strictEqual(h.networkSettings.children[0],project.group);assert.equal(h.doc.querySelectorAll('#multiuserNetworkControls').length,1);assert.strictEqual(project.group.children[0],project.label);assert.strictEqual(project.label.children[0],project.input);assert.strictEqual(project.button.onclick,project.handler);
  assert.equal(project.group.hidden,true);assert.equal(project.input.disabled,true);assert.equal(project.button.disabled,true);assert(!h.calls.some(call=>call[0]==='native-request'));
  project.group.hidden=false;project.input.disabled=false;project.button.disabled=false;h.api.sync();assert.equal(project.group.hidden,false);assert.equal(project.input.disabled,false);h.click(project.button);assert.equal(h.calls.filter(call=>call[0]==='native-request').length,1);
 }
});

test('the styled check badge remains the exact live status node with its changing text and accessibility metadata',()=>{
 const h=fixture(),status=h.original.status;assert.strictEqual(h.byId('validationStatus'),status);assert(status.classList.contains('study-check-status'));assert.equal(status.textContent,'Not checked');
 status.textContent='Checking';status.setAttribute('title','Saved exact analysis check is running');status.setAttribute('aria-live','polite');h.api.sync();assert.strictEqual(h.byId('tool-analysis').children.at(-1),status);assert.equal(h.byId('tool-analysis').textContent,'Analysis toolsChecking');assert.equal(status.getAttribute('aria-live'),'polite');assert.equal(status.getAttribute('title'),'Saved exact analysis check is running');
});
test('actual coupling refresh replaces old exports, hides them outside coupling and honors the resize override',()=>{
 const h=fixture(),header=new Element('div');let coupling=true;const context={byId:id=>id==='evidence-settings'?header:h.byId(id),exportMenu:h.original.exports,resourceMenu:h.original.resources,move:(node,parent)=>parent.append(node),document:{body:{classList:{contains:()=>coupling}}}};
 const start=shellSource.indexOf("  const couplingHeader = byId('evidence-settings');"),end=shellSource.indexOf('  fitMenu();',start);assert(start>=0&&end>start);vm.createContext(context);const refresh=()=>vm.runInContext('(()=>{'+shellSource.slice(start,end)+'})()',context);
 const add=label=>{const item=new Element('button',label);item.dataset.workspaceGroup='export';header.append(item);return item;};const old=add('Old export');refresh();assert(h.original.exports.contains(old));const latest=add('Current export');refresh();assert.equal(old.isConnected,false);assert(h.original.exports.contains(latest));assert.equal(h.original.exports.querySelectorAll('.shell-coupling-action').length,1);coupling=false;refresh();assert.equal(latest.hidden,true);
 const resizeLine=shellSource.split(/\r?\n/).find(line=>line.includes('const placeExpand ='));assert(resizeLine);const resize=vm.createContext({window:h.win,compact:{matches:true},move:()=>assert.fail('legacy relocation must defer to toolbar'),byId:h.byId});vm.runInContext(resizeLine,resize);for(const compact of [true,false]){resize.compact.matches=compact;h.doc.append(h.original.expand);vm.runInContext('placeExpand()',resize);assert.equal(h.original.expand.parentElement,h.original.viewSwitch.parentElement);}
});
test('project and advanced utilities reuse originals through the dedicated page callbacks',()=>{
 const h=fixture();for(const id of ['research','versions','snapshots']){assert(h.bodies.projects.contains(h.byId('tool-'+id)));h.click(h.byId('tool-'+id));assert(h.calls.some(call=>call[0]==='tool'&&call[1]===id));}
 const page=new Element('section'),custom=new Element('button','Build an advanced analysis','study-advanced-link');h.doc.append(page);page.append(custom);const advanced=h.byId('tool-methods');h.api.mountAdvanced(page);assert(page.contains(advanced));assert(page.contains(custom));assert.equal(page.querySelectorAll('a').length,2);h.click(advanced);assert(h.calls.some(call=>call[0]==='tool'&&call[1]==='methods'));assert(h.bodies.projects.contains(h.byId('reset')));
});
test('files require a current saved result and reset keeps its original action before returning',()=>{
 const h=fixture(),files=h.byId('exportsPanel').querySelectorAll('button').find(el=>el.textContent==='Files & report');assert(files.disabled);files.onclick();assert(!h.calls.some(call=>call[0]==='files'));h.setFiles(true);h.api.sync();assert.equal(files.disabled,false);h.click(files);assert(h.calls.some(call=>call[0]==='files'));h.click(h.original.reset);assert.deepEqual(h.calls.slice(-2),[['action','reset'],['results']]);assert(h.byId('tool-display').focused);
});
test('contextual Details restores a connected invoker or falls back to the visible View button',()=>{
 const h=fixture(),cluster=new Element('button','C1','cluster-button');cluster.dataset.cluster='1';h.doc.append(cluster);h.click(cluster);assert(h.calls.some(call=>call[0]==='show'&&call[1]==='inspect'));const anchor=h.anchors.get('inspect');assert.equal(anchor.anchor,h.controls);assert(anchor.alignRight);anchor.returnFocus();assert(cluster.focused);cluster.remove();anchor.returnFocus();assert(h.byId('tool-display').focused);
});
test('keyboard selection replaces a prior invoker and resolves rebuilt nodes only on the same exact graph',()=>{
 const h=fixture(),prior=new Element('button','Unrelated action'),node=new Element('g');node.dataset.node='W1';h.doc.append(prior,node);h.click(prior);
 for(const {fn}of h.doc.events.get('keydown')||[])fn({key:'Enter',target:node});
 node.remove();const rebuilt=new Element('g');rebuilt.dataset.node='W1';h.doc.append(rebuilt);h.anchors.get('inspect').returnFocus();assert.equal(rebuilt.focused,true);assert.notEqual(prior.focused,true);
 rebuilt.focused=false;h.setGraph({id:'another-map'});h.anchors.get('inspect').returnFocus();assert.equal(h.byId('tool-display').focused,true);assert.equal(rebuilt.focused,false,'the same node ID on another map is not the original invoker');
});
test('Escape returns from a dedicated tool page without intercepting ordinary Results or outside controls',()=>{
 const source=fs.readFileSync('public/conservative-atlas/study-workspace.js','utf8'),line=source.split(/\r?\n/).find(value=>value.startsWith("document.addEventListener('keydown',event=>{if(event.key==='Escape'"));assert(line);let callback,tools=true;const calls=[],panel=new Element('section','','shell-panel'),inside=new Element('button'),outside=new Element('button');panel.append(inside);const context={document:{addEventListener:(_type,fn)=>{callback=fn;}},body:{classList:{contains:()=>tools}},go:(...args)=>calls.push(args)};vm.createContext(context);vm.runInContext(line,context);
 callback({key:'Escape',target:inside});assert.equal(calls.length,1);assert.equal(calls[0][0],'results');assert.equal(calls[0][1].focus,true);const content=new Element('main','','study-content'),returnButton=new Element('button','Return to result');content.append(returnButton);callback({key:'Escape',target:returnButton});assert.equal(calls.length,2,'the dedicated page header also returns, not only the panel body');tools=false;callback({key:'Escape',target:inside});tools=true;callback({key:'Enter',target:inside});callback({key:'Escape',target:outside});assert.equal(calls.length,2);
});

test('spacing controls act on the current bridge, sync per-map state and preserve errors without claiming success',()=>{
 const h=fixture(),select=h.byId('groupSpacing'),button=h.byId('rearrangeGroups'),status=h.byId('groupSpacingHelp');let enabled=true,preset='comfortable',mode='success';const requests=[];
 Object.assign(h.win.atlasSharedCanvas,{canArrangeGroups:()=>enabled,groupSpacing:()=>preset,setGroupSpacing:value=>{requests.push(value);if(mode==='error')throw Error('Invalid retained geometry');if(mode==='unavailable')return false;preset=value;return {spacing:value};}});
 h.api.sync();assert.equal(select.disabled,false);assert.equal(button.disabled,false);select.value='spacious';select.onchange();assert.equal(preset,'spacious');assert.match(status.textContent,/Groups rearranged/);h.click(button);assert.deepEqual(requests,['spacious','spacious']);
 preset='compact';h.setGraph({id:'next-map'});h.api.sync();assert.equal(select.value,'compact','sync reads the newly installed map rather than retaining a former preset');
 mode='error';select.value='spacious';select.onchange();assert.equal(select.value,'compact');assert.equal(status.textContent,'Invalid retained geometry');
 mode='unavailable';h.click(button);assert.match(status.textContent,/at least two groups/);enabled=false;h.api.sync();assert.equal(select.disabled,true);assert.equal(button.disabled,true);assert.equal(status.getAttribute('aria-live'),'polite');
});
