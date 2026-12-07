import {readdir,open,realpath} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {digest,error} from './core.mjs';

// Runs in the durable owner after the engine process tree has exited. Docker
// daemon containers survive a killed Python finally block and need this owner.
export async function cleanupUnifiedContainers(config,request,{settle=true}={}){
 if(request.operation!=='unified'||!config.nativeRuntime?.docker)return [];
 if(!/^[a-f0-9-]{36}$/.test(request.execution_id))throw error('Invalid execution cleanup identity.',409);
 const workspace=await realpath(config.workspace),name='unified-'+request.execution_id,selected=path.join(workspace,name);
 let root;try{root=await realpath(selected);}catch(problem){if(problem.code==='ENOENT')return [];throw problem;}
 if(path.relative(workspace,root)!==name)throw error('Execution cleanup root escaped its owner.',409);
 let entries;try{entries=await readdir(path.join(root,'jobs'),{withFileTypes:true});}catch(problem){if(problem.code==='ENOENT')return [];throw problem;}
 const removed=[];
 const inherited=new Map((JSON.parse(request.input_json||'{}').parent?.files||[]).map(file=>[file.path,file.sha256]));
 for(const entry of entries){
  if(!entry.isDirectory()||entry.isSymbolicLink()||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(entry.name))continue;
  const folder=path.join(root,'jobs',entry.name);if(await realpath(folder)!==folder)throw error('Owned job alias changed during cleanup.',409);
  let specification,handle,inheritedOwner=false;try{handle=await open(path.join(folder,'native-owned-container.json'),'r');const bytes=Buffer.alloc(8193),{bytesRead}=await handle.read(bytes,0,bytes.length,0);if(bytesRead>8192)throw error('Cleanup metadata exceeds its bound.',409);const captured=bytes.subarray(0,bytesRead);specification=JSON.parse(captured);inheritedOwner=inherited.get('jobs/'+entry.name+'/native-owned-container.json')===digest(captured);}catch(problem){if(problem.code==='ENOENT')continue;throw problem;}finally{await handle?.close();}
  if(inheritedOwner)continue;
  const expected='bnr-native-'+digest(name+':'+entry.name).slice(0,32);
  if(specification.container_name!==expected||specification.docker!==config.nativeRuntime.docker)throw error('Container cleanup ownership differs.',409);
  const execute=promisify(execFile);
  // The process-tree owner has exited, but a daemon create request may already
  // be in flight. Retry the registered name; the container also has its own
  // fixed in-image timeout so a delayed daemon start cannot live indefinitely.
  for(let attempt=0;attempt<(settle?6:1);attempt++){
   if(attempt)await new Promise(resolve=>setTimeout(resolve,200));
   try{await execute(config.nativeRuntime.docker,['rm','--force',expected],{timeout:15000,windowsHide:true,maxBuffer:65536});if(!removed.includes(expected))removed.push(expected);}
   catch(problem){if(!/No such container/i.test(problem.stderr||''))throw error('Owned solver container cleanup failed; inspect '+expected,503);}
  }
 }
 return removed;
}
