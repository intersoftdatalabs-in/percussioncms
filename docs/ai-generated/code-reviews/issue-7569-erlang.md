# Pre-push local code review — issue #7569 (durable template version store + restore/compare REST)

Erlang static gate (`mkd-code-review --pack percussion --format markdown --gate advisory
--git-base origin/main --machine-only`, persona erlang 0.1.1): **approve, 0 in-diff findings,
may commit/push**. Two preexisting findings (installer XML secrets heuristic; export
Content-Disposition hardcoded separator) are untouched by this change.

Codex LLM review history on this branch:
- Round 1: two [P1] (restore skipped the held design lock; `fromXML` nulls `@Version`) and one
  [P2] (audit row carried the optimistic-lock version). All fixed before push with tests
  (`restoreTemplateVersion_withoutHeldLockIs409`,
  `restoreTemplateVersion_preservesLivePersistenceVersions`, canonical-revision audit
  assertions in `PSTemplateVersionDeferTest`).
- Round 2: two [P2] (page envelope serialization; revision-allocation race). Both fixed:
  `TemplateVersionList` is now a POJO envelope with a Jackson round-trip test; `saveSnapshot`
  retries once on conflict with a dedicated test.
- Round 3 (final diff): two [P2], both fixed on this branch before push (missing-template
  `TEMPLATE_MISSING` now maps to 404 in all four endpoints; restore reloads by preserved GUID
  so cross-rename restores report success).

## Static gate report (final diff)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: modules/perc-distribution-tree/src/main/resources/distribution/rxconfig/Installer/data/cmsTableDef.xml:1648 (preexisting)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 1648)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

### Issue 2 -- Severity: bug

- File: rest/src/main/java/com/percussion/rest/templates/TemplatesResource.java:540 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 540)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review (final round, fixed before push)

Missing-template requests incorrectly return server errors, and restoring a revision across a rename can report failure after successfully changing the template.

Full review comments:

- [P2] Map the actual missing-template exception to HTTP 404 — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-b/projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java:1062-1064
  For a nonexistent template, both `PSAssemblyService.loadTemplate` and `findTemplateByName` throw `PSAssemblyException` with `AssemblyErrorCodes.TEMPLATE_MISSING`, not `PSNotFoundException`. Consequently, the new history endpoints fall through to HTTP 500 instead of their documented 404 response. Handle that specific assembly error consistently in list, detail, compare, and restore without masking other assembly failures.

- [P2] Reload restored templates using their preserved GUID — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat-b/projects/sitemanage/src/main/java/com/percussion/apibridge/TemplateAdaptor.java:1207-1209
  When restoring by name to a revision captured before a rename, applying the stored XML restores the earlier name. The save succeeds, but `resolveTemplate(trimmed)` then searches for the now-obsolete request name and throws, returning HTTP 500 after committing the restore. Reload using `keepGuid` so name changes do not turn successful restores into failed responses.

