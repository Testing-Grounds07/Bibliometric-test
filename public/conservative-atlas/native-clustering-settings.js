const stoppingKeys=['cpmMaxIterations','cpmPatience','cpmTolerance'];

export function clearNativePairwiseOptions(settings){
 delete settings.pairwiseBackend;
 for(const key of stoppingKeys)delete settings[key];
}

export function nativePairwiseOptions(settings){
 const backend=settings.pairwiseBackend===undefined?'ngraph':settings.pairwiseBackend;
 if(!['ngraph','leidenalg'].includes(backend))throw Error('Choose a supported grouping implementation.');
 if(backend!=='leidenalg'){
  if(stoppingKeys.some(key=>settings[key]!==undefined))throw Error('CPM stopping settings require the Python Leiden implementation.');
  return settings.method==='cocitation'&&settings.algorithm==='leiden'&&settings.networkModel==='pairwise'?{pairwiseBackend:'ngraph'}:{};
 }
 if(settings.method!=='cocitation'||settings.algorithm!=='leiden'||settings.networkModel!=='pairwise')throw Error('Python Leiden requires co-citation, paper-to-paper connections and Leiden/CPM. Choose a supported analysis profile.');
 if(settings.resolution!=='auto'&&(typeof settings.resolution!=='number'||!Number.isFinite(settings.resolution)||settings.resolution<.000001||settings.resolution>100))throw Error('Choose Auto CPM or enter a numeric level of detail from 0.000001 to 100.');
 const bounds={cpmMaxIterations:[100,1,500,true],cpmPatience:[6,1,20,true],cpmTolerance:[1e-9,0,1e-4,false]},out={pairwiseBackend:backend};
 for(const [key,[fallback,min,max,whole]]of Object.entries(bounds)){
  const value=settings[key]===undefined?fallback:settings[key];
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||whole&&!Number.isInteger(value))throw Error('Enter a valid '+({cpmMaxIterations:'maximum iteration count',cpmPatience:'patience count',cpmTolerance:'improvement tolerance'})[key]+'.');
  out[key]=value;
 }
 if(out.cpmPatience>out.cpmMaxIterations)throw Error('Patience cannot exceed the maximum number of iterations.');
 return out;
}

export function nativeAdjustmentSettings(saved,draft){
 const settings=structuredClone(saved||{});
 Object.assign(settings,{threshold:+draft.minOccurrence,support:+draft.minSupport,resolution:draft.grouping==='auto'?'auto':+draft.resolution,networkModel:draft.model,algorithm:draft.grouping==='infomap'?'infomap':draft.grouping==='sbm'?'sbm':draft.grouping==='direct'?'hypergraph':'leiden'});
 if(draft.grouping==='infomap')settings.markovTime=+draft.markovTime;
 if(draft.grouping==='direct')Object.assign(settings,{hypergraphResolution:+draft.resolution,hypergraphObjective:settings.hypergraphObjective||'linear',hypergraphSearch:settings.hypergraphSearch||'mixed'});
 if(settings.method==='coupling')Object.assign(settings,{minimumShared:+draft.minSupport,minimumCosine:+draft.minWeight});
 for(const key of ['pairwiseBackend',...stoppingKeys])if(draft[key]!==undefined)settings[key]=draft[key];
 const options=nativePairwiseOptions(settings);clearNativePairwiseOptions(settings);Object.assign(settings,options);
 if(options.pairwiseBackend&&settings.resolution==='auto')Object.assign(settings,{seed:42,trials:10});
 // Always retain the legacy choice explicitly, so new-request admission cannot
 // reinterpret an older field-free saved map as the new default.
 return settings;
}
