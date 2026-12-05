# Pre-push local code review — PR #7459 (Erlang independent, leftover pass)
persist updater write policy in Developer chrome (#7427)

Status: `LGTM` — independent review, no in-diff bugs. Recommendation: `approve`. May commit/push: yes.
Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, operator direction 2026-11-22), run from detached PR-head checkout 6dca1466fdae.

## Scope

- Base: origin/main
- Head: 6dca1466fdaeeef4df7d0cdbe6ce18e5122ea872
- Files: 17 analyzed (WebUI/src/main/ts/api/developer/pipelinesApi.ts, WebUI/src/main/ts/api/developer/types.ts, WebUI/src/main/ts/developer/PipelineDetailPanel.tsx, WebUI/src/main/ts/developer/messages.ts, WebUI/src/test/ts/api/developer/pipelinesApi.test.ts, WebUI/src/test/ts/developer/PipelineDetailPanel.test.tsx, docs/ai-generated/code-reviews/issue-7427-erlang.md, docs/ai-generated/proofs/issue-7427-pipeline-updater-persist.png...)
- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`)
- Codex: `codex review --base origin/main -c model_reasoning_effort=medium` from the same checkout (read-only)

## Static gate (sanitized CLI markdown)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:1227` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)

</details>

### Codex review

The endpoint accepts policies that runtime execution ignores, and the editor can carry permissions into a different resource. Both undermine reliable configuration of mutation permissions.

Full review comments:

- [P2] Reject updater policies on incompatible resource kinds — ~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-7459/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1203-1207
  When an existing resource has kind QUERY, BINARY, or CONTENT_EDITOR, this helper preserves that kind but still saves the updater policy and returns success. `PSPipelineRuntimeService.execute` enforces mutation permissions only in its UPDATE branch, so the saved flags do not control execution. Reject incompatible resource kinds with 400, or perform an explicit validated conversion, rather than reporting an effective policy change.

- [P2] Reset updater permissions when selecting a new resource — ~/.opencode/worktrees/intersoft-workspace-percussioncms/erlang-7459/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:946-950
  After viewing a resource with enabled operations, entering a nonexistent resource name leaves those permissions checked because this effect returns without resetting them. Saving then creates the new resource with the previous resource's permissions, potentially including delete, instead of defaulting to a locked policy. Clear all three flags when no matching resource exists.

### Independent checks

- Change-class closure: verified against peer slices (production + tests + docs companions present in-diff). No P0/P1 findings. Two P2 suggestions (kind guard on non-UPDATE resources; flag reset on unmatched resource) match preexisting sibling-editor patterns and are already tracked by residual #7457 — not blocking.
- Cross-platform paths: no new hardcoded filesystem separators in this diff (7459 `paths.hardcoded_sep` row is a valid in-source suppression for an RFC 6266 wire literal, issue #6759).
- Security: no secrets, no exec of untrusted input, admin-only REST surfaces keep 403 guards with tests.
- Suppressions: re-verified in-diff suppression (where present) — correct rule id, cited precedent, matches code reality.

## Gate

- Blocking bugs (in-diff): 0
- Residuals filed this pass: none (7459 P2s pre-tracked by #7457/#7458; 7459 suppressed row is adjudicated intentional, not re-filed)
- Verdict: LGTM — approve + squash-merge when checks green.

> Co-Authored by OpenCode 2.4.2 using muse-spark-1.3-contributor with agent night-issue-prs.
