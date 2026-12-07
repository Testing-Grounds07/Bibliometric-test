# Saved-map display metadata

The Leadership impact initial-batch co-citation finding `2c2ab74d-1df8-4275-b37c-8c1bbe6287bb` contained 335 works, 194 without substantive titles. Two bounded OpenAlex work-ID requests recovered 190 exact-ID titles with available authors, year and DOI. Four IDs remain unresolved; one returned different/merged identity was archived and excluded. No fuzzy identity substitutions were made.

The observation packet is a project-scoped, immutable content-addressed `display-metadata` artifact linked through `BMDisplayMetadata`. It binds the project, finding and original analysis-payload checksum, retains provider JSON pages/request IDs/retrieval dates, and derives every admitted field from those pages. Artifact checksum: `d1127f1cdea536bea306ec1f7776cc09af06f3f0ac93b56a1a32f37289050649`.

Snapshot GET reads the supplement after project authorization, verifies its artifact and original-finding binding, and rechecks authorization after artifact I/O. The browser receives only presentation records and provenance as `snapshot.displayMetadata`; provider pages remain private. A missing current supplement explicitly clears an inherited display packet.

The browser uses a graph-keyed WeakMap to resolve presentation copies for labels, paper search/list/table, inspectors, SVG accessibility labels, year colors, 3D and exploded views. Raw graph nodes, scientific exports, original source text, saved cluster tags/descriptions and analysis bindings are unchanged. Same-map display captures retain the supplement separately. No fetch, inference, reclustering or cluster renaming runs during a read.

Admission requires editor membership, a current authenticated-session guard, and the exact live finding checksum checked inside the write transaction. Versions remain separate; cleanup preserves their project artifact roots, and project deletion removes their annotation references.

The guarded live admission verified unchanged original-finding checksum `b3bd481c719f3ff625fe6cedbad36c411d6a9704cab887349831c4e06b379026`, graph checksum `893899fd2791c5382d4641236e6a6d5e01130e5a483b9c665b1ebc61667481d3`, and tag/highlight artifact inventory. The graph still contains 335 nodes, 4,966 edges, 20 nonzero clusters plus unlinked works.

Unresolved: `W3214923421`, `W4285719527`, `W6629988959`, `W6675523368`.

Validation: 97/97 targeted backend/provider/auth/HTTP, browser-resolver, saved-canvas, tag/description/card/startup tests passed. Independent code review found no remaining blockers. Live computer-control testing verified three recovered papers, title search, provenance/year/DOI, all four unresolved IDs, unchanged335-work/4,966-line totals,20 cluster cards with tags/stars/descriptions, and recovered titles in the3D article selector. Another-map navigation was not performed. Local receipts, screenshots and provider pages are retained outside the repository under `C:/Users/Austin/Documents/Codex/metadata-label-refresh`.
