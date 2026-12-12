/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("publish nav rewire (US8) — SPA cutover", () => {
  it("index.jsp maps publish to spa.jsp?entry=publish (not *Modern.jsp)", () => {
    // vite root is frontend/; module webapp is three levels up from frontend
    const indexPath = resolve(
      __dirname,
      "../../../main/webapp/cm/app/index.jsp",
    );
    const text = readFileSync(indexPath, "utf8");
    expect(text).toContain("buildSpaEntryRedirect");
    expect(text).toContain("/cm/app/spa.jsp?");
    expect(text).toContain('"publish"');
    expect(text).not.toMatch(
      /legacyViews\.put\("publish",\s*"publishModern\.jsp"\)/,
    );
    expect(text).not.toMatch(/views\.put\("publish",\s*"publish\.jsp"\)/);
  });

  it("publish.jsp bridge hosts are retired; servlet+filter keep bookmark 301 (#8074)", () => {
    // Pure React SPA wave: the publish.jsp stub (and the war mirror) are
    // deleted. Bookmarks 301 to SPA Publish via the exact servlet mapping
    // (PSRetiredPublishRedirect → ?view=publish) and the fallback filter.
    for (const rel of [
      "../../../main/webapp/cm/app/publish.jsp",
      "../../../main/webapp/cm/pages/app/publish.jsp",
      "../../../../war/app/publish.jsp",
    ]) {
      expect(existsSync(resolve(__dirname, rel)), rel).toBe(false);
    }
    const webXml = readFileSync(
      resolve(__dirname, "../../../main/webapp/WEB-INF/web.xml"),
      "utf8",
    );
    expect(webXml).toContain("PSRetiredPublishRedirect");
    expect(webXml).toContain("/cm/app/publish.jsp");
    expect(webXml).toContain("/cm/pages/app/publish.jsp");
    expect(webXml).toContain("<param-value>publish</param-value>");
  });

  it("publishModern.jsp product host is removed (PR-8)", () => {
    const modern = resolve(
      __dirname,
      "../../../main/webapp/cm/app/publishModern.jsp",
    );
    expect(existsSync(modern)).toBe(false);
  });
});

describe("Minuet pack retirement (US8 / B3)", () => {
  it("static-bundles perc_publish pack does not list deleted Minuet exclusive views", () => {
    const packPath = resolve(
      __dirname,
      "../../../main/resources/minify/static-bundles.json",
    );
    const json = JSON.parse(readFileSync(packPath, "utf8")) as {
      bundles?: Array<{ name?: string; files?: string[] }>;
    };
    const pack = (json.bundles ?? []).find(
      (b) => b.name === "jslibMin/perc_publish.packed.js",
    );
    expect(pack).toBeDefined();
    const files = pack?.files ?? [];
    for (const banned of [
      "views/PercPublishMinuetView.js",
      "views/PercPublishStatusMinuetView.js",
      "views/PercPublishLogsMinuetView.js",
    ]) {
      expect(files).not.toContain(banned);
    }
    // Shared publisher service retained for item publish-now
    expect(files.some((f) => f.includes("PercPublisherService"))).toBe(true);
  });
});
