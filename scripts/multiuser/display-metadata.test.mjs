import test from 'node:test';
import assert from 'node:assert/strict';
import {digest} from './core.mjs';
import {once} from 'node:events';
import {createMultiuserServer} from './http.mjs';
import {buildDisplayMetadata,applyDisplayMetadata,readDisplayMetadata,saveDisplayMetadata} from './display-metadata.mjs';

const fixture=()=>({id:'finding',project_id:'project',view_state:{snapshot:{graph:{nodes:[{id:'W1',label:'W1',year:null,cluster:1},{id:'https://openalex.org/W2',label:'W2',cluster:2},{id:'W3',label:'Retained title',title:'Retained title',cluster:2}],links:[{source:'W1',target:'https://openalex.org/W2',strength:.4}]},state:{}}}});
const page=()=>({provider:'openalex',endpoint:'https://api.openalex.org/works',ids:['W1','W2'],retrievedAt:'2026-10-31T10:00:00Z',responseJson:JSON.stringify({meta:{count:2},results:[{id:'https://openalex.org/W1',display_name:'Recovered title',publication_year:1999,doi:'https://doi.org/10.123/a',authorships:[{author:{display_name:'An Author'}}]},{id:'https://openalex.org/W99',display_name:'Merged work not admitted'}]})});
test('exact provider metadata stays separate from every retained graph and source field',()=>{
 const analysis=fixture(),before=digest(analysis),snapshot=analysis.view_state.snapshot,packet=buildDisplayMetadata(analysis,[page()]),view=applyDisplayMetadata(analysis,snapshot,packet);
 assert.equal(digest(analysis),before);assert.strictEqual(view.graph,snapshot.graph);assert.deepEqual(view.graph,snapshot.graph);assert.equal(view.displayMetadata.records.length,1);assert.equal(view.displayMetadata.records[0].title,'Recovered title');assert.deepEqual(packet.unresolvedIds,['W2']);assert.deepEqual(packet.unmatchedProviderIds,['https://openalex.org/W99']);assert.equal(view.displayMetadata.records[0].authors,'An Author');assert(!('pages' in view.displayMetadata));assert(!JSON.stringify(view.displayMetadata).includes('Merged work not admitted'));
});
test('annotations reject different project, finding, payload or forged titles',()=>{
 const analysis=fixture(),packet=buildDisplayMetadata(analysis,[page()]);
 for(const change of [{projectId:'other'},{findingId:'other'},{findingPayloadChecksum:'other'},{records:[{id:'W1',title:'Fabrication'}]}])assert.throws(()=>applyDisplayMetadata(analysis,analysis.view_state.snapshot,{...packet,...change}),{status:409});
 analysis.view_state.snapshot.graph.nodes[0].cluster=9;assert.throws(()=>applyDisplayMetadata(analysis,analysis.view_state.snapshot,packet),{status:409});
});
test('provider pages require a complete unique exact-ID plan and bounded complete responses',()=>{
 const analysis=fixture();for(const ids of [['W1'],['W1','W1'],['W1','W3'],['https://openalex.org/W1','W2']])assert.throws(()=>buildDisplayMetadata(analysis,[{...page(),ids}]));
 assert.throws(()=>buildDisplayMetadata(analysis,[{...page(),responseJson:JSON.stringify({meta:{count:101},results:[]})}]),/incomplete/);
 assert.throws(()=>buildDisplayMetadata(analysis,[{...page(),responseJson:JSON.stringify({results:[{id:'W1',display_name:'A'},{id:'W1',display_name:'B'}]})}]),/Duplicate/);
 assert.throws(()=>buildDisplayMetadata(analysis,[{...page(),endpoint:'https://untrusted.invalid'}]));
});
test('read is project scoped, optional, hash verified and reauthorized after artifact I/O',async()=>{
 const analysis=fixture(),snapshot=analysis.view_state.snapshot,packet=buildDisplayMetadata(analysis,[page()]);let authorized=true,calls=0;
 const store={gate:async(user,project)=>{assert.equal(project,'project');calls++;if(!authorized)throw Error('revoked');},tx:async(write,fn)=>fn({run:async(query,args)=>{assert.equal(args.scope,'project:project');assert.equal(args.binding,digest(analysis));return {records:[{get:()=>digest(packet)}]};}})};
 const files={get:async checksum=>{assert.equal(checksum,digest(packet));return packet;}};
 assert.equal((await readDisplayMetadata(store,files,'user',analysis,snapshot)).displayMetadata.records.length,1);assert.equal(calls,2);
 files.get=async()=>{authorized=false;return packet;};await assert.rejects(readDisplayMetadata(store,files,'user',analysis,snapshot),/revoked/);
 authorized=true;store.tx=async()=>({records:[]});const empty=await readDisplayMetadata(store,files,'user',analysis,{...snapshot,displayMetadata:{findingId:'stale'}});assert.strictEqual(empty.graph,snapshot.graph);assert.equal(empty.displayMetadata,null);
});
test('admission is editor gated and checks the current session and frozen finding inside the write transaction',async()=>{
 const analysis=fixture(),packet=buildDisplayMetadata(analysis,[page()]);let current=analysis,writes=0,guarded=0,gates=0;
 const tx={run:async(query)=>query.includes('RETURN item.payload')?{records:[{get:()=>JSON.stringify(current)}]}:(writes++,{records:[]})};
 const store={gate:async(u,p,role)=>{assert.equal(role,'editor');gates++;},lock:async()=>{},tx:async(write,fn)=>{assert(write);return fn(tx);},registerArtifact:async(t,blob)=>{assert.equal(blob.scope,'project:project');assert.equal(blob.kind,'display-metadata');return 'artifact';}},files={put:async value=>({checksum:digest(value),bytes:100,storage:'filesystem'})},guard=async t=>{assert.strictEqual(t,tx);guarded++;};
 assert.equal((await saveDisplayMetadata(store,files,'owner',analysis,packet,guard)).recovered,1);assert.equal(writes,1);assert.equal(guarded,1);assert.equal(gates,2);
 current={...analysis,name:'changed'};await assert.rejects(saveDisplayMetadata(store,files,'owner',analysis,packet,guard),{status:409});assert.equal(writes,1);
 await assert.rejects(saveDisplayMetadata(store,files,'owner',analysis,packet),{status:401});
 await assert.rejects(saveDisplayMetadata(store,files,'owner',analysis,packet,async()=>{throw Error('session expired');}),/session expired/);assert.equal(writes,1);
});
test('snapshot HTTP presents metadata separately, keeps source bytes and graph exact, and denies outsiders',async()=>{
 const analysis=fixture();analysis.id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';const packet=buildDisplayMetadata(analysis,[page()]),before=digest(analysis);let allowed=true;
 const store={legacy:{get:async()=>analysis},gate:async()=>{if(!allowed)throw Object.assign(Error('Not found'),{status:404});},tx:async()=>({records:[{get:()=>digest(packet)}]})},files={get:async()=>packet},config={origin:'http://127.0.0.1:0',configured:true},authentication={handle:async()=>false,authenticate:async()=>({user:{id:'fixture-user'}})},server=createMultiuserServer({store,files,computations:{},config,authentication});
 server.listen(0,'127.0.0.1');await once(server,'listening');config.origin='http://127.0.0.1:'+server.address().port;
 try{
  const response=await fetch(config.origin+'/conservative-atlas/workspace-api/snapshots/'+analysis.id),body=await response.json();assert.equal(response.status,200);assert.deepEqual(body.analysis,analysis);assert.deepEqual(body.snapshot.graph,analysis.view_state.snapshot.graph);assert.equal(body.snapshot.displayMetadata.records[0].title,'Recovered title');assert(!body.snapshot.displayMetadata.pages);assert.equal(digest(analysis),before);
  allowed=false;const denied=await fetch(config.origin+'/conservative-atlas/workspace-api/snapshots/'+analysis.id);assert.equal(denied.status,404);assert(!(await denied.text()).includes('Recovered title'));
 }finally{await new Promise(resolve=>server.close(resolve));}
});
