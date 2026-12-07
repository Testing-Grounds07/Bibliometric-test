import json,math,urllib.request
from pathlib import Path
R=Path(__file__).parent
read=lambda p:json.loads(p.read_text(encoding='utf-8'))
links=read(R/'bibliomap-links.json');checks=[]
for m in links['maps']:
 with urllib.request.urlopen('http://127.0.0.1:8094/snapshots/'+m['id'],timeout=90)as f:saved=json.load(f)
 s=saved['snapshot'];g=s['graph'];raw=read(R/'results'/m['key']/'graph.json');a=read(R/'results'/m['key']/'analysis.json');part=a['runs'][0]['membership'];short=lambda x:x.removeprefix('https://openalex.org/')
 assert len(g['nodes'])==m['node_count']and len(g['links'])==m['edge_count']
 assert g['clustering']['objective']=='modularity'and g['_backend']=='independent-bnr-standalone'
 assert g['scientificManifest']['method']['objective']=='modularity'
 assert s['evidenceCorpusId']==m['corpusId']and len(saved['packet']['evidence']['articles'])==m['sourceCount']
 ids={short(n['id'])for n in g['nodes']};rawedges={(e['source'],e['target']):e for e in raw['edges']if e['source']in ids and e['target']in ids}
 assert len(rawedges)==len(g['links'])
 for edge in g['links']:
  exact=rawedges[short(edge['source']),short(edge['target'])];assert edge['count']==exact['raw_support']and math.isclose(edge['strength'],exact['weight'],rel_tol=1e-12)
  evidence=edge['articles']if m['key']=='co_primary'else edge['references'];assert [short(x)for x in evidence]==exact['evidence']
 for node in g['nodes']:assert node['engineCommunity']==part[short(node['id'])]
 checks.append({'map':m['name'],'id':m['id'],'sources':m['sourceCount'],'nodes':len(ids),'edges':len(g['links']),'scope':'Exact induced display graph, edge support/weight/evidence, original membership and source binding checked against frozen result; imported modularity manifest matches','status':'passed'})
(R/'saved-map-checks.json').write_text(json.dumps(checks,indent=2),encoding='utf-8');print(json.dumps(checks,indent=2))
