# Erlang review — PR #7612 (fix #7604: name failing field rules in item-save rejection)

Status: LGTM — approve. Static gate clean (0 in-diff findings); Codex review: no actionable defects (zero in-diff P0/P1).
Reviewer persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0 (machine-only; no Ollama, no extra models).
Base: origin/main. Head: 1921e673f7. Files analyzed: 5. Date (UTC): 2026-12-03.

## Pre-push local code review

## Summary

Machine analysis found **7** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 7
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2212 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 2212)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2347 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 2347)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2348 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 2348)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2352 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 2352)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2353 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 2353)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:2359 (preexisting)
- Rule: `paths.hardcoded_sep`
- Description: Possible non-portable path construction (line 2359)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/itemmanagement/service/impl/PSItemService.java:477 (preexisting)
- Rule: `complexity.cognitive`
- Description: Function `saveEditorFields` cognitive=25 (max 15), cyclomatic=28 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Codex review

Codex CLI (`codex review --base origin/main`, medium reasoning) run from the PR head checkout: "No actionable defects were identified in the exception mapping, accompanying tests, or documentation." Zero in-diff P0/P1. Note: Codex's own attempt at focused test execution was blocked by a Mockito/Byte Buddy self-attachment failure in its sandbox; runtime proof rests on the PR's recorded per-seat build evidence (sitemanage `PSItemServiceSaveEditorFieldsTest`, 20 tests green), with the FULL suite deferred to cycle-verify.

## Reviewer notes (independent read)

- Null-safety of the new message path verified against sources: `PSFieldValidationException.getDisplayError()` is never null (ctor rejects null); `PSFieldError` display/submit/errorText documented never-null; `PSDisplayError.getGenericMessage()` uses `defaultString`; `getDetails()` documented never-null. `submitName.equals(field.getName())` is null-safe on the field side; `field.getValue()` null is guarded before `truncate`.
- `saveEditorFields` IS the JAX-RS resource (`@PUT @Path("fields/{id}")` on `PSItemService`), so the thrown `WebApplicationException(400)` propagates with its status — no intermediate mapper converts it. The `catch (Exception)` mapping only fires for genuine `PSFieldValidationException` chains; all other failures keep the existing `PSItemServiceException` 500.
- `findFieldValidationFailure` BFS terminates (identity seen-set, `cause != self` guard) and covers both plain-cause chains and `PSErrorResultsException` multi-error maps, matching the documented DAO decoration behavior.
- Tests are behavioral, not token-greps: the 400 test reproduces the production chain via `PSLegacyExceptionUtils.convertException` exactly as the DAO does, and asserts status + all four body elements; the non-rule test locks in the preserved 500 surface.
- Change-class closure complete for this slice: service + unit tests + Playwright rejection assertions tightened (400 + field named) + product-docs Journey D updated. No public/protected signature changes.
- Preexisting rows adjudicated: the six `paths.hardcoded_sep` rows read as likely false positives (CMS logical folder-path join; HTML/JSON form-content string surgery — not OS paths) and the complexity row as genuine debt. Filed as residuals #7615 (p7) and #7616 (p8); neither blocks this PR.

Recommendation: approve. May commit/push: yes.
