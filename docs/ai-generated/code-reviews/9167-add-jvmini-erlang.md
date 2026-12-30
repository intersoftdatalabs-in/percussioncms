# Erlang pre-commit review — #9167 `addJvmIni` extraction

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings.** Approval is conditioned on the implementer's in-flight focused test (`ConfigurationCatalogJettyReadOnlyDomainsTest`) completing green before commit, with no further edits to the diff after this review. Tests were not rerun by the reviewer (host instruction: implementer is running them; do not rerun builds).

## Scope

- Worktree branch: `refactor/9167-add-jvmini`, base `origin/main` (HEAD == `origin/main`; change uncommitted).
- Diff reviewed: `projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java` only (+32/−10): the per-line if/else-if dispatch inside `addJvmIni` extracted to new private `addJvmIniLine(defs, values, line, flagIndex)` (lines 1672–1695) returning the updated generic-flag index; call site `flagIndex = addJvmIniLine(defs, values, line, flagIndex)` (line 1658). Compared against the `origin/main` body of `addJvmIni`. `git diff --check` clean (reviewer-run, not a build).
- Persona/CLI: the `mkd-code-review` CLI is not on PATH on this host and the canonical `~/.agents/skills/erlang/` install (ERLANG.md/PATTERNS.md) is absent (all three canonical locations checked), so per the Erlang failure-mode rule this is a manual review against the in-repo pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the in-repo review patterns (`modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`), the strict gate (block only on real in-diff bugs, missing/vacuous behavioral tests, or non-portable path/file I/O), and the #9167 manual-review precedents in this directory (e.g. `9167-first-unquoted-delimiter-erlang.md`, `9167-validate-integer-erlang.md`). No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback): unavailable on this host (neither binary on PATH). Recorded, not blocking this pre-commit verdict; PR-stage dual approval remains the host's step.

## Equivalence proof (reviewer-derived, not taken on trust)

Both versions derive `defs`/`values` as fresh `LinkedHashMap`s, seed `flagIndex = 0` once before the path loop, and walk paths in list order / lines in file order. By induction on the (path, line) sequence, the maps and `flagIndex` after every line are identical, because each line triggers exactly the same single helper call (or none) with the same arguments:

| Line class | Old (`origin/main` if/else-if) | New (`addJvmIniLine`, lines 1677–1694) | Same |
|---|---|---|---|
| `-Xms…`, `length() > 4` | `putJvmEntry(…, "jvm.xms", line.substring(4).trim(), …)`; no increment | identical call (line 1678), `return flagIndex` | yes |
| `-Xmx…`, `length() > 4` | `putJvmEntry(…, "jvm.xmx", line.substring(4).trim(), …)`; no increment | identical call (line 1682), `return flagIndex` | yes |
| `-D…` | `addJvmSystemProperty(defs, values, line)`; no increment | identical call (line 1686), `return flagIndex` | yes |
| any other `-…` | `flagIndex++` then `addJvmFlag(defs, values, flagIndex, line)` (pre-increment) | `nextFlagIndex = flagIndex + 1` (line 1690), `addJvmFlag(…, nextFlagIndex, …)` (line 1691), `return nextFlagIndex` (line 1692) | yes |
| no leading `-` | no-op (implicit fall-through) | `return flagIndex` (line 1694) | yes |

Sequential `if`s with early returns are equivalent to the else-if ladder here: the branch conditions (`startsWith`/`length`) are pure with no side effects, are evaluated in the same order, and a taken branch returns immediately in the new code exactly where the ladder skipped the remaining branches in the old code. If a helper call throws, both versions propagate out of `addJvmIni` (the mutated local index is unobservable either way, since it is discarded on exception). `addJvmFlag` only reads its index argument to build `jvm.flag.<n>` (line 1764) — it does not re-increment — so there is no double increment.

### Requested edge cases

- **`flagIndex` sequencing across multiple paths/files:** shared, never reset. In both versions `int flagIndex = 0` sits before the outer path loop (`addJvmIni` line 1652; the line is untouched context in the diff) and is carried across paths and lines. The new code preserves this because the caller assigns the returned value back on every line (line 1658, inside the inner loop but writing the variable declared outside the outer loop), heap/`-D`/non-flag lines return it unchanged, and only generic flags return `flagIndex + 1`. Skipped non-regular paths (`isRegular` guard, lines 1654–1656) reset nothing, exactly as before. So generic flags in a second `jvm.ini` source continue the numbering (`jvm.flag.<n+1>…`) instead of restarting at 1 — the sole caller passes the merged source list (`jetty.jvmIniSources()`, line 692).
- **Only generic flags consume an index:** verified per the table above. A `-D` line that produces no entry (empty property name, `addJvmSystemProperty` lines 1730–1735) still returns the index unchanged — same as the old branch, which also did not increment.
- **`-Xms`/`-Xmx` length guard (line exactly `-Xms`, length 4):** preserved. `line.length() > 4` is false, so the first new `if` (line 1677) does not return; evaluation falls through the `-Xmx` and `-D` checks (both false) to the generic `-` branch (line 1689), consuming the next flag index with the verbatim line as the value. That is exactly the old ladder's fall-through. Same for bare `-Xmx`, and for `-Xms ` with trailing space (`readIniLines` trims each line, lines 1842–1851, untouched). Conversely `-Xms5` (length 5) still takes the heap branch with `substring(4).trim()` → `"5"`.
- **`-D` prefix overlaps:** dispatch order is unchanged — `-Xms`, `-Xmx`, `-D`, then generic `-` — so `-D…` lines still reach the system-property branch before the generic branch and never consume a flag index, and no `-D…` line can match the heap prefixes. Bare `-D` still delegates to `addJvmSystemProperty`, which no-ops on the empty name; the flag index is unchanged in both versions.
- **`LinkedHashMap` ordering:** unchanged. `defs`/`values` are created once in `addJvmIni` (lines 1650–1651) and passed by reference; the helper performs exactly one `put` per line (into the same maps, with the same keys), in the same path/line order, and the final drain loop into the accumulator is untouched (lines 1661–1663). Repeated heap/`-D` keys still overwrite in place (insertion position preserved, last value wins) — pinned by the existing repeated-heap test below. No copy, reordering, or extra pass is introduced.

## Callers

`addJvmIniLine` is `private static` with a single call site (line 1658). `addJvmIni` is `private static` with a single caller (line 692, `addJvmIni(jetty.jvmIniSources(), acc)`). No other callers exist to be affected. The new Javadoc (lines 1666–1670) accurately describes the contract: heap flags and `-D` properties leave the index unchanged, any other `-` flag consumes the next index; its `{@link #addJvmIni}` reference resolves within the same class.

## Cognitive-complexity plausibility

The issue row is `addJvmIni cognitive=29`. Directionally the reduction is credible: `addJvmIni` loses the four-branch ladder and its nesting, leaving two loops, one guard, and the drain loop; the extracted method is four flat sequential guards with early returns and no nesting beyond them. A Sonar-style estimate for both methods lands well under 20. **However, the exact new arborist-metrics value is unverified** because the CLI is absent on this host (see Suggestion 1). The Javadoc claims only the historical value ("formerly the inline ladder in `addJvmIni`, cognitive 29"), which is accurate, and does not assert a new measured number — no doc overclaim.

## Tests / hard-gate scans

- **Behavioral tests:** no new tests, correctly — this is a behavior-identical extraction whose semantics are pinned by existing behavioral tests through the public `discover()` path (`ConfigurationCatalogJettyReadOnlyDomainsTest`):
  - Heap + `-D` + generic interleaving: `JVM_INI` fixture (lines 234–263) with assertions `jvm.xms`/`jvm.xmx` (lines 445–451), `jvm.flag.1` = `-XX:+DisableAttachMechanism` (lines 459–461).
  - Only generic flags consume the index: second fixture (lines 574–583: `-Xms256m`, six `-D…` lines, then `-plainAuthType=…` → `jvm.flag.1`, line 654, and `-customLoginPw=…` → `jvm.flag.2`, line 630). Any off-by-one in the returned index (heap/`-D` consuming, or post- instead of pre-increment) fails these value assertions.
  - Repeated heap options use last value (lines 840–866); defaults+base multi-source merge where base overrides only `-Xmx` (lines 1011–1051).
  These are behavioral (value/key assertions), not source grepping. The implementer's focused run of this class was in flight at review time and was not rerun per host instruction; approval above is conditioned on it finishing green.
- **Credential leak surface:** no logging added; the masking helpers (`putJvmEntry` secret detection, `addJvmSystemProperty`, `addJvmFlag`) are untouched, so no new leak surface is introduced.
- **Cross-platform paths:** no filesystem/path code in the diff (`Path`/`Files` handling in `readIniLines` is preexisting and untouched). PASS.
- **Change-class closure:** pure internal refactor of a private helper — no new beans, REST surface, WebUI, config keys, packaging, or product-docs companions required (pure-refactor exemption). No rule/instruction files touched, no suppressions added, no new source files (copyright gate N/A).

## Findings

### [BLOCK] — none

No in-diff bugs. Semantic equivalence to `origin/main` holds for every line class, including the requested edges: cross-path `flagIndex` sharing with generic-only consumption and pre-increment semantics, the length-4 `-Xms`/`-Xmx` fall-through to the generic flag branch, `-D` precedence over the generic branch, and unchanged `LinkedHashMap` insertion ordering.

### Suggestion 1 (non-blocking) — cognitive value not re-measured

`ReadOnlyConfigDomains.java:1672` — the extraction plausibly brings both methods under the max-20 threshold, but with `mkd-code-review` absent the new arborist-metrics number is unmeasured. The host should re-measure at PR gate / cycle-verify; if a row still exceeds 20 it remains a `complexity.cognitive` suggestion (p8 residual candidate), not a behavior defect, and does not retroactively block this diff.

### Suggestion 2 (non-blocking) — two preserved quirks are not pinned by a dedicated assertion

`ConfigurationCatalogJettyReadOnlyDomainsTest.java:459,630,654` — existing tests pin single-file flag sequencing after heap/`-D` interleaving and multi-source heap merging, but no assertion covers (a) bare `-Xms`/`-Xmx` (length 4) falling through to a generic `jvm.flag.<n>` entry, or (b) generic-flag numbering continuing across two `jvm.ini` sources rather than restarting. Both behaviors are preserved by the untouched guard text and the untouched pre-loop `flagIndex` initialization, and are proven by inspection above, so this does not block. Optional follow-up (same PR or later): extend the existing test class with one small case for each, so a future edit to the guard or loop structure cannot silently change them.

## Verdict

**APPROVE.** The extraction is behavior-identical to the former inline ladder for all inputs — dispatch order, length guards, `-D` precedence, generic-flag pre-increment and cross-file sequencing, and `LinkedHashMap` ordering are all preserved — existing behavioral tests pin the heap/`-D`/flag semantics, and the cognitive reduction is plausible with re-measurement deferred to the host (Suggestion 1). This verdict covers the pre-commit gate for the exact uncommitted diff reviewed, conditioned on the implementer's running focused test reporting green before commit and on no further edits to the diff after this review.

Reviewer made no production-code edits, no commit, and no push, and ran no builds. Worktree kept as-is (implementer's task worktree).
