// Presentation state only. Never change a partition, analytical weight or saved record.
((root)=>{
 const applied=new WeakMap(),policy='saved-cluster-pack-v1';
 const finite=node=>Number.isFinite(node.x)&&Number.isFinite(node.y);
 const membershipKey=graph=>JSON.stringify(graph.nodes.map(node=>[node.id,node.cluster]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
 function eligible(graph){
  if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.links)||graph.nodes.length<2||!graph.nodes.every(finite))return false;
  if(graph.historiography||graph.semantic||graph.collaboration)return false;
  if(graph.studyDisplay&&!['co_citation','bibliographic_coupling','cocitation','coupling'].includes(graph.engineDefinition?.method||graph.spec?.method))return false;
  if(!(graph.canvasKind==='coupling'||!graph.canvasKind&&['cocitation','coupling'].includes(graph.method)))return false;
  return Number(graph.stats?.clusters)>=2&&new Set(graph.nodes.filter(node=>Number(node.cluster)>0).map(node=>String(node.cluster))).size>=2;
 }
 function initializer(graph){
  for(const [label,step]of [['workspace-spiral',2.39996],['legacy-spiral',2.399963229728653]]){
   if(graph.nodes.every((node,index)=>{const radius=32*Math.sqrt(index+1),angle=index*step;return Math.hypot(node.x-Math.cos(angle)*radius,node.y-Math.sin(angle)*radius)<=1e-7*Math.max(1,radius);}))return label;
  }
  return null;
 }
 function entityGraph(graph){
  if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.links)||!graph.nodes.every(finite))return false;
  if(!(graph.canvasKind==='semantic'&&graph.semantic||graph.canvasKind==='collaboration'&&graph.collaboration)||graph.historiography)return false;
  const assigned=graph.nodes.filter(node=>Number(node.cluster)>0);
  return Number(graph.stats?.clusters)>=2&&new Set(assigned.map(node=>String(node.cluster))).size>=2;
 }
 function entityInitializer(graph){
  return graph.nodes.every((node,index)=>{if(!(Number(node.cluster)>0))return true;const radius=40*Math.sqrt(index+1),angle=index*2.399963229728653;return Math.hypot(node.x-Math.cos(angle)*radius,node.y-Math.sin(angle)*radius)<=1e-7*Math.max(1,radius);});
 }
 function valid(marker,key){return marker?.version===1&&marker.policy===policy&&marker.membershipKey===key;}
 function neutralLegacyCamera(session){
  const state=session.state||{},keys=['zoom','tx','ty'];
  if(!keys.some(key=>Object.hasOwn(state,key)))return true;
  if(!Number.isFinite(state.width)||state.width<=0||!Number.isFinite(state.height)||state.height<=0)return false;
  const neutral={zoom:1,tx:state.width/2,ty:state.height/2};
  return keys.every(key=>!Object.hasOwn(state,key)||state[key]===neutral[key]);
 }
 function restore(session,arrange){
  const graph=session?.graph,entity=entityGraph(graph);if(!eligible(graph)&&!entity)return false;
  const key=membershipKey(graph),incoming=session.clusterLayout;
  if(valid(incoming,key)){applied.set(graph,{...incoming});return false;}
  if(valid(applied.get(graph),key))return false;
  const standalone=graph._backend==='independent-bnr-standalone'&&!!graph.importedStandalone;
  const finding=typeof graph._legacyFindingId==='string'&&graph._legacyFindingId.trim()&&typeof graph._projectId==='string'&&graph._projectId.trim();
  const legacy=!!finding||graph.legacyCanvas?.version===1&&graph.legacyCanvas.refitted===false;
  // An old explicit camera can represent deliberate display intent even when
  // the underlying node positions still match their automatic initializer.
  if((entity||legacy&&!standalone)&&!neutralLegacyCamera(session))return false;
  const source=entity?(entityInitializer(graph)?'entity-spiral':null):standalone?'standalone-import':legacy?initializer(graph):null;
  if(!source)return false;
  const positions=graph.nodes.map(node=>[node.x,node.y]);
  try{arrange();if(!graph.nodes.every(finite))throw Error('The saved map layout produced invalid display positions.');}
  catch(error){graph.nodes.forEach((node,index)=>{[node.x,node.y]=positions[index];});throw error;}
  applied.set(graph,{version:1,policy,membershipKey:key,source});return true;
 }
 function capture(graph){const marker=graph&&applied.get(graph);return marker&&valid(marker,membershipKey(graph))?{...marker}:null;}
 root.ATLAS_SAVED_CLUSTER_LAYOUTS={restore,capture};
})(globalThis);
