# perc-toolkit scripts

Node-based helpers for this module. Pure node (no shell-outs, `path.join`
everywhere) so they run unchanged on Windows, Linux, and macOS.

## sync-installer-vendored-js.cjs

Refreshes the npm-tracked third-party JS shipped in the CMS installer
payload (`src/main/resources/InstallDir/...`, assembled verbatim
into the dist by `perc-distribution-tree`) from the pins in
`../package.json`:

- `cropperjs@1.6.2` → `rx_resources/js/cropper.min.js` + `rx_resources/css/cropper.min.css`
  (provenance banner + npm dist; replaces EOL Jcrop 0.9.12 per plan #7501)
- `jquery-color@3.0.0` → `rx_resources/js/jquery.color.js` (provenance banner + npm dist)
- `jquery-form@4.5.0` → `rx_resources/addins/psoimageeditor/js/form.js`
  (provenance banner + npm dist; historic file name kept so deployed editor
  pages keep working)

### Usage

```bash
cd modules/perc-toolkit
npm install
npm run sync
```

After any pin change, re-run `npm run sync` and commit the refreshed payload
bytes together with `package.json` / `package-lock.json` — the
`InstallerPayloadVendoredJsAuditTest` guard test pins the banners and
package.json pins, so payload drift fails the module build. See issues #7575
(image-crop cluster, replaces #6273's Jcrop pin per plan #7501) and #6274
(editor-legacy cluster, audit #6069).

## verify-cropper-contract.cjs

Executable parity bar for the cropperjs v1 migration (slice-2 spike output,
kept green): maps every plan `7501-jcrop-replacement-plan.md` §Inventory row
to the successor API and drives the frozen postback keys through the real
`cropper_custom.js` glue with stubbed jQuery/DOM (32 checks: dist shape,
payload provenance, restore/postback/manual-input/shading). Run after any
glue or cropper pin change:

```bash
cd modules/perc-toolkit
npm install
npm run verify
```
