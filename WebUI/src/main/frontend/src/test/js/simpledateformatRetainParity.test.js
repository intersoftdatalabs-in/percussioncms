/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Behavioral parity for the single pinned Tim Down simpledateformat.js
 * copy (issue #7502, parent audit #5627).
 *
 * Slice-3 dedupe collapsed four byte-identical twins to the
 * provenance-bannered survivor at
 * `cm/jslib/.../moment-jdateformatparser/simpledateformat.js` (not on
 * npm: `simpledateformat@0.0.0` is a README-less stub, not the Tim Down
 * lib — same "kept as committed source" rule as #5665). Both bundle
 * pipelines concat that survivor (minify/common-ui-bundle.json and
 * perc-common-ui-bundle build-scripts/bundle.mjs).
 *
 * This file pins the behavior contract the live call sites rely on —
 * `new SimpleDateFormat(pattern).format(date)` in PercResultView and
 * PercCommentsView (delivery-tier date rendering). All assertions use
 * local-time constructors and locale-free patterns so they are
 * timezone-independent (the Z/timezone branch is deliberately
 * unpinned).
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = dirname(dirname(dirname(__dirname)));
const SURVIVOR = join(
  FRONTEND_ROOT,
  "..",
  "webapp",
  "cm",
  "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
);

function loadSimpleDateFormat() {
  const src = readFileSync(SURVIVOR, "utf8");
  // The file assigns a function-scoped `var SimpleDateFormat` inside an
  // IIFE and extends Date.prototype with helpers. Appending a return
  // captures the constructor without leaking a global, and the helpers
  // are additive (no standard Date method is overridden).
  const factory = new Function(`${src}\nreturn SimpleDateFormat;`);
  const Ctor = factory();
  expect(typeof Ctor, "survivor does not define SimpleDateFormat").toBe(
    "function",
  );
  return Ctor;
}

// 2026-03-04 is a Wednesday; local-time construction keeps every case
// below independent of the runner's time zone.
const DATE = new Date(2026, 2, 4, 15, 30, 5);
const MIDNIGHT_AM = new Date(2026, 0, 5, 9, 7, 3);

describe("simpledateformat single-copy behavior parity (issue #7502)", () => {
  it("formats numeric date/time patterns the delivery views rely on", () => {
    const SimpleDateFormat = loadSimpleDateFormat();
    expect(new SimpleDateFormat("yyyy-MM-dd").format(DATE)).toBe(
      "2026-03-04",
    );
    expect(new SimpleDateFormat("dd/MM/yyyy HH:mm:ss").format(DATE)).toBe(
      "04/03/2026 15:30:05",
    );
    expect(new SimpleDateFormat("yy-M-d H:m:s").format(MIDNIGHT_AM)).toBe(
      "26-1-5 9:7:3",
    );
  });

  it("formats text patterns (day/month names, AM/PM)", () => {
    const SimpleDateFormat = loadSimpleDateFormat();
    expect(new SimpleDateFormat("EEEE, MMMM d, yyyy").format(DATE)).toBe(
      "Wednesday, March 4, 2026",
    );
    expect(new SimpleDateFormat("EEE MMM dd hh:mm a").format(DATE)).toBe(
      "Wed Mar 04 03:30 PM",
    );
    expect(new SimpleDateFormat("EEE MMM dd hh:mm a").format(MIDNIGHT_AM)).toBe(
      "Mon Jan 05 09:07 AM",
    );
  });

  it("passes quoted literals through and keeps era output stable", () => {
    const SimpleDateFormat = loadSimpleDateFormat();
    expect(new SimpleDateFormat("yyyy-MM-dd 'at' HH:mm").format(DATE)).toBe(
      "2026-03-04 at 15:30",
    );
    expect(new SimpleDateFormat("G yyyy").format(DATE)).toBe("AD 2026");
  });
});
