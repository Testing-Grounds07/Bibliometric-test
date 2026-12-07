# Full cluster tags and visible filter matches

Each cluster's Description disclosure includes its full saved tag list under All tags, after the description and evidence content at the bottom of the card, above its validation/work-count footer. The official card name continues to use its existing unique cluster identifier and two distinguishing tags. This is a presentation change; no tag generation, annotation update, analysis or membership change is introduced.

The cluster-list search highlights matching tags with semantic `mark` elements. Tags matching an active Filter by tags selection have a check mark and distinct styling. A collapsed Description shows how many saved tags match either criterion, so a match outside the two-tag name remains discoverable. Each tag is counted once even if it matches both search and selected filters.

Find a tag in the existing filter chooser also highlights matching choices. Search uses normalized substring matching; selected filter tags use normalized exact matching, with the existing match-any-selected-tag behavior retained. Empty/cleared queries remove stale marks and selected-filter checks disappear when the filter clears.

The tag region updates independently of the saved summary. Typing a search does not remount summary/evidence contents or reset the disclosure. Text is rendered through DOM textContent, including matching text; no tag string is interpreted as HTML. Existing checkbox nodes, callbacks and focus behavior are retained while typing in Find a tag.

## Verification

- Interface regression run: 445 tests, 444 passed, no failures, one existing skipped test.
- Independent review: no P1/P2 findings; 37/37 focused tests passed.
- Coverage includes normalized search versus exact selected-tag matches, tags beyond the display pair, simultaneous search/filter match counts, clearing highlights, preserving summary node identity/open state, absent tags and HTML-like tag text.
- Live browser checks passed: C1 displays its five exact saved tags; searching Transactional finds C1/C5, marks Transactional Leadership and shows collapsed match cues without changing the full 335-work canvas or forcing disclosures open. Clearing the search removes marks and preserves the open summary.
- Find a tag highlights its matching choice. Selecting Transactional Leadership produced the expected 79-work / 1,375-link filtered view and checked tag chip, while the two-tag official name stayed unchanged. The original empty filters/searches were restored afterward, with all 335 works / 4,966 links shown.
- At 375px, long tag chips wrap within the 323px tag region without horizontal overflow. No console warnings/errors, analysis execution, annotation edits or star edits occurred.

The card-order follow-up uses `tag-matches-2` for the workspace module and its navigation import. Styling and the tag-filter script use `tag-matches-1`, with the side-effect-free `cluster-tag-display.js?v=1` helper shared by both views. Browser screenshots, receipt and test log are retained under `C:/Users/Austin/Documents/Codex/cluster-tag-display-upgrade/`.
