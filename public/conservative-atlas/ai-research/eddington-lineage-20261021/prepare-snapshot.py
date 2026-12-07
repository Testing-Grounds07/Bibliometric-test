import json,csv,hashlib,copy,subprocess,sys,shutil,urllib.request
from pathlib import Path
import pyarrow as pa,pyarrow.parquet as pq
R=Path(__file__).parent;S=R/'snapshot'
def save(name,x):(S/name).write_text(json.dumps(x,ensure_ascii=False,indent=2),encoding='utf-8')
raw=json.loads((S/'all-records-exact.json').read_text(encoding='utf-8'));focal=json.loads((S/'pass-0-exact-records.json').read_text(encoding='utf-8'))[0];fid=focal['id'];by={}
for w in raw:by.setdefault(w['id'],w)
if len(by)!=len(raw):raise RuntimeError('Physical duplicates require explicit identity review before main paths')
doi=lambda x:(x or '').lower().removeprefix('https://doi.org/')
doiidx={doi(w.get('doi')):w['id']for w in by.values()if w.get('doi')}
manual={'Brown2009':'W178016035','Buzzanell2017':'W2763761408','Corple2019':'W3039787196','Eddington2019':'W2980277331','Eddington2018':'W2951320737','GalliSuteu2013':'W2543519626','Gelfand2011':'W2161411308','Godfrey2007':'W2647500623','Parker2000':'W1579325548','Sue2010':'W1633813282','Zoltowski2017':'W2744735080'}
refs=list(csv.DictReader((R/'printed-bibliography.tsv').open(encoding='utf-8'),delimiter='\t'))
for ref in refs:
 wid=doiidx.get(doi(ref['doi']))if ref['doi']else 'https://openalex.org/'+manual[ref['key']]if ref['key']in manual else None
 if wid not in by:wid=None
 ref.update(work_id=wid,status='matched_printed_doi_in_snapshot'if ref['doi']and wid else 'reviewed_title_author_snapshot_record_with_year_caveat'if wid else 'unresolved_exact_work_or_edition_in_acquired_snapshot_records',reviewer='parent research lead, agent metadata appraisal; not human expert',identity_merge=False)
 if wid:
  w=by[wid];ref.update(provider_title=w.get('display_name')or w.get('title'),provider_year=w.get('publication_year'),year_discrepancy=bool(ref['year'])and int(ref['year'])!=w.get('publication_year'))
resolved=sorted({x['work_id']for x in refs if x['work_id']});reviewed=copy.deepcopy(raw)
for w in reviewed:
 if w['id']==fid:w['referenced_works']=resolved;w['reference_review']={'original_reference_ids':focal['referenced_works'],'policy':'Agent-reviewed printed bibliography crosswalk; only resolved snapshot-resident exact works; no record merges','unresolved_printed_entries':len(refs)-len(resolved)}
save('works-raw.json',raw);save('works-reviewed.json',reviewed);save('printed-reference-crosswalk.json',refs)
depth={fid:0}
for n in (1,2):
 for w in json.loads((S/f'pass-{n}-records.json').read_text(encoding='utf-8')):depth.setdefault(w['id'],n)
missing={str(n):json.loads((S/f'pass-{n}-receipt.json').read_text())['unmatched_requested_ids']for n in (1,2)}
save('reviewed-scope.json',{'focal_id':fid,'depth':depth,'unresolved_provider_ids':missing,'reviewed_focal_ids':resolved,'acquisition':'local pinned OpenAlex snapshot2026-10-14 only'})
save('identity-audit.json',{'printed_entries':len(refs),'resolved_printed_entries':len(resolved),'unresolved_printed_entries':len(refs)-len(resolved),'original_indexed_focal_ids':len(focal['referenced_works']),'removed_focal_indexed_links':sorted(set(focal['referenced_works'])-set(resolved)),'added_focal_printed_links':sorted(set(resolved)-set(focal['referenced_works'])),'year_discrepancies':[x for x in refs if x.get('year_discrepancy')],'unresolved':[x for x in refs if not x['work_id']],'policy':'No live metadata used as snapshot evidence; raw snapshot rows retained unchanged. Metadata review is provisional; expansion beyond acquired boundary not inferred.'})
source=(R/'mainpaths.py').read_text();source=source.replace("('no_future',reviewed,'no_future')", "('no_future',reviewed,'no_future'),('one_generation',[w for w in reviewed if w['id']==root or w['id'] in by[root]['referenced_works']],'all')")
source=source.replace("'indexed_focal_reference_ids':52",f"'indexed_focal_reference_ids':{len(focal['referenced_works'])}").replace("'reviewed_focal_reference_ids':45",f"'reviewed_focal_reference_ids':{len(resolved)}").replace("'unresolved_printed_entries':13",f"'unresolved_printed_entries':{len(refs)-len(resolved)}")
source=source.replace("(R/'raw'/'eddington-2020.pdf')","(R.parent/'raw'/'eddington-2020.pdf')")
(S/'mainpaths.py').write_text(source,encoding='utf-8')
subprocess.run([sys.executable,'-X','utf8',str(S/'mainpaths.py')],check=True)
protocol=json.loads((S/'protocol-v2.json').read_text());protocol['budget']['max_files']=2
protocol['id']='eddington-lineage-20261021-v3';protocol['parent_protocol_sha256']=hashlib.sha256((S/'protocol-v2.json').read_bytes()).hexdigest();protocol['amendment_reason']='Lossless physical-value record freezing after source readback found earlier reader map/timestamp representation differences; citation IDs and reference lists unchanged. Raise deterministic all-pairs verifier bound from2M to5M for1562-source universe.';protocol['budget']['max_pairs']=5000000
protocol['engine_input_representation']='Up to two derived typed Parquet inputs, with all acquired raw records preserved separately and hash-bound; acquisition shard bounds are distinct from analysis-file bounds.'
save('protocol-v3.json',protocol)
proc=subprocess.run([sys.executable,'-m','bnr','init','--spec',str(S/'protocol-v3.json'),'--output',str(S/'study')],capture_output=True,text=True);save('engine-init-receipt.json',json.loads(proc.stdout))
study=S/'study'/'eddington-lineage-20261021-v3'
keys=['id','doi','title','display_name','publication_year','type','referenced_works','language','is_retracted'];rawhash=hashlib.sha256((S/'works-raw.json').read_bytes()).hexdigest();reviewhash=hashlib.sha256((S/'works-reviewed.json').read_bytes()).hexdigest()
projection=[{**{k:w[k]for k in keys if k in w},'retained_full_record_sha256':hashlib.sha256(json.dumps(w,ensure_ascii=False,sort_keys=True).encode()).hexdigest()}for w in reviewed]
pq.write_table(pa.Table.from_pylist(projection),S/'graph-input.parquet',compression='zstd')
save('graph-input-provenance.json',{'purpose':'Explicit typed graph projection; all exact work IDs and complete observed reference lists retained. No text/authorship computations use this derivative. Full raw source records retained separately.','full_raw_sha256':rawhash,'reviewed_full_sha256':reviewhash,'rows':len(projection),'fields':keys})
save('graph-input-request.json',{'root':str(S.resolve()),'files':['graph-input.parquet'],'max_input_bytes':20000000,'query':{},'eligibility':{}})
shutil.copyfile(R/'network-request.json',S/'network-request.json')
for stage,req in [('inspect-data',S/'graph-input-request.json'),('build-corpus',S/'graph-input-request.json'),('audit-corpus',None),('construct-network',S/'network-request.json'),('validate',None),('report',None)]:
 args=[sys.executable,'-m','bnr',stage,'--study',str(study)]+(['--request',str(req)]if req else [])
 p=subprocess.run(args,capture_output=True,text=True,encoding='utf-8');(S/('engine-'+stage+'.json')).write_text(p.stdout,encoding='utf-8');d=json.loads(p.stdout);print('ENGINE',stage,d.get('state'),d.get('error'),flush=True)
 if d.get('state')!='completed':break
print('Snapshot reviewed printed matches',len(resolved),'of',len(refs),'raw records',len(raw),flush=True)
