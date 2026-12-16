## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `scripts/opencode-night-issue-prs.py:109` -- *Justification*: : adjudicated FP (issue #6924, precedent #6779/#6781) — Windows-only Task Scheduler doc example, never an OS path join. (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

No `[BLOCK]` findings — **no actionable regressions**.

All 6 new tests in `WebUI` (`EmbeddedArtemisInVmTest`, `JmsDestinationLookupTest`, `JmsDestinationWiringTest`) compile and pass under Surefire, the `beans.xml` changes match the JNDI bindings in [jetty-ee11-env.xml](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/main/webapp/WEB-INF/jetty-ee11-env.xml), and all new source files carry the required 2026 Intersoft Data Labs Apache 2.0 header.

### Non-blocking notes

- **[NON-BLOCKING]** [EmbeddedArtemisInVmTest.java:100](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/EmbeddedArtemisInVmTest.java#L100), [EmbeddedArtemisInVmTest.java:132](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/EmbeddedArtemisInVmTest.java#L132), [EmbeddedArtemisInVmTest.java:166](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/EmbeddedArtemisInVmTest.java#L166): `ActiveMQConnectionFactory` implements `AutoCloseable` (owning a `ServerLocator`); wrapping these instances in `try-with-resources` avoids leaking client locator resources across test methods.
- **[NON-BLOCKING]** [JmsDestinationLookupTest.java:115-116](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/JmsDestinationLookupTest.java#L115-L116) and [JmsDestinationWiringTest.java:59-60](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/JmsDestinationWiringTest.java#L59-L60): `Path.resolve("src/main/webapp/WEB-INF/config/spring/beans.xml")` works via NIO on Windows, but passing separate path segments (`Paths.get(basedir, "src", "main", "webapp", "WEB-INF", "config", "spring", "beans.xml")`, matching [PSWebUiSpaFallbackWebXmlTest.java:49-50](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/filter/PSWebUiSpaFallbackWebXmlTest.java#L49-L50)) is cleaner under the repo's cross-platform path guidance.
- **[NON-BLOCKING]** [JmsDestinationLookupTest.java:119-122](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/JmsDestinationLookupTest.java#L119-L122) and [JmsDestinationWiringTest.java:67-72](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/jms/JmsDestinationWiringTest.java#L67-L72): `DocumentBuilderFactory` disables `load-external-dtd` but not `disallow-doctype-decl` / external entities. Safe here since it only parses the checked-in `beans.xml`, though aligning with [PSWebUiSpaFallbackWebXmlTest.java:54-57](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/test/java/com/percussion/webui/filter/PSWebUiSpaFallbackWebXmlTest.java#L54-L57) prevents static-analyzer noise.
- **[NON-BLOCKING]** [beans.xml:583-584](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/main/webapp/WEB-INF/config/spring/beans.xml#L583-L584) (repeated at [beans.xml:598-599](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/main/webapp/WEB-INF/config/spring/beans.xml#L598-L599) and [beans.xml:613-614](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-seat1/WebUI/src/main/webapp/WEB-INF/config/spring/beans.xml#L613-L614)): minor comment nit — Spring's `JndiObjectFactoryBean.afterPropertiesSet()` requires `proxyInterface` specifically (not `expectedType`) when `lookupOnStartup=false`.


**Disposition (author):** no [BLOCK] findings. All four [NON-BLOCKING] notes were applied after the review ran (try-with-resources for factories; NIO path segments per `PSWebUiSpaFallbackWebXmlTest`; doctype/entity hardening on the test XML parsers). The comment nit on `beans.xml` was adjudicated no-change: the shipped comment ("neither proxyInterface nor expectedType") matches the verified Spring 7.0.x `afterPropertiesSet` branch exactly.
