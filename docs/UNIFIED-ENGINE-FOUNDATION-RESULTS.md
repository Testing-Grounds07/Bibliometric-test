# Shared engine foundation: implementation record

**Scope:** First backend foundation of the [upgrade plan](UNIFIED-ANALYTICAL-ENGINE-UPGRADE-PLAN.md). The whole upgrade remains in progress. The [coverage ledger](UNIFIED-ENGINE-COVERAGE-LEDGER.md) records unfinished method/option and infrastructure gates.

## Implemented in local source

- Executable common operation schemas: explicit selectors, finite JSON values, strict types, required choices, nested metric settings and selected unused-option rejection. Published schemas and admission use the same validation subset. Scientific graph preconditions remain method-specific.
- Exact typed-byte storage with bounded streamed writes, content checksums, atomic file publication, cleanup on failure and verified byte pages. Page bytes come from the same open stream that supplies their whole-file checksum. Binary storage shares the existing checksum namespace and retention listing with legacy JSON.
- Shared Python engine catalog through CLI, local MCP and the protected BiblioMap project discovery route. Connected skill reads use the same project authorization path. Catalog discovery has no analysis/model side effects; hosted explicit execution is marked pending.
- Opt-in local frozen execution specifications with protocol/runtime identities and completed prerequisite result hashes. A per-run store view exposes only admitted jobs; no newer `latest` job can silently replace a pinned dependency. Context-bound idempotency prevents reuse under changed inputs/runtime. Semantic construction records retain public vector references rather than internal paths.
- Durable task-status publication checks handle terminal/seal transitions around liveness inspection. Unsealed dead jobs remain interrupted; sealed terminal bytes must still pass integrity verification. Status reads never restart work.

Source usage is documented in the BNR repository's `docs/unified-engine.md`. Existing standalone commands and old job records remain readable with their original behavior outside opt-in execution.

## Review cycles

A separate read-only `backend_review` subagent reviewed the implementation and ran independent engineering checks. This is code review, not scientific expert validation of a bibliometric study.

| Cycle | Findings and disposition |
| --- | --- |
| 1 | Found binary verify/reopen race and unused metric settings admitted by common schemas. Fixed both. |
| 2 | Verified both fixes; no remaining findings in that patch. Recommended explicit prerequisite envelope for next layer. |
| 3 | Found unresolved configured-model routing, numeric schema omissions and internal vector paths in persisted construction identity. Removed model execution from advertised explicit support pending its adapter; fixed numeric schemas and public construction references. |
| 4 | Verified those fixes, real-engine protected catalog and authorization checks; no new findings in reviewed scope. |
| 5 | Final regression exposed a status-publication race. Reviewer identified adjacent terminal/seal/liveness interleavings still needing repair. |
| 6 | Consolidated sealed-result reads and publication rechecks; deterministic tests cover initial appearance, completion during liveness, unsealed ownership and corruption. Reviewer reproduced the former failure, confirmed its repair and passed 26 independent targeted tests; no remaining actionable findings in this patch. |

## Verification

Final full-suite verification after the last code repair:

| Repository | Command | Result |
| --- | --- | --- |
| BNR source | `.venv/Scripts/python.exe -m pytest -q` | 160 passed; 6 subtests passed; 51.83 seconds |
| BiblioMap | `node --test scripts/multiuser/*.test.mjs` | 46 passed; 2 disposable-Neo4j integration tests skipped; 0 failed |

The Python run reports four existing Infomap deprecation warnings from the pinned backend API. The two database tests require an explicitly configured separate disposable Neo4j instance; this run does not establish their integration gates. Scoped whitespace checks passed with Windows CRLF accepted. No source changes followed this final regression run.

**Review disposition:** No remaining actionable findings in the reviewed foundation patch. The full upgrade retains the open gates below.

Tests use synthetic/disposable filesystem evidence, actual Python engine subprocesses and the official MCP transport. The HTTP catalog test uses synthetic principals to exercise route authorization; existing OIDC tests cover authentication. Optional scientific model/container execution, every option combination, full project database lifecycle and production installation are not established by these results.

## Remaining work and release boundary

The foundations are not full P1/P2 completion. Hosted generic submission must still translate protected project references, use durable coordinator ownership/fences and publish typed artifacts with authorization and retention. Local/hosted execution parity, full native option consolidation, configured model/review/export adapters, new inventory workflows, package installation, matched backup/recovery and measured resource profiles remain open. Interface additions are recorded separately in the plan.

These changes do not deploy the protected service, migrate production data or rebuild installed skill files. No interface changes are included.
