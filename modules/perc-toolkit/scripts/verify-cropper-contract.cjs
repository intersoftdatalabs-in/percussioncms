#!/usr/bin/env node

/*
 * Verifies the installer image-crop contract against the maintained
 * cropperjs v1 successor (issue #7575, plan #7501 — replaces EOL Jcrop
 * 0.9.12).
 *
 * Slice-2 spike output, kept as the executable parity bar for the
 * migration: every plan §Inventory row is mapped to the successor API and
 * asserted here, plus the frozen server postback keys are driven through
 * the real first-party glue (`cropper_custom.js`) with stubbed jQuery/DOM.
 *
 * Usage:
 *   cd modules/perc-toolkit && npm install && npm run verify
 *
 * Portability: pure node (path.join, vm, no shell-outs) — runs on Windows,
 * Linux, and macOS. See scripts/README.md.
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const MODULE_DIR = path.dirname(__dirname);
const NODE_MODULES_DIR = path.join(MODULE_DIR, "node_modules");
const RESOURCES_DIR = path.join(MODULE_DIR, "src", "main", "resources", "InstallDir");
const PAYLOAD_JS_DIR = path.join(RESOURCES_DIR, "rx_resources", "js");
const PAYLOAD_CSS_DIR = path.join(RESOURCES_DIR, "rx_resources", "css");

let passed = 0;
function check(name, cond) {
  if (!cond) {
    console.error(`FAIL: ${name}`);
    process.exitCode = 1;
    return;
  }
  passed += 1;
  console.log(`ok: ${name}`);
}

function read(p) {
  return fs.readFileSync(p, "utf8");
}

// ---------------------------------------------------------------------------
// 1. Successor dist shape (§Inventory rows 1-5): plain-script global build,
//    selection API, own shading CSS — the v1-over-v2 decision.
// ---------------------------------------------------------------------------
const distJs = read(path.join(NODE_MODULES_DIR, "cropperjs", "dist", "cropper.min.js"));
check("dist: cropperjs 1.6.2 version banner", distJs.includes("Cropper.js v1.6.2"));
check("dist: MIT license grant", distJs.includes("Released under the MIT license"));
check("dist: global Cropper export (plain <script>, no bundler)", distJs.includes("Cropper"));
for (const api of ["getData", "setData"]) {
  check(`dist: selection API ${api} (row 1 init / row 4 manual sync)`, distJs.includes(api));
}

const distCss = read(path.join(NODE_MODULES_DIR, "cropperjs", "dist", "cropper.min.css"));
check("dist css: cropperjs 1.6.2 version banner", distCss.includes("Cropper.js v1.6.2"));
for (const selector of [".cropper-modal", ".cropper-face", ".cropper-view-box"]) {
  check(
    `dist css: own crop shading ${selector} (row 5, no jquery-color needed)`,
    distCss.includes(selector),
  );
}

// ---------------------------------------------------------------------------
// 2. Payload copies carry the npm provenance (§Rollback: sync is the source
//    of truth).
// ---------------------------------------------------------------------------
const payloadJs = read(path.join(PAYLOAD_JS_DIR, "cropper.min.js"));
check("payload js: Percussion npm-provenance banner", payloadJs.includes("cropperjs@1.6.2"));
check("payload js: issue #7575 recorded", payloadJs.includes("#7575"));
check("payload js: still the 1.6.2 dist bytes", payloadJs.includes("Cropper.js v1.6.2"));

const payloadCss = read(path.join(PAYLOAD_CSS_DIR, "cropper.min.css"));
check("payload css: Percussion npm-provenance banner", payloadCss.includes("cropperjs@1.6.2"));
check("payload css: still the 1.6.2 dist bytes", payloadCss.includes("Cropper.js v1.6.2"));

// ---------------------------------------------------------------------------
// 3. Behavioral parity through the real glue (rows 2, 3, 4, 6): stub jQuery,
//    DOM, and Cropper; drive bind/restore/crop/manual-input; assert the
//    frozen postback keys x/y/w/h (+ resize_w/resize_h).
// ---------------------------------------------------------------------------
const glue = read(path.join(PAYLOAD_JS_DIR, "cropper_custom.js"));

const fields = new Map(); // selector -> { value }
const containers = new Map(); // selector -> { html }
const changeHandlers = new Map(); // selector -> fn
let readyFn = null;

function fieldFor(selector) {
  if (!fields.has(selector)) {
    fields.set(selector, { value: "" });
  }
  return fields.get(selector);
}

function makeSelection(selector) {
  return {
    val(v) {
      const f = fieldFor(selector);
      if (v === undefined) {
        return f.value;
      }
      f.value = String(v);
      return this;
    },
    attr(name, v) {
      if (selector === "#test_param > img") {
        return selector;
      }
      if (name === "data-param-name") {
        return "test_param";
      }
      return v === undefined ? "" : this;
    },
    html(h) {
      containers.set(selector, h);
      return this;
    },
    get() {
      return { __fakeImg: selector };
    },
    change(fn) {
      changeHandlers.set(selector, fn);
      return this;
    },
    parent() {
      return { attr() { return "test_param"; } };
    },
    ready(fn) {
      readyFn = fn;
      return this;
    },
  };
}

function fakeDollar(arg) {
  if (arg && arg.__isDocument) {
    return { ready(fn) { readyFn = fn; } };
  }
  if (typeof arg === "string") {
    return makeSelection(arg);
  }
  // $(this) inside handlers — the fake input's parent carries data-param-name.
  return {
    parent() {
      return { attr() { return "test_param"; } };
    },
  };
}
fakeDollar.inArray = (item, arr) => arr.indexOf(item);

const cropperInstances = [];
class FakeCropper {
  constructor(img, opts) {
    this.img = img;
    this.opts = opts;
    this.setDataCalls = [];
    this.cropCalls = 0;
    cropperInstances.push(this);
  }
  setData(data) {
    this.setDataCalls.push(data);
  }
  crop() {
    // cropperjs v1 crop(): show the crop box manually (no-op when shown).
    this.cropCalls += 1;
    return this;
  }
  getData(rounded) {
    // Mirror of cropperjs v1 getData(true): endpoint-aware rounding.
    const d = { x: 10.4, y: 20.6, width: 100.2, height: 50.7 };
    if (rounded) {
      const right = Math.round(d.x + d.width);
      const bottom = Math.round(d.y + d.height);
      d.x = Math.round(d.x);
      d.y = Math.round(d.y);
      d.width = right - d.x;
      d.height = bottom - d.y;
    }
    return d;
  }
  destroy() {}
}

const sandbox = {
  $: fakeDollar,
  jQuery: fakeDollar,
  document: { __isDocument: true },
  location: { protocol: "http:", hostname: "cms", port: "" },
  Cropper: FakeCropper,
  console,
};
vm.createContext(sandbox);
vm.runInContext(glue, sandbox, { filename: "cropper_custom.js" });
// Fire the document-ready wiring: registers the manual-input change
// handler (no _hash inputs exist in the stub DOM, so no binding runs).
if (typeof readyFn === "function") {
  readyFn();
}

const target = "test_param";
const hidden = `input[name='${target}']`;
const val = (suffix) => fieldFor(`input[name='${target}${suffix}']`).value;

// Empty control (Jcrop no-preselect parity): the autoCrop init selection is
// cosmetic — the hidden field stays empty until the user acts.
fieldFor(hidden).value = "";
sandbox.bind_cropper(target);
check("glue: Cropper constructed for the control", cropperInstances.length === 1);
check("glue: registry keeps the per-control handle", sandbox.cropper_api_controls[target] instanceof FakeCropper);
const empty = cropperInstances[0];
check("glue: selection stays inside the image (viewMode 1)", empty.opts.viewMode === 1);
check("glue: empty control starts with no crop box (autoCrop false)", empty.opts.autoCrop === false);
empty.opts.crop({ detail: { x: 8, y: 8, width: 80, height: 80 } });
check("glue: init auto-crop on empty control posts nothing", fieldFor(hidden).value === "");
empty.opts.ready();
// Issue #7598: a responsive redraw after ready re-emits a crop event for
// the default rectangle with no user action — the hidden field must stay
// empty until an explicit selection exists.
empty.opts.crop({ detail: { x: 8.4, y: 8.6, width: 80.2, height: 80.7 } });
check("glue: resize redraw before selection posts nothing (#7598)", fieldFor(hidden).value === "");
// A user drag (cropstart) is the explicit selection that enables posting.
empty.opts.cropstart();
empty.opts.crop({ detail: { x: 8.4, y: 8.6, width: 80.2, height: 80.7 } });
check(
  "glue: first user crop after ready posts integer keys",
  fieldFor(hidden).value === JSON.stringify({ x: 8, y: 9, w: 81, h: 80 }),
);
// A click without a drag (or a pinch-zoom) fires cropstart but creates no
// box — Cropper reports an empty rectangle, which is never a selection.
empty.opts.crop({ detail: { x: 0, y: 0, width: 0, height: 0 } });
check(
  "glue: empty rectangle after activation still posts nothing (#7598)",
  fieldFor(hidden).value === JSON.stringify({ x: 8, y: 9, w: 81, h: 80 }),
);

// Endpoint-aware rounding: a selection touching the image edge must not
// post past it (x=0.5, width=99.5 on a 100px image posts w=99, not w=100).
empty.opts.crop({ detail: { x: 0.5, y: 0.5, width: 99.5, height: 99.5 } });
check(
  "glue: edge selection rounds endpoints, not dimensions",
  fieldFor(hidden).value === JSON.stringify({ x: 1, y: 1, w: 99, h: 99 }),
);

// Restore path (row 2): stored JSON re-preselects via setData with
// width/height (not Jcrop x2/y2 corners).
cropperInstances.length = 0;
fieldFor(hidden).value = JSON.stringify({ x: 10, y: 20, w: 100, h: 50 });
sandbox.bind_cropper(target);
check("glue: restore binds a fresh Cropper", cropperInstances.length === 1);
check("glue: restore registers the per-control handle", sandbox.cropper_api_controls[target] instanceof FakeCropper);
const instance = cropperInstances[0];
check("glue: restored control keeps the initial crop box (autoCrop true)", instance.opts.autoCrop === true);
instance.opts.ready();
check(
  "glue: restore setData maps w/h to width/height",
  JSON.stringify(instance.setDataCalls[0]) === JSON.stringify({ x: 10, y: 20, width: 100, height: 50 }),
);
check("glue: restore repopulates the manual inputs", val("_x") === "10" && val("_h") === "50");

// Postback path (rows 3+6): crop event detail {x,y,width,height} posts the
// frozen {x,y,w,h} integer keys.
fieldFor(`input[name='${target}_resize_w']`).value = "300";
fieldFor(`input[name='${target}_resize_h']`).value = "200";
instance.opts.crop({ detail: { x: 10.4, y: 20.6, width: 100.2, height: 50.7 } });
const posted = JSON.parse(fieldFor(hidden).value);
check(
  "glue: postback translates width/height to endpoint-rounded integers",
  posted.x === 10 && posted.y === 21 && posted.w === 101 && posted.h === 50,
);
check(
  "glue: postback attaches integer resize_w/resize_h",
  posted.resize_w === 300 && posted.resize_h === 200,
);
check("glue: crop event rewrites the manual inputs", val("_x") === "10" && val("_w") === "101");

// Malformed JSON (row 2): silent fallback, no preselect, no throw.
cropperInstances.length = 0;
fieldFor(hidden).value = "not json{";
sandbox.bind_cropper(target);
check("glue: malformed JSON still binds without throwing", cropperInstances.length === 1);
const fallback = cropperInstances[0];
fallback.opts.ready();
check("glue: malformed JSON skips the restore setData", fallback.setDataCalls.length === 0);

// Manual-input sync (row 4): typing x/y/w/h re-drives setData.
fieldFor(`input[name='${target}_x']`).value = "5";
fieldFor(`input[name='${target}_y']`).value = "6";
fieldFor(`input[name='${target}_w']`).value = "70";
fieldFor(`input[name='${target}_h']`).value = "80";
const onChange = changeHandlers.get(".image_cropper_inputs input");
check("glue: manual-input change handler registered", typeof onChange === "function");
onChange.call({});
const synced = fallback.setDataCalls[0];
check(
  "glue: manual inputs sync through setData as width/height",
  synced && synced.x === 5 && synced.y === 6 && synced.width === 70 && synced.height === 80,
);
check(
  "glue: manual input shows the crop box first (autoCrop-disabled controls)",
  fallback.cropCalls === 1,
);
// Issue #7598: accepting a manual edit is an explicit selection — later
// crop events (e.g. a resize redraw) post again. (The resize_w/resize_h
// manual inputs still hold the postback section's 300/200, so compare the
// parsed core keys rather than the whole JSON string.)
fallback.opts.crop({ detail: { x: 5.4, y: 6.6, width: 70.2, height: 80.7 } });
const reposted = JSON.parse(fieldFor(hidden).value);
check(
  "glue: crop event after manual input posts integer keys",
  reposted.x === 5 && reposted.y === 7 && reposted.w === 71 && reposted.h === 80,
);

// Document-ready wiring survives (init entry points).
check("glue: init entry points intact", typeof sandbox.init_crop_controls === "function");

console.log(passed + " crop-contract checks passed.");
