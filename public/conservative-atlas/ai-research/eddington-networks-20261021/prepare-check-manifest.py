"""Prepare a hash-bound checker contract from frozen protocol and prior corpus.
No production network implementation is imported or read.
"""
import hashlib
import json
from pathlib import Path

BASE = Path(__file__).parent
SOURCE = BASE.parent / 'eddington-lineage-20261021' / 'snapshot' / 'works-reviewed.json'
PROTOCOL = BASE / 'protocol.json'
FOCAL = 'https://openalex.org/W3046787538'
read = lambda path: json.loads(path.read_text(encoding='utf-8-sig'))
sha = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
protocol = read(PROTOCOL)
require_source_hash = protocol['source_sha256']
assert sha(SOURCE) == require_source_hash, 'source no longer agrees with protocol'
records = read(SOURCE)
by_id = {row['id']: row for row in records}
assert len(by_id) == len(records) == 1562
first = sorted(set(by_id[FOCAL]['referenced_works']) - {FOCAL})
assert len(first) == 44 and set(first) <= by_id.keys()
variants = []
for name, ids in [('co_primary', first), ('coupling_primary', sorted(first + [FOCAL]))]:
    spec = protocol['network_specs'][name]
    analysis = read(BASE / 'results' / name / 'analysis.json')
    assert analysis['effective_settings']['objective'] == 'modularity'
    assert analysis['effective_settings']['seeds'] == [11, 23, 37, 51, 79]
    partitions = []
    assert len(analysis['runs']) == 5
    for index, run in enumerate(analysis['runs']):
        assert run['seed'] == analysis['effective_settings']['seeds'][index]
        assert run['quality_convention'] == 'leidenalg modularity'
        partitions.append({
            'membership_path': f'runs.{index}.membership', 'resolution': 1,
            'reported_qualities': [{'path': f'runs.{index}.backend_quality',
                                    'backend': 'leidenalg.ModularityVertexPartition',
                                    'factor': 1}]})
    variants.append({'name': name, 'graph': f'results/{name}/graph.json',
                     'analysis': f'results/{name}/analysis.json',
                     'source_ids': ids, 'expected_spec': spec,
                     'graph_id_encoding': 'openalex_short',
                     'method': spec['method'], 'normalization': spec['normalization'],
                     'min_occurrence': spec['min_occurrence'],
                     'min_support': spec['min_support'], 'partitions': partitions})
manifest = {'source': str(SOURCE), 'source_sha256': sha(SOURCE),
            'protocol': 'protocol.json', 'protocol_sha256': sha(PROTOCOL),
            'source_boundary_derivation': '44 distinct reviewed focal referenced_works; coupling adds focal',
            'variants': variants}
(BASE / 'check-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
print('Saved independent contract for 44-source co-citation and 45-source coupling, all five modularity partitions.')
