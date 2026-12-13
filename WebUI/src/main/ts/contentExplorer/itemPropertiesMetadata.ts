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
 * Full item-metadata helpers for the Explorer item-properties panel (#8113).
 *
 * <p>Metadata rows are read-only server truth. Missing optional fields render
 * a placeholder instead of an error.</p>
 */

/** Trimmed display text, or {@code null} when the value is missing/blank. */
export function metadataText(value: string | null | undefined): string | null {
  if (value == null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Human-readable byte size for the raw byte count served as
 * {@code ItemProperties.size}. Returns {@code null} when the size is missing
 * or not a non-negative number.
 */
export function formatItemSize(sizeBytes: string | null | undefined): string | null {
  if (sizeBytes == null) {
    return null;
  }
  const text = String(sizeBytes).trim();
  if (text === "") {
    return null;
  }
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  if (parsed < 1024) {
    return `${Math.trunc(parsed)} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let value = parsed / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  let rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  // A boundary value (e.g. 1048575 bytes) rounds up to the next unit
  // instead of showing "1024 KB".
  if (rounded >= 1024 && unit < units.length - 1) {
    unit += 1;
    rounded = 1;
  }
  return `${rounded} ${units[unit]}`;
}
