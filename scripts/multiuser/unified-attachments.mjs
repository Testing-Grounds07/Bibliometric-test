// Public scientific documents from one explicitly selected shared-engine step.
import {canonical,error} from './core.mjs';

export async function unifiedAttachment(integration,binding,choice,add){
 const {payload}=await integration.unified.result(binding,choice.resultId);
 await integration.unified.verifyExecution(payload);
 const manifest=payload.manifest,selected=manifest.results.find(item=>item.step_id===choice.step);
 if(!selected)throw error('Choose an explicit retained engine step for attachment.',422);
 const byPath=new Map(manifest.files.map(item=>[item.path,item]));
 const text=async name=>{const descriptor=byPath.get(name);if(!descriptor||descriptor.format!=='json'||descriptor.bytes>4*1024**2)throw error('Selected public scientific JSON is absent or exceeds4MiB.',422);await integration.files.verifyBytes(descriptor.sha256,{maxBytes:descriptor.bytes});const chunks=[];let offset=0;do{const page=await integration.files.readBytes(descriptor.sha256,{offset,maxBytes:1024**2,verificationMaxBytes:descriptor.bytes});chunks.push(Buffer.from(page.data_base64,'base64'));offset=page.next_offset;await integration.auth.authorize(binding,binding.projectId);}while(offset!==null);return Buffer.concat(chunks).toString('utf8');};
 const read=async name=>JSON.parse(await text(name));
 const record=await read(`jobs/${selected.job_id}/result.json`),spec=record.execution_context?.spec;
 let graphJob=selected.job_id,graphName='graph.json',fit;
 if(selected.stage==='run_analysis'){
  graphJob=spec?.dependencies?.construct_network?.job_id;
  fit=await read(`jobs/${selected.job_id}/analysis-results.json`);
  if(record.parameters.optimizer==='leiden_joint_layers'){
   if(!Number.isInteger(choice.layer)||choice.layer<0||!record.parameters.layer_job_ids?.[choice.layer])throw error('Choose an explicit retained joint layer for its graph/source population.',422);
   graphJob=record.parameters.layer_job_ids[choice.layer];
  }
  add('analysis-results.json',await text(`jobs/${selected.job_id}/analysis-results.json`),'Exact complete public analysis output; all retained runs, objective values and qualifications');
 }else if(selected.stage==='native'){
  if(!['network','general-network','order','clustering','drill','semantic-network','collaboration-network','history','backbone'].includes(record.parameters.operation))throw error('This native step is not a public graph attachment.',422);
  graphName='native-result.json';
  add('native-receipt.json',await text(`jobs/${selected.job_id}/native-receipt.json`),'Exact model/settings/input/source-universe and execution receipt for the selected public graph');
 }else if(selected.stage!=='construct_network')throw error('Choose a construction, fit or native graph step.',422);
 const graphText=await text(`jobs/${graphJob}/${graphName}`),graph=JSON.parse(graphText);
 if(!Array.isArray(graph.nodes))throw error('Selected artifact is not a retained graph.',422);
 add('graph.json',graphText,'Exact complete frozen graph with all declared nodes and isolates');
 const run=choice.run??null,layer=choice.layer??null;
 if(run!==null||layer!==null){
  if(!fit||!Number.isInteger(run)||run<0||layer!==null&&(!Number.isInteger(layer)||layer<0))throw error('Choose an explicit retained analysis run and optional slice.',422);
  const retained=fit.runs?.[run],membership=layer===null?retained?.membership:retained?.slice_memberships?.[layer]??(record.parameters.mode==='shared_node_multiplex'?retained?.membership:null);
  if(!membership)throw error('Selected run/slice membership is absent.',422);
  add('membership.json',canonical(membership),'Explicitly selected retained run/slice; no best-run inference or new calculation');
 }
 if(choice.checkSteps!==undefined&&(!Array.isArray(choice.checkSteps)||choice.checkSteps.length>3||new Set(choice.checkSteps).size!==choice.checkSteps.length))throw error('Select up to3 distinct exact check steps.',422);
 for(const step of choice.checkSteps||[]){
  const ref=manifest.results.find(item=>item.step_id===step);if(!ref||!['validate','diagnostics'].includes(ref.stage))throw error('Selected public check step is absent.',422);
  const check=await read(`jobs/${ref.job_id}/result.json`),dependencies=check.execution_context?.spec?.dependencies||{};
  if(dependencies.construct_network?.job_id!==graphJob||dependencies.run_analysis&&dependencies.run_analysis.job_id!==selected.job_id)throw error('Attached check is not bound to the selected graph/run lineage.',409);
  const files=manifest.files.filter(file=>file.path.startsWith(`jobs/${ref.job_id}/`)&&['validation-report.json','verifier-receipt.json','diagnostics.json','diagnostic-results.json'].includes(file.path.split('/').at(-1)));
  if(!files.length)throw error('Selected check has no supported public JSON output.',422);
  for(const file of files)add(step+'-'+file.path.split('/').at(-1),await text(file.path),'Exact prior selected check output; attachment does not constitute a fresh review');
 }
 const graphRecord=await read(`jobs/${graphJob}/result.json`),corpusJob=graphRecord.execution_context?.spec?.dependencies?.build_corpus?.job_id;
 let sourceIds,sourceBinding;
 if(graphName==='native-result.json'){
  const receiptPath=`jobs/${graphJob}/native-receipt.json`,receipt=await read(receiptPath);sourceIds=receipt.source_ids;sourceBinding={path:receiptPath,sha256:byPath.get(receiptPath).sha256};
 }else{
  if(!corpusJob)throw error('Selected graph has no explicit retained source population.',409);
  const corpusPath=`jobs/${corpusJob}/corpus.json`,corpus=await read(corpusPath);sourceIds=corpus.map(row=>row.id);sourceBinding={path:corpusPath,sha256:byPath.get(corpusPath).sha256};
 }
 if(!Array.isArray(sourceIds))throw error('Selected source population is not retained.',409);
 const input=payload.input_binding.request.input_json?JSON.parse(payload.input_binding.request.input_json):null;
 return {parentEvidenceId:input?.exchange.parent.evidence_id,parentEvidenceChecksum:input?.exchange.parent.evidence_checksum,
         definition:graph.spec||graph.construction||record.parameters,operation:record.parameters.operation||graph.method||selected.stage,
         universe:graph.nodes.map(node=>String(node.id)),sourceIds,settings:record.parameters,
         selection:{step:choice.step,run,layer,checkSteps:choice.checkSteps||[],source_population:sourceBinding,job_id:selected.job_id,result_sha256:selected.result_sha256}};
}
