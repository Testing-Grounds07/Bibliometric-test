import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync('public/conservative-atlas/workspace-projects.js','utf8');
const code=source.slice(source.indexOf(' const api=async('),source.indexOf(" const projects=section('Project')"));
function client(fetch){return vm.runInNewContext(code+';api',{fetch,console:{warn(){}}});}
test('GET retries an interrupted JSON response and bypasses the browser cache',async()=>{
 let calls=0;const api=client(async(url,options)=>{calls++;assert.equal(options.cache,'no-store');assert.match(url,/^\/conservative-atlas\/workspace-api/);return {ok:true,json:async()=>{if(calls===1)throw Error('Interrupted');return {project:{id:'saved'}};}};});
 assert.equal((await api('/projects/saved')).project.id,'saved');assert.equal(calls,2);
});
test('GET stops after three incomplete responses',async()=>{
 let calls=0;const api=client(async()=>{calls++;return {ok:true,json:async()=>{throw Error('Interrupted');}};});
 await assert.rejects(api('/projects'),/incomplete response/);assert.equal(calls,3);
});
test('a mutation is not replayed after an uncertain response',async()=>{
 let calls=0;const api=client(async()=>{calls++;return {ok:true,json:async()=>{throw Error('Interrupted');}};});
 await assert.rejects(api('/snapshots','POST',{}),/incomplete response/);assert.equal(calls,1);
});
