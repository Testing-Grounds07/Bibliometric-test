import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {once} from 'node:events';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Neo4jStore} from '../../neo4j-store.mjs';
import {MultiuserStore} from './store.mjs';
import {FileArtifacts} from './artifacts.mjs';
import {Computations} from './computations.mjs';
import {ResearchIntegration} from './research.mjs';
import {runnerConfiguration} from './research-runner.mjs';
import {createMultiuserServer} from './http.mjs';
import {evidenceExchange,wire,unwire,normalizedId} from './research-contracts.mjs';
import {identity,digest} from './core.mjs';
import {prepareAttachments} from './research-attachments.mjs';
import {cleanupReport} from './maintenance.mjs';

test('wire codec retains raw bytes, finite Unicode and distinct semantic identity',()=>{
 const value={z:1.0,text:'μ 😃',nested:{b:2,a:1},missing:null},packed=wire('records',[value]);assert.deepEqual(unwire(packed,'records'),[value]);assert.equal(packed.records_sha256,digest(Buffer.from(packed.records_json,'utf8')));
 assert.throws(()=>unwire({...packed,records_json:packed.records_json+' '},'records'),/integrity/);
 assert.equal(normalizedId('https://openalex.org/W123'),'W123');assert.throws(()=>normalizedId('source-a'),/OpenAlex/);
 const evidence=evidenceExchange({id:'a',artifact:{checksum:'b'}},{works:[{id:'W1'},{id:'W2',referenced_works:[]},{id:'W3',referenced_works:null}]},{});const records=unwire(evidence,'records');assert(!Object.hasOwn(records[0],'referenced_works'));assert.deepEqual(records[1].referenced_works,[]);assert.equal(records[2].referenced_works,null);
});

test('disposable protected research delegation, durable engine exchange and exact replay',{skip:!process.env.BIBLIOMAP_TEST_URI,timeout:360000},async t=>{
 if(process.env.BIBLIOMAP_TEST_DISPOSABLE!=='true'||process.env.BIBLIOMAP_TEST_URI===process.env.NEO4J_URI)throw Error('Explicit separate disposable database required.');
 const root=await mkdtemp(path.join(os.tmpdir(),'bm-research-')),engine=path.resolve('../bibliometric-network-researcher');
 const legacy=Neo4jStore.fromEnvironment({NEO4J_URI:process.env.BIBLIOMAP_TEST_URI,NEO4J_USERNAME:'neo4j',NEO4J_PASSWORD:process.env.BIBLIOMAP_TEST_PASSWORD,NEO4J_DATABASE:'neo4j'}),store=new MultiuserStore(legacy),files=new FileArtifacts(path.join(root,'artifacts'));await files.init(path.resolve('public'));await store.init();
 await writeFile(path.join(root,'research-operator.json'),JSON.stringify({schema_version:'bnr.connector.v1',workspace_root:path.join(root,'operator'),snapshots:{},native_runtime:{node:process.execPath},source_providers:{text:{kind:'imported_text',enabled:true}},research_provider:{kind:'codex_exec',executable:path.join(engine,'.venv','Scripts','python.exe'),model:'test-no-inference',max_session_steps:25}}));
 await writeFile(path.join(root,'config.json'),JSON.stringify({python:path.join(engine,'.venv','Scripts','python.exe'),engineRoot:engine,workspace:path.join(root,'engine'),researchConfig:path.join(root,'research-operator.json'),maxOutputBytes:30000000}));
 const computations=new Computations(store,files,{pollMs:30}),integration=new ResearchIntegration(store,files,computations,await runnerConfiguration(path.join(root,'config.json')));await integration.init();
 const issuer='https://research-test.invalid/'+randomUUID(),users=['owner','viewer','outside'].map(subject=>({id:identity(issuer,subject),issuer,subject,name:subject,enabled:true}));for(const user of users)await store.tx(true,tx=>tx.run('CREATE (item:BMUser) SET item=$user',{user}));
 const project=await store.createProject(users[0].id,'Research private fixture');await store.tx(true,tx=>tx.run('MATCH (user:BMUser {id:$userId}),(project:BMProject {id:$projectId}) CREATE (member:BMMembership {id:$id,userId:$userId,projectId:$projectId,role:"viewer"}) CREATE (user)-[:HAS_MEMBERSHIP]->(member)-[:IN_PROJECT]->(project)',{userId:users[1].id,projectId:project.id,id:digest([users[1].id,project.id])}));
 const sessions=await Promise.all(users.map(u=>store.newSession(u.id))),rows=[{id:'W1',display_name:'μ original',referenced_works:['W8','W9']},{id:'W2',referenced_works:['W8']},{id:'W3'},{id:'W4',referenced_works:[]}],blob=await files.put({works:rows,exhausted:false,total:100,specification:{query:'explicit synthetic project fixture'},privateNotes:'must not export'}),artifactId=await store.tx(true,tx=>store.registerArtifact(tx,{...blob,scope:'project:'+project.id,kind:'evidence'})),evidence=await store.attachEvidence(users[0].id,project.id,artifactId,{retrieved:4});
 const server=createMultiuserServer({store,files,computations,config:{origin:'http://127.0.0.1:0',configured:true,issuer,secure:false}});server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 // Server validates the same exact origin used by its session authentication.
 server.close();await once(server,'close');const config={origin,configured:true,issuer,secure:false},http=createMultiuserServer({store,files,computations,config});http.listen(Number(new URL(origin).port),'127.0.0.1');await once(http,'listening');
 const endpoint=origin+'/conservative-atlas/workspace-api/projects/'+project.id+'/research/';
 const request=async(suffix,{method='GET',data,token,as=0}={})=>{const headers=token?{Authorization:'Bearer '+token}:{cookie:'bm_session='+sessions[as].secret,Origin:origin,'x-csrf-token':sessions[as].csrf};if(data)headers['Content-Type']='application/json';const response=await fetch(endpoint+suffix,{method,headers,body:data?JSON.stringify(data):undefined});return {status:response.status,value:await response.json()};};
 let grant;
 try{
  await t.test('cookie session issues scoped local grant; viewer cannot compute; service token rejected',async()=>{
   const issued=await request('delegations',{method:'POST',data:{scopes:['read','compute'],expiresInSeconds:3600}});assert.equal(issued.status,201,JSON.stringify(issued));grant=issued.value;
   assert([403,404].includes((await request('delegations',{method:'POST',as:1,data:{scopes:['read','compute']}})).status));
   assert.equal((await request('evidence/'+evidence.id,{token:'A'.repeat(43)})).status,401);
   assert([403,404].includes((await request('evidence/'+evidence.id,{as:2})).status));
  });
  await t.test('read pages preserve missing/null/empty and exclude project notes',async()=>{const result=await request('evidence/'+evidence.id+'?limit=2',{token:grant.token});assert.equal(result.status,200);assert.deepEqual(result.value.records,rows.slice(0,2));assert.equal(result.value.next_offset,2);assert(!JSON.stringify(result).includes('must not export'));});
  const protocol=JSON.parse(await readFile(path.join(engine,'examples/protocol.json'),'utf8')),input={evidenceId:evidence.id,idempotencyKey:'roundtrip',protocol,network:{method:'bibliographic_coupling',counting:'full',normalization:'cosine',min_support:1,min_occurrence:1,min_weight:0}};
  let requested,completed;
  await t.test('one durable owner completes actual Python pipeline; replay same key and bytes',async()=>{
   requested=await request('jobs',{method:'POST',token:grant.token,data:input});assert.equal(requested.status,202,JSON.stringify(requested));
   const replay=await request('jobs',{method:'POST',token:grant.token,data:input});assert.equal(replay.value.id,requested.value.id);
   assert.equal((await request('jobs',{method:'POST',token:grant.token,data:{...input,network:{...input.network,min_support:2}}})).status,409);
   computations.start();for(let i=0;i<600;i++){completed=await request('jobs/'+requested.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(completed.value.status))break;await new Promise(r=>setTimeout(r,50));}
   assert.equal(completed.value.status,'succeeded',JSON.stringify(completed));const result=await request('results/'+completed.value.resultId,{token:grant.token});assert.equal(result.status,200);const graph=unwire(result.value.exchange,'graph');assert.equal(graph.nodes.length,4);assert.equal(graph.edges.length,1);assert(Math.abs(graph.edges[0].weight-1/Math.sqrt(2))<1e-12);assert(result.value.exchange.exact_study_archive.sha256);
   const sub=await store.subscription(users[0].id,requested.value.id);assert.equal(sub.job.attempt,1);assert.equal(JSON.parse(sub.job.checkpoint).execution_id,result.value.exchange.execution_id);
  });
  await t.test('official MCP SDK discovers and executes configured project tools',async()=>{
   const connectorConfig=path.join(root,'connector.json');await writeFile(connectorConfig,JSON.stringify({schema_version:'bnr.connector.v1',workspace_root:path.join(root,'connector'),snapshots:{},bibliomap_connections:{disposable:{origin,project_id:project.id,token_env:'BM_DISPOSABLE_DELEGATION'}}}));
   const output=await promisify(execFile)(path.join(engine,'.venv','Scripts','python.exe'),[path.resolve('scripts/multiuser/research-mcp-probe.py')],{env:{...process.env,PYTHONPATH:path.join(engine,'src'),PYTHONIOENCODING:'utf-8',BM_DISPOSABLE_DELEGATION:grant.token,BM_TEST_CONNECTOR_CONFIG:connectorConfig,BM_TEST_EVIDENCE:evidence.id,BM_TEST_JOB:requested.value.id},timeout:30000,windowsHide:true});
   const receipt=JSON.parse(output.stdout);assert.equal(receipt.official_sdk,true);
   const reopened=await fetch(origin+'/conservative-atlas/workspace-api/snapshots/'+receipt.finding_id,{headers:{cookie:'bm_session='+sessions[0].secret}});const snapshot=await reopened.json();assert.equal(reopened.status,200,JSON.stringify(snapshot));assert.equal(snapshot.packet.graph.nodes.length,4);assert.equal(snapshot.packet.graph.links.length,1);assert.equal(snapshot.packet.graph.stats.clusters,0);assert.equal(snapshot.packet.graph.nodes.find(n=>n.id==='W3').referenceMetadata,'missing');assert.equal(snapshot.packet.graph._backend,'independent-bnr');
  });
  await t.test('actual bounded source ingress and no-inference project research session is durable, viewer-readable and cancellable',async()=>{
   const wait=async created=>{assert.equal(created.status,202,JSON.stringify(created));for(let i=0;i<500;i++){const value=await request('jobs/'+created.value.id);if(value.value.status==='succeeded')return value.value.research;if(['failed','cancelled'].includes(value.value.status))assert.fail(JSON.stringify(value));await new Promise(r=>setTimeout(r,40));}assert.fail('Job polling timeout');};
   const bytes=Buffer.from('Participants rated their own leadership. μ exact supplied text.','utf8');
   const imported=await wait(await request('sources/import-begin',{method:'POST',data:{idempotencyKey:'m4-begin',arguments:{provider_id:'text',kind:'imported_text',work_id:'W1',content_bytes:bytes.length,content_sha256:digest(bytes),content_kind:'excerpt',provenance_note:'Synthetic integration fixture; not a real paper.'}}}));
   await wait(await request('sources/import-chunk',{method:'POST',data:{idempotencyKey:'m4-chunk',arguments:{upload_id:imported.upload_id,offset:0,data_base64:bytes.toString('base64')}}}));
   const source=await wait(await request('sources/import-extract',{method:'POST',data:{idempotencyKey:'m4-extract',arguments:{provider_id:'text',kind:'imported_text',work_id:'W1',upload_id:imported.upload_id}}}));assert.equal(source.status,'extracted');
   const created=await request('sessions',{method:'POST',data:{idempotencyKey:'m4-session',evidenceId:evidence.id,arguments:{question:'What was measured and by whom?',source_ids:[source.source_id],require_literature_specialist:true,max_tokens:50000,max_steps:20}}});
   const ready=await wait(created),jobStatus=await request('jobs/'+created.value.id),sessionId=jobStatus.value.sessionId;assert.equal(ready.state,'ready');assert(sessionId);
   const inventory=await request('sessions');assert(inventory.value.sessions.some(s=>s.id===sessionId));
   assert.equal((await request('sessions/'+sessionId,{as:1})).status,200);const page=await request('sources/'+source.source_id+'?limit=1',{as:1});assert.equal(page.status,200,JSON.stringify(page));assert.equal(page.value.segments[0].text,bytes.toString('utf8'));
   assert([403,404].includes((await request('sessions/'+sessionId+'/advance',{as:1,method:'POST',data:{idempotencyKey:'viewer-no',arguments:{}}})).status));
   const cancelled=await request('sessions/'+sessionId+'/cancel',{method:'POST',data:{idempotencyKey:'m4-cancel',arguments:{}}});assert.equal(cancelled.status,202,JSON.stringify(cancelled));assert.equal(cancelled.value.status,'cancel_requested');assert.equal((await request('sessions/'+sessionId)).value.state,'cancelled');
   const {cleanupReport}=await import('./maintenance.mjs');const cleanup=await cleanupReport(store,files),all=await store.subscription(users[0].id,created.value.id);assert(!cleanup.artifacts.some(a=>a.id===all.job.artifactId),'Completed research archive must not be a cleanup candidate');
  });
  await t.test('engine-owned native profiles execute through protected plans',async()=>{
   const step=(id,operation,settings,job_bindings={})=>({id,stage:'native',parameters:{profile:'bibliomap_native_v1',operation,settings},dependencies:{build_corpus:'corpus'},related_jobs:[],job_bindings,artifact_bindings:{}});
   const plan={schema_version:'bnr.engine-plan.v1',steps:[step('native-map','network',{method:'coupling',minimumShared:1,minimumCosine:0}),step('native-fit','clustering',{algorithm:'leiden',networkModel:'pairwise',resolution:.02,seed:42,trials:2},{native_graph_job:'native-map'}),step('native-roles','scientific-roles',{}, {native_graph_job:'native-fit'})]};
   const queued=await request('engine/jobs',{method:'POST',token:grant.token,data:{evidenceId:evidence.id,expectedEvidenceChecksum:blob.checksum,idempotencyKey:'native-shared-profile',protocol,plan}});assert.equal(queued.status,202,JSON.stringify(queued));
   let finished;for(let attempt=0;attempt<1200;attempt++){finished=await request('jobs/'+queued.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(finished.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(finished.value.status,'succeeded',JSON.stringify(finished));const page=await request('engine/results/'+finished.value.resultId+'?limit=100',{token:grant.token});assert.equal(page.status,200,JSON.stringify(page));assert.equal(page.value.results.length,3);
  });
  await t.test('all six bibliometric profiles execute through protected project plans',async()=>{
   const fixture=JSON.parse(await readFile(path.join(engine,'examples/bibliometric-fixture.json'),'utf8')),plan=JSON.parse(await readFile(path.join(engine,'examples/bibliometric-plan.json'),'utf8'));
   const retained=await files.put({works:fixture,exhausted:true,total:fixture.length,specification:{query:'R13 synthetic complete fixture'}}),artifact=await store.tx(true,tx=>store.registerArtifact(tx,{...retained,scope:'project:'+project.id,kind:'evidence'})),selected=await store.attachEvidence(users[0].id,project.id,artifact,{retrieved:fixture.length});
   const queued=await request('engine/jobs',{method:'POST',token:grant.token,data:{evidenceId:selected.id,expectedEvidenceChecksum:retained.checksum,idempotencyKey:'r13-all-profiles',protocol,plan}});assert.equal(queued.status,202,JSON.stringify(queued));
   let finished;for(let attempt=0;attempt<1600;attempt++){finished=await request('jobs/'+queued.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(finished.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(finished.value.status,'succeeded',JSON.stringify(finished));
   const page=await request('engine/results/'+finished.value.resultId+'?limit=100',{token:grant.token});assert.equal(page.status,200,JSON.stringify(page));assert.equal(page.value.results.length,17);
   const record=page.value.results.find(row=>row.step_id==='evolution');assert(record);
   let offset=0,entry;do{const more=await request('engine/results/'+finished.value.resultId+'?offset='+offset+'&limit=100',{token:grant.token});entry=more.value.files.find(file=>file.path===`jobs/${record.job_id}/bibliometrics.json`);offset=more.value.next_offset;}while(!entry&&offset!==null);
   assert(entry);const content=await request('engine/results/'+finished.value.resultId+'/artifacts/'+entry.index+'?max_bytes=65536',{token:grant.token});assert.equal(content.status,200);const evolution=JSON.parse(Buffer.from(content.value.data_base64,'base64').toString('utf8'));assert.equal(evolution.profile,'thematic_evolution_inclusion_legacy_v1');assert.equal(evolution.periods.length,2);
  });
  await t.test('separate reference metadata and native-to-core source/reference crosswalk compose',async()=>{
   const works=[1,2,3].map(i=>({id:'W'+i,title:'Citing '+i,referenced_works:['W901','W902']})),metadata=[{id:'W901',title:'Reference one'},{id:'W902',title:'Reference two'}],blob=await files.put({works,metadata,exhausted:false}),artifact=await store.tx(true,tx=>store.registerArtifact(tx,{...blob,scope:'project:'+project.id,kind:'evidence'})),selected=await store.attachEvidence(users[0].id,project.id,artifact,{retrieved:3});
   const step=(id,stage,parameters,dependencies={},job_bindings={})=>({id,stage,parameters,dependencies,job_bindings,related_jobs:[],artifact_bindings:{}}),native=(id,settings)=>step(id,'native',{profile:'bibliomap_native_v1',operation:'network',settings},{build_corpus:'corpus'});
   const fit={representation:'weighted_pairwise',optimizer:'leiden',objective:'cpm',resolution:.1,seeds:[42],iterations:2,compute_metrics:false};
   const plan={schema_version:'bnr.engine-plan.v1',steps:[step('metadata','build_corpus',{source_field:'reference_metadata'},{},{source_job:'corpus'}),native('native-ref',{method:'cocitation',threshold:1,support:1}),native('native-source',{method:'coupling',minimumShared:1,minimumCosine:0}),step('ref','construct_network',{method:'native_graph',representation:'preserve_pairwise'},{build_corpus:'corpus',audit_corpus:'audit'},{native_graph_job:'native-ref'}),step('source','construct_network',{method:'native_graph',representation:'preserve_pairwise'},{build_corpus:'corpus',audit_corpus:'audit'},{native_graph_job:'native-source'}),step('ref-fit','run_analysis',fit,{construct_network:'ref'}),step('source-fit','run_analysis',fit,{construct_network:'source'}),step('crosswalk','diagnostics',{operation:'source_reference_crosswalk'},{build_corpus:'corpus'},{source_network_job:'source',source_analysis_job:'source-fit',reference_network_job:'ref',reference_analysis_job:'ref-fit'})]};
   const queued=await request('engine/jobs',{method:'POST',token:grant.token,data:{evidenceId:selected.id,expectedEvidenceChecksum:blob.checksum,idempotencyKey:'reference-metadata-interop',protocol,plan}});assert.equal(queued.status,202,JSON.stringify(queued));let finished;
   for(let attempt=0;attempt<1200;attempt++){finished=await request('jobs/'+queued.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(finished.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(finished.value.status,'succeeded',JSON.stringify(finished));const {payload}=await integration.unified.result(integration.binding(await store.session(sessions[0].secret),project.id),finished.value.resultId),byStep=new Map(payload.manifest.results.map(item=>[item.step_id,item])),read=async(step,name)=>files.get(payload.manifest.files.find(file=>file.path===`jobs/${byStep.get(step).job_id}/${name}`).sha256);
   assert.equal((await read('ref','graph.json')).node_universe,'cited_works');assert.equal((await read('source','graph.json')).node_universe,'eligible_source_works');assert.deepEqual((await read('metadata','corpus.json')).map(row=>row.id),['W901','W902']);assert.equal((await files.get(payload.manifest.files.find(file=>file.path===`jobs/${payload.manifest.bootstrap.corpus.job_id}/corpus.json`).sha256)).length,3);
  });
  await t.test('unified plan publishes exact typed artifacts with protected manifest membership',async()=>{
   const step=(id,stage,parameters,dependencies,related_jobs=[])=>({id,stage,parameters,dependencies,related_jobs,job_bindings:{},artifact_bindings:{}});
   const plan={schema_version:'bnr.engine-plan.v1',steps:[step('map','construct_network',input.network,{build_corpus:'corpus',audit_corpus:'audit'}),step('fit','run_analysis',{representation:'weighted_pairwise',optimizer:'leiden',objective:'cpm',resolution:.1,seeds:[0],iterations:2,compute_metrics:false},{construct_network:'map'}),step('stats','diagnostics',{operation:'structural_metrics',metrics:['degree']},{construct_network:'map'},['corpus']),step('portable','export',{}, {},['corpus','audit','map','fit','stats'])]};
   const unifiedInput={evidenceId:evidence.id,expectedEvidenceChecksum:blob.checksum,idempotencyKey:'unified-roundtrip',protocol,plan};
   assert.equal((await request('engine/jobs',{method:'POST',token:grant.token,data:{...unifiedInput,expectedEvidenceChecksum:'0'.repeat(64)}})).status,409);
   const queued=await request('engine/jobs',{method:'POST',token:grant.token,data:unifiedInput});assert.equal(queued.status,202,JSON.stringify(queued));
   assert.equal((await request('engine/jobs',{method:'POST',token:grant.token,data:unifiedInput})).value.id,queued.value.id);
   let finished;
   for(let attempt=0;attempt<600;attempt++){finished=await request('jobs/'+queued.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(finished.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(finished.value.status,'succeeded',JSON.stringify(finished));
   const result=await request('engine/results/'+finished.value.resultId+'?limit=100',{token:grant.token});assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.value.results.length,4);
   let parquet=result.value.files.find(file=>file.path.endsWith('/nodes.parquet')),next=result.value.next_offset;while(!parquet&&next!==null){const more=await request('engine/results/'+finished.value.resultId+'?offset='+next+'&limit=100',{token:grant.token});parquet=more.value.files.find(file=>file.path.endsWith('/nodes.parquet'));next=more.value.next_offset;}assert(parquet);
   const page=await request('engine/results/'+finished.value.resultId+'/artifacts/'+parquet.index+'?max_bytes=4',{token:grant.token});assert.equal(page.status,200);assert.equal(Buffer.from(page.value.data_base64,'base64').toString(),'PAR1');
   assert.equal((await request('engine/results/'+finished.value.resultId+'/artifacts/999999',{token:grant.token})).status,404);
   assert([403,404].includes((await request('engine/results/'+finished.value.resultId,{as:2})).status));
   const root=await store.result(users[0].id,project.id,finished.value.resultId),payload=await files.get(root.artifact.checksum);
   const children=await store.tx(false,async tx=>(await tx.run('MATCH (:BMArtifact {id:$root})-[:DEPENDS_ON]->(child:BMArtifact {kind:"unified-byte"}) RETURN count(child) AS count',{root:root.artifact.id})).records[0].get('count'));
   assert(children>0);assert.equal(payload.operation,'research-unified');assert(!JSON.stringify(finished).includes('data_base64'));
   const empty=structuredClone(payload);empty.manifest.results=[];assert.throws(()=>integration.unified.check(empty),/exact requested plan/);
   const changedRuntime=structuredClone(payload);changedRuntime.manifest.runtime.software_versions.networkx='forged';await assert.rejects(integration.unified.verifyExecution(changedRuntime),/identity body/);
   const tamperJob=async change=>{
    const altered=structuredClone(payload),ref=altered.manifest.results[0],name='jobs/'+ref.job_id+'/result.json',position=altered.manifest.files.findIndex(file=>file.path===name),record=await files.get(altered.manifest.files[position].sha256);change(record);
    const replacement=await files.putBytes(Buffer.from(JSON.stringify(record)),{format:'json',mediaType:altered.typed_artifacts[position].mediaType});
    altered.typed_artifacts[position]=replacement;altered.manifest.files[position]={...altered.manifest.files[position],sha256:replacement.checksum,bytes:replacement.bytes};ref.result_sha256=replacement.checksum;
    const seal=altered.manifest.files.findIndex(file=>file.path==='jobs/'+ref.job_id+'/result-integrity.json'),integrity=await files.putBytes(Buffer.from(JSON.stringify({sha256:replacement.checksum})),{format:'json',mediaType:altered.typed_artifacts[seal].mediaType});
    altered.typed_artifacts[seal]=integrity;altered.manifest.files[seal]={...altered.manifest.files[seal],sha256:integrity.checksum,bytes:integrity.bytes};altered.manifest.total_bytes=altered.manifest.files.reduce((sum,file)=>sum+file.bytes,0);
    return altered;
   };
   await assert.rejects(integration.unified.verifyExecution(await tamperJob(record=>record.state='failed')),/identity\/state/);
   await assert.rejects(integration.unified.verifyExecution(await tamperJob(record=>record.parameters.min_support=999)),/settings|context\/parameter/);
   await assert.rejects(integration.unified.verifyExecution(await tamperJob(record=>record.runtime_source[0].sha256='0'.repeat(64))),/runtime source/);
   await assert.rejects(integration.unified.verifyExecution(await tamperJob(record=>record.runtime_source[1]=structuredClone(record.runtime_source[0]))),/runtime source/);
   await assert.rejects(integration.unified.verifyExecution(await tamperJob(record=>record.software_versions.networkx='changed')),/dependency versions/);

   const continuation={...unifiedInput,idempotencyKey:'unified-parent-continuation',parentResultId:finished.value.resultId,expectedParentChecksum:root.artifact.checksum,parentBindings:{prior_map:'map'},plan:{schema_version:'bnr.engine-plan.v1',steps:[step('fit','run_analysis',{representation:'weighted_pairwise',optimizer:'leiden',objective:'cpm',resolution:.2,seeds:[42],iterations:2,compute_metrics:false},{construct_network:'prior_map'})]}};
   assert.equal((await request('engine/jobs',{method:'POST',token:grant.token,data:{...continuation,expectedParentChecksum:'0'.repeat(64)}})).status,409);
   const child=await request('engine/jobs',{method:'POST',token:grant.token,data:continuation});assert.equal(child.status,202,JSON.stringify(child));let continued;
   for(let attempt=0;attempt<1200;attempt++){continued=await request('jobs/'+child.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(continued.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(continued.value.status,'succeeded',JSON.stringify(continued));
   const inherited=await integration.unified.result(integration.binding(await store.session(sessions[0].secret),project.id),continued.value.resultId);
   assert.deepEqual(inherited.payload.manifest.bootstrap.corpus,payload.manifest.bootstrap.corpus);assert.notEqual(inherited.payload.manifest.results[0].job_id,payload.manifest.results[1].job_id);
   assert.equal((await request('engine/jobs',{method:'POST',token:grant.token,data:continuation})).value.id,child.value.id);

   const binding=integration.binding(await store.session(sessions[0].secret),project.id);
   const [attachment]=await prepareAttachments(integration,binding,[{resultId:finished.value.resultId,relationship:'same_evidence',step:'fit',run:0}],evidence.id);
   assert.equal(attachment.selection.job_id,payload.manifest.results[1].job_id);assert(attachment.documents.some(doc=>doc.name==='analysis-results.json'));assert(!JSON.stringify(attachment).includes('runtime-source'));
   await assert.rejects(()=>prepareAttachments(integration,binding,[{resultId:finished.value.resultId,relationship:'same_evidence'}],evidence.id),/explicit retained engine step/);
   assert.equal((await request('engine/jobs',{method:'POST',token:grant.token,data:{...continuation,idempotencyKey:'changed-eligibility',eligibility:{year_min:2000}}})).status,409);
   const zip=payload.manifest.files.find(file=>file.path.endsWith('/evidence.zip')),archive=await readFile(files.location(zip.sha256));
   const begin=await request('engine/imports/begin',{method:'POST',token:grant.token,data:{idempotencyKey:'portable-upload',archive_sha256:zip.sha256,archive_bytes:archive.length,max_expanded_bytes:64*1024**2}});assert.equal(begin.status,200,JSON.stringify(begin));
   for(let offset=0;offset<archive.length;offset+=128*1024){const chunk=await request('engine/imports/chunk',{method:'POST',token:grant.token,data:{uploadId:begin.value.id,offset,data_base64:archive.subarray(offset,offset+128*1024).toString('base64')}});assert.equal(chunk.status,200,JSON.stringify(chunk));}
   const upload=await store.tx(false,async tx=>(await tx.run('MATCH (item:BMStudyUpload {id:$id}) RETURN item',{id:begin.value.id})).records[0].get('item').properties),candidates=await cleanupReport(store,files);for(const chunk of JSON.parse(upload.chunks))assert(!candidates.files.some(file=>file.checksum===chunk.checksum));
   const importing=await request('engine/imports/finish',{method:'POST',token:grant.token,data:{uploadId:begin.value.id,idempotencyKey:'portable-import',corpusJobId:payload.manifest.bootstrap.corpus.job_id,auditJobId:payload.manifest.bootstrap.audit.job_id}});assert.equal(importing.status,202,JSON.stringify(importing));let importedJob;
   for(let attempt=0;attempt<1200;attempt++){importedJob=(await store.subscription(users[0].id,importing.value.id)).job;if(['succeeded','failed','cancelled'].includes(importedJob.state))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(importedJob.state,'succeeded',JSON.stringify(importedJob));const retainedImport=await store.artifact(importedJob.artifactId),beforePoll=await cleanupReport(store,files);assert(!beforePoll.files.some(file=>file.checksum===retainedImport.checksum));
   const imported=await request('jobs/'+importing.value.id,{token:grant.token});assert.equal(imported.value.import.compute_executed,false);assert(imported.value.import.evidenceId);
   const original=await integration.unified.result(binding,imported.value.resultId);assert.equal(original.payload.manifest.bootstrap.corpus.job_id,payload.manifest.bootstrap.corpus.job_id);await integration.unified.verifyExecution(original.payload);
   const importedEvidence=await store.evidence(users[0].id,project.id,imported.value.import.evidenceId),resume=await request('engine/jobs',{method:'POST',token:grant.token,data:{...continuation,evidenceId:importedEvidence.id,expectedEvidenceChecksum:importedEvidence.artifact.checksum,idempotencyKey:'continue-imported',parentResultId:imported.value.resultId,expectedParentChecksum:original.reference.artifact.checksum,parentBindings:{prior_map:payload.manifest.results[0].job_id}}});assert.equal(resume.status,202,JSON.stringify(resume));let resumed;
   for(let attempt=0;attempt<1200;attempt++){resumed=await request('jobs/'+resume.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(resumed.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(resumed.value.status,'succeeded',JSON.stringify(resumed));
   const failing=await request('engine/jobs',{method:'POST',token:grant.token,data:{...unifiedInput,idempotencyKey:'bounded-failure',protocol:{...protocol,budget:{...protocol.budget,max_pairs:1}},plan:{schema_version:'bnr.engine-plan.v1',steps:[{...plan.steps[0],parameters:{method:'direct_citation',counting:'full',normalization:'raw',min_support:1,min_occurrence:1,min_weight:0}}]}}});assert.equal(failing.status,202,JSON.stringify(failing));let failed;
   for(let attempt=0;attempt<600;attempt++){failed=await request('jobs/'+failing.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(failed.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(failed.value.status,'failed',JSON.stringify(failed));const failedJob=(await store.subscription(users[0].id,failing.value.id)).job,failedInput=await store.artifact(failedJob.inputArtifact),failureCleanup=await cleanupReport(store,files);assert(!failureCleanup.files.some(file=>file.checksum===failedInput.checksum));
   const retry=await request('engine/jobs',{method:'POST',token:grant.token,data:{...unifiedInput,idempotencyKey:'explicit-retry',retryOf:failing.value.id,plan:{schema_version:'bnr.engine-plan.v1',steps:[plan.steps[0]]}}});assert.equal(retry.status,202,JSON.stringify(retry));let retried;
   for(let attempt=0;attempt<600;attempt++){retried=await request('jobs/'+retry.value.id,{token:grant.token});if(['succeeded','failed','cancelled'].includes(retried.value.status))break;await new Promise(resolve=>setTimeout(resolve,50));}
   assert.equal(retried.value.status,'succeeded',JSON.stringify(retried));const retryResult=await integration.unified.result(binding,retried.value.resultId);assert.equal(JSON.parse(retryResult.payload.input_binding.request.input_json).retry.subscription_id,failing.value.id);assert(retryResult.payload.manifest.files.some(file=>file.path==='retry-binding.json'));
   const unrelated=await store.createProject(users[0].id,'Unified other project');assert([403,404].includes((await fetch(endpoint.replace(project.id,unrelated.id)+'engine/results/'+finished.value.resultId,{headers:{cookie:'bm_session='+sessions[0].secret}})).status));

  });
  await t.test('project mismatch and forged nested path rejected; queued cancellation persists',async()=>{
   const other=await store.createProject(users[0].id,'Other fixture project');const response=await fetch(endpoint.replace(project.id,other.id)+'evidence/'+evidence.id,{headers:{Authorization:'Bearer '+grant.token}});assert.equal(response.status,403);
   assert.equal((await request('jobs',{method:'POST',token:grant.token,data:{...input,idempotencyKey:'bad-path',network:{...input.network,path:'C:/untrusted'}}})).status,400);
   clearInterval(computations.timer);const queued=await request('jobs',{method:'POST',token:grant.token,data:{...input,idempotencyKey:'cancelled-attempt'}});assert.equal(queued.status,202);assert.equal((await request('jobs/'+queued.value.id+'/cancel',{method:'POST',token:grant.token,data:{}})).status,200);assert.equal((await request('jobs/'+queued.value.id,{token:grant.token})).value.status,'cancelled');
  });
  await t.test('live membership/session/grant revocation applies to status and result',async()=>{
   await request('delegations/'+grant.id,{method:'DELETE'});assert.equal((await request('jobs/'+requested.value.id,{token:grant.token})).status,403);assert.equal((await request('results/'+completed.value.resultId,{token:grant.token})).status,403);
   const other=await request('delegations',{method:'POST',data:{scopes:['read']}});await store.logout(sessions[0].secret);assert.equal((await request('evidence/'+evidence.id,{token:other.value.token})).status,401);
  });
 }finally{await computations.close();http.close();await once(http,'close');await legacy.close();await rm(root,{recursive:true,force:true});}
});
