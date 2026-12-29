# Erlang pre-commit review — #9167 `matchesAuditFilters` extraction

**Status: cli-unavailable, manual review**
**Gate verdict: BLOCK (documentation-only) — do not commit this exact diff until the timestamp-bound Javadoc is corrected (finding B1 below) and the implementer's in-flight focused test run finishes green. The extracted code logic itself passes: no runtime, semantics, security, path, or test-coverage blockers found.**

## Scope

- Worktree branch: `refactor/9167-matches-audit-filters`, base `origin/main` (change uncommitted at review start). Issue #9167 row: `ConfigurationCatalogAdaptor.matchesAuditFilters` cognitive=21.
- Diff reviewed: exactly one file, `projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java` (+42/−22 vs `origin/main`; `git diff --check` clean). No other modified or untracked files at review start.
- Persona/CLI: the canonical Erlang persona install and the `mkd-code-review` CLI are not present on this host (`mkd-code-review` not on PATH; canonical `ERLANG.md`/`PATTERNS.md` install absent at the documented locations), so per the Erlang failure-mode rule this is a manual review against the in-repo pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the in-repo review patterns (`modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`), and the strict gate: block only on real in-diff bugs, missing behavioral tests, or non-portable path/file I/O. No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers. This manual path has precedents in this directory (e.g. `9167-validate-integer-erlang.md`, `9509-confirm-discard-epoch-erlang.md`).
- Independent LLM review (`codex` / `agy` fallback): **not run** in this review — the manual gate is not clean (B1), so per the review sequence LLM tokens are not spent on a diff that fails the static/manual gate; and this dispatch was scoped as a manual pre-commit review of the uncommitted diff. Recorded as not-run, not as an approval.
- Builds/tests: **not rerun by the reviewer**, per dispatch instruction. `ConfigurationCatalogAuditHistoryTest` was still running in the background under the implementer at review time; its result is not reviewer-observed evidence, and the conditional below makes committing contingent on it finishing green.

## What changed

The former inline filter ladder in `matchesAuditFilters` (`ConfigurationCatalogAdaptor.java:1232–1253`) is decomposed into three private helpers, called in the same key → actor → source → action → timestamp order:

- `matchesExactFilter` (`:1255–1258`) — key filter.
- `matchesTrimmedIgnoreCaseFilter` (`:1264–1266`) — actor/source/action filters.
- `matchesAuditTimestampRange` (`:1273–1285`) — `since`/`until` bounds over `parseStoredInstant` (`:1287–1296`, unchanged).

## Semantics verification (old ladder vs new helpers, by inspection)

The sole caller is `filteredAuditEntries` (`:1125–1133`), which already skips `null` entries before calling `matchesAuditFilters`. Against `origin/main`'s ladder, every reachable truth-table row is preserved:

- **Exact (key):** old `keyFilter != null && !keyFilter.equals(entry.getKey())` ≡ new `filter == null || filter.equals(value)` (`:1257`). Null filter passes (even with a null value); non-null filter uses `equals` (case-sensitive, untrimmed inside the helper; the caller pre-trims via `StringUtils.trimToNull` at `:1117`) and fails against a null value. Identical.
- **Trimmed case-insensitive (actor/source/action):** old reject-condition `filter != null && (value == null || !filter.equalsIgnoreCase(value.trim()))` ≡ new pass-condition `filter == null || (value != null && filter.equalsIgnoreCase(value.trim()))` (`:1265`). Null filter passes even for a null stored value; a set filter never matches a null stored value; only the **stored value** is trimmed (`value.trim()`), the filter is compared as supplied — same receiver/argument order as before, so e.g. filter `" alice"` still fails while value `" alice "` still matches `"alice"`. Case handling via `equalsIgnoreCase` unchanged. Identical.
- **Timestamp:** old nested block (parse only when a bound is set; null parse ⇒ reject; `since` strict `isBefore` reject; `until` strict `isAfter` reject; else pass) ≡ new helper: both bounds null ⇒ immediate `true` without parsing (`:1274–1276`, same as the old skipped block, and `parseStoredInstant` is pure); `parseStoredInstant` null (null/blank/malformed stored timestamp, `:1287–1296`) ⇒ `false` (`:1278–1280`); `ts.isBefore(since)` ⇒ `false` (`:1281–1283`); final `until == null || !ts.isAfter(until)` (`:1284`) is exactly the old `until != null && ts.isAfter(until)` reject. **Both bounds are therefore inclusive** — a timestamp exactly equal to `since` or `until` passes. Identical. (The lost inline comment "a row with an unreadable timestamp cannot satisfy an explicit date range" survives in substance in the helper Javadoc at `:1269–1270`.)
- **Short-circuit / evaluation order:** stages still execute in key/actor/source/action/timestamp order and stop at the first failing stage (`:1240–1252`); inside each helper the null checks short-circuit exactly as the old inline conditions did. One mechanical nuance was checked and dismissed: getters are now evaluated as arguments before each helper's internal null-filter check, whereas the old ladder evaluated a getter only when its filter was set. This is unobservable here — the sole caller pre-guards `entry == null` (`:1125`), `ConfigurationCatalogAuditEntry`'s getters are trivial field reads (`rest/.../ConfigurationCatalogAuditEntry.java:70–153`), and no getter has side effects.

## Existing behavioral coverage (companion evidence, not rerun)

`ConfigurationCatalogAuditHistoryTest` (unchanged by this diff) exercises the refactored method behaviorally through the public adaptor API: exact key filter (`:311–314`, unknown key `:368–370`), case-insensitive actor (`:316–318`) and source (`:320–321`), case-insensitive action incl. combined filters (`:441–488`), and timestamp windows (`:323–336`) plus the equal-bounds export window (`:521–525`) that pin **both bounds inclusive** (window `00:00:10Z`–`00:00:20Z` returns the rows at both endpoints; `since == until == 00:00:10Z` returns exactly the row at that instant). That coverage is non-vacuous for the extracted logic and is the right companion layer; no new tests are required for a pure extraction with unchanged semantics. (Stored-value whitespace trimming and null stored actor/source/action are not separately pinned by a test, but those paths are byte-identical extractions, not new logic — noted, not blocking.)

## Cognitive-complexity reduction (manual estimate, CLI absent)

Plausible and robust: `matchesAuditFilters` drops from cognitive 21 to four flat sequential `if (!helper(...))` guards with no boolean operators and no nesting (≈4). The helpers are individually far below the limit — `matchesExactFilter` ≈1 (one `||`), `matchesTrimmedIgnoreCaseFilter` ≈2 (`||` + `&&`), `matchesAuditTimestampRange` ≈6 (three top-level `if`s, two `&&`s, one `||`). No method retains a plausible path back to the reported 21; final confirmation is the host's `mkd-code-review` rerun at PR time.

## Other hard-gate scans

- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Copyright headers:** existing file edited in place; no new source file. PASS.
- **Change-class closure:** pure internal extraction of private helpers — no new beans, REST surface, configuration keys, packaging, or rule files. Product documentation: N/A under the pure-refactor exemption (no operator-visible behavior change). No suppressions added, no secrets.
- **Residuals:** no preexisting machine findings were collected in this manual review (CLI absent); nothing to file from this pass.

## Findings

### [BLOCK] B1 — Timestamp-range Javadoc states the wrong inclusivity (`ConfigurationCatalogAdaptor.java:1230`, `:1270–1271`)

The new Javadoc describes an "inclusive-exclusive timestamp range" (`:1230`) and "exclusive limits" for `since`/`until` (`:1270`). The code is inclusive at **both** bounds: equality passes because `isBefore`/`isAfter` are strict (`:1281`, `:1284`), proven by the tests cited above (`ConfigurationCatalogAuditHistoryTest.java:323–336`, `:521–525`). The helper's parenthetical ("a timestamp exactly on a bound passes", `:1271`) contradicts its own "exclusive limits" wording. This is the recurring pattern "Javadoc that contradicts implementation misleads maintainers" — a future #9167-style cleanup reading "inclusive-exclusive" could "fix" the `until` comparison to `!ts.isBefore(until)` and silently break the pinned contract. Documentation-only, but it is a real in-diff defect in the very prose this refactor adds, so it gates the commit.

Fix (wording only, e.g.): `:1230` → "an inclusive (`[since, until]`) timestamp range…"; `:1270–1271` → "`since`/`until` are inclusive bounds (a timestamp exactly on either bound passes, as `isBefore`/`isAfter` are strict)".

### Suggestion (non-blocking) — trimmed-filter Javadoc could name which side is trimmed

`ConfigurationCatalogAdaptor.java:1260–1265` — "Trimmed case-insensitive filter" does not say the **stored value** is trimmed while the filter is compared as supplied (callers pre-trim at `:1117–1119`/`normalizeAuditAction`). Accurate enough in context; worth one clarifying word while fixing B1, not a gate item.

## Verdict

**BLOCK — documentation-only.** The extraction is behavior-identical for every input reachable through the sole caller: null/exact/trimmed/case-insensitive filter semantics, timestamp null-unreadable rejection, stage order and short-circuiting are all preserved, and the cognitive-21 row is plausibly retired (manual estimate; host CLI rerun at PR time is the confirmation). The sole blocker is B1's incorrect "inclusive-exclusive"/"exclusive limits" Javadoc at `ConfigurationCatalogAdaptor.java:1230` and `:1270–1271`, which misstates the inclusive-both-bounds contract the code and tests enforce. This verdict flips to APPROVE for commit once (1) those two Javadoc phrases are corrected (doc-only — no logic re-review needed) and (2) the implementer's background `ConfigurationCatalogAuditHistoryTest` run is observed green (not rerun here per instruction).

Reviewer made no production-code edits, no commit, no push, and ran no builds. Worktree kept as-is (implementer's task worktree; uncommitted change under review).
