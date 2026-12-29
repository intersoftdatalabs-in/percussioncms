# #9167 — `SsoIdpConfigAdaptor.refreshOidcDiscovery` decomposition — Erlang review

**Status: cli-unavailable, manual review**
**Verdict: PASS (LGTM)** — no in-diff bugs found; conditional on the implementer's
focused `SsoIdpConfigAdaptorTest` run (in flight by the implementer; not rerun
by this reviewer per dispatch instruction).

- Worktree: `.kilo/worktrees/9167-refresh-oidc`, branch `refactor/9167-refresh-oidc`
- Base: `origin/main` (no commits ahead; reviewed the uncommitted working-tree diff)
- Diff: 1 file — `projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java`
  (166 insertions / 116 deletions; `git diff --check` clean)
- Issue row: #9167, `refreshOidcDiscovery` cognitive = 35
- Method: line-by-line equivalence audit of `origin/main` lines 1552–1699 against
  the new lines 1553–1749, plus callee/single-call-site/test-coverage inspection.
  No builds were run by this reviewer.

## Tooling disclosure

- `mkd-code-review`: **absent from PATH on this host** → manual review path.
  The canonical persona pointers in the worktree were read; the XDG persona
  install they point to is also absent on this host. Recorded as such per the
  persona failure mode; manual-review precedents in this directory apply.
- LLM review (codex/agy): **unavailable (neither binary on PATH)** — recorded,
  not blocking when the manual static gate is clean.
- No Ollama/model files used. No builds run (focused test running by implementer).

## Equivalence checks (all verified against the base version)

### Lock scope — unchanged

- `refreshOidcDiscovery` (`SsoIdpConfigAdaptor.java:1553-1565`): `requireAdmin`
  → `resolveDiscoveryTarget(id)` → `fetchOidcDiscovery(...)` at 1559–1560,
  **outside** the lock → `synchronized (registryLock)` at 1562–1564 whose only
  statement is `return applyOidcDiscovery(target, discovered)`.
- `applyOidcDiscovery` has exactly one call site (1563), inside that
  `synchronized` block; it is `private`. No fetch occurs inside the lock (the
  callees — strict re-read, change detection, `withOidcDiscovery`,
  `writeRegistry`, `auditSso`, `toWire`, message assembly — are the same
  operations that were inside the base inline block). No apply occurs outside.

### Pre-fetch validation (`resolveDiscoveryTarget`, 1576–1600) — identical

- Non-strict `readRegistry().get(key)` (1578), absent provider → `null`
  (1579–1581), surfaced as the `null` return at 1556–1558 — same as base.
- Non-OIDC → `IllegalArgumentException("OIDC discovery refresh is only
  available for OIDC providers")` (1582–1585). Unsafe issuer →
  `IllegalArgumentException` with the identical two-part message (1588–1590).
- `requireSafeProbeUrl` `IOException` → `IllegalArgumentException("OIDC
  discovery URL is not allowed")` with no cause chained (1594–1598), exactly
  as base. `DiscoveryTarget` (1568) carries `key`/`normalizedIssuer`/
  `discoveryUrl` computed by the same `normalizeId`/`stripTrailingSlash`/
  `/.well-known/openid-configuration` steps.

### Locked apply (`applyOidcDiscovery`, 1641–1716) — identical

- Strict re-read inside the lock: `readRegistryStrict()` (1644); post-fetch
  absent provider → `return null` (1646–1648), propagating out of the
  `synchronized` block exactly as the base inline return did.
- Type re-check (1649–1652) and issuer fail-closed check (1656–1661):
  `WebApplicationException(..., Response.Status.CONFLICT)` with the identical
  message, comparing against `target.normalizedIssuer()` (the same value the
  base compared against).
- Endpoint fallback order preserved via `preferDiscovered` (1631–1634):
  authorization → token → jwks → userInfo → endSession (1662–1669), each
  `discovered != null ? discovered : latest`, as base. (Record accessors on
  both records are pure, so eager argument evaluation is unobservable.)
- Auth provenance (#9273) preserved in `resolveRefreshedAuthMethod`
  (1613–1629) + `AuthRefresh` record (1603): `auto` default for null,
  `explicitAuth` only when explicit && non-auto, signing-keypair gate,
  `newAuth = !explicitAuth && chosenAuth != null ? chosenAuth : currentAuth`
  — token-for-token the base logic. `supportedDiscoveryAuthMethod` is the
  pre-existing pure `static` helper (1872–1888), so the `static` extraction
  is sound. Called inside the lock at the same relative position (after
  endpoint fallback, before change detection), as base.
- Change list order/content unchanged (1672–1681), including comparing the
  raw `latest.tokenEndpointAuthMethod()` against `auth.newAuth()`.

### Messages, persist, audit — identical order and content

- `discoveryRefreshMessages` (1719–1737) reproduces the base three-branch
  selection exactly: fetched-document line with `hostLabel(discoveryUrl)`
  (1722–1723), then explicit-preserved (1724–1726) / selected-from-discovery
  (1727–1729) / keeping-current (1730–1734) `else-if` chain. It is invoked at
  1683, **before** the persist block, as base.
  (`tokenEndpointAuthMethods` is non-null by construction —
  `parseDiscoveryTokenAuthMethods` returns `List.of()` or a list,
  1837–1862 — so the `.isEmpty()` at 1724 is as safe as base.)
- Persist + audit only when `!changes.isEmpty()` (1686–1705):
  `withOidcDiscovery` argument order matches the callee signature
  (3828 ff.: authorization, token, jwks, userInfo, endSession, newAuth,
  explicitAuth), then `registry.put`, `writeRegistry`, then `auditSso` with
  detail `"source=oidc-discovery changed=" + changedDiscoveryFields(changes)`.
  `changedDiscoveryFields` (1740–1749) is the base comma-join loop verbatim
  (base 1673–1683), evaluated after `writeRegistry` exactly as base — the
  audit detail string is identical.
- `"Discovery updated N field(s)."` is added **after** persist+audit (1702);
  `"Discovery returned no endpoint changes."` in the else branch (1704) —
  same post-persist message-add order as base.
- Result assembly (1707–1715) identical: id from `target.key()`, type OIDC,
  issuer `target.normalizedIssuer()`, `changed`, `changes`,
  `config=toWire(key, updated)` (`updated` = new copy on change, else
  `latest`), `messages`.

### Exception types/messages summary

All throws verified identical in type, message, status, and cause-chaining:
type guard (×2 sites), unsafe issuer, disallowed discovery URL, issuer-changed
`CONFLICT`. Fetch-failure exceptions live in unchanged `fetchOidcDiscovery`.

### Complexity intent

By inspection each extracted unit now carries only a handful of branches
(`resolveDiscoveryTarget`: 3 guards + catch; `applyOidcDiscovery`: 4 guards +
persist-if; auth/message helpers: ternaries/one if-chain) versus the single
35-cognitive method. Exact metric not re-measured here (CLI absent) — the
implementer's re-measure is the evidence of record for the #9167 row.

### Tests

- Existing `SsoIdpConfigAdaptorTest` exercises this method at ~27 sites,
  including: admin-denied (1242), refresh + second no-change refresh
  (2875, 2910), SAML/missing rejection with `assertNull` on missing
  (3372–3379), explicit-auth preservation and discovery-derived re-derivation
  adapting post→basic (3249–3296), and the fetcher-rewrites-issuer race
  asserting HTTP 409 with fetch-count 1 and no endpoint writes
  (3328–3369) — which directly covers fetch-outside-lock + strict re-read.
- This is a behavior-identical decomposition of already-tested logic; no new
  test is required by the gate. Verdict is conditional on the implementer's
  in-flight focused run passing.

## Findings

### BLOCK

None. No in-diff bug, lock-scope change, exception/message drift, null-path
change, fallback-order change, provenance change, or audit-string change found.

### NON-BLOCKING

1. **Style nit** — `SsoIdpConfigAdaptor.java:1603`: the `AuthRefresh` record
   declaration is 108 columns; wrapping the components (as the surrounding
   code does) would match file style. Spotless is not a hard gate; no
   behavioral impact. Optional fix in the same commit.
2. **Coverage observation (preexisting)** — no dedicated test was located for
   the post-fetch-absent branch (`applyOidcDiscovery` null return, 1646–1648;
   e.g. a fetcher that deletes the provider mid-fetch). The branch is a
   verbatim move and the pre-fetch absent case is covered (test 3378), so this
   is not an in-diff regression; noted for completeness only.

## Residuals

No machine findings were produced (CLI unavailable), so no residual
tech-debt issues are filed from this review. The #9167 cognitive row itself
is addressed by this decomposition, subject to the implementer's re-measure.
