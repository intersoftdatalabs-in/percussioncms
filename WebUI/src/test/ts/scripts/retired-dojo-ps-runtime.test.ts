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
 * Vitest spec: legacy Dojo 0.4.3 / ps.* runtime retirement (#8541, child
 * of #4530) — WebUI side.
 *
 * <p>The four dead Minuet publish template JSPs under
 * {@code war/app/includes/minuetPublishTemplates/} stay deleted, and
 * {@code importTemplate.jsp} (kept alive as the {@code common_js.jsp}
 * Playwright host until #8077) HTML-escapes its reflected {@code message}
 * parameter in every mirror instead of emitting it raw. The live
 * script-payload behaviour is proven by the Playwright spec
 * {@code classic-import-template-xss.spec.js} in perc-qa-automation.</p>
 */

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// __dirname is <repo>/WebUI/src/test/ts/scripts. Going up 5 levels reaches
// the repo root.
const REPO_ROOT = resolve(__dirname, "../../../../..");

const RETIRED_MINUET_JSP = [
  "publishTemplates.jsp",
  "publishLogTemplates.jsp",
  "publishStatusTemplates.jsp",
  "publishIncrementalPreviewTemplates.jsp",
];

const IMPORT_TEMPLATE_MIRRORS = [
  "WebUI/src/main/webapp/cm/app/importTemplate.jsp",
  "WebUI/src/main/webapp/cm/pages/app/importTemplate.jsp",
  "WebUI/war/app/importTemplate.jsp",
];

describe("ps/compat.js shim test retired with the ps.* runtime (#8541)", () => {
  it("keeps compat.test.js deleted alongside system ps/compat.js", () => {
    expect(
      existsSync(join(REPO_ROOT, "WebUI/src/test/js/compat.test.js")),
    ).toBe(false);
    expect(
      existsSync(
        join(
          REPO_ROOT,
          "system/cms/content/applications/sys_resources/ApplicationFiles/ps/compat.js",
        ),
      ),
    ).toBe(false);
  });
});

describe("dead Minuet publish JSPs retired (#8541)", () => {
  it("keeps every minuetPublishTemplates JSP deleted", () => {
    for (const name of RETIRED_MINUET_JSP) {
      const rel = join("WebUI/war/app/includes/minuetPublishTemplates", name);
      expect(existsSync(join(REPO_ROOT, rel)), rel).toBe(false);
    }
  });
});

describe("importTemplate.jsp reflected message is HTML-escaped (#8541)", () => {
  it("escapes message with StringEscapeUtils in every mirror", () => {
    for (const rel of IMPORT_TEMPLATE_MIRRORS) {
      const abs = join(REPO_ROOT, rel);
      expect(existsSync(abs), rel).toBe(true);
      const text = readFileSync(abs, "utf8");
      // The host stays alive for the classic common_js.jsp Playwright specs.
      expect(text, `${rel} must stay the common_js.jsp test host`).toContain(
        'includes/common_js.jsp',
      );
      expect(text, `${rel} must import StringEscapeUtils`).toContain(
        'import="org.apache.commons.text.StringEscapeUtils"',
      );
      expect(
        text,
        `${rel} must not emit the raw reflected message parameter`,
      ).not.toContain("<%=message%>");
      expect(
        text,
        `${rel} must escape the reflected message (null-guarded)`,
      ).toContain(
        'message == null ? "" : StringEscapeUtils.escapeHtml4(message)',
      );
    }
  });
});
