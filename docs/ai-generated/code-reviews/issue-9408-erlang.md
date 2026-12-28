## Summary

Machine analysis found **4** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 17 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/extension/PSExtensionHandler.java:603 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 603)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java:312 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateExtension` cognitive=21 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java:430 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `buildDef` cognitive=27 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java:223` -- *Justification*: : adjudicated FP (issue #8261, precedent #6325/#5898/#5910/#5927) (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

_codex review unavailable: usage limit reached; fallback `agy --mode plan --model gemini-helium-low`._

**no actionable regressions**

All in-diff changes across the REST DTO (`Extension`), adaptor (`ExtensionAdaptor`), extension definition/handler (`PSExtensionDef` / `PSExtensionHandler`), WebUI (`extensionsApi.ts`, `types.ts`, `ExtensionDetailPanel.tsx`, `messages.ts`), i18n TMX, Playwright E2E, unit tests, and `product-docs/8.2/admin/developer-extensions.md` are clean, well-scoped, and properly tested.

- `restoreRequestParamsOnError` uses a transient `*Specified` flag marked `@JsonIgnore` / `@XmlTransient` so partial PUTs preserve the stored value when omitted.
- `suppliedResources` uses `setSuppliedResourcesExplicit(...)` + `applySuppliedResources(...)` so REST Admin writes (including explicit clears) are not overwritten by `getResources(def)` while keeping the classic XML/package install path unchanged.
- `wrapExtensionForWire` handles JAXB empty-array drops for `resourceLocations`, `suppliedResources`, and `requiredApplications` by sending `[""]` to clear, matching the existing `methods` / `runtimeParameters` convention.
- Client-side validation (`isValidExtensionResourceUrl`, `isValidExtensionReference`) gates Save and aligns with server validation and inline error messaging.

Preexisting items already noted in [issue-9408-erlang.md](docs/ai-generated/code-reviews/issue-9408-erlang.md) (out of diff):
- `[NON-BLOCKING]` [PSExtensionHandler.java:603](system/src/main/java/com/percussion/extension/PSExtensionHandler.java#L603) — preexisting `paths.hardcoded_sep` finding.
- `[NON-BLOCKING]` [ExtensionAdaptor.java:312](projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java#L312), [ExtensionAdaptor.java:430](projects/sitemanage/src/main/java/com/percussion/apibridge/ExtensionAdaptor.java#L430) — preexisting `complexity.cognitive` warnings on `updateExtension` and `buildDef`.
