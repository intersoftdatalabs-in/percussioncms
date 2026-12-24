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
import {
  DEFAULT_CUSTOM_WIDTH,
  MAX_VIEWPORT_HEIGHT,
  MAX_VIEWPORT_WIDTH,
  MIN_VIEWPORT_HEIGHT,
  MIN_VIEWPORT_WIDTH,
  VIEWPORT_PRESETS,
  VIEWPORT_PRESET_IDS,
  isViewportPresetId,
  isValidViewportHeight,
  isValidViewportWidth,
  parseCustomViewportWidth,
  resolveViewportPreset,
} from "../../../main/ts/visualCanvas/viewportPresets";

describe("viewportPresets", () => {
  it("defines Desktop, Tablet, and Mobile presets in stable order", () => {
    expect(VIEWPORT_PRESET_IDS).toEqual([
      "desktop",
      "tablet",
      "mobile",
      "custom",
    ]);
    expect(VIEWPORT_PRESETS.desktop).toEqual({
      id: "desktop",
      width: 1280,
      height: 800,
    });
    expect(VIEWPORT_PRESETS.tablet).toEqual({
      id: "tablet",
      width: 768,
      height: 1024,
    });
    expect(VIEWPORT_PRESETS.mobile).toEqual({
      id: "mobile",
      width: 375,
      height: 812,
    });
    expect(Object.isFrozen(VIEWPORT_PRESETS)).toBe(true);
    expect(Object.isFrozen(VIEWPORT_PRESETS.desktop)).toBe(true);
    expect(Object.isFrozen(VIEWPORT_PRESET_IDS)).toBe(true);
  });

  it("validates preset ids", () => {
    expect(isViewportPresetId("desktop")).toBe(true);
    expect(isViewportPresetId("tablet")).toBe(true);
    expect(isViewportPresetId("mobile")).toBe(true);
    expect(isViewportPresetId("custom")).toBe(true);
    expect(isViewportPresetId("watch")).toBe(false);
    expect(isViewportPresetId("")).toBe(false);
    expect(isViewportPresetId(null)).toBe(false);
    expect(isViewportPresetId(3)).toBe(false);
  });

  it("validates width and height bounds", () => {
    expect(isValidViewportWidth(MIN_VIEWPORT_WIDTH)).toBe(true);
    expect(isValidViewportWidth(MAX_VIEWPORT_WIDTH)).toBe(true);
    expect(isValidViewportWidth(MIN_VIEWPORT_WIDTH - 1)).toBe(false);
    expect(isValidViewportWidth(MAX_VIEWPORT_WIDTH + 1)).toBe(false);
    expect(isValidViewportWidth(500.5)).toBe(false);
    expect(isValidViewportWidth(Number.NaN)).toBe(false);
    expect(isValidViewportWidth("768")).toBe(false);

    expect(isValidViewportHeight(MIN_VIEWPORT_HEIGHT)).toBe(true);
    expect(isValidViewportHeight(MAX_VIEWPORT_HEIGHT)).toBe(true);
    expect(isValidViewportHeight(MIN_VIEWPORT_HEIGHT - 1)).toBe(false);
    expect(isValidViewportHeight(MAX_VIEWPORT_HEIGHT + 1)).toBe(false);
    expect(isValidViewportHeight(400.5)).toBe(false);
    expect(isValidViewportHeight(null)).toBe(false);
  });

  it("parses custom widths as base-10 integers without clamping", () => {
    expect(parseCustomViewportWidth(640)).toBe(640);
    expect(parseCustomViewportWidth("640")).toBe(640);
    expect(parseCustomViewportWidth("  768  ")).toBe(768);
    expect(parseCustomViewportWidth(String(MIN_VIEWPORT_WIDTH))).toBe(
      MIN_VIEWPORT_WIDTH,
    );
    expect(parseCustomViewportWidth(String(MAX_VIEWPORT_WIDTH))).toBe(
      MAX_VIEWPORT_WIDTH,
    );

    expect(parseCustomViewportWidth(MIN_VIEWPORT_WIDTH - 1)).toBeNull();
    expect(parseCustomViewportWidth(MAX_VIEWPORT_WIDTH + 1)).toBeNull();
    expect(parseCustomViewportWidth("100")).toBeNull();
    expect(parseCustomViewportWidth("9999")).toBeNull();
    expect(parseCustomViewportWidth("768.5")).toBeNull();
    expect(parseCustomViewportWidth("+768")).toBeNull();
    expect(parseCustomViewportWidth("-768")).toBeNull();
    expect(parseCustomViewportWidth("abc")).toBeNull();
    expect(parseCustomViewportWidth("")).toBeNull();
    expect(parseCustomViewportWidth(null)).toBeNull();
    expect(parseCustomViewportWidth(undefined)).toBeNull();
    expect(parseCustomViewportWidth(Number.NaN)).toBeNull();
  });

  it("resolves fixed presets and ignores a stray custom width", () => {
    expect(resolveViewportPreset("desktop")).toEqual({
      id: "desktop",
      width: 1280,
      height: 800,
    });
    expect(resolveViewportPreset("tablet", 500)).toEqual({
      id: "tablet",
      width: 768,
      height: 1024,
    });
    expect(resolveViewportPreset("mobile")).toEqual({
      id: "mobile",
      width: 375,
      height: 812,
    });
  });

  it("resolves custom width with default, parsed, and invalid inputs", () => {
    expect(resolveViewportPreset("custom")).toEqual({
      id: "custom",
      width: DEFAULT_CUSTOM_WIDTH,
    });
    expect(resolveViewportPreset("custom", null)).toEqual({
      id: "custom",
      width: DEFAULT_CUSTOM_WIDTH,
    });
    expect(resolveViewportPreset("custom", "   ")).toEqual({
      id: "custom",
      width: DEFAULT_CUSTOM_WIDTH,
    });
    expect(resolveViewportPreset("custom", 900)).toEqual({
      id: "custom",
      width: 900,
    });
    expect(resolveViewportPreset("custom", "900")).toEqual({
      id: "custom",
      width: 900,
    });
    expect(resolveViewportPreset("custom", 100)).toBeNull();
    expect(resolveViewportPreset("custom", 4000)).toBeNull();
    expect(resolveViewportPreset("custom", "wide")).toBeNull();
    expect(resolveViewportPreset("watch" as never)).toBeNull();
  });
});
