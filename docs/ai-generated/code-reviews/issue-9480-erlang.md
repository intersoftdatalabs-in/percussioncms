# Erlang review — issue #9480 (DTS/secure webapp discovery)

## Machine gate (mkd-code-review --machine-only)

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

### Codex review — round 1 (2x P2, both fixed in 9f7950302a)

Partial DTS overrides hide active packaged settings, and the new live test can silently discard CMS responses. The focused frontend suite passed all 62 tests, but it does not cover these issues.

Full review comments:

- [P2] Merge DTS property overrides with packaged defaults — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261229T0549/projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java:6447-6452
  When an operator supplies a partial `conf/perc` override, selecting only that file drops settings still loaded from the packaged file. For example, overriding just `query.limit` makes `dts.metadata.blogpost.scheduler.interval` disappear, although metadata's `WEB-INF/beans.xml` loads both property files and retains the packaged scheduler value. For service properties loaded this way, merge packaged values with operator overrides rather than treating the files as mutually exclusive.

- [P2] Unwrap the CMS entry envelope in the live test — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261229T0549/modules/perc-qa-automation/frontend/tests/admin-config-catalog.spec.js:4509-4512
  When the CMS returns the supported `ConfigurationCatalogEntry` envelope, this decoder silently substitutes an empty array, so every read-only and secret-masking assertion is skipped and the test passes regardless of the returned values. The production client and neighboring live tests explicitly handle that envelope. Decode it here too and reject unexpected response shapes; otherwise this does not provide the live-CMS coverage required by [the QA instructions](modules/perc-qa-automation/AGENTS.md#L15).

### Codex review — round 2 (1x P2, fixed after final Playwright run; syntax-validated)

The new live Playwright test fails on supported deployments where optional secure email settings are absent. Its availability checks need to distinguish DTS settings from secure-webapp settings.

Review comment:

- [P2] Gate the SMTP assertion on secure email availability — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-stonemonkey-20261229T0549/modules/perc-qa-automation/frontend/tests/admin-config-catalog.spec.js:4551-4555
  On a deployment with DTS membership email settings but no CMS secure-webapp files, `perc-email.properties` contains DTS entries, so the skip condition does not fire. This unconditional assertion then fails because `secure.email.password` is absent, although discovery correctly supports missing optional files. The same failure occurs when only the secure encryption or LDAP file exists. Check for secure-specific entries and make the SMTP assertion conditional on that optional setting being present.
