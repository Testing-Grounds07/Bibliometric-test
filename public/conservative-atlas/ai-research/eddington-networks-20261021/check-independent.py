"""Independent all-pairs network verifier. Python standard library only.

The supplied check manifest declares the expected study design; graph outputs do
not choose their own expected universe. See checker-readme.txt for its schema.
"""
import argparse
from collections import Counter, defaultdict
import hashlib
import itertools
import json
import math
from pathlib import Path
import re
import sys

VERSION = "independent-all-pairs-v1"
OA = re.compile(r"^https://openalex\.org/W[1-9][0-9]*$")


def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def require(condition, message):
    if not condition:
        raise AssertionError(message)


def close(actual, expected, message):
    require(isinstance(actual, (int, float)) and not isinstance(actual, bool),
            message + ": not numerical")
    require(math.isfinite(actual), message + ": nonfinite")
    require(math.isclose(actual, expected, rel_tol=1e-10, abs_tol=1e-12),
            f"{message}: actual={actual!r}, expected={expected!r}")


def incidence(records, valid_id=OA.fullmatch):
    result = {}
    audit = Counter()
    for row in records:
        ident = row["id"]
        require(ident not in result, f"duplicate canonical source identity {ident}")
        refs = row.get("references", row.get("referenced_works"))
        if refs is None:
            audit["missing_reference_lists"] += 1
            refs = []
        else:
            require(isinstance(refs, list), f"malformed references for {ident}")
            if not refs:
                audit["empty_reference_lists"] += 1
        retained = set()
        for ref in refs:
            if not isinstance(ref, str) or not valid_id(ref):
                audit["invalid_reference_items"] += 1
            elif ref == ident:
                audit["self_reference_items_excluded"] += 1
            elif ref in retained:
                audit["duplicate_reference_items_excluded"] += 1
            else:
                retained.add(ref)
        result[ident] = retained
    return result, dict(audit)


def expected_graph(refsets, source_ids, method, normalization, min_occurrence, min_support):
    require(len(source_ids) == len(set(source_ids)), "duplicate expected source ID")
    require(set(source_ids) <= set(refsets), "expected source ID absent from input")
    selected = {ident: refsets[ident] for ident in source_ids}
    if method == "bibliographic_coupling":
        denominators = {ident: len(refs) for ident, refs in selected.items()}
        support_sets = selected
    elif method == "co_citation":
        all_references = set().union(*selected.values()) if selected else set()
        # Intentionally build sets independently for each reference, then test
        # every node pair. This is not a production postings/pair-accumulation loop.
        citing = {ref: {src for src, refs in selected.items() if ref in refs}
                  for ref in all_references}
        denominators = {ref: len(citers) for ref, citers in citing.items()
                        if len(citers) >= min_occurrence}
        support_sets = {ref: citing[ref] for ref in denominators}
    else:
        raise AssertionError(f"unsupported expected method {method!r}")
    edges = {}
    tested = 0
    for a, b in itertools.combinations(sorted(denominators), 2):
        tested += 1
        evidence = support_sets[a] & support_sets[b]
        support = len(evidence)
        if support < min_support or not support:
            continue
        da, db = denominators[a], denominators[b]
        if normalization in ("raw", "none", "full"):
            weight = float(support)
        elif normalization == "cosine":
            require(da > 0 and db > 0, "nonpositive cosine denominator")
            weight = support / math.sqrt(da * db)
        elif normalization in ("association_strength", "unscaled_association_strength", "association_strength_unscaled"):
            require(da > 0 and db > 0, "nonpositive association denominator")
            weight = support / (da * db)
        else:
            raise AssertionError(f"unsupported normalization {normalization!r}")
        edges[(a, b)] = (support, weight, evidence)
    adjacent = set(itertools.chain.from_iterable(edges))
    return denominators, edges, set(denominators) - adjacent, tested


def weighted_modularity(nodes, edges, membership, resolution=1.0):
    require(set(membership) == set(nodes), "partition does not cover exact node universe")
    strength = Counter()
    internal = Counter()
    total = math.fsum(edge[1] for edge in edges.values())
    require(total > 0, "modularity undefined for zero total edge weight")
    for (a, b), (_, weight, _) in edges.items():
        strength[a] += weight
        strength[b] += weight
        if membership[a] == membership[b]:
            internal[membership[a]] += weight
    community_strength = Counter()
    for node in nodes:
        community_strength[membership[node]] += strength[node]
    communities = set(membership.values())
    quality = math.fsum(internal[c] / total - resolution *
                        (community_strength[c] / (2 * total)) ** 2
                        for c in communities)
    return quality, {"total_unordered_edge_weight": total,
                     "communities_including_isolates": len(communities),
                     "resolution": resolution}


def fixture():
    records = [{"id": "A", "references": ["x", "y", "y", "A"]},
               {"id": "B", "references": ["x", "z"]},
               {"id": "C", "references": ["x", "y", "z"]},
               {"id": "D", "references": []},
               {"id": "E", "references": None}]
    refs, audit = incidence(records, lambda value: True)
    require(audit == {"duplicate_reference_items_excluded": 1,
                      "self_reference_items_excluded": 1,
                      "empty_reference_lists": 1, "missing_reference_lists": 1},
            "R1 fixture audit mismatch")
    nodes, edges, isolates, pairs = expected_graph(refs, list(refs),
        "bibliographic_coupling", "cosine", 1, 1)
    expected = {("A", "B"): (1, .5), ("A", "C"): (2, 2 / math.sqrt(6)),
                ("B", "C"): (2, 2 / math.sqrt(6))}
    require(set(edges) == set(expected), "R1 coupling edge mismatch")
    for key, (support, weight) in expected.items():
        require(edges[key][0] == support, "R1 coupling support mismatch")
        close(edges[key][1], weight, "R1 coupling weight")
    require(isolates == {"D", "E"} and pairs == 10, "R1 coupling isolates/pairs")
    cn, ce, ci, cp = expected_graph(refs, list(refs), "co_citation",
        "association_strength", 1, 1)
    require(cn == {"x": 3, "y": 2, "z": 2}, "R1 co-citation occurrence")
    for key, support, weight in [(('x', 'y'), 2, 1 / 3),
                                 (('x', 'z'), 2, 1 / 3),
                                 (('y', 'z'), 1, 1 / 4)]:
        require(ce[key][0] == support, "R1 co-citation support")
        close(ce[key][1], weight, "R1 co-citation weight")
    require(not ci and cp == 3, "R1 co-citation isolates/pairs")
    # Two disconnected unit edges: partition each pair separately => Q=1/2.
    # Isolate's partition label cannot change this value.
    mn = {node: 0 for node in "abcde"}
    me = {('a', 'b'): (1, 1., set()), ('c', 'd'): (1, 1., set())}
    qm, _ = weighted_modularity(mn, me, dict(zip("abcde", [0, 0, 1, 1, 2])))
    close(qm, .5, "analytic weighted modularity fixture")
    return {"status": "passed", "coupling_potential_pairs": pairs,
            "cocitation_potential_pairs": cp, "analytic_modularity": qm,
            "scope": "R1 set and normalization fixture; explicit self and duplicate exclusion; isolate-aware modularity fixture"}


def check_graph(graph, expected):
    nodes, expected_edges, expected_isolates, pairs = expected
    raw_nodes = graph["nodes"]
    require(all(isinstance(n, dict) for n in raw_nodes), "nodes must be objects")
    actual_nodes = {node["id"]: node for node in raw_nodes}
    require(len(actual_nodes) == len(raw_nodes), "duplicate graph nodes")
    require(set(actual_nodes) == set(nodes), "exact graph node universe differs")
    for ident, denominator in nodes.items():
        close(actual_nodes[ident]["denominator"], denominator,
              f"node denominator {ident}")
    actual_edges = {}
    for edge in graph["edges"]:
        a, b = edge["source"], edge["target"]
        require(a != b, "self-edge in graph")
        key = tuple(sorted((a, b)))
        require(key not in actual_edges, f"duplicate graph edge {key}")
        require(a in nodes and b in nodes, "edge endpoint absent from node universe")
        actual_edges[key] = edge
    require(set(actual_edges) == set(expected_edges),
            f"edge universe differs: missing={len(set(expected_edges)-set(actual_edges))}, "
            f"extra={len(set(actual_edges)-set(expected_edges))}")
    for key, (support, weight, evidence) in expected_edges.items():
        edge = actual_edges[key]
        require(edge["raw_support"] == support, f"raw support mismatch {key}")
        close(edge["weight"], weight, f"normalized weight {key}")
        ev = edge["evidence"]
        require(isinstance(ev, list) and len(ev) == len(set(ev)),
                f"evidence duplicate or malformed {key}")
        require(set(ev) == evidence, f"supporting evidence differs {key}")
    actual_isolates = graph["isolates"]
    if isinstance(actual_isolates, list) and actual_isolates and isinstance(actual_isolates[0], dict):
        actual_isolates = [x["id"] for x in actual_isolates]
    require(isinstance(actual_isolates, list), "isolates must be list of IDs")
    require(len(actual_isolates) == len(set(actual_isolates)), "duplicate isolate IDs")
    require(set(actual_isolates) == expected_isolates, "isolates differ")
    return {"nodes": len(nodes), "edges": len(expected_edges),
            "isolates": len(expected_isolates), "all_potential_pairs_tested": pairs}


def get_path(value, field_path):
    for part in field_path.split("."):
        value = value[int(part)] if isinstance(value, list) else value[part]
    return value


def full_id(value):
    require(isinstance(value, str) and re.fullmatch(r"W[1-9][0-9]*", value),
            f"invalid declared short OpenAlex ID {value!r}")
    return "https://openalex.org/" + value


def expand_graph_ids(graph):
    # This is only a reversible serialization change, not identity resolution.
    graph = dict(graph)
    graph["nodes"] = [{**node, "id": full_id(node["id"])} for node in graph["nodes"]]
    graph["edges"] = [{**edge, "source": full_id(edge["source"]),
                       "target": full_id(edge["target"]),
                       "evidence": [full_id(x) for x in edge["evidence"]]}
                      for edge in graph["edges"]]
    graph["isolates"] = [full_id(x) for x in graph["isolates"]]
    return graph


def partition_map(value, node_order=None):
    if isinstance(value, dict):
        return value
    require(isinstance(value, list), "partition must be list or mapping")
    if all(isinstance(row, dict) for row in value):
        return {row["id"]: row.get("community", row.get("cluster")) for row in value}
    require(node_order is not None and len(value) == len(node_order),
            "membership list needs explicit node order")
    return dict(zip(node_order, value))


def check_variant(base, entry, refs):
    graph_path = base / entry["graph"]
    graph = load(graph_path)
    if entry.get("graph_id_encoding") == "openalex_short":
        graph = expand_graph_ids(graph)
    if "expected_spec" in entry:
        require(graph["spec"] == entry["expected_spec"], "graph specification differs from frozen protocol")
    require(graph.get("directed") is False, "expected undirected graph")
    ids = entry["source_ids"]
    expected = expected_graph(refs, ids, entry["method"], entry["normalization"],
        entry.get("min_occurrence", 1), entry.get("min_support", 1))
    result = {"name": entry["name"], "status": "passed",
              "graph_sha256": sha(graph_path), **check_graph(graph, expected)}
    result["method"] = entry["method"]
    result["source_count"] = len(ids)
    result["normalization"] = entry["normalization"]
    if "analysis" in entry:
        analysis_path = base / entry["analysis"]
        analysis = load(analysis_path)
        result["analysis_sha256"] = sha(analysis_path)
        checks = []
        for part in entry.get("partitions", []):
            raw = get_path(analysis, part["membership_path"])
            node_order = (get_path(analysis, part["node_order_path"])
                          if "node_order_path" in part else None)
            membership = partition_map(raw, node_order)
            if entry.get("graph_id_encoding") == "openalex_short":
                membership = {full_id(ident): label for ident, label in membership.items()}
            score, metadata = weighted_modularity(expected[0], expected[1],
                membership, part.get("resolution", 1.0))
            declared = []
            for quality in part.get("reported_qualities", []):
                actual = get_path(analysis, quality["path"])
                # Backend names and conventions are declared independently.
                factor = quality.get("factor", 1.0)
                close(actual, score * factor, f"{quality['backend']} modularity")
                declared.append({"backend": quality["backend"],
                                 "reported_value": actual,
                                 "factor_relative_to_normalized_Q": factor})
            checks.append({"membership_path": part["membership_path"],
                           "independent_normalized_Q": score,
                           "reported_qualities_checked": declared, **metadata})
        result["weighted_modularity_checks"] = checks
        if not checks:
            result["modularity_status"] = "not_assessed_no_partition_contract"
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--fixture-only", action="store_true")
    args = parser.parse_args()
    report = {"checker": VERSION, "dependencies": "Python standard library only",
              "fixture": fixture(), "scope_limits": [
                "Does not certify OpenAlex identities, source completeness, semantic themes, optimizer optimality, or interpretation.",
                "Every potential node pair is checked for each declared graph; no sampling.",
                "Partition quality is recomputed only for explicitly declared memberships and backend quality paths."]}
    try:
        if not args.fixture_only:
            require(args.manifest is not None, "--manifest required")
            manifest = load(args.manifest)
            base = args.manifest.parent
            source = base / manifest["source"]
            require(sha(source) == manifest["source_sha256"], "frozen source hash mismatch")
            if "protocol" in manifest:
                require(sha(base / manifest["protocol"]) == manifest["protocol_sha256"],
                        "protocol hash mismatch")
            raw = load(source)
            records = raw.get("works", raw.get("records")) if isinstance(raw, dict) else raw
            refs, audit = incidence(records)
            report.update({"manifest_sha256": sha(args.manifest),
                           "source_sha256": sha(source), "source_records": len(refs),
                           "source_reference_preprocessing": audit,
                           "variants": []})
            for entry in manifest["variants"]:
                try:
                    report["variants"].append(check_variant(base, entry, refs))
                except Exception as error:
                    report["variants"].append({"name": entry["name"], "status": "failed",
                                               "error": str(error)})
            require(all(x["status"] == "passed" for x in report["variants"]),
                    "one or more variant checks failed")
        report["status"] = "passed"
    except Exception as error:
        report.update({"status": "failed", "error": str(error)})
    text = json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    if args.out:
        args.out.write_text(text, encoding="utf-8")
    print(text)
    return 0 if report["status"] == "passed" else 1


if __name__ == "__main__":
    sys.exit(main())
