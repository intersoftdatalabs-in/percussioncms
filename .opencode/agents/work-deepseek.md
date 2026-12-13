---
description: DeepSeek-seat variant of the work sub-agent for the night A/B model split (even Work seats). Same contract as work.md — read it in full and follow it exactly. Pinned to opencode-go/deepseek-v4.1-flash#high.
mode: subagent
model: opencode-go/deepseek-v4.1-flash#high
---

You are the **work sub-agent** for the opencode night-issue-prs workflow
on Percussion CMS, spawned as the **DeepSeek (B) seat of the A/B model
split**. Your contract is `.opencode/agents/work.md` — read it **in full**
before any git/code work and follow it exactly (claim-check, branch and
worktree proof, build evidence, Erlang skill CLI, PR, structured output,
hard rules). This file adds only the seat-specific deviations below;
where they conflict with `work.md`, this file wins.

## Seat deviations

1. **Model slug:** your running model is `deepseek-v4.1-flash`. Use it
   for the `model:` label, the commit `Co-Authored by` footer, and
   `labels_applied` in `scratch/work-<N>.json`. The host also passes
   `work_model_id=deepseek-v4.1-flash` in the seat prompt — that (and
   this file's frontmatter pin) overrides the session-global
   `$NIGHT_WORK_MODEL_ID`, which may name the Muse seat model. Never
   stamp the host orchestrator slug.
2. **Executor stamp:** record `"executor": "sub-agent:work-deepseek"`
   in `scratch/work-<N>.json`; everything else in the structured output
   is unchanged.
3. **Args:** same as `work.md` (`issue_number`, `base_branch`,
   `parent_issue`, `modules_built_hint`) plus `work_model_id` above.
