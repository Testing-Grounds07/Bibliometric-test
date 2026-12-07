import test from 'node:test';
import assert from 'node:assert/strict';
import {readLibraryProjects,libraryMapItems,libraryGraphMatches,createLibraryController} from '../public/conservative-atlas/study-navigation.js';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const detail=(id='p')=>({project:{id,name:'Project '+id},findings:[{id:'map-'+id,name:'Saved map',created_at:'2026-10-30'}],results:[]});
function fixture(options={}){
 let active={project:{id:'p',name:'Project p'},detail:detail(),graph:{_projectId:'p',_resultId:'result'},graphProjectId:'p',selection:null};const calls=[];
 const controller=createLibraryController({readState:()=>active,readProjects:async()=>[{id:'p',name:'Project p'},{id:'q',name:'Project q'}],openProject:async id=>{calls.push(['project',id]);active={...active,project:{id},detail:detail(id),graphProjectId:id};},openMap:async entry=>{calls.push(['map',entry.id]);return true;},...options});
 return {controller,calls,get state(){return active;},set state(value){active=value;}};
}

test('both project services use the existing read route without computation or mutation',async()=>{
 const calls=[],projects=[{id:'p',name:'My project'}];assert.deepEqual(await readLibraryProjects({api:async(...args)=>{calls.push(args);return {projects};}}),projects);assert.deepEqual(calls,[['/projects']]);
 assert.deepEqual(await readLibraryProjects(null,async(url,options)=>{assert.equal(url,'/conservative-atlas/workspace-api/projects');assert.equal(options.method,undefined);return {ok:true,json:async()=>({projects})};}),[{...projects[0],role:'personal'}]);assert.equal(projects[0].role,undefined);
 await assert.rejects(readLibraryProjects({api:async()=>({projects:[{id:'p'}]})}),/incomplete/);
 await assert.rejects(readLibraryProjects(null,async()=>({ok:false,json:async()=>({error:'Sign in required'})})),/Sign in required/);
});

test('Maps merges saved findings and analysis versions by recorded date, excluding supporting annotations',()=>{
 const source={findings:[{id:'old',name:'Historical map',created_at:'2020-01-01'},{id:'new',name:'New map',created_at:'2026-10-30'}],results:[{id:'analysis',method:'coupling',computedAt:Date.parse('2026-10-29')},{id:'description',operation:'research-interpretation',computedAt:Date.now()},{id:'tags',operation:'cluster-tags'},{id:'stars',operation:'research-highlights'},{id:'screen',operation:'research-screening'}]},before=JSON.stringify(source),items=libraryMapItems(source);
 assert.deepEqual(items.map(row=>[row.kind,row.id]),[['finding','new'],['result','analysis'],['finding','old']]);assert.equal(JSON.stringify(source),before);
});

test('clusters require the exact project, result, step, run and layer and cannot borrow a chart’s prior canvas',()=>{
 const state={project:{id:'p'},graphProjectId:'p',graph:{_resultId:'r',_studyView:{resultId:'r',step:'groups',run:1,layer:2}},selection:{resultId:'r',step:'groups',run:1,layer:2,view:'network'}};assert(libraryGraphMatches(state));
 for(const changed of [{project:{id:'q'}},{graphProjectId:'q'},{selection:{...state.selection,view:'table'}},{selection:{...state.selection,resultId:'other'}},{selection:{...state.selection,step:'another'}},{selection:{...state.selection,run:0}},{selection:{...state.selection,layer:0}}])assert.equal(libraryGraphMatches({...state,...changed}),false);
 assert.equal(libraryGraphMatches({...state,selection:null}),true,'historical native maps keep their original graph');
 assert.equal(libraryGraphMatches({...state,graph:{...state.graph,_studyView:{...state.graph._studyView,resultId:'another'}}}),false);
});

test('project and map choices use only the current inventory and existing exact openers',async()=>{
 const h=fixture();await h.controller.load();await assert.rejects(h.controller.chooseProject('unknown'),/current list/);await h.controller.chooseProject('q');assert.deepEqual(h.calls,[['project','q']]);assert.equal(h.controller.snapshot().tab,'maps');
 await assert.rejects(h.controller.chooseMap({kind:'finding',id:'map-p'}),/selected project/);await h.controller.chooseMap(h.controller.snapshot().maps[0]);assert.deepEqual(h.calls,[['project','q'],['map','map-q']]);assert.equal(h.controller.snapshot().tab,'clusters');
});

test('a stale project detail can never populate the new project’s Maps list',()=>{
 const h=fixture();h.state={...h.state,project:{id:'q'},detail:detail('p')};assert.deepEqual(h.controller.snapshot().maps,[]);assert.equal(h.controller.snapshot().detail,null);
});

test('out-of-order project inventory reads cannot overwrite the newest list',async()=>{
 const first=deferred(),second=deferred();let count=0;const h=fixture({readProjects:()=>++count===1?first.promise:second.promise});const old=h.controller.load(),latest=h.controller.load();second.resolve([{id:'current',name:'Current'}]);await latest;first.resolve([{id:'old',name:'Old'}]);await old;assert.equal(h.controller.snapshot().inventory[0].id,'current');
});

test('finishing an old map request cannot move tabs after a project switch or a newer tab choice',async()=>{
 for(const mode of ['project','tab']){const wait=deferred(),h=fixture({openMap:()=>wait.promise}),pending=h.controller.chooseMap(h.controller.snapshot().maps[0]);
  if(mode==='project')h.state={...h.state,project:{id:'q'},detail:detail('q'),graphProjectId:'q'};else h.controller.setTab('projects');
  wait.resolve(true);await pending;assert.equal(h.controller.snapshot().tab,mode==='tab'?'projects':'maps');assert.equal(h.controller.snapshot().busy,null);
 }
});

test('later map selection owns completion and failure preserves existing saved inventory',async()=>{
 const waits=[deferred(),deferred()];let index=0;const h=fixture({openMap:()=>waits[index++].promise});const first=h.controller.chooseMap(h.controller.snapshot().maps[0]),second=h.controller.chooseMap(h.controller.snapshot().maps[0]);waits[1].resolve(true);await second;waits[0].reject(Error('Old failure'));await first;assert.equal(h.controller.snapshot().tab,'clusters');assert.equal(h.controller.snapshot().error,'');
 const broken=fixture({openMap:async()=>{throw Error('Saved map unavailable');}});await broken.controller.chooseMap(broken.controller.snapshot().maps[0]);assert.match(broken.controller.snapshot().error,/unavailable/);assert.equal(broken.controller.snapshot().maps.length,1);assert.equal(broken.controller.snapshot().busy,null);
});

test('list preferences retain only known group and sort choices, without carrying filters across scopes',()=>{
 const written=[];const h=fixture({preferences:{read:kind=>kind==='clusters'?{group:'tag',sort:'name',filters:{important:'important'}}:{group:'invented',sort:'invented'},write:(...args)=>written.push(args)}});
 let settings=h.controller.snapshot().listSettings;assert.equal(settings.clusters.group,'tag');assert.equal(settings.clusters.sort,'name');assert.equal(settings.clusters.filters.important,'all');assert.equal(settings.maps.sort,'newest');
 h.controller.setListSettings('clusters',{filters:{important:'important'},group:'validation'});settings=h.controller.snapshot().listSettings;assert.equal(settings.clusters.filters.important,'important');assert.deepEqual(written.at(-1),['clusters',{group:'validation',sort:'name'}]);
 settings.clusters.filters.important='all';assert.equal(h.controller.snapshot().listSettings.clusters.filters.important,'important','snapshots cannot mutate preferences');
 h.controller.resetFilters('clusters');assert.equal(h.controller.snapshot().listSettings.clusters.filters.important,'all');assert.equal(h.controller.snapshot().listSettings.clusters.group,'validation');
 h.controller.setListSettings('clusters',{sort:'not real'});assert.equal(h.controller.snapshot().listSettings.clusters.sort,'name');
});
