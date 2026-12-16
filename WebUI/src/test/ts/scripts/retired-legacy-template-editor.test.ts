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
 * Vitest spec: legacy template-editor / new-site dialog retirement (#8226).
 *
 * <p>The React replacements already own both flows ({@code SiteCreateWizard}
 * for new sites, the Design template editor for templates). This spec pins
 * that the classic JSPs (all dual-ship mirrors) and the only JS caller of the
 * new-site dialog JSP stay deleted, and that no shipped WebUI source or bundle
 * configuration references them again.</p>
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// __dirname is <repo>/WebUI/src/test/ts/scripts. Going up 5 levels reaches
// the repo root.
const REPO_ROOT = resolve(__dirname, "../../../../..");
const WEBUI = join(REPO_ROOT, "WebUI");

const RETIRED_JSP_MIRRORS = [
  "WebUI/src/main/webapp/cm/app/dialogs/perc_newSiteDialog.jsp",
  "WebUI/src/main/webapp/cm/pages/app/dialogs/perc_newSiteDialog.jsp",
  "WebUI/war/app/dialogs/perc_newSiteDialog.jsp",
  "WebUI/src/main/webapp/cm/app/includes/template/editTemplate_css.jsp",
  "WebUI/src/main/webapp/cm/app/includes/template/editTemplate_js.jsp",
  "WebUI/src/main/webapp/cm/pages/app/includes/template/editTemplate_css.jsp",
  "WebUI/src/main/webapp/cm/pages/app/includes/template/editTemplate_js.jsp",
  "WebUI/war/app/includes/template/editTemplate_css.jsp",
  "WebUI/war/app/includes/template/editTemplate_js.jsp",
];

// The only JS that loaded perc_newSiteDialog.jsp as its wizard template.
const RETIRED_JS_MIRRORS = [
  "WebUI/src/main/webapp/cm/app/js/legacy/plugins/perc_newsitedialog.js",
  "WebUI/src/main/webapp/cm/plugins/perc_newsitedialog.js",
  "WebUI/war/plugins/perc_newsitedialog.js",
];

const RETIRED_NAMES = [
  "perc_newSiteDialog.jsp",
  "editTemplate_css.jsp",
  "editTemplate_js.jsp",
  "perc_newsitedialog.js",
];

const SCAN_ROOTS = [
  join(WEBUI, "src/main/webapp"),
  join(WEBUI, "war"),
  join(WEBUI, "src/main/resources/minify"),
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

describe("legacy template-editor / new-site dialog retirement (#8226)", () => {
  it("keeps every retired JSP and JS mirror deleted", () => {
    for (const rel of [...RETIRED_JSP_MIRRORS, ...RETIRED_JS_MIRRORS]) {
      expect(existsSync(join(REPO_ROOT, rel)), rel).toBe(false);
    }
  });

  it("has no shipped source or bundle reference to the retired files", () => {
    const offenders: string[] = [];
    for (const file of SCAN_ROOTS.flatMap((root) => walk(root))) {
      const text = readFileSync(file, "utf8");
      for (const name of RETIRED_NAMES) {
        if (text.includes(name)) offenders.push(`${file}: ${name}`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("keeps the React replacements in place", () => {
    for (const rel of [
      "WebUI/src/main/ts/contentExplorer/wizards/SiteCreateWizard.tsx",
      "WebUI/src/main/ts/design/TemplateSourceEditor.tsx",
    ]) {
      expect(existsSync(join(REPO_ROOT, rel)), rel).toBe(true);
    }
  });
});
