export const SNAPSHOT_PARTS_VERSION='bnr.snapshot-browse-parts.v1';
const hex=(value,length)=>typeof value==='string'&&new RegExp('^[a-f0-9]{'+length+'}$').test(value);
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const cancelled=()=>Object.assign(Error('Map navigation changed. The incomplete view was not installed.'),{name:'AbortError'});
function check(signal,assertCurrent){if(signal?.aborted)throw cancelled();assertCurrent();}
async function sha256(bytes){return[...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');}
function backoff(ms,signal){
 return new Promise((resolve,reject)=>{if(signal?.aborted){reject(cancelled());return;}const abort=()=>{clearTimeout(timer);reject(cancelled());},timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);signal?.addEventListener('abort',abort,{once:true});});
}
async function networkRequest(request,route,{signal,assertCurrent}){
 // Retry recognized fetch failures, marked incomplete 2xx JSON, and transient
 // gateway502/503/504 reads. Other HTTP/parsing and integrity errors stop. Exact route,
 // token and part checks are unchanged on every bounded attempt.
 const delays=[1000,4000];
 for(let attempt=0;;attempt++){
  check(signal,assertCurrent);
  try{const result=await request(route,{signal});check(signal,assertCurrent);return result;}
  catch(problem){check(signal,assertCurrent);if(problem&&typeof problem==='object')Object.assign(problem,{requestPath:route.split('?')[0],retryAttempts:attempt+1});const partValue=new URLSearchParams(route.split('?')[1]||'').get('part'),partIndex=/^\d+$/.test(partValue||'')&&Number(partValue)<512?Number(partValue):undefined;console.warn('BiblioMap saved-view request failed',JSON.stringify({requestPath:route.split('?')[0],attempt:attempt+1,name:['TypeError','SyntaxError','IncompleteResponseError','AbortError','Error'].includes(problem?.name)?problem.name:'OtherError',status:Number.isInteger(problem?.status)&&problem.status>=100&&problem.status<=599?problem.status:undefined,...(partIndex!==undefined?{partIndex}:{})}));const networkFailure=problem?.name==='TypeError'&&problem?.status==null&&/failed to fetch|fetch failed|networkerror|network request failed|load failed|terminated/i.test(problem.message||''),incompleteSuccess=problem?.name==='IncompleteResponseError'&&problem?.code==='BIBLIOMAP_INCOMPLETE_SUCCESS_JSON'&&Number.isInteger(problem.status)&&problem.status>=200&&problem.status<300;const transientGateway=[502,503,504].includes(problem?.status);if((!networkFailure&&!incompleteSuccess&&!transientGateway)||attempt>=delays.length)throw problem;await backoff(delays[attempt],signal);}
 }
}
function validate(manifest,{findingId,projectId}){
 if(manifest.schema_version!==SNAPSHOT_PARTS_VERSION||manifest.findingId!==findingId||manifest.projectId!==projectId||!hex(manifest.token,32)||!hex(manifest.sha256,64)||!integer(manifest.totalBytes,1,256*1024**2)||!integer(manifest.partBytes,1,512*1024)||!integer(manifest.partCount,1,512)||manifest.partCount!==Math.ceil(manifest.totalBytes/manifest.partBytes)||!Array.isArray(manifest.parts)||manifest.parts.length!==manifest.partCount||manifest.encoding!=='utf8-json-base64-parts')throw Error('The saved-view transfer manifest is invalid or belongs to a different selection.');
 for(let i=0;i<manifest.parts.length;i++){const p=manifest.parts[i];if(p.index!==i||p.offset!==i*manifest.partBytes||p.bytes!==Math.min(manifest.partBytes,manifest.totalBytes-p.offset)||!hex(p.sha256,64))throw Error('The saved-view transfer has an invalid part order, size or checksum.');}
}
export async function assembleSnapshotParts(manifest,readPart,{findingId,projectId,signal,assertCurrent=()=>{},progress=()=>{}}={}){
 validate(manifest,{findingId,projectId});check(signal,assertCurrent);
 const assembled=new Uint8Array(manifest.totalBytes),transfer=new AbortController();let next=0,complete=0,failed;
 const abort=()=>transfer.abort();signal?.addEventListener('abort',abort,{once:true});
 const current=()=>{if(failed)throw failed;check(signal,assertCurrent);if(transfer.signal.aborted)throw cancelled();};
 async function worker(){
  try{while(next<manifest.partCount){current();const index=next++,expected=manifest.parts[index],part=await readPart(index,{signal:transfer.signal});current();
   if(part.schema_version!==SNAPSHOT_PARTS_VERSION||part.findingId!==findingId||part.projectId!==projectId||part.token!==manifest.token||part.payloadSha256!==manifest.sha256||part.totalBytes!==manifest.totalBytes||part.partCount!==manifest.partCount||part.index!==index||part.offset!==expected.offset||part.bytes!==expected.bytes||part.sha256!==expected.sha256||typeof part.dataBase64!=='string'||part.dataBase64.length!==4*Math.ceil(expected.bytes/3))throw Error('A saved-view part does not match its frozen manifest.');
   let binary;try{binary=atob(part.dataBase64);}catch{throw Error('A saved-view part contains invalid base64 bytes.');}
   if(binary.length!==expected.bytes)throw Error('A saved-view part has an incorrect byte length.');
   const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
   if(await sha256(bytes)!==expected.sha256)throw Error('A saved-view part failed its SHA-256 check.');current();
   assembled.set(bytes,expected.offset);complete++;progress(complete,manifest.partCount);
  }}catch(problem){failed??=problem;transfer.abort();throw problem;}
 }
 try{await Promise.all([worker(),worker()]);}finally{signal?.removeEventListener('abort',abort);}check(signal,assertCurrent);
 if(complete!==manifest.partCount||await sha256(assembled)!==manifest.sha256)throw Error('The assembled saved view failed its complete byte-count or SHA-256 check.');check(signal,assertCurrent);
 let payload;try{payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(assembled));}catch{throw Error('The complete saved view is not valid UTF-8 JSON.');}
 if(payload?.analysis?.id!==findingId||payload.analysis.project_id!==projectId)throw Error('The assembled saved view belongs to a different finding or project.');
 check(signal,assertCurrent);return payload;
}
export async function loadSnapshotParts({findingId,projectId,request,signal,assertCurrent=()=>{},progress=()=>{}}){
 if(typeof findingId!=='string'||!/^[a-f0-9-]{36}$/.test(findingId))throw Error('An exact saved finding is required.');
 const route='/snapshots/'+findingId;check(signal,assertCurrent);
 const initial=await networkRequest(request,route+'?browse=1&transport=parts',{signal,assertCurrent});check(signal,assertCurrent);
 if(initial?.schema_version!==SNAPSHOT_PARTS_VERSION){
  // During a rolling restart an older server can return the complete v1 browse
  // DTO to this same request. Never issue a fallback large/full fetch.
  if(initial&&(['schema_version','parts','partCount','dataBase64','payloadSha256'].some(key=>Object.hasOwn(initial,key))))throw Error('The saved view uses an unsupported or partial transfer format.');
  if(initial?.analysis?.id!==findingId||initial.analysis.project_id!==projectId)throw Error('The saved view response does not match the current selection.');return initial;
 }
 return assembleSnapshotParts(initial,(index,options)=>networkRequest(request,route+'?browsePart='+initial.token+'&part='+index+'&sha256='+initial.sha256,{...options,assertCurrent}),{findingId,projectId,signal,assertCurrent,progress});
}
