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
  isLegacyBackedAssembler,
  isLegacyBackedTemplate,
  toLiveMigrationCounts,
} from "../../../main/ts/design/legacyTemplate";

describe("legacyTemplate gating (#7611)", () => {
  it("flags the legacy XSL assembler (short id and full extension path)", () => {
    expect(isLegacyBackedAssembler("legacyAssembler")).toBe(true);
    expect(
      isLegacyBackedAssembler("Java/global/percussion/assembly/legacyAssembler"),
    ).toBe(true);
    expect(
      isLegacyBackedAssembler("  Java/global/percussion/assembly/legacyAssembler  "),
    ).toBe(true);
  });

  it("does not flag modern or purpose assemblers", () => {
    for (const modern of [
      "htmlAssembler",
      "markdownAssembler",
      "velocityAssembler",
      "pageAssembler",
      "binaryAssembler",
      "dispatchAssembler",
      "databaseAssembler",
      "Java/global/percussion/assembly/htmlAssembler",
      "Java/global/percussion/assembly/velocityAssembler",
    ]) {
      expect(isLegacyBackedAssembler(modern)).toBe(false);
    }
  });

  it("does not flag blank, missing, non-string, or custom values", () => {
    expect(isLegacyBackedAssembler("")).toBe(false);
    expect(isLegacyBackedAssembler("   ")).toBe(false);
    expect(isLegacyBackedAssembler(null)).toBe(false);
    expect(isLegacyBackedAssembler(undefined)).toBe(false);
    expect(isLegacyBackedAssembler(42)).toBe(false);
    expect(isLegacyBackedAssembler("customAssembler")).toBe(false);
    expect(
      isLegacyBackedAssembler("Java/global/percussion/assembly/customAssembler"),
    ).toBe(false);
  });

  it("flags legacy-backed template details and nothing else", () => {
    expect(
      isLegacyBackedTemplate({
        assembler: "Java/global/percussion/assembly/legacyAssembler",
      }),
    ).toBe(true);
    expect(
      isLegacyBackedTemplate({
        assembler: "Java/global/percussion/assembly/velocityAssembler",
      }),
    ).toBe(false);
    expect(isLegacyBackedTemplate({})).toBe(false);
    expect(isLegacyBackedTemplate(null)).toBe(false);
    expect(isLegacyBackedTemplate(undefined)).toBe(false);
  });
});

describe("toLiveMigrationCounts (#7632)", () => {
  it("resolves live counts when detection ran", () => {
    expect(
      toLiveMigrationCounts({
        detectionRan: true,
        clean: false,
        legacyFileCount: 3,
        malformedFileCount: 1,
        widgetCount: 2,
        pageCount: 1,
        gadgetCount: 0,
        otherXmlCount: 0,
        guidanceDocIds: [],
        findingsTruncated: false,
        stale: false,
      }),
    ).toEqual({
      legacyFileCount: 3,
      malformedFileCount: 1,
      widgetCount: 2,
      pageCount: 1,
      gadgetCount: 0,
      clean: false,
      stale: false,
    });
  });

  it("falls back on missing status or a detection that never ran", () => {
    expect(toLiveMigrationCounts(null)).toBeNull();
    expect(toLiveMigrationCounts(undefined)).toBeNull();
    expect(
      toLiveMigrationCounts({
        detectionRan: false,
        clean: false,
        legacyFileCount: 5,
        malformedFileCount: 0,
        widgetCount: 0,
        pageCount: 0,
        gadgetCount: 0,
        otherXmlCount: 0,
        guidanceDocIds: [],
        findingsTruncated: false,
        stale: false,
      }),
    ).toBeNull();
  });

  it("keeps stale failed-rescan counts visible and flags them (#7638)", () => {
    expect(
      toLiveMigrationCounts({
        detectionRan: true,
        detectionSource: "ON_DEMAND",
        stale: true,
        clean: false,
        legacyFileCount: 2,
        malformedFileCount: 1,
        widgetCount: 1,
        pageCount: 1,
        gadgetCount: 0,
        otherXmlCount: 0,
        guidanceDocIds: [],
        findingsTruncated: false,
      }),
    ).toEqual({
      legacyFileCount: 2,
      malformedFileCount: 1,
      widgetCount: 1,
      pageCount: 1,
      gadgetCount: 0,
      clean: false,
      stale: true,
    });
  });

  it("coerces non-finite counts to zero instead of failing the banner", () => {
    expect(
      toLiveMigrationCounts({
        detectionRan: true,
        clean: false,
        legacyFileCount: Number.NaN,
        malformedFileCount: -2,
        widgetCount: 1,
        pageCount: 0,
        gadgetCount: 0,
        otherXmlCount: 0,
        guidanceDocIds: [],
        findingsTruncated: false,
        stale: false,
      }),
    ).toMatchObject({ legacyFileCount: 0, malformedFileCount: 0 });
  });
});
