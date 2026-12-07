import {canonical,digest,error} from './core.mjs';
import {exact} from './research-contracts.mjs';
import {HIGHLIGHT_SCHEMA,applyHighlights,canonicalArticleId} from '../../public/conservative-atlas/highlights.js';

const MAX_BYTES=8*1024**2;
const opaque=value=>typeof value==='string'&&/^(?:[a-f0-9-]{36}|[a-f0-9]{64})$/.test(value);
function articleUniverse(rows){const ids=[],seen=new Set();let unidentifiableRows=0;for(const row of rows){let id;try{id=canonicalArticleId(row?.id);}catch{unidentifiableRows++;continue;}if(!seen.has(id)){seen.add(id);ids.push(id);}}return {articleIds:ids,identityCoverage:{rows:rows.length,eligibleRecords:rows.length-unidentifiableRows,unidentifiableRows,uniqueArticleIds:ids.length,policy:'Only retained nonempty article IDs; no DOI, title or physical-row aliases are invented.'}};}
export class ResearchHighlights{
 constructor(integration){this.I=integration;this.store=integration.store;this.files=integration.files;}
 async init(){for(const label of ['BMHighlightsHead','BMHighlightsVersion','BMHighlightsRequest','BMHighlightsImport','BMHighlightsChoice'])await this.store.driver.executeQuery(`CREATE CONSTRAINT ${label.toLowerCase()}_id IF NOT EXISTS FOR (item:${label}) REQUIRE item.id IS UNIQUE`,{},{database:this.store.database});}
 empty(){return {schema_version:HIGHLIGHT_SCHEMA,revision:0,annotationId:null,articles:[],clusters:[],meaning:'User attention only; not a scientific result or approval.'};}
 async annotation(checksum){const page=await this.files.readBytes(checksum,{offset:0,maxBytes:1,verificationMaxBytes:MAX_BYTES});if(page.bytes>MAX_BYTES)throw error('Saved highlights exceed8MiB.',413);const value=await this.files.get(checksum);if(value.schema_version!==HIGHLIGHT_SCHEMA||!Array.isArray(value.articles)||!Array.isArray(value.clusters)||value.articles.length+value.clusters.length>20000)throw error('Saved highlight state is invalid.',409);return value;}
 async head(binding,tx){return (await tx.run('MATCH (h:BMHighlightsHead {id:$id,projectId:$projectId}) RETURN h.checksum AS checksum,h.revision AS revision',{id:digest([HIGHLIGHT_SCHEMA,binding.projectId]),projectId:binding.projectId})).records[0]?.toObject()||null;}
 async resolve(binding,target){
  await this.I.auth.authorize(binding,binding.projectId);
  if(target&&typeof target==='object'&&(Object.hasOwn(target,'evidenceId')||Object.hasOwn(target,'corpusId'))){
   exact(target,Object.hasOwn(target,'evidenceId')?['evidenceId']:['corpusId']);let rows,source;
   if(target.evidenceId){if(!opaque(target.evidenceId))throw error('Choose an exact saved evidence collection.',422);const ref=await this.store.evidence(binding.userId,binding.projectId,target.evidenceId);const bytes=await this.files.readBytes(ref.artifact.checksum,{offset:0,maxBytes:1,verificationMaxBytes:256*1024**2});const value=await this.files.get(ref.artifact.checksum);rows=value.works;source={evidenceId:target.evidenceId,checksum:ref.artifact.checksum,bytes:bytes.bytes};}
   else{if(!opaque(target.corpusId))throw error('Choose an exact saved corpus.',422);const raw=await this.store.tx(false,async tx=>{await this.I.auth.authorize(binding,binding.projectId,false,tx);return (await tx.run('MATCH (c:BMRecord:BMCorpus {id:$id,project_id:$projectId}) RETURN c.payload AS payload',{id:target.corpusId,projectId:binding.projectId})).records[0]?.get('payload');});if(!raw)throw error('Saved corpus not found in this project.',404);if(Buffer.byteLength(raw)>256*1024**2)throw error('Selected corpus exceeds256MiB.',413);rows=JSON.parse(raw).works;source={corpusId:target.corpusId,checksum:digest(raw)};}
   if(!Array.isArray(rows)||rows.length>100000)throw error('Select a retained corpus of at most100000 records.',413);const universe=articleUniverse(rows);return {target:{...target},selectionChecksum:digest([HIGHLIGHT_SCHEMA,source,universe.articleIds]),...universe,clusterIds:[],clusterMembershipChecksums:{},mapId:null,membershipChecksum:null};
  }
  const selected=await this.I.interpretations.resolve(binding,target,{highlights:true}),nodes=selected.frozen.graph.nodes,groups=new Map();
  for(const node of nodes)if(node.cluster>0){const id=String(node.cluster);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(node.id);}
  const membershipChecksum=selected.binding.membershipChecksum,mapId=digest(['bnr.cluster-map.v1',binding.projectId,selected.target,membershipChecksum]),paper=selected.entityKind==='paper'||selected.entityKind==='source';
  const universe=articleUniverse([...(selected.sources||[]),...(paper?nodes:[])]);
  return {target:selected.target,selectionChecksum:digest([HIGHLIGHT_SCHEMA,selected.target,membershipChecksum,universe.articleIds]),...universe,clusterIds:[...groups.keys()],clusterMembershipChecksums:Object.fromEntries([...groups].map(([id,members])=>[id,digest(members.sort())])),membershipChecksum,mapId,...(selected.originalGraph?.highlightAnnotation?{importPacket:selected.originalGraph.highlightAnnotation}:{})};
 }
 async read(binding,input={}){
  exact(input,['target','offset','limit','expectedAnnotationId']);await this.I.auth.authorize(binding,binding.projectId);const selected=input.target===undefined?null:await this.resolve(binding,input.target);
  const saved=await this.store.tx(false,async tx=>{await this.I.auth.authorize(binding,binding.projectId,false,tx);const head=await this.head(binding,tx);return head?this.annotation(head.checksum):this.empty();});
  if(input.expectedAnnotationId!==undefined&&input.expectedAnnotationId!==saved.annotationId)throw error('Highlights changed between pages. Read the first page again.',409);
  const imported=selected?.importPacket?this.importChanges(selected):null,importId=imported?digest([HIGHLIGHT_SCHEMA,binding.projectId,selected.target,imported.checksum]):null;
  const alreadyImported=importId?await this.store.tx(false,async tx=>{await this.I.auth.authorize(binding,binding.projectId,false,tx);return (await tx.run('MATCH (i:BMHighlightsImport {id:$id,projectId:$projectId}) RETURN i.id AS id',{id:importId,projectId:binding.projectId})).records.length>0;}):false;
  const value={...saved,...(selected?{target:selected.target,selectionChecksum:selected.selectionChecksum,mapId:selected.mapId,membershipChecksum:selected.membershipChecksum,identityCoverage:selected.identityCoverage}:{}),...(imported?{availableImport:{checksum:imported.checksum,articles:imported.articles,clusters:imported.clusters,adopted:alreadyImported}}:{}),clusters:selected?saved.clusters.filter(row=>row.mapId===selected.mapId):saved.clusters};
  if(input.offset!==undefined||input.limit!==undefined){const offset=input.offset??0,limit=input.limit??50;if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>100)throw error('Choose a bounded highlight page.',422);const all=[...value.articles.map(row=>({kind:'article',...row})),...value.clusters.map(row=>({kind:'cluster',...row}))],page=all.slice(offset,offset+limit);value.articles=page.filter(row=>row.kind==='article').map(({kind,...row})=>row);value.clusters=page.filter(row=>row.kind==='cluster').map(({kind,...row})=>row);Object.assign(value,{offset,total:all.length,nextOffset:offset+limit<all.length?offset+limit:null});}
  if((input.offset!==undefined||input.limit!==undefined)&&Buffer.byteLength(canonical(value))>180000)throw error('Highlight page exceeds180k. Choose a smaller page.',413);
  await this.I.auth.authorize(binding,binding.projectId);return value;
 }
 importChanges(selected){
  const packet=selected.importPacket;
  if(!packet||packet.schema_version!==HIGHLIGHT_SCHEMA||!Array.isArray(packet.articles)||!Array.isArray(packet.clusters)||packet.articles.length+packet.clusters.length>20000||Buffer.byteLength(canonical(packet))>MAX_BYTES||packet.membershipChecksum!==selected.membershipChecksum)throw error('Retained native highlights do not match the exact saved membership.',409);
  const changes=[],seen=new Set();for(const row of packet.articles){if(!row||typeof row!=='object'||Array.isArray(row))throw error('Retained native article flags are malformed.',409);const id=canonicalArticleId(row.articleId);if(seen.has('article:'+id))throw error('Retained native highlights contain duplicate articles.',409);seen.add('article:'+id);changes.push({kind:'article',id,important:true,note:row.note??''});}
  for(const row of packet.clusters){if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.clusterId!=='string'||row.membershipChecksum!==selected.clusterMembershipChecksums[row.clusterId]||row.mapMembershipChecksum!==selected.membershipChecksum||seen.has('cluster:'+row.clusterId))throw error('Retained native highlight cluster membership differs.',409);seen.add('cluster:'+row.clusterId);changes.push({kind:'cluster',id:row.clusterId,important:true,note:row.note??''});}
  // Validate the entire immutable import, not just a client-selected subset.
  for(let offset=0;offset<changes.length;offset+=1000)applyHighlights({},changes.slice(offset,offset+1000),{...selected,actor:'retained-native-import',now:'2000-01-01T00:00:00Z'});
  return {changes,checksum:digest(packet),articles:packet.articles.length,clusters:packet.clusters.length};
 }
 adopt(binding,input){exact(input,['target','expectedRevision','expectedSelectionChecksum','idempotencyKey']);return this.update(binding,input,true);}
 async update(binding,input,adopting=false){
  exact(input,['target','expectedRevision','expectedSelectionChecksum','idempotencyKey','changes']);await this.I.auth.authorize(binding,binding.projectId,true);
  if(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||typeof input.idempotencyKey!=='string'||!/^[A-Za-z0-9._-]{1,100}$/.test(input.idempotencyKey))throw error('Use an exact highlight revision and request key.',422);
  const selected=await this.resolve(binding,input.target),imported=adopting?this.importChanges(selected):null;
  if(!adopting&&!Array.isArray(input.changes))throw error('Choose a bounded array of highlight changes.',422);
  if(input.expectedSelectionChecksum!==undefined&&input.expectedSelectionChecksum!==selected.selectionChecksum||(adopting||input.changes?.some(row=>row?.kind==='cluster'))&&input.expectedSelectionChecksum!==selected.selectionChecksum)throw error('The selected saved membership changed. Read its highlights again.',409);
  const headId=digest([HIGHLIGHT_SCHEMA,binding.projectId]),requestId=digest([HIGHLIGHT_SCHEMA,binding.projectId,binding.userId,input.idempotencyKey]),requestHash=digest([adopting?'adopt':'update',input]),importId=imported?digest([HIGHLIGHT_SCHEMA,binding.projectId,selected.target,imported.checksum]):null;
  return this.store.tx(true,async tx=>{
   await this.store.lock(tx,'project:'+binding.projectId);await this.store.lock(tx,'highlights:'+headId);await this.I.auth.authorize(binding,binding.projectId,true,tx);
   const head=await this.head(binding,tx),previous=head?await this.annotation(head.checksum):this.empty();
   const replay=(await tx.run('MATCH (r:BMHighlightsRequest {id:$id,projectId:$projectId}) RETURN r.requestHash AS requestHash,r.checksum AS checksum',{id:requestId,projectId:binding.projectId})).records[0]?.toObject();if(replay){if(replay.requestHash!==requestHash)throw error('Highlight request key was used for different content.',409);return {...(adopting?previous:await this.annotation(replay.checksum)),target:selected.target,selectionChecksum:selected.selectionChecksum,mapId:selected.mapId,membershipChecksum:selected.membershipChecksum,...(adopting?{importAlreadyAdopted:true}:{})};}
   if(importId&&(await tx.run('MATCH (i:BMHighlightsImport {id:$id,projectId:$projectId}) RETURN i.id AS id',{id:importId,projectId:binding.projectId})).records.length){if(!head)throw error('Adopted highlight head is absent.',409);await tx.run('CREATE (r:BMHighlightsRequest {id:$id,projectId:$projectId,requestHash:$requestHash,checksum:$checksum})',{id:requestId,projectId:binding.projectId,requestHash,checksum:head.checksum});return {...previous,target:selected.target,selectionChecksum:selected.selectionChecksum,mapId:selected.mapId,membershipChecksum:selected.membershipChecksum,importAlreadyAdopted:true};}
   if(previous.revision!==input.expectedRevision)throw error('Highlights changed. Reload before saving.',409);
   if(!adopting)applyHighlights(previous,input.changes,{...selected,actor:binding.userId,now:new Date().toISOString()});
   const choiceId=change=>digest([HIGHLIGHT_SCHEMA,binding.projectId,change.kind,change.kind==='article'?canonicalArticleId(change.id):selected.mapId+':C'+change.id]),candidates=adopting?imported.changes:input.changes;
   const choices=(await tx.run('MATCH (c:BMHighlightsChoice {projectId:$projectId}) WHERE c.id IN $ids RETURN c.id AS id',{projectId:binding.projectId,ids:candidates.map(choiceId)})).records.map(row=>row.get('id')),known=new Set(choices);
   const changes=adopting?candidates.filter(change=>!known.has(choiceId(change))&&(change.kind==='article'?!previous.articles.some(row=>row.articleId===canonicalArticleId(change.id)):!previous.clusters.some(row=>row.clusterKey===selected.mapId+':C'+change.id))):candidates;
   const count=(await tx.run('MATCH (c:BMHighlightsChoice {projectId:$projectId}) RETURN count(c) AS count',{projectId:binding.projectId})).records[0].get('count');
   if(count+changes.filter(change=>!known.has(choiceId(change))).length>20000)throw error('Project highlight choices exceed20000 retained identities.',413);
   const now=new Date().toISOString();let applied=previous;
   if(adopting){for(let offset=0;offset<changes.length;offset+=1000)applied=applyHighlights(applied,changes.slice(offset,offset+1000),{...selected,actor:binding.userId,now});applied={articles:applied.articles,clusters:applied.clusters};}else applied=applyHighlights(previous,changes,{...selected,actor:binding.userId,now});
   const revision=previous.revision+1,value={...this.empty(),...applied,revision,annotationId:digest([headId,revision,applied]),updatedAt:now,...(imported?{importProvenance:{checksum:imported.checksum,target:selected.target,source:'exact_retained_native_highlights',adoptedBy:binding.userId}}:{})};
   if(Buffer.byteLength(canonical(value))>MAX_BYTES)throw error('Project highlights exceed8MiB.',413);const blob=await this.files.put(value),artifactId=await this.store.registerArtifact(tx,{...blob,scope:'project:'+binding.projectId,kind:'highlights'});
   await tx.run('CREATE (v:BMHighlightsVersion {id:$versionId,projectId:$projectId,revision:$revision,checksum:$checksum}) MERGE (h:BMHighlightsHead {id:$headId}) SET h.projectId=$projectId,h.revision=$revision,h.checksum=$checksum WITH v MATCH (p:BMProject {id:$projectId}),(a:BMArtifact {id:$artifactId}) MERGE (p)-[:HAS_HIGHLIGHTS]->(v) MERGE (v)-[:USES]->(a)',{versionId:value.annotationId,projectId:binding.projectId,revision,checksum:blob.checksum,headId,artifactId});
   await tx.run('CREATE (r:BMHighlightsRequest {id:$id,projectId:$projectId,requestHash:$requestHash,checksum:$checksum})',{id:requestId,projectId:binding.projectId,requestHash,checksum:blob.checksum});
   await tx.run('UNWIND $rows AS row MERGE (c:BMHighlightsChoice {id:row.id}) SET c.projectId=$projectId,c.kind=row.kind,c.important=row.important,c.updatedAt=$now',{rows:changes.map(change=>({id:choiceId(change),kind:change.kind,important:change.important})),projectId:binding.projectId,now});
   if(importId)await tx.run('CREATE (i:BMHighlightsImport {id:$id,projectId:$projectId,checksum:$checksum,annotationId:$annotationId})',{id:importId,projectId:binding.projectId,checksum:imported.checksum,annotationId:value.annotationId});
   return {...value,target:selected.target,selectionChecksum:selected.selectionChecksum,mapId:selected.mapId,membershipChecksum:selected.membershipChecksum};
  });
 }
}
