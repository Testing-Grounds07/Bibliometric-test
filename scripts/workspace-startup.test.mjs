import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function startup(pathname='/conservative-atlas/',{study=false,styles=[],storage,timers}={}) {
 const listeners = new Map(), body = {dataset: {workspaceState:'loading'}}, message = {textContent:''}, retry = {hidden:true};
 if(study)body.dataset.workspaceInterface='study';
 const screen = {removed:false, remove() { this.removed = true; }};
 let reloads = 0;
 const window = {location: {pathname,origin:'https://mx5.io',href:'https://mx5.io'+pathname,reload() { reloads++; }}, addEventListener(name, handler) { listeners.set(name, handler); }, removeEventListener(name) { listeners.delete(name); }};
 if(storage)window.sessionStorage=storage;
 const document = {body,querySelectorAll:selector=>{assert.equal(selector,'link[data-workspace-required]');return styles;}, getElementById: id => ({workspaceStartup:screen, workspaceStartupMessage:message, workspaceStartupRetry:retry})[id]};
 class ErrorEvent {}
 vm.runInNewContext(fs.readFileSync('public/conservative-atlas/workspace-startup.js','utf8'), {window, document, ErrorEvent,URL,setTimeout:timers?.setTimeout,clearTimeout:timers?.clearTimeout});
 return {window, body, screen, message, retry, listeners, ErrorEvent, reloads: () => reloads,
  emit:(name,event)=>listeners.get(name)?.(event)};
}

test('the prepared workspace replaces the loading screen without waiting for background analyses', () => {
 const page = startup();
 assert.equal(page.body.dataset.workspaceState, 'loading');
 page.window.atlasWorkspaceStartup.complete();
 assert.equal(page.body.dataset.workspaceState, 'ready');
 assert.equal(page.screen.removed, true);
 assert.equal(page.listeners.has('error'), false);
});

test('a failed startup script keeps the old layout hidden and exposes a working retry', () => {
 const page = startup();
 page.listeners.get('error')({target: {tagName:'SCRIPT'}});
 assert.equal(page.body.dataset.workspaceState, 'error');
 assert.equal(page.screen.removed, false);
 assert.equal(page.retry.hidden, false);
 page.retry.onclick();
 assert.equal(page.reloads(), 1);
});

test('a failed required stylesheet never reveals the old shell even after all scripts and saved map finish',()=>{
 const page=startup('/bibliomap/projects/123/maps/456',{study:true,styles:[{sheet:{cssRules:[{}]}},{sheet:null}]});
 for(const step of ['legacy','study','route'])signal(page,step);
 assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);assert.match(page.message.textContent,/interface styles/);
 for(const step of ['legacy','study','route'])signal(page,step);assert.equal(page.screen.removed,false);page.retry.onclick();assert.equal(page.reloads(),1);
});

test('loaded required sheets preserve the original three startup gates',()=>{
 const page=startup('/bibliomap/projects/123/maps/456',{study:true,styles:[{sheet:{cssRules:[{}]}},{sheet:{cssRules:[{}]}}]});
 signal(page,'legacy');signal(page,'study');assert.equal(page.screen.removed,false);signal(page,'route');assert.equal(page.screen.removed,true);
});

for(const sheet of [{cssRules:[]},{get cssRules(){throw Error('Stylesheet unavailable');}}])test('empty or inaccessible core CSS cannot reveal the original layout',()=>{
 const page=startup('/bibliomap/',{study:true,styles:[{sheet}]});signal(page,'legacy');signal(page,'study');assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);
});

test('the initial HTML carries a self-contained loading and error mask before external styles',()=>{
 const html=fs.readFileSync('public/conservative-atlas/index.html','utf8'),critical=html.match(/<style id="workspaceStartupStyles">([\s\S]*?)<\/style>/);
 assert(critical);assert(html.indexOf(critical[0])<html.indexOf('<link rel="stylesheet"'));
 assert.match(critical[1],/visibility:hidden!important/);assert.match(critical[1],/\[data-workspace-state="loading"\]/);assert.match(critical[1],/\[data-workspace-state="error"\]/);assert.match(critical[1],/#workspaceStartup\{position:fixed;inset:0/);assert.match(critical[1],/background:#f6f8fc/);assert.match(critical[1],/prefers-reduced-motion:reduce/);
 const head=html.slice(0,html.indexOf('</head>'));for(const name of ['styles.css','workspace-shell.css','workspace-theme.css','study-workspace.css','study-navigation.css'])assert(head.split(/\r?\n/).some(line=>line.includes('href="'+name)&&line.includes('data-workspace-required')),name);
 assert.equal((html.match(/href="study-navigation\.css/g)||[]).length,1);assert.match(html,/<div class="workspace-startup-brand">BiblioMap<\/div>/);
});

test('unrelated resource errors do not interrupt startup', () => {
 const page = startup();
 page.listeners.get('error')({target: {tagName:'IMG'}});
 assert.equal(page.body.dataset.workspaceState, 'loading');
 assert.equal(page.retry.hidden, true);
});

test('blocked optional external scripts cannot prevent the saved workspace opening',()=>{
 const page=startup('/bibliomap/projects/123/maps/456',{study:true});
 page.emit('error',{target:{tagName:'SCRIPT',src:'https://static.cloudflareinsights.com/beacon.min.js/version'}});
 const extension=new page.ErrorEvent();extension.filename='chrome-extension://example/installHook.js';page.emit('error',extension);
 assert.equal(page.body.dataset.workspaceState,'loading');assert.equal(page.retry.hidden,true);
 for(const step of ['legacy','study','route'])signal(page,step);
 assert.equal(page.body.dataset.workspaceState,'ready');assert.equal(page.screen.removed,true);
});

test('an application script failure still keeps the workspace hidden',()=>{
 const page=startup('/bibliomap/',{study:true});page.emit('error',{target:{tagName:'SCRIPT',src:'https://mx5.io/bibliomap/app.js'}});
 assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.retry.hidden,false);signal(page,'legacy');signal(page,'study');assert.equal(page.screen.removed,false);
});

for(const before of [[],['legacy'],['legacy','route']])test('an opaque locationless Script error cannot latch startup after '+(before.join('+')||'no completion'),()=>{
 const page=startup('/bibliomap/projects/123/maps/456',{study:true});
 for(const step of before)signal(page,step);
 const opaque=new page.ErrorEvent();Object.assign(opaque,{message:'Script error.',filename:'',error:null,lineno:0,colno:0});page.emit('error',opaque);
 assert.equal(page.body.dataset.workspaceState,'loading');assert.equal(page.retry.hidden,true);
 for(const step of ['legacy','study','route'])signal(page,step);
 assert.equal(page.body.dataset.workspaceState,'ready');assert.equal(page.screen.removed,true);
});

for(const detail of [
 {filename:'https://mx5.io/bibliomap/study-workspace.js'},
 {error:new Error('Application evaluation failed')},
 {lineno:42},
 {colno:7},
 {message:'Unexpected token < in application data'}
])test('a startup runtime error with application evidence remains terminal: '+Object.keys(detail).join(','),()=>{
 const page=startup('/bibliomap/projects/123/maps/456',{study:true});
 const event=new page.ErrorEvent();Object.assign(event,{message:'Script error.',filename:'',error:null,lineno:0,colno:0},detail);page.emit('error',event);
 assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.retry.hidden,false);
 for(const step of ['legacy','study','route'])signal(page,step);
 assert.equal(page.screen.removed,false);assert.equal(page.body.dataset.workspaceState,'error');
});

test('a linked map hides the baseline until its saved view completes',()=>{
 const page=startup('/conservative-atlas/projects/123/maps/456');
 page.window.atlasWorkspaceStartup.complete();
 assert.equal(page.screen.removed,false);
 assert.equal(page.body.dataset.workspaceState,'loading');
 page.listeners.get('atlas:navigation-state')({detail:{phase:'completed'}});
 assert.equal(page.screen.removed,true);
 assert.equal(page.body.dataset.workspaceState,'ready');
});

test('a failed linked map keeps the unrelated baseline hidden and offers retry',()=>{
 const page=startup('/conservative-atlas/projects/123/maps/456');
 page.window.atlasWorkspaceStartup.complete();
 page.listeners.get('atlas:navigation-state')({detail:{phase:'failed'}});
 assert.equal(page.screen.removed,false);
 assert.equal(page.body.dataset.workspaceState,'error');
 assert.equal(page.retry.hidden,false);
 assert.match(page.message.textContent,/previous study has not been substituted/);
});

function signal(page,step){
 if(step==='legacy')page.window.atlasWorkspaceStartup.complete();
 else if(step==='study')page.window.atlasWorkspaceStartup.interfaceReady();
 else page.emit('atlas:navigation-state',{detail:{phase:'completed'}});
}
for(const order of [['legacy','study'],['study','legacy']])test('study startup waits for both shells: '+order.join(' → '),()=>{
 const page=startup('/conservative-atlas/',{study:true});signal(page,order[0]);assert.equal(page.body.dataset.workspaceState,'loading');assert.equal(page.screen.removed,false);signal(page,order[1]);assert.equal(page.body.dataset.workspaceState,'ready');assert.equal(page.screen.removed,true);
});
for(const order of [
 ['legacy','study','route'],['legacy','route','study'],['study','legacy','route'],
 ['study','route','legacy'],['route','legacy','study'],['route','study','legacy']
])test('linked study startup requires all three completion gates: '+order.join(' → '),()=>{
 const page=startup('/conservative-atlas/projects/123/maps/456',{study:true});
 for(const step of order.slice(0,2)){signal(page,step);assert.equal(page.body.dataset.workspaceState,'loading');assert.equal(page.screen.removed,false);assert.equal(page.listeners.has('error'),true);}
 signal(page,order[2]);assert.equal(page.body.dataset.workspaceState,'ready');assert.equal(page.screen.removed,true);assert.equal(page.listeners.has('error'),false);
});
for(const legacyFirst of [false,true])test('failed study import remains hidden with retry after late completion; legacy first='+legacyFirst,()=>{
 const page=startup('/conservative-atlas/',{study:true});if(legacyFirst)signal(page,'legacy');
 page.emit('error',{target:{tagName:'SCRIPT'}});assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);
 signal(page,'legacy');signal(page,'study');assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);page.retry.onclick();assert.equal(page.reloads(),1);
});
test('study evaluation error after linked route completion cannot reveal the old shell',()=>{
 const page=startup('/conservative-atlas/projects/123/maps/456',{study:true});signal(page,'route');signal(page,'legacy');page.emit('error',new page.ErrorEvent());signal(page,'study');assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);
});
test('linked route failure stays terminal when both shells and a late route signal finish',()=>{
 const page=startup('/conservative-atlas/projects/123/maps/456',{study:true});signal(page,'legacy');page.emit('atlas:navigation-state',{detail:{phase:'failed'}});signal(page,'study');signal(page,'route');assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);assert.match(page.message.textContent,/previous study has not been substituted/);
});
test('image failure is ignored while the study shell is still pending',()=>{
 const page=startup('/conservative-atlas/',{study:true});signal(page,'legacy');page.emit('error',{target:{tagName:'IMG'}});assert.equal(page.body.dataset.workspaceState,'loading');assert.equal(page.retry.hidden,true);signal(page,'study');assert.equal(page.body.dataset.workspaceState,'ready');
});
test('legacy linked route cannot reveal a canvas before its shell is complete',()=>{
 const page=startup('/conservative-atlas/projects/123/maps/456');signal(page,'route');assert.equal(page.screen.removed,false);assert.equal(page.body.dataset.workspaceState,'loading');signal(page,'legacy');assert.equal(page.screen.removed,true);
});
function interfaceTail(page,restoreInitialWorkspace){
 const source=fs.readFileSync('public/conservative-atlas/study-workspace.js','utf8'),start=source.lastIndexOf('await restoreInitialWorkspace();');assert(start>=0);
 return vm.runInNewContext('(async()=>{'+source.slice(start)+'})()',{window:page.window,restoreInitialWorkspace});
}
test('actual study module completion waits for initial restoration before revealing the interface',async()=>{
 const page=startup('/conservative-atlas/',{study:true});signal(page,'legacy');let release;const pending=interfaceTail(page,()=>new Promise(resolve=>release=resolve));assert.equal(page.screen.removed,false);assert.equal(page.body.dataset.workspaceState,'loading');release();await pending;assert.equal(page.screen.removed,true);assert.equal(page.body.dataset.workspaceState,'ready');
});
test('actual study module restoration failure never signals interface readiness',async()=>{
 const page=startup('/conservative-atlas/',{study:true});signal(page,'legacy');await assert.rejects(interfaceTail(page,async()=>{throw Error('Saved evidence unavailable');}),/Saved evidence unavailable/);assert.equal(page.screen.removed,false);assert.equal(page.body.dataset.workspaceState,'loading');page.emit('error',new page.ErrorEvent());assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.retry.hidden,false);
});

function recoveryFixture(){
 const values=new Map(),jobs=new Map();let serial=0;
 const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const timers={setTimeout:(callback,delay)=>{const id=++serial;jobs.set(id,{callback,delay});return id;},clearTimeout:id=>jobs.delete(id)};
 return{storage,timers,values,jobs,flush:()=>{const current=[...jobs.values()];jobs.clear();for(const job of current)job.callback();}};
}
const ownedScript=()=>({target:{tagName:'SCRIPT',src:'https://mx5.io/bibliomap/study-workspace.js'}});
test('startup resource recovery performs at most two reloads for the exact URL and never reveals an incomplete workspace',()=>{
 const fixture=recoveryFixture(),url='/bibliomap/projects/123/maps/456?view=one';
 for(let attempt=1;attempt<=3;attempt++){
  const page=startup(url,{study:true,...fixture});page.emit('error',ownedScript());page.emit('error',ownedScript());
  assert.equal(page.body.dataset.workspaceState,'error');assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);
  for(const step of ['legacy','study','route'])signal(page,step);assert.equal(page.screen.removed,false);
  assert.equal(fixture.jobs.size,attempt<=2?1:0);if(attempt<=2){assert.equal([...fixture.jobs.values()][0].delay,attempt===1?750:1750);assert.match(page.message.textContent,/Retrying startup/);}else assert.match(page.message.textContent,/Reload to try again/);
  fixture.flush();assert.equal(page.reloads(),attempt<=2?1:0);
 }
 const other=startup('/bibliomap/projects/123/maps/456?view=two',{...fixture});other.emit('error',ownedScript());assert.equal(fixture.jobs.size,1);
});
test('successful full readiness alone resets the exact URL recovery budget',()=>{
 const fixture=recoveryFixture(),url='/bibliomap/projects/123/maps/456';const failed=startup(url,{study:true,...fixture});failed.emit('error',ownedScript());fixture.flush();assert.equal(fixture.values.size,1);
 const page=startup(url,{study:true,...fixture});signal(page,'legacy');signal(page,'study');assert.equal(fixture.values.size,1);signal(page,'route');assert.equal(page.body.dataset.workspaceState,'ready');assert.equal(fixture.values.size,0);
 const next=startup(url,{study:true,...fixture});next.emit('error',ownedScript());assert.equal([...fixture.jobs.values()][0].delay,750);
});
test('runtime errors, known CSP/session expiry, integrity and route failure cancel scheduled resource recovery',()=>{
 for(const kind of ['runtime','csp','session','integrity','route']){
  const fixture=recoveryFixture(),page=startup('/bibliomap/projects/123/maps/456',{study:true,...fixture});page.emit('error',ownedScript());assert.equal(fixture.jobs.size,1);
  if(kind==='runtime'){const event=new page.ErrorEvent();event.message='Application execution failed';page.emit('error',event);}
  else if(kind==='csp')page.emit('securitypolicyviolation',{effectiveDirective:'script-src'});
  else if(kind==='session')page.emit('bibliomap:session-expired',{});
  else if(kind==='integrity'){const event=ownedScript();event.target.integrity='sha256-retained';page.emit('error',event);}
  else page.emit('atlas:navigation-state',{detail:{phase:'failed'}});
  assert.equal(fixture.jobs.size,0,kind);fixture.flush();assert.equal(page.reloads(),0);assert.equal(page.screen.removed,false);assert.equal(page.retry.hidden,false);
 }
});
test('no automatic recovery occurs after readiness, unavailable storage, integrity errors or unrelated resources',()=>{
 const fixture=recoveryFixture(),ready=startup('/bibliomap/',fixture);signal(ready,'legacy');ready.emit('error',ownedScript());assert.equal(fixture.jobs.size,0);assert.equal(ready.body.dataset.workspaceState,'ready');
 for(const storage of [undefined,{getItem(){throw Error('Storage denied');}},{getItem(){return'invalid';}}]){const page=startup('/bibliomap/',{storage,timers:fixture.timers});page.emit('error',ownedScript());assert.equal(fixture.jobs.size,0);assert.equal(page.retry.hidden,false);}
 const page=startup('/bibliomap/',fixture),integrity=ownedScript();integrity.target.integrity='sha256-pinned';page.emit('error',integrity);assert.equal(fixture.jobs.size,0);
 const external=startup('/bibliomap/',fixture);external.emit('error',{target:{tagName:'SCRIPT',src:'https://external.invalid/optional.js'}});assert.equal(fixture.jobs.size,0);assert.equal(external.body.dataset.workspaceState,'loading');
});
test('manual retry cancels scheduled reload and URL changes prevent a late automatic reload',()=>{
 const fixture=recoveryFixture(),page=startup('/bibliomap/',fixture);page.emit('error',ownedScript());page.retry.onclick();fixture.flush();assert.equal(page.reloads(),1);
 const next=startup('/bibliomap/',fixture);next.emit('error',ownedScript());next.window.location.href='https://mx5.io/bibliomap/projects/other';fixture.flush();assert.equal(next.reloads(),0);
});
