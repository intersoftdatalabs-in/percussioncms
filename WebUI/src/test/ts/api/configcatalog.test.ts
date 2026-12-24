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
  asConfigurationCatalogList,
  CONFIG_CATALOG_MASKED_VALUE,
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogNotFoundError,
  getConfigurationCatalogEntry,
  listConfigurationCatalog,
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
