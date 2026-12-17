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
 * Static-resource contract for editor toolbar icons (#3332 / parent #3329).
 *
 * The files live under {@code /cm/images/icons/editor}. The classic toolbar
 * JSPs that used to request them were retired in #8344 (the SPA editor
 * toolbar requests the canonical tree — not {@code /cm/pages/app/images/...}
 * which 404s under the SPA mount).
 */

import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const webappRoot = resolve(__dirname, "../../../main/webapp");

const TOOLBAR_JSPS = [
  "cm/app/includes/content_toolbar.jsp",
  "cm/pages/app/includes/content_toolbar.jsp",
] as const;

// #8344: the classic content_toolbar.jsp includes (and the whole unused
// cm/app includes cluster) are retired; the SPA editor toolbar owns the
// icons now. This spec therefore only pins that the retired toolbar JSPs
// stay deleted while the canonical icon assets keep shipping.
const RETIRED_TOOLBAR_JSPS = TOOLBAR_JSPS;

const EDITOR_ICONS = [
  "cm/images/icons/editor/delete.png",
  "cm/images/icons/editor/edit.png",
] as const;

describe("editor toolbar icon assets (#3332)", () => {
  it("ships delete.png and edit.png under /cm/images/icons/editor", () => {
    for (const rel of EDITOR_ICONS) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(true);
    }
  });

  it("retired classic toolbar JSPs stay deleted (#8344)", () => {
    for (const rel of RETIRED_TOOLBAR_JSPS) {
      expect(existsSync(resolve(webappRoot, rel)), rel).toBe(false);
    }
  });
});
