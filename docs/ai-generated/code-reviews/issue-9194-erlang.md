# Pre-push code review — issue #9194

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 36 analyzed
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

no actionable regressions

Checked against `origin/main` (`2d6615a908`, `7634dca34d`):

- **CXF registration**: `restScimDiscoveryResource` is registered in `sitemanage-beans.xml` under `id="rest-jax-rs"` and guarded by `ScimDiscoveryRestJaxrsRegistrationTest`.
- **Atomic `If-Match` concurrency**: `ScimProvisioningAdaptor` serializes `replaceUser`/`patchUser`/`deleteUser` and `replaceGroup`/`patchGroup`/`deleteGroup` on striped per-resource monitors (`MUTATION_MONITORS`, `Locale.ROOT`-normalized key) with reentrant `patchUser` → `replaceUser`, backed by `concurrentConditionalReplaceSerializesCheckAndWrite`.
- **ETag / precondition handling**: `ScimEtag` produces deterministic, order-independent strong quoted SHA-256 ETags; `ScimPreconditions.checkIfMatch` handles blank/absent headers, comma-separated tags, `*`, and strong equality, returning `412` (`scimType = null`) on mismatch.
- **Change-class companions**: `IScimProvisioningAdaptor` keeps backward-compatible 2-arg defaults; `product-docs/8.2/admin/authentication-mfa.md`, WebUI (`scimApi.ts`, `ScimProvisioningSection.tsx`, `messages.ts`), `CmsUi.tmx`/`i18n_translate.json` + `PSAdminMessagesTmxParityTest`, `admin-scim-provisioning.spec.js`, and security filter exemption tests (`PSRestApiAuthFilterScimExemptionTest`, `PSSecurityFilterScimAuthTypeTest`) are all updated.

> Note: the initial `codex review` run flagged (1) missing `restScimDiscoveryResource` registration on the
> `rest-jax-rs` server and (2) non-atomic If-Match check vs write. Both were fixed in commit `7634dca34d`;
> the codex re-run hit its usage limit, so this LLM review is the `agy` fallback.
