import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import http from 'node:http';
import {once} from 'node:events';
import {Neo4jStore} from '../../neo4j-store.mjs';
import {MultiuserStore} from './store.mjs';
import {createMultiuserServer} from './http.mjs';
import {identity} from './core.mjs';
import {ResearchIntegration} from './research.mjs';
import {prepareCanvasSnapshot,validateCanvasPacket} from '../saved-canvas.mjs';
import {legacyFixture} from './legacy-canvas.test.mjs';

const uri=process.env.BIBLIOMAP_SCREENING_TEST_URI;
test('real disposable DB/HTTP opens historical network findings without changing their saved bytes',{skip:!uri,timeout:120000},async t=>{
 assert.equal(uri,'bolt://127.0.0.1:17787');assert.equal(process.env.BIBLIOMAP_SCREENING_TEST_DISPOSABLE,'1');
 const legacy=Neo4jStore.fromEnvironment({NEO4J_URI:uri,NEO4J_USERNAME:'neo4j',NEO4J_PASSWORD:process.env.BIBLIOMAP_SCREENING_TEST_PASSWORD,NEO4J_DATABASE:'neo4j'}),store=new MultiuserStore(legacy);await store.init();
 const issuer='https://legacy-canvas.fixture/'+randomUUID(),owner={id:identity(issuer,'owner'),issuer,subject:'owner',name:'owner',enabled:true},outsider={id:identity(issuer,'outsider'),issuer,subject:'outsider',name:'outsider',enabled:true};
 await store.tx(true,tx=>tx.run('UNWIND $users AS user CREATE (u:BMUser) SET u=user',{users:[owner,outsider]}));
 const project=await store.createProject(owner.id,'Legacy canvas '+randomUUID()),session=await store.newSession(owner.id),otherSession=await store.newSession(outsider.id),record={...legacyFixture(),id:randomUUID(),project_id:project.id,corpus_id:randomUUID()},corpus={id:record.corpus_id,project_id:project.id,works:[{id:'https://openalex.org/W90',display_name:'Exact original source',referenced_works:['https://openalex.org/W1','https://openalex.org/W2']}]};
 const original=JSON.stringify(record),source=JSON.stringify(corpus);await store.tx(true,tx=>tx.run('CREATE (:BMRecord:BMAnalysis {id:$id,project_id:$project,payload:$analysis}) CREATE (:BMRecord:BMCorpus {id:$corpusId,project_id:$project,payload:$corpus})',{id:record.id,project:project.id,analysis:original,corpusId:corpus.id,corpus:source}));
 const server=createMultiuserServer({store,files:{},computations:{result(){throw Error('Unexpected computation');}},config:{origin:'http://legacy.fixture.test',issuer,configured:true,secure:false}});server.listen(0,'127.0.0.1');await once(server,'listening');
 const get=(cookie,id=record.id)=>new Promise((resolve,reject)=>{const request=http.get({host:'127.0.0.1',port:server.address().port,path:'/conservative-atlas/workspace-api/snapshots/'+id,headers:{Host:'legacy.fixture.test',Cookie:'bm_session='+cookie}},response=>{const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,value:JSON.parse(Buffer.concat(chunks))}));});request.on('error',reject);});
 try{
  await t.test('normal owner session opens a complete canvas with exact zero-based community remapping',async()=>{const response=await get(session.secret);assert.equal(response.status,200);validateCanvasPacket(response.value.packet);prepareCanvasSnapshot(response.value.snapshot,{corpusId:corpus.id});assert.deepEqual(response.value.snapshot.graph.nodes.map(n=>n.cluster),[1,2,0]);assert.equal(response.value.snapshot.graph.bundles.length,1);assert.equal(response.value.snapshot.graph.links[0].strength,.0085);assert.deepEqual(response.value.analysis,record);});
  await t.test('outsider cannot read the saved map',async()=>{assert.equal((await get(otherSession.secret)).status,404);});
  await t.test('explicit saved cluster labels take the same precedence in the canvas and tag resolver',async()=>{const explicit=structuredClone(record);explicit.id=randomUUID();explicit.network.nodes.forEach((node,index)=>{node.cluster=[2,1,0][index];});await store.tx(true,tx=>tx.run('CREATE (:BMRecord:BMAnalysis {id:$id,project_id:$project,payload:$payload})',{id:explicit.id,project:project.id,payload:JSON.stringify(explicit)}));const signed=await store.session(session.secret),integration=new ResearchIntegration(store,{}, {},{identity:{fixture:'legacy-canvas'}}),binding={projectId:project.id,userId:owner.id,issuer,sessionId:signed.session.id},selected=await integration.interpretations.resolve(binding,{findingId:explicit.id},{tags:true}),response=await get(session.secret,explicit.id);assert.equal(response.status,200);assert.deepEqual(response.value.snapshot.graph.nodes.map(({id,cluster})=>({id,cluster})),selected.frozen.graph.nodes);assert.deepEqual(selected.frozen.graph.nodes.map(node=>node.cluster),[2,1,0]);});
  await t.test('source and analysis remain byte-for-byte immutable after opening',async()=>{const result=await store.tx(false,tx=>tx.run('MATCH (a:BMAnalysis {id:$id}),(c:BMCorpus {id:$corpus}) RETURN a.payload AS analysis,c.payload AS corpus',{id:record.id,corpus:corpus.id}));assert.equal(result.records[0].get('analysis'),original);assert.equal(result.records[0].get('corpus'),source);});
  await t.test('an accidental cross-project corpus reference cannot leak retained records',async()=>{await store.tx(true,tx=>tx.run('MATCH (c:BMCorpus {id:$id}) SET c.payload=$payload',{id:corpus.id,payload:JSON.stringify({...corpus,project_id:randomUUID()})}));const response=await get(session.secret);assert.equal(response.status,409);assert(!JSON.stringify(response).includes('Exact original source'));});
 }finally{await new Promise(resolve=>server.close(resolve));await legacy.close();}
});
