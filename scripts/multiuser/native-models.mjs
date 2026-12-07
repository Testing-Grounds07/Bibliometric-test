import {createReadStream} from 'node:fs';
import {readdir,lstat,realpath} from 'node:fs/promises';
import path from 'node:path';
import {canonical,digest,error} from './core.mjs';
import {runEngine} from './research-runner.mjs';

export async function executeModel(computations,job,input,settings,signal,policyGuard){
 const runner=computations.researchIntegration?.runner,preset=runner?.nativeModels?.[job.stage==='screening'?'description':job.stage];
 if(!preset)throw error('Configure exactly one pinned shared-engine model preset.',503);
 const operator=await computations.modelProfile();
 if(settings.modelOperatorIdentity!==operator)throw error('Queued model assets changed; submit a fresh explicit calculation.',409);
 const options=job.stage==='keywords'?{preset_id:preset.preset_id,timeout_seconds:Math.min(1200,preset.settings.timeout_seconds),max_total_characters:10000000}:{preset_id:preset.preset_id,cluster:String(settings.cluster),timeout_seconds:preset.settings.timeout_seconds,max_output_tokens:preset.settings.max_output_tokens,context_tokens:preset.settings.context_tokens,repair_attempts:1};
 const budget={memory_mb:runner.nativeModelBudget.memory_mb,threads:runner.nativeModelBudget.threads,max_seconds:Math.min(runner.nativeModelBudget.max_seconds,options.timeout_seconds+180),max_disk_mb:1024};
 const input_json=canonical({operation:job.stage,input,settings:options,budget,operator_sha256:operator}),request={operation:'native_model',execution_id:job.id,input_json,input_sha256:digest(input_json)};
 const authorize=()=>computations.store.tx(true,async tx=>{await computations.store.fenced(tx,job);if(input.researchAuthorization)await computations.researchIntegration.auth.authorize(input.researchAuthorization,input.researchAuthorization.projectId,true,tx);if(policyGuard)await policyGuard(tx);if(!await computations.store.hasDemand(tx,job.id))throw error('No authorized model subscribers remain.',409);});
 const manifest=await runEngine(runner,request,signal,async()=>{},authorize);
 if(manifest.schema_version!=='bnr.model-continuation.v1'||manifest.execution_id!==job.id||manifest.input_sha256!==request.input_sha256||manifest.operator_sha256!==operator||manifest.operation!==job.stage||canonical(manifest.settings)!==canonical(options)||canonical(manifest.budget)!==canonical(budget))throw error('Model continuation admission changed.',409);
 const sources=new Map(runner.identity.sources);
 if(manifest.runtime?.python_sha256!==runner.identity.python_sha256||manifest.runtime.sources?.length!==sources.size||new Set(manifest.runtime.sources.map(source=>source.name)).size!==sources.size||manifest.runtime.sources.some(source=>sources.get(source.name)!==source.sha256))throw error('Model runtime differs from admission.',409);
 const workspace=await realpath(runner.workspace),root=await realpath(path.join(workspace,'model-'+job.id));
 if(path.relative(workspace,root)!=='model-'+job.id)throw error('Model output escaped its owner.',409);
 const typed_artifacts=[];let total=0;
 async function ingest(folder,prefix=''){
  for(const item of await readdir(folder,{withFileTypes:true})){
   signal?.throwIfAborted();await authorize();const file=path.join(folder,item.name),name=prefix+item.name;
   if(item.isSymbolicLink()||(await lstat(file)).isSymbolicLink())throw error('Model output aliases are forbidden.',409);
   if(item.isDirectory())await ingest(file,name+'/');
   else if(item.isFile()){
    const bytes=(await lstat(file)).size;total+=bytes;if(total>budget.max_disk_mb*1024**2)throw error('Model output exceeds disk budget.',413);
    const stored=await computations.files.putStream(createReadStream(file),{format:item.name.endsWith('.json')?'json':'bytes',mediaType:item.name.endsWith('.json')?'application/json':'application/octet-stream',maxBytes:bytes});
    if(stored.bytes!==bytes)throw error('Model bytes changed during ingestion.',409);typed_artifacts.push({...stored,path:name});
   }
  }
 }
 await ingest(root);
 const byName=new Map(typed_artifacts.map(file=>[file.path,file]));
 if(byName.get('input.json')?.checksum!==request.input_sha256||byName.get('receipt.json')?.checksum!==manifest.receipt_sha256||byName.get('output.json')?.checksum!==manifest.output.sha256||byName.get('output.json')?.bytes!==manifest.output.bytes)throw error('Model original-byte manifest verification failed.',409);
 const {receipt_sha256,...receipt}=manifest;
 if(byName.get('operator.json')?.checksum!==operator||canonical(await computations.files.get(byName.get('runtime.json')?.checksum))!==canonical(manifest.runtime)||canonical(await computations.files.get(receipt_sha256))!==canonical(receipt))throw error('Model retained identity bodies differ from admission.',409);
 const result=await computations.files.get(manifest.output.sha256);await authorize();
 return {...result,operatorIdentity:operator,inferenceProfile:job.stage==='screening'?'native_corpus_screening_chatml_v1':job.stage==='description'?'native_description_completion_chatml_v1':'native_keybert_mmr_v1',model_execution:{manifest,input_sha256:request.input_sha256},typed_artifacts};
}
