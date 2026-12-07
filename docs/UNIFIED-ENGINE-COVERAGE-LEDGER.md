# Unified engine coverage ledger

This is the backend implementation and compatibility handoff for release 0.5.0.
The [official inventory](OFFICIAL-CAPABILITY-INVENTORY.md) stays at approved version
1.1. Its historical availability statements are the pre-upgrade baseline, not
the availability of these new common-engine routes. The frozen
[baseline](UNIFIED-ENGINE-BASELINE.json) has not been overwritten.

There are **51 tracking entries**: 37 historical registry entries, two registered
extensions, six existing structural/layer families and six additional workflows.
They are not 51 independent bibliometric methods. The ten user-goal families,
construction/model/objective/search/check distinctions and temporal overlays are
exposed by the common catalog. Every implementation below is callable through
explicit plans locally and through the protected project runner. Optional model,
graph and container dependencies remain explicit install profiles. Scientific
assurance and independent expert appraisal remain `not_assessed`.

## Historical entries: retained core definition and incorporated native route

`native:X` means `stage=native`, `profile=bibliomap_native_v1`, `operation=X`.
The exact parameter schema and cross-field conditions come from `engine-catalog`.
These are separate named profiles where mathematics or default policies differ;
unification gives both clients the same choices without silently changing either
definition. Tests below name `tests/test_NAME.py` within the engine repository.

| Entry | Core entrypoint | Added shared native routes | Option/compatibility disposition | Local definition/branch evidence |
| --- | --- | --- | --- | --- |
| `retrieval_identity` | `build-corpus` | `preparation` | Reviewed work identities, exact physical observations and conservative/balanced/inclusive preparation; no automatic entity truth | identity_crosswalk/native_engine |
| `co_citation_pairwise` | `construct-network:co_citation` | `network`, `general-network` | Core full/raw/cosine/association; native support construction and separate full/fractional/raw/association/cosine/Jaccard profile | core/native_engine |
| `bibliographic_coupling_pairwise` | `construct-network:bibliographic_coupling` | `network`, `general-network` | Source-paper universe; distinct shared references; native sourceMembers and same separate counting/normalization profiles | core/native_engine |
| `direct_citation_history` | `construct-network:direct_citation` | `history` | Directed citing-to-cited topology and native chronological/transitive-reduced history remain separate outputs | core/network_extensions |
| `higher_order_projection` | `construct-network:higher_order_pair_projection` | `bundles`, `order` | Exact retained bundles, fixed order or all orders with cap; no implicit expansion beyond bound source incidence | hypergraph/native_engine |
| `leiden_pairwise` | `run-analysis:leiden` | `clustering` | CPM/modularity named core objectives; native CPM scales with its historical mean-weight rule | core/hypergraph |
| `infomap_pairwise` | `run-analysis:infomap` | `clustering` | Pairwise flow objective; directed/undirected applicability, markov time, positive seeds, trials and two-level contract | hypergraph/native_engine |
| `hypergraph_incidence_leiden` | `run-analysis:incidence_bipartite/leiden` | `clustering` | Source-event incidence, normalized weights and bipartite CPM; no projected-pair substitution | hypergraph/native_engine |
| `hypergraph_incidence_infomap` | `run-analysis:incidence_bipartite/infomap` | `clustering` | Weighted bipartite flow on actual incidence; original native normalization is separately named | hypergraph/native_engine |
| `hypergraph_evidence` | `construct-network:co_citation_hypergraph/coupling_hypergraph` | `network`, `bundles`, `clustering` | Actual co-citation/coupling incidence retains group sizes, multiplicities, isolates and source roles | hypergraph/native_engine |
| `direct_hypergraph_modularity` | `run-analysis:direct_hypergraph_Q` | `clustering` | Majority/linear/quadratic/strict rewards; core greedy and native local/group/annealing searches have distinct contracts | hypergraph/native_engine |
| `nested_sbm` | `run-analysis:nested_sbm` | `clustering` | Pinned graph-tool Docker; nested/classic native variants, hierarchy selection and owned process/container limits | native_engine/container_ownership |
| `trial_spectral` | `run-analysis:experimental_trial/spectral` | `hypergraph-trial` | Core connected-node spectral profile versus original normalized-Laplacian family; k/seed and isolate policies explicit | hypergraph_trials/native_engine |
| `trial_aon` | `run-analysis:experimental_trial/aon_profile_surrogate` | `hypergraph-trial` | Core fractional-profile surrogate and original AON family remain separate; k/starts/seed, no full DCHSBM claim | hypergraph_trials/native_engine |
| `trial_balanced_cut` | `run-analysis:experimental_trial/balanced_cut` | `hypergraph-trial` | Core local cut and original family; balance, starts/pass limits; supplied initial membership has unverified origin | hypergraph_trials/native_engine |
| `trial_local` | `run-analysis:experimental_trial/local_diffusion` | `hypergraph-trial` | Local seed/restart diffusion; unassigned context retained; no complete-partition claim | hypergraph_trials/native_engine |
| `trial_categorical` | `run-analysis:experimental_trial/categorical_alignment` | `hypergraph-trial` | Explicit category evidence or native recorded-period categories; objective and starts retained | hypergraph_trials/native_engine |
| `auto_cpm` | `diagnostics:historical_settings/historical_auto_cpm_v3` | `clustering` | Named historical Auto CPM scan, fixed candidate/seed/trial policies; settings assistance within applicable analyses | historical_settings/native_engine |
| `method_settings_search` | `diagnostics:historical_settings/historical_method_settings_v3` | `scan` | Explicit compatible objective/scale scans; no score comparison across unrelated objectives or automatic winner | historical_settings/native_engine |
| `evidence_resampling` | `diagnostics:incidence_resampling` | `reliability` | Evidence/source units, samples/seeds and conditional coverage; not corpus confidence intervals | reliability/native_engine |
| `optimization_variability` | `diagnostics:settings_scan` | `optimization-variability` | Repeated optimization on fixed evidence, distinct from changing records/construction | reliability/native_engine |
| `construction_sensitivity` | `diagnostics:construction_sensitivity` | `sensitivity`, `construction-comparison`, `coupling-scan` | Threshold/normalization/source-construction comparisons and native coupling scans; exact lineage retained | core/reliability/native_engine |
| `margin_preserving_null` | `diagnostics:switch_null` | `incidence-null` | Margin-preserving binary incidence swaps with attempts/seed/samples; mixing/uniformity unassessed | reliability/native_engine |
| `stratified_overlap_validation` | `diagnostics:overlap_test` | `validation` | Stratified overlap null and declared full testing family; node/edge universe preserved | reliability/native_engine |
| `disparity_backbone` | `diagnostics:disparity_mask` | `backbone` | Disparity alpha and directed/weighted requirements; display mask is not changed scientific evidence | reliability/native_engine |
| `roles_and_centrality` | `run-analysis:leiden + diagnostics:structural_metrics` | `roles`, `scientific-roles` | Partition-dependent module roles plus strength/degree, k-core, path, spectral, PageRank and constraint contracts | network_extensions/native_engine |
| `role_rank_sensitivity` | `diagnostics:rank_sensitivity` | `role-sensitivity` | Bound selected graph/partition and resampling settings; rank changes qualified by eligible node population | reliability/native_engine |
| `literal_term_network` | `construct-network:literal_terms` | `semantic-network` | Core literal phrase semantics and original native token/cached-abstract profile remain named separately | metadata/native_engine |
| `classifier_topic_network` | `construct-network:classifier_topics` | `semantic-network` | Recorded classifier topic scores, thresholds/vocabulary; score products are heuristic weights | metadata/native_engine |
| `minilm_source_similarity` | `text-model:encode + construct-network:semantic_similarity` | `keywords`, `semantic-network` | Actual pinned MiniLM and exact text identity; original int8 cache conversion declared as lossy, never silently float parity | metadata + actual model receipts |
| `semantic_comparison_and_sensitivity` | `diagnostics:partition_compare/construction_sensitivity` | `semantic-comparison`, `semantic-sensitivity` | Same-kind partition comparisons; explicit source/reference crosswalk for different work universes; no cross-universe ARI | identity_crosswalk/native_engine |
| `collaboration_and_ego` | `construct-network:collaboration + diagnostics:ego` | `collaboration-network`, `collaboration-sensitivity` | Core actor/ego; native author/institution/country, recorded-parent ancestry and audited merge/split scenarios | metadata/native_engine |
| `publication_windows` | `temporal:publication_windows` | `temporal`, `temporal-series` | Independent/cohort windows, fixed/changing universes and actual source-population inheritance; not historical snapshots | temporal/native_engine |
| `publication_activity_bursts` | `temporal:bursts` | `publication-bursts` | Recorded terms/topics/references, states/penalty/exposure/window policies; no inferred attention/significance | temporal/native_engine |
| `keyword_headings` | `text-model:headings` | `keywords`, `theme-headings` | Core heading profile plus native KeyBERT and standalone deterministic sibling-source-contrast-1 aggregation | headings + actual cached/model receipts |
| `qwen_description` | `text-model:describe` | `description` | Core clean prompt and original native completion ChatML profile, grounded packet, explicit selected keyword cache; provisional | headings + actual model receipts |
| `provenance_and_validation_dimensions` | `validate/review/report/export` | `scientific-manifest` | Exact manifests, reviews/reports/export and native scientific manifest; old reviews never become new expert approval | foundation/engine/plans/study_archive |

## Extensions and additional existing families (eight entries)

| Entry | Common route | Options and evidence |
| --- | --- | --- |
| Motif null evaluation | `diagnostics:motif_evaluation` | Complete induced-triad family, exact tiny enumeration or declared degree-preserving swaps; mixing qualified; `network_evaluation` oracle fixtures |
| Temporal link evaluation | `diagnostics:temporal_link_evaluation` | Exact compatible frozen observations, reviewed availability, training-only ranks; no retrospective forecast claim; `network_evaluation` fixtures |
| Raw rich club | `diagnostics:structural_metrics` | Explicit degree thresholds and raw density; no null enrichment; `network_extensions` |
| Custom core/periphery | `diagnostics:core_periphery` | Exhaustive versus seeded search, topology/objective bounds; `network_extensions` |
| Triad census | `diagnostics:triad_census` | Directed/undirected binary topology, complete family and work limit; `network_extensions` |
| Link scores | `diagnostics:link_scores` | Candidate policies, common neighbors/Jaccard/Adamic-Adar; nonprobabilistic; `network_extensions` |
| Shared-node multiplex | `run_analysis:shared_node_multiplex` | Exact identities, layer weights/resolutions/seeds, configured real text conversion; `network_extensions` and project method contract fixtures |
| Node-slice temporal Leiden | `run_analysis:temporal_slices` | Explicit slices, interslice coupling, fixed identities and observed chronology; `network_extensions` and project method contracts |

## Six added bibliometric workflows

| Entry | Common route/profile | Options and evidence |
| --- | --- | --- |
| Descriptive/performance | `bibliometrics:descriptive / descriptive_observed_works_v1` | Full/fractional year/author/institution/country/venue attribution; explicit country policy and recorded citations; R13 |
| Forward/backward tracing | `bibliometrics:citation_trace / citation_trace_bounded_v1`; configured `snapshot_walk` discovery | Seeds/direction/depth/filters/caps, sealed continuation, physical observation union only for acquisition; R13/R15, snapshot_walk, protected walk fixture |
| RPYS | `bibliometrics:rpys / rpys_centered5_distinct_source_reference_v1` | Distinct source/reference incidence, explicit reference-year evidence, centered five-year median and missingness; R13 independent tiny oracles |
| Main path | `bibliometrics:main_path / main_path_dag_traversal_v1` | DAG SPC/SPLC/SPNP/NPPC, greedy/global paths/ties/limits; cycles reject; R13 counter/tie oracle repairs |
| Thematic mapping | `bibliometrics:thematic_map / thematic_callon_equivalence_unordered_v1` | Exact co-word graph and partition, symmetric equivalence, centrality/density/median quadrants; R13 |
| Thematic evolution | `bibliometrics:thematic_evolution / thematic_evolution_inclusion_legacy_v1` | Explicit adjacent periods/partitions/vocabulary, inclusion/Jaccard overlap and thresholds; no causal lineage; R13 |

All six are exercised in the 17-step local and protected-project two-period
fixture (`examples/bibliometric-plan.json`). None relies on a new interface.

## Cross-cutting branch reconciliation

| Concern | Released disposition |
| --- | --- |
| Construction | Core and native full/fractional normalization remain distinct profiles. Native general pair-mass graphs reject support-incidence/resampling operations whose estimand would change. Explicit native-to-core adapters preserve pairwise or whole incidence and exact eligible work universes. |
| Score/search | CPM/modularity/flow/direct-Q/SBM and five trials are choices within compatible models. Strict schemas reject unused fields. Original Auto CPM fixed seeds/trials and warm-start origin limits are retained. No Cartesian product is implied. |
| Metadata and interpretation | Separate cited-reference text can be derived as an explicit corpus and bound to native KeyBERT. It never becomes citing source evidence. Native headings consume `native_cache_job` from keywords; descriptions consume `native_themes_job` from keywords. Core/source text models retain their own definitions. |
| Checks and drill | Strict/expanded anchors/order/cap, foundations/broader grouping, and all eight named checks (seed, threshold, article-only, reference-ablation, text-neighbours, compare, edge-audit, rank-cutoff) are callable. Seven checks execute in the extension fixture; text-neighbours uses the real frozen KeyBERT cache in the cached-theme receipt. |
| Evidence | Snapshot search/freeze/walk preserves full physical observations, scopes and bounded continuation. Unsupported live-provider traversal is explicit. Missing references are unknown, not empty lists. |
| Research | Existing configured source import/extraction/appraisal/synthesis/reviewer pipeline shares protected storage and exact result bindings. Unified graph/analysis attachments select a step/layer/run and reject unrelated checks or unsupported actor/feature descriptions. |
| Lifecycle | Explicit inputs, fresh attempts, immutable IDs, subscriber cancellation, process/container ownership, leases, fenced publication, retry lineage, upload retention and current authorization are tested. A solver restart is not advertised as a numerical checkpoint. |
| Transfer | Indexed exact ZIP export/import, original protocol and import history, transitive closure, preserved failed attempts, parent continuation, checksums/bounds/path safety, typed binary pages and cold retained reads are tested. |
| Install | Standalone bundled runtime and an explicit shared `engine_root` are supported. Native npm lock, optional Docker/model assets, wheel/source/skill packages, clean external execution and installed-skill checks are recorded in release results. |

## Acceptance evidence and scope

See [release results](UNIFIED-ENGINE-RELEASE-RESULTS.md) for final regression,
package/installation, resource benchmark, actual model and matched recovery
receipts. The full local definition/branch suites plus the common protected
dispatch/worker and explicit representative profile plans establish backend
transport parity. They do not constitute independent mathematical verification
of every stochastic output or exhaustive testing of every continuous value.

The backend uses the existing Node/Neo4j/filesystem infrastructure and a separate
bounded worker; standalone studies use the filesystem adapter. No new database
or queue service is required. Live service/database cutover and browser-only
science callers remain deployment/interface work. The
[API](UNIFIED-ENGINE-BACKEND-API.md) and
[upgrade plan](UNIFIED-ANALYTICAL-ENGINE-UPGRADE-PLAN.md) identify those additions.
