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
 * Behavioral parity for the retained tnwinc htmldiff.js vendored cut
 * (issue #7378, parent audit #5627).
 *
 * The revision-compare surface (React Assembly Compare, #8117) does not use
 * this cut; the retained vendored file (issue #7378, parent audit #5627) is
 * still loaded by the legacy JSP common bundle. Historically compare.jsp
 * twins called `htmldiff(page1, page2)`; that window is retired and the cut
 * stays pinned under a recorded retain-with-provenance decision: the cut is
 * behaviorally identical to npm `htmldiff@0.0.4`'s `src/htmldiff.coffee`
 * (same lineage, MIT), while the npm tarball itself is unusable
 * (source-only CoffeeScript, broken `main`, `coffee-script: *` dep) and
 * the upstream repo has been deleted — so npm-track was rejected and the
 * file is stay-pinned (see the provenance banner in the file head and the
 * `slice-5A-F1` guard in jslibVendoredAudit.test.js).
 *
 * This file pins the behavior contract the live call sites rely on:
 *
 *   - the UMD export surface (callable diff + html_to_tokens,
 *     find_matching_blocks, calculate_operations, render_operations),
 *   - the README example output (`this is some <ins>more </ins>text`),
 *   - insert/delete wrapping (`<ins>`/`<del>`) the compare dialog shows,
 *   - identical-input passthrough (no diff markup when pages match),
 *   - both shipped trees (live webapp + war mirror) load and agree.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = dirname(dirname(dirname(__dirname)));
const WEBAPP_CM = join(FRONTEND_ROOT, "..", "webapp", "cm");
const WAR_ROOT = join(FRONTEND_ROOT, "..", "..", "..", "war");

function loadHtmldiff(abs) {
  const src = readFileSync(abs, "utf8");
  const module = { exports: {} };
  // The file is UMD (define / CommonJS / window global). Force the
  // CommonJS branch with a fresh module object so the load works the same
  // under jsdom (where `window` exists) and plain node.
  const factory = new Function("module", "exports", "define", "window", src);
  factory(module, module.exports, undefined, undefined);
  return module.exports;
}

const LIVE = join(WEBAPP_CM, "widgets/htmldiff.js");
const WAR_TWIN = join(WAR_ROOT, "widgets/htmldiff.js");

describe("htmldiff retained-cut behavior parity (issue #7378)", () => {
  it("exposes the tnwinc export surface both trees agree on", () => {
    for (const abs of [LIVE, WAR_TWIN]) {
      const htmldiff = loadHtmldiff(abs);
      expect(typeof htmldiff, `${abs} does not export a callable`).toBe(
        "function",
      );
      for (const api of [
        "html_to_tokens",
        "find_matching_blocks",
        "calculate_operations",
        "render_operations",
      ]) {
        expect(typeof htmldiff[api], `${abs} lost .${api}`).toBe("function");
      }
    }
  });

  it("reproduces the upstream README example", () => {
    const htmldiff = loadHtmldiff(LIVE);
    expect(
      htmldiff("<p>this is some text</p>", "<p>this is some more text</p>"),
    ).toBe("<p>this is some <ins>more </ins>text</p>");
  });

  it("wraps insertions and deletions the compare dialog shows", () => {
    const htmldiff = loadHtmldiff(LIVE);
    expect(htmldiff("<p>aaa</p>", "<p>bbb</p>")).toBe(
      "<p><del>aaa</del><ins>bbb</ins></p>",
    );
    expect(htmldiff("<div><p>one two three</p></div>", "<div><p>one four three</p></div>")).toBe(
      "<div><p>one <del>two</del><ins>four</ins> three</p></div>",
    );
    expect(htmldiff("", "<p>new</p>")).toBe("<p><ins>new</ins></p>");
    expect(htmldiff("<p>old</p>", "")).toBe("<p><del>old</del></p>");
  });

  it("passes identical pages through with no diff markup", () => {
    const htmldiff = loadHtmldiff(LIVE);
    expect(htmldiff("<p>hello</p>", "<p>hello</p>")).toBe("<p>hello</p>");
  });

  it("live and war trees render identically (reconciled #7378)", () => {
    const live = loadHtmldiff(LIVE);
    const war = loadHtmldiff(WAR_TWIN);
    const pairs = [
      ["<p>this is some text</p>", "<p>this is some more text</p>"],
      ["<p>aaa</p>", "<p>bbb</p>"],
      ["<p>same</p>", "<p>same</p>"],
    ];
    for (const [before, after] of pairs) {
      expect(
        war(before, after),
        `war twin diverged for ${before} vs ${after}`,
      ).toBe(live(before, after));
    }
  });
});
