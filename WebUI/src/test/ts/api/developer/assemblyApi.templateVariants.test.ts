/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it, vi } from "vitest";
import { listTemplates, listVariantTemplates } from "../../../../main/ts/api/developer/assemblyApi";
import { PATHS } from "../../../../main/ts/api/paths";
import * as client from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../../main/ts/api/client")>(
    "../../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
  };
});

describe("listVariantTemplates (AS-10, #7494)", () => {
  it("hits the variants path and unwraps the TemplateSummaryList envelope", async () => {
    vi.mocked(client.get).mockResolvedValue({
      TemplateSummaryList: [
        {
          templateId: 43,
          templateName: "perc.variant.page",
          templateLabel: "Variant Page",
          variant: true,
        },
      ],
    });
    const out = await listVariantTemplates();
    expect(client.get).toHaveBeenCalledWith(PATHS.TEMPLATES_VARIANTS);
    expect(out).toHaveLength(1);
    expect(out[0]?.templateName).toBe("perc.variant.page");
    expect(out[0]?.variant).toBe(true);
  });

  it("returns an empty list when the catalog has no variants", async () => {
    vi.mocked(client.get).mockResolvedValue({ TemplateSummaryList: [] });
    const out = await listVariantTemplates();
    expect(out).toEqual([]);
  });

  it("keeps the full-catalog path unchanged", async () => {
    vi.mocked(client.get).mockResolvedValue({
      TemplateSummaryList: [{ templateId: 42, templateName: "perc.page" }],
    });
    const out = await listTemplates();
    expect(client.get).toHaveBeenCalledWith(PATHS.TEMPLATES);
    expect(out).toHaveLength(1);
  });
});
