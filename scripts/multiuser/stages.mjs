// Scientific calculations live in the engine package. This file is the app's
// compatibility adapter for its existing coordinator and service-owned ingress.
import {executeService,decorateGraph,OPENALEX_FIELDS} from './service-stages.mjs';
import {nativeEngine,nativeIdentity} from './native-runtime.mjs';
import {readFile} from 'node:fs/promises';
import {digest} from './core.mjs';
export {decorateGraph,OPENALEX_FIELDS};
const services=new Set(['retrieval','reference-metadata','prepared-work']);
export async function implementationVersion(stage,engineRoot){
 // Service stages run OpenAlex ingress imported by service-stages.mjs. Hash that code too, so a
 // change to request fields or pagination is a new implementation and never reuses old results.
 // Other stages keep exactly the previous digest.
 const contents=[await readFile(new URL('./service-stages.mjs',import.meta.url))];
 if(['retrieval','reference-metadata'].includes(stage))contents.push(await readFile(new URL('../openalex-request.mjs',import.meta.url)));
 if(stage==='retrieval')contents.push(await readFile(new URL('../openalex-pagination.mjs',import.meta.url)));
 const service=contents.length===1?digest(contents[0]):digest(contents.map(content=>digest(content)));
 return digest([stage,service,await nativeIdentity(engineRoot)]);
}
export async function executeStage(stage,input,settings,context){
 if(services.has(stage))return executeService(stage,input,settings,context);
 const engine=await nativeEngine(context.engineRoot);
 context.solveEngine=engine.solverAdapter(context.nativeRuntime,context.signal);
 if(['keywords','description'].includes(stage)){
  return engine.executeLegacyModel(stage,input,settings,context);
 }
 const selected=engine.legacySettings(stage,settings);
 return engine.executeNative(stage,input,selected??settings,context);
}
export async function solve(graph,settings,context){
 const engine=await nativeEngine(context.engineRoot);
 return engine.solve(graph,settings,context);
}
