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

function zIndexFor(css: string, className: string): number {
  // Comments may mention z-index values; only real declarations count.
  const declarations = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const block = declarations.match(
    new RegExp(`\\.${className}\\s*\\{([^}]*)\\}`),
  );
  expect(block, `.${className} rule`).not.toBeNull();
  const zIndex = (block as RegExpMatchArray)[1].match(/z-index:\s*(-?\d+)/);
  expect(zIndex, `.${className} z-index`).not.toBeNull();
  return Number((zIndex as RegExpMatchArray)[1]);
}

describe("Active Assembly style layering contract", () => {
  it("keeps the rich-text toolbar below modal dialogs (#8218)", () => {
    const css = readFileSync(
      resolve(__dirname, "../../../main/ts/assembly/AssemblyHost.module.css"),
      "utf8",
    );
    expect(zIndexFor(css, "richToolbar")).toBeLessThan(
      zIndexFor(css, "dialog"),
    );
  });

  it("gives every fieldEdit control a dark fill behind its light label (#9218)", () => {
    const css = readFileSync(
      resolve(__dirname, "../../../main/ts/assembly/AssemblyHost.module.css"),
      "utf8",
    );
    const declarations = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const block = declarations.match(/\.fieldEdit\s*\{([^}]*)\}/);
    expect(block, ".fieldEdit rule").not.toBeNull();
    expect((block as RegExpMatchArray)[1]).toMatch(/background:\s*#0f172a/i);
  });
});
