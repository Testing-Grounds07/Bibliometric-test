import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {StudyClient,BROWSER_ARTIFACT_PAGE_BYTES} from '../public/conservative-atlas/study-results.js';
const hash=value=>createHash('sha256').update(value).digest('hex');
function fixture(change=()=>{}){
 const bytes=Buffer.from(JSON.stringify({title:'Retained evidence € '.repeat(30000)})),file={index:7,path:'jobs/exact/project-input.json',bytes:bytes.length,sha256:hash(bytes)},requests=[];
 const client=new StudyClient({api:async route=>{
  const url=new URL(route,'https://fixture.invalid'),offset=Number(url.searchParams.get('offset')),size=Number(url.searchParams.get('max_bytes'));requests.push({offset,size});
  assert.equal(url.pathname,'/projects/project/research/engine/results/retained/artifacts/7');
  const chunk=bytes.subarray(offset,offset+size),end=offset+chunk.length,page={offset,path:file.path,bytes:bytes.length,checksum:file.sha256,data_base64:chunk.toString('base64'),chunk_sha256:hash(chunk),next_offset:end<bytes.length?end:null};change(page);return page;
 }},'project');return {client,bytes,file,requests};
}
test('browser transport retrieves every exact byte with fewer bounded authenticated pages',async()=>{
 const h=fixture(),actual=await h.client.bytes('retained',h.file);assert.deepEqual(Buffer.from(actual),h.bytes);
 assert.equal(h.requests.length,Math.ceil(h.bytes.length/BROWSER_ARTIFACT_PAGE_BYTES));assert(h.requests.length<Math.ceil(h.bytes.length/32000));
 assert(h.requests.every((r,i)=>r.size===262144&&r.offset===i*262144));assert.equal(JSON.parse(Buffer.from(actual).toString()).title,'Retained evidence € '.repeat(30000));
});
for(const [name,change,reason]of [
 ['wrong byte offset',p=>p.offset++,/offset/],
 ['non-advancing cursor',p=>p.next_offset=0,/cursor/],
 ['premature end',p=>p.next_offset=null,/cursor/],
 ['changed content',p=>p.data_base64=Buffer.from('changed').toString('base64'),/integrity/],
 ['different retained identity',p=>p.checksum='a'.repeat(64),/identity/]
])test('browser transport rejects '+name,async()=>{const h=fixture(change);await assert.rejects(h.client.bytes('retained',h.file),reason);assert.equal(h.requests.length,1);});
