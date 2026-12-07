// Public metadata for presentation only. Never rewrite the retained analytical graph.
(()=>{'use strict';
const stores=new WeakMap(),copy=value=>JSON.parse(JSON.stringify(value));
const workId=value=>typeof value==='string'?/^(?:https?:\/\/openalex\.org\/)?(W\d+)\/?$/i.exec(value)?.[1].toUpperCase():null;
const substantive=value=>typeof value==='string'&&!!value.trim()&&!workId(value.trim());
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function set(graph,packet){
 if(!packet){stores.delete(graph);return;}
 if(packet.schema_version!=='bnr.display-metadata.v1'||packet.provider!=='openalex'||packet.projectId!==graph._projectId||packet.findingId!==graph._legacyFindingId||!hash(packet.checksum)||!hash(packet.findingPayloadChecksum)||!Array.isArray(packet.records)||packet.records.length>20000||!Array.isArray(packet.unresolvedIds))throw Error('Display metadata does not match this saved map.');
 const ids=new Map();for(const node of graph.nodes||[]){const id=workId(node.id);if(id){if(ids.has(id))throw Error('Display metadata cannot resolve ambiguous saved paper identities.');ids.set(id,node.id);}}
 const rows=new Map(),seen=new Set();
 for(const row of packet.records){
  if(!row||!/^W\d+$/.test(row.id)||!ids.has(row.id)||seen.has(row.id)||!substantive(row.title)||row.title.length>10000||(row.year!=null&&(!Number.isInteger(row.year)||row.year<1||row.year>9999))||(row.doi!=null&&typeof row.doi!=='string')||(row.authors!=null&&typeof row.authors!=='string'&&!(Array.isArray(row.authors)&&row.authors.every(value=>typeof value==='string')))||typeof row.retrievedAt!=='string'||!Number.isFinite(Date.parse(row.retrievedAt))||workId(row.providerId)!==row.id)throw Error('Display metadata contains an invalid or unrelated paper record.');
  seen.add(row.id);rows.set(ids.get(row.id),copy(row));
 }
 for(const id of packet.unresolvedIds){if(!/^W\d+$/.test(id)||!ids.has(id)||seen.has(id))throw Error('Display metadata contains an ambiguous unresolved paper.');seen.add(id);}
 stores.set(graph,{packet:copy(packet),rows});
}
function entry(graph,node){const saved=stores.get(graph);return saved&&saved.packet.projectId===graph._projectId&&saved.packet.findingId===graph._legacyFindingId?saved.rows.get(node?.id):null;}
function view(graph,node){
 if(!node)return node;const row=entry(graph,node);if(!row||substantive(node.label)||substantive(node.title))return node;
 return {...node,label:row.title,title:row.title,...(!node.year&&row.year?{year:row.year,yearLabel:String(row.year)}:{}),...(!node.authors&&row.authors?{authors:Array.isArray(row.authors)?row.authors.join('; '):row.authors}:{}),...(!node.doi&&row.doi?{doi:row.doi}:{})};
}
window.ATLAS_DISPLAY_METADATA={set,view,entry:(graph,node)=>{const row=entry(graph,node);return row?copy(row):null;},capture:graph=>{const saved=stores.get(graph);return saved&&saved.packet.projectId===graph._projectId&&saved.packet.findingId===graph._legacyFindingId?copy(saved.packet):null;}};
})();
