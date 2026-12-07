import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {canonical} from './core.mjs';
import {preparePacket,inspectPacket,recordKey,availableText,validateRecommendations,modelRecords,parseWire} from './corpus-screening-core.mjs';
const scope={question:'Which studies evaluate software sustainability?',inclusion:['Research software'],exclusion:['Unrelated applications'],context:{}};
const rows=[{id:'W1',title:'Software sustainability',abstract:'Evidence from maintainers.',cited_by_count:1e-7},{id:'W1',display_name:'Physical duplicate',abstract_inverted_index:{saved:[0],words:[1]}},{id:null,title:'No identifier',full_text:'Exact saved text'},{}];
test('physical identity, exact wire, saved-text grounding and decisions stay distinct',()=>{
 const packet=preparePacket(rows,scope),checked=inspectPacket(packet);assert.equal(checked.records.length,4);assert.notEqual(recordKey(packet.source_records_sha256,0),recordKey(packet.source_records_sha256,1));assert.equal(packet.decisions.length,0);
 const recommendation={record_index:0,record_key:recordKey(packet.source_records_sha256,0),recommendation:'include',reason:'Directly addresses software sustainability.',evidence:[{field:'title',quote:'Software sustainability'}]};assert.equal(validateRecommendations([recommendation],packet,rows).length,1);assert.equal(packet.decisions.length,0);
 assert.throws(()=>validateRecommendations([{...recommendation,evidence:[{field:'abstract',quote:'Invented text'}]}],packet,rows),/exact saved text/);
 assert.throws(()=>inspectPacket({...packet,source_records_json:canonical(rows.slice(1))}),/hashes/);
 assert.throws(()=>validateRecommendations([recommendation,recommendation],packet,rows),/exact corpus record/);
});
test('wire parser rejects duplicate keys, nonfinite numbers and excessive nesting',()=>{
 assert.deepEqual(parseWire(' [{"a":[1,2],"x":"escaped \\\" quote"}] '),[{a:[1,2],x:'escaped " quote'}]);
 assert.throws(()=>parseWire('[{"a":1,"a":2}]'),/Duplicate/);assert.throws(()=>parseWire('[{"n":1e999}]'),/finite/);assert.throws(()=>parseWire('['.repeat(102)+'0'+']'.repeat(102)),/nesting/);
});
test('local batches cap text explicitly and retain missingness',()=>{
 const original=[{title:'x'.repeat(2000),abstract:'y'.repeat(9000),full_text:'z'.repeat(9000)},{title:'second'},{}],packet=preparePacket(original,scope),batch=modelRecords(packet,original,[0,1,2]);assert(batch.length<=3);assert(batch.reduce((n,row)=>n+Object.values(row.available_text).join('').length,0)<=12000);assert.equal(batch[0].text_coverage.fields.title.truncated,true);assert.equal(availableText({abstract_inverted_index:{a:[0],b:[2]}}).availableText.abstract,'');assert.equal(batch[2].available_text.full_text,'');
});
test('Node and Python accept each other exact wires including numbers, Unicode and saved text',{skip:!process.env.BIBLIOMAP_SCREENING_TEST_PYTHON||!process.env.BIBLIOMAP_SCREENING_TEST_ENGINE},()=>{
 const python=process.env.BIBLIOMAP_SCREENING_TEST_PYTHON,engine=process.env.BIBLIOMAP_SCREENING_TEST_ENGINE;
 const packet=preparePacket([...rows,{title:'Café 😀',n:0.000001},{abstract_inverted_index:JSON.stringify({Saved:[0],text:[1]})},{abstract_inverted_index:'{"a":[0],"a":[1]}'}],scope);
 const script='import json,sys;from bnr.screening import validate_packet,prepare_packet,available_text;v=json.load(sys.stdin);r,t=validate_packet(v);print(json.dumps({"packet":prepare_packet(v["source_records_json"],t["criteria"]),"texts":[available_text(row)[0] for row in r]},ensure_ascii=False))';
 const result=spawnSync(python,['-c',script],{input:JSON.stringify(packet),encoding:'utf8',cwd:engine,env:{...process.env,PYTHONPATH:engine+'/src',PYTHONIOENCODING:'utf-8'}});assert.equal(result.status,0,result.stderr);const output=JSON.parse(result.stdout),back=output.packet;assert.deepEqual(output.texts,JSON.parse(packet.source_records_json).map(row=>availableText(row).availableText));assert.equal(back.source_records_sha256,packet.source_records_sha256);assert.deepEqual(inspectPacket(back).records,JSON.parse(packet.source_records_json));
});
test('serialized abstract indexes yield the same exact evidence as object indexes',()=>{
 const row={abstract_inverted_index:'{"Saved":[0],"text":[1]}'};assert.equal(availableText(row).availableText.abstract,'Saved text');assert.equal(availableText({abstract_inverted_index:'{"Saved":[0],"text":[2]}'}).availableText.abstract,'');assert.equal(availableText({abstract_inverted_index:'{"Saved":[0],"Saved":[1]}'}).textCoverage.abstractStatus,'invalid_index_excluded');const packet=preparePacket([row],scope);assert.equal(validateRecommendations([{record_index:0,record_key:recordKey(packet.source_records_sha256,0),recommendation:'include',reason:'Saved text supports relevance.',evidence:[{field:'abstract',quote:'Saved text'}]}],packet,[row]).length,1);
});
test('UTF16 model prefixes never cut an emoji surrogate pair',()=>{
 const source=[{title:'x'.repeat(999)+'😀 trailing',abstract:'saved'}],packet=preparePacket(source,scope),batch=modelRecords(packet,source,[0]);assert.equal(batch[0].available_text.title,'x'.repeat(999));assert.equal(batch[0].text_coverage.fields.title.admitted_characters,999);
});
