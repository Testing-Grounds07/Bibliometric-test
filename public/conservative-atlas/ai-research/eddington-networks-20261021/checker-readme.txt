Independent numerical checker
============================
Author: separately delegated numerical-checker agent; authored from the R1
mathematical contract and the study lead's explicit design packet. It does not
import production bnr.networks, NetworkX, igraph, Leiden, NumPy, or SciPy.

Invocation using the study's tested Python interpreter:
  python check-independent.py --fixture-only
  python check-independent.py --manifest check-manifest.json --out independent-check-result.json

The checker uses the standard library. It checks every potential unordered node
pair via direct set intersection, exact complete edge and eligible-node universes,
denominators, all evidence IDs, support, normalized weight, isolates, and (where
declared) independently recomputed normalized weighted modularity. A partition's
score does not establish optimizer optimality or meaningful thematic labels.

R1 fixture: A:{x,y}, B:{x,z}, C:{x,y,z}, D:[], E:null. Duplicate y and an explicit
A->A self reference are added to verify their removal. Coupling supports 1,2,2;
cosine .5,2/sqrt(6),2/sqrt(6). Co-citation occurrences 3,2,2; supports 2,2,1;
unscaled association strengths 1/3,1/3,1/4. A second fixture gives Q=.5 for two
disconnected unit edges partitioned separately plus an isolate.

Input canonical source rows use id and references (or full-source referenced_works).
References must be exact valid https://openalex.org/Wdigits IDs. Distinct valid
references exclude work self-references before all denominators and overlaps.
Missing and empty lists are audited distinctly, with unknown real coverage.

Manifest paths are relative to the manifest, including absolute paths where useful:
{
 "source":"../eddington-lineage-20261021/snapshot/works-reviewed.json",
 "source_sha256":"...",
 "protocol":"protocol.json", "protocol_sha256":"...",
 "variants":[{
   "name":"cocitation-primary", "graph":"results/cocitation-primary/graph.json",
   "method":"co_citation", "source_ids":["https://openalex.org/W..."],
   "normalization":"association_strength", "min_occurrence":2,"min_support":2,
   "analysis":"results/cocitation-primary/analysis.json",
   "partitions":[{
      "membership_path":"primary.membership",
      "resolution":1,
      "reported_qualities":[
       {"path":"primary.normalized_modularity","backend":"igraph","factor":1},
       {"path":"primary.raw_quality","backend":"leiden_modularity","factor":1}
      ]
   }]
 }]
}

Method names: co_citation and bibliographic_coupling. Normalizations: raw, cosine,
association_strength. Coupling keeps all specified source nodes, including empty
and missing lists and post-filter isolates. Co-citation keeps all reference nodes
meeting min_occurrence, including post-edge-threshold isolates. Occurrences use
the full stated citing-source universe, not displayed graph degrees.

Expected graph schema: nodes:[{id,denominator}], edges:[{source,target,raw_support,
weight,evidence:[IDs]}], isolates:[IDs]. Extra graph fields are retained but do not
change expected mathematics. Analysis memberships may map node ID->label, list
objects {id,community}, or an aligned label list with explicit node_order_path.

Independent normalized modularity at resolution gamma:
 Q = sum_c [ internal unordered weight_c / m
             - gamma*(sum node strengths_c/(2*m))^2 ]
where m is total unordered edge weight. Retain isolates in exact membership.
For each backend-reported quality path the manifest must explicitly state its
backend name and factor relative to Q; no silent conversion of a raw score.

This checker cannot certify literature/identity correctness, complete source
coverage, source-record acquisition fidelity, causal influence, thematic meaning,
or Leiden global optimality. A graph's construction check and its partition quality
check are distinct. A prospective check becomes executed only after the result
file records the hashes and a passing/failing outcome for the actual artifacts.

Executed study scope, 2026-10-21
--------------------------------
Read: installed SKILL.md, core/workflow.md, research/R1-core-methods.md;
prior frozen works-reviewed.json and printed-reference-crosswalk.json header;
new protocol.json, source-inputs.json header, primary graph.json and analysis.json.
No production bnr.networks or network-construction/partition implementation was
read or imported. The selected source boundary is independently reconstructed
from the prior frozen focal record's 44 distinct reviewed references.

The application serializes OpenAlex IDs in reversible short Wdigits form. The
manifest explicitly declares this encoding; the checker expands graph endpoints,
evidence, nodes, isolates, and membership keys to full OpenAlex URLs. This is not
an identity merge or metadata lookup. Actual analysis paths are runs.N.membership
and runs.N.backend_quality for N=0..4, at normalized modularity gamma=1. Reported
quality is labeled leidenalg.ModularityVertexPartition; no igraph score was
present or claimed checked. Expected graph spec must equal frozen protocol spec.

Actual primary all-pairs checks passed:
 co_primary: sources44, nodes109, edges334, isolates20, potential pairs5886.
 coupling_primary: sources45, nodes45, edges89, isolates10, potential pairs990.
All10 partition modularity scores independently reproduced within stated tolerance.
R1 and analytical modularity fixtures passed. The retained whole-source incidence
audit observed1562 rows,554 empty lists,3 self-reference items excluded. Broad and
other sensitivity variants were not independently reconstructed by this checker.
Full numerical outputs, artifact hashes, and exact scope are in
independent-check-result.json. prepare-check-manifest.py preserves the boundary
derivation and hash-binding procedure. A fresh review remains separate.
