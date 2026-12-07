import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {SnapshotPartsCache,SNAPSHOT_PARTS_VERSION} from './snapshot-parts.mjs';
import {createMultiuserServer} from './http.mjs';

// Load the browser ES module without depending on the package's .js module type.
const clientSource=await readFile(new URL('../../public/conservative-atlas/snapshot-parts.js',import.meta.url),'utf8');
const {assembleSnapshotParts,loadSnapshotParts}=await import('data:text/javascript;base64,'+Buffer.from(clientSource).toString('base64'));
const findingId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222';
const binding={findingId,projectId},digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const payload=()=>({analysis:{id:findingId,project_id:projectId},legacy:true,snapshot:{graph:{nodes:[{id:'W1',cluster:1,x:3,y:8}],links:[]}},packet:{evidence:{articles:[{id:'W2',references:['W1'],abstract_inverted_index:{'café 🌊 leadership':[0]}}]}}});
function frozen(options={}){const cache=new SnapshotPartsCache({partBytes:17,...options}),value=payload(),manifest=cache.prepare(value,binding),input={findingId,token:manifest.token,sha256:manifest.sha256};return{cache,value,manifest,input,read:index=>cache.part(input,index)};}

test('bounded cache freezes complete UTF-8 JSON bytes and checks exact selection, hash and part index',()=>{
 const {cache,value,manifest,input,read}=frozen(),bytes=Buffer.concat(manifest.parts.map((_,i)=>Buffer.from(read(i).dataBase64,'base64')));
 assert.deepEqual(bytes,Buffer.from(JSON.stringify(value)));assert.equal(digest(bytes),manifest.sha256);assert.equal(bytes.length,manifest.totalBytes);assert.equal(cache.prepare(value,binding).token,manifest.token);
 value.packet.evidence.articles[0].references.push('W3');assert.equal(JSON.parse(bytes).packet.evidence.articles[0].references.length,1);
 for(const change of [{findingId:projectId},{sha256:'b'.repeat(64)}])assert.throws(()=>cache.part({...input,...change},0),{status:404});
 for(const index of [-1,.5,manifest.partCount,Number.MAX_SAFE_INTEGER])assert.throws(()=>cache.part(input,index),{status:422});
 assert.throws(()=>cache.binding({...input,token:'bad'}),{status:422});assert.throws(()=>cache.binding({...input,token:'a'.repeat(32)}),{status:410});
});
test('cache has hard entry, aggregate-byte, part-count and TTL bounds',()=>{
 let now=0;const cache=new SnapshotPartsCache({maxEntries:2,maxBytes:1200,partBytes:50,ttlMs:20,now:()=>now});
 const a=cache.prepare(payload(),binding),b=cache.prepare({...payload(),extra:1},binding);cache.binding({findingId,token:a.token,sha256:a.sha256});
 cache.prepare({...payload(),extra:2},binding);assert.equal(cache.entries.size,2);assert(cache.bytes<=1200);assert.throws(()=>cache.binding({findingId,token:b.token,sha256:b.sha256}),{status:410});
 now=20;assert.throws(()=>cache.binding({findingId,token:a.token,sha256:a.sha256}),{status:410});assert.equal(cache.bytes,0);
 assert.throws(()=>new SnapshotPartsCache({maxBytes:256*1024**2+1}),/bounded/);
 assert.throws(()=>new SnapshotPartsCache({maxBytes:3}).prepare(payload(),binding),{status:413});
 assert.throws(()=>new SnapshotPartsCache({partBytes:1}).prepare({text:'x'.repeat(513)},binding),{status:413});
});
test('browser assembles out-of-order parts with concurrency two and decodes multibyte boundaries only after full verification',async()=>{
 const {value,manifest,read}=frozen();let active=0,peak=0,progress=0;
 const actual=await assembleSnapshotParts(manifest,async index=>{active++;peak=Math.max(peak,active);await new Promise(resolve=>setTimeout(resolve,index%2?1:3));active--;return read(index);},{...binding,progress:done=>{progress=done;}});
 assert.deepEqual(actual,value);assert.equal(peak,2);assert.equal(progress,manifest.partCount);
});
test('browser rejects manifest identity/order/offset/size/hash/caps before requesting any parts',async()=>{
 const {manifest,read}=frozen();let calls=0;
 const changes=[{findingId:projectId},{projectId:findingId},{token:'invalid'},{sha256:'bad'},{totalBytes:256*1024**2+1},{partBytes:512*1024+1},{partCount:513},{parts:manifest.parts.slice(1)},{parts:manifest.parts.map((p,i)=>i? p:{...p,offset:1})}];
 for(const change of changes)await assert.rejects(assembleSnapshotParts({...manifest,...change},async index=>{calls++;return read(index);},binding),/manifest|order/);
 assert.equal(calls,0);
});
test('browser rejects corrupt bytes or metadata and aborts the other worker without further part requests',async()=>{
 for(const mutate of [part=>({...part,projectId:findingId}),part=>({...part,offset:1}),part=>({...part,dataBase64:'A'.repeat(part.dataBase64.length)}),part=>({...part,dataBase64:'?'.repeat(part.dataBase64.length)})]){
  const {manifest,read}=frozen();let calls=0,otherAborted=false;
  await assert.rejects(assembleSnapshotParts(manifest,async(index,{signal})=>{calls++;if(index===0)return mutate(read(index));return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>{otherAborted=true;reject(Object.assign(Error('cancelled'),{name:'AbortError'}));},{once:true});});},binding));
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,2);assert.equal(otherAborted,true);
 }
});
test('browser verifies complete checksum, valid UTF-8 JSON, and final finding/project binding',async()=>{
 const {manifest,read}=frozen();await assert.rejects(assembleSnapshotParts({...manifest,sha256:'a'.repeat(64)},async index=>({...read(index),payloadSha256:'a'.repeat(64)}),binding),/complete byte-count or SHA/);
 for(const bytes of [Buffer.from([0x7b,0x22,0x78,0x22,0x3a,0x22,0xff,0x22,0x7d]),Buffer.from('not json'),Buffer.from(JSON.stringify({analysis:{id:projectId,project_id:projectId}}))]){
  const hash=digest(bytes),m={...manifest,totalBytes:bytes.length,partBytes:bytes.length,partCount:1,sha256:hash,parts:[{index:0,offset:0,bytes:bytes.length,sha256:hash}]};
  await assert.rejects(assembleSnapshotParts(m,async()=>({schema_version:SNAPSHOT_PARTS_VERSION,...binding,token:m.token,payloadSha256:hash,totalBytes:bytes.length,partCount:1,...m.parts[0],dataBase64:bytes.toString('base64')}),binding),/UTF-8 JSON|different finding/);
 }
});
test('navigation cancellation aborts in-flight requests and prevents late installation',async()=>{
 const {manifest,read}=frozen();const controller=new AbortController();let calls=0,aborts=0,installed=false;
 const work=assembleSnapshotParts(manifest,async(index,{signal})=>{calls++;return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>{aborts++;reject(Object.assign(Error('cancelled'),{name:'AbortError'}));},{once:true});});},{...binding,signal:controller.signal}).then(()=>{installed=true;});
 controller.abort();await assert.rejects(work,{name:'AbortError'});assert.equal(calls,2);assert.equal(aborts,2);assert.equal(installed,false);
 let current=true,started=0;await assert.rejects(assembleSnapshotParts(manifest,async index=>{started++;current=false;return read(index);},{...binding,assertCurrent:()=>{if(!current)throw Object.assign(Error('stale navigation'),{name:'AbortError'});}}),{name:'AbortError'});assert(started<=2);
});
test('loader constructs exact known API routes, ignores supplied URLs and never fetches a full fallback',async()=>{
 const {manifest,value,read}=frozen(),routes=[];
 const actual=await loadSnapshotParts({...binding,request:async route=>{routes.push(route);if(route.endsWith('transport=parts'))return{...manifest,url:'https://untrusted.invalid/secret'};const query=new URL(route,'https://mx5.io').searchParams;assert.equal(query.get('browsePart'),manifest.token);assert.equal(query.get('sha256'),manifest.sha256);return read(Number(query.get('part')));}});
 assert.deepEqual(actual,value);assert.equal(routes.length,manifest.partCount+1);assert(routes.every(route=>route.startsWith('/snapshots/'+findingId+'?')));assert(routes.every(route=>!route.includes('full=')));
 let calls=0;assert.deepEqual(await loadSnapshotParts({...binding,request:async()=>{calls++;return value;}}),value);assert.equal(calls,1);
 await assert.rejects(loadSnapshotParts({...binding,request:async()=>{calls++;throw Error('network failed');}}),/network failed/);assert.equal(calls,2);
 await assert.rejects(loadSnapshotParts({...binding,request:async()=>({analysis:{id:projectId,project_id:projectId}})}),/current selection/);
 for(const marker of [{schema_version:'bnr.snapshot-browse-parts.future'},{parts:[]},{dataBase64:'e30='}]){let requests=0;await assert.rejects(loadSnapshotParts({...binding,request:async()=>{requests++;return{...value,...marker};}}),/unsupported or partial/);assert.equal(requests,1);}
});

test('loader retries transient manifest and part network failures on identical immutable routes with at most two concurrent requests',async()=>{
 const {manifest,value,read}=frozen(),routes=[],attempts=new Map();let active=0,peak=0;
 const actual=await loadSnapshotParts({...binding,request:async route=>{routes.push(route);active++;peak=Math.max(peak,active);try{const attempt=(attempts.get(route)||0)+1;attempts.set(route,attempt);if(route.endsWith('transport=parts')){if(attempt===1)throw new TypeError('Failed to fetch');return manifest;}const index=Number(new URL(route,'https://example.test').searchParams.get('part'));if(index===0&&attempt<3)throw new TypeError('Failed to fetch');return read(index);}finally{active--;}}});
 assert.deepEqual(actual,value);assert(peak<=2);assert.equal(attempts.get(routes[0]),2);
 const part0=routes.find(route=>route.includes('&part=0&'));assert.equal(attempts.get(part0),3);assert.equal(routes.filter(route=>route.includes('&part=0&')).every(route=>route===part0),true);assert(routes.every(route=>!route.includes('full=')));
});
test('network retry is bounded and never retries access, expiry, parsing or integrity failures',async()=>{
 let attempts=0;await assert.rejects(loadSnapshotParts({...binding,request:async()=>{attempts++;throw new TypeError('Failed to fetch');}}),problem=>problem.retryAttempts===3&&problem.requestPath==='/snapshots/'+findingId&&!problem.requestPath.includes('?'));assert.equal(attempts,3);
 for(const problem of [Object.assign(new TypeError('Failed to fetch'),{status:401}),Object.assign(Error('Denied'),{status:403}),Object.assign(Error('Expired'),{status:410}),new SyntaxError('Invalid JSON'),new TypeError('Programming failure'),Error('Generic failure')]){let calls=0;await assert.rejects(loadSnapshotParts({...binding,request:async()=>{calls++;throw problem;}}));assert.equal(calls,1);}
 const {manifest,read}=frozen(),calls=new Map();await assert.rejects(loadSnapshotParts({...binding,request:async route=>{calls.set(route,(calls.get(route)||0)+1);if(route.endsWith('transport=parts'))return manifest;const index=Number(new URL(route,'https://example.test').searchParams.get('part')),part=read(index);return index===0?{...part,dataBase64:'A'.repeat(part.dataBase64.length)}:part;}}),/SHA-256|byte length/);assert([...calls.values()].every(count=>count===1));
});
test('cancelling navigation during network backoff prevents retries and late installation',async()=>{
 const controller=new AbortController();let requests=0,installed=false;
 const pending=loadSnapshotParts({...binding,signal:controller.signal,request:async()=>{requests++;setTimeout(()=>controller.abort(),20);throw new TypeError('Failed to fetch');}}).then(()=>{installed=true;});
 await assert.rejects(pending,{name:'AbortError'});assert.equal(requests,1);assert.equal(installed,false);
});

async function clientAPI(fetch){
 const source=await readFile(new URL('../../public/conservative-atlas/multiuser-client.js',import.meta.url),'utf8'),begin=source.indexOf('async function api('),end=source.indexOf('\n function stage(',begin),events=[],warnings=[];
 class CustomEvent{constructor(type){this.type=type;}}
 const context=vm.createContext({window:{fetch,dispatchEvent:event=>events.push(event.type)},CustomEvent,console:{warn:(...args)=>warnings.push(args)}});vm.runInContext(source.slice(begin,end),context);return{api:context.api,events,warnings};
}
test('actual API marks only incomplete successful JSON and retries empty manifest/truncated part on the same frozen route',async()=>{
 const {manifest,value,read}=frozen(),calls=new Map();
 const {api,warnings}=await clientAPI(async route=>{const count=(calls.get(route)||0)+1;calls.set(route,count);if(route.endsWith('transport=parts'))return new Response(count===1?'':JSON.stringify(manifest),{status:200});const index=Number(new URL(route,'https://example.test').searchParams.get('part'));return new Response(index===0&&count===1?'[1,':JSON.stringify(read(index)),{status:200});});
 assert.deepEqual(await loadSnapshotParts({...binding,request:(route,options)=>api(route,'GET',undefined,options)}),value);
 assert.equal([...calls.values()].filter(count=>count===2).length,2);assert([...calls.values()].every(count=>count<=2));assert([...calls.keys()].every(route=>!route.includes('full=')));
 assert.equal(warnings.length,2);for(const warning of warnings){assert.deepEqual(warning,['BiblioMap response incomplete','GET','/snapshots/'+findingId,200]);assert(!warning.join(' ').includes(manifest.token));}
});
test('actual API empty HTTP errors, nontruncated malformed JSON and unrecognized incomplete markers are never retried',async()=>{
 for(const [status,body] of [[403,''],[401,''],[500,'{'],[200,'{malformed']]){
  let requests=0;const{api,events}=await clientAPI(async()=>{requests++;return new Response(body,{status});});
  await assert.rejects(loadSnapshotParts({...binding,request:(route,options)=>api(route,'GET',undefined,options)}),problem=>problem.status===status&&problem.code!=='BIBLIOMAP_INCOMPLETE_SUCCESS_JSON'&&problem.requestPath==='/snapshots/'+findingId&&problem.retryAttempts===1);assert.equal(requests,1);assert.equal(events.includes('bibliomap:session-expired'),status===401);
 }
 for(const change of [{status:403},{code:'unrecognized'},{name:'SyntaxError'}]){let requests=0;await assert.rejects(loadSnapshotParts({...binding,request:async()=>{requests++;throw Object.assign(Error('incomplete'),{name:'IncompleteResponseError',code:'BIBLIOMAP_INCOMPLETE_SUCCESS_JSON',status:200,...change});}}));assert.equal(requests,1);}
});

test('actual API recognizes successful body-read network TypeError and retries the same part while403 and unrelated TypeErrors stay terminal',async()=>{
 const {manifest,value,read}=frozen(),calls=new Map();
 const {api}=await clientAPI(async route=>{const count=(calls.get(route)||0)+1;calls.set(route,count);if(route.endsWith('transport=parts'))return new Response(JSON.stringify(manifest),{status:200});const index=Number(new URL(route,'https://example.test').searchParams.get('part'));if(index===0&&count===1)return{status:200,ok:true,json:async()=>{throw new TypeError('Failed to fetch');}};return new Response(JSON.stringify(read(index)),{status:200});});
 assert.deepEqual(await loadSnapshotParts({...binding,request:(route,options)=>api(route,'GET',undefined,options)}),value);assert.equal([...calls.values()].filter(count=>count===2).length,1);assert([...calls.values()].every(count=>count<=2));
 for(const [status,message] of [[403,'Failed to fetch'],[500,'terminated'],[200,'Programming failure']]){let requests=0;const {api}=await clientAPI(async()=>{requests++;return{status,ok:status===200,json:async()=>{throw new TypeError(message);}};});await assert.rejects(loadSnapshotParts({...binding,request:(route,options)=>api(route,'GET',undefined,options)}),problem=>problem.status===status&&problem.name==='TypeError'&&problem.retryAttempts===1);assert.equal(requests,1);}
});

test('actual API gateway502 HTML,503 JSON and504 empty reads retry the identical frozen part and recover',async()=>{
 for(const [status,body] of [[502,'<!DOCTYPE html><p>Gateway unavailable</p>'],[503,JSON.stringify({error:'Service unavailable'})],[504,'']]){
  const {manifest,value,read}=frozen(),calls=new Map();
  const {api}=await clientAPI(async route=>{const count=(calls.get(route)||0)+1;calls.set(route,count);if(route.endsWith('transport=parts'))return new Response(JSON.stringify(manifest),{status:200});const index=Number(new URL(route,'https://example.test').searchParams.get('part'));return index===0&&count===1?new Response(body,{status}):new Response(JSON.stringify(read(index)),{status:200});});
  assert.deepEqual(await loadSnapshotParts({...binding,request:(route,options)=>api(route,'GET',undefined,options)}),value);const retried=[...calls].filter(([,count])=>count===2);assert.equal(retried.length,1);assert(retried[0][0].includes('?browsePart='+manifest.token+'&part=0&sha256='+manifest.sha256));assert([...calls.values()].every(count=>count<=2));
 }
});
test('gateway retry keeps auth, missing/expired cache, validation,500 and malformed200 terminal on attempt one',async()=>{
 for(const [status,body] of [[401,''],[403,'<!DOCTYPE html>'],[404,''],[410,''],[422,''],[500,''],[200,'{malformed']]){
  let requests=0;const{api}=await clientAPI(async()=>{requests++;return new Response(body,{status});});
  await assert.rejects(loadSnapshotParts({...binding,request:(route,options)=>api(route,'GET',undefined,options)}),problem=>problem.status===status&&problem.retryAttempts===1);assert.equal(requests,1);
 }
});

test('session bootstrap diagnostics expose response metadata but never body, user, CSRF, URL query or credentials',async()=>{
 const source=await readFile(new URL('../../public/conservative-atlas/multiuser-client.js',import.meta.url),'utf8');
 for(const html of [false,true]){
  const logs=[],value={user:{email:'private-person@example.test'},csrf:'private-csrf-value'},location={href:'https://mx5.io/bibliomap/projects/private?query=hidden',origin:'https://mx5.io'};let requests=0;
  const response={status:html?200:401,ok:html,redirected:html,url:'https://private-user:private-password@mx5.io/auth/session?private-query=hidden#private-fragment',headers:new Headers({'content-type':html?'text/html':'application/json'}),json:async()=>html?JSON.parse('<!DOCTYPE html><body>private-body</body>'):value};
  const context=vm.createContext({window:{fetch:async route=>{requests++;assert.equal(route,'/auth/session');return response;},addEventListener(){}},document:{getElementById:()=>({textContent:''})},location,URL,console:{info:(...args)=>logs.push(args),warn:(...args)=>logs.push(args)}});vm.runInContext(source,context);
  await assert.rejects(context.window.BIBLIOMAP.ready);assert.equal(requests,1);assert.equal(logs.length,1);
  const metadata=JSON.parse(logs[0][1]);assert.equal(metadata.status,response.status);assert.equal(metadata.contentType,response.headers.get('content-type'));assert.equal(metadata.redirected,html);assert.equal(metadata.finalOrigin,'https://mx5.io');assert.equal(metadata.finalPathname,'/auth/session');
  const printed=JSON.stringify(logs);for(const secret of ['private-user','private-password','private-query','private-fragment','private-person','private-csrf','private-body'])assert(!printed.includes(secret),secret);
 }
});
test('saved-view failure diagnostics include only query-free path, bounded attempt, safe status/name and numeric part index',async()=>{
 const {manifest,read}=frozen(),logs=[],originalWarn=console.warn;console.warn=(...args)=>logs.push(args);
 try{await assert.rejects(loadSnapshotParts({...binding,request:async route=>{if(route.endsWith('transport=parts'))return manifest;const index=Number(new URL(route,'https://example.test').searchParams.get('part'));if(index===0)throw Object.assign(Error('private-error-body'),{status:403});return read(index);}}));}finally{console.warn=originalWarn;}
 const failure=logs.find(([label,metadata])=>label==='BiblioMap saved-view request failed'&&JSON.parse(metadata).partIndex===0);assert(failure);assert.deepEqual(JSON.parse(failure[1]),{requestPath:'/snapshots/'+findingId,attempt:1,name:'Error',status:403,partIndex:0});
 const printed=JSON.stringify(logs);for(const secret of [manifest.token,manifest.sha256,'private-error-body','browsePart=','sha256='])assert(!printed.includes(secret),secret);
});

async function serverFixture(run){
 const value=payload(),analysis={...value.analysis,corpus_id:null,name:'Exact saved map',view_state:{snapshot:value.snapshot}};
 let reads=0,gates=0,queries=0,allowed=true,exists=true,session=true;
 const config={origin:'http://127.0.0.1:0',configured:true},authentication={handle:async()=>false,authenticate:async()=>{if(!session)throw Object.assign(Error('Sign in'),{status:401});return{user:{id:'fixture-viewer'}};}},store={legacy:{get:async(kind,id)=>{reads++;return kind==='analyses'&&id===findingId?analysis:null;}},gate:async(_user,p)=>{gates++;assert.equal(p,projectId);if(!allowed)throw Object.assign(Error('Access revoked'),{status:403});},tx:async(write,fn)=>{assert.equal(write,false);return fn({run:async(query,params)=>{if(query.includes('HAS_DISPLAY_METADATA'))return{records:[]};queries++;assert.match(query,/RETURN item.id AS findingId/);assert.deepEqual(params,binding);return{records:exists?[{get:key=>key==='findingId'?findingId:undefined}]:[]};}});}};
 const server=createMultiuserServer({store,files:{},computations:{},config,authentication,snapshotPartsCache:new SnapshotPartsCache({partBytes:128})});server.listen(0,'127.0.0.1');await once(server,'listening');config.origin='http://127.0.0.1:'+server.address().port;
 try{await run({url:config.origin+'/conservative-atlas/workspace-api/snapshots/'+findingId,analysis,reads:()=>reads,gates:()=>gates,queries:()=>queries,revoke:()=>{allowed=false;},remove:()=>{exists=false;},signout:()=>{session=false;}});}finally{server.close();await once(server,'close');}
}
test('actual route separately authenticates and authorizes each cached part with lightweight current finding/project existence, without rereading full payload',()=>serverFixture(async ctx=>{
 const before=JSON.stringify(ctx.analysis),manifest=await(await fetch(ctx.url+'?browse=1&transport=parts')).json();assert.equal(manifest.schema_version,SNAPSHOT_PARTS_VERSION);
 const partURL=(index=0)=>ctx.url+'?browsePart='+manifest.token+'&part='+index+'&sha256='+manifest.sha256;
 const reads=ctx.reads(),gates=ctx.gates();for(let i=0;i<manifest.partCount;i++)assert.equal((await fetch(partURL(i))).status,200);
 assert.equal(ctx.reads(),reads);assert.equal(ctx.gates(),gates+manifest.partCount);assert.equal(ctx.queries(),manifest.partCount);assert.equal(JSON.stringify(ctx.analysis),before);
 for(const suffix of ['&extra=1','&part=0','&browse=1'])assert.equal((await fetch(partURL()+suffix)).status,422);
 assert.equal((await fetch(partURL().replace('part=0','part=-1'))).status,422);assert.equal((await fetch(partURL(manifest.partCount))).status,422);
 assert.equal((await fetch(partURL().replace(manifest.sha256,'a'.repeat(64)))).status,404);assert.equal((await fetch(partURL().replace(findingId,projectId))).status,404);
 ctx.remove();assert.equal((await fetch(partURL())).status,404);ctx.revoke();assert.equal((await fetch(partURL())).status,403);ctx.signout();assert.equal((await fetch(partURL())).status,401);
}));
test('HTTP keeps default/full/v1 browse compatible and validates v2 opt-in without stored mutations',()=>serverFixture(async ctx=>{
 const before=JSON.stringify(ctx.analysis);
 for(const suffix of ['', '?full=1','?browse=1']){const response=await fetch(ctx.url+suffix),value=await response.json();assert.equal(response.status,200);assert.equal(value.analysis.id,findingId);assert.equal(value.schema_version,undefined);}
 for(const suffix of ['?transport=parts','?browse=1&transport=wrong','?browse=1&transport=parts&transport=parts','?browse=1&transport=parts&full=1'])assert.equal((await fetch(ctx.url+suffix)).status,422);
 assert.equal(JSON.stringify(ctx.analysis),before);
}));
