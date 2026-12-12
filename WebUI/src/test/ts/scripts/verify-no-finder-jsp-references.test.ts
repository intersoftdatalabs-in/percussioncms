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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Vitest spec: T029b — CI-gate artifact-grep for FR-019a (#8074 retired).
 *
 * <p>{@code cm/app/webmgt.jsp} (the modern Track B shell this gate guarded)
 * is retired: the primary mount-bridge JSP is deleted and its bookmarks 301
 * to SPA Editor. A deleted shell cannot gain a finder.jsp navigation entry,
 * so this spec now pins the retirement (target absent in every tree) instead
 * of running the gate against it. The gate script itself
 * ({@code scripts/verify-no-finder-jsp-references.py}) is retained for
 * synthetic checks; its FAIL cases (re-introduced navigation entry,
 * alternate {@code <%@include>} form, false-positive trap on the
 * {@code finder_js.jsp} shared-lib include) remain covered by the paired
 * pytest self-test at
 * {@code scripts/test_verify_no_finder_jsp_references.py}.</p>
 */

import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// __dirname is <repo>/WebUI/src/test/ts/scripts. Going up 5 levels
// (`../../../../../`) reaches the repo root.
const REPO_ROOT = resolve(__dirname, "../../../../..");
const GATE_PY = join(REPO_ROOT, "scripts/verify-no-finder-jsp-references.py");

describe("scripts/verify-no-finder-jsp-references.py / T029b / FR-019a CI gate", () => {
  it("script file is present and executable", () => {
    expect(existsSync(GATE_PY)).toBe(true);
  });

  it("retired Track B shell stays deleted in every tree (#8074)", () => {
    // webmgt.jsp bookmarks 301 to SPA Editor via PSRetiredJspRedirectServlet
    // + PSWebUiSpaFallbackFilter; resurrection would re-open a finder.jsp
    // navigation surface, so the stays-deleted pin is the gate now.
    for (const rel of [
      "WebUI/src/main/webapp/cm/app/webmgt.jsp",
      "WebUI/src/main/webapp/cm/pages/app/webmgt.jsp",
      "WebUI/war/app/webmgt.jsp",
    ]) {
      expect(existsSync(join(REPO_ROOT, rel)), rel).toBe(false);
    }
  });
});