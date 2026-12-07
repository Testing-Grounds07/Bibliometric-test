import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import {snapshotBrowsePayload,SNAPSHOT_BROWSE_VERSION} from './snapshot-browse.mjs';
import {createMultiuserServer} from './http.mjs';
import {evidenceDataset} from '../workspace-projects-core.mjs';

const findingId='11111111-1111-4111-8111-111111111111',projectId='22222222-2222-4222-8222-222222222222',corpusId='33333333-3333-4333-8333-333333333333';
function fixture(){
 const graph={method:'cocitation',sourceCorpusId:corpusId,threshold:15,minimumSupport:3,resolution:.04,networkModel:'pairwise',normalization:'association_strength',counting:'full',nodes:[{id:'W10',cluster:1,articles:['W1','W2'],citations:2,x:12,y:4},{id:'W11',cluster:1,articles:['W1','W2'],citations:2,x:8,y:19},{id:'W12',cluster:0,articles:['W3'],citations:1,x:1,y:2}],links:[{source:'W10',target:'W11',count:2,strength:.5,articles:['W1','W2']}],clustering:{algorithm:'leiden',pairwiseBackend:'leidenalg',objective:'cpm',cpmAudit:{runs:[{seed:42,iterations:[{membership:[1,1],quality:3}]}]}},autoCPM:{enabled:true,bootstrapCount:50,bootstrapRestarts:2,fullRestarts:10,protocol:'retained-protocol',recommendation:{status:'no_clear_recommendation',range:null,reason:'No stable interval'},candidates:[{resolution:.04,clusters:1,bootstrapARI:.8,bootstrapARIInterval:[.7,.9],bootstrapCoverage:.95,bootstrapCoverageInterval:[.9,1],fragmentation:{introducedTinyNodeFraction:.1,introducedTinyClusterFraction:.2},score:.75,memberships:{W10:1,W11:1},starts:[{seed:42,quality:3}],bootstraps:[{memberships:{W10:1,W11:1},quality:2}]}]},stats:{nodes:3,edges:1,clusters:1,isolated_nodes:1}};
 const snapshot={graph,controls:{threshold:{value:'15'}},state:{zoom:1,tx:200,ty:150},texts:{methodTitle:'Saved map'},evidenceCorpusId:corpusId};
 const analysis={id:findingId,project_id:projectId,corpus_id:corpusId,name:'Saved result',findings:'Retained note',parameters:{auto_cpm_audit:graph.autoCPM},network:graph,view_state:{snapshot,findings:'Saved notes',importProvenance:{rawGraphSha256:'a'.repeat(64)}}};
 const works=[{id:'W1',display_name:'Source 1',referenced_works:['W10','W11'],publication_year:2020,abstract_inverted_index:{Exact:[0],text:[1]},authorships:[{author:{display_name:'Author '+'.'.repeat(20000)},institutions:[{id:'I1',display_name:'Retained institution'}]}]},{id:'W2',display_name:'Source 2',referenced_works:['W10','W11']},{id:'W3',display_name:'Source 3',referenced_works:[]}];
 const corpus={id:corpusId,project_id:projectId,works};
 const payload={analysis,legacy:true,snapshot,packet:{projectId,corpusId,graph,evidence:evidenceDataset(works,corpusId,{},[],false)}};
 return{analysis,corpus,payload};
}
function freeze(value){if(value&&typeof value==='object'){Object.freeze(value);for(const v of Object.values(value))freeze(v);}return value;}

test('browse projection preserves graph, complete source evidence, notes and primary trace without mutating input',()=>{
 const {payload}=fixture(),before=JSON.stringify(payload);freeze(payload);
 const next=snapshotBrowsePayload(payload,{fullSnapshotHref:'/saved?full=1'});
 assert.equal(JSON.stringify(payload),before);
 assert.equal(next.analysis.network,undefined);assert.equal(next.analysis.parameters,undefined);assert.equal(next.analysis.view_state.snapshot,undefined);
 assert.equal(next.analysis.name,payload.analysis.name);assert.equal(next.analysis.view_state.findings,'Saved notes');
 assert.strictEqual(next.packet.evidence,payload.packet.evidence);
 for(const key of ['nodes','links','clustering','stats'])assert.strictEqual(next.snapshot.graph[key],payload.snapshot.graph[key]);
 assert.strictEqual(next.snapshot.graph,next.packet.graph);
 assert.deepEqual(next.snapshot.state,payload.snapshot.state);assert.deepEqual(next.snapshot.controls,payload.snapshot.controls);
 const candidate=next.snapshot.graph.autoCPM.candidates[0],{bootstraps,...expected}=payload.snapshot.graph.autoCPM.candidates[0];
 assert.deepEqual(candidate,expected);assert.equal(candidate.bootstraps,undefined);
 assert.deepEqual(next.snapshot.graph.autoCPM.recommendation,payload.snapshot.graph.autoCPM.recommendation);
 assert.equal(next.snapshot.graph.autoCPM.browseTransport.schema_version,SNAPSHOT_BROWSE_VERSION);
 assert.equal(next.snapshot.graph.autoCPM.browseTransport.fullSnapshotHref,'/saved?full=1');
 assert.equal(next.snapshot.graph.autoCPM.browseTransport.retainedProvenance.rawGraphSha256,'a'.repeat(64));
 assert.match(next.snapshot.graph.autoCPM.browseTransport.retainedAudit,/primary CPM audit remain/);
 assert.deepEqual(next.packet.evidence.articles[0].abstract_inverted_index,{Exact:[0],text:[1]});
 assert.deepEqual(next.packet.evidence.articles[0].authorships,payload.packet.evidence.articles[0].authorships);
});
test('parent views are projected independently while retaining full parent graph structure',()=>{
 const {payload}=fixture();payload.snapshot.reference={...payload.snapshot,graph:structuredClone(payload.snapshot.graph)};
 const next=snapshotBrowsePayload(payload,{fullSnapshotHref:'/saved?full=1'});
 assert.deepEqual(next.snapshot.reference.graph.nodes,payload.snapshot.reference.graph.nodes);
 assert.equal(next.snapshot.reference.graph.autoCPM.candidates[0].bootstraps,undefined);
 assert.equal(payload.snapshot.reference.graph.autoCPM.candidates[0].bootstraps.length,1);
 assert.strictEqual(snapshotBrowsePayload({legacy:false},{fullSnapshotHref:'/full'}).legacy,false);
});

async function serverFixture(run){
 const {analysis,corpus}=fixture();let allowed=true,reads=0;
 const config={origin:'http://127.0.0.1:0',configured:true},authentication={handle:async()=>false,authenticate:async()=>({user:{id:'viewer'}})},store={legacy:{get:async(kind,id)=>{reads++;return kind==='analyses'&&id===findingId?analysis:kind==='corpora'&&id===corpusId?corpus:null;}},gate:async()=>{if(!allowed)throw Object.assign(Error('Access revoked'),{status:403});},tx:async(_write,fn)=>fn({run:async()=>({records:[]})})};
 const server=createMultiuserServer({store,files:{},computations:{},config,authentication});server.listen(0,'127.0.0.1');await once(server,'listening');config.origin='http://127.0.0.1:'+server.address().port;
 try{await run({url:config.origin+'/conservative-atlas/workspace-api/snapshots/'+findingId,analysis,corpus,revoke:()=>{allowed=false;},reads:()=>reads});}finally{server.close();await once(server,'close');}
}
test('actual authenticated snapshot route serves compact browsing and explicit full audit without record changes',()=>serverFixture(async({url,analysis,corpus,revoke})=>{
 const before=JSON.stringify({analysis,corpus}),browseResponse=await fetch(url+'?browse=1',{headers:{'Accept-Encoding':'identity'}}),browse=await browseResponse.json();
 const protectedClient=await(await fetch(new URL(url).origin+'/conservative-atlas/workspace-projects.js')).text();assert(protectedClient.includes("loadSnapshotParts({findingId:id,projectId:target"),'Both protected client asset names serve the opted-in multiuser module');
 assert.equal(browseResponse.status,200);assert.equal(browseResponse.headers.get('content-encoding'),null);
 assert.equal(browse.analysis.network,undefined);assert.equal(browse.snapshot.graph.autoCPM.candidates[0].bootstraps,undefined);
 assert.deepEqual(browse.packet.evidence,JSON.parse(JSON.stringify(evidenceDataset(corpus.works,corpus.id,{},[],false))));
 assert.equal(browse.browseTransport.fullSnapshotHref,new URL(url).pathname+'?full=1');
 const fullResponse=await fetch(url+'?full=1',{headers:{'Accept-Encoding':'identity'}}),full=await fullResponse.json();
 assert.equal(fullResponse.status,200);assert.match(fullResponse.headers.get('content-disposition'),/attachment/);
 assert.deepEqual(full.analysis,analysis);assert.equal(full.snapshot.graph.autoCPM.candidates[0].bootstraps.length,1);
 assert.equal(JSON.stringify({analysis,corpus}),before);
 const ordinary=await(await fetch(url,{headers:{'Accept-Encoding':'identity'}})).json();assert.deepEqual(ordinary.analysis,analysis);assert.equal(ordinary.snapshot.graph.autoCPM.candidates[0].bootstraps.length,1);
 assert.equal((await fetch(url+'?full=0')).status,422);
 assert.equal((await fetch(url+'?full=1&full=1')).status,422);
 assert.equal((await fetch(url+'?browse=1&full=1')).status,422);assert.equal((await fetch(url+'?browse=0')).status,422);
 revoke();assert.equal((await fetch(url)).status,403);assert.equal((await fetch(url+'?full=1')).status,403);assert.equal((await fetch(url+'?browse=1')).status,403);
}));
test('snapshot gzip negotiation preserves exact decompressed JSON and honours gzip;q=0',()=>serverFixture(async({url})=>{
 const identity=await fetch(url+'?browse=1',{headers:{'Accept-Encoding':'identity'}}),expected=await identity.text();
 const gzip=await fetch(url+'?browse=1',{headers:{'Accept-Encoding':'gzip'}});
 assert.equal(gzip.headers.get('content-encoding'),'gzip');assert.equal(gzip.headers.get('vary'),'Accept-Encoding');
 assert(Number(gzip.headers.get('content-length'))<Buffer.byteLength(expected));assert.equal(await gzip.text(),expected);
 const disabled=await fetch(url+'?browse=1',{headers:{'Accept-Encoding':'gzip;q=0, *;q=1'}});assert.equal(disabled.headers.get('content-encoding'),null);assert.equal(await disabled.text(),expected);
}));
test('retained Auto report distinguishes display export from complete bootstrap audit and links the full record',async()=>{
 const source=await fs.readFile(new URL('../../public/conservative-atlas/app.js',import.meta.url),'utf8');
 assert(source.includes('Download data includes this display summary; the complete bootstrap audit remains in the full saved record.'));
 assert(source.includes("const link=text('a','Download full saved record and bootstrap audit')"));
 const begin=source.indexOf('function retainedNativeAuditHref('),end=source.indexOf('\nfunction renderRetainedNativeAutoCPM',begin),context=vm.createContext({URL,location:{origin:'https://mx5.io'}});vm.runInContext(source.slice(begin,end),context);
 const graph={_legacyFindingId:findingId},allowed='/conservative-atlas/workspace-api/snapshots/'+findingId+'?full=1';
 assert.equal(context.retainedNativeAuditHref({browseTransport:{fullSnapshotHref:allowed}},graph),'https://mx5.io'+allowed);
 const publicAlias=allowed.replace('/conservative-atlas/','/bibliomap/');assert.equal(context.retainedNativeAuditHref({browseTransport:{fullSnapshotHref:publicAlias}},graph),'https://mx5.io'+publicAlias);
 for(const href of ['javascript:alert(1)','https://other.example'+allowed,'https://user:password@mx5.io'+allowed,allowed.replace(findingId,projectId),allowed+'&extra=1',allowed+'#different','/another/path?full=1'])assert.equal(context.retainedNativeAuditHref({browseTransport:{fullSnapshotHref:href}},graph),null,href);
 assert.equal(context.retainedNativeAuditHref({browseTransport:{fullSnapshotHref:allowed}},{}),null);
 const client=await fs.readFile(new URL('../../public/conservative-atlas/multiuser-workspace.js',import.meta.url),'utf8');assert(client.includes("loadSnapshotParts({findingId:id,projectId:target"));
});
