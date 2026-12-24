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
  formatItemSize,
  metadataText,
} from "../../../main/ts/contentExplorer/itemPropertiesMetadata";

describe("metadataText", () => {
  it("returns null for missing or blank values", () => {
    expect(metadataText(undefined)).toBeNull();
    expect(metadataText(null)).toBeNull();
    expect(metadataText("")).toBeNull();
    expect(metadataText("   ")).toBeNull();
    expect(metadataText("\t\n")).toBeNull();
  });

  it("trims surrounding whitespace and returns the display text", () => {
    expect(metadataText("  Live  ")).toBe("Live");
    expect(metadataText("\t2026-01-02\n")).toBe("2026-01-02");
    expect(metadataText("0")).toBe("0");
  });
});

describe("formatItemSize", () => {
  it("returns null for missing, blank, non-finite, or negative sizes", () => {
    expect(formatItemSize(undefined)).toBeNull();
    expect(formatItemSize(null)).toBeNull();
    expect(formatItemSize("")).toBeNull();
    expect(formatItemSize("   ")).toBeNull();
    expect(formatItemSize("abc")).toBeNull();
    expect(formatItemSize("NaN")).toBeNull();
    expect(formatItemSize("Infinity")).toBeNull();
    expect(formatItemSize("-1")).toBeNull();
  });

  it("formats byte values below 1 KB with a B suffix", () => {
    expect(formatItemSize("0")).toBe("0 B");
    expect(formatItemSize("1")).toBe("1 B");
    expect(formatItemSize("512")).toBe("512 B");
    expect(formatItemSize("1023")).toBe("1023 B");
    expect(formatItemSize("1023.9")).toBe("1023 B");
  });

  it("formats KB and MB values with one decimal below 100", () => {
    expect(formatItemSize("1024")).toBe("1 KB");
    expect(formatItemSize("1536")).toBe("1.5 KB");
    expect(formatItemSize("2048")).toBe("2 KB");
    expect(formatItemSize("10240")).toBe("10 KB");
    expect(formatItemSize("1572864")).toBe("1.5 MB");
    expect(formatItemSize(String(1048576 * 2.5))).toBe("2.5 MB");
  });

  it("rounds to whole units at or above 100", () => {
    expect(formatItemSize("104857600")).toBe("100 MB");
    expect(formatItemSize(String(1024 * 150))).toBe("150 KB");
  });

  it("rounds a boundary value up to the next unit instead of 1024 of the old unit", () => {
    expect(formatItemSize("1048575")).toBe("1 MB");
    expect(formatItemSize("1048576")).toBe("1 MB");
    expect(formatItemSize("1073741823")).toBe("1 GB");
    expect(formatItemSize("1099511627775")).toBe("1 TB");
  });

  it("formats GB and TB values and clamps beyond TB", () => {
    expect(formatItemSize(String(1024 ** 3))).toBe("1 GB");
    expect(formatItemSize(String(1024 ** 4))).toBe("1 TB");
    expect(formatItemSize(String(1024 ** 5))).toBe("1024 TB");
  });

  it("parses padded numeric text", () => {
    expect(formatItemSize(" 2048 ")).toBe("2 KB");
  });
});
