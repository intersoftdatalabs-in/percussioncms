# Erlang pre-push review — issue #9712

Branch: `fix/issue-9712-explorer-list-columns-persistence` vs `origin/main`.
Machine gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama per operator direction 2026-11-22), sanitized via `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

Round 2 (final tip) — sanitized `codex review --base origin/main -c model_reasoning_effort=medium` stdout:

The reset flow can delete the wrong folder's customization after navigation and loses keyboard focus on request failure. The existing 38 focused tests passed, but two additional regression probes reproduced these UI defects; the new strings also omit supported translations.

Full review comments:

- [P2] Bind reset confirmation to the folder that opened it — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/contentExplorer/ExplorerListColumnsPanel.tsx:167-170
  If the user opens reset confirmation for folder A and navigates to folder B, the confirmation remains open because the shell reuses this component without a key. Confirming then reads the updated `folderPath` and deletes B's saved columns instead. Clear confirmation when the folder changes or capture and validate the confirmed folder; also prevent a pending reset response from clearing another folder's displayed columns.

- [P2] Restore focus after the reset trigger becomes enabled — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/WebUI/src/main/ts/contentExplorer/ExplorerListColumnsPanel.tsx:184-186
  When DELETE fails, `closeResetConfirm()` tries to focus the Reset button while `busy` still disables it. The focus attempt is ignored, and removing the confirmation leaves keyboard focus on the document body. A focused regression test reproduces this. Restore focus after the enabled state is committed, consistent with the Explorer keyboard-accessibility requirement in [WebUI/AGENTS.md:165](WebUI/AGENTS.md#L165).

- [P2] Backfill reset strings for the supported locale matrix — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-stonemonkey-20261231T060344Z/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx:32213-32218
  All three new reset strings contain only `en-us` and `lou` translations. Users in otherwise translated locales such as German, French, and Spanish therefore receive English reset controls and confirmation text. Backfill these keys using the translation pipeline required by [modules/perc-i18n/AGENTS.md:291–293](modules/perc-i18n/AGENTS.md#L291-L293).

Round 1 disposition: one accessibility P2 (move focus into the reset `alertdialog`, restore on cancel) — **fixed** in commit `edcf4b9503` with focus assertions in the cancel Vitest; one localization P2 (21-locale backfill) — filed as residual #9725 (see below), not blocking per the P2-records-only rule and the seat direction to keep TMX additions minimal/en-lou for this overlapping-TMX cycle.

Round 2 disposition: folder-binding P2 (confirmation must target the folder that opened it; mid-flight navigation must not blank another folder) and focus-after-busy P2 — **both fixed** in commit `7d2ff291aa` with regression tests (folder-change clears the confirmation and rebinds; failed reset restores focus to the Reset trigger after busy clears). The repeated locale-backfill P2 is residual #9725. No [P0]/[P1] findings in either round; static gate on the final tip is clean (0 findings, approve).

Skipped LLM stages: none beyond `--machine-only` for the static analyzer (per operator direction); Codex ran in both rounds.
