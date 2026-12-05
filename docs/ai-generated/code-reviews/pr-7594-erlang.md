# Erlang review — PR #7594: fix(templates): durable version store plus restore/compare REST (#7569)

- **Status: SUPERSEDED — recommend CLOSE without merge (do not rebase, do not approve, do not merge)**
- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Mode: independent leftover specialist (not the Work implementer). Own-model verified:
  author `natechadwick-intsof`, labels `operator:opencode` + `operator:night-issue-prs` +
  `model:muse-spark-1.3-contributor`.
- Merge state at review: `mergeStateStatus=DIRTY`, `mergeable=CONFLICTING`, `state=OPEN`.
  Terminal action per host direction is COMMENT-ONLY: no APPROVE, no squash-merge, no `--admin`.
- Static gate re-run from this review on the PR head (`mkd-code-review 0.6.0`,
  `--pack percussion --gate advisory --machine-only`, diff-scoped against an extracted
  PR-head tree — full worktree checkout skipped: host disk 97% full, 16 GB tree).
  No Ollama, no `--require-llm`; LLM stage skipped per host direction (machine-only
  short-circuit is not a merge block when in-diff machine findings adjudicate to 0).
- Supersedes-note: issue #7569 is CLOSED (closed 2026-12-02T17:05:54Z by the #7600 merge).

## Scope

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7594
  (`fix/issue-7569-template-version-store-restore`, base `main`)
- Superseding merge: PR #7600 `fix(system): durable template version store plus
  restore/compare REST (#7569)` — MERGED 2026-12-02T17:05:52Z
  (commit `5ad69b21db`), plus consuming WebUI PR #7605 (MERGED, commit `3b14b790ea`).
- PR #7594 files (21): `rest/.../rest/templates/*` (TemplateVersion,
  TemplateVersionList, TemplateVersionDetail, TemplateVersionCompare DTOs,
  `ITemplatesAdaptor`, `TemplatesResource` +191) + wire tests; sitemanage
  `TemplateAdaptor` restore/compare impl + `TemplateAdaptorVersionsTest`;
  `TestTemplatesAdaptor` stub; `system` durable store (`PSTemplateVersionStore`,
  `PSTemplateVersionRecorder`, `PSTemplateVersionRecord`) + 3 behavioral test
  classes; `cmsTableDef.xml` `PSX_TEMPLATE_VERSION` table; product-docs
  `template-versioning.md`; Work self-review `docs/ai-generated/code-reviews/issue-7569-erlang.md`.

## Static gate (this review, sanitized CLI output)

Machine analysis: **10** findings, **8** blocking bugs (all 8 in-diff rows
adjudicated false positives below; 2 preexisting rows recorded). LLM skipped
(machine_only_mode). CLI recommendation: request-changes → **overridden by
Erlang adjudication for the in-diff rows** (effective in-diff real bugs: **0**)
— and in any case the merge verdict here is SUPERSEDED, not LGTM: a clean gate
does not authorize landing a divergent duplicate.

## Summary

Machine analysis found **10** finding(s), **8** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: (unspecified)
- Head: (unspecified)
- Files: 20 analyzed
- In-diff: 8 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 8
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/data/cmsTableDef.xml:1648 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 1648)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 2 -- Severity: bug

- File: rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java:540 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 540)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issues 3-10 -- Severity: bug (all in-diff)

- File: rest/src/test/java/com/percussion/rest/templates/TemplateVersionListSerialDeserialTest.java:63,64,65,66,67,69,70,71 (in-diff)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (each line)
- Status: open

## Erlang adjudication (this review — all 10 rows)

- **Issues 3–10 (in-diff): FALSE POSITIVES.** Lines 63–71 are JSON wire-format
  string-literal fragments (`"{\"TemplateVersionList\":{" + "\"versions\":[{" + …`)
  fed to `pageMapper.readValue` — no filesystem path is constructed, joined, or
  touched anywhere in the file. Zero path separators, zero file I/O. **Not real
  bugs; do not block.** (Matches the PR's own self-review adjudication.)
- **Issue 2 (preexisting, touched file): FALSE POSITIVE, precedent.**
  `TemplatesResource.java:540` is the preexisting `exportTemplate`
  `Content-Disposition: attachment; filename=…` header concatenation, untouched by
  this PR. An HTTP header value is not a filesystem path. Same adjudication as
  the #7542 Erlang review — no new issue.
- **Issue 1 (preexisting, touched file): FALSE POSITIVE.**
  `cmsTableDef.xml:1648` is the `RESET_REQUEST_PASSWORD_PAGE` column definition
  in installer schema XML — a column name, not secret material; the PR's hunk
  only appends the new table (~line 5774+). No new issue.

Effective gate after adjudication: **0 in-diff real bugs** → static gate clean
(does not change the SUPERSEDED verdict below).

## Supersede-vs-rework adjudication (file-level evidence)

#7600 implements the same issue (#7569, now closed) with a **divergent, incompatible
design** in every layer. Landing #7594 on top of main would ship two tables, two
REST surfaces, and two retention knobs for one feature — not a rebase, a rewrite.
No unique scope in #7594 justifies rework:

| Layer | PR #7594 (open, conflicting) | Merged #7600 (on `main`) |
|---|---|---|
| REST surface | `rest/.../rest/templates/*` nested under `/templates/{idOrName}/versions*` (`TemplatesResource` +191, `TemplateVersion{,List,Detail,Compare}` DTOs) | `rest/.../rest/templateversions/*` top-level `/template-versions?templateId=` + `/{id}/{rev}` + `/compare` + `/restore` (`TemplateVersionResource.java:61,113,158,199`) |
| Sitemanage | Modifies existing `TemplateAdaptor.java` in place | New separate `TemplateVersionAdaptor.java` + `sitemanage-beans.xml` wiring (`ITemplateVersionAdaptor`) — no existing-adaptor churn |
| Version table | `PSX_TEMPLATE_VERSION` (**singular**, `cmsTableDef.xml:5774` at PR head) | `PSX_TEMPLATE_VERSIONS` (**plural**, `cmsTableDef.xml:5776` on main, unique `(TEMPLATE_ID, REVISION_NO)`) |
| Retention knob | `templateVersionRetentionCount` (`PSTemplateVersionStore.java:66` at PR head) | `templateVersionRetentionMax` (`PSTemplateVersionStore.java:66` on main) |
| Deleted-slot restore | Placeholder zombie risk → Codex P2, residual #7596 (still OPEN) | Fail-fast **400** with explicit comment citing the Codex P2 (`TemplateVersionAdaptor.java:309-326`) — the residual is fixed on main |
| Restore tests | Mocked `fromXML` no-op → Codex P2, residual #7597 (still OPEN) | `TemplateVersionAdaptorTest` (476 lines; store/svc layer still mocked — #7597's "real objects" ask is only partially addressed, host judgment call) |
| Build evidence | Affected-scope: 37 + 55 + 89 tests | **FULL suites**: system 3335, rest 1959, sitemanage 4579, perc-packages 433 — all green |
| WebUI consumer | None (deferred) | #7605 MERGED consumes exactly the merged surface: `WebUI/src/main/ts/api/developer/templateVersionsApi.ts:22-25,157-199`, `paths.ts:603`, `TemplateVersionHistoryPanel.tsx` |

Closest "unique scope" candidates in #7594, both rejected as rework justification:

1. **Restore/address by template name** (`{idOrName}`) vs merged id-keyed
   `/template-versions/{templateId}/…` — a routing preference, not capability;
   the merged WebUI already standardizes on id-keyed calls. Not worth a rework.
2. **Compare field-notes DTO** (`TemplateVersionCompare`) vs merged
   `TemplateVersionComparison` — equivalent coverage, different envelope.
   Not worth a rework.

## Residuals

- No NEW residual issues filed: the two candidate leftovers from #7594's own
  review already exist as #7596 / #7597 (deduped — no duplicates filed, cap respected).
- #7596 (slot-placeholder persistence): recommend **close as fixed-by-#7600**
  (`TemplateVersionAdaptor.java:309-326` on main rejects deleted-slot restores
  with 400 and names the originating Codex P2). Left for the host to close —
  this COMMENT-ONLY review files nothing.
- #7597 (real-object restore test): merged `TemplateVersionAdaptorTest` still
  mocks store/service layers; whether its captor-based assertions satisfy the
  "behavioral" ask is a host judgment call. Recorded here, not blocking.
- Zero qualifying preexisting rows beyond the two adjudicated FPs above —
  empty residuals beyond the #7596 disposition note is correct.

## Verdict

- **SUPERSEDED by #7600 — recommend CLOSE of #7594 without merge.**
  Static gate: 0 in-diff real bugs after FP adjudication (clean, but irrelevant
  to landing). No BLOCK findings against the diff's quality; the block is
  architectural: the feature already shipped on main in incompatible form, its
  issue is closed, and its WebUI consumer is merged against the other surface.
- Change-class note for the record: had #7600 not existed, this slice's closure
  (wire DTOs + resource + adaptor interface + sitemanage impl + test stub +
  Mockito resource/adaptor tests + system store behavioral tests + schema XML +
  product-docs, new-file Intersoft headers correct) would have earned an LGTM —
  modulo the two recorded P2s. Quality is not the reason to close; duplication is.
- No approve, no merge, no rebase — mergeStateStatus=DIRTY / mergeable=CONFLICTING
  independently forbids it, and own-model dual-approval rules do not apply to a
  superseded PR.

> Co-Authored by OpenCode 2.4.3 using muse-spark-1.3-contributor with agent night-issue-prs.
