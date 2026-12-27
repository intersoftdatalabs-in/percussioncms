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

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const TS_ROOT = resolve(__dirname, "../../../main/ts");

function readSource(relativePath: string): string {
  return readFileSync(resolve(TS_ROOT, relativePath), "utf8");
}

describe("placeholder literal hygiene (#9203)", () => {
  const placeholderComponents = [
    "admin/tools/AuthReadinessPanel.tsx",
    "architecture/ExternalLinkDialog.tsx",
    "auth/MfaChallengePage.tsx",
    "auth/MfaSetupPage.tsx",
    "dashboard/IframeWidget.tsx",
    "profile/InlineStepUpPrompt.tsx",
    "profile/MfaSecurityPanel.tsx",
  ];

  it.each(placeholderComponents)(
    "%s has no hardcoded placeholder literal",
    (relativePath) => {
      const source = readSource(relativePath);
      expect(source).not.toMatch(/\bplaceholder\s*=\s*["']/);
    },
  );

  it("removes the dead PUBLISH_PLACEHOLDER_SECTION key", () => {
    const source = readSource("i18n/message.ts");
    expect(source).not.toContain("PUBLISH_PLACEHOLDER_SECTION");
    expect(source).not.toContain(
      "perc.ui.publish.modern@Section Coming Soon",
    );
  });
});
