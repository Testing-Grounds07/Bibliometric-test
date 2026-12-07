import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,readdir,open} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {FileArtifacts} from './artifacts.mjs';
import {digest} from './core.mjs';
import {randomUUID} from 'node:crypto';

async function fixture(run){const root=await mkdtemp(path.join(os.tmpdir(),'bm-typed-'));try{const files=new FileArtifacts(root);await files.init();await run(files,root);}finally{await rm(root,{recursive:true,force:true});}}

test('interrupted staging writes are visible for explicit stopped-writer recovery',()=>fixture(async(files,root)=>{
 const name='.'+randomUUID()+'.pending';await writeFile(path.join(root,name),Buffer.alloc(17));
 assert.deepEqual(await files.pending(),[{name,bytes:17}]);await assert.rejects(files.removePending('../escape'));
 await files.removePending(name);assert.deepEqual(await files.pending(),[]);
}));

test('binary bytes remain exact and readable in bounded hash-verified pages',()=>fixture(async files=>{
 const bytes=Buffer.from([0,255,0,13,10,128,42]),ref=await files.putBytes(bytes,{format:'arrow',mediaType:'application/vnd.apache.arrow.file',maxBytes:bytes.length});
 assert.equal(ref.checksum,digest(bytes));assert.equal(ref.format,'arrow');assert.equal(ref.bytes,bytes.length);
 const first=await files.readBytes(ref.checksum,{maxBytes:3});assert.deepEqual(Buffer.from(first.data_base64,'base64'),bytes.subarray(0,3));assert.equal(first.next_offset,3);
 const rest=await files.readBytes(ref.checksum,{offset:3,maxBytes:20});assert.deepEqual(Buffer.from(rest.data_base64,'base64'),bytes.subarray(3));assert.equal(rest.next_offset,null);
 assert.equal((await files.readBytes(ref.checksum,{offset:bytes.length})).data_base64,'');
 await assert.rejects(files.readBytes(ref.checksum,{offset:bytes.length+1}));
}));

test('legacy JSON and typed copies share checksum identity and cleanup inventory',()=>fixture(async files=>{
 const json=await files.put({hello:'world'}),raw=await readFile(files.location(json.checksum));
 const binary=await files.putBytes(raw,{format:'bytes'});assert.equal(binary.checksum,json.checksum);assert.deepEqual(await files.get(json.checksum),{hello:'world'});
 assert.equal((await files.files()).length,1);await files.remove(binary.checksum);assert.deepEqual(await files.files(),[]);
}));

test('bounded streams fail without a completed content file and preserve older data',()=>fixture(async(files,root)=>{
 const old=await files.put({saved:true});
 async function* chunks(){yield Buffer.from('ab');yield Buffer.from('cde');}
 await assert.rejects(files.putStream(chunks(),{maxBytes:4}),/byte budget/);
 assert.deepEqual(await files.get(old.checksum),{saved:true});assert.equal((await files.files()).length,1);
 assert.equal((await readdir(root)).some(name=>name.endsWith('.pending')),false);
 await assert.rejects(files.putBytes('not bytes'));
}));

test('corrupt raw bytes and invalid ranges never produce successful pages',()=>fixture(async files=>{
 const ref=await files.putBytes(Buffer.from('evidence'));
 await assert.rejects(files.readBytes(ref.checksum,{maxBytes:0}));await assert.rejects(files.readBytes(ref.checksum,{offset:NaN}));
 await assert.rejects(files.readBytes(ref.checksum,{verificationMaxBytes:2}));
 await writeFile(files.location(ref.checksum),'changed');await assert.rejects(files.readBytes(ref.checksum),/integrity/);
}));

test('concurrent identical writes and empty bytes are stable content addresses',()=>fixture(async files=>{
 const [a,b]=await Promise.all([files.putBytes(Buffer.from('same')),files.putBytes(Buffer.from('same'))]);assert.equal(a.checksum,b.checksum);assert.equal((await files.files()).length,1);
 const empty=await files.putBytes(Buffer.alloc(0),{maxBytes:0});assert.equal(empty.bytes,0);assert.equal((await files.readBytes(empty.checksum)).next_offset,null);
}));

test('bytes returned remain part of the hashed stream when the file mutates during reading',t=>fixture(async files=>{
 const original=Buffer.alloc(128*1024,42),ref=await files.putBytes(original),probe=await open(files.location(ref.checksum),'r');
 const prototype=Object.getPrototypeOf(probe),stream=prototype.createReadStream;await probe.close();
 let changed=false;
 t.mock.method(prototype,'createReadStream',function(...args){
  const source=stream.apply(this,args);
  return (async function*(){for await(const chunk of source){yield chunk;if(!changed){changed=true;await writeFile(files.location(ref.checksum),Buffer.alloc(original.length,7));}}})();
 });
 try{
  try{const page=await files.readBytes(ref.checksum,{offset:100,maxBytes:100});assert.deepEqual(Buffer.from(page.data_base64,'base64'),original.subarray(100,200));}
  catch(problem){assert.match(problem.message,/integrity/);}
  assert.equal(changed,true);
 }finally{t.mock.restoreAll();}
}));
