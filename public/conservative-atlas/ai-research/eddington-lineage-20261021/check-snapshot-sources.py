import json,hashlib,datetime
from pathlib import Path
import pyarrow.parquet as pq
R=Path(__file__).parent;S=R/'snapshot';root=Path(r'Z:\datasets\openalex-snapshot\2026-10-14')
def default(x):return x.isoformat()if isinstance(x,(datetime.date,datetime.datetime))else x.as_py()
checks=[];samples=[]
for n in (0,1,2):
 rp=S/f'pass-{n}-exact-records.json';receipt=json.loads((S/f'pass-{n}-exact-receipt.json').read_text());records=json.loads(rp.read_text(encoding='utf-8'))
 assert hashlib.sha256(rp.read_bytes()).hexdigest()==receipt['records_sha256']
 assert receipt['terminal_reason']=='available_scope_complete'and receipt['inspected_files']==receipt['intended_files']==1898
 assert receipt['inspected_rows']==464765485
 assert len(records)==len(receipt['locators'])==receipt['matched_raw_rows']
 for w,loc in zip(records,receipt['locators']):
  assert w['id']==loc['id']
  assert hashlib.sha256(json.dumps(w,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()==loc['record_sha256']
 for i in sorted({0,len(records)//2,len(records)-1}):
  loc=receipt['locators'][i];p=root/loc['relative_path']
  with pq.ParquetFile(p,pre_buffer=False)as f:w=f.read_row_group(loc['row_group'],use_threads=False).take([loc['row_index']]).to_pylist()[0]
  exact=json.loads(json.dumps(w,ensure_ascii=False,default=default));assert exact==records[i]
  samples.append({'pass':n,'record_index':i,'work_id':loc['id'],'file_id':loc['file_id'],'row_group':loc['row_group'],'row_index':loc['row_index'],'exact_record_equal':True})
 checks.append({'pass':n,'matched_records':len(records),'source_receipt_sha256':hashlib.sha256((S/f'pass-{n}-exact-receipt.json').read_bytes()).hexdigest(),'exact_frozen_file_sha256_verified':True,'all_record_locator_hashes_verified':True,'available_scope_scan_complete':True})
result={'status':'passed','actor':'parent research lead computational check; not independent reviewer execution','checks':checks,'source_readback_samples':samples,'full_source_hashing':'not_assessed','scope':'All retained row hashes and acquisition scan receipts, plus deterministic first/middle/last source rereads; no claim of whole-file cryptographic hashing or complete scientific reference coverage'}
(S/'snapshot-source-check.json').write_text(json.dumps(result,indent=2));print(json.dumps({'status':'passed','reread_samples':len(samples),'passes':len(checks)}))
