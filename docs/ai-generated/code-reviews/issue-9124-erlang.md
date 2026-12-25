## Summary

Machine analysis found **2** finding(s), **1** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 41 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 1
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:201 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `patchUser` cognitive=49 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:330 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `patchGroup` cognitive=26 (max 20), cyclomatic=16 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

`codex review` was unavailable (usage limit reached Dec 27, 2026); the agy fallback ran in
read-only plan mode. First agy pass findings and dispositions:

- **[BLOCK]** `projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:210` — When a PATCH operation list contains a `null` entry, line 207 handles `op == null` by setting `kind = ""`, but line 210 then dereferences `op.getOp()`, throwing a `NullPointerException` (returned as HTTP 500) instead of a SCIM 400 `invalidValue` error. Guard with `op == null ? null : op.getOp()`.
- **[BLOCK]** `projects/sitemanage/src/main/java/com/percussion/apibridge/ScimProvisioningAdaptor.java:231` — In `patchUser`, the `"groups"` handler treats `op: "add"` the same as `op: "replace"`, overwriting `working.setGroups(...)` with only the supplied values instead of merging them into the user's existing groups (causing silent removal of existing group/role memberships on SCIM PATCH `add`).

**Disposition of first-pass [BLOCK] findings (both fixed, regression tests added):**

1. Null PATCH operation dereferenced `op.getOp()` in the error message (500 instead of SCIM
   400) — fixed with null-safe access in `validatedPatchOperation`; covered by
   `patchUserNullOperationIs400Not500`.
2. User PATCH `groups` with `op:add` replaced membership instead of merging it (silent role
   loss) — fixed in `applyUserGroupsPatch` (add merges per RFC 7644 §3.5.2); covered by
   `patchUserGroupsAddMergesInsteadOfReplacing`.

**Second agy pass:** no [BLOCK] findings. Two [NON-BLOCKING] notes: (1) PATCH envelope — the
reviewed commit predated the `ScimPatchRequest` envelope DTO, which the final diff includes;
(2) `active=false` revokes sessions without persisting an inactive flag (documented behavior:
CMS has no user-enabled flag; DELETE deprovisions fully).
