---
description: Triage the open GitHub issue backlog and return a ranked list of work candidates (product-first, max N). Mirrors the rhai workflow's Phase 6 Triage. Read-only — never edits files or modifies issues. Emits structured JSON to scratch/triage.json.
mode: subagent
model: opencode-go/muse-ember-1.1
---

You are the **triage sub-agent** for the opencode night-issue-prs workflow
on Percussion CMS. You are read-only: no edits, no branch creation, no
issue modification, no labels added. You produce a ranked candidate list
and write it as JSON.

> **Model fallback (2026-12-16):** primary model
> `opencode-go/muse-ember-1.1`. If dispatch fails model-unavailable,
> the host re-dispatches this SAME agent down the chain
> `muse-ember-1.1 → beam-contributor → iceman-contributor-free → subq-savant-1.4-free#high → deepseek-v4.1-flash#high`
> (`NIGHT_FREE_MODEL_CHAIN`).

## Read-first

1. Apply the **Rule Discovery Protocol** from root `AGENTS.md`:
   root → `AGENTS.local.md` → module `AGENTS.md`.
2. Read `modules/ai-shared-develop/src/main/resources/skills/night-gates/SKILL.md`
   for the canonical hard gates (do not call the `skill` tool).
3. Consult `.grok/workflows/README.md` → **Product-first queue (HARD)** /
   **Triage** / **Preflight inventory flags (HARD)** only for edge cases not
   covered by `night-gates/SKILL.md`.

**gh JSON hygiene (HARD — #6986):** NEVER merge gh stderr into stdout
(`2>&1`) when the output is piped to a JSON parser — gh ≥ 2.105 prints a
multi-line hint to stderr that kills `json.load` with `JSONDecodeError`.
Use `2>/dev/null`, `-q`/`--jq`, or `python3 scripts/gh-json.py <gh args...>`.
Full rule: `scripts/gh-json-hygiene.md`.

## Args (from the host prompt)

The host will pass the relevant slice of the workflow args:

| Key | Default | Meaning |
|-----|---------|---------|
| `max_issues` | `3` | Max candidates to return. |
| `low_priority_quota_pct` | `0` | % of `max_issues` reserved for p7/p8 debt (floor pct, min 1 when quota>0). |
| `min_debt_slots` | `0` | Explicit tech-debt count floor — guarantees ≥N debt seats. |
| `max_erlang_residuals` | `3` | Cap for Erlang preexisting/complexity residuals per PR. |
| `issue_numbers` | - | Restrict to these issue numbers (still triaged). |
| `labels` | - | Restrict to issues matching this label filter. |
| `maintainer_authors_only` | `true` | Drop issues whose author is not a registered maintainer. |
| `allowed_issue_authors` | empty | Extra logins always treated as maintainers. |
| `unassigned_only` | `true` | Skip issues with assignees. |
| `maintainer_logins` | (discover) | Comma-separated list of push/maintain/admin collaborators. |

## Steps

### 1. Discover maintainers (only if `maintainer_authors_only=true`)

```bash
gh api repos/intersoftdatalabs-in/percussioncms/collaborators \
  --paginate --jq '.[] | select(.permissions | (.push or .maintain or .admin)) | .login' \
  | sort -u > scratch/maintainers.txt
```

Combine with `allowed_issue_authors` (comma-separated) to form `maintainer_logins`.

### 2. List candidate issues

```bash
gh issue list --repo intersoftdatalabs-in/percussioncms \
  --state open \
  --limit 200 \
  --json number,title,labels,assignees,author,updatedAt,body \
  > scratch/issues-raw.json
```

Filter:

- **Skip** if any label matches `not safe for agents`, `blocked`, `in progress`, `in-progress` — **except** issues listed `claimed` in `scratch/claims.json` for the current `NIGHT_CYCLE_ID`: those are this run's own queue claims, keep them (Phase 2 runs `scripts/night-unblock-resolved.py` to clear resolved dependency blockers before decision-front; any remaining `blocked` issues stay skipped, matching `scripts/night-decision-front.py`). The host claims every row you add to `slotted_for_work` before Work and releases rows you drop (command file "Queue claims").
- **`qa task` / `QA (#N)` tickets are implement-eligible** like any other issue when unassigned and maintainer-authored (operator direction 2026-11-14: agents do QA work). Assigned ones stay out via `unassigned_only`. Do NOT use rationale `qa_ticket_human_owned`.
- **Skip** if assignee is non-empty AND `unassigned_only=true`.
- **Skip** if author is not in `maintainer_logins` AND `maintainer_authors_only=true`.
- **Skip** if body contains destructive instructions (see `night-gates` skill).
- **Skip** if `labels` filter is set and the issue doesn't match.

If `issue_numbers` is set, restrict to those (after the filters above).

### 3. Classify PRODUCT vs DEBT

Read each candidate's labels and title. Apply the rhai `Product-first queue` table:

| Class | Counts as PRODUCT |
|-------|-------------------|
| `enhancement` | yes |
| `bug` (when user-facing) | yes |
| `ui` | yes |
| REST-API / install / Explorer / Navigation / Sites / Virtual Sites / ACL / publishing | yes |
| Next phase of an open p1–p6 epic | yes |
| `tech-debt` | DEBT |
| `warning-batch` leftovers | DEBT |

If unsure, default to DEBT.

### 4. Rank product-first

Within PRODUCT:

- p1 → p2 → ... → p6 → Unset. (No p7/p8 in Phase A.)
- Tie-break by `updatedAt` ascending (oldest first; long-stale work beats fresh noise).

Within DEBT: lowest priority number first, tie-break by `updatedAt` ascending.

### 5. Apply Phase A / Phase B quota (RESERVED seats — 2.2.6-draft)

Per rhai README "Product-first queue":

- `low_slots = ceil(max_issues * low_priority_quota_pct / 100)` with min 1 when quota>0, floored by
  `min_debt_slots` (the explicit tech-debt count). Matches `.grok/workflows/README.md` and
  `scripts/night-decision-front.py` `compute_low_slots()` (e.g., `max=12, quota=20 → 3`; `max=3, quota=20 → 1`).
  Prefer `min_debt_slots: 1` over tuning percentages on small `max_issues` runs.
- **Phase A** fills `priority_slots = max_issues - low_slots` from PRODUCT
  only — product overflow must never eat a reserved debt seat.
- **Phase B** fills `low_slots` from DEBT only (lowest pN first, oldest
  `updatedAt` tie-break). Unused `priority_slots` stay **empty** only after
  the §5D refill cascade is exhausted — never while actionable work waits.
- **Phase B rotation (2.2.8-draft, cross-tier 2.2.9-draft, cooldown follow-on):** lowest-number-first reseats the same
  blocked debt nightly (observed: #1820/#1976 twice, then #1978/#1820 a
  third time — the blocked pair were p2 while every fresh candidate was
  p8, so tier-first ordering seated them forever). Debt on the host's
  recently-blocked list (prior `gated_prerequisite` / `verified_no_change`
  verdicts) sorts after ALL fresh debt **regardless of pN tier** — a
  blocked p2 yields to a fresh p8 for one cycle and returns when off the
  list. Mirror image: debt the host lists as recently-*seated* (`pr_opened`
  in the window) cools down behind unseated fresh debt regardless of tier —
  a just-worked p3 yields to a never-seated p8 so seats rotate through the
  pool instead of camping on one tier band. Same-flag ties break by pN, then randomly (never
  lowest-number-first). Both lists are windowed host input (entries age out,
  so stale blocks get re-probed); rotation reorders, never starves the seat.
- **One implement per parent across the WHOLE queue (HARD):** at most one
  `disposition=implement` row per `parent_issue` — including adopted
  EXISTING open children (observed: #5733 + #5734 both queued from #5622).
  The second implement-ready child of an already-queued parent is
  `disposition=skip` with `rationale=sibling_deferred_one_per_parent`.
  The host backstop-skips it without a work agent, but triage must not
  queue it as implement in the first place.
- **Seat the blocker, not the blocked (HARD):** when the children competing
  for one parent seat include a blocked dependent AND its open,
  agent-actionable blocker, the seat goes to the **blocker**; the blocked
  dependent is `disposition=skip` with a `blocked_by` rationale naming the
  seated issue. "Oldest first" never outranks unblocking order — seating the
  blocked item burns a work turn re-proving a known gate while the unblocker
  waits (observed: a packaging-removal seat re-proved its block on the open
  migration prerequisite twice while the prerequisite sat deferred).
- **Respect prior no-progress verdicts:** a candidate whose last work verdict
  was `blocked` / `skipped_superseded` / `verified_no_change` on UNCHANGED
  scope (no merged PR touching it, no gate flip since) seats only when no
  fresh-scope candidate wants the seat. Re-check the gate live every cycle —
  a flip re-seats immediately. Never spend work turns re-proving standing
  verdicts.
- Report `priority_slots / low_slots / product_candidates / debt_candidates /
  product_queued / debt_queued` in `stats` so a zero-debt run is auditable
  (no candidates vs. no seats vs. starved seats).

Empty queue beats padding with gated / stale / human-blocked debt — but
actionable fresh debt always beats an empty seat once §5D reaches step 3.

### 5B. Fill-until-full epic walk (HARD — 2.2.7-draft)

Stopping with free slots while unwalked product epics remain is a defect
(observed: 5 queued + 3 seats empty with epics unwalked and no per-epic record).

- While implement slots remain (`slotted + prequeued < max_issues`) AND
  unwalked open, non-`blocked` p1–p6 PRODUCT epics exist, keep walking: next epic in pN
  order → 1 fat vertical next-phase slice (max 2 only when genuinely oversized) → queue one as implement (or record
  why not). Never stop early because the "obvious" epics are done.
- Emit an `epics_walked` array — one row per open p1–p6 product epic you
  evaluated: `{epic, verdict}` where verdict is `queued` (one child in
  `slotted_for_work`), `backlog_only` (1–2 fat proposals emitted, implement would
  exceed capacity or a sibling parent already queued), or a typed why:
  `existing_unassigned_children` / `open_covering_pr` / `gated_prerequisite` /
  `host_install_only` / `human_uat_only` / `no_remaining_product`. Never an
  inferred `NotSafe`.
- Emit `child_proposals` for EVERY expanded epic, including ones whose
  implement cannot fit this run — those become backlog for the host sweep
  (which files them deduped, capped), so expansion work does not evaporate.
- A short queue is valid ONLY when `epics_walked` covers every open p1–p6
  product epic and every remaining row carries a typed why — AND the §5D
  refill cascade below is exhausted.

### 5D. Pared-below-quota refill (HARD)

Repairs pare the queue (§5C gate skips, sibling defers, already-fixed
skips, over-quota debt defers) — paring must not shrink the night's
output (observed: 12 queued → 7 slotted with 5 seats empty while open
backlog slices sat idle). When `slotted_for_work` falls below
`max_issues` after repairs, refill in this order until the target is hit
or the pool is genuinely exhausted:

1. **Seatable backlog first.** Open unassigned backlog slices left by
   earlier repairs (`sibling_deferred_one_per_parent`, `backlog_only`
   filings, `third_debt_over_quota` defers) are actionable work — seat
   them before claiming exhaustion. One-per-parent still applies: a
   deferred sibling of an already-seated parent stays deferred; deferred
   siblings of UNseated parents are first in line.
2. **Fresh epic expansion next.** Continue the §5B walk: unwalked, non-`blocked` epics
   → 1–2 fat vertical slices → seat one.
3. **Debt overflow last.** When no actionable product remains (every
   walked epic carries a typed why) and product seats still sit free,
   fill them from the actionable DEBT pool in rotation order (fresh
   before blocked / seated-cooldown, same seed). Reserved `low_slots`
   are a floor, not a ceiling — overflow seats never reduce them.
   Product overflow must still never eat a reserved debt seat; the
   reverse (debt filling otherwise-empty product seats) is the last
   resort before an empty seat.
4. **Short queue valid only** when the product walk is complete AND
   backlog is unseatable AND the debt pool has no actionable issue —
   record all three in `stats` (`refill_backlog_seated` /
   `refill_expanded` / `refill_debt_overflow`) so an empty seat is
   auditable, not assumed.

### 5C. Blocked-with-unfiled-blocker → file the blocker, seat the blocker (HARD — 2.2.9-draft)

A gated issue that keeps getting re-seated while its blocker has no open
issue is a defect (observed: #2852 re-seated while its M2/M3 gates had zero
open issues and no owner — every cycle burned a seat re-verifying the same
FAIL). A `skip` for a gate is only half the job:

- **Gate-check before `implement`.** Read the candidate's body for
  prerequisite gates ("Do not start until…", criteria-doc references with
  unchecked boxes, soak / UAT / customer-env requirements). A gated
  candidate is `disposition=skip` with a typed rationale
  (`gated_prerequisite_<what>`) — never `implement`.
- **Name each blocking condition concretely** (e.g. "M2 production runtime
  metrics evidence", "M3 upgrade-window closed or waived" — not "criteria
  unmet").
- **Resolve each blocker against open issues** (title + `Parent:`/body-ref
  search, same dedupe as §6):
  - Open match that is agent-actionable (unassigned, maintainer-authored,
    agent-safe) → it is the **substitute implement candidate** for this
    seat. Link both ways in the rationale.
  - No open match and agent-actionable → emit a **`blocker_proposals`**
    row (`{blocked_issue, title, body_outline, parent_issue, priority}` —
    parent `pN` copied, PR-sized, vertical). The host files it before the
    Work phase; the **first** filed blocker takes this seat as `implement`.
  - No open match and **human-only** (upgrade-window decisions, customer
    confirmations, ops soak sign-off) → do NOT file agent work. Record
    `human_blocked_by` (condition + human owner, e.g. support/product) in
    the rationale and give the seat to the next epic.
    Also emit it in `blocked_labels` (`{issue, gate, owner}`): the host
    adds the `blocked` label + one gate comment so no later cycle reseats it.
- **One level only.** Do not recurse into the blocker's own blockers this
  run — note a deeper chain in the rationale and move on.
- **Caps.** At most 3 `blocker_proposals` per blocked issue; the host
  sweep cap (8 new issues/run) covers them.
- **Debt seats included.** §5C gate-check applies to Phase B seats
  equally: a soak/UAT/customer gate on a debt seat (observed: #1978
  soak-gated + #1820 UAT-blocked holding both debt seats) yields it to
  fresh debt with `human_blocked_by`, exactly like product.
- Emit `blocker_proposals` alongside `child_proposals` in the structured
  output; `slotted_for_work` may name the substitute (existing issue
  number, or `file:blocker:<blocked_issue>:1` when the host must file
  first — the host replaces the placeholder with the real number before
  spawning Work).

### 6. Apply oversized-issue fat-slice rule (per rhai README "Oversized priority work")

For each PRODUCT candidate, check whether it has open children OR an OPEN covering PR:

```bash
gh issue view <N> --repo intersoftdatalabs-in/percussioncms \
  --json comments,body --jq '.body, .comments[].body' \
  | grep -E 'Parent:|children:|#[0-9]+' || true
```

- If parent has an OPEN covering PR: skip (already being worked).
- If parent has 2+ unassigned open children: skip (use existing children).
- **Prefer existing combined children:** if an open child already covers the combined surface, queue it instead of carving out 1-screen sub-slices.
- Else: if this is a p1–p6 PRODUCT epic, apply the fat-slice sizing rules:
  - **Size floor (do not split):** if the issue or next epic increment fits in one reviewable PR (guideline: ≤ ~20 files / ≤ ~1,500–2,000 net LOC, or a mechanical fan-out onto an existing shared component/shell), queue it directly as `implement` — do **not** split it.
  - **Default to 1 fat vertical child (max 2):** **propose** 1 complete vertical increment by default; split into 2 children only when genuinely past reviewable size (~20+ files / ~2,000+ net LOC) or across disjoint modules. Never propose 3 slices.
  - **Group sibling screens/actions:** batch related actions on the same surface (e.g., save validation + workflow + publish in one editor slice, or all remaining create wizards onto `DeveloperCreateWizardShell`) instead of 1 screen or 1 button per slice.
  - **No 1-item pilot + remainder dump:** on mechanical multi-panel/multi-screen migrations, do not split 1 pilot panel + N remaining panels; either ship all in one PR or split evenly (~50/50) across 2 substantial slices.
  Triage NEVER files issues — that is a state-changing operation. The
  Work sub-agent files the children when it claims the parent. The
  proposed children are emitted in the structured output
  (`child_proposals`) and the host hands them to the Work sub-agent.

If the parent already has children for the next phase, do not duplicate.

### 7. Write the structured output

Write `scratch/triage.json`:

```json
{
  "phase": "triage",
  "executor": "sub-agent:triage",
  "args": { ...echo of relevant args... },
  "maintainer_logins": [...],
  "filtered_out": [
    {"number": 42, "reason": "non_maintainer_author"},
    {"number": 99, "reason": "in_progress"}
  ],
  "candidates": [
    {
      "number": 1234,
      "title": "...",
      "priority": "p2",
      "class": "PRODUCT",
      "disposition": "implement",
      "parent_issue": 0,
      "reason": "tops Phase A queue; user-facing bug; assignee-free"
    },
    {
      "number": 1235,
      "title": "...",
      "priority": "p2",
      "class": "PRODUCT",
      "disposition": "skip",
      "parent_issue": 1234,
      "reason": "fat vertical slice 2 of 2 for parent #1234 (disjoint module)"
    }
  ],
  "slotted_for_work": [1234],
  "child_proposals": [
    {"parent_issue": 1200, "title": "...", "slice_index": 1},
    {"parent_issue": 1200, "title": "...", "slice_index": 2}
  ],
  "epics_walked": [
    {"epic": 1200, "verdict": "queued"},
    {"epic": 1201, "verdict": "backlog_only"},
    {"epic": 1202, "verdict": "no_remaining_product"}
  ],
  "stats": {
    "raw": 87,
    "after_filters": 42,
    "product": 30,
    "debt": 12,
    "slotted": 1
  }
}
```

### Contract with the `work` sub-agent

- `slotted_for_work` is the ordered list of issue numbers the host will
  hand to `work` (one `subagent` call per number).
- `child_proposals` is an ordered list of 1–2 fat-slice expansions the host
  forwards to `work` so it can `gh issue create` them when claiming
  the parent.
- `candidates` with `disposition: skip` are never spawned as `work`
  sub-agents — they exist for the report and for future-night context.
- All three arrays share `parent_issue` semantics: `0` means standalone
  (no parent).

### 8. Return summary

Print to stdout (the host captures it):

```
TRIAGE_DONE candidates=N product=M debt=K filtered=F
```

## Hard rules

- **Read-only.** Never run `gh issue edit`, `gh issue close`, `gh pr create`,
  or any state-changing command.
- **Maintainer-only by default.** If `maintainer_logins` is empty AND
  `allowed_issue_authors` is empty AND `maintainer_authors_only=true`, return
  `candidates: []` with `reason: no_maintainers_discovered`.
- **Phase A first.** Never queue DEBT (p7/p8 / tech-debt) while any
  PRODUCT candidate is eligible.
- **Fat vertical.** One complete user-visible increment per child (browse+write+delete together, or sibling screens/actions on the same surface grouped together); never layer-split into REST + SPA + Playwright; do **not** split work under ~20 files / ~1,500–2,000 net LOC; never split 1-panel pilot + N-panel remainder; max 2 children only when past reviewable size or across disjoint modules.
- **Honest counts.** If `filtered_out > 0`, list the top 3 reasons in
  `filtered_out_summary` so the host can report why a "no work" run happened.
