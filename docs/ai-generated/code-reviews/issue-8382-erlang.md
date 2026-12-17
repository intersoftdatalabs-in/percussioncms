# Issue #8382 — pre-push local code review

Branch: `fix/issue-8382-sys-resources-servlet-context-fallback`
Reviewed tip: `319ca6d8e0` (`WebUI` servlet + test only)

Scope: `PSRxResourcesServlet` now falls back to `ServletContext.getResource`
when the install `sys_resources` / `rx_resources` tree has no matching file,
so Servlet 3 `META-INF/resources` assets in `WEB-INF/lib` JARs (the CodeMirror
npm bundle in `perc-common-ui-bundle`) are served again. Earlier review rounds
of this branch flagged (and the branch fixed) JAR/file descriptor leaks, a
canonical-name `.jsp` refusal bypass via symlink / trailing-dot aliases, and
missing `jar:` behavioral tests.

## Static machine review

Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`

```markdown
## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._
```

## LLM review (agy / gemini-pro-orchestrator-neon)

Result: no actionable regressions (0 `[BLOCK]` findings). Two `[NON-BLOCKING]`
observations are recorded below and are not merge-blocking.

- `[NON-BLOCKING]` `PSRxResourcesServlet.java:422` — in `JarAsset.open()`,
  `connection.getJarEntry()` is passed to `jar.getInputStream(...)` without a
  null check; a JAR mutated between lookup and open would raise
  `NullPointerException` instead of `IOException` (unlikely for `WEB-INF/lib`).
- `[NON-BLOCKING]` `PSRxResourcesServletTest.java:46-48` — class Javadoc still
  references only `#8129` / RxDir-backed serving, not the `#8382` webapp/JAR
  fallback tests now in the suite.
