import {createHash,randomBytes} from 'node:crypto';
import {error} from './core.mjs';

export const SNAPSHOT_PARTS_VERSION='bnr.snapshot-browse-parts.v1';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const hex=(value,length)=>typeof value==='string'&&new RegExp('^[a-f0-9]{'+length+'}$').test(value);

// Process-local display transport, never scientific storage. Exact bytes are
// frozen once; every part is separately authorized by the HTTP route.
export class SnapshotPartsCache{
 constructor({maxEntries=2,maxBytes=256*1024**2,partBytes=512*1024,ttlMs=10*60*1000,now=Date.now}={}){
  if(!Number.isInteger(maxEntries)||maxEntries<1||maxEntries>8||!Number.isInteger(maxBytes)||maxBytes<1||maxBytes>256*1024**2||!Number.isInteger(partBytes)||partBytes<1||partBytes>512*1024||!Number.isInteger(ttlMs)||ttlMs<1||ttlMs>10*60*1000)throw Error('Invalid bounded snapshot cache configuration.');
  Object.assign(this,{maxEntries,maxBytes,partBytes,ttlMs,now});this.entries=new Map();this.bytes=0;
 }
 remove(token){const entry=this.entries.get(token);if(entry){this.bytes-=entry.bytes.length;this.entries.delete(token);}}
 expire(){for(const [token,entry]of this.entries)if(entry.expiresAt<=this.now())this.remove(token);}
 prepare(payload,{findingId,projectId}){
  this.expire();const bytes=Buffer.from(JSON.stringify(payload));
  if(bytes.length>this.maxBytes||Math.ceil(bytes.length/this.partBytes)>512)throw error('The complete saved view exceeds the bounded display transfer. Its full saved record remains available.',413);
  const sha256=hash(bytes);
  for(const [token,entry]of this.entries)if(entry.findingId===findingId&&entry.projectId===projectId&&entry.sha256===sha256){this.entries.delete(token);this.entries.set(token,entry);return entry.manifest;}
  while(this.entries.size>=this.maxEntries||this.bytes+bytes.length>this.maxBytes)this.remove(this.entries.keys().next().value);
  const token=randomBytes(16).toString('hex'),expiresAt=this.now()+this.ttlMs,parts=[];
  for(let offset=0;offset<bytes.length;offset+=this.partBytes){const part=bytes.subarray(offset,Math.min(offset+this.partBytes,bytes.length));parts.push(Object.freeze({index:parts.length,offset,bytes:part.length,sha256:hash(part)}));}
  const manifest=Object.freeze({schema_version:SNAPSHOT_PARTS_VERSION,findingId,projectId,token,sha256,totalBytes:bytes.length,partBytes:this.partBytes,partCount:parts.length,expiresAt,parts:Object.freeze(parts),encoding:'utf8-json-base64-parts',scope:'Complete exact browse JSON bytes; no scientific records or source fields are omitted by this transfer.'});
  this.entries.set(token,{findingId,projectId,token,sha256,expiresAt,bytes,manifest});this.bytes+=bytes.length;return manifest;
 }
 lookup({findingId,token,sha256}){
  if(!hex(token,32)||!hex(sha256,64))throw error('Invalid saved-view transfer identity.',422);
  this.expire();const entry=this.entries.get(token);
  if(!entry)throw error('This saved-view transfer expired or was evicted. Reopen the map to start a new bounded transfer.',410);
  if(entry.findingId!==findingId||entry.sha256!==sha256)throw error('Saved-view transfer does not match this exact finding and content.',404);
  this.entries.delete(token);this.entries.set(token,entry);return entry;
 }
 binding(input){const entry=this.lookup(input);return{findingId:entry.findingId,projectId:entry.projectId,sha256:entry.sha256};}
 part(input,index){
  const entry=this.lookup(input);
  if(!Number.isInteger(index)||index<0||index>=entry.manifest.partCount)throw error('Invalid saved-view part index.',422);
  const part=entry.manifest.parts[index];
  return{schema_version:SNAPSHOT_PARTS_VERSION,findingId:entry.findingId,projectId:entry.projectId,token:entry.token,payloadSha256:entry.sha256,totalBytes:entry.bytes.length,partCount:entry.manifest.partCount,...part,dataBase64:entry.bytes.subarray(part.offset,part.offset+part.bytes).toString('base64')};
 }
}
