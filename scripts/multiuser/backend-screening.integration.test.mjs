import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {once} from 'node:events';
import {Neo4jStore} from '../../neo4j-store.mjs';
import {MultiuserStore} from './store.mjs';
import {FileArtifacts} from './artifacts.mjs';
import {ResearchIntegration} from './research.mjs';
import {createMultiuserServer} from './http.mjs';
import {cleanupReport} from './maintenance.mjs';
import {identity,digest,canonical,error} from './core.mjs';
import {preparePacket,recordKey,SCREENING,validateRecommendations} from './corpus-screening-core.mjs';

// This suite only admits the explicitly designated, disposable screening database.
// It does not launch workers, perform inference, or modify application workspaces.
const uri=process.env.BIBLIOMAP_SCREENING_TEST_URI;
test('screening real database: exact observations, policy races and portable decisions',{
 skip:!uri,timeout:180000
},async t=>{
 assert.equal(uri,'bolt://127.0.0.1:17787','Never target a live or rehearsal database');
 assert.equal(process.env.BIBLIOMAP_SCREENING_TEST_DISPOSABLE,'1');
 const legacy=Neo4jStore.fromEnvironment({NEO4J_URI:uri,NEO4J_USERNAME:'neo4j',NEO4J_PASSWORD:process.env.BIBLIOMAP_SCREENING_TEST_PASSWORD,NEO4J_DATABASE:'neo4j'});
 const store=new MultiuserStore(legacy),directory=await mkdtemp(path.join(os.tmpdir(),'bibliomap-screening-review-')),files=new FileArtifacts(directory);
 await files.init(path.resolve('public'));await store.init();
 const issuer='https://screening.fixture.test/'+randomUUID(),users=[];
 for(const subject of ['owner','outsider','viewer']){
  const user={id:identity(issuer,subject),issuer,subject,name:subject,email:subject+'@fixture.test',enabled:true,admin:false},session={id:randomUUID(),userId:identity(issuer,subject),expiresAt:Date.now()+3600000,csrf:randomUUID()};
  await store.tx(true,tx=>tx.run('CREATE (user:BMUser) SET user=$user CREATE (session:BMSession) SET session=$session',{user,session}));users.push({user,session});
 }
 const computations={store,files,modelProfile:async()=>digest('fixture-model-profile')},runner={identity:{version:'synthetic-no-inference'},nativeModels:{description:{preset_id:'synthetic-only'}},nativeModelBudget:{memory_mb:4096,threads:1,max_seconds:120}};
 const integration=new ResearchIntegration(store,files,computations,runner),service=integration.screening;
 await integration.auth.init();await service.init();
 const binding=(person,project)=>({userId:person.user.id,issuer,sessionId:person.session.id,projectId:project.id});
 const scope={question:'Which exact software observations belong in the synthetic study?',inclusion:['Contains saved software evidence'],exclusion:['Explicitly unrelated'],context:{fixture:true}};
 const source=Array.from({length:57},(_,i)=>({id:i<2?'duplicate-id':i===2?null:'source-'+i,title:'Synthetic software observation '+i,abstract:'Saved software evidence for physical record '+i,publication_year:2000+i%20,referenced_works:[]}));
 const origin={source:'skill_subagent',agentId:'synthetic-screening-reviewer',taskId:'fixture-task',model:'no-inference-fixture',receipt:'fixture-receipt'};
 async function fixture(records=source){
  const project=await store.createProject(users[0].user.id,'Screening fixture '+randomUUID()),snapshot={works:structuredClone(records),metadata:[],retrievedAt:'2026-10-27T00:00:00Z',publicEvidence:false};
  const blob=await files.put(snapshot),artifactId=await store.tx(true,tx=>store.registerArtifact(tx,{...blob,scope:'project:'+project.id,kind:'evidence'})),evidence=await store.attachEvidence(users[0].user.id,project.id,artifactId,{query:'Synthetic fixture',retrieved:records.length}),b=binding(users[0],project);
  const summary=await service.create(b,{evidenceId:evidence.id,expectedEvidenceChecksum:blob.checksum,criteria:scope,eligibility:{}});
  return {project,snapshot,blob,evidence,b,summary};
 }
 const advice=(packet,index,recommendation='include')=>({record_index:index,record_key:recordKey(packet.source_records_sha256,index),recommendation,reason:'Synthetic advice, not a scientific judgment',evidence:recommendation==='uncertain'?[]:[{field:'abstract',quote:JSON.parse(packet.source_records_json)[index].abstract}]});
 const submit=(s,idempotencyKey)=>({expectedCaseChecksum:s.caseChecksum,expectedPolicyRevision:s.policyRevision,idempotencyKey});
 try{
  await t.test('full paging retains physical duplicates and invalid IDs; decision CAS and apply affect only exact row',async()=>{
   const f=await fixture(),id=f.summary.caseId;assert.equal(f.summary.counts.total,57);
   const pages=[];for(let offset=0;offset<57;offset+=20)pages.push(await service.records(f.b,id,{offset,limit:20}));
   const rows=pages.flatMap(p=>p.records);assert.deepEqual(rows.map(r=>r.recordIndex),Array.from({length:57},(_,i)=>i));assert.equal(new Set(rows.map(r=>r.recordKey)).size,57);assert.notEqual(rows[0].recordKey,rows[1].recordKey);assert.equal(rows[2].raw.id,null);assert.equal(pages[2].nextOffset,null);
   const saved=await service.decide(f.b,id,{expectedRevision:0,decisions:[{recordKey:rows[1].recordKey,decision:'exclude',note:'Exclude only the second physical observation'},{recordKey:rows[2].recordKey,decision:'include',note:'Null identity is still a separate observation'}]});
   assert.equal(saved.revision,1);assert.deepEqual([saved.counts.kept,saved.counts.excluded,saved.counts.unreviewed],[1,1,55]);
   await assert.rejects(service.decide(f.b,id,{expectedRevision:0,decisions:[]}),{status:409});
   const filtered=await service.records(f.b,id,{decision:'exclude',limit:10});assert.equal(filtered.total,1);assert.equal(filtered.records[0].recordIndex,1);
   const beforeWorkspace=await store.workspace(f.b.userId,f.project.id),applied=await service.apply(f.b,id,{expectedRevision:1,expectedEvidenceChecksum:f.blob.checksum,screeningRevision:0}),ref=await store.evidence(f.b.userId,f.project.id,applied.evidenceId),derived=await files.get(ref.artifact.checksum);
   assert.equal(derived.works.length,56);assert.equal(derived.works[0].title,source[0].title);assert(!derived.works.some(row=>row.title===source[1].title));assert.deepEqual((await files.get(f.blob.checksum)).works,source);assert.deepEqual(await store.workspace(f.b.userId,f.project.id),beforeWorkspace);
  });
  await t.test('invalid and empty imports latch skill policy and preserve separately merged advice',async()=>{
   const f=await fixture(),id=f.summary.caseId,packet=await service.packet(f.b,id),bad=advice(packet,0);bad.evidence[0].quote='Absent from saved observation';
   await assert.rejects(service.importRecommendations(f.b,id,{...submit(f.summary,'invalid-row'),recommendations:[bad],provenance:origin}),{status:422});
   let s=await service.summary(f.b,id);assert.equal(s.recommendationSource,'skill_subagent');assert.equal(s.localAiAllowed,false);assert.equal(s.policyRevision,1);assert.equal(s.counts.recommended,0);
   s=await service.importRecommendations(f.b,id,{...submit(s,'first-chunk'),recommendations:[advice(packet,0)],provenance:origin});
   s=await service.importRecommendations(f.b,id,{...submit(s,'second-chunk'),recommendations:[advice(packet,1,'exclude')],provenance:origin});
   const replay={...submit(s,'second-chunk'),recommendations:[advice(packet,1,'exclude')],provenance:origin};const before=s.recommendationRevision;s=await service.importRecommendations(f.b,id,replay);assert.equal(s.recommendationRevision,before);
   s=await service.importRecommendations(f.b,id,{...submit(s,'empty-chunk'),recommendations:[],provenance:origin});assert.equal(s.counts.recommended,2);assert.equal(s.revision,0);assert.equal(s.counts.excluded,0);assert.equal(s.localAiAllowed,false);
   const retained=await service.packet(f.b,id);assert.deepEqual(retained.recommendations.map(r=>r.record_index).sort((a,b)=>a-b),[0,1]);assert.equal(retained.decisions.length,0);
   await assert.rejects(service.submitLocal(f.b,id,submit(s,'must-never-run')),{status:409});
  });
  await t.test('portable applied subset retains recorded decisions, source latch and exact submission binding',async()=>{
   const packet=preparePacket(source,scope,{});packet.recommendations=[advice(packet,0)];packet.provenance=origin;packet.decisions=[{record_key:recordKey(packet.source_records_sha256,1),decision:'exclude',note:'Previously recorded explicit decision'}];
   const f=await fixture(source.filter((_,i)=>i!==1)),adopted=await service.adopt(f.b,f.evidence.id,f.blob.checksum,packet,'portable-subset');
   assert.equal(adopted.counts.total,57);assert.equal(adopted.counts.excluded,1);assert.equal(adopted.revision,1);assert.equal(adopted.localAiAllowed,false);
   const reopened=await service.packet(f.b,adopted.caseId);assert.deepEqual(reopened.decisions,packet.decisions);assert.equal(reopened.source_records_json,packet.source_records_json);
   const selected=await service.forSubmission(f.b,{caseId:adopted.caseId,caseChecksum:adopted.caseChecksum},await store.evidence(f.b.userId,f.project.id,f.evidence.id),f.snapshot,{question:scope.question},{});assert.deepEqual(selected.packet.decisions,packet.decisions);
   const again=await service.adopt(f.b,f.evidence.id,f.blob.checksum,packet,'portable-subset');assert.equal(again.caseId,adopted.caseId);assert.equal(again.revision,1);
  });
  await t.test('portable history versions remain distinct and default creation cannot resume local assessment around imported advice',async()=>{
   const f=await fixture(source.slice(0,3)),base=preparePacket(source.slice(0,3),scope,{}),first={...base,recommendations:[advice(base,0)],provenance:origin,decisions:[{record_key:recordKey(base.source_records_sha256,1),decision:'exclude',note:'Version one recorded decision'}]},second={...base,recommendations:[advice(base,2)],provenance:{...origin,taskId:'fixture-version-two'},decisions:[{record_key:recordKey(base.source_records_sha256,2),decision:'exclude',note:'Version two recorded decision'}]};
   const a=await service.adopt(f.b,f.evidence.id,f.blob.checksum,first,'history-one',{scopeSuffix:'portable:'+digest(first)}),b=await service.adopt(f.b,f.evidence.id,f.blob.checksum,second,'history-two',{scopeSuffix:'portable:'+digest(second)});assert.notEqual(a.caseId,b.caseId);assert.notEqual(a.caseId,f.summary.caseId);
   assert.deepEqual((await service.packet(f.b,a.caseId)).decisions,first.decisions);assert.deepEqual((await service.packet(f.b,b.caseId)).decisions,second.decisions);assert.equal(a.localAiAllowed,false);assert.equal(b.localAiAllowed,false);assert.equal((await service.summary(f.b,f.summary.caseId)).revision,0);
   try{const reopened=await service.create(f.b,{evidenceId:f.evidence.id,expectedEvidenceChecksum:f.blob.checksum,criteria:scope,eligibility:{}});assert.equal(reopened.localAiAllowed,false);}catch(problem){assert.equal(problem.status,409);assert.match(problem.message,/saved screening|imported/i);}
  });
  await t.test('an imported skill version suppresses a matching older local case while preserving its human decisions and unrelated scope',async()=>{
   const f=await fixture(source.slice(0,3)),packet=await service.packet(f.b,f.summary.caseId),decision={recordKey:recordKey(packet.source_records_sha256,1),decision:'exclude',note:'Original human decision must survive'};
   let old=await service.decide(f.b,f.summary.caseId,{expectedRevision:0,decisions:[decision]});const active=await service.submitLocal(f.b,old.caseId,submit(old,'old-active'));old=await service.summary(f.b,old.caseId);const oldPolicy=old.policyRevision;
   const other=await service.create(f.b,{evidenceId:f.evidence.id,expectedEvidenceChecksum:f.blob.checksum,criteria:{...scope,question:'A distinct research scope'},eligibility:{}}),otherRun=await service.submitLocal(f.b,other.caseId,submit(other,'other-scope-active'));
   const imported={...packet,recommendations:[advice(packet,0)],provenance:origin},adopted=await service.adopt(f.b,f.evidence.id,f.blob.checksum,imported,'import-over-old',{scopeSuffix:'portable:'+digest(imported)});
   assert.notEqual(adopted.caseId,old.caseId);const updated=await service.summary(f.b,old.caseId);assert.equal(updated.localAiAllowed,false);assert.equal(updated.recommendationSource,'skill_subagent');assert(updated.policyRevision>oldPolicy);assert.equal(updated.revision,1);assert.equal(updated.counts.excluded,1);
   assert.equal((await store.subscription(f.b.userId,active.id)).subscription.cancelled,true);assert.equal((await store.subscription(f.b.userId,otherRun.id)).subscription.cancelled,false);assert.equal((await service.summary(f.b,other.caseId)).localAiAllowed,true);
   await assert.rejects(service.submitLocal(f.b,old.caseId,submit(updated,'must-not-fill-old')),{status:409});await assert.rejects(store.tx(true,tx=>service.publication({id:randomUUID()},{authorization:f.b,caseId:old.caseId,caseChecksum:old.caseChecksum,policyRevision:oldPolicy,advice:[advice(packet,0)],provenance:{source:'local_model'}},tx)),{status:409});
   assert.deepEqual((await service.packet(f.b,old.caseId)).decisions,[{record_key:decision.recordKey,decision:'exclude',note:decision.note}]);
  });
  await t.test('an analysis cannot silently attach decisions newer than its reviewed screening revision',async()=>{
   const f=await fixture(source.slice(0,3)),packet=await service.packet(f.b,f.summary.caseId),reference=await store.evidence(f.b.userId,f.project.id,f.evidence.id);
   const checksum=(await store.tx(false,tx=>tx.run('MATCH (item:BMScreeningCase {id:$id}) RETURN item.packetChecksum AS checksum',{id:f.summary.caseId}))).records[0].get('checksum');
   const originalGet=files.get.bind(files),originalLock=store.lock.bind(store);let enterRead,releaseRead,attemptEdit,blocked=false,lockCount=0;
   const entered=new Promise(resolve=>{enterRead=resolve;}),released=new Promise(resolve=>{releaseRead=resolve;}),attempted=new Promise(resolve=>{attemptEdit=resolve;});
   // Hold the immutable packet read while a real second DB transaction attempts
   // to edit the same case. The shared project lock must serialize these reads.
   files.get=async(value,...args)=>{if(value===checksum&&!blocked){blocked=true;enterRead();await released;}return originalGet(value,...args);};
   store.lock=async(tx,id)=>{if(id==='project:'+f.project.id&&++lockCount===2)attemptEdit();return originalLock(tx,id);};
   try{
    const reading=service.forSubmission(f.b,{caseId:f.summary.caseId,caseChecksum:f.summary.caseChecksum,revision:0},reference,f.snapshot,{question:scope.question},{});await entered;
    const editing=service.decide(f.b,f.summary.caseId,{expectedRevision:0,decisions:[{recordKey:recordKey(packet.source_records_sha256,1),decision:'exclude',note:'Concurrent human edit'}]});await attempted;releaseRead();
    const result=await reading;assert.deepEqual(result.packet.decisions,[],'Revision0 must not silently freeze revision1 human decisions');assert.equal((await editing).revision,1);
    await assert.rejects(service.forSubmission(f.b,{caseId:f.summary.caseId,revision:0},reference,f.snapshot,{question:scope.question},{}),{status:409});
   }finally{releaseRead();files.get=originalGet;store.lock=originalLock;}
  });
  await t.test('concurrent local admissions reserve one batch; source switch cancels only owned subscriptions and blocks stale publication',async()=>{
   const f=await fixture(),other=await fixture();let s=f.summary;
   const first=await service.submitLocal(f.b,s.caseId,submit(s,'initial'));const initial=await store.subscription(f.b.userId,first.id);assert.equal(initial.job.resource,'model');
   await store.tx(true,tx=>tx.run('MATCH (job:BMJob {id:$id}) SET job.state="failed",job.error="Synthetic retry fixture"',{id:initial.job.id}));
   s=await service.summary(f.b,s.caseId);assert.equal(s.policyRevision,1);
   const concurrent=await Promise.allSettled(['concurrent-a','concurrent-b'].map(k=>service.submitLocal(f.b,s.caseId,submit(s,k)))),fulfilled=concurrent.filter(v=>v.status==='fulfilled');assert(fulfilled.length>=1);
   const active=(await store.tx(false,tx=>tx.run('MATCH (run:BMScreeningRun {caseId:$id}),(sub:BMSubscription {id:run.subscriptionId,cancelled:false})-[:SUBSCRIBES]->(job:BMJob) WHERE job.state IN ["queued","running"] RETURN sub.id AS id',{id:s.caseId}))).records;assert.equal(active.length,1);
   const unrelated=await service.submitLocal(other.b,other.summary.caseId,submit(other.summary,'other-case'));
   const priorPolicy=s.policyRevision;s=await service.chooseSource(f.b,s.caseId,{expectedPolicyRevision:priorPolicy,source:'skill_subagent'});assert.equal(s.localAiAllowed,false);
   assert.equal((await store.subscription(f.b.userId,active[0].get('id'))).subscription.cancelled,true);assert.equal((await store.subscription(other.b.userId,unrelated.id)).subscription.cancelled,false);
   await assert.rejects(store.tx(true,tx=>service.assertPolicy(f.b,s.caseId,priorPolicy,tx)),{status:409});
   const packet=await service.packet(f.b,s.caseId);await assert.rejects(store.tx(true,tx=>service.publication({id:randomUUID()},{authorization:f.b,caseId:s.caseId,caseChecksum:s.caseChecksum,policyRevision:priorPolicy,advice:[advice(packet,0)],provenance:{source:'local_model'}},tx)),{status:409});assert.equal((await service.summary(f.b,s.caseId)).counts.recommended,0);
  });
  await t.test('project isolation, viewer permissions and revoked session apply to all retained screening reads/writes',async()=>{
   const f=await fixture(),outsiderProject=await store.createProject(users[1].user.id,'Other fixture project'),outsider=binding(users[1],outsiderProject);
   await assert.rejects(service.summary(outsider,f.summary.caseId),{status:404});await assert.rejects(service.records(outsider,f.summary.caseId),{status:404});
   await store.tx(true,tx=>tx.run('MATCH (user:BMUser {id:$userId}),(project:BMProject {id:$projectId}) CREATE (member:BMMembership {id:$id,userId:$userId,projectId:$projectId,role:"viewer"}) CREATE (user)-[:HAS_MEMBERSHIP]->(member)-[:IN_PROJECT]->(project)',{userId:users[2].user.id,projectId:f.project.id,id:digest([users[2].user.id,f.project.id])}));
   const viewer=binding(users[2],f.project);assert.equal((await service.summary(viewer,f.summary.caseId)).localAiAllowed,false);assert.equal((await service.records(viewer,f.summary.caseId)).records.length,50);
   await assert.rejects(service.decide(viewer,f.summary.caseId,{expectedRevision:0,decisions:[]}),{status:404});await assert.rejects(service.chooseSource(viewer,f.summary.caseId,{expectedPolicyRevision:0,source:'skill_subagent'}),{status:404});
   await store.tx(true,tx=>tx.run('MATCH (session:BMSession {id:$id}) SET session.expiresAt=0',{id:users[2].session.id}));await assert.rejects(service.packet(viewer,f.summary.caseId),{status:401});
  });
  await t.test('an empty corpus and an explicitly all-excluded corpus remain representable',async()=>{
   const empty=await fixture([]);assert.equal(empty.summary.counts.total,0);const page=await service.records(empty.b,empty.summary.caseId);assert.deepEqual(page.records,[]);assert.equal(page.nextOffset,null);
   const completed=await service.submitLocal(empty.b,empty.summary.caseId,submit(empty.summary,'empty-local'));assert.equal(completed.complete,true);
   const all=await fixture(source.slice(0,3)),packet=await service.packet(all.b,all.summary.caseId),decisions=source.slice(0,3).map((_,i)=>({recordKey:recordKey(packet.source_records_sha256,i),decision:'exclude',note:'Synthetic explicit exclusion'}));
   const updated=await service.decide(all.b,all.summary.caseId,{expectedRevision:0,decisions});assert.equal(updated.counts.retained,0);
   const applied=await service.apply(all.b,all.summary.caseId,{expectedRevision:1,expectedEvidenceChecksum:all.blob.checksum,screeningRevision:0}),ref=await store.evidence(all.b.userId,all.project.id,applied.evidenceId);assert.deepEqual((await files.get(ref.artifact.checksum)).works,[]);
  });
  await t.test('a second editor cannot borrow or cancel another editor’s active local subscription',async()=>{
   const f=await fixture(),second=users[1];await store.tx(true,tx=>tx.run('MATCH (user:BMUser {id:$userId}),(project:BMProject {id:$projectId}) CREATE (member:BMMembership {id:$id,userId:$userId,projectId:$projectId,role:"editor"}) CREATE (user)-[:HAS_MEMBERSHIP]->(member)-[:IN_PROJECT]->(project)',{userId:second.user.id,projectId:f.project.id,id:digest([second.user.id,f.project.id])}));
   const initial=await service.submitLocal(f.b,f.summary.caseId,submit(f.summary,'owner-batch')),other=binding(second,f.project),summary=await service.summary(other,f.summary.caseId);
   assert.equal(summary.activeJob.owned,false);assert.equal(summary.activeJob.id,null);
   await assert.rejects(service.submitLocal(other,f.summary.caseId,submit(summary,'borrowed-batch')),problem=>problem.status===409&&/team member/i.test(problem.message));
   await assert.rejects(integration.cancel(other,initial.id),{status:404});assert.equal((await store.subscription(f.b.userId,initial.id)).subscription.cancelled,false);
   const owner=await service.summary(f.b,f.summary.caseId);assert.equal(owner.activeJob.id,initial.id);assert.equal(owner.activeJob.owned,true);
  });
  await t.test('cleanup retains active case input, human decisions and imported recommendation provenance',async()=>{
   const f=await fixture(),packet=await service.packet(f.b,f.summary.caseId);let s=await service.decide(f.b,f.summary.caseId,{expectedRevision:0,decisions:[{recordKey:recordKey(packet.source_records_sha256,1),decision:'exclude',note:'A retained decision receipt'}]});
   s=await service.importRecommendations(f.b,s.caseId,{...submit(s,'retention-import'),recommendations:[advice(packet,0)],provenance:origin});
   const retained=(await store.tx(false,tx=>tx.run('MATCH (:BMScreeningCase {id:$id})-[:USES]->(artifact:BMArtifact) RETURN artifact.id AS id',{id:s.caseId}))).records.map(row=>row.get('id'));assert(retained.length>=4);
   const report=await cleanupReport(store,files),removable=new Set(report.artifacts.map(a=>a.id));assert.deepEqual(retained.filter(id=>removable.has(id)),[],'A current screening packet or receipt must never be a cleanup candidate');
   assert.equal((await service.packet(f.b,s.caseId)).recommendations.length,1);
  });
  await t.test('actual local run assembly and publication retain model evidence bytes as artifact dependencies',async()=>{
   const f=await fixture(),queued=await service.submitLocal(f.b,f.summary.caseId,submit(f.summary,'model-evidence')),subscription=await store.subscription(f.b.userId,queued.id),inputRef=await store.artifact(subscription.job.inputArtifact),input=await files.get(inputRef.checksum),packet=await service.packet(f.b,f.summary.caseId);
   const child=await files.put({fixture:true,kind:'synthetic-native-input-prompt-and-text-evidence'}),produced={recommendations:input.screening.records.map(row=>advice(packet,row.record_index)),operatorIdentity:digest('fixture-model-profile'),model_execution:{input_sha256:digest('synthetic-input'),manifest:{receipt_sha256:digest('synthetic-receipt')}},typed_artifacts:[{...child,path:'native-input.json'}]};
   // Invoke the real run method body with inference alone replaced by a fixed
   // synthetic model value. Then use actual publication and retention queries.
   const sourceText=await readFile(new URL('./research-screening.mjs',import.meta.url),'utf8'),start=sourceText.indexOf(' async run('),end=sourceText.indexOf(' async publication(',start);assert(start>=0&&end>start);
   const run=new Function('executeModel','canonical','error','SCREENING','validateRecommendations',sourceText.slice(start,end).replace(' async run(','async function run(')+'\nreturn run;')(async()=>produced,canonical,error,SCREENING,validateRecommendations);
   const job={...subscription.job,state:'running',workerId:'synthetic-review-worker',lease:1,leaseUntil:Date.now()+60000};
   await store.tx(true,tx=>tx.run('MATCH (item:BMJob {id:$id}) SET item.state="running",item.workerId=$workerId,item.lease=$lease,item.leaseUntil=$leaseUntil',{id:job.id,workerId:job.workerId,lease:job.lease,leaseUntil:job.leaseUntil}));
   const payload=await run.call(service,job,input,undefined),blob=await files.put(payload);
   await store.publish(job,blob,payload,async tx=>{await service.publication(job,payload,tx);await tx.run('MATCH (project:BMProject {id:$projectId}),(job:BMJob {id:$jobId}) MERGE (project)-[:HAS_RESEARCH_RUN]->(job)',{projectId:f.project.id,jobId:job.id});});
   const dependencies=(await store.tx(false,tx=>tx.run('MATCH (:BMJob {id:$id})-[:PRODUCED]->(:BMArtifact)-[:DEPENDS_ON]->(child:BMArtifact {checksum:$checksum}) RETURN child.id AS id',{id:job.id,checksum:child.checksum}))).records.map(row=>row.get('id'));assert.equal(dependencies.length,1,'The screening model input must be retained as an original-byte child artifact');
   const report=await cleanupReport(store,files);assert(!report.artifacts.some(item=>dependencies.includes(item.id)));assert(!report.files.some(item=>item.checksum===child.checksum));
  });
  await t.test('real HTTP adapter enforces session CSRF, delegated scopes and exact project authorization',async()=>{
   const f=await fixture(),originUrl='http://screening.fixture.test',session=await store.newSession(f.b.userId),server=createMultiuserServer({store,files,computations,research:integration,config:{origin:originUrl,issuer,configured:true,secure:false}});
   server.listen(0,'127.0.0.1');await once(server,'listening');
   const call=(suffix,{method='GET',data,headers={}}={})=>new Promise((resolve,reject)=>{
    const raw=data===undefined?undefined:JSON.stringify(data),req=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/conservative-atlas/workspace-api/projects/'+f.project.id+'/research/'+suffix,method,headers:{Host:'screening.fixture.test',...(raw?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw)}:{}),...headers}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,value:JSON.parse(Buffer.concat(chunks).toString())}));});req.on('error',reject);req.end(raw);
   });
   try{
    assert.equal((await call('screening/cases/'+f.summary.caseId)).status,401);
    const cookie={Cookie:'bm_session='+session.secret};assert.equal((await call('screening/cases/'+f.summary.caseId,{headers:cookie})).status,200);
    const cases=await call('screening/cases?evidenceId='+f.evidence.id+'&offset=0&limit=25',{headers:cookie});assert.equal(cases.status,200);assert.equal(cases.value.cases[0].caseId,f.summary.caseId);assert.equal(cases.value.total,1);
    const evidence=await call('screening/evidence/'+f.evidence.id,{headers:cookie});assert.equal(evidence.status,200);assert.equal(evidence.value.total,57);assert.equal(evidence.value.evidenceChecksum,f.blob.checksum);
    assert.equal((await call('screening/cases/'+f.summary.caseId+'/decisions',{method:'POST',headers:cookie,data:{expectedRevision:0,decisions:[]}})).status,403);
    const saved=await call('screening/cases/'+f.summary.caseId+'/decisions',{method:'POST',headers:{...cookie,Origin:originUrl,'X-CSRF-Token':session.csrf},data:{expectedRevision:0,decisions:[]}});assert.equal(saved.status,200);
    const authenticated=await store.session(session.secret),grant=await integration.auth.issue(authenticated,f.project.id,{scopes:['read'],expiresInSeconds:60}),bearer={Authorization:'Bearer '+grant.token};
    const records=await call('screening/cases/'+f.summary.caseId+'/records?offset=50&limit=10',{headers:bearer});assert.equal(records.status,200);assert.equal(records.value.records.length,7);assert.equal(records.value.records[0].recordIndex,50);
    assert.equal((await call('screening/cases/'+f.summary.caseId+'/source',{method:'POST',headers:bearer,data:{expectedPolicyRevision:0,source:'skill_subagent'}})).status,403);
    await integration.auth.revoke({...f.b,sessionId:authenticated.session.id},grant.id);assert.equal((await call('screening/cases/'+f.summary.caseId,{headers:bearer})).status,403);
   }finally{await new Promise(resolve=>server.close(resolve));}
  });
 }finally{
  await legacy.close();assert.equal(path.dirname(directory),os.tmpdir());await rm(directory,{recursive:true,force:true});
 }
});
