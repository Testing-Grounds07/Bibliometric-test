import {canonical,digest,error} from './core.mjs';
export const SCREENING='bnr.corpus-screening.v1',TARGET='bnr.corpus-screening-target.v1',MAX_PACKET=32*1024**2;
export const hashId=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export function exact(value,keys,label='screening request'){if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(k=>!keys.includes(k)))throw error('Invalid '+label+' fields.',422);}
export function criteria(value){exact(value,['question','inclusion','exclusion','context'],'criteria');if(typeof value.question!=='string'||!value.question.trim()||value.question.length>10000)throw error('Describe the research question before screening.',422);for(const key of ['inclusion','exclusion'])if(!Array.isArray(value[key])||value[key].length>50||value[key].some(v=>typeof v!=='string'||!v.trim()||v.length>2000))throw error('Use explicit, bounded screening criteria.',422);if(!value.context||Array.isArray(value.context)||typeof value.context!=='object'||Buffer.byteLength(canonical(value.context))>20000)throw error('Invalid research context.',422);return structuredClone(value);}
export function eligibility(value={}){exact(value,['types','year_min','year_max'],'eligibility');if(value.types!==undefined&&(!Array.isArray(value.types)||value.types.length>100||value.types.some(v=>typeof v!=='string'||!v.length||v.length>100)))throw error('Invalid type eligibility.',422);for(const k of ['year_min','year_max'])if(value[k]!==undefined&&(!Number.isInteger(value[k])||value[k]<-9999||value[k]>9999))throw error('Invalid year eligibility.',422);if(value.year_min>value.year_max)throw error('Order eligibility years.',422);return structuredClone(value);}
export const recordKey=(sourceHash,index)=>digest([sourceHash,index]);
export function parseWire(wire){
 let value;try{value=JSON.parse(wire);}catch{throw error('Invalid screening JSON wire.',422);}
 let i=0;const whitespace=()=>{while(/\s/.test(wire[i]||'')&&i<wire.length)i++;};
 const string=()=>{const start=i++;while(i<wire.length){if(wire[i]==='\\'){i+=2;continue;}if(wire[i++]==='"')return JSON.parse(wire.slice(start,i));}throw error('Unclosed screening JSON text.',422);};
 const visit=depth=>{if(depth>100)throw error('Screening JSON nesting exceeds100 levels.',422);whitespace();if(wire[i]==='{'){i++;whitespace();const keys=new Set();if(wire[i]==='}'){i++;return;}for(;;){whitespace();const key=string();if(keys.has(key))throw error('Duplicate screening JSON fields are forbidden.',422);keys.add(key);whitespace();i++;visit(depth+1);whitespace();if(wire[i++]==='}')return;}}
  else if(wire[i]==='['){i++;whitespace();if(wire[i]===']'){i++;return;}for(;;){visit(depth+1);whitespace();if(wire[i++]===']')return;}}
  else if(wire[i]==='"')string();else while(i<wire.length&&!/[\s,}\]]/.test(wire[i]))i++;};
 visit(0);canonical(value);return value;
}
export function availableText(row){
 const title=typeof row.title==='string'?row.title:typeof row.display_name==='string'?row.display_name:'',full_text=typeof row.full_text==='string'?row.full_text:typeof row.fulltext==='string'?row.fulltext:'';let abstract='',abstractStatus='missing',inverted=row.abstract_inverted_index;if(typeof inverted==='string'&&inverted.trim()){try{if(Buffer.byteLength(inverted)>1024**2)throw Error();inverted=parseWire(inverted);if(!inverted||Array.isArray(inverted)||typeof inverted!=='object'){inverted=null;abstractStatus='invalid_index_excluded';}}catch{inverted=null;abstractStatus='invalid_index_excluded';}}
 if(typeof row.abstract==='string'){abstract=row.abstract;abstractStatus=abstract?'saved_abstract':'observed_empty';}
 else if(inverted&&typeof inverted==='object'&&!Array.isArray(inverted)){
  const words=new Map();let valid=true;for(const [word,positions]of Object.entries(inverted)){if(!Array.isArray(positions)||!positions.length){valid=false;break;}for(const p of positions){if(!Number.isSafeInteger(p)||p<0||p>200000||words.has(p)){valid=false;break;}words.set(p,word);}}
  let maximum=-1;for(const p of words.keys())maximum=Math.max(maximum,p);if(valid&&words.size&&maximum===words.size-1){abstract=[...words].sort((a,b)=>a[0]-b[0]).map(([,w])=>w).join(' ');abstractStatus='reconstructed_complete_index';}else abstractStatus=words.size?'gapped_or_invalid_index_excluded':'observed_empty';
 }
 return {availableText:{title,abstract,full_text},textCoverage:{abstractStatus,title:!!title,abstract:!!abstract,full_text:!!full_text,scope:'Saved observations only; absent text is unknown. No external retrieval.'}};
}
export function preparePacket(records,scope,filters={},sourceWire){
 if(!Array.isArray(records)||records.length>100000||records.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw error('Choose a bounded full corpus of paper observations.',422);
 const source_records_json=sourceWire??canonical(records);if(Buffer.byteLength(source_records_json)>MAX_PACKET||canonical(parseWire(source_records_json))!==canonical(records))throw error('Screening corpus exceeds32MiB or differs from its original observations.',413);
 const source_records_sha256=digest(source_records_json),target_json=canonical({schema_version:TARGET,source_records_sha256,criteria:criteria(scope),eligibility:eligibility(filters)});
 const packet={schema_version:SCREENING,source_records_json,source_records_sha256,target_json,target_sha256:digest(target_json),recommendations:[],decisions:[]};if(Buffer.byteLength(canonical(packet))>MAX_PACKET)throw error('Serialized screening packet exceeds32MiB.',413);return packet;
}
export function inspectPacket(packet){
 exact(packet,['schema_version','source_records_json','source_records_sha256','target_json','target_sha256','recommendations','decisions','provenance'],'packet');
 if(packet.schema_version!==SCREENING||typeof packet.source_records_json!=='string'||typeof packet.target_json!=='string'||Buffer.byteLength(canonical(packet))>MAX_PACKET||digest(packet.source_records_json)!==packet.source_records_sha256||digest(packet.target_json)!==packet.target_sha256)throw error('Screening packet bytes or hashes do not match.',422);
 if(Buffer.byteLength(packet.target_json)>1024**2)throw error('Screening target exceeds1MiB.',413);const records=parseWire(packet.source_records_json),target=parseWire(packet.target_json);
 if(!Array.isArray(records)||records.length>100000||records.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw error('Invalid screening observations.',422);
 canonical(records);canonical(target);
 exact(target,['schema_version','source_records_sha256','criteria','eligibility'],'target');if(target.schema_version!==TARGET||target.source_records_sha256!==packet.source_records_sha256)throw error('Screening target source changed.',422);criteria(target.criteria);eligibility(target.eligibility);
 const recommendations=validateRecommendations(packet.recommendations,packet,records),decisions=validateDecisions(packet.decisions,packet,records,true);
 if(packet.provenance!==undefined)provenance(packet.provenance);
 return {records,target,recommendations,decisions};
}
export function provenance(value){
 exact(value,['source','agentId','taskId','model','receipt','instructions','limitations','completed','execution','reportedAt'],'AI provenance');
 if(!['skill_subagent','local_model'].includes(value.source))throw error('Name the recommendation source.',422);
 if(value.source==='skill_subagent')for(const key of ['agentId','taskId','receipt'])if(typeof value[key]!=='string'||!value[key].trim()||value[key].length>(key==='receipt'?4000:500))throw error('Retain the screening subagent identity, task and execution receipt; a producer label alone is insufficient.',422);
 if(Buffer.byteLength(canonical(value))>100000)throw error('AI provenance exceeds100KB.',413);return structuredClone(value);
}
export function validateRecommendations(rows,packet,records){
 if(!Array.isArray(rows)||rows.length>records.length)throw error('Provide bounded per-record recommendations.',422);const seen=new Set();const criterionScope=rows.some(row=>row?.criterion_ids!==undefined)?parseWire(packet.target_json).criteria:null,allowedCriteria=new Set(criterionScope?[...criterionScope.inclusion.map((_,i)=>'inclusion:'+i),...criterionScope.exclusion.map((_,i)=>'exclusion:'+i)]:[]);
 return rows.map(row=>{
  exact(row,['record_index','record_key','recommendation','reason','evidence','text_coverage','provenance','criterion_ids'],'recommendation');const i=row.record_index;
  if(!Number.isSafeInteger(i)||i<0||i>=records.length||row.record_key!==recordKey(packet.source_records_sha256,i)||seen.has(i)||!['include','exclude','uncertain'].includes(row.recommendation)||typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>4000||!Array.isArray(row.evidence)||row.evidence.length>8)throw error('Recommendation does not bind an exact corpus record.',422);seen.add(i);
  if(row.recommendation!=='uncertain'&&!row.evidence.length)throw error('Keep/remove advice requires saved-text evidence.',422);
  const text=availableText(records[i]).availableText;for(const quote of row.evidence){exact(quote,['field','quote'],'evidence');if(!Object.hasOwn(text,quote.field)||typeof quote.quote!=='string'||!quote.quote.trim()||quote.quote.length>2000||!text[quote.field].includes(quote.quote))throw error('Recommendation quotes must occur in the exact saved text.',422);}
  if(row.criterion_ids!==undefined){if(!Array.isArray(row.criterion_ids)||row.criterion_ids.length>100||new Set(row.criterion_ids).size!==row.criterion_ids.length||row.criterion_ids.some(id=>!allowedCriteria.has(id)))throw error('Recommendation reason groups must refer to frozen screening criteria.',422);}
  if(row.text_coverage!==undefined&&Buffer.byteLength(canonical(row.text_coverage))>5000)throw error('Text coverage is too large.',422);if(row.provenance!==undefined)provenance(row.provenance);return structuredClone(row);
 });
}
export function validateDecisions(rows,packet,records,portable=false){
 if(!Array.isArray(rows)||rows.length>records.length)throw error('Provide bounded keep/exclude decisions.',422);const byKey=new Map(records.map((_,i)=>[recordKey(packet.source_records_sha256,i),i])),seen=new Set();
 return rows.map(row=>{exact(row,portable?['record_key','decision','note']:['recordKey','decision','note'],'decision');const key=portable?row.record_key:row.recordKey;if(!byKey.has(key)||seen.has(key)||!['include','exclude','undecided'].includes(row.decision)||typeof(row.note??'')!=='string'||(row.note||'').length>10000)throw error('Decision must name one exact corpus observation.',422);seen.add(key);return {record_key:key,record_index:byKey.get(key),decision:row.decision,note:row.note||''};});
}
export function selectedRecords(packet,records,decisions){const excluded=new Set(decisions.filter(d=>d.decision==='exclude').map(d=>d.record_key));return records.filter((_,i)=>!excluded.has(recordKey(packet.source_records_sha256,i)));}
export function portableDecision(row){return {record_key:row.record_key,decision:row.decision,note:row.note||''};}
export function modelRecords(packet,records,indices){
 const prefix=(text,limit)=>text.slice(0,limit).replace(/[\uD800-\uDBFF]$/,'');let budget=12000;const out=[];for(const i of indices){if(out.length===3)break;const {availableText:full,textCoverage}=availableText(records[i]),text={title:prefix(full.title,1000),abstract:prefix(full.abstract,3000),full_text:prefix(full.full_text,4000)},size=Object.values(text).reduce((n,v)=>n+v.length,0);if(size>budget&&out.length)break;if(size>budget)throw error('Admitted screening text exceeds its explicit budget.',413);budget-=size;
  out.push({record_index:i,record_key:recordKey(packet.source_records_sha256,i),available_text:text,text_coverage:{...textCoverage,fields:Object.fromEntries(Object.keys(full).map(k=>[k,{available_characters:full[k].length,admitted_characters:text[k].length,truncated:text[k].length<full[k].length}]))}});
 }return out;
}
