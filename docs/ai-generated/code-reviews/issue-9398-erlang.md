# Issue #9398 — pre-push local code review (Erlang)

## mkd-code-review (machine-only, advisory gate, base origin/main)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

Codex review rounds 1-5 ([P1]/[P2] credential-masking and JAAS-parsing findings) were fixed and re-reviewed; round 6 hit the Codex usage limit, so the contract fallback agy ran on the final diff (its two non-blocking items — unused routed parameter and unused addJettySet overload — were then removed; machine gate and JUnit tests re-clean after that deletion-only cleanup).

I reviewed `git diff origin/main...HEAD` (commit `c00a9adce5`) against `AGENTS.md`:

- **Cross-platform paths:** All new file resolution in `ReadOnlyConfigDomains.java` uses portable `Path.resolve(...)` joins.
- **Security / secrets:** XML parsing goes through `parseXmlQuietly` (XXE-hardened), and credential context propagates through broker/Jetty XML elements, JAAS options (quote-aware and spaced-assignment-aware), and `perc-logging.ini`.
- **Read-only / Admin contract:** All new domains are read-only, Admin-only, return HTTP 405 on write/rollback, and are rejected as read-only during dry-run import.
- **Change-class completeness & docs:** Includes `ConfigurationCatalogSection.tsx` filters, Vitest unit test, Playwright spec (`admin-config-catalog.spec.js`), Java unit tests (`ConfigurationCatalogJettyRuntime9398Test.java`), and `product-docs/8.2/admin/configuration-catalog.md`.

No `[BLOCK]` findings. Minor `[NON-BLOCKING]` items:

- [ReadOnlyConfigDomains.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java) (`addBrokerQueue`): The `boolean routed` parameter is unused.
- [ReadOnlyConfigDomains.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java) (`addJettySet` 7-arg overload): Appears unused after callers moved to the 9-arg overload that tracks `usedSegments`/`setIndex`.
- [ReadOnlyConfigDomains.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java) (`addJettyGetChildren` / `addJettyNew`): Nested `case "New"` elements do not disambiguate colliding `id`/class segments via `uniqueIdentity` (unlike `addJettyTopLevel`).

Verdict: **no actionable regressions** (`[BLOCK]`: 0).
