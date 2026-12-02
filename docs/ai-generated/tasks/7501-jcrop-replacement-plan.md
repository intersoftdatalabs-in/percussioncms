# Plan: Replace EOL Jcrop 0.9.12 in the installer image-crop control

**Tracking issue:** [#7501](https://github.com/intersoftdatalabs-in/percussioncms/issues/7501)
— `[5627/slice3] Plan replacement of EOL Jcrop 0.9.12 in installer image-crop control`
**Parent audit:** [#5627](https://github.com/intersoftdatalabs-in/percussioncms/issues/5627)
**Prior art:** [#6273](https://github.com/intersoftdatalabs-in/percussioncms/issues/6273)
(npm-tracked the crop cluster, closed),
[#6274](https://github.com/intersoftdatalabs-in/percussioncms/issues/6274)
(retired Interface Elements onto jQuery UI, closed),
[#6687](https://github.com/intersoftdatalabs-in/percussioncms/issues/6687)
(FullCalendar 2.x EOL plan precedent — same plan+lock method)
**Slice 1 PR:** replacement plan + behavioral surface lock (no payload bytes change)
**Follow-on execution issue:** #7575 (filed before the slice-1 PR per the spike rule)
**Last updated:** 2026-12-02

## Status

Jcrop **0.9.12** (build 20130202, Tapmodo, upstream dead since 2013) is the
only npm-tracked row in the installer payload whose upstream is dead with no
successor release line. Slice #6273 closed the vendoring gap: the payload
copy (`InstallDir/rx_resources/js/jquery.Jcrop.min.js`) is byte-identical to
the npm `jcrop-0.9.12@0.9.12` tarball, pinned in
`modules/perc-toolkit/package.json` with a committed lockfile, so Dependabot
sees the pin. But Dependabot visibility into a dead line is not a maintenance
story — no security fix will ever arrive on this pin, and the animated-shading
companion (`jquery-color@3.0.0`, healthy) plus the form-post companion
(`jquery-form@4.5.0`, healthy) both outlive it. This plan records the
replacement path. **No keep-pinned-forever decision is recorded here**: that
outcome needs an explicit maintainer risk sign-off on #7501 (see
§Alternatives), because unlike the visitor-served FullCalendar case the
exposure here is an installer-bundled editor control, not a public page —
the residual risk is low but permanent.

## Consumed surface inventory

Derived from `rx_ImageCroppingControl.xsl` (control descriptor + rendered
inputs), `cropper_custom.js` (first-party glue), and the server boundary
(`ImageBean` x/y/width/height in `modules/perc-toolkit/.../imageedit`). Every
row below is locked by `ImageCropSelectionContractLockTest` (slice 1); byte
parity stays pinned by `InstallerPayloadVendoredJsAuditTest`.

| # | Surface | Consumer | Notes |
|---|---------|----------|-------|
| 1 | `$("#… > img").Jcrop({onChange, onSelect[, setSelect]}, apiCb)` jQuery-plugin init | `bind_jcrop` in `cropper_custom.js` | 0.9.x plugin API; `this` api handle stored in `jcrop_api_controls[target]` |
| 2 | `setSelect: [x, y, x+w, y+h]` restore-from-JSON | `bind_jcrop` (edit path) | hidden `{param}` JSON parsed; corners recomputed from x/y/w/h; malformed JSON silently falls back to no-preselect init |
| 3 | `onChange`/`onSelect` → `on_change_update(c, target)` postback | Jcrop selection drag | writes `{param}_x/_y/_w/_h` inputs + hidden `{param}` = `JSON.stringify({x, y, w, h[, resize_w, resize_h]})`; `resize_*` read from `{param}_resize_w/_h` inputs, `parseInt`'d, attached only when the corresponding input is non-empty |
| 4 | Manual-input → `jcrop_api_controls[target].setSelect([x, y, x2, y2])` sync | `.image_cropper_inputs input` change handler | x2 = x+w, y2 = y+h; the glue assumes the api handle exists (control initialized) |
| 5 | `fx.step.backgroundColor` animated crop-region shading | Jcrop internals (`hasOwnProperty("backgroundColor")` probe) | provided by npm `jquery-color@3.0.0`; shading degrades to instant (no animation) if the hook is absent — cosmetic only, not contract |
| 6 | Hidden-field JSON → `ImageBean` x/y/width/height server boundary | `ImageEditorWizard` / `ImageResizeManager` | server reads the posted `{x,y,w,h,resize_w,resize_h}` JSON string; any successor must post the same keys — renaming a key breaks the crop/resize request mapping |
| 7 | XSL descriptor + rendered field names `{param}{,_x,_y,_w,_h,_resize_w,_resize_h}` | `rx_ImageCroppingControl.xsl` | `FileDescriptor` script/css entries load Jcrop + jquery-color + glue in order; renaming an input breaks both the glue selectors and the server form binding |

## Evaluation

All license checks run 2026-12-02 via `npm view <pkg>@<ver> license`
(license must be MIT/BSD/Apache-2.0 for distribution — never GPL).
Tarball layouts verified by unpacking (`npm pack`) the exact candidate
versions below.

### Recommended: cropperjs v1 line (MIT, closest contract match)

- `cropperjs@1.6.2` — `license: MIT`, ships plain-`<script>` global builds
  `dist/cropper.js` (`window.Cropper`) + `dist/cropper.css`, i.e. the same
  load shape the XSL `FileDescriptor` entries use today (no bundler
  required on the editor page).
- Vanilla, no jQuery dependency; API maps 1:1 onto the §Inventory contract:
  `new Cropper(img, {crop(e){…}})` replaces `$(…).Jcrop({onChange,onSelect})`,
  `cropper.getData()` returns `{x, y, width, height, …}` for the postback
  (glue renames `width/height` → `w/h` at the `JSON.stringify` boundary so
  the server keys never change), `cropper.setData({x, y, width, height})`
  replaces `setSelect`, `cropper.destroy()` replaces api-handle release.
- Caveat recorded honestly: the v1 line is itself in maintenance (the
  author's active line is v2, see below); 1.6.2 is stable and far less dead
  than a 2013 pin, but the migration slice re-confirms 1.x upkeep before
  swapping, and falls back to the v2 spike outcome if 1.x has gone dark.

### Fallback: cropperjs v2 line (MIT, active, bigger port)

- `cropperjs@2.3.1`, `@latest` — `license: MIT`, active line, plain-script
  global `dist/cropper.js` via the `unpkg`/`jsdelivr` fields — but the v2
  API is a web-components rewrite (`createCropper` + `<cropper-canvas>` /
  `<cropper-selection>` elements with x/y/width/height attributes, no
  `getData()/setData()`). Larger glue rewrite than v1 for the same visual
  result. Slice 2 spikes both lines against the §Inventory lock and picks
  the winner on port cost, not novelty.

### Deferred: croppr (MIT, tiny, thin community)

- `croppr@2.3.1` — `license: MIT`, vanilla UMD `dist/croppr.js` +
  `dist/croppr.css`, `getValue()` value object + change callbacks. Smallest
  bundle of the three, but a single-maintainer project with a fraction of
  cropperjs adoption. Re-evaluate only if both cropperjs lines fail the
  slice-2 spike (license/a11y/packaging).

### Not recommended

- **First-party crop-box rewrite on jQuery UI.** The psoimageeditor glue
  already drives a crop box through jQuery UI resizable + draggable since
  #6274 — but that box has no selection-shading, aspect handling, or
  touch/keyboard surface; rebuilding Jcrop's interaction model from scratch
  costs more than adopting a maintained MIT line and re-litigates tested
  behavior. Higher cost, lower confidence.
- **Keep 0.9.12 pinned forever.** Would need a maintainer-signed risk
  rationale on #7501: no upstream since 2013 means any future
  browser-breakage (the 0.9.x code predates modern event/CSS behavior) lands
  with no fix line, and the pin can never advance. Not recorded here —
  offered as the explicit alternative for the maintainer decision. The
  exposure is an installer-bundled editor control (not a public page), so
  this alternative is less unreasonable than in the FullCalendar case — but
  it is still a permanent EOL acceptance, not a plan.

## Percussion carry-over (migration slice)

1. **Postback keys are frozen.** `x, y, w, h, resize_w, resize_h` in the
   hidden `{param}` JSON are the server contract (§Inventory row 6). The
   successor's native shape (`width/height` in cropperjs) is translated at
   the `JSON.stringify` boundary in the glue — never by renaming server
   fields.
2. **Restore semantics preserved.** Malformed-JSON → no-preselect init
   (silent `try/catch`), and manual-input edits re-drive the selection via
   the api registry. The lock test pins both; the migration ports it.
3. **jquery-color / jquery-form untouched.** The shading hook (row 5) and
   the `ajaxSubmit` submit path stay on their healthy npm pins; the
   migration swaps only the Jcrop payload + `cropper_custom.js` binding.
   If the successor animates shading itself, jquery-color stays anyway
   (other editor shading flows may use it — verify, don't assume).
4. **Jcrop.gif + Jcrop CSS go with Jcrop.** `jquery.Jcrop.min.css` and
   `images/Jcrop.gif` are Jcrop-owned assets, not shared chrome; the
   migration removes them with the library and ships the successor's CSS
   instead. The guard's minified-bundle and inventory pins update in the
   same change.

## Phased slices

1. **Slice 1 (this PR): plan + behavioral lock.** This document plus
   `ImageCropSelectionContractLockTest` (postback keys, restore semantics,
   manual-input sync, provider tokens, shading hook). No payload, XSL, or
   manifest bytes change — no user-visible behavior change.
2. **Slice 2 (spike): cropperjs v1 vs v2 packaging proof.** `npm install`
   the exact pins in `modules/perc-toolkit` (Dependabot-visible), load the
   plain-script dists in a node harness, and map each §Inventory row to the
   successor API. Output: winner + mapping table + open questions (CSS
   asset delta, touch/keyboard parity, `Jcrop.gif` equivalent).
3. **Slice 3 (migration): payload swap + glue rewrite.** Replace the Jcrop
   payload bytes with the winner's dist (+ its CSS), rewrite
   `cropper_custom.js` binding only (postback keys frozen), update the XSL
   `FileDescriptor` entries, port the lock test to the new API, update
   `InstallerPayloadVendoredJsAuditTest` pins + `package.json`/lockfile +
   sync script, product-docs installer/editor page. C5 live proof required
   (installer editor crop round-trip).
4. **Slice 4 (cleanup): drop the 0.9.12 pin.** Remove `jcrop-0.9.12` from
   `package.json`/lockfile once no payload references it; guard + sync
   script updated in the same change.

## Effort estimate

Slice 1 done in this PR (docs + lock test, no behavior change). Slice 2 is
a half-day spike (packaging proof + mapping table, no payload change).
Slice 3 is the bulk: 2–4 days (glue rewrite against the winner API, XSL
descriptor updates, guard/lock port, installer editor round-trip proof).
Slice 4 is minutes inside slice 3's tail (pin removal + guard update) and
may fold into slice 3 if the diff stays reviewable. Total: under one week
of focused effort, gated by the slice-2 winner decision.

## Rollback

Every slice is independently revertible: slice 1 touches no payload bytes
(revert = delete the plan doc + lock test); slices 2–4 keep the 0.9.12
payload and pin intact until the slice-3 swap, which is a single revertable
commit (payload bytes + glue + XSL + pins move together). The `npm run sync`
script is the single source of truth for payload bytes at every step.

## Residuals / open questions (answered in slices 2–3, not filed separately)

- cropperjs v1 vs v2 winner — decided by the slice-2 spike cost comparison.
- Successor CSS asset delta vs `jquery.Jcrop.min.css` + `Jcrop.gif`.
- Touch/keyboard selection parity on the editor page.
- Whether any other editor shading flow consumes `jquery.color.js` beyond
  Jcrop (keep the pin regardless — verify consumers, don't drop blindly).
- Installer editor crop round-trip proof vehicle (C5) for slice 3.

## Execution (#7575, 2026-12-02)

**Winner: cropperjs v1.6.2** (MIT, `cropperjs@1.6.2`, dist 2024-04-21,
npm `time.modified` 2026-10-16 — line still maintained). Slice-2 spike
(`modules/perc-toolkit/scripts/verify-cropper-contract.cjs`, 32 checks, green,
kept as the executable parity bar) confirmed: plain-`<script>` global `dist/cropper.min.js` (`window.Cropper`,
no bundler — same load shape the XSL `FileDescriptor` entries use),
`getData`/`setData`/`destroy` selection API, own shading CSS
(`dist/cropper.min.css`: `.cropper-modal`/`.cropper-face`/`.cropper-view-box`).
v2 (`2.3.1`) rejected on port cost: web-components rewrite
(`createCropper` + `<cropper-crop>`/`<cropper-selection>` elements, no
`getData`/`setData`, no shipped CSS) for the same visual result.

§Inventory mapping (all rows covered by the lock test + harness):

| # | Jcrop 0.9.12 | cropperjs 1.6.2 |
|---|--------------|-----------------|
| 1 | `$(…).Jcrop({onChange,onSelect[,setSelect]}, apiCb)` | `new Cropper(img, {crop(e){…}, ready(){…}})`, handle in `cropper_api_controls[target]` |
| 2 | `setSelect: [x, y, x+w, y+h]` | `cropper.setData({x, y, width, height})` in `ready` |
| 3 | `onChange`/`onSelect(c)` with `{x,y,w,h}` | `crop(e)`, `e.detail = {x,y,width,height,…}` → `w/h` at the `JSON.stringify` boundary (endpoint-aware rounding — corner + edge, never past the image for `getSubimage`) |
| 4 | `api.setSelect([x, y, x2, y2])` | `cropper.setData({x, y, width, height})`; `viewMode: 1` keeps the box in-image (Jcrop parity) |
| 5 | `fx.step.backgroundColor` via jquery-color | cropper's own CSS shading; jquery-color pin + XSL entry **kept** (only the crop XSL loaded it, kept for the other editor shading flows per the don't-drop-blindly rule) |
| 6 | hidden `{param}` JSON `{x,y,w,h,resize_w,resize_h}` | identical — translation at the glue boundary, server untouched |
| 7 | XSL loads Jcrop js + Jcrop css + color + glue | XSL loads `cropper.min.js` + `cropper.min.css` + color + glue; field names/classes unchanged |

Open-question answers: CSS delta is `cropper.min.css` (own modal/handles CSS,
no `Jcrop.gif` equivalent needed); touch parity comes from cropper's
pointer/touch handling, keyboard parity keeps the pre-existing manual-input
fields path (unchanged); jquery-color has no other payload consumer but stays
pinned; `Jcrop.gif` deleted with the library. C5 installer-editor round-trip:
not run in this slice (`agent_safe_only` — full CMS install + browser
round-trip is host-install-only); proof is the ported Java lock/guard
(`InstallerPayloadVendoredJsAuditTest` + `ImageCropSelectionContractLockTest`)
plus the 32-check node harness driving the real glue. The pre-push Codex
review raised three interaction deltas ([P2]: init auto-crop postback on
empty controls, unbounded box vs getSubimage, independent rounding at the
edge); all three are fixed in the glue (readyFired suppression, viewMode: 1,
endpoint-aware rounding) and pinned by harness checks + lock-test tokens.
Slices 3+4 shipped
together (single reviewable increment): payload swap + glue rewrite + XSL +
lock/guard port + pin removal + product-docs note.
