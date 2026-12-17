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
 * Vitest spec: dead legacy Finder assets + page-pack retirement (#8394,
 * child of #4530).
 *
 * <p>#8074 retired the primary bridge JSPs, #8344 retired the remaining dead
 * classic JSP fragments, so the classic Miller-column Finder is no longer
 * mounted anywhere. This spec pins that the orphan Finder JS/CSS/JSP assets,
 * the {@code shared-finder.js} intermediate bundle, the six retired
 * {@code static-bundles.json} page packs, and the dead {@code perc_admin}
 * stylesheet include stay deleted / unconfigured.</p>
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// __dirname is <repo>/WebUI/src/test/ts/scripts. Going up 5 levels reaches
// the repo root.
const REPO_ROOT = resolve(__dirname, "../../../../..");
const WEBUI = join(REPO_ROOT, "WebUI");
const MINIFY = join(WEBUI, "src/main/resources/minify");

const RETIRED_ASSETS = [
  "WebUI/src/main/webapp/cm/widgets/perc_finder.js",
  "WebUI/src/main/webapp/cm/widgets/perc_finder_buttons.js",
  "WebUI/src/main/webapp/cm/plugins/perc_finder_root_display.js",
  "WebUI/src/main/webapp/cm/views/PercFinderView.js",
  "WebUI/src/main/webapp/cm/app/js/legacy/views/PercFinderView.js",
  "WebUI/src/main/webapp/cm/widgets/PercFinderListView/PercFinderListView.js",
  "WebUI/src/main/webapp/cm/widgets/PercFinderListView/PercFinderListView.css",
  "WebUI/src/main/webapp/cm/widgets/PercFinderListView/FinderSortingArrowDown.gif",
  "WebUI/src/main/webapp/cm/widgets/PercFinderListView/FinderSortingArrowUp.gif",
  "WebUI/src/main/webapp/cm/testing/test_PercAssetBrowserWidget.jsp",
  "WebUI/src/main/webapp/cm/mock/contentEditArea.jsp",
  "WebUI/src/main/webapp/cm/pages/testing/test_PercAssetBrowserWidget.jsp",
  "WebUI/src/main/webapp/cm/pages/mock/contentEditArea.jsp",
  "WebUI/war/widgets/perc_finder.js",
  "WebUI/war/widgets/perc_finder_buttons.js",
  "WebUI/war/plugins/perc_finder_root_display.js",
  "WebUI/war/views/PercFinderView.js",
  "WebUI/war/widgets/PercFinderListView/PercFinderListView.js",
  "WebUI/war/widgets/PercFinderListView/PercFinderListView.css",
  "WebUI/war/widgets/PercFinderListView/FinderSortingArrowDown.gif",
  "WebUI/war/widgets/PercFinderListView/FinderSortingArrowUp.gif",
  "WebUI/war/testing/test_PercAssetBrowserWidget.jsp",
  "WebUI/war/mock/contentEditArea.jsp",
];

const RETIRED_NAMES = [
  "perc_finder.js",
  "perc_finder_buttons.js",
  "perc_finder_root_display.js",
  "PercFinderView.js",
  "PercFinderListView.js",
  "PercFinderListView.css",
  "test_PercAssetBrowserWidget.jsp",
  "contentEditArea.jsp",
];

const RETIRED_PACKS = [
  "perc_dashboard",
  "perc_webmgt",
  "perc_publish",
  "perc_users",
  "perc_editTemplate",
  "perc_admin",
];

const IMPORT_TEMPLATE_MIRRORS = [
  "WebUI/src/main/webapp/cm/app/importTemplate.jsp",
  "WebUI/src/main/webapp/cm/pages/app/importTemplate.jsp",
  "WebUI/war/app/importTemplate.jsp",
];

const COMMON_CSS_MIRRORS = [
  "WebUI/src/main/webapp/cm/app/includes/common_css.jsp",
  "WebUI/src/main/webapp/cm/pages/app/includes/common_css.jsp",
  "WebUI/war/app/includes/common_css.jsp",
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "target" || entry === "node_modules") continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

describe("dead legacy Finder assets + page packs retired (#8394)", () => {
  it("keeps every retired Finder asset deleted in every tree", () => {
    for (const rel of RETIRED_ASSETS) {
      expect(existsSync(join(REPO_ROOT, rel)), rel).toBe(false);
    }
  });

  it("has no shared-finder intermediate bundle in common-bundles.json", () => {
    const config = JSON.parse(
      readFileSync(join(MINIFY, "common-bundles.json"), "utf8"),
    ) as { bundles: Array<{ name?: string; files?: string[] }> };
    const names = config.bundles.map((b) => b.name);
    expect(names).not.toContain("shared-finder.js");
    const files = config.bundles.flatMap((b) => b.files ?? []);
    for (const retired of [
      "widgets/perc_finder.js",
      "widgets/perc_finder_buttons.js",
      "widgets/PercFinderListView/PercFinderListView.js",
      "widgets/PercFinderListView/PercFinderListView.css",
      "views/PercFinderView.js",
    ]) {
      expect(files, `common-bundles.json still lists ${retired}`).not.toContain(
        retired,
      );
    }
    expect(JSON.stringify(config)).not.toContain("shared-finder");
  });

  it("keeps the six retired view packs out of static-bundles.json", () => {
    const config = JSON.parse(
      readFileSync(join(MINIFY, "static-bundles.json"), "utf8"),
    ) as { bundles: Array<{ name?: string }> };
    for (const bundle of config.bundles) {
      for (const retired of RETIRED_PACKS) {
        expect(
          bundle.name ?? "",
          `${bundle.name} retired #8394`,
        ).not.toContain(retired);
      }
    }
  });

  it("drops perc_admin.packed.min.css from importTemplate.jsp mirrors while keeping common_js", () => {
    for (const rel of IMPORT_TEMPLATE_MIRRORS) {
      const abs = join(REPO_ROOT, rel);
      expect(existsSync(abs), rel).toBe(true);
      const text = readFileSync(abs, "utf8");
      expect(text, `${rel} still loads perc_admin.packed.min.css`).not.toContain(
        "perc_admin.packed.min.css",
      );
      expect(text, `${rel} must stay the common_js.jsp test host`).toContain(
        'includes/common_js.jsp',
      );
    }
  });

  it("drops the deleted PercFinderListView stylesheet from common_css.jsp mirrors", () => {
    for (const rel of COMMON_CSS_MIRRORS) {
      const abs = join(REPO_ROOT, rel);
      expect(existsSync(abs), rel).toBe(true);
      expect(readFileSync(abs, "utf8"), rel).not.toContain("PercFinderListView");
    }
  });

  it("removes shared-finder.js from the legacy builder required intermediates", () => {
    for (const rel of [
      "WebUI/src/main/frontend/scripts/build-legacy-bundles.cjs",
      "WebUI/scripts/build-legacy-bundles.cjs",
    ]) {
      const text = readFileSync(join(REPO_ROOT, rel), "utf8");
      expect(text, rel).not.toContain('"shared-finder.js"');
    }
  });

  it("leaves no production JSP/TS/Java reference to the retired assets", () => {
    const roots = [
      join(WEBUI, "src/main/webapp"),
      join(WEBUI, "war"),
      join(WEBUI, "src/main/ts"),
      join(WEBUI, "src/main/java"),
    ];
    const offenders: string[] = [];
    for (const file of roots.flatMap((root) => walk(root))) {
      if (!/\.(jsp|ts|tsx|java|html)$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      for (const name of RETIRED_NAMES) {
        if (text.includes(name)) offenders.push(`${file}: ${name}`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("leaves no package/template consumer pointing at the retired page packs", () => {
    const roots = [
      join(REPO_ROOT, "modules/perc-packages/src/main/resources"),
      join(REPO_ROOT, "system/cms/content/applications"),
    ];
    const offenders: string[] = [];
    for (const file of roots.flatMap((root) => walk(root))) {
      if (!/\.(xsl|xml|contentType|html|jsp)$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      for (const retired of RETIRED_PACKS) {
        if (
          text.includes(`cm/cssMin/${retired}.packed`) ||
          text.includes(`cm/jslibMin/${retired}.packed`)
        ) {
          offenders.push(`${file}: ${retired}`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
