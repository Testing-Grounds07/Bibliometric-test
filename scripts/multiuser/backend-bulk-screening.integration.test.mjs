import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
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
import {identity,digest} from './core.mjs';
import {recordKey} from './corpus-screening-core.mjs';
import {parseCsv} from './screening-bulk-core.mjs';

const uri=process.env.BIBLIOMAP_BULK_TEST_URI;
const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
const csv=rows=>rows.map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n';
test('real isolated bulk screening transactions, full selections, undo and exchange',{
 skip:!uri,timeout:180000
},async t=>{
 assert.equal(uri,'bolt://127.0.0.1:17787','Refuse every database except the owned disposable review container');
 assert.equal(process.env.BIBLIOMAP_BULK_TEST_DISPOSABLE,'1');
 const legacy=Neo4jStore.fromEnvironment({NEO4J_URI:uri,NEO4J_USERNAME:'neo4j',NEO4J_PASSWORD:process.env.BIBLIOMAP_BULK_TEST_PASSWORD,NEO4J_DATABASE:'neo4j'}),store=new MultiuserStore(legacy),directory=await mkdtemp(path.join(os.tmpdir(),'bibliomap-bulk-review-')),files=new FileArtifacts(directory);
 await files.init(path.resolve('public'));await store.init();
 const issuer='https://bulk-screening.fixture.test/'+randomUUID(),people=[];
 for(const subject of ['owner','editor','viewer','outsider']){
  const user={id:identity(issuer,subject),issuer,subject,name:subject,enabled:true,admin:false},session={id:randomUUID(),userId:user.id,expiresAt:Date.now()+3600000,csrf:randomUUID()};
  await store.tx(true,tx=>tx.run('CREATE (user:BMUser) SET user=$user CREATE (session:BMSession) SET session=$session',{user,session}));people.push({user,session});
 }
 const computations={store,files,modelProfile:async()=>digest('synthetic-bulk-model')},integration=new ResearchIntegration(store,files,computations,{identity:{version:'synthetic-no-inference'},nativeModels:{description:{preset_id:'fixture-only'}},nativeModelBudget:{memory_mb:4096,threads:1,max_seconds:120}}),screening=integration.screening,bulk=integration.screeningBulk;
 assert(bulk,'The protected service must expose ResearchScreeningBulk');await integration.auth.init();await screening.init();await bulk.init();
 const scope={question:'Which saved software observations belong in this fixture?',inclusion:['Software evidence','Maintenance'],exclusion:['Unrelated'],context:{fixture:true}},origin={source:'skill_subagent',agentId:'synthetic-fixture-agent',taskId:'synthetic-task',receipt:'synthetic-receipt',model:'no-inference'};
 const source=Array.from({length:1057},(_,i)=>({id:i<2?'duplicate-id':i===2?null:'record-'+i,...(i%4!==3?{title:(i%2===0?'Needle':'Other')+' software observation '+i}:{}),...(i%4<2?{abstract:'Saved software evidence '+i}:{}),...(i%4===0?{full_text:'Saved full text '+i}:{}),publication_year:i%13===0?null:i%13===1?'2008':2000+i%20,...(i%13===0?{year:2008}:{}),type:i%3===0?'article':'book-chapter',referenced_works:[]}));
 const bind=(person,project)=>({userId:person.user.id,issuer,sessionId:person.session.id,projectId:project.id});
 const fence=s=>({expectedRevision:s.revision,expectedRecommendationRevision:s.recommendationRevision,expectedPolicyRevision:s.policyRevision});
 async function fixture(raw=source){
  const project=await store.createProject(people[0].user.id,'Bulk fixture '+randomUUID()),snapshot={works:structuredClone(raw),metadata:[],publicEvidence:false,retrievedAt:'2026-10-27T00:00:00Z'},blob=await files.put(snapshot),artifactId=await store.tx(true,tx=>store.registerArtifact(tx,{...blob,scope:'project:'+project.id,kind:'evidence'})),evidence=await store.attachEvidence(people[0].user.id,project.id,artifactId,{query:'Synthetic bulk corpus',retrieved:raw.length}),binding=bind(people[0],project);
  for(const [person,role]of [[people[1],'editor'],[people[2],'viewer']])await store.tx(true,tx=>tx.run('MATCH (user:BMUser {id:$userId}),(project:BMProject {id:$projectId}) CREATE (member:BMMembership {id:$id,userId:$userId,projectId:$projectId,role:$role}) CREATE (user)-[:HAS_MEMBERSHIP]->(member)-[:IN_PROJECT]->(project)',{userId:person.user.id,projectId:project.id,id:digest([person.user.id,project.id]),role}));
  const summary=await screening.create(binding,{evidenceId:evidence.id,expectedEvidenceChecksum:blob.checksum,criteria:scope,eligibility:{}}),packet=await screening.packet(binding,summary.caseId);
  return {project,snapshot,blob,evidence,binding,summary,packet,raw,key:i=>recordKey(packet.source_records_sha256,i)};
 }
 async function summary(f){return screening.summary(f.binding,f.summary.caseId);}
 async function preview(f,selector={},action='exclude',extra={}){return bulk.preview(f.binding,f.summary.caseId,{...fence(await summary(f)),selector,action,...extra});}
 const commit=(f,p,key='commit-'+randomUUID())=>bulk.apply(f.binding,f.summary.caseId,{previewId:p.previewId,previewChecksum:p.previewChecksum,expectedRevision:p.revision,idempotencyKey:key});
 async function exportAll(f,format='review'){
  const parts=[];let offset=0,checksum,revision,total;
  for(;;){const p=await bulk.exportReview(f.binding,f.summary.caseId,{format,offset,max_bytes:64000}),part=Buffer.from(p.data_base64,'base64');assert.equal(p.offset,offset);assert.equal(digest(part),p.chunk_sha256);checksum??=p.checksum;revision??=p.revision;total??=p.total_bytes;assert.equal(p.checksum,checksum);assert.equal(p.revision,revision);assert.equal(p.total_bytes,total);parts.push(part);offset+=part.length;if(p.next_offset===null)break;assert.equal(p.next_offset,offset);assert(part.length>0);}
  const bytes=Buffer.concat(parts);assert.equal(bytes.length,total);assert.equal(digest(bytes),checksum);return format==='review'?JSON.parse(bytes.toString('utf8')):bytes.toString('utf8');
 }
 try{
  await t.test('all matching means the full1057 physical records, not a visible page; empty explicit keys mean none',async()=>{
   const f=await fixture(),p=await preview(f);assert.equal(p.matchedCount,1057);assert.equal(p.changeCount,1057);assert.equal(p.examples.length,10);assert.equal(p.countsAfter.excluded,1057);
   const page=await bulk.previewPage(f.binding,f.summary.caseId,p.previewId,{offset:1000,limit:100});assert.equal(page.records.length,57);assert.equal(page.total,1057);assert.equal(page.records[0].recordIndex,1000);assert.equal(page.nextOffset,null);assert.notEqual(f.key(0),f.key(1));
   const empty=await preview(f,{record_keys:[]});assert.equal(empty.matchedCount,0);assert.equal(empty.changeCount,0);
   const selected=await preview(f,{query:'needle',types:['article'],year_min:2005,year_max:2010});const expected=source.filter(row=>{const y=Number.isInteger(row.publication_year)?row.publication_year:Number.isInteger(row.year)?row.year:null;return row.title?.toLowerCase().includes('needle')&&row.type==='article'&&y!==null&&y>=2005&&y<=2010;});assert.equal(selected.matchedCount,expected.length);
   await assert.rejects(preview(f,{record_keys:[f.key(0),'f'.repeat(64)]}));await assert.rejects(preview(f,{criterion_id:'inclusion:999'}));assert.equal((await summary(f)).revision,0);
  });
  await t.test('accept suggestions skips uncertain and pending, keeps advice separate, and orders the complete queue deterministically',async()=>{
   const f=await fixture(),rows=[['include',['inclusion:0']],['exclude',['exclusion:0']],['uncertain',[]],['include',[]]].map(([recommendation,criterion_ids],i)=>({record_index:i,record_key:f.key(i),recommendation,criterion_ids,reason:'Synthetic screening advice',evidence:recommendation==='uncertain'?[]:[{field:'title',quote:f.raw[i].title||''}]}));
   // Record3 has no saved text, so use a title-bearing physical record for the fourth suggestion.
   rows[3]={...rows[3],record_index:4,record_key:f.key(4),evidence:[{field:'title',quote:f.raw[4].title}]};
   const s=await screening.importRecommendations(f.binding,f.summary.caseId,{expectedCaseChecksum:f.summary.caseChecksum,expectedPolicyRevision:0,idempotencyKey:'fixture-advice',recommendations:rows,provenance:origin});assert.equal(s.counts.excluded,0);
   const queue=await bulk.records(f.binding,f.summary.caseId,{offset:0,limit:10,order:'uncertain_first'});assert.deepEqual(queue.records.slice(0,3).map(r=>r.recordIndex),[2,3,5]);
   const p=await preview(f,{},'accept_suggestions');assert.equal(p.matchedCount,1057);assert.equal(p.changeCount,3);assert.equal(p.skippedCount,1054);const done=await commit(f,p);assert.equal(done.counts.kept,2);assert.equal(done.counts.excluded,1);assert.equal(done.counts.recommended,4);assert.equal(done.policyRevision,s.policyRevision);assert.equal(done.localAiAllowed,false);
   const criterion=await bulk.records(f.binding,f.summary.caseId,{criterion_id:'exclusion:0',limit:100});assert.deepEqual(criterion.records.map(r=>r.recordIndex),[1]);
  });
  await t.test('each of decision, recommendation and policy revisions invalidates a saved preview',async()=>{
   const a=await fixture(source.slice(0,8)),p=await preview(a);await screening.decide(a.binding,a.summary.caseId,{expectedRevision:0,decisions:[{recordKey:a.key(0),decision:'include',note:'Later human edit'}]});await assert.rejects(commit(a,p),{status:409});
   const b=await fixture(source.slice(0,8));await screening.chooseSource(b.binding,b.summary.caseId,{expectedPolicyRevision:0,source:'skill_subagent'});const q=await preview(b),now=await summary(b);await screening.importRecommendations(b.binding,b.summary.caseId,{expectedCaseChecksum:now.caseChecksum,expectedPolicyRevision:now.policyRevision,idempotencyKey:'later-advice',recommendations:[{record_index:0,record_key:b.key(0),recommendation:'include',reason:'New reported advice',evidence:[{field:'title',quote:b.raw[0].title}]}],provenance:origin});await assert.rejects(commit(b,q),{status:409});
   const c=await fixture(source.slice(0,8)),r=await preview(c);await screening.chooseSource(c.binding,c.summary.caseId,{expectedPolicyRevision:0,source:'skill_subagent'});await assert.rejects(commit(c,r),{status:409});
  });
  await t.test('concurrent commits are atomic/idempotent; replay never overwrites a later edit',async()=>{
   const f=await fixture(),p=await preview(f),key='concurrent-'+randomUUID(),input={previewId:p.previewId,previewChecksum:p.previewChecksum,expectedRevision:p.revision,idempotencyKey:key};
   const [a,b]=await Promise.all([bulk.apply(f.binding,f.summary.caseId,input),bulk.apply(f.binding,f.summary.caseId,input)]);assert.equal(a.batch.batchId,b.batch.batchId);assert.equal((await summary(f)).revision,1);assert.equal((await bulk.history(f.binding,f.summary.caseId)).total,1);
   await screening.decide(f.binding,f.summary.caseId,{expectedRevision:1,decisions:[{recordKey:f.key(0),decision:'include',note:'A later explicit choice'}]});const replay=await bulk.apply(f.binding,f.summary.caseId,input);assert.equal(replay.batch.batchId,a.batch.batchId);assert.equal(replay.reused,true);assert.equal((await screening.records(f.binding,f.summary.caseId,{limit:1})).records[0].decision,'include');
   await assert.rejects(bulk.apply(f.binding,f.summary.caseId,{...input,previewChecksum:'f'.repeat(64)}),{status:409});await assert.rejects(commit(f,p,'different-key'),{status:409});
   const other=await fixture(source.slice(0,5)),q=await preview(other),race=await Promise.allSettled([commit(other,q,'different-a'),commit(other,q,'different-b')]);assert.equal(race.filter(r=>r.status==='fulfilled').length,1);assert.equal(race.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1);assert.equal((await summary(other)).revision,1);
  });
  await t.test('a failure after recording changes rolls back choices, batch history and request keys together',async()=>{
   const f=await fixture(source.slice(0,5)),p=await preview(f),original=bulk._record;bulk._record=async(...args)=>{await original.apply(bulk,args);throw Error('Synthetic failure before commit');};
   try{await assert.rejects(commit(f,p,'retry-after-failure'),/Synthetic failure before commit/);}finally{bulk._record=original;}
   assert.equal((await summary(f)).revision,0);assert.equal((await summary(f)).counts.excluded,0);assert.equal((await bulk.history(f.binding,f.summary.caseId)).total,0);const retried=await commit(f,p,'retry-after-failure');assert.equal(retried.revision,1);assert.equal((await bulk.history(f.binding,f.summary.caseId)).total,1);
  });
  await t.test('undo restores exact prior notes/states while preserving unrelated edits; affected later edits block undo',async()=>{
   const f=await fixture(source.slice(0,20)),note='Original, "quoted" note\r\nnext line\n=literal';await screening.decide(f.binding,f.summary.caseId,{expectedRevision:0,decisions:[{recordKey:f.key(0),decision:'exclude',note}]});const p=await preview(f,{record_keys:[f.key(0),f.key(1),f.key(2)]},'include'),done=await commit(f,p);
   await screening.decide(f.binding,f.summary.caseId,{expectedRevision:done.revision,decisions:[{recordKey:f.key(10),decision:'include',note:'Unrelated edit'}]});const current=await summary(f),undo=await bulk.undoPreview(f.binding,f.summary.caseId,done.batch.batchId,fence(current));const restored=await commit(f,undo),page=await screening.records(f.binding,f.summary.caseId,{limit:20});assert.equal(page.records[0].decision,'exclude');assert.equal(page.records[0].note,note);assert.equal(page.records[1].decision,'undecided');assert.equal(page.records[10].note,'Unrelated edit');assert.equal(restored.batch.undoOf,done.batch.batchId);
   const original=await bulk.batch(f.binding,f.summary.caseId,done.batch.batchId);assert.equal(original.batch.canUndo,false);assert.equal(original.batch.undoneBy,restored.batch.batchId);assert.equal(original.records[0].title,f.raw[0].title);
   const again=await preview(f,{record_keys:[f.key(4)]},'exclude'),changed=await commit(f,again);await screening.decide(f.binding,f.summary.caseId,{expectedRevision:changed.revision,decisions:[{recordKey:f.key(4),decision:'include',note:'Protected later edit'}]});await assert.rejects(bulk.undoPreview(f.binding,f.summary.caseId,changed.batch.batchId,fence(await summary(f))),{status:409});
   const long=await fixture(source.slice(0,2)),longPreview=await preview(long,{},'exclude',{reason:'r'.repeat(2000)}),longBatch=await commit(long,longPreview),longUndo=await bulk.undoPreview(long.binding,long.summary.caseId,longBatch.batch.batchId,fence(await summary(long)));assert.equal(longUndo.changeCount,2);
  });
  await t.test('CSV is exact, formula-safe and previewed; duplicate/foreign/stale rows reject atomically',async()=>{
   const f=await fixture(),note='=SUM(1,2)\r\nsecond line';await screening.decide(f.binding,f.summary.caseId,{expectedRevision:0,decisions:[{recordKey:f.key(0),decision:'include',note},{recordKey:f.key(1),decision:'undecided',note:"'genuine leading apostrophe"},{recordKey:f.key(2),decision:'undecided',note:'\n=literal formula'}]});
   const wire=await exportAll(f,'csv'),table=parseCsv(wire),column=name=>table[0].indexOf(name);assert.equal(table.length,1058);assert.equal(table[1][column('note')],"'"+note);assert.equal(table[3][column('note')],"'\n=literal formula");
   const unchanged=await bulk.csvPreview(f.binding,f.summary.caseId,{...fence(await summary(f)),csv:'\uFEFF'+wire+'\r\n\n'});assert.equal(unchanged.changeCount,0);assert.equal(unchanged.matchedCount,1057);
   table[4][column('decision')]='exclude';table[4][column('note')]='Reviewed, "quoted"\nnew line';table[4][column('title')]='Ignored edited scholarly title';const changed=await bulk.csvPreview(f.binding,f.summary.caseId,{...fence(await summary(f)),csv:csv(table)});assert.equal(changed.changeCount,1);await commit(f,changed);
   const saved=await screening.records(f.binding,f.summary.caseId,{limit:5});assert.equal(saved.records[0].note,note);assert.equal(saved.records[1].note,"'genuine leading apostrophe");assert.equal(saved.records[3].note,'Reviewed, "quoted"\nnew line');assert.deepEqual(saved.records[3].raw,f.raw[3]);
   const current=parseCsv(await exportAll(f,'csv')),duplicate=[...current,current[1]],foreign=structuredClone(current);foreign[1][column('record_key')]='f'.repeat(64);
   const duplicateHeader=structuredClone(current);duplicateHeader[0][1]=duplicateHeader[0][0];for(const bad of [csv(duplicate),csv(foreign),csv(table),csv(duplicateHeader)])await assert.rejects(bulk.csvPreview(f.binding,f.summary.caseId,{...fence(await summary(f)),csv:bad}));assert.equal((await summary(f)).revision,2);
  });
  await t.test('review versions preserve original history wires and import atomically/idempotently without changing current choices',async()=>{
   const f=await fixture(source.slice(0,12)),p=await preview(f,{record_keys:[f.key(0),f.key(1)]},'exclude',{reason:'Retained human decision reason'});await commit(f,p);const review=await exportAll(f);assert.equal(review.batches.length,1);assert.equal(digest(review.batches[0].batch_json),review.batches[0].sha256);
   const input={review,expectedRevision:1,idempotencyKey:'import-'+randomUUID()},adopted=await bulk.importReview(f.binding,f.summary.caseId,input);assert.notEqual(adopted.caseId,f.summary.caseId);assert.equal((await summary(f)).revision,1);const imported=await exportAll({...f,summary:adopted});assert.deepEqual(imported.batches,review.batches);
   const replay=await bulk.importReview(f.binding,f.summary.caseId,input);assert.equal(replay.caseId,adopted.caseId);
   const forged=structuredClone(review),body=JSON.parse(forged.batches[0].batch_json);body.reason='Different content with reused key';forged.batches[0]={batch_json:JSON.stringify(body),sha256:digest(JSON.stringify(body))};await assert.rejects(bulk.importReview(f.binding,f.summary.caseId,{...input,review:forged}),{status:409});
   const inconsistent=structuredClone(review);inconsistent.packet.decisions=[];assert.throws(()=>bulk.validateReview(inconsistent));
   assert.throws(()=>bulk.validateReview({...review,source_policy:{schema_version:'bnr.screening-source-policy.v1',target_sha256:review.packet.target_sha256,source:'skill_subagent',localAiAllowed:false,execution_attestation:'A custom assertion must not masquerade as the exact reservation contract'}}));
   const before=(await screening.list(f.binding,{evidenceId:f.evidence.id})).total,originalAdopt=bulk._adoptHistory;bulk._adoptHistory=async()=>{throw Error('Synthetic history-publication failure');};
   try{await assert.rejects(bulk.importReview(f.binding,f.summary.caseId,{...input,review:forged,idempotencyKey:'failed-'+randomUUID()}),/Synthetic history-publication failure/);}finally{bulk._adoptHistory=originalAdopt;}
   assert.equal((await screening.list(f.binding,{evidenceId:f.evidence.id})).total,before);
  });
  await t.test('previews and history bytes survive GC, expiration is enforced and viewer/foreign access stays read-only',async()=>{
   const f=await fixture(source.slice(0,10)),p=await preview(f),viewer=bind(people[2],f.project),editor=bind(people[1],f.project);await assert.rejects(bulk.preview(viewer,f.summary.caseId,{...fence(f.summary),selector:{},action:'exclude'}),{status:404});await assert.rejects(bulk.apply(editor,f.summary.caseId,{previewId:p.previewId,previewChecksum:p.previewChecksum,expectedRevision:0,idempotencyKey:'foreign-owner'}),{status:404});
   const pending=await cleanupReport(store,files);assert(!pending.files.some(file=>file.checksum===p.previewChecksum),'Unexpired previews must survive manual cleanup');const done=await commit(f,p),history=await bulk.history(viewer,f.summary.caseId);assert.equal(history.batches[0].batchId,done.batch.batchId);assert.equal((await bulk.batch(viewer,f.summary.caseId,done.batch.batchId)).records.length,10);
   const retained=(await store.tx(false,tx=>tx.run('MATCH (:BMScreeningCase {id:$id})-[:USES]->(artifact:BMArtifact) RETURN artifact.id AS id',{id:f.summary.caseId}))).records.map(row=>row.get('id')),report=await cleanupReport(store,files);assert(!report.artifacts.some(a=>retained.includes(a.id)));
   const expired=await preview(f,{},'include');await store.tx(true,tx=>tx.run('MATCH (item:BMScreeningBulkPreview {id:$id}) SET item.expiresAt=0',{id:expired.previewId}));await assert.rejects(commit(f,expired),{status:409});
   const outside=await store.createProject(people[3].user.id,'Unrelated bulk fixture');await assert.rejects(bulk.history(bind(people[3],outside),f.summary.caseId),{status:404});
  });
  await t.test('export pages reuse one frozen envelope, refresh all revision keys, and retain only unexpired cache roots',async()=>{
   const f=await fixture(source.slice(0,8)),original=bulk._envelope;let builds=0;
   bulk._envelope=async(...args)=>{builds++;return original.apply(bulk,args);};
   try{
    const first=await bulk.exportReview(f.binding,f.summary.caseId,{format:'review',max_bytes:17}),second=await bulk.exportReview(f.binding,f.summary.caseId,{format:'review',offset:17,max_bytes:17});
    assert.equal(builds,1);assert.equal(first.checksum,second.checksum);assert.equal(first.total_bytes,second.total_bytes);assert.equal(second.offset,17);
    const cache=async()=>store.tx(false,tx=>tx.run('MATCH (item:BMScreeningBulkExport {caseId:$id}) RETURN item',{id:f.summary.caseId}));
    assert.equal((await cache()).records.length,1);assert(!(await cleanupReport(store,files)).files.some(file=>file.checksum===first.checksum));
    await screening.decide(f.binding,f.summary.caseId,{expectedRevision:0,decisions:[{recordKey:f.key(0),decision:'include',note:'New human revision'}]});
    const changed=await bulk.exportReview(f.binding,f.summary.caseId,{format:'review',max_bytes:17});assert.equal(builds,2);assert.notEqual(changed.checksum,first.checksum);assert.equal(changed.revision,1);
    const policy=await screening.chooseSource(f.binding,f.summary.caseId,{expectedPolicyRevision:0,source:'skill_subagent'});
    await bulk.exportReview(f.binding,f.summary.caseId,{format:'review',max_bytes:17});assert.equal(builds,3);assert.equal((await cache()).records.length,3);
    await screening.importRecommendations(f.binding,f.summary.caseId,{expectedCaseChecksum:policy.caseChecksum,expectedPolicyRevision:policy.policyRevision,idempotencyKey:'export-cache-advice',recommendations:[{record_index:0,record_key:f.key(0),recommendation:'include',reason:'Cache revision fixture',evidence:[{field:'title',quote:f.raw[0].title}]}],provenance:origin});
    const advice=await bulk.exportReview(f.binding,f.summary.caseId,{format:'review',max_bytes:17});assert.equal(builds,4);assert.equal((await cache()).records.length,4);
    await store.tx(true,tx=>tx.run('MATCH (item:BMScreeningBulkExport {caseId:$id,checksum:$checksum}) SET item.expiresAt=0',{id:f.summary.caseId,checksum:advice.checksum}));
    assert((await cleanupReport(store,files)).files.some(file=>file.checksum===advice.checksum),'Expired unreferenced export must become collectible');
    const rebuilt=await bulk.exportReview(f.binding,f.summary.caseId,{format:'review',offset:17,max_bytes:17});assert.equal(builds,5);assert.equal(rebuilt.checksum,advice.checksum);assert.equal(rebuilt.total_bytes,advice.total_bytes);assert(!(await cleanupReport(store,files)).files.some(file=>file.checksum===advice.checksum));
   }finally{bulk._envelope=original;}
  });
  await t.test('analysis admission preserves exact decisions when project history exceeds the portable batch limit',async()=>{
   const f=await fixture(source.slice(0,8));await screening.decide(f.binding,f.summary.caseId,{expectedRevision:0,decisions:[{recordKey:f.key(0),decision:'exclude',note:'Exact reviewed exclusion'}]});
   await store.tx(true,tx=>tx.run('UNWIND range(2,1001) AS revision CREATE (batch:BMScreeningDecisionBatch {id:$prefix+toString(revision),caseId:$caseId,projectId:$projectId,batchId:$prefix+toString(revision),revision:revision,createdAt:revision})',{prefix:randomUUID(),caseId:f.summary.caseId,projectId:f.project.id}));
   const reference=await store.evidence(f.binding.userId,f.project.id,f.evidence.id),selected=await screening.forSubmission(f.binding,{caseId:f.summary.caseId,caseChecksum:f.summary.caseChecksum,revision:1},reference,f.snapshot,{question:scope.question},{});
   assert.equal(selected.review,null);assert.equal(selected.history.retainedInProject,true);assert.equal(selected.history.exportIncluded,false);assert.match(selected.history.reason,/1000/);assert.equal(selected.packet.decisions.length,1);assert.equal(selected.packet.decisions[0].record_key,f.key(0));assert.equal(selected.packet.decisions[0].decision,'exclude');assert.equal(selected.packet.decisions[0].note,'Exact reviewed exclusion');assert.equal((await store.tx(false,tx=>tx.run('MATCH (batch:BMScreeningDecisionBatch {caseId:$id}) RETURN count(batch) AS total',{id:f.summary.caseId}))).records[0].get('total'),1001);
   const original=bulk._envelope;bulk._envelope=async()=>{throw Error('Synthetic integrity failure must remain fatal');};try{await assert.rejects(screening.forSubmission(f.binding,{caseId:f.summary.caseId},reference,f.snapshot,{question:scope.question},{}),/Synthetic integrity failure/);}finally{bulk._envelope=original;}
  });
  await t.test('real HTTP routes preserve browser CSRF and delegated read/compute scope boundaries',async()=>{
   const f=await fixture(source.slice(0,5)),session=await store.newSession(f.binding.userId),originUrl='http://bulk.fixture.test',server=createMultiuserServer({store,files,computations,research:integration,config:{configured:true,origin:originUrl,issuer,secure:false}});server.listen(0,'127.0.0.1');await once(server,'listening');
   const call=(suffix,{method='GET',data,headers={}}={})=>new Promise((resolve,reject)=>{const raw=data===undefined?undefined:JSON.stringify(data),req=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/conservative-atlas/workspace-api/projects/'+f.project.id+'/research/screening/cases/'+f.summary.caseId+'/'+suffix,method,headers:{Host:'bulk.fixture.test',...(raw?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(raw)}:{}),...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>resolve({status:res.statusCode,value:JSON.parse(Buffer.concat(chunks).toString())}));});req.on('error',reject);req.end(raw);});
   try{const input={...fence(f.summary),selector:{},action:'exclude'},cookie={Cookie:'bm_session='+session.secret};assert.equal((await call('bulk/preview',{method:'POST',data:input,headers:cookie})).status,403);const result=await call('bulk/preview',{method:'POST',data:input,headers:{...cookie,Origin:originUrl,'X-CSRF-Token':session.csrf}});assert.equal(result.status,201);
    const authenticated=await store.session(session.secret),grant=await integration.auth.issue(authenticated,f.project.id,{scopes:['read'],expiresInSeconds:60}),headers={Authorization:'Bearer '+grant.token};assert.equal((await call('bulk/batches',{headers})).status,200);assert.equal((await call('bulk/preview',{method:'POST',headers,data:input})).status,403);await integration.auth.revoke({...f.binding,sessionId:authenticated.session.id},grant.id);assert.equal((await call('bulk/batches',{headers})).status,403);
   }finally{await new Promise(resolve=>server.close(resolve));}
  });
 }finally{await legacy.close();assert.equal(path.dirname(directory),os.tmpdir());await rm(directory,{recursive:true,force:true});}
});
