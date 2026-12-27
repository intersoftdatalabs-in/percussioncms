## Pre-push local code review

### mkd-code-review analyze (machine-only) — final head

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

Codex round 1 (two P2 findings, both fixed in follow-up commits on this branch: honor the configured `objectStoreProperties` path and surface nested directory/role security-provider attributes):

Discovery can report an inactive object-store configuration and loses attribute-based directory-provider settings. The added tests cover default paths and flat providers but not these supported configurations.

Full review comments:

- [P2] Resolve the configured object-store properties file — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T064038Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java:1639-1639
  When `server.properties` overrides `objectStoreProperties`, this discovery still reads the default `rxconfig/Server/objectstore.properties`. Production loads the configured path in `PSServer`, so the catalog can display unused defaults, report credentials as unconfigured, or omit the active settings altogether. Resolve the configured location using the same root-relative semantics as `PSServer` before falling back to the default.

- [P2] Extract nested security-provider reference attributes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T064038Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java:1871-1875
  For `DirectoryConn` providers, `DirectoryProvider` and `RoleProvider` contain `PSXProvider`/`PSXReference` elements whose configuration is stored in attributes, not text (see `system/src/test/resources/com/percussion/security/config.xml`). Calling `getTextContent()` produces empty catalog values and discards the configured reference name, class, and type. Handle these nested structures explicitly so directory-backed installations expose their actual provider configuration rather than blank rows.

Codex round 2 (two P2 findings, both fixed: keep the original ACL principal name in display labels and make the live discovery Playwright test validate metadata/value shape instead of factory defaults):

ACL discovery loses principal names in operator-visible output, and the new live test rejects legitimate non-default configurations. Both issues should be corrected before accepting the patch.

Full review comments:

- [P2] Preserve the original ACL principal name in display labels — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T064038Z/projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java:1839-1841
  For ACL principals containing spaces, domain separators, or non-ASCII characters, `keyToken` irreversibly changes the name before it is used in the display label. For example, `DOMAIN\alice` becomes `DOMAIN-alice`, and Chinese names become hyphens. Because no separate entry preserves the original name, administrators cannot reliably identify or search for the principal whose permissions they are inspecting. Sanitize only the key segment and retain the original name for display.

- [P2] Avoid assuming factory configuration in the live discovery test — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261227T064038Z/modules/perc-qa-automation/frontend/tests/admin-config-catalog.spec.js:1386-1391
  On a valid CMS installation with audit logging disabled, this assertion fails even when discovery correctly reports `false`. The same test also assumes the default auth-type resource and requires result-processing exits, although `PSSearchConfig.fromXml` permits that section to be absent. Since the test reads existing live configuration without provisioning those values, validate discovery metadata and value shape, or explicitly provision and restore a fixture rather than requiring factory defaults.

Codex round 3: unavailable (OpenAI usage limit reached; quota resets 6:47 AM).

### LLM review (agy / gemini-helium-low fallback)

No `[BLOCK]` findings. One minor note:

- `[NON-BLOCKING]` [ReadOnlyConfigDomains.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java) (`addConfigXmlSecurityProvider`): Unlike `addConfigXmlAclEntries`, `addConfigXmlJdbcDriverConfigs`, and `addConfigXmlExitSets`, this method does not pass the derived `id` through `uniqueIdentity(...)`. Duplicate `id` attributes in a malformed `config.xml` would silently collapse to the first entry via `Accumulator.add`.
