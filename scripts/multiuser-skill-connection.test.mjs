import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');
const grantUi=source.slice(source.indexOf(" const skillAccess=element('details')"),source.indexOf(" const sharing=element('details')"));
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
function fixture(role='editor'){
 const buttons=new Map(),downloads=[],blobs=[],calls=[],timeouts=[],messages=[];
 const element=(tag,text='')=>({tag,textContent:text,append(){},setAttribute(){},click(){downloads.push(this);},remove(){}});
 const context={project:{id:'project-a',name:'Private A',role},element,panel:element('section'),Map,JSON,Date,Error,Blob,
  api:async(path,method,input)=>{calls.push({path,method,input});return {id:'grant-'+calls.length,token:'private-token-'+calls.length,scopes:input?.scopes,expiresAt:12345};},
  action(parent,title,callback){const button={disabled:false,callback};buttons.set(title,button);return button;},
  location:{origin:'https://mx5.io'},URL:{createObjectURL(blob){blobs.push(blob);return 'blob:private-fixture';},revokeObjectURL(){}},
  document:{body:{append(){}},querySelectorAll:()=>[],getElementById:()=>({disabled:false})},setTimeout(callback){timeouts.push(callback);},message:value=>messages.push(value),
  packet:null,remote:{},sharing:{},nativeImport:{},controls:{querySelectorAll:()=>[]},window:{atlasSharedCanvas:{refreshAnalysisControls(){},graph:()=>null}}};
 vm.createContext(context);vm.runInContext(grantUi,context);
 const permissions=source.split(/\r?\n/).find(line=>line.trimStart().startsWith('function permissions()'));assert(permissions);vm.runInContext(permissions,context);
 return {context,buttons,downloads,blobs,calls,timeouts,messages,permissions:()=>vm.runInContext('permissions()',context),connect:()=>buttons.get('Download AI skill connection').callback(),disconnect:()=>buttons.get('Disconnect downloaded connection').callback(),status:()=>vm.runInContext('skillStatus.textContent',context)};
}
const normalize=value=>JSON.parse(JSON.stringify(value));
test('editor downloads one exact-project hour grant without leaking browser session credentials',async()=>{
 const h=fixture();await h.connect();assert.deepEqual(normalize(h.calls),[{path:'/projects/project-a/research/delegations',method:'POST',input:{scopes:['read','compute'],expiresInSeconds:3600}}]);
 const file=JSON.parse(await h.blobs[0].text());assert.deepEqual(file,{schema_version:'bnr.bibliomap-connection.v1',origin:'https://mx5.io',project_id:'project-a',project_name:'Private A',token:'private-token-1',grant_id:'grant-1',scopes:['read','compute'],expires_at:12345});
 assert.equal(h.downloads[0].download,'bibliomap-connection-project-a.json');assert.equal(h.timeouts.length,1);assert.match(h.status(),/Private A/);
});
test('viewer receives read-only grant and renewal revokes the previous token before issuing a replacement',async()=>{
 const h=fixture('viewer');await h.connect();await h.connect();
 assert.deepEqual(normalize(h.calls.map(call=>[call.method,call.path])),[['POST','/projects/project-a/research/delegations'],['DELETE','/projects/project-a/research/delegations/grant-1'],['POST','/projects/project-a/research/delegations']]);
 assert.deepEqual(normalize(h.calls[2].input.scopes),['read']);await h.disconnect();assert.equal(h.calls[3].path,'/projects/project-a/research/delegations/grant-3');
 await assert.rejects(h.disconnect(),/No connection/);
});
test('concurrent clicks cannot create duplicate grants and completion retains the captured project',async()=>{
 const h=fixture(),hold=deferred();h.context.api=async(path,method,input)=>{h.calls.push({path,method,input});return hold.promise;};
 const pending=h.connect();assert(h.buttons.get('Download AI skill connection').disabled);
 await assert.rejects(h.connect(),/Wait for/);await assert.rejects(h.disconnect(),/Wait for/);
 h.context.project={id:'project-b',name:'Private B',role:'viewer'};hold.resolve({id:'grant-a',token:'token-a',scopes:['read','compute'],expiresAt:12345});await pending;
 const file=JSON.parse(await h.blobs[0].text());assert.equal(file.project_id,'project-a');assert.equal(file.project_name,'Private A');assert.doesNotMatch(h.status(),/Connection downloaded/);
 assert(!h.buttons.get('Download AI skill connection').disabled);await assert.rejects(h.disconnect(),/No connection/);
 h.context.project={id:'project-a',name:'Private A',role:'editor'};h.context.api=async(path,method)=>h.calls.push({path,method});await h.disconnect();assert.equal(h.calls.at(-1).path,'/projects/project-a/research/delegations/grant-a');
});
test('failed revocation preserves the original revocable grant and restores controls',async()=>{
 const h=fixture();await h.connect();h.context.api=async()=>{throw Error('Temporary denial');};
 await assert.rejects(h.connect(),/Temporary denial/);assert.equal(h.blobs.length,1);assert(!h.buttons.get('Download AI skill connection').disabled);
 h.context.api=async(path,method)=>h.calls.push({path,method});await h.disconnect();assert.equal(h.calls.at(-1).path,'/projects/project-a/research/delegations/grant-1');
});

test('Disconnect is disabled until this tab owns a grant for the current project and after successful revoke',async()=>{
 const h=fixture(),disconnect=h.buttons.get('Disconnect downloaded connection');
 assert.equal(disconnect.disabled,true);h.permissions();assert.equal(disconnect.disabled,true);
 await h.connect();assert.equal(disconnect.disabled,false);
 h.context.project={id:'project-b',name:'Private B',role:'viewer'};h.permissions();assert.equal(disconnect.disabled,true);
 h.context.project={id:'project-a',name:'Private A',role:'editor'};h.permissions();assert.equal(disconnect.disabled,false);
 await h.disconnect();assert.equal(disconnect.disabled,true);h.permissions();assert.equal(disconnect.disabled,true);
 h.context.project=null;h.permissions();assert.equal(h.buttons.get('Download AI skill connection').disabled,true);assert.equal(disconnect.disabled,true);
});

test('permission refresh preserves busy guards and completion derives buttons from the newly selected project',async()=>{
 const h=fixture();await h.connect();h.context.project={id:'project-b',name:'Private B',role:'editor'};await h.connect();
 h.context.project={id:'project-a',name:'Private A',role:'editor'};h.permissions();
 const hold=deferred();h.context.api=()=>hold.promise;const pending=h.disconnect();
 h.context.project={id:'project-b',name:'Private B',role:'editor'};h.permissions();
 assert.equal(h.buttons.get('Download AI skill connection').disabled,true);assert.equal(h.buttons.get('Disconnect downloaded connection').disabled,true);
 hold.resolve({ok:true});await pending;assert.equal(h.buttons.get('Download AI skill connection').disabled,false);assert.equal(h.buttons.get('Disconnect downloaded connection').disabled,false);
 h.context.project={id:'project-a',name:'Private A',role:'editor'};h.permissions();assert.equal(h.buttons.get('Disconnect downloaded connection').disabled,true);
});
