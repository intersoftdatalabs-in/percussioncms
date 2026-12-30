# Erlang pre-commit review — #9167 `addDtsRealmNestedElement` extraction

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings.** Approval is conditioned on the implementer's in-flight focused tests (`ConfigurationCatalogDtsSystemRouting9399Test` + `ConfigurationCatalogDtsReadOnlyDomainsTest`, running in the background via the reactor) completing green before commit, with no further edits to the diff after this review. Tests were not rerun by the reviewer (host instruction: do not rerun builds).

## Scope

- Worktree branch: `refactor/9167-add-dts-realm`, base `origin/main` (`e3c925e96e`; HEAD == `origin/main`, change uncommitted).
- Diff reviewed: `projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java` only (+67/−23): four extractions out of `addDtsRealmNestedElement` — (1) tag-based candidate/label resolution to `dtsRealmNestedIdentity` returning new private record `DtsRealmNestedIdentity` (lines 5901–5929), (2) attribute emission loop to `addDtsRealmNestedAttributes` (lines 5936–5960), (3) direct-text emission to `addDtsRealmNestedText` (lines 5966–5976), (4) child recursion loop to `addDtsRealmNestedChildren` (lines 5983–5996). Parent (lines 5875–5899) keeps `tag`/`nameAttr` reads, `uniqueIdentity` segment resolution, and `ownSecret` computation. Compared line-by-line against the `origin/main` body of `addDtsRealmNestedElement`. `git diff --check` clean (reviewer-run, not a build).
- Persona/CLI: the `mkd-code-review` CLI is not on PATH on this host and the canonical Erlang install (`~/.agents/skills/erlang/`, `~/.claude/skills/erlang/`, `~/.local/share/mkd/agents/erlang/`) is absent (all locations checked), so per the Erlang failure-mode rule this is a manual review against the in-repo pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the in-repo review patterns (`modules/ai-shared-develop/src/main/resources/skills/erlang-review/patterns.md`), the strict gate (block only on real in-diff bugs, missing/vacuous behavioral tests, or non-portable path/file I/O), and the #9167 manual-review precedents in this directory (e.g. `9167-add-jvmini-erlang.md`). No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` / `agy` fallback): unavailable on this host (neither binary on PATH). Recorded, not blocking this pre-commit verdict; PR-stage dual approval remains the host's step.

## Equivalence proof (reviewer-derived, not taken on trust)

### (1) Candidate/label resolution — `dtsRealmNestedIdentity` (lines 5910–5929)

| Branch | Old (`origin/main` if/else-if ladder) | New (lines) | Same |
|---|---|---|---|
| `Set` | `token = identityToken(nameAttr, "set-" + siblingIndex)`; `candidate = "set." + token`; `elementLabel = parentLabel + " set " + (nameAttr != null ? nameAttr : token)` | identical strings (lines 5913–5915) | yes |
| `New` | `rawId = attrValue(element, "id")`; `rawClass = attrValue(element, "class")` (both read unconditionally, id first); `token = identityToken(rawId != null ? rawId : rawClass, "new-" + siblingIndex)`; `candidate = "new." + token`; `elementLabel = parentLabel + " new " + token` | identical; both attribute reads still unconditional and in id-then-class order (lines 5918–5921) | yes |
| `Arg` | `candidate = "arg." + siblingIndex`; `elementLabel = parentLabel + " argument " + siblingIndex` | identical int concatenation (lines 5924–5925) | yes |
| other | `candidate = camelToken(tag, tag)`; `elementLabel = parentLabel + " " + (nameAttr != null ? nameAttr : tag)` | identical (lines 5927–5928) | yes |

Requested details verified verbatim: the `New` token source is id-else-class (line 5920 ternary unchanged, label uses the sanitized `token` only — never the raw id/class); the `Set` label uses the raw `nameAttr` when non-null and falls back to the sanitized `token` (which itself falls back to `"set-" + siblingIndex`) when null (line 5915); the `Arg` candidate/label use the raw sibling index (lines 5924–5925); the other-branch label uses raw `nameAttr` else raw `tag` (line 5928). Sequential `if`s with early returns are equivalent to the else-if ladder here: the three tag-equality conditions are mutually exclusive (one `tag` value), evaluated in the same order, the branch bodies are pure reads (`attrValue`/`identityToken`/`camelToken` — no accumulator or DOM mutation), and a taken branch returns exactly where the ladder skipped the remaining branches. A null `tag` still falls through all three `"X".equals(tag)` checks to the other branch in both versions.

**Record correctness:** `private record DtsRealmNestedIdentity(String candidate, String elementLabel)` (line 5902) generates `candidate()`/`elementLabel()`, used at lines 5887–5888. Every constructor call passes candidate first, label second (lines 5914–5915, 5921, 5924–5925, 5927–5928) — no swapped-argument call. No compact constructor is needed; null propagation matches the deleted locals. The record is nested in the same class (Java 25), has no name collision (its only occurrences are the declaration, the four constructions, and the parent's two accessor calls), and adds no new source file (copyright gate N/A).

### Parent sequencing (lines 5883–5899)

Unchanged order: `tag`/`nameAttr` reads → identity resolution → `uniqueIdentity(identity.candidate(), siblingIndex, usedSegments)` (line 5888; mutates the caller's `usedSegments` exactly once, after candidate resolution and before any emission, as before) → `elementBase` → `ownSecret` (lines 5890–5894: `inheritedSecret || looksSecretKey(tag) || (nameAttr != null && looksSecretKey(nameAttr)) || looksSecretKey(segment)` — computed from the uniquified `segment`, verbatim) → attributes → `childElements(element)` (line 5896, still after the attribute loop and before text, exactly as in `origin/main`) → text → children. Emission order into the accumulator (attributes in sorted order, then direct-text entry, then children depth-first in list order) is preserved. If any helper throws, both versions propagate out of `addDtsRealmNestedElement` with the same mutations already applied.

### (2) Attributes — `addDtsRealmNestedAttributes` (lines 5936–5960)

| Rule | Old | New | Same |
|---|---|---|---|
| Iteration | `for (String attribute : sortedAttributeNames(element))` | identical (line 5939) | yes |
| `Set` name skip | `if ("Set".equals(tag) && "name".equals(attribute)) continue;` | identical, `tag` passed in (line 5940) | yes |
| Null skip | `String value = attrValue(element, attribute); if (value == null) continue;` | identical (lines 5943–5946); empty-string values still emit | yes |
| Secret propagation | `attributeSecret = ownSecret \|\| looksSecretKey(attribute)` | identical (line 5950); `ownSecret` is the parent's precomputed boolean (which already includes inherited/tag/name/segment context), passed by value | yes |
| Emission | key `elementBase + "." + camelToken(attribute, attribute)`, label `elementLabel + " " + attribute`, `CATEGORY_SECURITY`/`SOURCE_DTS_REALM_XML`, value, `attributeSecret` | identical (lines 5951–5958), including the explanatory comment (lines 5947–5949) | yes |

### (3) Direct text — `addDtsRealmNestedText` (lines 5966–5976)

`StringUtils.trimToNull(directTextContent(element))` (line 5969) is direct text only — never flattened descendant text — exactly as before; the old inline comment stating this now lives in the helper Javadoc (lines 5962–5965), which has no code effect. The masking condition is verbatim (line 5971): `textSecret = ownSecret || (!children.isEmpty() && hasCredentialDescendant(element))`, with the same parentheses and short-circuit (`hasCredentialDescendant` is evaluated only when `ownSecret` is false and `children` is non-empty). Emission arguments (lines 5972–5974) are unchanged.

### (4) Children — `addDtsRealmNestedChildren` (lines 5983–5996)

- **`usedChildSegments` scoping:** `new LinkedHashSet<>()` at line 5986, created once per `addDtsRealmNestedChildren` call — i.e. once per `addDtsRealmNestedElement` invocation, shared only across that element's direct non-`SystemProperty` children, and fresh for every recursion level. Identical to the inline creation in `origin/main`; the parent's own `usedSegments` (from `addDtsRealmSet`, line 5817 passed at line 5823, or from the grandparent helper) is untouched.
- **Dispatch:** `for (int i = 0; i < children.size(); i++)` with `child = children.get(i)` (lines 5987–5988); `"SystemProperty".equals(localTag(child))` → `addDtsRealmProperty(child, elementBase, elementLabel, ownSecret, acc)` (lines 5989–5990; callee at lines 6004–6020 is untouched, so its `propertySecret = setSecret || (propertyName != null && looksSecretKey(propertyName))` logic is unchanged); else recurse `addDtsRealmNestedElement(child, elementBase, elementLabel, ownSecret, i, usedChildSegments, acc)` (lines 5992–5993). Note `siblingIndex = i` is the raw loop index even when earlier siblings were `SystemProperty` children (they consume an index position but no `usedChildSegments` entry) — identical to `origin/main`.

### Callers

All four helpers and the record are `private static` members of the same class with single call sites (lines 5885–5886, 5895, 5897, 5898); argument order/types match each helper signature. `addDtsRealmNestedElement`'s own signature is unchanged; its callers are `addDtsRealmSet` (line 5823) and the new self-recursion via the children helper (line 5992). Helper Javadoc (`{@link #addDtsRealmNestedElement}` references) resolves within the class and accurately describes each contract; no orphaned documentation was left above the parent (its Javadoc at lines 5865–5874 is preexisting and untouched).

## Cognitive-complexity plausibility

The issue row is `addDtsRealmNestedElement cognitive=28` (max 20). Directionally the reduction is credible:

- **Parent** (lines 5875–5899): no loops or branches at all now — only the `ownSecret` boolean expression. Low single digits.
- **`dtsRealmNestedIdentity`** (lines 5910–5929): three flat `if`s plus three ternaries (two nested inside branches, one at top level). Estimate ≈8.
- **`addDtsRealmNestedAttributes`** (lines 5936–5960): one loop, two nested `if`s (one with `&&`), one `||`. Estimate ≈7–9.
- **`addDtsRealmNestedText`** (lines 5966–5976): one `if` with a nested `||`/`&&` expression. Estimate ≈4.
- **`addDtsRealmNestedChildren`** (lines 5983–5996): one loop with one nested `if`/`else`. Estimate ≈3–4.

All plausibly land well under 20, but the exact arborist-metrics values are **unverified** because the CLI is absent on this host (see Suggestion 1). The new Javadoc claims only the historical structure ("formerly the if-chain at the head of `addDtsRealmNestedElement`") and asserts no new measured number — no doc overclaim.

## Tests / hard-gate scans

- **Behavioral tests:** no new tests, correctly — this is a behavior-identical extraction whose semantics are pinned by existing behavioral tests through the public `discoverDts()` path (`ConfigurationCatalogDtsSystemRouting9399Test`, fixture `DTS_REALM_XML` lines 96–140: `Arg > New(id=…)` beans with `Set` children, a `SystemProperty` under `set.config`, and the deeply nested `svcDb > set.dataSource > New(id=pool) > Set(password/apiToken/url)` chain at lines 128–136):
  - `New` id-token + attribute emission: `dts.realm.metadataLogin.class` = `org.eclipse.jetty.security.HashLoginService` (lines 574–576) — pins both the `metadataLogin` segment (id token, not class) and the `class` attribute emitted by the attributes helper on a `New` element.
  - `Set` text + `SystemProperty` dispatch: `set.config` direct text `"dts-realm.properties"` non-secret (lines 577–582), `systemProperty.name`/`default` (lines 583–590), `set.hotReload` (lines 591–594).
  - Secret propagation: `secretProbe.set.password`/`set.apiKey` masked (lines 595–601); `pwProbe.set.pw.systemProperty.default` masked via propagated secret context (lines 604–608).
  - Text masking via `hasCredentialDescendant`: `svcDb.set.dataSource` parent direct text force-masked with no raw credential in any field (lines 612–618); nested `pool` password/`apiToken` keys masked (lines 619–631); global-walk `dts.realm.pool.set.password` masked (lines 634–636); `nestedRealmCredentialUnderSetBeanIsMaskedInAllEmittedKeys` (lines 1174–1208) re-pins all emitted keys in list and export while `set.url` is still discovered (recursion, not suppression).
  These are behavioral key/value/secret assertions, not source grepping. The implementer's focused run of both DTS test classes was in flight at review time and was not rerun per host instruction; approval above is conditioned on it finishing green.
- **Cross-platform paths:** no filesystem/path code in the diff — no `Path`/`Files` changes, no separators, no temp/root assumptions. The `"."` joins are logical configuration-key segments (preexisting), not OS paths (patterns false-positive guard). PASS.
- **Security:** no logging added; no new emission; every masking boolean (`ownSecret`, `attributeSecret`, `textSecret`, `propertySecret`) is computed from the same inputs with the same short-circuiting. No secrets in code or fixtures added by this diff.
- **Change-class closure:** pure internal refactor of private helpers — no new beans, REST surface, WebUI, config keys, packaging, or product-docs companions required (pure-refactor exemption). No rule/instruction files touched, no suppressions added, no new source files.

## Findings

### [BLOCK] — none

No in-diff bugs. Semantic equivalence to `origin/main` holds for every branch: candidate/label strings per tag (including `New` id-else-class token, `Set` name-else-token label fallback, `Arg` index, other-tag camel token), `Set`-name and null attribute skips, secret propagation into attributes/text/`SystemProperty`/recursion, the direct-text masking condition with its short-circuit, child dispatch with per-invocation `usedChildSegments` scoping, and overall emission ordering are all preserved verbatim.

### Suggestion 1 (non-blocking) — cognitive values not re-measured

`ReadOnlyConfigDomains.java:5875` (and the four helpers at lines 5910, 5936, 5966, 5983) — the extraction plausibly brings every method under the max-20 threshold, but with `mkd-code-review` absent the new arborist-metrics numbers are unmeasured. The host should re-measure at PR gate / cycle-verify; if any row still exceeds 20 it remains a `complexity.cognitive` suggestion (p8 residual candidate), not a behavior defect, and does not retroactively block this diff.

### Suggestion 2 (non-blocking) — some preserved fallback branches are not pinned by a dedicated assertion

`ConfigurationCatalogDtsSystemRouting9399Test.java:96-140,574-636` — existing tests pin the `New`-with-id, `Set`-with-name, `SystemProperty`, and nested-credential paths, but no assertion covers (a) the `Arg` branch of the identity helper (the fixture's `<Arg>` at line 101 is discovered via the global `New` walk, not via nested-element recursion), (b) `New` token fallbacks (id null → class; both null → `"new-<index>"`), (c) `Set` name-null fallback (`"set-<index>"` token and label), (d) the other-tag branch (`camelToken(tag, tag)`), (e) `elementLabel` strings (keys pin the candidates, but no label assertions exist in this test class), or (f) duplicate nested-segment disambiguation under one parent (all fixture sibling names are distinct). All six behaviors are preserved verbatim by inspection above and the gaps are preexisting, so this does not block. Optional follow-up (same PR or later): one small fixture extension asserting the `Arg` key/label, a `New` without `id`, a nameless `Set`, and two same-named nested `Set`s, so a future edit to the helper cannot silently change them.

## Verdict

**APPROVE.** The extraction is behavior-identical to the former inline code for all inputs — candidate/label construction per tag, segment uniquification timing, `ownSecret` derivation, attribute skip/masking rules, direct-text masking, `SystemProperty`-vs-recurse dispatch, `usedChildSegments` scoping, emission ordering, and the record's component order are all preserved — existing behavioral tests pin the `New`/`Set`/`SystemProperty`/nested-credential semantics, and the cognitive reduction from 28 is plausible with re-measurement deferred to the host (Suggestion 1). This verdict covers the pre-commit gate for the exact uncommitted diff reviewed, conditioned on the implementer's running focused tests reporting green before commit and on no further edits to the diff after this review.

Reviewer made no production-code edits, ran no builds, and made no commit or push. The only reviewer-written file is this report. Worktree kept as-is (implementer's task worktree).
