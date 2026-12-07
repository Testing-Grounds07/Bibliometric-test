from pathlib import Path
import json, hashlib, collections, itertools, math, importlib.util

r = Path(__file__).parent.parent
read = lambda p: json.loads((r / p).read_text('utf-8-sig'))
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
c = read('candidate.json')
assert sha(r / 'candidate.json') == '54b7553915976d30e066e2418a6462e9de72e92ac8c15b437b39e44ff6ec0aaa'
assert all(sha(r / p) == h for p, h in c['input_sha256'].items())
spec = importlib.util.spec_from_file_location('checker', r / 'check-independent.py')
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)
m = read('check-manifest.json')
assert sha(Path(m['source'])) == m['source_sha256']
assert sha(r / m['protocol']) == m['protocol_sha256']
raw = json.loads(Path(m['source']).read_text('utf-8-sig'))
refs, audit = checker.incidence(raw)
verified = [checker.check_variant(r, e, refs) for e in m['variants']]
receipt = read('independent-check-result-v2.json')
assert verified == receipt['variants']
assert checker.fixture() == receipt['fixture']
assert sha(r / 'check-manifest.json') == receipt['manifest_sha256']

def choose2(n): return n * (n - 1) // 2

def ari(a, b, ids):
    n = len(ids)
    cells = collections.Counter((a[x], b[x]) for x in ids)
    rows = collections.Counter(a[x] for x in ids)
    cols = collections.Counter(b[x] for x in ids)
    ix = sum(map(choose2, cells.values()))
    ra = sum(map(choose2, rows.values()))
    cb = sum(map(choose2, cols.values()))
    ex = ra * cb / choose2(n)
    mx = (ra + cb) / 2
    return 1.0 if mx == ex else (ix - ex) / (mx - ex)

def close(a, b):
    assert math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-12), (a, b)

comparisons = []
for row in read('comparisons.json'):
    an, bn = row['base'], row['other']
    a, b = [read(f'results/{name}/graph.json') for name in (an, bn)]
    aa, bb = [{n['id'] for n in g['nodes']} for g in (a, b)]
    common = aa & bb
    linked = (aa - set(a['isolates'])) & (bb - set(b['isolates']))
    ea, eb = [{tuple(sorted((e['source'], e['target']))) for e in g['edges']} for g in (a, b)]
    pa, pb = [read(f'results/{name}/analysis.json')['runs'][0]['membership'] for name in (an, bn)]
    assert row['nodes'] == [len(aa), len(bb)] and row['common_nodes'] == len(common)
    assert row['common_linked_nodes'] == len(linked)
    for actual, expected in zip(row['common_fraction'], [len(common)/len(aa), len(common)/len(bb)]): close(actual, expected)
    close(row['edge_jaccard_entire_declared_universes'], len(ea & eb)/len(ea | eb))
    close(row['partition_ari_common_nodes'], ari(pa, pb, common))
    close(row['partition_ari_common_linked_nodes'], ari(pa, pb, linked))
    comparisons.append({'base': an, 'other': bn, 'status': 'passed', 'common': len(common), 'linked': len(linked)})
seeds = []
for name, summary in c['numerical_summary'].items():
    g = read(f'results/{name}/graph.json')
    a = read(f'results/{name}/analysis.json')
    ids = {n['id'] for n in g['nodes']}
    linked = ids - set(g['isolates'])
    ss = read(f'results/{name}/seed-stability.json')
    assert [x['seed'] for x in a['runs']] == [11, 23, 37, 51, 79] and len(ss) == 10
    for row, (x, y) in zip(ss, itertools.combinations(a['runs'], 2)):
        assert row['seeds'] == [x['seed'], y['seed']]
        close(row['ari_all'], ari(x['membership'], y['membership'], ids))
        close(row['ari_linked'], ari(x['membership'], y['membership'], linked))
    assert [len(ids),len(g['edges']),len(g['isolates'])] == [summary['nodes'],summary['edges'],summary['isolates']]
    assert len({a['runs'][0]['membership'][x] for x in linked}) == summary['communities_linked']
    seeds.append({'variant':name,'status':'passed','seed_pairs':10,'min_ari_linked':min(x['ari_linked'] for x in ss),'quality_range':[min(x['backend_quality'] for x in a['runs']),max(x['backend_quality'] for x in a['runs'])]})
g = read('results/co_primary/graph.json')
hist = collections.Counter(e['raw_support'] for e in g['edges'])
support = collections.Counter(tuple(e['evidence']) for e in g['edges'])
assert dict(hist) == {2:328,3:6}
assert [x[1] for x in support.most_common(3)] == [88,77,63]
by = {x['id'].removeprefix('https://openalex.org/'):x for x in raw}
focal = 'W3046787538'
first = {x.removeprefix('https://openalex.org/') for x in by[focal]['referenced_works']}
assert len(first) == 44
source = read('source-inputs.json')
coverage = []
for name, rows in source.items():
    assert len({x['id'] for x in rows}) == len(rows)
    for row in rows:
        original = by[row['id']]
        expected = {x.removeprefix('https://openalex.org/') for x in original.get('referenced_works',[]) if x != original['id']}
        assert set(row['references']) == expected
    if name == 'co_primary': assert {x['id'] for x in rows} == first
    if name == 'coupling_primary': assert {x['id'] for x in rows} == first | {focal}
    coverage.append({'variant':name,'sources':len(rows),'reference_bearing':sum(bool(x['references']) for x in rows),'empty_observed_lists':sum(not x['references'] for x in rows)})
g = read('results/coupling_primary/graph.json')
rank = sorted([e for e in g['edges'] if focal in (e['source'],e['target'])],key=lambda e:-e['weight'])
rank = [{'id':e['target'] if e['source']==focal else e['source'],'support':e['raw_support'],'weight':e['weight']} for e in rank]
for row in rank[:3]:
    row['title'] = by[row['id']]['display_name']
    row['reference_denominator'] = len(next(x for x in source['coupling_primary'] if x['id']==row['id'])['references'])
out = {'candidate_sha256':sha(r/'candidate.json'),'status':'passed','hashes_passed':len(c['input_sha256']),'checker_rerun_variants':verified,'checker_fixture':checker.fixture(),'comparisons':comparisons,'seed_stability':seeds,'coverage':coverage,'focal_top3':rank[:3],'highest_focal_raw_overlap':max(x['support'] for x in rank),'support_histogram':hist}
(r/'reviews/statistics-checks.json').write_text(json.dumps(out,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in out.items() if k not in ('checker_rerun_variants','checker_fixture')},indent=2))
