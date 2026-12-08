# Erlang review — PR #7925 (fixes #7920, parent #1690)

**Status: LGTM — approve.** No in-diff blocking bugs. Static gate clean
(0 blocking), Codex recorded with zero blocking findings
(1 × [P1] adjudicated non-blocking — documented literals-only contract,
1 × [P2] recorded as follow-up debt).
Erlang 0.1.1 · `mkd-code-review 0.6.0` · `--machine-only`
(no Ollie/local LLM per operator direction; no paid fallbacks).
Reviewed head `bb9d4f52f7` vs `origin/main`.

## Verdict

- **Recommendation: approve. May commit/push: yes.**
- `bugs_found` (in-diff blockers): **none**.
- Change class `rest DTO + sitemanage apibridge + WebUI chrome + product-docs + Playwright`
  ships its **full companion closure** (see Manual review).
- Preexisting machine rows in touched files do **not** block; handled as
  residuals below (2 new: 1 × p7, 1 × p8; 1 reused: #7923).

## Scope

- Diff: 17 files, +1855/−71. Touched: `rest` DTOs + `RelationshipTypeJsonReader`
  + `RelationshipTypeResource` (OpenAPI), `projects/sitemanage`
  `RelationshipTypeAdaptor`, WebUI api/types/panel/messages + Vitest,
  Playwright `developer-relationship-type-editor.spec.js`,
  `product-docs/8.2/admin/developer-relationship-types.md`,
  plus the author's own `docs/ai-generated/code-reviews/issue-7920-erlang.md`.
- No agent-rule files, no workflow/config changes, no secrets, no new
  filesystem-path code.

## Static gate (sanitized `mkd-code-review --machine-only`)

## Summary

Machine analysis found **11** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 6 finding(s); preexisting: 5
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:53 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 53)
- Status: open

### Issue 2 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:54 (preexisting)
- Rule: `paths.hardcoded_sep`
- Status: open

### Issue 3 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReaderTest.java:65 (preexisting)
- Rule: `paths.hardcoded_sep`
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:537 (preexisting)
- Rule: `complexity.cognitive`
- Description: Function `writeBody` cognitive=20 (max 15), cyclomatic=13 (max 15)
- Status: open

### Issue 5 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/relationshiptypes/RelationshipTypeJsonReader.java:165 (preexisting)
- Rule: `complexity.cognitive`
- Description: Function `overrideFromNode` cognitive=22 (max 15), cyclomatic=19 (max 15)
- Status: open

### Suppressed Findings (6)

- `paths.hardcoded_sep` on `RelationshipTypeJsonReaderTest.java:112,114,131,143,155,167`
  — adjudicated intentional (issue #7920): slashes are the CMS extension-ref
  logical path, not an OS path (same class as #5898/#5910). Verified: each
  suppression sits on the flagged sink line with issue + precedent cited. **Gate exemption accepted.**

Erlang assessment of preexisting rows: Issues 1–3 are the **same adjudicated FP
class** as the suppressed in-diff rows (CMS `Java/...` extension-ref literals in
test JSON, not filesystem paths) but lack the inline suppression comments —
filed as one p7 residual (add the missing annotations). Issue 4 (`writeBody`)
is already tracked by #7923 — reused, no duplicate. Issue 5
(`overrideFromNode`, grown by the hand-bound `conditions`/`clearConditions`
parsing) filed as one p8 residual.

## Manual review (strict gate)

**Change-class closure — complete.** Peer-companion check against the
rest↔sitemanage adaptor surface:
- rest wire DTOs (`functionParams`/`addEffect`/`removeEffect`,
  `conditions`/`clearConditions`) + `RelationshipTypeJsonReader` hand binding
  (array + singleton-object + empty-array-distinct-from-omitted) + PUT OpenAPI
  description update. ✅
- sitemanage apibridge: `copyEffect`/`copyCloneOverride` round-trip params and
  rule lists via shared `copyRuleConditions`/`copyParamTexts` helpers;
  `applyEffectEdits` create/delete/match-only-400 semantics;
  omitted-conditions carry stored rules; text-identical saves retain stored
  `IPSReplacementValue` types verbatim (`paramTextsEqual`,
  `overrideConditionsMatch`). ✅
- No reactor edge added (sitemanage→rest direction preserved); `@PSSiteManageBean`
  pattern unchanged. ✅
- WebUI chrome (add/remove rows, per-effect function-properties editor,
  per-override condition editor, tombstones, dirty/validation gates
  `developer-rt-effect-identity-incomplete` /
  `developer-rt-clone-cond-incomplete`) + `product-docs` procedures + Limits
  update + OpenAPI text. ✅

**Behavioral tests — blocking bar met at every layer:**
- rest: `RelationshipTypeJsonReaderTest` (conditions bind / `[]`-vs-omitted /
  `clearConditions` / add-remove-param flags) + serial/deserial round-trip. ✅
- sitemanage: param round-trip/edit/omit/clear, add-creates/remove-deletes +
  400 cases (missing ref, duplicate add, unknown remove), **plus**
  `DynamicValue` (non-literal `IPSReplacementValue`) tests proving stored
  dynamic types survive text-identical saves for both params and clone
  conditions — direct regression cover for the pre-fix Codex [P1]s. ✅
- WebUI Vitest: `coerceParamTexts` verbatim empty/whitespace preservation,
  boolean-connector round-trip, clone-condition save/incomplete-gate,
  effect add-via-`addEffect` and remove-via-tombstone flows. ✅
- Playwright: 2 new H2 journeys (effect add→param round-trip→remove; override
  condition add→round-trip→clear) with console-clean + `server.log`
  assertions; PR cites C5 live proof 10/10 green on the lane-a cell. ✅

**Cross-platform paths — clean.** No new filesystem path construction. New
literals are CMS logical paths (`Java/global/...` extension refs, condition
variable names), URL/JSON shapes, or testids — all correctly `/`. No
`/tmp`/`C:\` roots, no `:`/`;` path-list splits, no line-ending-sensitive
assertions added. ✅

**Security / footguns — none new.** No secrets/tokens. `PSExtensionRef`
parse failures → `IllegalArgumentException` → existing 400 mapping (no
swallowed exceptions; error paths throw with match-identifying messages).
`addEffect` on an existing ref is 400 (create-only); `removeEffect` unknown
match is 400; duplicates (incl. within-request via `addedRefs` + matched-add)
are 400. Admin-only design-write path unchanged. ✅

**Non-blocking suggestions (do not gate):**
- Docs could state explicitly (as Limits already does for function params)
  that *editing* a Workbench-created dynamic condition row rebuilds it as
  literals — currently implied by the literals-only contract, not spelled out.
- Codex [P2] ordering edge (remove + re-add same extension in one save → 400):
  clear error, no data loss; filed as follow-up.

## Codex review (read-only `codex review --base origin/main`, medium effort)

Sanitized Codex stdout (worktree prefix relativized):

> New clone conditions do not resolve field variables, and replacing an effect
> within a single save fails because additions precede removals. These affect
> the functionality introduced by the patch.
>
> Full review comments:
>
> - [P1] Preserve field bindings when constructing clone conditions —
>   `projects/sitemanage/.../RelationshipTypeAdaptor.java:590-591`. Adding a
>   clone condition such as `sys_title = yes` calls `toConditionRules`, which
>   constructs the variable as `new PSTextLiteral("sys_title")`; execution
>   therefore compares constant strings instead of reading the item's title.
>   Likewise, changing only the value of an existing dynamic condition converts
>   its field binding into a literal. The text-identical preservation branch
>   does not protect these edits.
>
> - [P2] Submit effect removals before replacement additions —
>   `WebUI/.../RelationshipTypeDetailPanel.tsx:555-557`. Removing a persisted
>   effect and adding the same extension before saving submits the `addEffect`
>   row before its removal tombstone; sequential server processing 400s on the
>   duplicate and the removal is never reached.

### Erlang adjudication

- **[P1] → recorded, NOT blocking.** Mechanism is accurate, but it demands
  typed-operand resolution that contradicts the documented, issue-scoped
  contract: the chrome expresses **literal** clauses only; variable/context-bound
  bindings stay Workbench-side (product-docs Limits + DTO `@Schema` +
  `toPsConditional` shared with the already-merged effect-conditions path,
  which literalizes identically — this is class-level parity debt, not a new
  in-diff defect). The genuinely new hazard (clobbering stored dynamics on
  *unrelated* saves) **is** mitigated via `paramTextsEqual` /
  `overrideConditionsMatch` retention branches with `DynamicValue` behavioral
  tests. Requiring full operand-type round-tripping here would retroactively
  block already-merged slices; correctly tracked as future debt, not a gate.
- **[P2] → recorded, NOT blocking** (P2 never blocks per §4a). Genuine UX
  leftover with a clear 400 message and no data loss; filed as follow-up issue
  (see Residuals). Codex verdict line: **zero in-diff P0, zero blocking P1.**

## Residuals / follow-ups (preexisting + Codex leftovers; never merge blockers)

- Reused: #7923 (`writeBody` complexity.cognitive — same file+rule, line
  shifted 477→537 by this PR's growth). No duplicate filed.
- New (filed with this review, links in `residual_issue_urls`):
  - p7: preexisting `paths.hardcoded_sep` test literals
    (`RelationshipTypeJsonReaderTest.java:53,54,65`) — same adjudicated FP
    class, missing inline suppressions.
  - p8: preexisting `complexity.cognitive overrideFromNode`
    (`RelationshipTypeJsonReader.java:165`) — hand-bound
    conditions/clearConditions parsing grew it past the cap.
- New follow-up (Codex [P2]): remove + re-add same effect in one save → 400
  ordering; submit tombstones first or process removals before additions.

## Checks (one snapshot at review time)

- `QA wiring (dry-run / unit / static / list)`: pass. `product-docs build smoke`:
  pass. `signed-commits` (ubuntu + windows): pass. `Detect language changes`:
  pass. `Analyze (java-kotlin)` / `Analyze (javascript-typescript)`: pending at
  snapshot — re-verified green before merge (see merge evidence).
- `H2 qa-up + Playwright (live)`: skipping (repo-gated); covered instead by the
  PR's C5 live proof (lane-a H2 cell, 10/10 journeys green, console-clean,
  `server.log` 0 ERROR/FATAL).

> Co-Authored by OpenCode 2.6 using muse-spark-1.3-contributor with agent night-issue-prs.
