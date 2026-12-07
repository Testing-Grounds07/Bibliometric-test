import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {canonical,digest} from './core.mjs';
import {preparePacket,recordKey} from './corpus-screening-core.mjs';
import {selector,selectRows,changedRows,csvExport,csvChanges,parseCsv,validateReview,csvCell} from './screening-bulk-core.mjs';

const scope={question:'Which observations concern research software?',inclusion:['Research software'],exclusion:['Unrelated'],context:{}};
const raw=[{id:'duplicate',title:'Café software 😀',abstract:'Saved evidence',publication_year:2020,type:'article'},
 {id:'duplicate',display_name:'Full evidence',abstract:'Saved abstract',full_text:'Full saved text',year:2021,type:'book'},
 {id:null,title:'Thin evidence',publication_year:'2022',type:'__proto__'},
 {title:'  =formula title',abstract_inverted_index:'{"Saved":[0],"words":[1]}',publication_year:2019},{}];
function fixture(){
 const packet=preparePacket(raw,scope),key=i=>recordKey(packet.source_records_sha256,i),states=new Map();
 packet.recommendations=[{record_index:0,record_key:key(0),recommendation:'include',reason:'Saved topic',evidence:[{field:'title',quote:'software'}],criterion_ids:['inclusion:0']},
  {record_index:2,record_key:key(2),recommendation:'uncertain',reason:'Thin evidence',evidence:[]}];
 packet.decisions=[{record_key:key(0),decision:'include',note:' =SUM(A1)\noriginal note'}];
 for(const r of packet.recommendations)states.set(r.record_key,{recommendation:r.recommendation,recommendationReason:r.reason,recommendationPolicy:'fixture',criterionIds:r.criterion_ids||[]});
 for(const r of packet.decisions)states.set(r.record_key,{...states.get(r.record_key),decision:r.decision,note:r.note});
 return {packet,key,states,select:(chosen={},order='source')=>selectRows(raw,states,packet.source_records_sha256,'fixture',selector(chosen,scope),order)};
}
function envelope(packet,records,revision=1,extra={}){
 const batch={schema_version:'bnr.screening-decision-batch.v1',batch_id:digest(['batch',revision]),target_sha256:packet.target_sha256,source_records_sha256:packet.source_records_sha256,revision,created_at:'2026-10-27T10:20:30.000Z',action:'exclude',reason:'Reviewed exact group',source:{kind:'browser'},records,...extra},batch_json=canonical(batch);
 return {batch_json,sha256:digest(batch_json)};
}
test('physical selectors distinguish missing evidence, frozen reasons and duplicate IDs',()=>{
 const f=fixture();assert.deepEqual(f.select({query:'CAFÉ'}).map(r=>r.index),[0]);assert.deepEqual(f.select({record_keys:[]}),[]);
 assert.deepEqual(f.select({query:'duplicate'}).map(r=>r.index),[0,1]);
 assert.deepEqual(f.select({year_min:2020,year_max:2021}).map(r=>r.index),[0,1]);
 assert.deepEqual(f.select({text:'abstract'}).map(r=>r.index),[0,3]);
 assert.deepEqual(f.select({criterion_id:'inclusion:0'}).map(r=>r.index),[0]);
 assert.deepEqual(f.select({types:['__proto__']}).map(r=>r.index),[2]);
 assert.deepEqual(f.select({},'uncertain_first').map(r=>r.index),[2,1,3,4,0]);
 assert.throws(()=>f.select({record_keys:['a'.repeat(64)]}),/outside/);
 const action=changedRows(f.select(),f.states,'accept_suggestions');assert.equal(action.skipped,4);assert.equal(action.unchanged,1);assert.deepEqual(action.changes,[]);
});
test('spreadsheet round-trip preserves exact formula notes and rejects stale, foreign, duplicate or malformed rows',()=>{
 const f=fixture(),wire=csvExport(f.packet,raw,f.states,7,'fixture');assert.equal(csvChanges(wire,f.packet,raw,f.states,7).changes.length,0);
 assert(wire.includes("' =SUM(A1)"));assert.equal(csvCell('\nordinary text'),"'\nordinary text");
 const rows=parseCsv(wire);rows[1][4]='exclude';rows[1][6]='Ignored changed scholarly title';
 const output=rows.map(row=>row.map(cell=>'"'+cell.replaceAll('"','""')+'"').join(',')).join('\r\n');
 assert.deepEqual(csvChanges(output,f.packet,raw,f.states,7).changes[0].after,{decision:'exclude',note:' =SUM(A1)\noriginal note'});
 assert.throws(()=>csvChanges(wire,f.packet,raw,f.states,8),/exact review/);
 assert.throws(()=>csvChanges(wire+wire.split('\r\n').at(-2)+'\r\n',f.packet,raw,f.states,7));
 assert.throws(()=>parseCsv('"unclosed'));
});
test('portable history validates final states, continuity and exact inverse undo independently of record order',()=>{
 const f=fixture(),changes=changedRows(f.select({record_keys:[f.key(1),f.key(2)]}),f.states,'exclude').changes;
 const packet=structuredClone(f.packet);packet.decisions.push(...changes.map(r=>({record_key:r.record_key,...r.after})));
 const first=envelope(packet,changes),review={schema_version:'bnr.screening-review.v1',packet,batches:[first]};assert.equal(validateReview(review).batches.length,1);
 const wrong=structuredClone(review);wrong.packet.decisions=[];assert.throws(()=>validateReview(wrong),/differ/);
 const badDate=envelope(packet,changes,1,{created_at:'3'});assert.throws(()=>validateReview({...review,batches:[badDate]}),/metadata/);
 for(const created_at of ['2026-02-30T10:20:30Z','2026-01-01T24:00:00Z','0000-01-01T00:00:00Z'])assert.throws(()=>validateReview({...review,batches:[envelope(packet,changes,1,{created_at})]}),/metadata/);
 assert.equal(validateReview({...review,batches:[envelope(packet,changes,1,{created_at:'2024-02-29T23:59:59.123456+02:00'})]}).batches.length,1);
 const reverse=changes.toReversed().map(r=>({...r,before:r.after,after:r.before}));
 const undone={...review,packet:f.packet,batches:[first,envelope(packet,reverse,2,{action:'undo',undo_of:JSON.parse(first.batch_json).batch_id})]};
 assert.equal(validateReview(undone).batches.length,2);
});
test('Python and Node share selectors, spreadsheet imports and exact portable review wires',{skip:!process.env.BIBLIOMAP_SCREENING_TEST_PYTHON||!process.env.BIBLIOMAP_SCREENING_TEST_ENGINE},()=>{
 const f=fixture(),chosen=[{}, {query:'CAFÉ'},{year_min:2020,year_max:2021},{text:'abstract'},{text:'missing'},{criterion_id:'inclusion:0'},{criterion_id:'uncategorized'},{record_keys:[]},{types:['__proto__']}];
 const changes=changedRows(f.select({record_keys:[f.key(1),f.key(2)]}),f.states,'exclude').changes,packet=structuredClone(f.packet);packet.decisions.push(...changes.map(r=>({record_key:r.record_key,...r.after})));
 const review={schema_version:'bnr.screening-review.v1',packet,batches:[envelope(packet,changes)]};
 const script=`import json,sys\nfrom bnr.screening_bulk import select_records,validate_review,export_csv,csv_changes\nv=json.load(sys.stdin);validate_review(v['review'])\np=v['packet'];wire=export_csv(p,7)\nprint(json.dumps({'selected':[select_records(p,c)for c in v['selectors']],'order':select_records(p,{},'uncertain_first'),'csv':wire,'node_csv_changes':csv_changes(p,7,v['csv'])['changes'],'review':v['review']},ensure_ascii=False))`;
 const engine=process.env.BIBLIOMAP_SCREENING_TEST_ENGINE,result=spawnSync(process.env.BIBLIOMAP_SCREENING_TEST_PYTHON,['-c',script],{input:JSON.stringify({packet:f.packet,selectors:chosen,review,csv:csvExport(f.packet,raw,f.states,7,'fixture')}),encoding:'utf8',cwd:engine,env:{...process.env,PYTHONPATH:engine+'/src',PYTHONIOENCODING:'utf-8'}});
 assert.equal(result.status,0,result.stderr);const out=JSON.parse(result.stdout);
 assert.deepEqual(out.selected,chosen.map(c=>f.select(c).map(r=>r.index)));assert.deepEqual(out.order,f.select({},'uncertain_first').map(r=>r.index));
 assert.deepEqual(out.node_csv_changes,[]);assert.deepEqual(csvChanges(out.csv,f.packet,raw,f.states,7).changes,[]);validateReview(out.review);
 assert.deepEqual(parseCsv(out.csv),parseCsv(csvExport(f.packet,raw,f.states,7,'fixture')));
});
