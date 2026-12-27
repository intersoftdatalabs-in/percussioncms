<!--
  SPDX-FileCopyrightText: 2026 Intersoft Data Labs, Inc.
  SPDX-License-Identifier: Apache-2.0
-->

# Pre-push local code review — issue #9315

Erlang (`mkd-code-review analyze --pack percussion --format markdown --gate
advisory --git-base origin/main --machine-only`, sanitized) final round (round 3)
below. Rounds 1-2: round 1 flagged one blocking complexity bug
(`applyEmailsPatch` cognitive=43), fixed by extracting unfiltered/filtered/
dotted PATCH helpers in commit bf28af9408; round 2 was clean (0 blocking,
approve, one preexisting `patchUser` complexity suggestion). Round 3 remains
0 blocking / approve after the codex-round-1 fixes.

Independent LLM review: `codex review --base origin/main` (sanitized summaries
per round below). Round 1 P2s (primary-email promotion discarded; dotted
multi-value filters never matching) fixed in 21edc946d4. Round 2 P2
(filtered primary promotion) fixed in de1ae4bddf. Round 3 P2 (filtered
whole-entry multi-reference truncation) fixed in b218e0e3be with regression
tests; no codex round 4 was run (host cap: max 3 Erlang/codex rounds) — the
host Erlang re-review covers that final fix.

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 1 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:347 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `patchUser` cognitive=29 (max 20), cyclomatic=15 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:1100 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mergeEmails` cognitive=22 (max 20), cyclomatic=11 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review — round 1

The change silently ignores primary-email updates and accepts dotted filters that cannot match populated resources. Both defects were reproduced against the changed implementation.

Full review comments:

- [P2] Clear the previous primary flag when adding a primary email — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:1115-1122
  When an IdP adds a different email with `primary: true`, the merge retains the existing address's primary flag and appends the new primary. Since `primaryEmail()` returns the first primary address, `replaceUser()` persists the old address and silently discards the requested change. Clear the previous primary flag when an incoming address becomes primary; this affects both direct and pathless email adds.

- [P2] Evaluate the newly accepted dotted reference attributes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:1722-1725
  Filters such as `members.value eq "alice"` now parse successfully, but `groupFilterValues()` only supplies `members`, while `CompareNode` looks up the literal `members.value` key. Consequently, this query returns no groups even when Alice is a member. The newly accepted `groups.value` and `emails.type` user filters have the same mismatch. Implement any-entry evaluation for these dotted paths, or reject them rather than silently returning incorrect results.

### Codex review — round 2

Filtered email updates can silently lose a requested primary-address change. A targeted runtime probe confirmed that the original address remains selected after promoting another entry.

Review comment:

- [P2] Demote existing primary emails during filtered promotion — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:1057-1058
  When a PATCH first adds a secondary email and then replaces that filtered entry with `primary: true`, this replacement leaves the original email marked primary too. `primaryEmail()` subsequently selects the original address, so `replaceUser()` silently discards the requested promotion despite returning success. Demote other primaries when a filtered replacement or append introduces a primary email, as `mergeEmails()` already does.

### Codex review — round 3

Filtered membership PATCH operations silently truncate multi-reference payloads. A runtime probe confirmed that a replacement containing alice and charlie retains only alice.

Review comment:

- [P2] Preserve all reference values in filtered PATCH operations — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T143140Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:1213-1215
  When a filtered `members` or `groups` PATCH supplies multiple references, this branch silently discards every reference after the first. For example, replacing `members[value pr]` with `[{"value":"alice"},{"value":"charlie"}]` produces only `alice`; `charlie` is never provisioned despite a successful response. Preserve the complete replacement collection for whole-entry targets, and reject multi-value payloads for scalar `.value` targets rather than silently truncating them.
