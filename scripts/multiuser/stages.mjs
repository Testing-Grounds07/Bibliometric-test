// Scientific calculations live in the engine package. This file is the app's
// compatibility adapter for its existing coordinator and service-owned ingress.
import {executeService,decorateGraph,OPENALEX_FIELDS} from './service-stages.mjs';
import {nativeEngine,nativeIdentity} from './native-runtime.mjs';
import {readFile} from 'node:fs/promises';
import {digest} from './core.mjs';
export {decorateGraph,OPENALEX_FIELDS};
const services=new Set(['retrieval','reference-metadata','prepared-work']);
export async function implementationVersion(stage,engineRoot){
 const service=digest(await readFile(new URL('./service-stages.mjs',import.meta.url)));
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
