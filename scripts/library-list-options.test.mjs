import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMethod,methodLabel,listOptions,defaultListSettings,presentLibraryRows,libraryRowDate} from '../public/conservative-atlas/library-list-options.js';

const flatten=groups=>groups.flatMap(group=>group.rows);
const ids=groups=>flatten(groups).map(row=>row.id);
const settings=(kind,values)=>({...defaultListSettings(kind),...values});
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);for(const child of Object.values(value))freeze(child);}return value;};

test('methods use explicit saved fields and aliases without inferring from titles or optimizers',()=>{
 for(const [item,expected] of [
  [{method:'co-citation'},'co_citation'],[{parameters:{method:'bibliographic_coupling'}},'bibliographic_coupling'],
  [{network:{method:'co_citation_hypergraph'}},'co_citation'],[{canvasKind:'semantic'},'text_similarity'],
  [{kind:'result',item:{method:'rpys'}},'rpys'],[{method:'unknown',item:{network:{method:'historiography'}}},'direct_citation'],
  [{name:'Co-citation map',algorithm:'Leiden'},'unspecified'],[{method:'constructor'},'unspecified'],[{method:'toString'},'unspecified'],
  [{method:'__proto__'},'unspecified'],[null,'unspecified']
 ])assert.equal(normalizeMethod(item),expected);
 assert.equal(methodLabel('unspecified'),'Method not recorded');
 assert.equal(methodLabel('invented'),'Method not recorded');
});

test('options and defaults are independent; dynamic method and tag choices preserve safe values',()=>{
 const first=listOptions('projects');first.sort[0].label='changed';first.filters[0].options.pop();
 assert.equal(listOptions('projects').sort[0].label,'Recently active');
 assert.equal(listOptions('projects').filters[0].options.length,5);
 const maps=listOptions('maps',[{item:{method:'coupling'}},{method:'bibliographic_coupling'},{name:'RPYS'}]);
 assert.deepEqual(maps.filters.find(x=>x.key==='method').options.map(x=>x.value),['all','bibliographic_coupling','unspecified']);
 const clusters=listOptions('clusters',[{tags:[' ALPHA  beta ','all','ＡＬＰＨＡ beta']},{tags:['Second','second']}]);
 assert.deepEqual(clusters.filters.find(x=>x.key==='tag').options,[{value:'all',label:'All'},{value:'tag:all',label:'all'},{value:'tag:alpha beta',label:'ALPHA beta'},{value:'tag:second',label:'Second'}]);
 assert.deepEqual(defaultListSettings('clusters'),{group:'none',sort:'largest',filters:{important:'all',description:'all',validation:'all',tag:'all'}});
 assert.throws(()=>listOptions('constructor'),/Choose Projects/);
});

test('project role filter never treats missing access as personal, and dates sort honestly',()=>{
 const rows=freeze([
  {id:'old',name:'Old',role:'personal',created_at:'2020-01-01'},
  {id:'unknown',name:'Unknown'},
  {id:'new',name:'New',role:'owner',createdAt:'2025-01-01',updatedAt:'2026-10-30T12:00:00Z'},
  {id:'bad',name:'Bad date',role:'viewer',updatedAt:'2026-02-30T12:00:00Z'},
  {id:'epoch',name:'Epoch',role:'editor',createdAt:0}
 ]);
 assert.deepEqual(ids(presentLibraryRows('projects',rows)),['new','old','epoch','bad','unknown']);
 assert.deepEqual(ids(presentLibraryRows('projects',rows,settings('projects',{filters:{role:'personal'}}))),['old']);
 const grouped=presentLibraryRows('projects',rows,settings('projects',{group:'role'}));
 assert.equal(grouped.at(-1).label,'Role not recorded');
 assert.deepEqual(grouped.at(-1).rows,[rows[1]]);
});

test('activity groups separate future and unknown dates and validate calendar dates',()=>{
 const now=Date.parse('2026-10-31T00:00:00Z');
 const rows=[{id:'recent',updatedAt:'2026-10-30'},{id:'month',updatedAt:'2026-10-10'},{id:'old',updatedAt:'2024-02-29'},{id:'future',updatedAt:'2026-11-01'},{id:'bad',updatedAt:'2025-02-29'},{id:'invalid',updatedAt:'2026-10-31T24:00:00Z'}];
 const grouped=presentLibraryRows('projects',rows,settings('projects',{group:'activity'}),{now});
 assert.deepEqual(grouped.map(x=>x.label),['Last 7 days','Last 30 days','Earlier','Future date','Date not recorded']);
 assert.deepEqual(grouped.at(-1).rows.map(x=>x.id),['bad','invalid']);
 assert.equal(libraryRowDate('maps',{createdAt:'2026-02-30'}),null);
 assert.equal(libraryRowDate('maps',{item:{createdAt:'2024-02-29'}}),Date.parse('2024-02-29'));
 assert.equal(libraryRowDate('maps',{createdAt:0}),0);
});

test('map filters combine type and explicit method; months and oldest sorts leave unknown dates last',()=>{
 const rows=freeze([
  {kind:'finding',id:'a',name:'A',item:{method:'cocitation',created_at:'2026-03-01'}},
  {kind:'result',id:'b',name:'B',item:{parameters:{method:'co_citation'},computedAt:'2025-11-01'}},
  {kind:'finding',id:'c',name:'C',item:{method:'coupling',createdAt:'2026-03-02'}},
  {kind:'finding',id:'d',name:'D',item:{method:'cocitation',createdAt:'not a date'}},
  {id:'e',name:'Co-citation',item:{createdAt:'2026-03-03'}}
 ]);
 assert.deepEqual(ids(presentLibraryRows('maps',rows,settings('maps',{sort:'oldest'}))),['b','a','c','e','d']);
 assert.deepEqual(ids(presentLibraryRows('maps',rows,settings('maps',{filters:{type:'finding',method:'co_citation'}}))),['a','d']);
 const groups=presentLibraryRows('maps',rows,settings('maps',{group:'month'}));
 assert.deepEqual(groups.map(x=>x.label),['March 2026','November 2025','Date not recorded']);
 assert.deepEqual(presentLibraryRows('maps',rows,settings('maps',{group:'month',sort:'oldest'})).map(x=>x.label),['November 2025','March 2026','Date not recorded']);
 assert.equal(presentLibraryRows('maps',rows,settings('maps',{group:'type'})).at(-1).label,'Item type not recorded');
 assert.equal(presentLibraryRows('maps',rows,settings('maps',{group:'method'})).at(-1).label,'Method not recorded');
});

test('cluster local filters intersect and tag matching includes every saved tag without substring matches',()=>{
 const rows=freeze([
  {id:1,name:'One',size:10,important:true,described:true,validation:'holding',tags:['First','Alpha beta']},
  {id:2,name:'Two',size:12,important:true,described:true,validation:{status:'changing'},tags:['Alpha']},
  {id:3,name:'Three',size:15,important:false,described:false,validation:'pending',tags:['alpha BETA']},
  {id:4,name:'Four',size:20,tags:['all']}
 ]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{filters:{important:'important',description:'available',validation:'checked',tag:'tag:alpha beta'}}))),[1]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{filters:{tag:'tag:alpha'}}))),[2]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{filters:{tag:'tag:all'}}))),[4]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{filters:{important:'unmarked',description:'missing'}}))),[3]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{filters:{validation:'not_checked'}}))),[4,3]);
 assert.deepEqual(presentLibraryRows('clusters',rows,settings('clusters',{filters:{tag:'tag:absent'}})),[]);
});

test('cluster grouping uses first official tag once, preserves unknowns and avoids reserved-key collisions',()=>{
 const rows=[{id:1,tags:['Unknown','Second'],validation:'sensitive'},{id:2,tags:['unknown'],validation:'checking'},{id:3,tags:[],validation:'unlinked'},{id:4,validation:'unknown'},{id:5,tags:['Other','Unknown'],validation:'holding'}];
 const groups=presentLibraryRows('clusters',rows,settings('clusters',{group:'tag'}));
 assert.deepEqual(groups.map(x=>x.label),['Other','Unknown','No saved tag','Tag not recorded']);
 assert.equal(flatten(groups).length,rows.length);
 assert.deepEqual(groups.find(x=>x.key==='tag:unknown').rows.map(x=>x.id),[1,2]);
 assert.deepEqual(presentLibraryRows('clusters',rows,settings('clusters',{group:'validation'})).map(x=>x.label),['Holds together','Sensitive','Check in progress','No completed check']);
});

test('sorting is deterministic, keeps original objects and DOM references, and never mutates source or settings',()=>{
 const dom={nodeType:1},rows=freeze([{id:10,name:'Same',size:0,node:dom},{id:2,name:'Same',size:0},{id:3,name:'Large',size:12},{id:4,name:'Unknown',size:'50'},{id:5,name:'Fraction',size:1.5}]);
 const chosen=freeze(settings('clusters',{sort:'smallest'}));
 const output=flatten(presentLibraryRows('clusters',rows,chosen));
 assert.deepEqual(output.map(x=>x.id),[2,10,3,5,4]);
 assert.equal(output[1],rows[0]);assert.equal(output[1].node,dom);
 assert.deepEqual(rows.map(x=>x.id),[10,2,3,4,5]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{sort:'id'}))),[2,3,4,5,10]);
 assert.deepEqual(ids(presentLibraryRows('clusters',[{id:1,name:'A'},{id:1,name:'A'}])).length,2);
});

test('invalid settings fall back safely, names normalize for sorting but original display text survives',()=>{
 const rows=[{id:1,name:'Ｂeta'},{id:2,name:' alpha '},{id:3,name:''}];
 assert.deepEqual(ids(presentLibraryRows('projects',rows,{group:'wrong',sort:'name',filters:{role:'administrator'}})),[2,1,3]);
 assert.equal(flatten(presentLibraryRows('projects',rows,{sort:'name'}))[0].name,' alpha ');
 assert.deepEqual(presentLibraryRows('maps',[],{sort:'oldest'}),[]);
 assert.throws(()=>presentLibraryRows('maps',{}),/array/);
});

test('cluster name ordering ignores only its own official numeric prefix, preserving exact display names',()=>{
 const rows=freeze([{id:1,name:'C1 · Zebra / Genome',size:3},{id:10,name:'C10 · apple / Biology',size:3},{id:2,name:'C2 · apple / Biology',size:3},{id:3,name:'C30 · Other cluster ID',size:3},{id:'text',name:'Ctext · Keep literal text',size:3}]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{sort:'name'}))),[2,10,3,'text',1]);
 assert.deepEqual(ids(presentLibraryRows('clusters',rows,settings('clusters',{sort:'id'}))),[1,2,3,10,'text']);
 assert.equal(rows[0].name,'C1 · Zebra / Genome');
});
