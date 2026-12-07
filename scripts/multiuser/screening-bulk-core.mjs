import {canonical,digest,error} from './core.mjs';
import {exact,hashId,recordKey,availableText,inspectPacket,parseWire} from './corpus-screening-core.mjs';

export const REVIEW='bnr.screening-review.v1',BATCH='bnr.screening-decision-batch.v1',MAX_BATCH=32*1024**2,MAX_REVIEW=64*1024**2;
export const CSV_FIELDS=['schema_version','target_sha256','revision','record_key','decision','note','title','year','type','recommendation','reason'];
export const CHOICES=['include','exclude','undecided'];
export const stateOf=row=>({decision:row?.decision||'undecided',note:row?.note||''});
export const sameState=(a,b)=>a.decision===b.decision&&a.note===b.note;
function isoTimestamp(value){
 if(typeof value!=='string')return false;
 const parts=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
 if(!parts||!Number.isFinite(Date.parse(value)))return false;
 const [year,month,day,hour,minute,second]=parts.slice(1).map(Number),leap=year%4===0&&(year%100!==0||year%400===0);
 return year>0&&month>=1&&month<=12&&day>=1&&day<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]&&hour<24&&minute<60&&second<60;
}
export function criteriaIds(scope){return Object.entries({inclusion:scope.inclusion,exclusion:scope.exclusion}).flatMap(([kind,values])=>values.map((label,index)=>({id:kind+':'+index,label,kind})));}
export function selector(value={},scope){
 exact(value,['query','decision','recommendation','year_min','year_max','types','text','criterion_id','record_keys'],'bulk selector');
 const result={query:'',decision:'all',recommendation:'all',types:[],text:'all',criterion_id:'all',...structuredClone(value)};
 if(typeof result.query!=='string'||result.query.length>500||!['all',...CHOICES].includes(result.decision)||!['all','include','exclude','uncertain','pending'].includes(result.recommendation)||!['all','full_text','abstract','title_only','missing'].includes(result.text))throw error('Choose valid screening filters.',422);
 for(const key of ['year_min','year_max'])if(result[key]!==undefined&&(!Number.isSafeInteger(result[key])||result[key]<-9999||result[key]>9999))throw error('Use whole numeric screening years.',422);
 if(result.year_min>result.year_max)throw error('Order the screening year range.',422);
 if(!Array.isArray(result.types)||result.types.length>100||result.types.some(t=>typeof t!=='string'||!t||t.length>100)||new Set(result.types).size!==result.types.length)throw error('Choose explicit document types.',422);
 if(!['all','uncategorized',...criteriaIds(scope).map(c=>c.id)].includes(result.criterion_id))throw error('The reason group does not belong to these frozen criteria.',422);
 if(result.record_keys!==undefined&&(!Array.isArray(result.record_keys)||result.record_keys.length>100000||result.record_keys.some(k=>!hashId(k))||new Set(result.record_keys).size!==result.record_keys.length))throw error('Select unique physical paper keys.',422);
 return result;
}
export function querySelector(params){
 const result={};for(const key of ['query','decision','recommendation','text','criterion_id'])if(params.has(key))result[key]=params.get(key);
 for(const key of ['year_min','year_max'])if(params.has(key))result[key]=Number(params.get(key));
 if(params.has('types'))try{result.types=JSON.parse(params.get('types'));}catch{throw error('Document types must be a JSON array.',422);}
 return result;
}
export function rowInfo(raw,state,index,sourceHash,policy){
 const {availableText:text}=availableText(raw),recommendation=state?.recommendationPolicy===policy?state.recommendation||'pending':'pending';
 return {index,key:recordKey(sourceHash,index),title:text.title||'Title unavailable',year:Number.isInteger(raw.publication_year)?raw.publication_year:Number.isInteger(raw.year)?raw.year:null,type:typeof raw.type==='string'?raw.type:'',text:text.full_text?'full_text':text.abstract?'abstract':text.title?'title_only':'missing',search:[typeof raw.id==='string'?raw.id:'',text.title,text.abstract].join(' ').toLowerCase(),decision:state?.decision||'undecided',recommendation,criterion_ids:recommendation==='pending'?[]:state?.criterionIds||[]};
}
export function selectRows(raw,states,sourceHash,policy,filters,order='source'){
 if(!['source','uncertain_first'].includes(order))throw error('Choose source or uncertain-first order.',422);
 const keys=filters.record_keys?new Set(filters.record_keys):null,known=new Set(),result=[],needle=filters.query.toLowerCase();
 for(let index=0;index<raw.length;index++){
  const key=recordKey(sourceHash,index);if(keys)known.add(key);const row=rowInfo(raw[index],states.get(key),index,sourceHash,policy);
  if(keys&&!keys.has(key)||needle&&!row.search.includes(needle)||filters.decision!=='all'&&filters.decision!==row.decision||filters.recommendation!=='all'&&filters.recommendation!==row.recommendation||filters.types.length&&!filters.types.includes(row.type)||filters.text!=='all'&&filters.text!==row.text||filters.year_min!==undefined&&(row.year===null||row.year<filters.year_min)||filters.year_max!==undefined&&(row.year===null||row.year>filters.year_max)||filters.criterion_id==='uncategorized'&&row.criterion_ids.length||!['all','uncategorized'].includes(filters.criterion_id)&&!row.criterion_ids.includes(filters.criterion_id))continue;
  delete row.search;result.push(row);
 }
 if(keys&&[...keys].some(k=>!known.has(k)))throw error('A selected paper is outside this exact corpus.',422);
 if(order==='uncertain_first'){const rank={uncertain:0,pending:1,include:2,exclude:3};result.sort((a,b)=>rank[a.recommendation]-rank[b.recommendation]||a.index-b.index);}
 return result;
}
export function facets(rows,scope){
 const recommendations={include:0,exclude:0,uncertain:0,pending:0},text={full_text:0,abstract:0,title_only:0,missing:0},types=new Map(),criteria=Object.fromEntries(criteriaIds(scope).map(c=>[c.id,{...c,count:0}]));let uncategorized=0;
 for(const row of rows){recommendations[row.recommendation]++;text[row.text]++;if(row.type)types.set(row.type,(types.get(row.type)||0)+1);if(!row.criterion_ids.length)uncategorized++;for(const id of row.criterion_ids)if(criteria[id])criteria[id].count++;}
 return {recommendations,text,types:Object.fromEntries(types),criteria:[...Object.values(criteria),{id:'uncategorized',label:'No reported criterion',count:uncategorized}]};
}
export function changedRows(selected,states,action,note){
 if(![...CHOICES,'accept_suggestions'].includes(action)||note!==undefined&&(typeof note!=='string'||note.length>10000))throw error('Choose an explicit bulk decision and bounded note.',422);
 let skipped=0,unchanged=0,bytes=0;const changes=[];
 for(const row of selected){if(action==='accept_suggestions'&&!['include','exclude'].includes(row.recommendation)){skipped++;continue;}const before=stateOf(states.get(row.key)),after={decision:action==='accept_suggestions'?row.recommendation:action,note:note===undefined?before.note:note};
  if(sameState(before,after)){unchanged++;continue;}const change={record_key:row.key,record_index:row.index,before,after};bytes+=Buffer.byteLength(canonical(change));if(bytes>MAX_BATCH-100000)throw error('This change exceeds the32MiB batch limit. Use a shorter shared reason or a smaller selection.',413);changes.push(change);
 }return {changes,skipped,unchanged};
}
export function countsAfter(before,records){const after={...before};for(const row of records){for(const [state,sign] of [[row.before,-1],[row.after,1]]){after[state.decision==='include'?'kept':state.decision==='exclude'?'excluded':'unreviewed']+=sign;}}after.retained=after.total-after.excluded;return after;}
export function validateBatch(envelope,packet,raw){
 exact(envelope,['batch_json','sha256'],'decision batch envelope');if(typeof envelope.batch_json!=='string'||Buffer.byteLength(envelope.batch_json)>MAX_BATCH||digest(envelope.batch_json)!==envelope.sha256)throw error('Decision batch original bytes changed.',422);
 const value=parseWire(envelope.batch_json);exact(value,['schema_version','batch_id','target_sha256','source_records_sha256','revision','created_at','action','reason','source','undo_of','records'],'decision batch');
 if(value.schema_version!==BATCH||!hashId(value.batch_id)||value.target_sha256!==packet.target_sha256||value.source_records_sha256!==packet.source_records_sha256||!Number.isSafeInteger(value.revision)||value.revision<1||!isoTimestamp(value.created_at)||typeof value.reason!=='string'||value.reason.length>2000||!['include','exclude','undecided','accept_suggestions','manual','csv','undo'].includes(value.action)||value.undo_of!==undefined&&value.undo_of!==null&&!hashId(value.undo_of)||!Array.isArray(value.records)||value.records.length>raw.length)throw error('Decision batch scope or metadata is invalid.',422);
 exact(value.source,['kind','actor_id'],'batch source');if(!['browser','authorized_skill','standalone','imported_recorded'].includes(value.source.kind)||value.source.actor_id!==undefined&&(typeof value.source.actor_id!=='string'||value.source.actor_id.length>500))throw error('Invalid reported batch source.',422);
 const seen=new Set();for(const row of value.records){exact(row,['record_key','record_index','before','after'],'batch change');if(!Number.isSafeInteger(row.record_index)||row.record_index<0||row.record_index>=raw.length||row.record_key!==recordKey(packet.source_records_sha256,row.record_index)||seen.has(row.record_key))throw error('Batch changes must bind distinct physical observations.',422);seen.add(row.record_key);for(const state of [row.before,row.after]){exact(state,['decision','note'],'batch decision');if(!CHOICES.includes(state.decision)||typeof state.note!=='string'||state.note.length>10000)throw error('Invalid batch decision or note.',422);}if(sameState(row.before,row.after))throw error('A decision batch must contain actual changes.',422);}
 return value;
}
export function validateReview(value){
 exact(value,['schema_version','packet','batches','source_policy'],'screening review');if(value.schema_version!==REVIEW||!Array.isArray(value.batches))throw error('Review envelope schema is invalid.',422);if(Buffer.byteLength(canonical(value))>MAX_REVIEW||value.batches.length>1000)throw error('Review export exceeds64MiB or1000batches.',413);
 const {records,target}=inspectPacket(value.packet),seen=new Map();for(const envelope of value.batches){const batch=validateBatch(envelope,value.packet,records);if(seen.has(batch.batch_id))throw error('Duplicate decision batch identity.',422);seen.set(batch.batch_id,batch);}
 let revision=0;const final=new Map();for(const batch of seen.values()){if(batch.revision<=revision)throw error('Retain batches in strictly increasing review revision order.',422);revision=batch.revision;for(const row of batch.records){if(final.has(row.record_key)&&!sameState(final.get(row.record_key),row.before))throw error('Decision history contains a discontinuous change.',422);final.set(row.record_key,row.after);}if(batch.undo_of){const original=seen.get(batch.undo_of);if(!original||original.batch_id===batch.batch_id||original.revision>=batch.revision||canonical(batch.records.map(r=>[r.record_key,r.before,r.after]).sort((a,b)=>a[0].localeCompare(b[0])))!==canonical(original.records.map(r=>[r.record_key,r.after,r.before]).sort((a,b)=>a[0].localeCompare(b[0]))))throw error('Undo must reference and exactly reverse an earlier retained batch.',422);}}
 const current=new Map(value.packet.decisions.map(row=>[row.record_key,{decision:row.decision,note:row.note||''}]));for(const [key,state] of final)if(!sameState(state,current.get(key)||{decision:'undecided',note:''}))throw error('Final history decisions differ from the supplied screening packet.',422);
 if(value.source_policy!==undefined){exact(value.source_policy,['schema_version','target_sha256','source','localAiAllowed','execution_attestation'],'source policy');if(value.source_policy.schema_version!=='bnr.screening-source-policy.v1'||value.source_policy.target_sha256!==value.packet.target_sha256||value.source_policy.source!=='skill_subagent'||value.source_policy.localAiAllowed!==false||value.source_policy.execution_attestation!=='Source reservation only; no subagent execution asserted')throw error('Source reservation differs from the exact screening target.',422);}
 return {records,target,batches:[...seen.values()]};
}
export const csvCell=value=>{const text=String(value??'');return /^\s*[=+\-@]|^[\t\r\n]/.test(text)?"'"+text:text;};
const csvQuote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
export function csvExport(packet,raw,states,revision,policy){
 const lines=[CSV_FIELDS.join(',')];for(let i=0;i<raw.length;i++){const key=recordKey(packet.source_records_sha256,i),state=states.get(key),row=rowInfo(raw[i],state,i,packet.source_records_sha256,policy),advice=state?.recommendationPolicy===policy?(state.recommendationReason!==null&&state.recommendationReason!==undefined?{recommendation:state.recommendation,reason:state.recommendationReason}:state.recommendationJson?JSON.parse(state.recommendationJson):null):null;lines.push(['bnr.screening-csv.v1',packet.target_sha256,revision,key,row.decision,csvCell(state?.note||''),csvCell(row.title),row.year??'',csvCell(row.type),advice?.recommendation||'pending',csvCell(advice?.reason||'')].map(csvQuote).join(','));}const text=lines.join('\r\n')+'\r\n';if(Buffer.byteLength(text)>MAX_BATCH)throw error('Spreadsheet export exceeds32MiB.',413);return text;
}
export function parseCsv(text){
 if(typeof text!=='string'||Buffer.byteLength(text)>MAX_BATCH)throw error('Provide a UTF8 CSV file up to32MiB.',413);if(text.startsWith('\uFEFF'))text=text.slice(1);
 const rows=[];let row=[],cell='',quoted=false,closed=false;for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}if(c==='"'){if(cell||closed)throw error('Malformed CSV quotation.',422);quoted=true;}else if(c===','){row.push(cell);cell='';closed=false;}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';closed=false;}else{if(closed)throw error('Unexpected text after a quoted CSV field.',422);cell+=c;}}
 if(quoted)throw error('Unclosed CSV field.',422);if(cell||row.length||closed){row.push(cell);rows.push(row);}while(rows.length&&rows.at(-1).every(v=>v===''))rows.pop();return rows;
}
export function csvChanges(text,packet,raw,states,revision){
 const rows=parseCsv(text),header=rows.shift();if(!header||canonical(header)!==canonical(CSV_FIELDS))throw error('Use the exported screening CSV columns in their original order.',422);if(rows.length>raw.length)throw error('CSV has more rows than the saved corpus.',422);
 const indices=new Map(raw.map((_,i)=>[recordKey(packet.source_records_sha256,i),i])),seen=new Set(),changes=[];let unchanged=0;
 for(const cells of rows){if(cells.length!==CSV_FIELDS.length)throw error('CSV row has missing or extra columns.',422);const row=Object.fromEntries(header.map((name,i)=>[name,cells[i]]));if(row.schema_version!=='bnr.screening-csv.v1'||row.target_sha256!==packet.target_sha256||row.revision!==String(revision)||!indices.has(row.record_key)||seen.has(row.record_key)||!CHOICES.includes(row.decision)||row.note.length>10000)throw error('CSV must bind this exact review revision and unique corpus records.',409);seen.add(row.record_key);const before=stateOf(states.get(row.record_key)),after={decision:row.decision,note:row.note===csvCell(before.note)?before.note:row.note};if(sameState(before,after)){unchanged++;continue;}changes.push({record_key:row.record_key,record_index:indices.get(row.record_key),before,after});}
 if(Buffer.byteLength(canonical(changes))>MAX_BATCH-100000)throw error('Spreadsheet changes exceed one32MiB batch.',413);return {changes,skipped:0,unchanged,matched:rows.length};
}
