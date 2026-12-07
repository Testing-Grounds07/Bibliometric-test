import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationReport,migrate} from './maintenance.mjs';
import {MultiuserStore} from './store.mjs';

const record=value=>({toObject:()=>value,get:key=>value[key]});
test('migration report and dry run use scalar projections without deserializing historical payloads',async()=>{
 const calls=[],expected={projects:[{id:'legacy-project',name:'Historical study'}],corpora:[{id:'corpus-a',projectId:'legacy-project',works:2855}],legacyAnalyses:[{id:'finding-a',projectId:'legacy-project',name:'Saved map'}]};
 const tx={async run(query){
  calls.push(query);
  assert(!/\bRETURN\s+(?:project|corpus|analysis)\s*(?:,|ORDER|$)/.test(query),'A full historical property chain was requested.');
  if(query.includes('MATCH (project:BMProject)'))return {records:expected.projects.map(record)};
  if(query.includes('MATCH (corpus:BMRecord:BMCorpus)')){
   assert(query.includes('OBSERVED'));assert(query.includes('role:"corpus"'));assert(query.includes('count(observation) AS works'));
   return {records:expected.corpora.map(record)};
  }
  if(query.includes('MATCH (analysis:BMRecord:BMAnalysis)'))return {records:expected.legacyAnalyses.map(record)};
  assert.fail('Unexpected metadata query '+query);
 }};
 const store={tx:async(write,callback)=>{assert.equal(write,false);return callback(tx);},legacy:new Proxy({},{get(){assert.fail('Historical payload materialized during metadata report.');}})};
 const report=await migrationReport(store);for(const key of Object.keys(expected))assert.deepEqual(report[key],expected[key]);
 const dry=await migrate(store,{put(){assert.fail('Dry run wrote an artifact.');}},{issuer:'https://issuer.invalid',subject:'real-subject',email:'owner@example.invalid'});
 assert.equal(dry.dryRun,true);assert.equal(calls.length,6);assert.equal(dry.corpora[0].works,2855);
});

test('history preserves scalar finding identities and relationship-based legacy status behind project authorization',async()=>{
 const queries=[],findings=[{id:'legacy',name:'Old snapshot',created_at:'2020-01-01',legacy:true},{id:'pinned',name:'Pinned result',created_at:'2021-01-01',legacy:false}];
 let allowed=false;
 const transaction={async run(query,parameters){
  assert(allowed,'History queried before authorization.');assert.equal(parameters.projectId,'project-a');queries.push(query);
  if(query.includes('HAS_EVIDENCE'))return {records:[record({item:{properties:{id:'evidence-a',details:'{"query":"Frozen evidence"}',createdAt:1}}})]};
  if(query.includes('HAS_RESULT'))return {records:[record({item:{properties:{id:'result-a',createdAt:2}},job:{properties:{completedAt:3,stage:'research-engine'}},summary:'{"backend":"unified-bnr"}',checksum:'exact-checksum'})]};
  if(query.includes('BMAnalysis')){
   assert(query.includes('NOT EXISTS { (item)-[:PINNED_RESULT]->() } AS legacy'));
   assert(!/\bRETURN\s+item\s*(?:,|ORDER|$)/.test(query),'Finding payload was materialized.');
   return {records:findings.map(record)};
  }
  if(query.includes('BMSubscription'))return {records:[record({item:{properties:{id:'subscription-a'}}})]};
  assert.fail('Unexpected history query '+query);
 }};
 const store={tx:async(write,callback)=>{assert.equal(write,false);return callback(transaction);},gate:async(user,project,role,tx)=>{assert.equal(user,'owner-a');assert.equal(project,'project-a');assert.equal(role,'viewer');assert.equal(tx,transaction);allowed=true;}};
 const result=await MultiuserStore.prototype.history.call(store,'owner-a','project-a');
 assert.deepEqual(result.findings,findings);assert.equal(result.evidence[0].query,'Frozen evidence');assert.equal(result.results[0].checksum,'exact-checksum');assert.equal(result.results[0].backend,'unified-bnr');assert.deepEqual(result.jobs,[{id:'subscription-a'}]);assert.equal(queries.length,4);
 store.gate=async()=>{throw Object.assign(Error('Denied'),{status:404});};allowed=false;queries.length=0;
 await assert.rejects(MultiuserStore.prototype.history.call(store,'outsider','project-a'),{status:404});assert.equal(queries.length,0);
});
