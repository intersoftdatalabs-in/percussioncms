# Erlang review — PR #7629 (fix/issue-7623-installxml-password-defaults)

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7629
- Issue: #7623 (Residual: install.xml secrets.heuristic cluster — empty password defaults, likely FP; parent #2626)
- Persona: erlang 0.1.1 (`~/.local/share/mkd/agents/erlang`)
- Reviewer: independent Erlang session (did NOT author the change)
- Static gate: `mkd-code-review analyze --pack percussion --format markdown
  --gate advisory --git-base origin/main --machine-only` (no Ollama, no
  provider keys; LLM stage skipped by operator direction — not a merge block
  with 0 in-diff machine bugs)
- Codex review: `codex review --base origin/main
  -c model_reasoning_effort=medium` (Codex v0.172.0, read-only)
- Verdict: **LGTM / approve** — 0 in-diff bugs, 0 in-diff Codex P0/P1

## Summary

Machine analysis found **11** finding(s) (9 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 10 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-distribution-tree/src/test/java/com/percussion/distribution/install/InstallXmlEmptyPasswordDefaultsGuardTest.java:60 (in-diff)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 60)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-distribution-tree/src/test/java/com/percussion/distribution/install/InstallXmlEmptyPasswordDefaultsGuardTest.java:134 (in-diff)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 134)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (9)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md:169` -- *Justification*: ` with issue + precedent citation on the sink; the `String` field maps a CMS page reference like its `LOGIN_PAGE`/`REGISTRATION_PAGE`/`RESET_PAGE` siblings. Tests: `PSSiteResetPageColumnMappingTest` (column-name pin, String page-path type, getter/setter round-trip, sibling page-column family). | 2026-11-20 | fix/issue-6728-pssite-secret | 2027-11-20 | (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:256` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:260` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:263` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:274` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:280` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:284` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:756` -- *Justification*: : adjudicated FP (issue #7623, precedent #52) - Ant wiring target name, not a secret. --> (via in_source_mkd)
- `secrets.heuristic` on `modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/install.xml:2074` -- *Justification*: : adjudicated FP (issue #7623, precedent #48) - empty installer placeholder default, not a secret. --> (via in_source_mkd)

</details>

_Note: the last suppressed row above shows the pre-sanitizer rule text for
the line-2074 marker; the committed marker reads "precedent #52 - Ant
target name wiring passwordFilter config, not a secret" (verified in the
file — see suppression-marker verification below). The CLI justification
snippet is truncated boilerplate, not the file content._

### Codex review

Codex (v0.172.0, `codex review --base origin/main`, reasoning effort
medium) verdict: **no actionable defects in the diff — zero in-diff
P0/P1.** Codex verified the parsed XML is identical ignoring
comments/formatting and noted the new tests cover the eight suppression
sites and empty password values. Codex did not execute Maven tests in its
sandbox; the reviewer ran the guard tests directly (see below).

Raw Codex stdout (sanitized):

> No actionable defects found. Installer changes add only suppression
> comments; parsed XML content is otherwise unchanged. The new tests cover
> the existing eight suppression sites and empty password values. Maven
> tests were not run.

### Independent reviewer notes (Erlang, diff read)

Change: 8 inline `// mkd-code-review[secrets.heuristic]` suppressions
(above-line XML comments) on `install.xml` password-named sinks, one
`mkd-7623` ledger row in `suppressions.md`, and a new 3-test guard class.
No installer behavior change (Ant ignores XML comments; parsed XML
identical ignoring comments/formatting — reviewer parsed with
`xml.dom.minidom`, well-formed).

- **Suppression-marker verification (all 8 PASS):** correct rule id
  (`secrets.heuristic`) on every marker; each marker sits immediately
  above its sink (valid per the suppression contract); rationale matches
  the code — the six `*Password` property/entry sinks all carry
  `value=""` / `default=""` (empty installer placeholders populated at
  install time from operator input, never committed credential material),
  and the remaining two are the Ant wiring name
  `updateConfigXMLForPasswordFilter` (antcall at :756, target at :2074)
  holding no secret. Precedent cited per sink (#48 x6 empty defaults,
  #52 x2 Ant wiring names); ledger row cites the same FP class plus the
  same-file `updateConfiguration.xml` marker precedent. No unjustified
  suppression — no BLOCK.
- **Tests (blocking gate):** satisfied — `InstallXmlEmptyPasswordDefaultsGuardTest`
  pins the adjudication three ways (empty-value pin fails on any real
  default; per-sink marker pin; marker-count pin). Reviewer compiled and
  ran all 3 tests directly under JDK 21 (module Maven run is blocked by a
  preexisting license-inventory prerequisite requiring a root-reactor
  `license:aggregate-add-third-party` goal first — documented in the
  module pom, unrelated to this diff): **3/3 PASS**. (The PR body carries
  the author's full affected-scope Maven evidence: 9 tests, 0 failures.)
- **The 2 in-diff `suggestion` rows (guard-test lines 60, 134):** the
  heuristic fires on the test's own detection-pattern strings
  (`PASSWORD_SINK` regex, count assertion message). Per review memory,
  code that *defines* detection patterns is exempt — do-not-flag.
  `suggestion` severity is non-blocking in any case.
- **Change-class closure:** complete for a suppression-only slice —
  markers + ledger row + guard test, all present; no behavior change, so
  no docs/Playwright/product-docs companions owed (installer behavior
  identical — correctly marked N/A).
- **Cross-platform:** no new filesystem path logic in prod code; the
  guard test uses `Path.of(...)` + `Files.readString` (portable) with a
  module-relative path (standard surefire working dir).
- **Copyright:** new test file carries the 2026 Intersoft Data Labs
  Apache header — correct.
- **Residuals:** none to file. The single preexisting suppressed row
  (`suppressions.md:169`, #6728) is inline-suppressed with its own
  adjudication trail — not re-filed. The 2 in-diff suggestions are
  exempt test-pattern self-hits (`suggestion` severity never files).

Recommendation: **approve**. Dual-model approval holds (Erlang LGTM +
Codex zero in-diff P0/P1); with green checks (CodeQL pass,
signed-commits pass) this authorizes squash-merge.
