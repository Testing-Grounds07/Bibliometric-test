// Validate saved view selectors against retained artifacts; never recalculate.
import {digest,error} from './core.mjs';

export function findingView(record){
 const view=record.view_state?.display?.studyView;if(!view)return {};
 return {view:Object.fromEntries(['resultId','step','run','layer','view'].filter(key=>Object.hasOwn(view,key)).map(key=>[key,view[key]]))};
}

export async function validateRetainedView(integration,binding,result,view){
 const selected=result.manifest.results.find(row=>row.step_id===view.step);
 if(!selected)throw error('The selected saved analysis step does not exist.',422);
 const read=async path=>{
  const index=result.manifest.files.findIndex(row=>row.path===path),file=result.manifest.files[index];
  if(!file||file.format!=='json'||file.bytes>32*1024**2)throw error('Selected view definition is absent or exceeds its read budget.',422);
  const chunks=[];let offset=0;
  do{const page=await integration.unified.bytes(binding,result.id,index,offset,32000),raw=Buffer.from(page.data_base64,'base64');if(page.path!==path||page.bytes!==file.bytes||page.checksum!==file.sha256||page.offset!==offset||digest(raw)!==page.chunk_sha256||page.next_offset!==null&&(!raw.length||page.next_offset!==offset+raw.length||page.next_offset>file.bytes))throw error('Retained view artifact changed.',409);chunks.push(raw);offset=page.next_offset;}while(offset!==null);
  const raw=Buffer.concat(chunks);if(raw.length!==file.bytes||digest(raw)!==file.sha256)throw error('Retained view artifact checksum changed.',409);return JSON.parse(raw.toString('utf8'));
 };
 if(selected.stage!=='run_analysis'){if(view.run!==0||(view.layer??0)!==0)throw error('This result has no selected search run or layer.',422);return;}
 const record=await read(`jobs/${selected.job_id}/result.json`),fit=await read(`jobs/${selected.job_id}/analysis-results.json`),run=fit.runs?.[view.run];
 if(!run)throw error('The selected saved search run does not exist.',422);
 const layer=view.layer??0,layers=record.parameters?.layer_job_ids;
 if(Array.isArray(layers)){if(!layers[layer])throw error('The selected saved layer does not exist.',422);}
 else if(Array.isArray(run.slice_memberships)){if(!run.slice_memberships[layer])throw error('The selected saved layer does not exist.',422);}
 else if(layer!==0)throw error('This saved result has no additional layers.',422);
}
