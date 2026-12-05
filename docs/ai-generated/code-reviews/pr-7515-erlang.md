# Erlang review — PR #7515 (Fixes #7502, parent #5627)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode).
Corroborated by independent re-run from the PR-head checkout
(`mkd-code-review analyze --pack percussion --gate advisory --git-base origin/main
--machine-only`, survivor + parity test + 2 audit guards + bundle.mjs +
bundle inventory): 0 findings. PR-embedded Codex section records no
actionable regressions.

## Scope

- Base: origin/main
- Head: PR #7515 (`fix/issue-7502-simpledateformat-dedupe`)
- Files: 12 (1 bannered survivor + 4 deletions + 1 retarget + 1 new parity
  test + 4 guard updates + review record)
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

LGTM (review-only; own-model PR — no approve, no merge per hard ban).

## Gate

- Blocking bugs: 0
- May commit/push: n/a (review only)

## Issues

_No machine issues. Manual review notes (all non-blocking):_

1. **Byte-identical claim (verified).** All four deleted blobs share git
   object id `96b5db1a40` with the survivor's pre-banner base — the
   collapse is content-preserving by construction, before considering the
   banner (comment-only) delta.
2. **Zero-live-consumer claim (verified).** Repo-wide grep on origin/main
   for the three deleted paths finds references only in the audit tests,
   `bundle.mjs`, and the bundle inventory — all updated in-diff. The
   minify entry (`minify/common-ui-bundle.json`) already pointed at the
   survivor's stable URL. The adjacent `classic-moment-npm.spec.js`
   references are to `moment-jdateformatparser.js` (a different, retained
   file).
3. **Cross-module bundle read (verified, portable).** `bundle.mjs`
   resolves entries via `path.resolve(ROOT, f)`, so the new
   `../../WebUI/...` entry normalizes portably (forward slashes are fine
   in Node `path` on Windows) and fails loud (`Source file not found`)
   outside a full checkout. Precedent documented: WebUI's
   `build-legacy-bundles.cjs` already reads across the same boundary in
   reverse. The bundle inventory test pins the exact entry string and
   concat order.
4. **War mirror (verified out of scope).** The `WebUI/war` twin is
   deliberately retained and still pinned as retained by
   `buildLegacyBundles.test.js`; ownership by the mirror-consolidation
   filing is stated in the survivor banner, both audit guards, and the PR
   body. No silent scope leak.
5. **Parity test shape (verified).** `simpledateformatRetainParity.test.js`
   loads the survivor via `readFileSync` + `new Function` (test-only
   eval, no production impact), uses local-time constructors with
   locale-free patterns, and deliberately leaves the Z/timezone branch
   unpinned (stated). The `SURVIVOR` path arithmetic resolves to
   `WebUI/src/main/webapp/...` correctly.

## Change-class closure

- Deletions: 4 vendored twins (jslib perc-retiredjs, 2 legacy mirrors,
  bundle-module vendor copy).
- Retarget: `bundle.mjs` concat entry.
- Guards: `jslibVendoredAudit` (pin banner + deletion + unreferenced
  walk), `buildLegacyBundles` (deleted/retained trees), `bundleVendorInventory`
  (deleted-stays-deleted + entry order), plus new behavioral parity test.
- Docs: N/A checked — internal vendored-JS dedupe, byte-identical bundle
  output, no operator-visible surface. Agree.
- CI: CodeQL SUCCESS (javascript-typescript), signed-commits SUCCESS
  (both platforms). No red checks.

## Evidence cross-check (scratch/work-7502.json)

`close_verdict: fixes`, `status: pr_opened`. Claimed C1 (WebUI 84 +
10505 Vitest; bundle module 189 Vitest) and guard pre-runs are consistent
with the diff (vendored-JS + test/build-script only, no Java API change).

## Residuals

Machine reports 0 findings on all touched files; no preexisting bug or
complexity rows qualify. Nothing filed.
