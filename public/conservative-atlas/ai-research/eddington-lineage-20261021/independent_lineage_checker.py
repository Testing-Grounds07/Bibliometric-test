import collections as C
import hashlib
import json
import pathlib
import sys
import traceback

def wid(x):
    x = str(x)
    return "https://openalex.org/" + x if x.startswith("W") else x

def pair(e):
    a, b = (e["source"], e["target"]) if isinstance(e, dict) else e
    return wid(a), wid(b)

def scc(nodes, graph):
    reverse = {n: set() for n in nodes}
    for u in nodes:
        for v in graph[u]: reverse[v].add(u)
    seen, finished = set(), []
    for root in sorted(nodes):
        if root in seen: continue
        seen.add(root); stack = [(root, iter(sorted(graph[root])))]
        while stack:
            u, children = stack[-1]; v = next(children, None)
            if v is None: finished.append(u); stack.pop()
            elif v not in seen: seen.add(v); stack.append((v, iter(sorted(graph[v]))))
    seen, groups = set(), []
    for root in reversed(finished):
        if root in seen: continue
        group, stack = set(), [root]; seen.add(root)
        while stack:
            u = stack.pop(); group.add(u)
            for v in reverse[u]:
                if v not in seen: seen.add(v); stack.append(v)
        groups.append(frozenset(group))
    return groups

def metrics(graph, focal):
    incoming = {n: set() for n in graph}
    for u in graph:
        for v in graph[u]: incoming[v].add(u)
    sources = {n for n in graph if not incoming[n]}
    degree = {n: len(incoming[n]) for n in graph}
    ready, order = C.deque(sorted(sources)), []
    while ready:
        u = ready.popleft(); order.append(u)
        for v in sorted(graph[u]):
            degree[v] -= 1
            if degree[v] == 0: ready.append(v)
    assert len(order) == len(graph), "Condensation is cyclic"
    assert {n for n in graph if not graph[n]} == {focal}, "Wrong sinks"
    left = {n: int(n in sources) for n in graph}
    for u in order:
        for v in graph[u]: left[v] += left[u]
    right = {n: int(n == focal) for n in graph}
    for u in reversed(order): right[u] += sum(right[v] for v in graph[u])
    assert all(right.values()), "A component cannot reach focal"
    weight = {(u, v): left[u] * right[v] for u in graph for v in graph[u]}
    prefix = {n: 0 if n in sources else -1 for n in graph}
    ties = {n: int(n in sources) for n in graph}
    for u in order:
        for v in graph[u]:
            candidate = prefix[u] + weight[u, v]
            if candidate > prefix[v]: prefix[v], ties[v] = candidate, ties[u]
            elif candidate == prefix[v]: ties[v] += ties[u]
    suffix = {n: -1 for n in graph}; suffix[focal] = 0
    for u in reversed(order):
        if graph[u]: suffix[u] = max(weight[u, v] + suffix[v] for v in graph[u])
    assert left[focal] == sum(right[s] for s in sources)
    return sources, left, right, weight, prefix, suffix, ties

def fixture():
    graph = {"a": {"b", "c"}, "b": {"d"}, "c": {"d"}, "d": set()}; paths = []
    def walk(u, path):
        if u == "d": paths.append(path)
        for v in sorted(graph[u]): walk(v, path + [v])
    walk("a", ["a"])
    sources, left, right, weight, prefix, suffix, ties = metrics(graph, "d")
    usage = C.Counter(e for p in paths for e in zip(p, p[1:])); scores = [sum(weight[e] for e in zip(p, p[1:])) for p in paths]
    assert dict(usage) == weight and len(weight) == 4
    assert left["d"] == len(paths) == 2
    assert prefix["d"] == max(scores) == 2 and ties["d"] == 2
    return {"passed": True, "paths": 2, "edges": 4, "score": 2, "ties": 2}

def check(root, focal):
    names = ["works-reviewed.json", "mainpaths-reviewed.json", "edges-reviewed.json", "coverage.json"]
    data = [json.loads((root / n).read_text(encoding="utf-8")) for n in names]; works, result, saved_edges, coverage = data
    hashes = {n: hashlib.sha256((root / n).read_bytes()).hexdigest() for n in names}
    records = {wid(w["id"]): w for w in works}; assert len(records) == len(works), "Duplicate work IDs"
    focal = wid(focal); assert focal in records, "Missing focal work"
    universe, notes = set(records), C.Counter(); graph = {n: set() for n in universe}
    for u, record in records.items():
        refs = record.get("referenced_works")
        state = "missing" if "referenced_works" not in record else ("null" if refs is None else ("empty" if not refs else "nonempty")); notes[state] += 1
        refs = [wid(v) for v in (refs or [])]; notes["duplicate_reference_entries"] += len(refs) - len(set(refs)); notes["self_links"] += int(u in refs)
        graph[u] = {v for v in refs if v in universe and v != u}
    reachable, stack = {focal}, [focal]
    while stack:
        for v in graph[stack.pop()]:
            if v not in reachable: reachable.add(v); stack.append(v)
    ancestry = {u: graph[u] & reachable for u in reachable}; edges = {(u, v) for u in reachable for v in ancestry[u]}; all_edges = {(u, v) for u in universe for v in graph[u]}
    saved = [pair(e) for e in saved_edges]; assert len(saved) == len(set(saved)), "Duplicate saved citation edges"
    assert set(saved) in (edges, all_edges), "Saved citation-edge mismatch"
    groups = {str(k): frozenset(wid(v) for v in vs) for k, vs in result["components"].items()}; memberships = list(groups.values())
    assert len(set(memberships)) == len(memberships), "Repeated SCC membership"
    assert set(memberships) == set(scc(reachable, ancestry)), "SCC mismatch"
    flat = [v for group in memberships for v in group]; assert len(flat) == len(set(flat)) and set(flat) == reachable, "SCC coverage"
    owner = {v: k for k, group in groups.items() for v in group}; target = owner[focal]
    assert str(result["focal_component"]) == target, "Wrong focal component"
    dag, underlying = {k: set() for k in groups}, C.defaultdict(set)
    for citing, cited in edges:
        u, v = owner[cited], owner[citing]
        if u != v: dag[u].add(v); underlying[u, v].add((cited, citing))
    sources, left, right, weight, prefix, suffix, ties = metrics(dag, target); actual = {}
    for edge in result["edges"]:
        uv = str(edge["source"]), str(edge["target"]); assert uv not in actual, "Duplicate condensation edge"; actual[uv] = edge
    assert set(actual) == set(weight), "Condensation edges differ"
    for (u, v), expected in weight.items():
        edge = actual[u, v]; assert type(edge["spc"]) is int and edge["spc"] == expected, "SPC"
        assert edge["left_paths"] == left[u], "Left path count"; assert edge["right_paths"] == right[v], "Right path count"
        observed = [pair(e) for e in edge["underlying_cited_to_citing_edges"]]; assert len(observed) == len(set(observed)), "Duplicate underlying edge"
        assert set(observed) == underlying[u, v], "Underlying edges differ"
    assert result["source_to_focal_path_count"] == left[target], "Path total"
    def path_score(route):
        path = [str(v) for v in route["components"]]; assert path and path[0] in sources and path[-1] == target, "Endpoints"
        assert len(path) == len(set(path)), "Repeated component"; sequence = list(zip(path, path[1:])); assert all(e in weight for e in sequence), "Invalid path edge"
        score = sum(weight[e] for e in sequence); assert type(route["score"]) is int and route["score"] == score, "Score"
        return tuple(path), sequence, score
    global_route = result["global_path"]; _, _, score = path_score(global_route); assert score == prefix[target], "Global path is suboptimal"
    assert global_route["tied_optimal_paths"] == ties[target], "Optimal ties"
    seen_paths, seed_count = set(), 0
    for route in result["key_routes"]:
        path, sequence, score = path_score(route); assert path not in seen_paths, "Duplicate key-route path"; seen_paths.add(path)
        seeds = route["seed_edges"] if "seed_edges" in route else [route["seed"]]; assert seeds, "Key route has no seed"
        normalized = [(str(u), str(v)) for u, v in seeds]; assert len(normalized) == len(set(normalized)), "Duplicate route seeds"
        for u, v in normalized:
            assert (u, v) in sequence, "Key-route path omits its seed"; assert score == prefix[u] + weight[u, v] + suffix[v], "Key optimum"; seed_count += 1
    return {"passed": True, "input_sha256": hashes, "fixture": fixture(), "recomputed": {"works": len(universe), "reachable": len(reachable), "citation_edges": len(edges), "components": len(groups), "condensation_edges": len(weight), "sources": len(sources), "path_count": left[target], "global_score": prefix[target], "optimal_ties": ties[target], "key_routes": len(seen_paths), "key_route_seeds": seed_count, "reference_list_states": dict(notes)}, "raw_edge_scope": "ancestry" if set(saved) == edges else "universe", "coverage_metadata_parsed": True, "failures": []}

if __name__ == "__main__":
    root = pathlib.Path(sys.argv[1])
    try:
        focal = sys.argv[sys.argv.index("--focal-id") + 1]; receipt = check(root, focal)
    except Exception as error: receipt = {"passed": False, "failures": [str(error)], "exception": traceback.format_exc()}
    output = root / "independent-check-result.json"; output.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8"); print(json.dumps(receipt, indent=2)); sys.exit(0 if receipt["passed"] else 1)
