# Important articles and clusters

Use the star beside an article or cluster to mark it **Important in this
project**. Open its inspector to add an optional importance note. Select the
star again to remove the mark. Owners and editors can make changes; viewers
can see the saved marks and notes.

Stars appear in the network, cluster cards, Find results, the Evidence list,
frozen source records, screening records, citation history, and 3D/exploded
views. An article has a solid gold outline and star; members of an important
cluster have a dashed gold outline. Cluster colors and article sizes keep
their original meanings. Marking an item does not select it, change the
calculation, or decide whether to include it in the corpus.

**Important only** shows starred articles plus members of starred clusters.
Other display filters still apply. A source-record page offers an explicitly
page-scoped Important filter. Clearing the filter restores the full current
selection without removing marks. Existing projects start with no stars and
their previous display settings remain valid.

Article marks follow the exact article identity throughout the project.
OpenAlex short and full work IDs are equivalent; titles and DOIs are not used
to guess identity. A record without a usable saved ID stays available to
read, with no star control. Cluster marks are tied to the exact saved target
and membership. A new analysis's Cluster 1 does not inherit an earlier
Cluster 1's star.

The AI skill uses the same annotations through `bibliomap_highlights` and
`bibliomap_read(..., "highlights_read", ...)`. Standalone studies use the
shared native `highlights` operation and retain the packet in portable study
artifacts. For an imported result, **Restore important items saved with this
result** adopts only marks validated against that result's exact scope.
Existing project edits, including explicit removals, take precedence.

## Storage and API

`POST /projects/{projectId}/research/highlights/read` is read-only. It accepts
an optional exact target, paging and annotation guard. Unpaged reads are
bounded to 20,000 marks and 8 MiB. Target reads return all project article
marks and only the selected map's cluster marks. Pages are bounded to 100
rows and 180 kB; callers must use `nextOffset` and `expectedAnnotationId`.

`highlights/update` accepts an exact target, `expectedRevision`, explicit
`idempotencyKey`, and 1–1,000 changes with `kind`, `id`, `important`, and an
optional note up to 2,000 characters. Cluster edits additionally require the
target read's `expectedSelectionChecksum`. IDs must occur in the selected
retained graph or source collection.

`highlights/adopt` reads a packet already retained with the selected result;
it accepts no arbitrary caller packet. It uses the same revision and
selection guards and validates full article/cluster scope before saving.

Each accepted change saves an immutable `bnr.highlights.v1` annotation with
authorship and a revision. Project roots retain all versions for maintenance
and backup. Current project authorization, CSRF/delegation checks and
optimistic concurrency apply. No analysis, corpus, theme label, numerical
score or validation result is overwritten.
