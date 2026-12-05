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
  countDetectionSourceTransitions,
  detectionProvenanceLabel,
  isLegacyBackedAssembler,
  isLegacyBackedTemplate,
  toLiveMigrationCounts,
} from "../../../main/ts/design/legacyTemplate";
import {
  DESIGN_MSG,
  DESIGN_MSG_KEYS,
} from "../../../main/ts/design/messages";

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

describe("detectionProvenanceLabel (#7646)", () => {
  function statusOf(
    overrides: Record<string, unknown>,
  ): Parameters<typeof detectionProvenanceLabel>[0] {
    return {
      detectionRan: true,
      clean: false,
      legacyFileCount: 1,
      malformedFileCount: 0,
      widgetCount: 1,
      pageCount: 0,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: [],
      findingsTruncated: false,
      stale: false,
      ...overrides,
    } as Parameters<typeof detectionProvenanceLabel>[0];
  }

  it("labels the poll and on-demand sources", () => {
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "LAST_POLL" })),
    ).toBe("Last poll detection");
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "ON_DEMAND" })),
    ).toBe("On-demand scan");
  });

  it("prefers the last-known label for a stale failed-rescan fallback", () => {
    expect(
      detectionProvenanceLabel(
        statusOf({ detectionSource: "ON_DEMAND", stale: true }),
      ),
    ).toBe("Last-known detection (rescan failed)");
  });

  it("labels an unavailable detection and hides the heuristic fallback", () => {
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "UNAVAILABLE" })),
    ).toBe("Detection unavailable");
    expect(detectionProvenanceLabel(null)).toBeNull();
    expect(detectionProvenanceLabel(undefined)).toBeNull();
    expect(
      detectionProvenanceLabel(statusOf({ detectionRan: false })),
    ).toBeNull();
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "BOGUS" })),
    ).toBeNull();
  });
});

describe("detectionProvenanceLabel DESIGN_MSG keys (#7655)", () => {
  function statusOf(
    overrides: Record<string, unknown>,
  ): Parameters<typeof detectionProvenanceLabel>[0] {
    return {
      detectionRan: true,
      clean: false,
      legacyFileCount: 1,
      malformedFileCount: 0,
      widgetCount: 1,
      pageCount: 0,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: [],
      findingsTruncated: false,
      stale: false,
      ...overrides,
    } as Parameters<typeof detectionProvenanceLabel>[0];
  }

  it("registers the three provenance labels as TMX catalog keys", () => {
    expect(DESIGN_MSG_KEYS.LEGACY_BANNER_LIVE_PROVENANCE_LAST_POLL).toBe(
      "perc.ui.design.modern@Last poll detection",
    );
    expect(DESIGN_MSG_KEYS.LEGACY_BANNER_LIVE_PROVENANCE_ON_DEMAND).toBe(
      "perc.ui.design.modern@On-demand scan",
    );
    expect(DESIGN_MSG_KEYS.LEGACY_BANNER_LIVE_PROVENANCE_LAST_KNOWN).toBe(
      "perc.ui.design.modern@Last-known detection (rescan failed)",
    );
  });

  it("resolves each provenance value through its DESIGN_MSG key", () => {
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "LAST_POLL" })),
    ).toBe(DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE_LAST_POLL);
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "ON_DEMAND" })),
    ).toBe(DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE_ON_DEMAND);
    expect(
      detectionProvenanceLabel(
        statusOf({ detectionSource: "ON_DEMAND", stale: true }),
      ),
    ).toBe(DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE_LAST_KNOWN);
  });

  it("keeps the helper contract: same English fallback, same null branches", () => {
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "LAST_POLL" })),
    ).toBe("Last poll detection");
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "ON_DEMAND" })),
    ).toBe("On-demand scan");
    expect(
      detectionProvenanceLabel(
        statusOf({ detectionSource: "LAST_POLL", stale: true }),
      ),
    ).toBe("Last-known detection (rescan failed)");
    expect(detectionProvenanceLabel(null)).toBeNull();
    expect(
      detectionProvenanceLabel(statusOf({ detectionRan: false })),
    ).toBeNull();
    expect(
      detectionProvenanceLabel(statusOf({ detectionSource: "BOGUS" })),
    ).toBeNull();
  });
});

describe("countDetectionSourceTransitions (#7646)", () => {
  function statusOf(source: string | null | undefined) {
    return {
      detectionRan: true,
      detectionSource: source,
      clean: false,
      legacyFileCount: 0,
      malformedFileCount: 0,
      widgetCount: 0,
      pageCount: 0,
      gadgetCount: 0,
      otherXmlCount: 0,
      guidanceDocIds: [] as string[],
      findingsTruncated: false,
      stale: false,
    };
  }

  it("counts consecutive source changes", () => {
    expect(
      countDetectionSourceTransitions([
        statusOf("LAST_POLL"),
        statusOf("ON_DEMAND"),
        statusOf("LAST_POLL"),
      ]),
    ).toBe(2);
  });

  it("ignores duplicates, gaps, and unknown sources", () => {
    expect(countDetectionSourceTransitions([])).toBe(0);
    expect(countDetectionSourceTransitions(null)).toBe(0);
    expect(countDetectionSourceTransitions(undefined)).toBe(0);
    expect(countDetectionSourceTransitions([statusOf("LAST_POLL")])).toBe(0);
    expect(
      countDetectionSourceTransitions([
        statusOf("LAST_POLL"),
        statusOf("LAST_POLL"),
      ]),
    ).toBe(0);
    expect(
      countDetectionSourceTransitions([
        statusOf("LAST_POLL"),
        null,
        undefined,
        statusOf("LAST_POLL"),
      ]),
    ).toBe(0);
    expect(
      countDetectionSourceTransitions([
        statusOf("LAST_POLL"),
        { ...statusOf("ON_DEMAND"), detectionRan: false },
        { ...statusOf("ON_DEMAND"), detectionSource: null },
        statusOf("ON_DEMAND"),
      ]),
    ).toBe(1);
  });

  it("skips unknown source strings without breaking the run", () => {
    expect(
      countDetectionSourceTransitions([
        statusOf("LAST_POLL"),
        statusOf("BOGUS"),
        statusOf("LAST_POLL"),
      ]),
    ).toBe(0);
    expect(
      countDetectionSourceTransitions([
        statusOf("LAST_POLL"),
        statusOf("BOGUS"),
        statusOf("ON_DEMAND"),
      ]),
    ).toBe(1);
  });
});
