import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const shell = fs.readFileSync('public/conservative-atlas/workspace-shell.js', 'utf8');

test('tool panels follow their own labels and remain usable at viewport edges or with a keyboard',()=>{
 const source=shell.match(/ function fitPanel\(\) \{([\s\S]*?)\n \}/)[0];
 function position({width=1280,height=900,left=320,bottom=230,offsetTop=0,offsetLeft=0,closed=false}={}){
  const styles={},summary={getBoundingClientRect:()=>({left,bottom})},toggle={closest:()=>closed?{open:false,querySelector:()=>summary}:null,getBoundingClientRect:()=>({left,bottom})};
  const ctx=vm.createContext({active:'search',entries:new Map([['search',{toggle}]]),panels:{style:{setProperty:(key,value)=>{styles[key]=parseFloat(value);}}},window:{visualViewport:{width,height,offsetTop,offsetLeft}},innerHeight:height,innerWidth:width});
  vm.runInContext(source+';fitPanel();',ctx);return styles;
 }
 const regular=position();assert.equal(regular['--panel-left'],320);assert.equal(regular['--panel-top'],238);
 for(const options of [{width:390,height:844,left:308,bottom:810},{width:390,height:300,left:308,bottom:450},{width:390,height:300,left:308,bottom:450,offsetTop:80,offsetLeft:20}]){
  const p=position(options);assert(p['--panel-height']>=240);assert(p['--panel-left']>=(options.offsetLeft||0)+12);assert(p['--panel-left']+p['--panel-width']<=(options.offsetLeft||0)+options.width-12);assert(p['--panel-top']>=(options.offsetTop||0)+12);assert(p['--panel-top']+p['--panel-height']<=(options.offsetTop||0)+options.height-12);
 }
 const tiny=position({width:300,height:180,bottom:170});assert.equal(tiny['--panel-height'],156);
 const grouped=position({closed:true,left:500,bottom:150});assert.equal(grouped['--panel-left'],500);assert.equal(grouped['--panel-top'],158);
});

test('the old search command opens the embedded article browser and keeps other floating tools separate',()=>{
 const source=shell.slice(shell.indexOf(' function show(id,'),shell.indexOf(' function fitPanel()'));
 let opened=0,focused=0;const entry=()=>({panel:{hidden:false,querySelector:()=>({focus(){}})},toggle:{setAttribute(){},focus(){}}}),entries=new Map([['search',entry()],['inspect',entry()]]),query={focus:()=>focused++};
 const context=vm.createContext({window:{ATLAS_LIBRARY:{searchEmbedded:true,openSearch:()=>{opened++;return true;}}},byId:()=>query,entries,surface:{dataset:{}},active:'inspect',fitPanel(){}});
 vm.runInContext(source+";show('search',true);",context);assert.equal(opened,1);assert.equal(focused,1);assert.equal(entries.get('inspect').panel.hidden,true);assert.equal(entries.get('search').panel.hidden,false);assert.equal(context.active,null);
});

test('validation menu delegates to existing actions without starting work during refresh', () => {
 assert(shell.includes("validation.id = 'validationMenu'"));
 for (const id of ['validationQuick', 'validationFull', 'validationSettings']) assert(shell.includes(id));
 const refresh = shell.match(/function refreshValidation\(\) \{([\s\S]*?)\n \}/)[1];
 assert(!refresh.includes('.click('));
 assert(refresh.includes('target.disabled || waiting'));
 assert(refresh.includes('concepts.validationSummary'));
 assert(shell.includes('target.click()'));
 assert(shell.includes("Stability is not proof of a correct theme."));
});

test('automatic cluster naming progress stays beside the map, outside collapsed help', () => {
 assert(shell.includes('p.cluster-help:not(#clusterHighlightStatus):not(#clusterNameProgress)'));
});

test('Clear search changes only the query, not analysis or selection', () => {
 const body = shell.match(/clearQuery\.onclick = \(\) => \{(.*?)\};/s)[1];
 const calls = [], query = {value: 'leadership', dispatchEvent: event => calls.push(event), focus: options => calls.push(options)};
 const clear = new Function('query', body);
 clear(query);
 assert.equal(query.value, '');
 assert.equal(calls[0].type, 'input');
 assert.equal(calls[0].bubbles, true);
 assert.deepEqual(calls[1], {preventScroll: true});
 assert(!body.includes('reset'));
});

test('revealing nested evidence opens every containing disclosure and its tool', () => {
 const body = shell.match(/reveal\(node\) \{(.*?)\},\s*placeCoupling/s)[1];
 const outer = {tagName: 'DETAILS', open: false}, inner = {tagName: 'DETAILS', open: false, parentElement: outer};
 const target = {tagName: 'BUTTON', parentElement: inner}, panelBody = {};
 outer.parentElement = panelBody;
 const calls = [], entries = new Map([['inspect', {body: panelBody, panel: {contains: node => node === target}}]]);
 new Function('node', 'entries', 'show', body)(target, entries, id => calls.push(id));
 assert.deepEqual(calls, ['inspect']);
 assert.equal(inner.open, true);
 assert.equal(outer.open, true);
});

test('menu cleanup retains the global reset handler and sensitive analysis containers', () => {
 assert(shell.includes("move(reset, resourceMenu)"));
 assert(shell.includes("previousReset?.call(byId('reset'), event)"));
 assert(shell.includes("move(document.querySelector('.analysis-switches'), networkSettings)"));
 assert(shell.includes("move(byId('autoCPMInfo'), methodNotes)"));
 assert(!shell.includes("move(byId('autoCPMReport')"));
 assert(!shell.includes("move(byId('cpmSlider')"));
});
