## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `modules/CMLight-Main-cactus-tests/src/test/java/com/percussion/server/PSCustomControlManagerTest.java:97` -- *Justification*: : CMS logical import path for createImport (production (via in_source_mkd)
- `paths.hardcoded_sep` on `modules/CMLight-Main-cactus-tests/src/test/java/com/percussion/server/PSCustomControlManagerTest.java:105` -- *Justification*: : CMS logical import path for createImport (production (via in_source_mkd)

</details>

### Suppression notes

- `paths.hardcoded_sep` at `PSCustomControlManagerTest.java` lines 97 and 105 (doc markers 95/103): adjudicated false positive. The `'/'` joins `PSCustomControlManager.CUSTOM_CONTROLS_DIR` with a control file name to build the CMS **logical import path** passed to `createImport(...)` — the same slash-separated form production `writeImports()` emits (`CUSTOM_CONTROLS_DIR + '/' + ctrlFile.getName()`), not an OS filesystem path. OS paths in this test use `@TempDir` + `Path.resolve`. Inline suppression cites #9372 and precedent #5927. Both findings show as suppressed, 2 total, 0 blocking.

### LLM review (agy / gemini-helium-low)

Codex review was unavailable (`usage limit` error, no output); fell back to read-only `agy --mode plan --model gemini-helium-low`.

**No actionable regressions.**

All restored tests in `modules/CMLight-Main-cactus-tests` are properly made hermetic (using `@TempDir`, `Path`/`Files`, and scoped `MockedStatic` stubs closed in `try`-with-resources or `@AfterAll`), the 3 live-server Lucene search tests are documented in `src/test/legacy-cactus/README.md`, and `pom.xml` adds the 8 restored classes to `<testIncludes>`.

One minor style/consistency note:

- **[NON-BLOCKING]** [PSCustomControlManagerTest.java](modules/CMLight-Main-cactus-tests/src/test/java/com/percussion/server/PSCustomControlManagerTest.java#L85-L86) — `ctrlFile1Path` and `ctrlFile2Path` join `CUSTOM_CONTROLS_DIR` with `"/control1.xsl"` / `"/control2.xsl"` without the `// mkd-code-review[paths.hardcoded_sep]` comment that lines 95–98 and 103–105 include for the same CMS logical import path.
