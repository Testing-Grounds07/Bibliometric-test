// Imported portable studies retain exact job records but no unified project-input.json.
// Rebuild an adjustable input from what the import did retain: the imported paper
// collection (matched by its archive checksum), the corpus eligibility, the original
// study protocol and an exact plan of the selected analysis step's lineage, re-bound to
// fresh corpus/audit steps over that collection. Nothing is inferred or approximated:
// any missing piece is reported by name instead.
import {clone,plan} from './study-model.js';

const BOOTSTRAP={build_corpus:'corpus',audit_corpus:'audit'};
const NON_ANALYSIS=new Set(['build_corpus','audit_corpus','validate','report','review','interpretation','export']);
const JOB_KEY=/^[a-z_]+_job$/;

export function isImportedManifest(manifest){return !!manifest?.files?.some(file=>file.path==='import-receipt.json')&&!manifest.files.some(file=>file.path==='project-input.json');}

const fail=detail=>{throw Error('This imported study cannot be adjusted: '+detail);};

// read(path) returns parsed JSON for a file of this result.
// evidence: project evidence rows ({id,archive_sha256,createdAt}); result: the project's row for this result.
export async function importedAdjustInput({read,manifest,evidence=[],result,stepId,newId=()=>crypto.randomUUID()}){
 if(!isImportedManifest(manifest))return null;
 const has=path=>manifest.files.some(file=>file.path===path);
 const origin=manifest.files.find(file=>file.path===`transfer-origin/${manifest.execution_id}/source.zip`);
 const missing=[];if(!has('study-spec.json'))missing.push('its original protocol (study-spec.json)');if(!origin)missing.push('its original uploaded archive (transfer-origin/'+manifest.execution_id+'/source.zip)');
 if(missing.length)fail('the saved result is missing '+missing.join(' and ')+'.');
 const matches=evidence.filter(row=>row.archive_sha256===origin.sha256);
 if(!matches.length)fail('its imported paper collection (archive '+origin.sha256.slice(0,12)+'…) is not in this project.');
 const when=result?.computedAt??result?.createdAt??Infinity,chosenEvidence=matches.length===1?matches[0]:[...matches].sort((a,b)=>Math.abs((a.createdAt??0)-when)-Math.abs((b.createdAt??0)-when))[0];
 const spec=await read('study-spec.json');
 if(!spec||typeof spec!=='object'||typeof spec.question!=='string')fail('its original protocol has no research question.');
 const records=new Map(),record=async jobId=>{if(!records.has(jobId)){if(!manifest.results.some(row=>row.job_id===jobId)||!has(`jobs/${jobId}/result.json`))fail('step '+jobId+' is referenced but not retained.');records.set(jobId,await read(`jobs/${jobId}/result.json`));}return records.get(jobId);};
 const audits=manifest.results.filter(row=>row.stage==='audit_corpus');
 if(!audits.length)fail('it has no audited paper collection (audit_corpus step).');
 const audit=await record(audits[0].job_id),corpusId=audit.result?.corpus_job||audit.execution_context?.spec?.dependencies?.build_corpus?.job_id;
 if(!corpusId)fail('its audit step does not name the paper collection it audited.');
 const corpus=await record(corpusId);
 const chosen=manifest.results.find(row=>row.step_id===stepId);
 if(!chosen||NON_ANALYSIS.has(chosen.stage))fail('choose one of its analysis steps (not the paper collection or audit) before adjusting.');
 // Walk the selected step's retained lineage (dependencies and *_job bindings).
 const order=manifest.results.map(row=>row.job_id),lineage=new Map(),visit=async jobId=>{
  if(lineage.has(jobId))return;const row=manifest.results.find(item=>item.job_id===jobId),value=await record(jobId);if(NON_ANALYSIS.has(row.stage))return;lineage.set(jobId,{row,value});
  for(const ref of Object.values(value.execution_context?.spec?.dependencies||{}))if(ref?.job_id)await visit(ref.job_id);
  for(const [key,ref]of Object.entries(value.parameters||{}))if(JOB_KEY.test(key)&&typeof ref==='string')await visit(ref);
 };
 await visit(chosen.job_id);
 const jobs=[...lineage.values()].sort((a,b)=>order.indexOf(a.row.job_id)-order.indexOf(b.row.job_id)),alias=new Map(jobs.map(({row},index)=>[row.job_id,`imported-${index+1}-${row.stage}`]));
 const steps=jobs.map(({row,value})=>{
  const parameters=clone(value.parameters||{}),job_bindings={},dependencies={};
  for(const [key,ref]of Object.entries(parameters))if(JOB_KEY.test(key)&&typeof ref==='string'){if(!alias.has(ref))fail(`step ${row.job_id} needs ${ref}, which is not an analysis step of this result.`);job_bindings[key]=alias.get(ref);delete parameters[key];}
  for(const [stage,ref]of Object.entries(value.execution_context?.spec?.dependencies||{})){if(BOOTSTRAP[stage])dependencies[stage]=BOOTSTRAP[stage];else if(alias.has(ref?.job_id))dependencies[stage]=alias.get(ref.job_id);else fail(`step ${row.job_id} depends on ${ref?.job_id||stage}, which is not retained.`);}
  if(!dependencies.build_corpus)dependencies.build_corpus='corpus';if(!dependencies.audit_corpus)dependencies.audit_corpus='audit';
  return {id:alias.get(row.job_id),stage:row.stage,parameters,dependencies,job_bindings,related_jobs:[],artifact_bindings:{}};
 });
 const protocol={...clone(spec),id:'interface-'+newId()};
 return {protocol,eligibility:clone(corpus.parameters?.eligibility||{}),plan:plan(steps),exchange:{parent:{evidence_id:chosenEvidence.id}},imported:{archive_sha256:origin.sha256,source_step:chosen.job_id,original_study_id:spec.id}};
}
