import {readFile,readdir,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {canonical,error} from './core.mjs';

const loaded=new Map();
async function rootFor(engineRoot){return realpath(path.join(engineRoot||process.env.BIBLIOMAP_ENGINE_ROOT||fileURLToPath(new URL('../../../bibliometric-network-researcher',import.meta.url)),'src','bnr','native'));}
async function fingerprint(root){
 const entries=[];
 async function visit(folder,prefix){for(const item of(await readdir(folder,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){if(item.name==='__pycache__')continue;if(item.isSymbolicLink())throw error('Resolve scientific runtime aliases before startup.',503);const name=prefix+item.name,file=path.join(folder,item.name);if(item.isDirectory())await visit(file,name+'/');else if(item.isFile()){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);entries.push([name,hash.digest('hex')]);}}}
 await visit(root,'');return createHash('sha256').update(canonical({entries,node:process.version,nodeBytes:createHash('sha256').update(await readFile(process.execPath)).digest('hex')})).digest('hex');
}
export async function nativeIdentity(engineRoot){const root=await rootFor(engineRoot),identity=await fingerprint(root),old=loaded.get(root);if(old&&old.identity!==identity)throw error('Scientific runtime changed after loading; restart before computing.',409);return identity;}
export async function nativeEngine(engineRoot){const root=await rootFor(engineRoot),identity=await nativeIdentity(engineRoot);if(!loaded.has(root))loaded.set(root,{identity,engine:await import(pathToFileURL(path.join(root,'adapter.mjs')).href)});return loaded.get(root).engine;}
