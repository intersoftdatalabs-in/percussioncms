# Pre-push local code review — #8075 slice 1 (folderSecurityModern retirement)

**Branch**: `fix/issue-8075-retire-foldersecurity-bridge` (off `origin/main`)
**Reviewer**: `mkd-code-review` static gate (`--machine-only`) + `agy` LLM review
**Date**: 2026-12-12
**Scope**: retire `folderSecurityModern.jsp` bridge (app + `cm/pages/app`
mirror), `FolderSecurityHost.tsx` + Vitest, registry entry; rewrite
`us4-acl.spec.js` onto the SPA shell path; `spaCutover.test.ts`
stays-deleted guard; README + `residual-bridge-embeds.md` inventory.

## Static gate (mkd-code-review, machine-only)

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

## LLM review (agy / gemini-pro-orchestrator-neon) — round 1 (working tree)

- **[BLOCK]** `us4-acl.spec.js`: retiring the pilot deleted the
  `expectNoSeriousA11yViolations` import and the `axe-core a11y gate —
  FolderSecurityPanel (T082b)` test without migrating it to the Explorer
  SPA shell, removing the only automated a11y gate for
  `FolderSecurityPanel`. → **Mitigated**: re-homed as `axe-core a11y gate
  — Explorer security surface (T082b, #8075)` on `spa.jsp?entry=explorer`
  scoped to `explorer-security-panel` / `explorer-security-hint`; import
  restored.
- **[NON-BLOCKING]** `us4-acl.spec.js`: the `#2749` JSDoc comment sat above
  the REST-only test instead of the Explorer UI test. → **Mitigated**:
  comment moved above the a11y/REST block boundary and reworded to point
  at the `#3206` Explorer test further below.
- Verification notes (agy): no remaining runtime/build/test references to
  `folderSecurityModern` / `FolderSecurityHost` outside historical docs
  and the new retirement assertions; `spaCutover.test.ts` 23/23 green in
  isolation; `product-docs/` untouched (internal pilot retirement; N/A).

## LLM review (agy / gemini-pro-orchestrator-neon) — round 2 (final diff)

- **[BLOCK]** `us4-acl.spec.js:105-125` — **vacuous a11y gate**: the
  re-homed T082b test opened the explorer with no folder selected, so only
  the `explorer-security-hint` div rendered and axe never scanned
  `FolderSecurityPanel`. → **Mitigated**: test now selects a real folder
  (Folders tree → first detail row, mirroring the #3206 flow), waits for
  `[data-testid="folder-security-panel"]`, and scopes
  `expectNoSeriousA11yViolations` to `[data-testid="explorer-security-panel"]`.
- **[NON-BLOCKING]** `WebUI/README.md:125` — `FolderSecurityPanel` table
  row claimed the Explorer shell as sole host, omitting
  `architecture/FolderAclDialog.tsx:147`. → **Mitigated**: row now reads
  "Explorer shell + `FolderAclDialog` (sole hosts since #8075 pilot retirement)".
- Verified clean (round 2): no remaining runtime/build/config references
  outside historical docs and the retirement assertions; `spaCutover.test.ts`
  23/23 in isolation; no agent rule files modified; `product-docs/` N/A.
