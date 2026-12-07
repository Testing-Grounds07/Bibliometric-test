# Cluster summaries and tag filtering

Cluster selection now shows a visible **Cluster summary** in Inspect, beneath the official composite tag label. Existing retained descriptions are read without inference; supporting text and exceptions remain expandable. A missing summary offers **Describe this cluster**, scoped to the exact saved grouping and cluster. The existing whole-map description batch remains available. Names, memberships and network weights are unchanged.

Cached-read progress and failure are distinct from missing summaries. Known retained descriptions cannot be replaced by an accidental inference request while loading or after a failed read. **Retry saved summary** reads the retained result again. Viewer access remains read-only.

**Filter by tags** beside the cluster controls opens the existing Find tag filters. Select several tags to match any selected tag, intersected with paper search and other view filters. Every saved tag is searchable, including those beyond the two displayed in a cluster name. Clicking a tag in Inspect also filters the map. The shortcut uses its own button class so the shell does not mistake it for the coupling foundations action.

Validation: 47 focused tests passed, with independent code review. The actual browser verified Mindfulness (47 of 335 cited works, 835 of 4,966 links) and Mindfulness plus Executive Coaching (91 works, 1,504 links), then cleared the filter. Production description generation retained separate results for clusters 7 and 11; cluster 7's visible summary and supporting-evidence disclosure were verified in the live map. These initial descriptions are marked limited evidence. Further descriptions use the existing bounded model batch; this interface release does not claim a completed thematic appraisal or that all 20 summaries are complete.

Map: `e58db569-3c37-48fc-b539-8b1e135bfaa8/maps/2c2ab74d-1df8-4275-b37c-8c1bbe6287bb`.
Receipts and screenshot: `C:/Users/Austin/Documents/Codex/cluster-summaries-upgrade`.
