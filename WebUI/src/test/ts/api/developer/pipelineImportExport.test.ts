/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import {
  asPipelineApplicationExportXml,
  downloadBundleFile,
  exportPipelineApplication,
  exportPipelineBundle,
  importPipelineApplication,
  importPipelineBundle,
  invalidPipelineApplicationImportName,
  isPipelineBundleFilename,
  pipelineApplicationBundleFilename,
  pipelineApplicationExportFilename,
  pipelineApplicationNameFromDesignXml,
  pipelineBundleNameFromFilename,
  rewritePipelineApplicationXmlName,
} from "../../../../main/ts/api/developer/pipelineImportExport";
import { PATHS } from "../../../../main/ts/api/paths";

afterEach(() => {
  vi.restoreAllMocks();
});

const SAMPLE_XML =
  '<PSXApplication id="14" version="2.0">' +
  "<name>sys_export</name>" +
  "<description>demo</description>" +
  "<requestRoot>sys_export</requestRoot>" +
  "</PSXApplication>";

describe("pipelineImportExport filenames", () => {
  it("pipelineApplicationExportFilename sanitizes separators", () => {
    expect(pipelineApplicationExportFilename("sys_export")).toBe("sys_export.xml");
    expect(pipelineApplicationExportFilename("a/b")).toBe("a_b.xml");
    expect(pipelineApplicationExportFilename("   ")).toBe("pipeline.xml");
    expect(pipelineApplicationExportFilename("x.XML")).toBe("x.XML");
  });

  it("asPipelineApplicationExportXml rejects non-XML payloads", () => {
    expect(asPipelineApplicationExportXml(SAMPLE_XML)).toBe(SAMPLE_XML);
    expect(() => asPipelineApplicationExportXml({ name: "x" })).toThrow(
      /did not return XML/,
    );
    expect(() => asPipelineApplicationExportXml("oops")).toThrow(/did not return XML/);
  });
});

describe("pipelineImportExport design XML", () => {
  it("pipelineApplicationNameFromDesignXml reads the PSXApplication name", () => {
    expect(pipelineApplicationNameFromDesignXml(SAMPLE_XML)).toBe("sys_export");
    expect(pipelineApplicationNameFromDesignXml("<ItemDefData/>")).toBe("");
    expect(pipelineApplicationNameFromDesignXml("")).toBe("");
  });

  it("rewritePipelineApplicationXmlName renames name + default requestRoot", () => {
    const out = rewritePipelineApplicationXmlName(SAMPLE_XML, "pw_copy");
    expect(out).toContain("<name>pw_copy</name>");
    expect(out).toContain("<requestRoot>pw_copy</requestRoot>");
    expect(out).not.toContain("sys_export");
  });

  it("rewritePipelineApplicationXmlName keeps a custom requestRoot", () => {
    const custom = SAMPLE_XML.replace(
      "<requestRoot>sys_export</requestRoot>",
      "<requestRoot>custom/root</requestRoot>",
    );
    const out = rewritePipelineApplicationXmlName(custom, "pw_copy");
    expect(out).toContain("<name>pw_copy</name>");
    expect(out).toContain("<requestRoot>custom/root</requestRoot>");
  });

  it("rewritePipelineApplicationXmlName rejects invalid input", () => {
    expect(() => rewritePipelineApplicationXmlName("", "x")).toThrow(/required/);
    expect(() => rewritePipelineApplicationXmlName(SAMPLE_XML, " ")).toThrow(
      /name is required/,
    );
    expect(() => rewritePipelineApplicationXmlName("<ItemDefData/>", "x")).toThrow(
      /invalid pipeline application design XML/,
    );
    expect(() =>
      rewritePipelineApplicationXmlName('<PSXApplication id="1"/>', "x"),
    ).toThrow(/missing name/);
  });

  it("invalidPipelineApplicationImportName mirrors server rules", () => {
    expect(invalidPipelineApplicationImportName("plain_app-1")).toBeNull();
    expect(invalidPipelineApplicationImportName("  ")).toBe("name is required");
    expect(invalidPipelineApplicationImportName("../evil")).toContain("path separators");
    expect(invalidPipelineApplicationImportName("a/b")).toContain("path separators");
    expect(invalidPipelineApplicationImportName("a:b")).toContain("portable installs");
    expect(invalidPipelineApplicationImportName("a*b")).toContain("portable installs");
  });
});

describe("pipelineImportExport wire calls", () => {
  it("exportPipelineApplication downloads XML with header filename", async () => {
    const headers = new Headers({
      "Content-Disposition": 'attachment; filename="sys_export.xml"',
    });
    const spy = vi
      .spyOn(client, "getWithHeaders")
      .mockResolvedValue({ data: SAMPLE_XML, headers, status: 200 });

    const out = await exportPipelineApplication("sys_export");

    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/sys_export/export`,
      expect.objectContaining({ Accept: expect.stringContaining("application/xml") }),
    );
    expect(out.xml).toBe(SAMPLE_XML);
    expect(out.filename).toBe("sys_export.xml");
  });

  it("exportPipelineApplication falls back to XML-derived filename", async () => {
    const spy = vi
      .spyOn(client, "getWithHeaders")
      .mockResolvedValue({ data: SAMPLE_XML, headers: new Headers(), status: 200 });

    const out = await exportPipelineApplication("sys_export");

    expect(spy).toHaveBeenCalled();
    expect(out.filename).toBe("sys_export.xml");
  });

  it("importPipelineApplication posts XML and unwraps the detail", async () => {
    const spy = vi
      .spyOn(client, "postText")
      .mockResolvedValue({ ApplicationDetail: { name: "pw_copy", active: false } });

    const out = await importPipelineApplication(SAMPLE_XML);

    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/import`,
      SAMPLE_XML,
      expect.objectContaining({ "Content-Type": "application/xml" }),
    );
    expect(out.name).toBe("pw_copy");
  });
});

describe("pipelineImportExport bundle zip", () => {
  it("pipelineApplicationBundleFilename swaps .xml for .zip", () => {
    expect(pipelineApplicationBundleFilename("sys_export")).toBe("sys_export.zip");
    expect(pipelineApplicationBundleFilename("a/b")).toBe("a_b.zip");
    expect(pipelineApplicationBundleFilename("   ")).toBe("pipeline.zip");
    expect(pipelineApplicationBundleFilename("x.XML")).toBe("x.zip");
    expect(pipelineApplicationBundleFilename("already.zip")).toBe("already.zip");
  });

  it("isPipelineBundleFilename sniffs the zip extension", () => {
    expect(isPipelineBundleFilename("app.zip")).toBe(true);
    expect(isPipelineBundleFilename("APP.ZIP")).toBe(true);
    expect(isPipelineBundleFilename("app.xml")).toBe(false);
    expect(isPipelineBundleFilename("")).toBe(false);
  });

  it("pipelineBundleNameFromFilename strips the zip suffix", () => {
    expect(pipelineBundleNameFromFilename("pw_copy.zip")).toBe("pw_copy");
    expect(pipelineBundleNameFromFilename("  pw_copy.ZIP  ")).toBe("pw_copy");
    expect(pipelineBundleNameFromFilename("app.xml")).toBe("app.xml");
  });

  it("exportPipelineBundle downloads zip with header filename", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    const spy = vi.spyOn(client, "getBinary").mockResolvedValue({
      bytes,
      contentType: "application/zip",
      contentDisposition: 'attachment; filename="sys_export.zip"',
      status: 200,
    });

    const out = await exportPipelineBundle("sys_export");

    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/sys_export/exportBundle`,
      expect.objectContaining({ Accept: expect.stringContaining("application/zip") }),
    );
    expect(out.bytes).toBe(bytes);
    expect(out.filename).toBe("sys_export.zip");
  });

  it("exportPipelineBundle falls back to app-derived filename", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    vi.spyOn(client, "getBinary").mockResolvedValue({
      bytes,
      contentType: "application/zip",
      contentDisposition: "",
      status: 200,
    });

    const out = await exportPipelineBundle("sys_export");

    expect(out.filename).toBe("sys_export.zip");
  });

  it("importPipelineBundle posts zip bytes with optional rename", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    const spy = vi
      .spyOn(client, "postBytes")
      .mockResolvedValue({ ApplicationDetail: { name: "pw_clone", active: false } });

    const out = await importPipelineBundle(bytes, "pw_clone");

    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/importBundle?name=pw_clone`,
      bytes,
      expect.objectContaining({ "Content-Type": "application/zip" }),
    );
    expect(out.name).toBe("pw_clone");
  });

  it("importPipelineBundle posts without a name query when blank", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    const spy = vi
      .spyOn(client, "postBytes")
      .mockResolvedValue({ ApplicationDetail: { name: "pw_copy", active: false } });

    await importPipelineBundle(bytes, "  ");

    expect(spy).toHaveBeenCalledWith(
      `${PATHS.PIPELINES}/importBundle`,
      bytes,
      expect.objectContaining({ "Content-Type": "application/zip" }),
    );
  });

  it("downloadBundleFile triggers an anchor download and defers revoke", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:bundle");
    const revoke = vi.fn();
    const realUrl = globalThis.URL;
    vi.stubGlobal("URL", {
      createObjectURL: create,
      revokeObjectURL: revoke,
    });
    try {
      const clicks: string[] = [];
      const realCreate = document.createElement.bind(document);
      const createSpy = vi
        .spyOn(document, "createElement")
        .mockImplementation(((tag: string, options?: ElementCreationOptions) => {
          const el = realCreate(tag, options) as HTMLAnchorElement;
          if (tag === "a") {
            el.click = vi.fn(() => {
              clicks.push(el.download);
            }) as unknown as () => void;
          }
          return el;
        }) as typeof document.createElement);

      try {
        downloadBundleFile(new Uint8Array([0x50, 0x4b]), "sys_export.zip");
      } finally {
        createSpy.mockRestore();
      }

      expect(create).toHaveBeenCalled();
      expect(clicks).toEqual(["sys_export.zip"]);
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revoke).toHaveBeenCalledWith("blob:bundle");
    } finally {
      vi.useRealTimers();
      vi.stubGlobal("URL", realUrl);
    }
  });
});
