# Pre-push local code review — issue #8290 (child of #4530)

Content Browser search-in-picker (`enableSearch`) SPA home: Assembly +
Explorer slot-add pickers enable search; the two retired pilot
regressions (`@content-browser-search`, `@issue-3714`) are ported onto
the slot-add home in `host-asset-picker.spec.js`.
Branch: `fix/issue-8290-content-browser-picker-search`. Static gate
clean; LLM review (agy, second pass) verdict: no actionable regressions.

First `agy` pass found 1 [BLOCK], fixed before push:

- Explorer slot-add overlay (`explorer-slot-add-dialog`) is a fixed
  `inset: 0` flex container with no overflow, so the newly mounted
  search row could push Cancel/Confirm below the viewport. Fixed with
  `overflowY: "auto"` (parity with AssemblyHost `.dialogPanel`) plus a
  Vitest guard; bundle re-deployed and the search Playwright leg
  re-verified green on the final bundle. Second `agy` pass: no
  actionable regressions.

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions.

Verified across the 7 changed files against `origin/main` (`2776c7f286`..`0673a2c5c5`) and repo `AGENTS.md`:

- **Production UI** ([AssemblyHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/WebUI/src/main/ts/assembly/AssemblyHost.tsx#L2232-L2237), [ContentExplorerShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L6796-L6816)): Both slot-add `<ContentBrowser>` hosts enable `enableSearch`, and the Explorer fixed overlay adds `overflowY: "auto"` with `alignItems: "flex-start"` so Cancel/Confirm remain reachable without top clipping. The two Architecture pickers remain browse-only as documented.
- **Unit tests** ([AssemblyHost.slotAdd.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/WebUI/src/test/ts/assembly/AssemblyHost.slotAdd.test.tsx#L86-L99), [ContentExplorerShell.slotAdd.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.slotAdd.test.tsx#L187-L197)): Verified passing (`vitest run`: 2 files, 6 tests passed); assert `data-enable-search="true"` on both hosts and `overflowY === "auto"` on `explorer-slot-add-dialog`.
- **Playwright coverage** ([host-asset-picker.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/modules/perc-qa-automation/frontend/tests/host-asset-picker.spec.js#L265-L471)): Satisfies the WebUI Playwright gate with `@content-browser-search` (no-400 + a11y) and `@issue-3714` (search Open → Confirm → dialog closes, console/pageerror-clean).
- **Docs** ([product-docs/8.2/admin/content-explorer.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/product-docs/8.2/admin/content-explorer.md#L1526-L1539), [WebUI/README.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane2-a/WebUI/README.md#L112-L126)): Satisfies the `product-docs/` hard gate without altering frontmatter `id:` values; no agent rule files were touched.
