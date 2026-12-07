# Export convenience copy; PDF hash is read from the source register. All graph/path computation matches executed mainpaths.py.
"""Study-specific focal-conditioned SPC; not a registered BNR method."""
import json,csv,hashlib,collections
from pathlib import Path
import networkx as nx
R=Path(__file__).parent
def save(name,x):(R/name).write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf-8')
scope=json.loads((R/'reviewed-scope.json').read_text());root=scope['focal_id'];depth=scope['depth']
raw=json.loads((R/'works-raw.json').read_text(encoding='utf-8'));reviewed=json.loads((R/'works-reviewed.json').read_text(encoding='utf-8'))
by={w['id']:w for w in reviewed}
for w in raw:by.setdefault(w['id'],w)
def construct(rows,mode='all'):
 d={w['id']:w for w in rows};g=nx.DiGraph();g.add_nodes_from(d)
 for w in rows:
  if mode=='depth_limited'and w['id']!=root and w['id']not in by[root]['referenced_works']:continue
  for target in set(w.get('referenced_works',[])):
   if target==w['id']or target not in d:continue
   if mode=='no_future'and w.get('publication_year')and d[target].get('publication_year')and w['publication_year']<d[target]['publication_year']:continue
   g.add_edge(w['id'],target)
 return g
def analyze(g,label):
 reachable={root}|nx.descendants(g,root);f=g.subgraph(reachable).copy();chron=f.reverse(copy=True)
 comps=sorted([tuple(sorted(c))for c in nx.strongly_connected_components(chron)])
 mapping={w:i for i,c in enumerate(comps)for w in c};h=nx.DiGraph();h.add_nodes_from(range(len(comps)))
 support=collections.defaultdict(list)
 for u,v in chron.edges:
  if mapping[u]!=mapping[v]:support[mapping[u],mapping[v]].append([u,v]);h.add_edge(mapping[u],mapping[v])
 target=mapping[root];order=list(nx.lexicographical_topological_sort(h));left={};right={}
 for u in order:left[u]=sum(left[p]for p in h.predecessors(u))if h.in_degree(u)else 1
 for u in reversed(order):right[u]=1 if u==target else sum(right[v]for v in h.successors(u))
 weights={(u,v):left[u]*right[v]for u,v in h.edges}
 prefix={};suffix={};prefix_score={};suffix_score={};prefix_ties={};suffix_ties={}
 for u in order:
  options=[(prefix_score[p]+weights[p,u],prefix[p]+[u],prefix_ties[p])for p in h.predecessors(u)]
  if not options:prefix_score[u]=0;prefix[u]=[u];prefix_ties[u]=1
  else:
   best=max(x[0]for x in options);tied=[x for x in options if x[0]==best];prefix_score[u]=best;prefix[u]=min(x[1]for x in tied);prefix_ties[u]=sum(x[2]for x in tied)
 for u in reversed(order):
  options=[(weights[u,v]+suffix_score[v],[u]+suffix[v],suffix_ties[v])for v in h.successors(u)]
  if not options:suffix_score[u]=0;suffix[u]=[u];suffix_ties[u]=1
  else:
   best=max(x[0]for x in options);tied=[x for x in options if x[0]==best];suffix_score[u]=best;suffix[u]=min(x[1]for x in tied);suffix_ties[u]=sum(x[2]for x in tied)
 ranked=sorted(weights,key=lambda e:(-weights[e],e));cut=weights[ranked[min(4,len(ranked)-1)]]if ranked else None
 seeds=[e for e in ranked if weights[e]>=cut]if cut is not None else []
 seed_limit=50;selected=seeds[:seed_limit];routes={}
 for u,v in selected:
  route=prefix[u]+suffix[v];key=tuple(route)
  routes.setdefault(key,{'components':route,'score':sum(weights[a,b]for a,b in zip(route,route[1:])),'seed_edges':[]})['seed_edges'].append([u,v])
 info={'label':label,'inventory_nodes':g.number_of_nodes(),'inventory_edges':g.number_of_edges(),'focal_reachable_nodes':len(f),'focal_reachable_edges':f.number_of_edges(),'outside_focal_reachable':sorted(set(g)-reachable),'scc_count':len(comps),'cyclic_components':[{'component':i,'members':list(c)}for i,c in enumerate(comps)if len(c)>1],'focal_component':target,'focal_component_members':list(comps[target]),'condensation_edges':h.number_of_edges(),'observed_sources':sum(h.in_degree(u)==0 for u in h),'source_to_focal_path_count':left[target],'global_path':{'components':prefix[target],'score':prefix_score[target],'tied_optimal_paths':prefix_ties[target]},'key_routes':sorted(routes.values(),key=lambda r:(-r['score'],r['components'])),'seed_policy':{'top_edge_ranks':5,'include_cutoff_ties':True,'eligible_seeds':len(seeds),'executed_seeds':len(selected),'report_limit':seed_limit,'omitted_seeds':len(seeds)-len(selected)},'components':{str(i):list(c)for i,c in enumerate(comps)},'edges':[{'source':u,'target':v,'spc':weights[u,v],'left_paths':left[u],'right_paths':right[v],'underlying_cited_to_citing_edges':support[u,v]}for u,v in ranked],'raw_direction':'citing -> cited','path_direction':'cited -> citing','component_internal_order':'unresolved; no arbitrary edge deletion','distance_from_focal':{x:nx.shortest_path_length(f,root,x)for x in f}}
 save('mainpaths-'+label+'.json',info)
 save('edges-'+label+'.json',[{'source':u,'target':v}for u,v in sorted(g.edges)])
 print(label,'inventory',len(g),g.number_of_edges(),'focal',len(f),f.number_of_edges(),'cycles',len(info['cyclic_components']),'rootblock',len(comps[target]),'paths',left[target],'global',[(by[x]['display_name'],by[x].get('publication_year'))for c in prefix[target]for x in comps[c]],flush=True)
 return info
results={}
for label,rows,mode in [('raw',raw,'all'),('reviewed',reviewed,'all'),('depth_limited',reviewed,'depth_limited'),('no_future',reviewed,'no_future'),('one_generation',[w for w in reviewed if w['id']==root or w['id'] in by[root]['referenced_works']],'all')]:results[label]=analyze(construct(rows,mode),label)
g=construct(reviewed);anomalies=[{'citing':u,'cited':v,'citing_year':by[u].get('publication_year'),'cited_year':by[v].get('publication_year')}for u,v in g.edges if by[u].get('publication_year')and by[v].get('publication_year')and by[u]['publication_year']<by[v]['publication_year']]
save('date-anomalies.json',anomalies)
coverage={}
for d in (0,1,2):
 ws=[w for w in reviewed if depth.get(w['id'])==d]
 coverage[str(d)]={'records':len(ws),'nonempty_indexed_references':sum(bool(w.get('referenced_works'))for w in ws),'empty_indexed_references':sum(w.get('referenced_works')==[]for w in ws),'missing_indexed_references':sum('referenced_works'not in w or w['referenced_works']is None for w in ws),'abstract_available':sum(bool(w.get('abstract_inverted_index'))for w in ws)}
save('coverage.json',{'generation_coverage':coverage,'all_acquired_records':len(reviewed),'raw_acquired_records':len(raw),'indexed_focal_reference_ids':53,'printed_bibliography_entries':58,'reviewed_focal_reference_ids':44,'unresolved_printed_entries':14,'unresolved_original_provider_ids':scope['unresolved_provider_ids'],'date_anomalies':len(anomalies),'source_raw_sha256':hashlib.sha256((R/'works-raw.json').read_bytes()).hexdigest(),'reviewed_sha256':hashlib.sha256((R/'works-reviewed.json').read_bytes()).hexdigest(),'focal_pdf_sha256':json.loads((R/'source-register.json').read_text(encoding='utf-8'))[0]['pdf_sha256']})
save('sensitivity.json',{k:{x:v[x]for x in ['inventory_nodes','inventory_edges','focal_reachable_nodes','focal_reachable_edges','source_to_focal_path_count','global_path','seed_policy','focal_component_members']}for k,v in results.items()})
