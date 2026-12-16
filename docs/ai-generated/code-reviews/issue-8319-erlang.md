# Pre-push code review - issue #8319

Branch: `fix/issue-8319-artemis-persistence-logging` (reviewed revision `9dc4c219b1`; both non-blocking nits were fixed in `72f969a5e7`).

## Static review (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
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

Reviewed `git diff origin/main...HEAD` (`9dc4c219b1`, 5 files changed) against repo `AGENTS.md`: **no actionable regressions** (0 `[BLOCK]` findings).

### Findings

- `[NON-BLOCKING]` [EmbeddedArtemisBrokerConfigTest.java:21](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/modules/perc-jetty/src/test/java/com/percussion/jetty/artemis/EmbeddedArtemisBrokerConfigTest.java#L21): Unused static import `org.junit.jupiter.api.Assertions.assertFalse`.
- `[NON-BLOCKING]` [EmbeddedArtemisBrokerConfigTest.java:134](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/modules/perc-jetty/src/test/java/com/percussion/jetty/artemis/EmbeddedArtemisBrokerConfigTest.java#L134): `cmsAnycastAddressesAreDeclared()` looks up `<queue>` directly under `<address>` rather than under `<anycast>` (and does not check the queue's `name` attribute). Minor strictness nit; the test still parses the namespaced XML and verifies all three CMS addresses declare a queue.

### Verification Summary

- **Artemis config** ([broker.xml](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/modules/perc-jetty/src/main/jetty/defaults/etc/artemis/broker.xml)): `<persistence-enabled>false</persistence-enabled>` matches `PSQueueSender`'s `NON_PERSISTENT` delivery mode, and all three CMS queues (`PERCUSSION.NOTIFICATIONS`, `PERCUSSION.PUBLISHING`, `PERCUSSION.EMAIL`) are statically declared.
- **Jetty SLF4J classloading** ([perc-logging.mod](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/modules/perc-jetty/src/main/jetty/defaults/modules/perc-logging.mod), [README.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/modules/perc-jetty-logging/README.md)): Switching `org.slf4j.` from `addHiddenClasses` to `addProtectedClasses` aligns with the server-side `slf4j-api` + `log4j-slf4j2-impl` bundle in `modules/perc-jetty-logging/pom.xml`, avoiding the webapp NOP logger fallback.
- **AGENTS.md gates**: New test file has the required `Copyright (c) 2026 Intersoft Data Labs, Inc.` + Apache 2.0 header, uses portable `java.nio.file.Path` / `Files` APIs, disables DOCTYPE/XXE on `DocumentBuilderFactory`, and updates [StartupWarnHygieneTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261216/modules/perc-jetty/src/test/java/com/percussion/jetty/StartupWarnHygieneTest.java). Full `modules/perc-jetty` test suite passes (`Tests run: 80, Failures: 0, Errors: 0`).
