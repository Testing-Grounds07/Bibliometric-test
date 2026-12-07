import {readFile,mkdir,writeFile,mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {OPENALEX_WORK_SELECT,fetchOpenAlexWorks} from '../openalex-request.mjs';
import {createPaginationAudit,acceptPaginationPage,finishPaginationAudit} from '../openalex-pagination.mjs';
import {DESCRIPTION_VERSION,KEYWORD_VERSION,MODEL_ID,prepareDescription,descriptionMessages,descriptionRepairMessage,groundedSchema,verifiedDescription,resolveExcerpts} from '../cluster-description-core.mjs';
import {canonical,digest,error} from './core.mjs';
import {couplingCanvasGraph} from '../shared-canvas.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
export const OPENALEX_FIELDS=OPENALEX_WORK_SELECT;
const referenceFields='id,display_name,publication_year,authorships,doi,type,abstract_inverted_index';
async function openalex(parameters,context){
 await context.rateLimit();context.signal?.throwIfAborted();
 return fetchOpenAlexWorks(parameters,{fetch:context.fetch,apiKey:process.env.OPENALEX_API_KEY,signal:AbortSignal.any([context.signal,AbortSignal.timeout(45000)])});
}
const extractAbstract=work=>Object.entries(work.abstract_inverted_index||{}).flatMap(([word,offsets])=>offsets.map(offset=>[offset,word])).sort((left,right)=>left[0]-right[0]).map(([,word])=>word).join(' ');
export async function executeService(stage,input,settings,context){
 if(stage==='retrieval'){
  const specification=input.specification,checkpoint=context.checkpoint||{cursor:'*',pages:[],startedAt:new Date().toISOString()},works=new Map();
  let rawRows=0;for(const checksum of checkpoint.pages)for(const work of await context.files.get(checksum)){works.set(work.id,work);rawRows++;}
  const pagination=createPaginationAudit(checkpoint.pagination,{pages:checkpoint.pages.length,rawRows,uniqueRecords:works.size,latestTotal:checkpoint.total});
  if(pagination.rawRows!==rawRows||pagination.uniqueRecords!==works.size)throw error('The retrieval checkpoint does not match its retained pages. Restart this retrieval.',502);
  let cursor=pagination.terminalCursorNull?null:checkpoint.cursor,total=checkpoint.total??null,exhausted=pagination.terminalCursorNull;
  if(!exhausted&&(typeof cursor!=='string'||!cursor))throw error('The old retrieval checkpoint has no verifiable terminal cursor. Restart this retrieval; completeness was not inferred.',502);
  while(!exhausted&&works.size<specification.limit){
   const result=await openalex({search:specification.terms,corpus:specification.corpus,filter:specification.filter,cursor,per_page:Math.min(100,specification.limit-works.size),select:OPENALEX_FIELDS},context);
   cursor=acceptPaginationPage(pagination,result,cursor,works);total=pagination.latestTotal;exhausted=pagination.terminalCursorNull;
   const page=await context.files.put(result.results);checkpoint.pages.push(page.checksum);finishPaginationAudit(pagination,specification.limit);Object.assign(checkpoint,{cursor,exhausted,total,pagination});await context.saveCheckpoint(checkpoint);context.progress(`${works.size} / ${total} retrieved`);
  }
  finishPaginationAudit(pagination,specification.limit);
  return {works:[...works.values()].sort((left,right)=>left.id.localeCompare(right.id)),metadata:[],publicEvidence:true,specification,retrievedAt:new Date().toISOString(),startedAt:checkpoint.startedAt,total,exhausted,pagination,complete:true,fields:OPENALEX_FIELDS,metadataPolicy:input.metadataPolicy||'pinned-v1',coverage:'Available indexed reference lists; completeness unknown.'};
 }
 if(stage==='reference-metadata'){
  const result=[...(input.known||[])],known=new Set(result.map(work=>work.id));
  const epoch=digest([settings.epoch,referenceFields]);
  for(const cached of await context.metadataGet(input.ids,epoch)){known.add(cached.id);if(!cached.missing&&!result.some(work=>work.id===cached.id))result.push(cached);}
  const missing=input.ids.filter(id=>!known.has(id)&&/^https:\/\/openalex.org\/W\d+$/.test(id));
  for(let offset=0;offset<missing.length;offset+=100){const ids=missing.slice(offset,offset+100),page=await openalex({filter:'openalex:'+ids.map(id=>id.split('/').pop()).join('|'),per_page:100,select:referenceFields},context);if(!Array.isArray(page.results))throw error('Invalid metadata response.',502);result.push(...page.results);for(const id of ids)await context.metadataPut(page.results.find(work=>work.id===id)||{id,missing:true,observedAt:new Date().toISOString()},epoch);context.progress('Reference metadata '+Math.min(offset+100,missing.length)+'/'+missing.length);}
  return result.sort((left,right)=>left.id.localeCompare(right.id));
 }
 if(stage==='prepared-work')return {work:input.work};
 throw error('Unknown service stage.');
}
export function decorateGraph(graph,prepared){
 const metadata=new Map([...prepared.works,...prepared.metadata].map(work=>[work.id,work]));
 for(const node of graph.nodes){const work=metadata.get(node.id);node.title=work?.display_name||node.id;node.label=[work?.authorships?.[0]?.author?.display_name,node.title].filter(Boolean).join(', ');node.year=work?.publication_year||null;node.years=work?.years||[];node.yearLabel=work?.yearLabel||'';node.variants=work?.variants||[node.id];node.mergedRecords=work?.mergedRecords||[];node.deduplicationNote=work?.deduplicationNote||null;node.doi=work?.doi||null;node.authors=(work?.authorships||[]).map(author=>author.author?.display_name).filter(Boolean).join('; ');}
 graph.deduplication=prepared.audit;graph.externalCorpus=true;
 return graph.method==='coupling'?couplingCanvasGraph(graph):graph;
}
