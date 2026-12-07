import json,hashlib,sys,subprocess,collections,itertools,math,shutil,importlib.metadata
from pathlib import Path
import pyarrow as pa,pyarrow.parquet as pq
from bnr.networks import build_graph
from bnr.analysis import analyze_graph
from bnr.reliability import compare_partitions
def adjusted_rand_score(a,b):
 return compare_partitions(dict(enumerate(a)),dict(enumerate(b)),'aligned_work_ids','aligned_work_ids')['ari']
R=Path(__file__).parent;P=R.parent/'eddington-lineage-20261021'/'snapshot';R.mkdir(exist_ok=True)
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def save(p,x):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf-8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def wid(x):return x.removeprefix('https://openalex.org/')
ws=read(P/'works-reviewed.json');by={wid(w['id']):w for w in ws};focal='W3046787538';first={wid(x)for x in by[focal]['referenced_works']};focus=first|{focal}
assert len(ws)==1562 and len(first)==44
records=[];selfrefs=[]
for w in ws:
 refs={wid(x)for x in (w.get('referenced_works')or[])};ident=wid(w['id'])
 if ident in refs:selfrefs.append(ident);refs.remove(ident)
 records.append({'id':ident,'references':sorted(refs),'title':w.get('display_name')or w.get('title'),'year':w.get('publication_year')})
scope={'co_primary':[w for w in records if w['id']in first],'coupling_primary':[w for w in records if w['id']in focus],'co_focal_included':[w for w in records if w['id']in focus],'co_support1':[w for w in records if w['id']in first],'co_cosine':[w for w in records if w['id']in first],'coupling_support2':[w for w in records if w['id']in focus],'coupling_raw':[w for w in records if w['id']in focus],'co_broad':[w for w in records if w['id']!=focal],'coupling_broad':records}
def spec(method,norm,support,occ):return {'method':method,'counting':'full','normalization':norm,'min_support':support,'min_occurrence':occ,'min_weight':0}
cc=spec('co_citation','association_strength_unscaled',2,2);cp=spec('bibliographic_coupling','cosine',1,1)
specs={'co_primary':cc,'coupling_primary':cp,'co_focal_included':cc,'co_support1':{**cc,'min_support':1},'co_cosine':{**cc,'normalization':'cosine'},'coupling_support2':{**cp,'min_support':2},'coupling_raw':{**cp,'normalization':'raw'},'co_broad':cc,'coupling_broad':cp}
settings={'representation':'weighted_pairwise','optimizer':'leiden','objective':'modularity','resolution':None,'seeds':[11,23,37,51,79],'iterations':10,'compute_metrics':False,'path_distance':'unweighted','max_exact_path_nodes':2000}
protocol={'schema_version':'bnr.study.v1','id':'eddington-networks-20261021-v1','question':'Which shared cited foundations and shared-reference groupings characterize the bounded Eddington ancestry inventory, and which are supported beyond the focal citing event?','population':'Frozen OpenAlex2026-10-14 ancestry inventory; primary44reviewed first-generation citing works, and45focal+first-generation coupling works','scope':'Follow-up of saved BiblioMap project fdbb54d1-c389-4feb-8154-875bbb3c3e53; no new records acquired; no claim of representative field/research-front coverage','construct':'Shared observed citation use and shared observed reference lists','observable_proxy':'Full-counted co-citation and bibliographic coupling incidence projections; declared exact support/normalization','time_range':'All indexed years in frozen inventory; current snapshot, not historical time-pinned observations','intended_claims':'Descriptive projected edges, graph communities, provisional member-grounded interpretations, boundary and normalization sensitivity','unsupported_claims':'No causal influence, actual author intention, comprehensive field mapping, definitive themes, population estimates or significance claims','alternatives':'Co-citation on the focal alone is a mechanically complete clique. Exclude focal in primary, retain inclusion sensitivity. Do not compare source and cited-work partitions with ARI. Semantic/coauthorship/hypergraph models are different constructs and outside this follow-up.','stopping_rule':'Stop integrity disagreements or resource cap; unresolved major reviews block qualified completion. Preserve all variants and unknown coverage.','design':'exploratory','backend':'standalone','inclusion_rules':'Exact prior frozen work identities; primary sources explicitly named in source-inputs; all observed valid reference IDs remain in coupling denominators and co-citation candidate pool','exclusion_rules':'Remove work self-reference in derivative incidence only, ledger retained. Do not merge editions, impute unresolved printed references, or drop metadata-unavailable eligible cited nodes.','review_level':'exploratory','planned_validation':['coverage','construction_invariants','independent_reproduction'],'budget':{'max_files':2,'max_rows':5000,'max_pairs':20000000,'memory_mb':4096,'threads':2,'max_seconds':900,'max_disk_mb':512},'source_sha256':sha(P/'works-reviewed.json'),'prior_candidate_sha256':sha(P/'candidate.json'),'network_specs':specs,'analysis_settings':settings,'partition_rule':'Registered BNR fixed-gamma1 ModularityVertexPartition. First requested seed11 is canonical; all5seeds saved, qualityrange and ARI reported. Convergence not assessed beyond fixed10iterations. Resolution scan not run; no unsupported gamma parameter silently passed.','validation_scope':'Exact pairwise independent checker for both primary graphs and independent modularity quality calculation; broad/other variants parent-computed, not all independently reconstructed. No null-model/inferential significance requested; not assessed.','output_plan':'Two primary maps and broader coupling display view; all full graphs and sensitivity outputs retained. Display selections explicitly separated from analysis.'}
protocol['id']='eddington-networks-20261021-v2';protocol['parent_protocol_sha256']=sha(R/'protocol-v1.json');protocol['amendment_reason']='Normalize all derived source/reference work identities to exact compact OpenAlex W IDs, matching registered BNR corpus output. Earlier mixed full-URL/compact joins produced missing metadata and invalid cross-variant alignment; those outputs are retained as superseded attempt-1. No record merge, source substitution or reference union.'
protocol['identity_policy']='Full URL to exact compact W ID is a reversible syntax mapping; original full records remain unchanged. All computation, comparison, metadata joins and appraisal use compact IDs consistently.'
save(R/'protocol.json',protocol)
save(R/'id-crosswalk.json',{'source_sha256':protocol['source_sha256'],'mapping':{w['id']:wid(w['id'])for w in ws},'rule':'Strip exact https://openalex.org/ prefix from every source and reference ID, no inferred aliases or merges.'})
save(R/'incidence-policy.json',{'source_sha256':protocol['source_sha256'],'raw_source_records':len(ws),'excluded_self_reference_ids':selfrefs,'empty_reference_lists':sum(not w['references']for w in records),'self_reference_rule':'Work ID equals its own reference ID; author self-citation is not excluded','source_only_metadata':'Projection contains id,title,year,references; complete original metadata remains frozen in prior record file','co_citation_node_missing_metadata':'Eligible IDs absent from acquired records are retained with unknown metadata; no live lookup substitutes snapshot evidence'})
save(R/'source-inputs.json',scope)
def stats(rows):
 p=collections.Counter(r for w in rows for r in w['references'])
 return {'source_records':len(rows),'reference_bearing':sum(bool(w['references'])for w in rows),'empty':sum(not w['references']for w in rows),'incidences':sum(len(w['references'])for w in rows),'distinct_reference_ids':len(p),'metadata_available_reference_ids':sum(x in by for x in p),'co_pair_contributions':sum(math.comb(len(w['references']),2)for w in rows),'coupling_pair_contributions':sum(math.comb(v,2)for v in p.values())}
save(R/'preflight.json',{name:stats(rows)for name,rows in scope.items()})
allresults={}
def stage(name,command,study,request=None):
 args=[sys.executable,'-m','bnr',command,'--study',str(study)]+(['--request',str(request)]if request else [])
 p=subprocess.run(args,capture_output=True,text=True,encoding='utf-8');(R/'results'/name/('engine-'+command+'.json')).write_text(p.stdout,encoding='utf-8');d=json.loads(p.stdout)
 if d.get('state')!='completed':raise RuntimeError(name+' '+command+' '+str(d.get('error')))
 return d
for name,rows in scope.items():
 folder=R/'results'/name;folder.mkdir(parents=True,exist_ok=True);save(folder/'input.json',rows);save(folder/'spec.json',specs[name]);save(folder/'analysis-request.json',settings)
 if name in ['co_primary','coupling_primary']:
  child={**protocol,'id':protocol['id']+'-'+name};save(folder/'protocol.json',child)
  study=folder/'study'/child['id']
  if not study.exists():
   p=subprocess.run([sys.executable,'-m','bnr','init','--spec',str(folder/'protocol.json'),'--output',str(folder/'study')],capture_output=True,text=True,encoding='utf-8');(folder/'engine-init.json').write_text(p.stdout,encoding='utf-8')
  projection=[{'id':x['id'],'display_name':x['title'],'publication_year':x['year'],'referenced_works':x['references']}for x in rows]
  pq.write_table(pa.Table.from_pylist(projection),folder/'input.parquet',compression='zstd');save(folder/'input-request.json',{'root':str(folder.resolve()),'files':['input.parquet'],'max_input_bytes':20000000,'query':{},'eligibility':{}})
  for command,req in [('inspect-data',folder/'input-request.json'),('build-corpus',folder/'input-request.json'),('audit-corpus',None),('construct-network',folder/'spec.json'),('run-analysis',folder/'analysis-request.json'),('validate',None),('report',None)]:
   d=stage(name,command,study,req)
   if command=='construct-network':shutil.copyfile(Path(d['job_path'])/'graph.json',folder/'graph.json')
   if command=='run-analysis':shutil.copyfile(Path(d['job_path'])/'analysis-results.json',folder/'analysis.json')
  graph=read(folder/'graph.json');analysis=read(folder/'analysis.json')
 else:
  graph=build_graph(rows,specs[name],protocol['budget']['max_pairs']);save(folder/'graph.json',graph)
  analysis=analyze_graph(graph,settings);save(folder/'analysis.json',analysis)
 ids=[n['id']for n in graph['nodes']];linked=sorted(set(ids)-set(graph['isolates']));part=analysis['runs'][0]['membership'];pairs=[]
 for a,b in itertools.combinations(analysis['runs'],2):pairs.append({'seeds':[a['seed'],b['seed']],'ari_all':adjusted_rand_score([a['membership'][x]for x in ids],[b['membership'][x]for x in ids]),'ari_linked':adjusted_rand_score([a['membership'][x]for x in linked],[b['membership'][x]for x in linked])if len(linked)>=2 else None})
 strength=collections.Counter();degree=collections.Counter()
 for e in graph['edges']:
  for x in [e['source'],e['target']]:strength[x]+=e['weight'];degree[x]+=1
 groups=collections.defaultdict(list)
 for x in ids:groups[part[x]].append(x)
 groupdata=[]
 for label,members in sorted(groups.items()):
  groupdata.append({'cluster':label,'size':len(members),'linked':sum(x in linked for x in members),'members':[{'id':x,'title':by.get(x,{}).get('display_name')or by.get(x,{}).get('title')or 'Metadata unavailable','year':by.get(x,{}).get('publication_year'),'strength':strength[x],'degree':degree[x],'focal_reference':x in first,'abstract_available':bool(by.get(x,{}).get('abstract_inverted_index'))}for x in sorted(members,key=lambda x:(-strength[x],x))]})
 save(folder/'groups.json',groupdata);save(folder/'seed-stability.json',pairs)
 summary={'sources':len(rows),'reference_bearing':sum(bool(x['references'])for x in rows),'nodes':len(ids),'edges':len(graph['edges']),'isolates':len(graph['isolates']),'metadata_unavailable_nodes':[x for x in ids if x not in by],'communities_linked':sum(g['linked']>0 for g in groupdata),'singleton_isolate_groups':sum(g['linked']==0 for g in groupdata),'canonical_seed':11,'quality_by_seed':[{'seed':a['seed'],'quality':a['backend_quality']}for a in analysis['runs']],'minimum_seed_ari_linked':min((x['ari_linked']for x in pairs if x['ari_linked']is not None),default=None),'graph_sha256':sha(folder/'graph.json'),'analysis_sha256':sha(folder/'analysis.json'),'engine':'durable BNR stages'if name in ['co_primary','coupling_primary']else 'registered BNR build_graph/analyze_graph functions, direct parent execution'}
 allresults[name]=summary;print(name,json.dumps({k:summary[k]for k in ['sources','nodes','edges','isolates','communities_linked','minimum_seed_ari_linked']}),flush=True)
save(R/'results-summary.json',allresults)
comparisons=[]
for base,other in [('co_primary','co_focal_included'),('co_primary','co_support1'),('co_primary','co_cosine'),('co_primary','co_broad'),('coupling_primary','coupling_support2'),('coupling_primary','coupling_raw'),('coupling_primary','coupling_broad')]:
 a=read(R/'results'/base/'graph.json');b=read(R/'results'/other/'graph.json');aa={n['id']for n in a['nodes']};bb={n['id']for n in b['nodes']};common=sorted(aa&bb);ea={tuple(sorted((e['source'],e['target'])))for e in a['edges']};eb={tuple(sorted((e['source'],e['target'])))for e in b['edges']};pa1=read(R/'results'/base/'analysis.json')['runs'][0]['membership'];pb=read(R/'results'/other/'analysis.json')['runs'][0]['membership'];eligible=sorted((aa-set(a['isolates']))&(bb-set(b['isolates'])))
 comparisons.append({'base':base,'other':other,'nodes':[len(aa),len(bb)],'common_nodes':len(common),'common_fraction':[len(common)/len(aa),len(common)/len(bb)],'edge_jaccard_entire_declared_universes':len(ea&eb)/len(ea|eb)if ea|eb else None,'partition_ari_common_nodes':adjusted_rand_score([pa1[x]for x in common],[pb[x]for x in common])if len(common)>1 else None,'common_linked_nodes':len(eligible),'partition_ari_common_linked_nodes':adjusted_rand_score([pa1[x]for x in eligible],[pb[x]for x in eligible])if len(eligible)>1 else None,'limit':'Descriptive aligned intersection; changed universes/isolates reported. Not statistical significance or equivalent thematic meaning.'})
save(R/'comparisons.json',comparisons)
# Relate the different node types through incidence, never cross-type ARI.
co=read(R/'results/co_primary/analysis.json')['runs'][0]['membership'];cp1=read(R/'results/coupling_primary/analysis.json')['runs'][0]['membership'];matrix=[]
for w in scope['coupling_primary']:
 counts=collections.Counter(co[x]for x in w['references']if x in co)
 matrix.append({'source_id':w['id'],'source_title':w['title'],'coupling_cluster':cp1[w['id']],'co_citation_cluster_reference_counts':dict(sorted(counts.items())),'observed_reference_denominator':len(w['references']),'references_in_co_citation_universe':sum(counts.values())})
save(R/'cross-layer-incidence.json',matrix)
save(R/'runtime.json',{'python':sys.version,'versions':{n:importlib.metadata.version(n)for n in ['pyarrow','networkx','igraph','leidenalg']},'executed_script_sha256':sha(Path(__file__)),'source_record_hash':sha(P/'works-reviewed.json'),'prior_source_unchanged':sha(P/'works-reviewed.json')==protocol['source_sha256']})
