import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createWorkspaceOriginPolicy} from './workspace-origin.mjs';

const current='https://chapters-basket-complicated-politics.trycloudflare.com';
test('one configured public origin is added without permitting other tunnel hosts',()=>{
 const allowed=createWorkspaceOriginPolicy(current);
 assert(allowed(current));assert(allowed(current+':443'));assert(allowed('https://limited-display-lauren-bee.trycloudflare.com'));
 for(const origin of ['https://unrelated.trycloudflare.com',current+':8443','http://chapters-basket-complicated-politics.trycloudflare.com',current+'.evil.example','https://evil.example'])assert.equal(allowed(origin),false,origin);
});
test('existing local development origins remain compatible without public configuration',()=>{
 const allowed=createWorkspaceOriginPolicy();for(const origin of ['http://localhost','http://localhost:8080','http://127.0.0.1:8094','https://localhost:8080','https://limited-display-lauren-bee.trycloudflare.com'])assert(allowed(origin),origin);
 assert.equal(allowed(current),false);
});
test('malformed or broad configured origins fail before service initialization',()=>{
 for(const origin of ['',null,[],{},'*','https://*.trycloudflare.com','http://remote.example','https://user:password@host.example','https://host.example/path','https://host.example/..','https://host.example?query=1','https://host.example#fragment',' https://host.example','https:\\host.example','https://host.example/\n'])assert.throws(()=>createWorkspaceOriginPolicy(origin),/WORKSPACE_PUBLIC_ORIGIN/);
 assert(createWorkspaceOriginPolicy(current+'/')(current));
});
test('malformed browser Origin headers deny rather than throwing',()=>{
 const allowed=createWorkspaceOriginPolicy(current);for(const origin of ['null',null,[],{},'https://user@localhost','file://localhost','http://localhost.evil.example','https://host.example/path','http:\\localhost','*'])assert.equal(allowed(origin),false);
});
test('the actual workspace handler accepts the configured origin and rejects an unrelated origin',async()=>{
 const source=readFileSync(new URL('./workspace-projects-service.mjs',import.meta.url),'utf8'),start=source.indexOf('export async function workspaceRequest('),end=source.indexOf('\nconst servicePort',start),saved=[];
 const context={URL,originAllowed:createWorkspaceOriginPolicy(current),PUBLIC_COLLABORATION_PATH:'/public-collaboration-metadata',fail:(message,status)=>{throw Object.assign(Error(message),{status});},body:async()=>({name:'Synthetic origin test'}),store:{create:async(kind,value)=>{saved.push({kind,value});return {id:'synthetic'};}}};vm.createContext(context);vm.runInContext(source.slice(start,end).replace('export async function','async function'),context);
 for(const [origin,status]of [[current,201],['https://unrelated.trycloudflare.com',403],['not a URL',403],[undefined,201]]){
  const response={writeHead(code){this.status=code;},end(value){this.value=JSON.parse(value);}};await context.workspaceRequest({method:'POST',url:'/projects',headers:origin?{origin}:{}},response);assert.equal(response.status,status,origin);
 }
 assert.equal(saved.length,2);
});
