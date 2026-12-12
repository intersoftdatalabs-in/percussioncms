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

import { describe, expect, it } from "vitest";
import { catalogColors } from "../../../main/ts/developer/catalogStyles";
import { SOURCE_TOKEN_COLORS } from "../../../main/ts/developer/templateSourceViewer";

/**
 * WCAG 2.x contrast regression gate for the Developer IA shell (#8094).
 *
 * <p>Axe flagged the shell's {@code color-contrast} rule (60 nodes): the
 * {@code accent} token sat at 4.6:1 on white but only 4.3:1 on the
 * {@code #ebf8ff} selected-tree fill and 4.4:1 on {@code #f7fafc} surfaces,
 * and the {@code empty} token sat at 4.0:1 on white. Every pair below must
 * clear the 4.5:1 normal-text bar so the Playwright axe gate
 * ({@code developer-ia-shell.spec.js › shell has no serious axe violations})
 * stays green.</p>
 */
function luminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const linear = (c: number): number =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return (
    0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  );
}

function contrastRatio(fg: string, bg: string): number {
  const hi = Math.max(luminance(fg), luminance(bg));
  const lo = Math.min(luminance(fg), luminance(bg));
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE = "#ffffff";
const SELECTED_FILL = "#ebf8ff";
const SOURCE_FILL = "#f7fafc";

describe("Developer catalog contrast tokens (#8094)", () => {
  it.each([
    ["accent on white", catalogColors.accent, WHITE],
    ["accent on selected-tree fill", catalogColors.accent, SELECTED_FILL],
    ["accent on source-viewer fill", catalogColors.accent, SOURCE_FILL],
    ["white on accent fill", WHITE, catalogColors.accent],
    ["empty on white", catalogColors.empty, WHITE],
    ["empty on source-viewer fill", catalogColors.empty, SOURCE_FILL],
    ["muted on white", catalogColors.muted, WHITE],
    ["text on white", catalogColors.text, WHITE],
    ["text on selected-tree fill", catalogColors.text, SELECTED_FILL],
    ["error on white", catalogColors.error, WHITE],
  ])("%s meets WCAG AA normal text (4.5:1)", (_label, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("source comment token meets WCAG AA on the source-viewer fill", () => {
    expect(contrastRatio(SOURCE_TOKEN_COLORS.comment, SOURCE_FILL))
      .toBeGreaterThanOrEqual(4.5);
  });
});
