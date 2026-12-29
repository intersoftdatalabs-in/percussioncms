# Erlang pre-commit review — #9509 confirm-discard epoch guard

**Status: cli-unavailable, manual review**
**Gate verdict: APPROVE (LGTM for commit of this exact diff) — no [BLOCK] findings**

## Scope

- Worktree branch: `fix/9509-confirm-discard-epoch`, base `origin/main` (HEAD == `origin/main` at review start; the change is uncommitted). Issue #9509.
- Diff reviewed: `WebUI/src/main/ts/assembly/AssemblyHost.tsx` (+12/−0) and `WebUI/src/test/ts/assembly/AssemblyHost.translations.test.tsx` (+31/−2). No other files.
- Persona/CLI: the canonical Erlang persona install and the `mkd-code-review` CLI are not present on this host (`mkd-code-review` not on PATH; canonical `ERLANG.md`/`PATTERNS.md` install absent), so per the Erlang failure-mode rule this is a manual review against the in-repo pointer (`modules/ai-shared-develop/src/main/resources/agents/erlang-code-review.md`), the strict gate (block only on real in-diff bugs, missing/vacuous behavioral tests, or non-portable path/file I/O), and the #9167/#9449 manual-review precedents in this directory. No CLI stdout existed, so there was nothing to pipe through `scripts/sanitize-erlang-review.py`; this report contains no raw CLI output, home paths, or provider identifiers.
- Independent LLM review (`codex` primary / `agy` fallback): unavailable on this host (neither binary on PATH). Recorded as unavailable, not blocking this pre-commit verdict when the manual gate is clean.
- Evidence relied on (implementer-run, **not rerun** at reviewer instruction — no builds were executed in this review): spec 9/9 pass, `tsc` clean, and a mutation check showing the extended test fails with the TSX change reverted.

## What changed

`confirmDiscardForLeave` (`AssemblyHost.tsx:7191–7213`) now captures `lifecycleGenRef.current` and `activeContentIdRef.current ?? ""` (:7202–7203) **before** awaiting the unsaved-changes confirm, and after an approving resolution re-checks `lifecycleRequestStale(genAtConfirm, itemAtConfirm)` (:7208–7210), returning `false` without calling `discardUnsavedSessionEdits()` (:7211) when stale. Previously the discard ran unconditionally on approval and only the callers' post-confirm stale checks prevented acting on the next item — too late, because the discard itself (the destructive step) had already executed against the new item's session state.

## Checks requested by the dispatch, verified independently

### Epoch capture correctness — refs exist, capture point is right

- `lifecycleGenRef` is declared at `AssemblyHost.tsx:1527` (`useRef(0)`, "bumped per item so late lifecycle responses never land on the next item") and `activeContentIdRef` at :2039–2040, mirrored from the `contentId` prop on every render (`activeContentIdRef.current = contentId != null ? String(contentId) : null`). Both are initialized at the top of the component body, long before `confirmDiscardForLeave` (:7191) can be invoked from any event handler. No TDZ/existence issue.
- Capture is placed after the clean-session fast path and **before** the `await`, so the captured pair is exactly the epoch/item the confirmation was presented for. Correct ordering — a capture after the await (the #9368 anti-pattern noted at :1536–1537) would read the new item's epoch and validate as fresh.

### `lifecycleRequestStale` hoisting/semantics

- `lifecycleRequestStale` (:7221–7226) is a `function` declaration in the component body. Function declarations hoist within their scope, and `confirmDiscardForLeave` is only *called* after render commits (from lifecycle handlers), so calling it at :7208 — textually before its declaration — is sound. Its semantics are the pre-existing predicate used by every caller: `gen !== lifecycleGenRef.current || activeContentIdRef.current !== itemId`. The new use adds no new predicate; it reuses the established one at the one place that previously lacked it.
- The `?? ""` coalesce at :7203 mirrors the existing capture idiom at :9099–9100. Edge case: if there is no live item (`activeContentIdRef.current === null`), the captured `""` never equals `null`, so the guard is permanently stale → fail-closed `false`, no discard. That is safe (there is no item session to discard for, and `handleCancelFields` also early-returns on null `contentId`), and every real call site guards `contentId == null` before invoking (e.g. :7320, :7339). Non-blocking nit at most; fail-closed is the right direction.

### Fail-closed on navigate-away-and-back

- Away (A→B): both disjuncts trip — the per-item reset effect bumps `lifecycleGenRef.current += 1` (:2345, effect keyed on `contentId`, deps ending :2441) and `activeContentIdRef` no longer equals the captured id. The ref mirror is assigned during render (:2040), so even navigation whose reset *effect* has not run yet is caught by the item disjunct.
- Away-and-back (A→B→A): the item id matches again, but the generation has been bumped twice, so the gen disjunct trips. This is precisely why capturing the generation (not just the item id) is necessary, and it works because the bump lives in the same per-item effect, not in a handler that could be skipped. Unmount also bumps (:2448–2452), so a confirmation resolving after unmount is stale too.
- Check-and-discard atomicity: there is no `await` between the stale check (:7208) and `discardUnsavedSessionEdits()` (:7211); the synchronous sequence cannot interleave with a navigation render/effect, so no window opens between "validated fresh" and "discarded".

### Clean-session fast path unchanged

- `if (!sessionDirtyRef.current) return true;` (:7192–7194) still runs first, before capture and before any confirm prompt. Clean lifecycle actions continue immediately with no prompt, no capture, and no new failure mode. Repeated calls after a discard (copy/recycle flows call `confirmDiscardForLeave` up to three times) hit this fast path exactly as before — no double prompt, no double discard.

### Production dialog path (`resetKey`) unaffected

- Production wiring passes `contentId` as `resetKey`: `useExplorerConfirmDialog("assembly-lifecycle-confirm", contentId)` (:1304–1307). On item change its effect resolves any pending confirm `false` and clears the dialog (`useExplorerConfirmDialog.tsx:90–101`, #9368). So in production a navigate-away resolves the promise `false` and the guard returns at :7205–7207 before the new check is even reached; on the same item an explicit approval passes the new check (gen and item unchanged) and discards exactly as before. The new guard is defense-in-depth that makes the invariant hold at the discard site itself for every confirm seam — notably the injectable `confirmDiscardUnsaved` prop seam (:7204), which has no `resetKey` auto-cancel. No production behavior change on the happy path.

### All call sites benefit, no double-discard regression

- All seven call sites use the same shape `!(await confirmDiscardForLeave()) || lifecycleRequestStale(gen, itemId)` → abort: variant switch (:7325–7330), rename (:7363), copy pre-check (:7522–7527), copy landing (:7561–7566), recycle pre-check (:7700–7705), recycle re-confirm (:7738–7743), and recycle post-DELETE re-check (:7750–7758). A stale `false` short-circuits the first disjunct and aborts identically; a fresh approval proceeds identically. Each invocation captures its own epoch at entry, so the recycle/copy re-confirmations (which exist to catch edits made *during* an in-flight request on the same item, gen unchanged) are not spuriously blocked — same item + same gen still validates and discards.
- `discardUnsavedSessionEdits()` (:7211) remains the single discard site, called at most once per `confirmDiscardForLeave` invocation and only after both approval and freshness. Callers never discard themselves, so preventing the call here cannot strand a caller that assumed a discard happened — fresh path still discards, stale path aborts the caller via the returned `false`.

### Test non-vacuity (`AssemblyHost.translations.test.tsx:307–393`)

- Choreography is the honest reproduction: dirty item 42 → open variant confirm with a manually-resolved `confirmDiscardUnsaved` seam → assert confirm called once (:342–344) → navigate to item 46 while pending (:350) → dirty item 46 state-aware (:359–377, only toggling panel/group if actually collapsed, then `waitFor` on `assembly-session-dirty` so the precondition is proven dirty *before* approval) → resolve `true` inside `act` (:378–381).
- The new assertions (:385–389) target the discard side effect specifically — session still dirty and the metadata field value still `"Draft for item 46 must survive"` — which is distinct from the pre-existing navigation guard (staying on 46 / never loading 43, :382–392, already passed before this fix). Without the TSX guard, the stale approval would run `discardUnsavedSessionEdits()` and clear the dirty flag/metadata draft, failing :385–389. This matches the implementer's reported mutation check (test fails with TSX reverted); not rerun here per instruction, but the failure mechanism is verified by reading `discardUnsavedSessionEdits`/`handleCancelFields` (:7119–7183).
- Behavioral, not source-grepping: asserts observable UI state (dirty testid + controlled input value) across a real navigation, which is stronger than a mock-call count.

## Other hard-gate scans

- **Cross-platform paths:** no filesystem/path code in the diff. PASS.
- **Copyright headers:** no new files; no header changes needed. PASS.
- **Change-class closure:** internal guard hardening inside one component; no new props, beans, REST surface, config keys, or packaging. No rule/instruction files touched. No suppressions added, no secrets, no native `confirm` introduced (in-app dialog only, :7188).
- **Product documentation:** N/A — no operator-visible behavior change on any production path (production dialog already failed closed via `resetKey`); the fix closes a seam-only data-loss window. Pure internal hardening exemption applies.
- **Playwright:** not required for this slice — the defect is unreachable through the production dialog (item change auto-resolves `false`), so no live-CMS spec could exercise the stale-approval window; the Vitest seam test is the correct and only honest layer for it. The #9403 translations spec already covers the production variant-switch flow.
- **Residuals:** no preexisting machine findings were collected in this manual review (CLI absent); nothing to file.

## Findings

### [BLOCK] — none

### Suggestion 1 (non-blocking) — isolate the gen disjunct with an A→B→A test

`AssemblyHost.translations.test.tsx:307–393` — the stale test changes both the item and the generation, so it does not isolate the generation disjunct of `lifecycleRequestStale` (:7223). The away-and-back case (item id identical again, gen bumped twice at :2345) is proven by inspection above, but a dedicated A→B→A variant of this test would pin it against a future refactor that drops the gen capture and keeps only the item check. Optional follow-up; not a commit blocker.

### Nit — `?? ""` makes the no-item case permanently stale

`AssemblyHost.tsx:7203` — correct fail-closed direction and consistent with :9100, noted only so a future reader does not "fix" it into a null-equals-null pass. No change requested.

## Verdict

**APPROVE.** The epoch capture is taken before the await from refs that exist and are maintained at those points (:1527, :2039–2040); `lifecycleRequestStale` is a hoisted function declaration with unchanged semantics (:7221–7226); navigate-away and navigate-away-and-back both fail closed without discarding; the clean fast path (:7192–7194) and the production `resetKey` dialog path (`useExplorerConfirmDialog.tsx:90–101`) are behaviorally unchanged; all seven call sites benefit with no double-discard or double-prompt regression; and the extended test is behavioral and non-vacuous against the discard side effect. Implementer evidence (spec 9/9, `tsc` clean, mutation check failing on revert) was relied on as instructed and not rerun. This verdict covers the pre-commit gate for the exact uncommitted diff reviewed; PR-stage checks and the independent LLM review recorded above remain the host's steps at PR time.

Reviewer made no production-code edits, no commit, and no push. Worktree kept as-is (implementer's task worktree; uncommitted change under review).
