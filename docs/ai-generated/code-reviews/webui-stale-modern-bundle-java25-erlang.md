# Erlang review record — stale modern bundle purge + Java 25 baseline

Date: 2026-12-07. Branch: fix/webui-stale-modern-bundle-java25-baseline.
Scope: `WebUI/pom.xml` (+25, purge-stale-modern-bundle antrun execution),
root `AGENTS.md` (12× JDK 21 → 25 wording), `.java-version` (`1.8` → `25`).

## Static gate (working-tree diff) — PASS

```
## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s).

## Scope

- Files: 2 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._
```

(`mkd-code-review analyze --diff tmp/erlang-review-java25.diff --pack percussion`;
`.java-version` is config, not a reviewable source path.)

## Reviewer notes (human pass)

- **No product logic changed.** The `pom.xml` edit adds a single
  `generate-resources` antrun execution that deletes the gitignored
  `src/main/webapp/cm/modern/` tree before the frontend build repopulates
  `target/generated-webui/`. No Java/TS behavior, so no behavioral unit
  tests apply; the pre-PR `WebUI clean install` (JDK 25) is the functional
  proof, including the WAR-content grep
  (`perc-login-root` count `0` → `2`).
- **Cross-platform:** pure-Ant `<delete quiet="true" failonerror="false"/>`,
  no shell, no `.bat` counterpart needed.
- **Rule files:** root `AGENTS.md` wording only (21 → 25, matching parent
  `pom.xml` `java.version`/`release` = 25 and CI `java-version: "25"`).
  Human approved via explicit commit/PR request 2026-12-07.
- **No suppressions added;** no CodeQL-relevant sinks touched.

## Recommendation

Approve. Awaiting `WebUI clean install` (JDK 25) BUILD SUCCESS before
commit/PR per the pre-PR Maven gate.
