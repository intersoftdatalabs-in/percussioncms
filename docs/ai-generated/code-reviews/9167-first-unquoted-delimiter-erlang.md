# Erlang pre-commit review — #9167 `firstUnquotedDelimiter` switch refactor

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings.** Approval is conditioned on the implementer's in-flight focused tests (`ConfigurationCatalogJettyReadOnlyDomainsTest`, `ConfigurationCatalogReadOnlyDomainsTest`) completing green before commit, with no further edits to the diff after this review. Tests were not rerun by the reviewer (host instruction: implementer is running them).

## Scope

- Worktree branch: `refactor/9167-first-unquoted-delimiter`, base `origin/main` (HEAD == `origin/main`; change uncommitted).
- Diff reviewed: `projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java` only (+18/−13): `firstUnquotedDelimiter` (lines 1270–1298) if/else-if ladder → arrow `switch`, in-quote close condensed to a ternary (line 1276), structural-precedence comment (lines 1279–1281), Javadoc note (lines 1267–1268). Compared against the `origin/main` body of the same method.
- Persona/CLI: the `mkd-code-review` CLI is not on PATH on this host and the canonical `~/.agents/skills/erlang/` install (ERLANG.md/PATTERNS.md) is absent, so per the Erlang failure-mode rule this is a manual review against the in-repo pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the strict gate (block only on real in-diff bugs, missing/vacuous behavioral tests, or non-portable path/file I/O), and the #9167 manual-review precedents in this directory (e.g. `9167-validate-integer-erlang.md`). No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback): unavailable on this host (neither binary on PATH). Recorded, not blocking this pre-commit verdict; PR-stage dual approval remains the host's step.

## Equivalence proof (reviewer-derived, not taken on trust)

Both versions scan `i = from .. value.length()-1` with fresh state `quote = 0`, `braceDepth = 0` (initialization and loop header untouched by the diff, lines 1271–1273). By induction on `i`, the state after every iteration — and every return — is identical, because for each character class the transition is the same:

| State / char | Old (origin/main) | New (lines 1275–1295) | Same |
|---|---|---|---|
| `quote != 0`, `c == quote` | `quote = 0`, continue | ternary → `0`, continue | yes |
| `quote != 0`, `c != quote` | no-op, continue | ternary keeps `quote`, continue | yes |
| `quote == 0`, `c` is `"` or `'` | `quote = c` | `case '"', '\'' -> quote = c` | yes |
| `quote == 0`, `c == '{'` | `braceDepth++` | `case '{' -> braceDepth++` | yes |
| `quote == 0`, `c == '}'` | decrement iff `braceDepth > 0` | identical guarded decrement in `case '}'` | yes |
| otherwise | return `i` iff `braceDepth == 0 && delimiters.indexOf(c) >= 0` | `default` with the identical condition | yes |
| loop exhausted | return `value.length()` | unchanged line 1297 | yes |

Arrow-switch cases do not fall through, `c` is a plain local `char` (evaluating it once vs. in an if-chain has no side effects), and the ternary reads `quote` before assignment, so no evaluation-order difference exists.

### Requested edge cases

- **Delimiter char that is a quote/brace char:** structural precedence is preserved exactly. A `"`/`'` in `delimiters` opens a quote instead of returning; `{` increments instead of returning; `}` decrements (or no-ops) instead of returning — in both versions the delimiter test lives only in the final else-if / `default`. The actual callers pass non-structural delimiters (`";?"`, `"/"`, `"?"`, lines 1262/1313/1317), but the equivalence holds for *any* delimiter string.
- **Delimiter char equal to the closing quote:** the in-quote branch runs first in both (`continue` before the switch), so the closing quote closes the quote and is never returned as a delimiter on that iteration.
- **Unmatched closing brace at depth 0:** the inner `braceDepth > 0` guard (preserved verbatim at lines 1286–1288) makes it a no-op in both; depth never goes negative, and a later depth-0 delimiter can still return. Also preserved: `}` never returns even when it is in `delimiters` and depth reaches 0 on that character.
- **Unterminated quote:** `quote` stays non-zero to end-of-string in both (ternary only clears on an exact match), all further delimiters are skipped, result is `value.length()`. Mismatched quote types inside a quote (e.g. `"` inside `'…'`) likewise never close in either version; there is no escape handling in either version.
- **`from > 0` starting inside quotes/braces:** state still starts fresh at `from` in both versions — the initialization lines are textually untouched. The only `from > 0` callers are lines 1313/1317 in `stripJdbcAuthorityUserInfo`, which pass `authStart = scheme + 3` (line 1311); both calls therefore ignore any quote/brace opened before `authStart`, exactly as before. This is preexisting semantics, not introduced or altered by this diff.
- **Boundary degenerates:** empty `delimiters` never matches; `from >= value.length()` returns `value.length()`; nested braces and quotes inside braces follow the same transition table; null/negative-`from` failures arise at the same expressions in both versions. Induction covers all inputs where the old code is defined.

## Callers

`firstUnquotedDelimiter` is `private static`; a worktree-wide search finds only the definition (line 1270) and three call sites — `firstPropertyDelimiter` (line 1262, `from=0`, `";?"`), and `stripJdbcAuthorityUserInfo` (lines 1313/1317, `from=authStart`, `"/"` / `"?"`). Indirect consumers (`sanitizeConnectionValue` line 1237, `sanitizeOracleJdbcCredentials` line 1253, JDBC authority stripping) are unaffected beyond the proven-identical semantics. No other callers exist to be affected.

## Cognitive-complexity plausibility

The original `cognitive=30, cyclomatic=11 (max 20)` row is documented in `docs/ai-generated/code-reviews/issue-9236-erlang.md:30`. Directionally the reduction is credible: the nested `if (c == quote)` inside the quote guard is flattened to a ternary, the four-deep else-if ladder (with nesting penalties and the `||` in the quote test) collapses to one `switch` whose case labels carry no per-case nesting in cognitive metrics, and only the two genuine guards (`braceDepth > 0`, delimiter test) remain nested. A Sonar-style estimate lands well under 20. **However, the exact new arborist-metrics value is unverified** because the CLI is absent on this host (see Suggestion 1). The Javadoc at lines 1267–1268 claims only the historical value ("formerly cognitive 30"), which is accurate, and does not assert a new measured number — no doc overclaim.

## Tests / hard-gate scans

- **Behavioral tests:** no new tests, correctly — this is a pure refactor of existing logic whose behavior is pinned by existing tests through the public callers. `ConfigurationCatalogJettyReadOnlyDomainsTest.oracleServerFragmentsAndJdbcUrlsNeverLeakCredentials` (lines 878–975) exercises braced values (`{first;second}`, `{p@ss}`), quoted delimiters (`"demo;pass"`, `"demo;@pass"`, `"p;@ss"`, `"pass@word"`), and unquoted `;` in userinfo; `ConfigurationCatalogReadOnlyDomainsTest` (lines 288–368) pins `;` property-delimiter and credential masking. These are behavioral (value assertions, leak assertions), not source grepping. The implementer's focused run of both classes was in flight at review time and was not rerun per host instruction; approval above is conditioned on it finishing green.
- **Credential leak surface:** the method sanitizes credential-adjacent values; since behavior is provably identical and no logging was added, no new leak surface is introduced.
- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Change-class closure:** pure internal refactor of a private helper — no new beans, REST surface, WebUI, config keys, packaging, or product-docs companions required (pure-refactor exemption). No rule/instruction files touched, no suppressions added, no new source files (copyright gate N/A).

## Findings

### [BLOCK] — none

No in-diff bugs. Semantic equivalence to `origin/main` holds for all inputs by the transition-table induction above, including every requested edge case (structural delimiter chars, unmatched `}` at depth 0, unterminated quote, `from > 0` fresh-state semantics at the two `authStart` call sites).

### Suggestion 1 (non-blocking) — cognitive value not re-measured

`ReadOnlyConfigDomains.java:1270` — the refactor plausibly brings cognitive complexity under the max-20 threshold, but with `mkd-code-review` absent the new arborist-metrics number is unmeasured. The host should re-measure at PR gate / cycle-verify; if the row still exceeds 20 it remains a `complexity.cognitive` suggestion (p8 residual candidate), not a behavior defect, and does not retroactively block this diff.

### Nit — comment verbosity

`ReadOnlyConfigDomains.java:1279–1281` — the structural-precedence comment accurately describes the preserved ordering; it is slightly long for the point but harmless and arguably useful given the delimiter-precedence subtlety. No change requested.

## Verdict

**APPROVE.** The switch conversion is behavior-identical to the former if/else-if ladder for all inputs, all three call sites (including the two `from > 0` authority scans) are unaffected, existing behavioral tests pin the quote/brace/delimiter semantics, and the cognitive reduction is plausible with re-measurement deferred to the host (Suggestion 1). This verdict covers the pre-commit gate for the exact uncommitted diff reviewed, conditioned on the implementer's running focused tests reporting green before commit.

Reviewer made no production-code edits, no commit, and no push, and ran no builds. Worktree kept as-is (implementer's task worktree).
