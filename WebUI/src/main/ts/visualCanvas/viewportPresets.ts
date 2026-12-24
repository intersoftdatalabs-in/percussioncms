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
 * Shared responsive viewport presets for the visual canvas preview
 * (Design page-template layout editor and Assembly page editor,
 * Spec 998 T004 / #8962).
 *
 * <p>Desktop, Tablet, and Mobile are fixed preview sizes; Custom accepts an
 * explicit integer width inside {@link MIN_VIEWPORT_WIDTH}..
 * {@link MAX_VIEWPORT_WIDTH}. Custom previews leave the height unset so a
 * caller can let the canvas size vertically. User-visible labels stay in the
 * module i18n catalogs (callers map preset ids to TMX keys); this module
 * exposes ids and numeric dimensions only.</p>
 */

/** Fixed preset ids (everything except custom width). */
export type FixedViewportPresetId = "desktop" | "tablet" | "mobile";

/** All responsive viewport preset ids, including custom width. */
export type ViewportPresetId = FixedViewportPresetId | "custom";

export interface ViewportPreset {
  readonly id: FixedViewportPresetId;
  readonly width: number;
  readonly height: number;
}

export interface ResolvedViewport {
  readonly id: ViewportPresetId;
  readonly width: number;
  readonly height?: number;
}

/** Inclusive bounds for a custom preview width (CSS pixels). */
export const MIN_VIEWPORT_WIDTH = 320;
export const MAX_VIEWPORT_WIDTH = 3840;

/** Inclusive bounds for an explicit preview height (CSS pixels). */
export const MIN_VIEWPORT_HEIGHT = 200;
export const MAX_VIEWPORT_HEIGHT = 5000;

/** Initial custom width when the caller has not supplied one. */
export const DEFAULT_CUSTOM_WIDTH = 1024;

/** Fixed preview presets. */
export const VIEWPORT_PRESETS: Readonly<
  Record<FixedViewportPresetId, ViewportPreset>
> = Object.freeze({
  desktop: Object.freeze({ id: "desktop", width: 1280, height: 800 }),
  tablet: Object.freeze({ id: "tablet", width: 768, height: 1024 }),
  mobile: Object.freeze({ id: "mobile", width: 375, height: 812 }),
});

/** Stable preset order for switchers and tests. */
export const VIEWPORT_PRESET_IDS: readonly ViewportPresetId[] = Object.freeze([
  "desktop",
  "tablet",
  "mobile",
  "custom",
]);

export function isViewportPresetId(value: unknown): value is ViewportPresetId {
  return (
    typeof value === "string" &&
    (VIEWPORT_PRESET_IDS as readonly string[]).includes(value)
  );
}

export function isValidViewportWidth(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_VIEWPORT_WIDTH &&
    value <= MAX_VIEWPORT_WIDTH
  );
}

export function isValidViewportHeight(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_VIEWPORT_HEIGHT &&
    value <= MAX_VIEWPORT_HEIGHT
  );
}

/**
 * Parse a user-entered custom width. Accepts an already numeric width or a
 * base-10 integer string with surrounding whitespace. Rejects decimals,
 * signs, empty text, and out-of-range values instead of clamping them.
 */
export function parseCustomViewportWidth(input: unknown): number | null {
  if (typeof input === "number") {
    return isValidViewportWidth(input) ? input : null;
  }
  if (typeof input !== "string") {
    return null;
  }
  const text = input.trim();
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const width = Number(text);
  return isValidViewportWidth(width) ? width : null;
}

/**
 * Resolve a preset id to concrete dimensions. Fixed presets ignore
 * {@code customWidth}. A blank custom width uses
 * {@link DEFAULT_CUSTOM_WIDTH}; an explicit but invalid custom width returns
 * {@code null}.
 */
export function resolveViewportPreset(
  presetId: ViewportPresetId,
  customWidth?: number | string | null,
): ResolvedViewport | null {
  if (!isViewportPresetId(presetId)) {
    return null;
  }
  if (presetId === "custom") {
    const blank =
      customWidth == null ||
      (typeof customWidth === "string" && customWidth.trim() === "");
    const width = blank
      ? DEFAULT_CUSTOM_WIDTH
      : parseCustomViewportWidth(customWidth);
    if (width == null) {
      return null;
    }
    return { id: "custom", width };
  }
  const preset = VIEWPORT_PRESETS[presetId];
  return { id: preset.id, width: preset.width, height: preset.height };
}
