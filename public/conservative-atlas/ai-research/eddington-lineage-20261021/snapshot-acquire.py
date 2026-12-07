"""Read-only bounded local snapshot passes; no live API calls or indexing."""
import json,time,hashlib,sys,datetime
from pathlib import Path
import pyarrow.parquet as pq,pyarrow.compute as pc,pyarrow as pa
import duckdb
R=Path(__file__).parent;OUT=R/'snapshot';OUT.mkdir(exist_ok=True)
SNAP=Path(r'Z:\datasets\openalex-snapshot\2026-10-14')
CP=Path(r'C:\Users\Austin\Documents\Codex\bibliometric-network-researcher\.runs\connector\workspace\catalogs\catalog-93877e2b8aee47be4821bf397fc157f8\catalog.json')
C=json.loads(CP.read_text());entries=C['entries'];start=time.monotonic()
MAX_SECONDS=1800;MAX_ROWS=465000000;MAX_LOGICAL_BYTES=750000000000;MAX_PROJECTED_BYTES=25000000000;MAX_OUTPUT_BYTES=100000000
def default(x):
 if isinstance(x,(datetime.datetime,datetime.date)):return x.isoformat()
 if hasattr(x,'as_py'):return x.as_py()
 raise TypeError(type(x).__name__)
def save(name,x):
 text=json.dumps(x,ensure_ascii=False,indent=2,default=default);(OUT/name).write_text(text,encoding='utf-8')
def checked(e):
 p=(SNAP/e['relative_path']).resolve(strict=True)
 if not p.is_relative_to(SNAP.resolve()):raise RuntimeError('Path outside snapshot')
 s=p.stat()
 if s.st_size!=e['observed_bytes'] or s.st_mtime_ns!=e['observed_mtime_ns']:raise RuntimeError('Snapshot source stat changed: '+e['file_id'])
 return p
if any(e['status']!='available_stat_matched'for e in entries):raise RuntimeError('Incomplete catalog; explicit handling required')
preflight={'snapshot_id':C['snapshot_id'],'catalog_id':C['id'],'catalog_sha256':hashlib.sha256(CP.read_bytes()).hexdigest(),'manifest_sha256':C.get('manifest_sha256'),'files':len(entries),'declared_rows':sum(e['declared_rows']for e in entries),'declared_compressed_bytes':sum(e['declared_bytes']for e in entries),'per_pass_bounds':{'seconds':MAX_SECONDS,'rows':MAX_ROWS,'logical_compressed_bytes':MAX_LOGICAL_BYTES,'projected_id_bytes':MAX_PROJECTED_BYTES,'matched_record_json_bytes':MAX_OUTPUT_BYTES},'semantics':'Exact identifier scan of all configured available works shards; ID columns first, full raw records materialized only from matched source files. No relevance ranking or live substitution. File stats and manifest identity checked; full-file cryptographic hashing not performed.'}
save('preflight.json',preflight);print(json.dumps(preflight),flush=True)
con=duckdb.connect(':memory:',config={'threads':2,'memory_limit':'4GB','autoinstall_known_extensions':'false','autoload_known_extensions':'false'})
def scan(pass_no,ids):
 target=sorted(set(ids));pass_start=time.monotonic();rows=logical=projected=0;found=[];locators=[];file_receipts=[];terminal='available_scope_complete'
 path=OUT/f'pass-{pass_no}-records.json'
 if path.exists():return json.loads(path.read_text(encoding='utf-8'))
 for i,e in enumerate(entries):
  if time.monotonic()-pass_start>MAX_SECONDS:terminal='deadline';break
  p=checked(e);matches=[];rgstarts=[];offset=0
  with pq.ParquetFile(p,pre_buffer=False)as f:
   fileprojected=0
   for rg in range(f.num_row_groups):
    md=f.metadata.row_group(rg);cost=sum(md.column(k).total_compressed_size for k in range(md.num_columns));idcost=sum(md.column(k).total_compressed_size for k in range(md.num_columns)if md.column(k).path_in_schema=='id')
    if rows+md.num_rows>MAX_ROWS or logical+cost>MAX_LOGICAL_BYTES or projected+idcost>MAX_PROJECTED_BYTES:raise RuntimeError('Explicit pass budget reached before full row group')
    arr=f.read_row_group(rg,columns=['id'],use_threads=False).column('id');mask=pc.is_in(arr,value_set=pa.array(target));indices=pc.indices_nonzero(mask).to_pylist();matches.extend((rg,j,offset+j)for j in indices);offset+=md.num_rows;rows+=md.num_rows;logical+=cost;projected+=idcost;fileprojected+=idcost
  if matches:
   with pq.ParquetFile(p,pre_buffer=False)as materializer:
    for rg in sorted({m[0]for m in matches}):
     md=materializer.metadata.row_group(rg)
     if sum(md.column(k).total_uncompressed_size for k in range(md.num_columns))>2*1024**3:raise RuntimeError('Matched row-group estimated decompression exceeds2GiB bound')
     selected=[m for m in matches if m[0]==rg]
     table=materializer.read_row_group(rg,use_threads=False).take(pa.array([m[1]for m in selected],type=pa.int64()))
     for row,(_,rgi,rownum)in zip(table.to_pylist(),selected):
      if row['id']not in target:raise RuntimeError('Physical locator identity mismatch')
      blob=json.dumps(row,ensure_ascii=False,default=default,separators=(',',':')).encode()
      found.append(row);locators.append({'index':len(found)-1,'id':row['id'],'file_id':e['file_id'],'relative_path':e['relative_path'],'row_group':rg,'row_index':rgi,'file_row_number':rownum,'record_sha256':hashlib.sha256(blob).hexdigest()})
   checked(e)
  file_receipts.append({'file_id':e['file_id'],'rows':offset,'id_column_compressed_bytes':fileprojected,'matches':len(matches)})
  if i%100==0 or matches:print(f'Pass {pass_no}: files {i+1}/{len(entries)}, rows {rows}, matches {len(found)}, seconds {time.monotonic()-pass_start:.1f}',flush=True)
  if i%100==0:save(f'pass-{pass_no}-progress.json',{'files':i+1,'rows':rows,'matches':len(found),'seconds':time.monotonic()-pass_start,'last_file':e['file_id']})
  if len(found)>10000:raise RuntimeError('10000 matched row cap exceeded')
 result={'pass':pass_no,'query':{'exact_ids':target},'catalog_id':C['id'],'intended_files':len(entries),'inspected_files':len(file_receipts),'inspected_rows':rows,'logical_compressed_bytes':logical,'projected_id_compressed_bytes':projected,'terminal_reason':terminal,'matched_raw_rows':len(found),'matched_unique_ids':len({w['id']for w in found}),'unmatched_requested_ids':sorted(set(target)-{w['id']for w in found}),'elapsed_seconds':time.monotonic()-pass_start,'locators':locators,'file_receipts':file_receipts,'full_source_hashing':'not_assessed','physical_duplicates':'preserved'}
 encoded=json.dumps(found,ensure_ascii=False,indent=2,default=default).encode()
 if len(encoded)>MAX_OUTPUT_BYTES:raise RuntimeError('Matched raw-record output byte cap exceeded')
 path.write_bytes(encoded);result['records_sha256']=hashlib.sha256(encoded).hexdigest();save(f'pass-{pass_no}-receipt.json',result)
 if terminal!='available_scope_complete':raise RuntimeError('Pass incomplete; no scientific absence claim permitted')
 return found
focal=scan(0,['https://openalex.org/W3046787538'])
if len(focal)!=1 or (focal[0].get('doi')or'').lower()!='https://doi.org/10.1111/ncmr.12191':raise RuntimeError('Focal snapshot identity not unique or DOI mismatch')
first=scan(1,focal[0].get('referenced_works',[]))
ids=sorted({t for w in first for t in w.get('referenced_works',[])}-{w['id']for w in focal+first})
if len(ids)+len(first)+len(focal)>10000:raise RuntimeError('Complete second generation exceeds record cap')
second=scan(2,ids)
save('all-records.json',focal+first+second)
print('Snapshot complete:',len(focal),'focal,',len(first),'generation1,',len(second),'generation2',flush=True)
