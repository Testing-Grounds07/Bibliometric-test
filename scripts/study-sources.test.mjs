import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {node,button,sourceRecordSummary,sourceRecords,sourceRecordDetails} from '../public/conservative-atlas/study-results.js';

class Element{
 constructor(tag='div'){this.tag=tag;this.childNodes=[];this.attributes={};this.listeners=new Map();this.open=false;this.disabled=false;this.value='';this.ownText='';}
 set textContent(value){this.ownText=String(value);this.childNodes=[];}
 get textContent(){return this.ownText+this.childNodes.map(child=>child.textContent).join('');}
 append(...nodes){this.childNodes.push(...nodes);}
 replaceChildren(...nodes){this.ownText='';this.childNodes=nodes;}
 setAttribute(key,value){this.attributes[key]=value;}
 addEventListener(name,handler){this.listeners.set(name,handler);}
 click(){return this.listeners.get('click')?.({});}
 showModal(){this.open=true;}
 close(){this.open=false;this.listeners.get('close')?.({});}
}
globalThis.document={createElement:tag=>new Element(tag)};
const all=(root,predicate)=>[...(predicate(root)?[root]:[]),...root.childNodes.flatMap(child=>all(child,predicate))];
const elements=(root,tag)=>all(root,element=>element.tag===tag);
const control=(root,label)=>all(root,element=>element.tag==='button'&&element.textContent===label)[0];
const source=readFileSync(new URL('../public/conservative-atlas/study-workspace.js',import.meta.url),'utf8');
function production(name){const lines=source.split(/\r?\n/),start=lines.findIndex(line=>line.startsWith('async function '+name+'('));for(let end=start;end<lines.length;end++){const candidate=lines.slice(start,end+1).join('\n');try{new vm.Script(candidate);return candidate;}catch{}}assert.fail('Missing '+name);}
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
function harness(api){
 const state={project:{id:'project-a'},generation:1,navigationGeneration:2},inspection=new Element(),inspector=new Element('dialog'),messages=[];
 const context={state,inspection,inspector,remote:{},client:{api},node,button,sourceRecords,sourceRecordDetails,
  context:()=>({project:state.project.id,generation:state.generation}),currentProject:()=>state.project,
  guard:ctx=>{if(ctx.project!==state.project.id||ctx.generation!==state.generation)throw Error('Project changed');},message:(...value)=>messages.push(value)};
 vm.createContext(context);vm.runInContext(production('readEvidence'),context);
 vm.runInContext(source.split(/\r?\n/).find(line=>line.startsWith("inspector.addEventListener('close'")),context);
 return {context,state,inspection,inspector,messages};
}

test('paper summaries preserve missing versus empty references and do not infer or combine raw observations',()=>{
 const raw={id:'W1',display_name:'Recorded title',publication_year:2020,type:'article',referenced_works:null,referenced_works_count:20,authorships:[{author:{display_name:'One'}},{raw_author_name:'Two'},{},{author:{display_name:'Four'}}],abstract_inverted_index:{untrusted:[1]}};
 const before=structuredClone(raw),summary=sourceRecordSummary(raw);
 assert.equal(summary.references,'Unknown');assert.equal(summary.authors,'One; Two; Name not recorded · +1 more');assert.equal(summary.year,'2020');
 assert.equal(sourceRecordSummary({...raw,referenced_works:[]}).references,'0');
 assert.equal(sourceRecordSummary({...raw,referenced_works:['W2','W2',null]}).references,'3');
 assert.equal(sourceRecordSummary({id:'W2',referenced_works_count:20}).references,'Unknown');
 assert.equal(sourceRecordSummary({references:[]}).references,'0');assert.equal(sourceRecordSummary({publication_date:'2020-01-01'}).year,'Unknown');assert.deepEqual(raw,before);
});

test('friendly title buttons bind the exact raw row even when identifiers repeat',()=>{
 const records=[{id:'W1',title:'First observation',referenced_works:[]},{id:'W1',title:'Second observation',referenced_works:null,abstract_inverted_index:{exact:[2]},authorships:[{author:{display_name:'Recorded author'}}]}],selected=[];
 const view=sourceRecords(records,record=>selected.push(record));
 assert.deepEqual(elements(view,'th').map(item=>item.textContent),['Paper','Year','Authors','Type','References','Identifier']);
 assert(!elements(view,'table')[0].textContent.includes('abstract_inverted_index'));
 control(view,'Second observation').click();assert.equal(selected[0],records[1]);
 const detail=sourceRecordDetails(selected[0]);assert.deepEqual(JSON.parse(elements(detail,'pre')[0].textContent),records[1]);
 assert(control(detail,'Download raw record'));
});

test('page filtering changes only displayed summaries and retains exact record details',()=>{
 const records=[{id:'W1',title:'First',referenced_works:[]},{id:'W2',title:'Second',referenced_works:null}],before=structuredClone(records),selected=[];
 const view=sourceRecords(records,record=>selected.push(record)),filter=elements(view,'input')[0];filter.value='second';filter.oninput();
 assert.equal(elements(view,'tbody')[0].childNodes.length,1);control(view,'Second').click();assert.equal(selected[0],records[1]);assert.deepEqual(records,before);
 assert(view.textContent.includes('1 of 2 papers shown on this page'));
});

test('the real evidence reader pages all51 sources and returns from exact raw detail without refetching',async()=>{
 const records=Array.from({length:51},(_,index)=>({id:'W'+index,display_name:'Paper '+index,referenced_works:index===50?null:[]})),calls=[];
 const h=harness(async path=>{calls.push(path);const offset=Number(new URL('https://fixture/'+path).searchParams.get('offset'));return {records:records.slice(offset,offset+50),offset,total:51,next_offset:offset===0?50:null};});
 await h.context.readEvidence('frozen-evidence');assert(h.inspector.open);assert(h.inspection.textContent.includes('1–50 of 51 stored papers'));assert.equal(elements(h.inspection,'tbody')[0].childNodes.length,50);
 assert(control(h.inspection,'Previous source page').disabled);await control(h.inspection,'Next source page').click();
 assert(h.inspection.textContent.includes('51–51 of 51 stored papers'));assert.equal(elements(h.inspection,'tbody')[0].childNodes.length,1);assert(control(h.inspection,'Next source page').disabled);
 control(h.inspection,'Paper 50').click();assert.deepEqual(JSON.parse(elements(h.inspection,'pre')[0].textContent),records[50]);
 control(h.inspection,'Back to source list').click();assert.equal(calls.length,2);assert(h.inspection.textContent.includes('51–51 of 51 stored papers'));
 await control(h.inspection,'Previous source page').click();assert(h.inspection.textContent.includes('1–50 of 51 stored papers'));
 assert.deepEqual(calls,['evidence/frozen-evidence?limit=50&offset=0','evidence/frozen-evidence?limit=50&offset=50','evidence/frozen-evidence?limit=50&offset=0']);
});

test('a source read finishing after navigation cannot reopen the inspector',async()=>{
 const held=deferred(),h=harness(()=>held.promise),pending=h.context.readEvidence('a');h.state.navigationGeneration++;held.resolve({records:[{id:'W1'}],offset:0,total:1,next_offset:null});await pending;
 assert.equal(h.inspector.open,false);assert.equal(h.inspection.childNodes.length,0);assert.deepEqual(h.messages,[]);
});

test('closing the inspector cancels a pending next-page presentation',async()=>{
 const held=deferred(),h=harness(async path=>path.endsWith('offset=0')?{records:Array.from({length:50},(_,i)=>({id:'W'+i})),offset:0,total:51,next_offset:50}:held.promise);
 await h.context.readEvidence('a');const pending=control(h.inspection,'Next source page').click();h.inspector.close();held.resolve({records:[{id:'W50'}],offset:50,total:51,next_offset:null});await pending;
 assert.equal(h.inspector.open,false);assert(h.inspection.textContent.includes('1–50 of 51 stored papers'));
});

for(const fails of [false,true])test('opening an exact raw record fences a pending page '+(fails?'failure':'success'),async()=>{
 const records=Array.from({length:50},(_,i)=>({id:'W'+i,title:'Paper '+i,referenced_works:[]})),held=deferred();
 const h=harness(async path=>path.endsWith('offset=0')?{records,offset:0,total:51,next_offset:50}:held.promise);
 await h.context.readEvidence('a');const pending=control(h.inspection,'Next source page').click();control(h.inspection,'Paper 7').click();
 const raw=elements(h.inspection,'pre')[0];assert.deepEqual(JSON.parse(raw.textContent),records[7]);
 if(fails)held.reject(Error('late page failure'));else held.resolve({records:[{id:'W50'}],offset:50,total:51,next_offset:null});await pending;
 assert.equal(elements(h.inspection,'pre')[0],raw);assert.deepEqual(JSON.parse(raw.textContent),records[7]);assert(!h.inspection.textContent.includes('late page failure'));assert.deepEqual(h.messages,[]);
 control(h.inspection,'Back to source list').click();assert(h.inspection.textContent.includes('1–50 of 51 stored papers'));
});

test('mismatched source-page offsets fail without presenting another slice',async()=>{
 const h=harness(async()=>({records:[{id:'W1'}],offset:50,total:51,next_offset:null}));await h.context.readEvidence('a');assert.equal(h.inspector.open,false);assert.match(h.messages[0][0],/incomplete/);
});

for(const records of [[],[{id:'W1'}]])test('a premature final source page cannot silently omit stored papers; rows='+records.length,async()=>{
 const h=harness(async()=>({records,offset:0,total:51,next_offset:null}));await h.context.readEvidence('a');assert.equal(h.inspector.open,false);assert.match(h.messages[0][0],/incomplete/);
});
