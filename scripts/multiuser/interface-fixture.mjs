// Isolated, synthetic browser fixture. Never start against a live database.
import http from 'node:http';
import path from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {Neo4jStore} from '../../neo4j-store.mjs';
import {MultiuserStore} from './store.mjs';
import {FileArtifacts} from './artifacts.mjs';
import {Computations} from './computations.mjs';
import {Authentication} from './auth.mjs';
import {createMultiuserServer} from './http.mjs';
import {ResearchIntegration} from './research.mjs';
import {runnerConfiguration} from './research-runner.mjs';
import {fixture} from './fixtures.mjs';
import {identity,token,equalSecret,digest} from './core.mjs';

const expected='bolt://127.0.0.1:55436';
if(process.env.BIBLIOMAP_TEST_DISPOSABLE!=='1'||process.env.BIBLIOMAP_TEST_URI!==expected||process.env.NEO4J_URI===expected||process.env.OIDC_CLIENT_SECRET)throw Error('This interface fixture requires its exact isolated disposable database, without institutional credentials.');
const root=path.resolve('.trials/interface-upgrade/browser-review/runtime');await mkdir(root,{recursive:true});
const engine=path.resolve('../bibliometric-network-researcher'),python=path.join(engine,'.venv','Scripts','python.exe');
const operator={schema_version:'bnr.connector.v1',workspace_root:path.join(root,'operator'),snapshots:{},native_runtime:{node:process.execPath},limits:{threads:2,max_concurrent_workers:2,max_seconds:300,memory_mb:2048}};
await writeFile(path.join(root,'operator.json'),JSON.stringify(operator,null,2));
await writeFile(path.join(root,'runner.json'),JSON.stringify({python,engineRoot:engine,workspace:path.join(root,'engine'),researchConfig:path.join(root,'operator.json'),maxOutputBytes:30000000},null,2));
const legacy=Neo4jStore.fromEnvironment({NEO4J_URI:expected,NEO4J_USERNAME:'neo4j',NEO4J_PASSWORD:process.env.BIBLIOMAP_TEST_PASSWORD,NEO4J_DATABASE:'neo4j'}),store=new MultiuserStore(legacy);await store.init();
const files=new FileArtifacts(path.join(root,'artifacts'));await files.init(path.resolve('public'));
const computations=new Computations(store,files,{pollMs:100}),runner=await runnerConfiguration(path.join(root,'runner.json')),integration=new ResearchIntegration(store,files,computations,runner);await integration.init();computations.start();
const issuer='https://test-institution.invalid/'+randomUUID(),users={},projects={},evidence={};
for(const name of ['one','two','editor','viewer']){const user={id:identity(issuer,name),issuer,subject:name,name:name==='one'?'Avery Researcher':name==='two'?'Other Researcher':name==='editor'?'Project Editor':'Read-only Reviewer',email:name+'@test.invalid',enabled:true,admin:false};users[name]=user;await store.tx(true,tx=>tx.run('CREATE (item:BMUser) SET item=$user',{user}));}
const snapshot=fixture({richMetadata:true}),base=100000000+Math.floor(Math.random()*100000000),ids=new Map(snapshot.works.map((w,i)=>[w.id,'https://openalex.org/W'+(base+i)]).concat(snapshot.metadata.map((w,i)=>[w.id,'https://openalex.org/W'+(base+100+i)])));
for(const [i,w]of snapshot.works.entries()){w.id=ids.get(w.id);w.referenced_works=w.referenced_works.map(id=>ids.get(id));w.display_name=(i<5?'Leadership learning':'Clinical practice')+' study '+(i+1);w.title=w.display_name;w.abstract_inverted_index={Research:[0],leadership:[1],learning:[2],clinical:[3],practice:[4],methods:[5]};w.keywords=[{id:'https://openalex.org/keywords/'+(i<5?'leadership':'clinical'),display_name:i<5?'Leadership':'Clinical practice',score:.9},{id:'https://openalex.org/keywords/methods',display_name:'Research methods',score:.8}];}
for(const w of snapshot.metadata)w.id=ids.get(w.id);
snapshot.specification={query:'Synthetic interface usability fixture',provider:'fixture-only',note:'No real research records or provider requests'};
for(const name of ['one','two']){projects[name]=await store.createProject(users[name].id,name==='one'?'Leadership and clinical practice':'Other private study');const blob=await files.put(snapshot),artifactId=await store.tx(true,tx=>store.registerArtifact(tx,{...blob,scope:'project:'+projects[name].id,kind:'evidence'}));evidence[name]=await store.attachEvidence(users[name].id,projects[name].id,artifactId,{query:'Synthetic interface usability fixture',retrieved:10,evidenceDate:'2026-10-24T12:00:00Z'});}
for(const name of ['editor','viewer'])await store.tx(true,tx=>tx.run('MATCH (user:BMUser {id:$userId}),(project:BMProject {id:$projectId}) CREATE (member:BMMembership {id:$id,userId:$userId,projectId:$projectId,role:$role}) CREATE (user)-[:HAS_MEMBERSHIP]->(member)-[:IN_PROJECT]->(project)',{userId:users[name].id,projectId:projects.one.id,id:digest([users[name].id,projects.one.id]),role:name}));
for(const name of ['one','two']){const request=await computations.analysis(users[name].id,projects[name].id,evidence[name].id,{threshold:2,support:2,resolution:.02});let result;for(let n=0;n<1200;n++){result=await computations.status(users[name].id,request.id);if(result.resultId)break;if(result.status==='failed')throw Error(result.message);await new Promise(r=>setTimeout(r,100));}if(!result?.resultId)throw Error('Fixture legacy result did not complete.');await store.saveWorkspace(users[name].id,projects[name].id,0,{resultId:result.resultId,evidenceId:evidence[name].id});}
const config={origin:'http://127.0.0.1:18086',configured:true,secure:false,issuer},auth=new Authentication(store,config),secure=createMultiuserServer({store,files,computations,config,authentication:auth}),key=token();
const server=http.createServer(async(request,response)=>{const url=new URL(request.url,config.origin);if(url.pathname==='/fixture/login'&&equalSecret(url.searchParams.get('key'),key)&&users[url.searchParams.get('user')]){const session=await store.newSession(users[url.searchParams.get('user')].id);response.writeHead(302,{'Set-Cookie':auth.cookie('bm_session',session.secret,43200),Location:'/conservative-atlas/index.html','Cache-Control':'no-store'});response.end();return;}secure.emit('request',request,response);});
server.listen(18086,'127.0.0.1',async()=>{const receipt={origin:config.origin,pid:process.pid,urls:Object.fromEntries(Object.keys(users).map(name=>[name,config.origin+'/fixture/login?user='+name+'&key='+key])),projects,evidence,availability:{shared_engine:true,native_node:true,optional_models:false,external_provider:false,snapshot_sources:[],protocol_templates:path.join(engine,'examples','protocol.json')},runner:{python,engineRoot:engine,source_sha256:runner.identity.engine_source_sha256},synthetic:true};await writeFile(path.join(root,'fixture-receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));});
async function close(){server.close();await computations.close();await legacy.close();process.exit();}process.once('SIGINT',close);process.once('SIGTERM',close);
