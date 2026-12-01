/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import { DEVELOPER_SECTIONS } from "../../../main/ts/app/deepLinks/allowlists";
import {
  DEVELOPER_DOMAINS,
  developerDomains,
  domainLabel,
  domainOf,
  domainSections,
  filterDomainSections,
} from "../../../main/ts/developer/developerDomains";

describe("developerDomains", () => {
  it("covers every DEVELOPER_SECTIONS entry exactly once", () => {
    const covered = DEVELOPER_DOMAINS.flatMap((d) => domainSections(d));
    expect([...covered].sort()).toEqual([...DEVELOPER_SECTIONS].sort());
    expect(new Set(covered).size).toBe(covered.length);
  });

  it("resolves the owning domain for representative sections", () => {
    expect(domainOf("content-types")).toBe("content");
    expect(domainOf("templates")).toBe("assembly");
    expect(domainOf("locales")).toBe("ui");
    expect(domainOf("roles")).toBe("security");
    expect(domainOf("workflows")).toBe("system");
    expect(domainOf("pipelines")).toBe("pipelines");
  });

  it("exposes six ordered domains with resolved labels", () => {
    const domains = developerDomains();
    expect(domains.map((d) => d.id)).toEqual([
      "content",
      "assembly",
      "ui",
      "security",
      "system",
      "pipelines",
    ]);
    for (const d of domains) {
      expect(d.label.length).toBeGreaterThan(0);
      expect(d.sections.length).toBeGreaterThan(0);
    }
    expect(domainLabel("content")).toBe(domains[0].label);
  });

  it("filters sections by slug or label, case-insensitively", () => {
    const sections = domainSections("content");
    const labels = Object.fromEntries(
      sections.map((s) => [s, s]),
    ) as Record<(typeof sections)[number], string>;
    expect(filterDomainSections(sections, labels, "")).toEqual(sections);
    expect(filterDomainSections(sections, labels, "   ")).toEqual(sections);
    const bySlug = filterDomainSections(sections, labels, "CONTENT-TY");
    expect(bySlug).toContain("content-types");
    const byLabel = filterDomainSections(
      sections,
      { ...labels, keywords: "Keywords" },
      "keyword",
    );
    expect(byLabel).toContain("keywords");
    expect(filterDomainSections(sections, labels, "zzz-no-such-section")).toEqual(
      [],
    );
  });
});
