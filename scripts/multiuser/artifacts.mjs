import {mkdir, readFile, rename, unlink, realpath, readdir, stat, open} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {canonical, digest, error} from './core.mjs';

export class FileArtifacts {
 constructor(root) { this.root = path.resolve(root); }
 async init(publicRoot) {
  await mkdir(this.root, {recursive: true}); this.root = await realpath(this.root);
  if (publicRoot) { const web = await realpath(publicRoot), relative = path.relative(web, this.root); if (!relative || !relative.startsWith('..') && !path.isAbsolute(relative)) throw error('Artifact storage must be outside the web root.', 500); }
 }
 location(checksum) {
  if (!/^[a-f0-9]{64}$/.test(checksum)) throw error('Invalid artifact checksum.');
  return path.join(this.root, checksum.slice(0, 2), checksum + '.json');
 }
 async put(value) {
  return this.putBytes(Buffer.from(canonical(value)),{format:'json',mediaType:'application/json',maxBytes:Number.MAX_SAFE_INTEGER});
 }
 async putBytes(value,options={}) {
  if(!Buffer.isBuffer(value)&&!(value instanceof Uint8Array))throw error('Artifact content must be exact bytes.',422);
  return this.putStream([value],options);
 }
 async putStream(chunks,{format='bytes',mediaType='application/octet-stream',maxBytes=64*1024*1024}={}) {
  if(typeof format!=='string'||!/^[a-z][a-z0-9._-]{0,63}$/.test(format)||typeof mediaType!=='string'||mediaType.length>200||!mediaType.includes('/')||!Number.isSafeInteger(maxBytes)||maxBytes<0)throw error('Invalid typed artifact contract.',422);
  const temporary=path.join(this.root,'.'+randomUUID()+'.pending'),hash=createHash('sha256');let handle,total=0;
  try{
   handle=await open(temporary,'wx');
   for await(const chunk of chunks){
    if(!Buffer.isBuffer(chunk)&&!(chunk instanceof Uint8Array))throw error('Artifact stream must contain bytes.',422);
    const data=Buffer.from(chunk);total+=data.length;
    if(!Number.isSafeInteger(total)||total>maxBytes)throw error('Artifact exceeds its explicit byte budget.',413);
    hash.update(data);let offset=0;while(offset<data.length){const written=await handle.write(data,offset,data.length-offset);if(!written.bytesWritten)throw error('Artifact write made no progress.',500);offset+=written.bytesWritten;}
   }
   await handle.sync();await handle.close();handle=null;
   const checksum=hash.digest('hex'),destination=this.location(checksum);await mkdir(path.dirname(destination),{recursive:true});
   for(let attempt=0;;attempt++){
    try{await rename(temporary,destination);break;}
    catch(problem){
     if(!['EPERM','EACCES','EEXIST','ENOTEMPTY'].includes(problem.code))throw problem;
     // Concurrent identical content already has its final checksum address.
     // Windows may deny replacing that file while another reader has it open.
     try{const existing=await this.verifyBytes(checksum,{maxBytes:total});if(existing.bytes===total)break;throw error('Existing content length differs from its checksum.',409);}
     catch(verification){if(verification.code!=='ENOENT')throw verification;}
     if(attempt>=50)throw problem;await new Promise(resolve=>setTimeout(resolve,10));
    }
   }
   // All formats share the legacy checksum address. The .json suffix is a
   // storage detail, not a content-type claim; identical bytes share one file.
   return {checksum,bytes:total,format,mediaType,storage:'filesystem'};
  }finally{
   if(handle)await handle.close();
   await unlink(temporary).catch(problem=>{if(problem.code!=='ENOENT')throw problem;});
  }
 }
 async verifyBytes(checksum,{maxBytes=Number.MAX_SAFE_INTEGER}={}) {
  const {data,...verified}=await this._scanBytes(checksum,{maxBytes});return verified;
 }
 async _scanBytes(checksum,{maxBytes,offset=0,pageBytes=0}) {
  if(!Number.isSafeInteger(maxBytes)||maxBytes<0)throw error('Invalid artifact verification bound.',422);
  const handle=await open(this.location(checksum),'r');
  try{
   const metadata=await handle.stat();if(metadata.size>maxBytes)throw error('Artifact exceeds verification byte budget.',413);
   const hash=createHash('sha256'),data=Buffer.alloc(Math.min(pageBytes,Math.max(0,metadata.size-offset)));let total=0;
   // Capture the page from the same open stream that supplies the verified hash.
   // A pathname replacement cannot change which bytes are returned after verification.
   for await(const chunk of handle.createReadStream({autoClose:false})){
    const start=Math.max(offset,total),end=Math.min(offset+data.length,total+chunk.length);
    if(end>start)chunk.copy(data,start-offset,start-total,end-total);
    total+=chunk.length;if(total>maxBytes)throw error('Artifact exceeds verification byte budget.',413);hash.update(chunk);
   }
   if(total!==metadata.size||hash.digest('hex')!==checksum)throw error('Stored artifact failed its integrity check.',500);
   if(offset>total)throw error('Artifact byte offset exceeds its length.',422);
   return {checksum,bytes:total,data};
  }finally{await handle.close();}
 }
 async readBytes(checksum,{offset=0,maxBytes=32000,verificationMaxBytes=Number.MAX_SAFE_INTEGER}={}) {
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>1024*1024)throw error('Invalid bounded artifact byte page.',422);
  const {data,...verified}=await this._scanBytes(checksum,{maxBytes:verificationMaxBytes,offset,pageBytes:maxBytes});
  return {...verified,offset,data_base64:data.toString('base64'),chunk_sha256:digest(data),next_offset:offset+data.length<verified.bytes?offset+data.length:null};
 }
 async get(checksum) {
  const content = await readFile(this.location(checksum));
  if (digest(content) !== checksum) throw error('Stored artifact failed its integrity check.', 500);
  return JSON.parse(content);
 }
 async files() {
  const result = [];
  for (const folder of await readdir(this.root, {withFileTypes: true})) {
   if (!folder.isDirectory() || !/^[a-f0-9]{2}$/.test(folder.name)) continue;
   for (const file of await readdir(path.join(this.root, folder.name))) if (/^[a-f0-9]{64}\.json$/.test(file)) {
    const checksum = file.slice(0, -5); if (checksum.slice(0, 2) === folder.name) result.push({checksum, bytes: (await stat(this.location(checksum))).size});
   }
  }
  return result;
 }
 async remove(checksum) { await unlink(this.location(checksum)).catch(problem => { if (problem.code !== 'ENOENT') throw problem; }); }
 async pending(){
  const result=[];for(const item of await readdir(this.root,{withFileTypes:true}))if(/^\.[a-f0-9-]{36}\.pending$/.test(item.name)){
   if(!item.isFile()||item.isSymbolicLink())throw error('Unexpected staging alias; inspect storage manually.',409);
   result.push({name:item.name,bytes:(await stat(path.join(this.root,item.name))).size});
  }return result;
 }
 async removePending(name){if(!/^\.[a-f0-9-]{36}\.pending$/.test(name))throw error('Invalid staging identity.',422);await unlink(path.join(this.root,name));}
}
