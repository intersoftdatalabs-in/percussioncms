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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  asConfigurationCatalogEntry,
  asConfigurationCatalogExport,
  asConfigurationCatalogList,
  buildConfigurationCatalogExportJson,
  CONFIG_CATALOG_EXPORT_FILENAME,
  CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
  CONFIG_CATALOG_MASKED_VALUE,
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogNotFoundError,
  ConfigurationCatalogValidationError,
  exportRedactedConfigurationCatalog,
  getConfigurationCatalogEntry,
  listConfigurationCatalog,
  rollbackConfigurationCatalogEntry,
  updateConfigurationCatalogEntry,
} from "../../../main/ts/api/configcatalog";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const PORT_ENTRY = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "9992",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

describe("configcatalog api", () => {
  it("list sends q/category/sourceFile params and coerces a bare array", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([PORT_ENTRY], 200));
    vi.stubGlobal("fetch", fetchMock);
    const entries = await listConfigurationCatalog({
      query: " bind ",
      category: "Server",
      sourceFile: "server.properties",
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].key).toBe("bindPort");
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog?");
    expect(url).toContain("q=bind");
    expect(url).toContain("category=Server");
    expect(url).toContain("sourceFile=server.properties");
  });

  it("list with no filters omits the query string and unwraps ArrayList roots", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ArrayList: [PORT_ENTRY] }, 200));
    vi.stubGlobal("fetch", fetchMock);
    const entries = await listConfigurationCatalog();
    expect(entries).toHaveLength(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.endsWith("/configcatalog")).toBe(true);
  });

  it("secret values are re-masked client-side even if the wire carried a raw value", () => {
    const entry = asConfigurationCatalogEntry({
      key: "auth.mail.password",
      secret: true,
      secretConfigured: true,
      currentValue: "raw-secret-that-must-never-render",
      defaultValue: "",
    });
    expect(entry?.currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(JSON.stringify(entry)).not.toContain("raw-secret-that-must-never-render");
  });

  it("asConfigurationCatalogList never throws on junk payloads", () => {
    expect(asConfigurationCatalogList(null)).toEqual([]);
    expect(asConfigurationCatalogList("junk")).toEqual([]);
    expect(asConfigurationCatalogList({ nope: 1 })).toEqual([]);
    expect(asConfigurationCatalogList(undefined)).toEqual([]);
  });

  it("detail encodes dotted keys and unwraps the entry root", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogEntry: {
            key: "auth.mail.password",
            secret: true,
            secretConfigured: true,
            currentValue: CONFIG_CATALOG_MASKED_VALUE,
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const entry = await getConfigurationCatalogEntry("auth.mail.password");
    expect(entry.key).toBe("auth.mail.password");
    expect(entry.currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/auth.mail.password");
  });

  it("403 maps to ConfigurationCatalogForbiddenError (list and detail)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin or Designer required" }, 403)),
    );
    await expect(listConfigurationCatalog()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    await expect(getConfigurationCatalogEntry("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("update PUTs {value} to the encoded key URL and coerces pendingRestart", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ ...PORT_ENTRY, currentValue: "8080", pendingRestart: true }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);
    const entry = await updateConfigurationCatalogEntry("bindPort", "8080");
    expect(entry.currentValue).toBe("8080");
    expect(entry.pendingRestart).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/bindPort");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationValueUpdate: { value: "8080" },
    });
  });

  it("update 400 maps to ConfigurationCatalogValidationError with the server message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ message: "Invalid value for 'bindPort': must be a port number" }, 400),
      ),
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "70000")).rejects.toBeInstanceOf(
      ConfigurationCatalogValidationError,
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "70000")).rejects.toMatchObject({
      message: expect.stringContaining("bindPort"),
    });
  });

  it("update 403 maps to ConfigurationCatalogForbiddenError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "8080")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("rollback POSTs to /{key}/rollback and 404 maps to NotFound", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(PORT_ENTRY, 200));
    vi.stubGlobal("fetch", fetchMock);
    const entry = await rollbackConfigurationCatalogEntry("bindPort");
    expect(entry.key).toBe("bindPort");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/bindPort/rollback");
    expect(init.method).toBe("POST");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "No backup available" }, 404)),
    );
    await expect(rollbackConfigurationCatalogEntry("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
  });

  it("export GETs /export with server filters, unwraps the envelope, re-masks secrets, and downloads JSON (#9068)", async () => {
    const rawSecret = "raw-secret-that-must-never-export";
    const secretEntry = {
      key: "auth.mail.password",
      secret: true,
      secretConfigured: true,
      currentValue: rawSecret,
      defaultValue: "",
    };
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogExport: {
            schemaVersion: CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
            exportedAt: "2026-01-02T03:04:05Z",
            entries: [PORT_ENTRY, secretEntry],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:config-export");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    let clicked: HTMLAnchorElement | null = null;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked = this;
      });
    try {
      const downloaded = await exportRedactedConfigurationCatalog({
        query: " bind ",
        category: "Server",
        sourceFile: "server.properties",
      });
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain("/configcatalog/export?");
      expect(url).toContain("q=bind");
      expect(url).toContain("category=Server");
      expect(url).toContain("sourceFile=server.properties");

      expect(downloaded.filename).toBe(CONFIG_CATALOG_EXPORT_FILENAME);
      expect(downloaded.payload.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
      expect(downloaded.payload.exportedAt).toBe("2026-01-02T03:04:05Z");
      expect(downloaded.payload.entries).toHaveLength(2);
      expect(downloaded.payload.entries[1].currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
      expect(downloaded.json).not.toContain(rawSecret);

      const parsed = JSON.parse(downloaded.json) as {
        schemaVersion: string;
        exportedAt: string;
        entries: Array<{ key?: string }>;
      };
      expect(parsed.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
      expect(parsed.entries.map((e) => e.key)).toEqual(["bindPort", "auth.mail.password"]);

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg.type).toContain("application/json");
      expect(await blobArg.text()).toBe(downloaded.json);
      const anchor = clicked as unknown as HTMLAnchorElement;
      expect(anchor).not.toBeNull();
      expect(anchor.getAttribute("href")).toBe("blob:config-export");
      expect(anchor.getAttribute("download")).toBe(CONFIG_CATALOG_EXPORT_FILENAME);
      expect(anchor.isConnected).toBe(false);
    } finally {
      clickSpy.mockRestore();
    }
  });

  it("export with no filters omits the query string and builds JSON with the default schema version", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ schemaVersion: undefined, entries: [PORT_ENTRY] }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:config-export"),
      revokeObjectURL: vi.fn(),
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportRedactedConfigurationCatalog();
      expect(String(fetchMock.mock.calls[0][0]).endsWith("/configcatalog/export")).toBe(true);
      const parsed = JSON.parse(downloaded.json) as { schemaVersion: string };
      expect(parsed.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
    } finally {
      clickSpy.mockRestore();
    }
    expect(
      JSON.parse(buildConfigurationCatalogExportJson({ entries: [] })).schemaVersion,
    ).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
  });

  it("asConfigurationCatalogExport never throws on junk payloads", () => {
    expect(asConfigurationCatalogExport(null)).toEqual({ entries: [] });
    expect(asConfigurationCatalogExport("junk").entries).toEqual([]);
    expect(asConfigurationCatalogExport({ nope: 1 }).entries).toEqual([]);
  });

  it("export 403 maps to ConfigurationCatalogForbiddenError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin or Designer required" }, 403)),
    );
    await expect(exportRedactedConfigurationCatalog()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("404 on detail maps to ConfigurationCatalogNotFoundError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Configuration key not found" }, 404)),
    );
    await expect(getConfigurationCatalogEntry("no.such.key")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
  });
});
