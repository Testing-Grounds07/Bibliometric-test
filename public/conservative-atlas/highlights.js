// Important is a user's attention marker, not a scientific assessment.
export const HIGHLIGHT_SCHEMA='bnr.highlights.v1';
const invalid=message=>{throw Object.assign(new Error(message),{status:422});};
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export function canonicalArticleId(value){
 if(typeof value!=='string'||!value.trim()||value.length>1024||/[\u0000-\u001f\u007f]/u.test(value))return invalid('Choose an exact retained article identity.');
 const match=/^(?:https?:\/\/openalex\.org\/)?(W[0-9]+)\/?$/i.exec(value.trim());
 return match?match[1].toUpperCase():value;
}
export function normalizeNote(value){if(typeof value!=='string'||value.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))return invalid('Use a note of at most2000 characters.');return value;}
export function isArticleImportant(state,id){const key=canonicalArticleId(id);return (state?.articles||[]).some(row=>row.articleId===key);}
export function isClusterImportant(state,mapId,clusterId){return (state?.clusters||[]).some(row=>row.mapId===mapId&&row.clusterId===String(clusterId));}
export function selectHighlights(state,{mapId,articleIds}={}){
 const allowed=articleIds===undefined?null:new Set([...articleIds].map(canonicalArticleId));
 return {articles:(state?.articles||[]).filter(row=>!allowed||allowed.has(row.articleId)),clusters:(state?.clusters||[]).filter(row=>mapId===undefined||row.mapId===mapId)};
}
export function applyHighlights(state,changes,context){
 if(!Array.isArray(changes)||!changes.length||changes.length>1000)return invalid('Choose between1 and1000 highlight changes.');
 const {target,mapId,membershipChecksum,articleIds=[],clusterIds=[],clusterMembershipChecksums={},actor,now}=context||{};
 if(typeof actor!=='string'||!actor||typeof now!=='string'||!Number.isFinite(Date.parse(now)))return invalid('Trusted highlight authorship is required.');
 const allowedArticles=new Set([...articleIds].map(canonicalArticleId)),allowedClusters=new Set([...clusterIds].map(String)),seen=new Set();
 const articles=new Map((state?.articles||[]).map(row=>[row.articleId,{...row}])),clusters=new Map((state?.clusters||[]).map(row=>[row.clusterKey,{...row}]));
 for(const change of changes){
  if(!change||Array.isArray(change)||typeof change!=='object'||Object.keys(change).some(key=>!['kind','id','important','note'].includes(key))||!['article','cluster'].includes(change.kind)||typeof change.important!=='boolean'||typeof change.id!=='string')return invalid('Use exact article or cluster highlight changes.');
  const id=change.kind==='article'?canonicalArticleId(change.id):change.id,key=change.kind+':'+id;if(seen.has(key))return invalid('Do not repeat a highlight identity in one update.');seen.add(key);
  if(change.note!==undefined)normalizeNote(change.note);
  if(change.kind==='article'){
   if(!allowedArticles.has(id))return invalid('This article is absent from the selected saved graph or corpus.');
   if(!change.important){articles.delete(id);continue;}
   articles.set(id,{articleId:id,note:change.note??articles.get(id)?.note??'',updatedAt:now,updatedBy:actor});
  }else{
   if(!target||!hash(mapId)||!hash(membershipChecksum)||!allowedClusters.has(id)||!hash(clusterMembershipChecksums[id]))return invalid('Choose an exact assigned cluster in the selected saved partition.');
   const clusterKey=mapId+':C'+id;if(!change.important){clusters.delete(clusterKey);continue;}
   clusters.set(clusterKey,{target:structuredClone(target),mapId,clusterId:id,clusterKey,membershipChecksum:clusterMembershipChecksums[id],mapMembershipChecksum:membershipChecksum,note:change.note??clusters.get(clusterKey)?.note??'',updatedAt:now,updatedBy:actor});
  }
 }
 if(articles.size+clusters.size>20000)return invalid('Project highlights exceed20000 retained entries.');
 return {articles:[...articles.values()].sort((a,b)=>a.articleId.localeCompare(b.articleId,'en')),clusters:[...clusters.values()].sort((a,b)=>a.clusterKey.localeCompare(b.clusterKey,'en'))};
}
