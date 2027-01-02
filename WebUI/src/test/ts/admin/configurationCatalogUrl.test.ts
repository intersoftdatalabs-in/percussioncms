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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
  adminTabPathname,
  configurationCatalogPathname,
  parseConfigurationCatalogUrl,
  replaceAdminTabUrl,
  replaceConfigurationCatalogUrl,
  serializeConfigurationCatalogUrl,
  type ConfigurationCatalogUrlState,
} from "../../../main/ts/admin/configuration/configurationCatalogUrl";

const FULL_STATE: ConfigurationCatalogUrlState = {
  query: "bind",
  category: "Server",
  sourceFile: "server.properties",
  visibility: "ADMIN",
  accessFilter: "readonly",
  modifiedOnly: true,
  pendingRestartOnly: true,
  driftedOnly: true,
  secretOnly: true,
  restartRequiredOnly: true,
  dataType: "integer",
  key: "bindPort",
};

describe("configurationCatalogUrl (#9795)", () => {
  it("round-trips every browse filter and the selected key", () => {
    const serialized = serializeConfigurationCatalogUrl(FULL_STATE).toString();
    expect(parseConfigurationCatalogUrl(`?${serialized}`)).toEqual(FULL_STATE);
  });

  it("serializes the default state to no params", () => {
    expect(
      serializeConfigurationCatalogUrl(DEFAULT_CONFIGURATION_CATALOG_URL_STATE).toString(),
    ).toBe("");
    expect(parseConfigurationCatalogUrl("")).toEqual(
      DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
    );
    expect(parseConfigurationCatalogUrl("?")).toEqual(
      DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
    );
  });

  it("preserves unrelated params and canonicalizes owned aliases", () => {
    // entry/tab/tool ride along untouched; readOnly=1 canonicalizes to
    // access=readonly and the pendingRestartOnly alias to pendingRestart=1.
    const params = serializeConfigurationCatalogUrl(
      parseConfigurationCatalogUrl(
        "?entry=admin&tab=configuration&tool=tasks&readOnly=1&pendingRestartOnly=true",
      ),
      "?entry=admin&tab=configuration&tool=tasks&readOnly=1&pendingRestartOnly=true",
    );
    expect(params.get("entry")).toBe("admin");
    expect(params.get("tab")).toBe("configuration");
    expect(params.get("tool")).toBe("tasks");
    expect(params.get("access")).toBe("readonly");
    expect(params.has("readOnly")).toBe(false);
    expect(params.get("pendingRestart")).toBe("1");
    expect(params.has("pendingRestartOnly")).toBe(false);
  });

  it("maps readOnly=0 to the writable pill and drops the default access=all", () => {
    const parsed = parseConfigurationCatalogUrl("?readOnly=0");
    expect(parsed.accessFilter).toBe("writable");
    expect(serializeConfigurationCatalogUrl(parsed).get("access")).toBe("writable");
    expect(parseConfigurationCatalogUrl("?access=all").accessFilter).toBe("all");
    expect(
      serializeConfigurationCatalogUrl({
        ...DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
        accessFilter: "all",
      }).has("access"),
    ).toBe(false);
  });

  it("ignores invalid visibility/access/boolean values instead of failing", () => {
    expect(
      parseConfigurationCatalogUrl(
        "?visibility=ROOT&access=secret&modifiedOnly=yes&pendingRestart=banana",
      ),
    ).toEqual(DEFAULT_CONFIGURATION_CATALOG_URL_STATE);
    // visibility is case-insensitive on parse (hand-edited links).
    expect(parseConfigurationCatalogUrl("?visibility=developer").visibility).toBe(
      "DEVELOPER",
    );
  });

  it("round-trips keys and filters needing URL encoding", () => {
    const state: ConfigurationCatalogUrlState = {
      ...DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
      query: "a b&c",
      sourceFile: "jetty/base/etc/perc-ds.properties",
      key: "log4j2.logger.com.percussion.level",
    };
    const serialized = serializeConfigurationCatalogUrl(state).toString();
    expect(parseConfigurationCatalogUrl(serialized)).toEqual(state);
    // Slash-bearing values stay a single encoded param (never path segments).
    expect(serialized).not.toContain("etc/perc-ds");
  });

  // #9832 review: AdminShell tab-button entry switches tabs in local state
  // only, so the address bar can still sit on /admin or /admin/tasks when the
  // catalog syncs its params. The written URL must canonicalize the pathname
  // to the configuration route or a shared/reloaded link reopens Tasks.
  describe("pathname canonicalization (#9832)", () => {
    afterEach(() => {
      window.history.replaceState(null, "", "/");
    });

    it("maps every SPA admin mount pathname to the configuration route", () => {
      expect(configurationCatalogPathname("/cm/app/admin")).toBe(
        "/cm/app/admin/configuration",
      );
      expect(configurationCatalogPathname("/cm/app/admin/tasks")).toBe(
        "/cm/app/admin/configuration",
      );
      expect(configurationCatalogPathname("/Rhythmyx/cm/app/admin/tasks")).toBe(
        "/Rhythmyx/cm/app/admin/configuration",
      );
      expect(configurationCatalogPathname("/Rhythmyx/cm/pages/app/admin")).toBe(
        "/Rhythmyx/cm/pages/app/admin/configuration",
      );
      expect(configurationCatalogPathname("/admin/tasks")).toBe(
        "/admin/configuration",
      );
      // Bare/embedded mounts are not rewritten into an invented SPA route.
      expect(configurationCatalogPathname("/")).toBe("/");
      expect(configurationCatalogPathname("/standalone/page")).toBe(
        "/standalone/page",
      );
      expect(adminTabPathname("/cm/app/admin/configuration", "tasks")).toBe(
        "/cm/app/admin/tasks",
      );
    });

    it("replaceConfigurationCatalogUrl rewrites a Tasks-tab pathname to the catalog route", () => {
      window.history.replaceState(null, "", "/cm/app/admin/tasks?entry=admin#frag");
      replaceConfigurationCatalogUrl({
        ...DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
        query: "bind",
        key: "bindPort",
      });
      expect(window.location.pathname).toBe("/cm/app/admin/configuration");
      const params = new URLSearchParams(window.location.search);
      expect(params.get("q")).toBe("bind");
      expect(params.get("key")).toBe("bindPort");
      // Unrelated params and the hash survive canonicalization.
      expect(params.get("entry")).toBe("admin");
      expect(window.location.hash).toBe("#frag");
    });

    it("replaceConfigurationCatalogUrl rewrites a tab-less /admin mount to the catalog route", () => {
      window.history.replaceState(null, "", "/Rhythmyx/cm/app/admin");
      replaceConfigurationCatalogUrl({
        ...DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
        key: "bindPort",
      });
      expect(window.location.pathname).toBe(
        "/Rhythmyx/cm/app/admin/configuration",
      );
      expect(new URLSearchParams(window.location.search).get("key")).toBe(
        "bindPort",
      );
    });

    it("replaceAdminTabUrl strips catalog params and resets the pathname when leaving", () => {
      window.history.replaceState(
        null,
        "",
        "/cm/app/admin/configuration?q=bind&key=bindPort&modifiedOnly=1&tool=tasks",
      );
      replaceAdminTabUrl("tasks");
      expect(window.location.pathname).toBe("/cm/app/admin/tasks");
      const params = new URLSearchParams(window.location.search);
      expect(params.has("q")).toBe(false);
      expect(params.has("key")).toBe(false);
      expect(params.has("modifiedOnly")).toBe(false);
      // Unrelated params are preserved for the target tab.
      expect(params.get("tool")).toBe("tasks");
    });

    it("replaceAdminTabUrl canonicalizes the pathname when entering Configuration", () => {
      window.history.replaceState(null, "", "/cm/app/admin");
      replaceAdminTabUrl("configuration");
      expect(window.location.pathname).toBe("/cm/app/admin/configuration");
    });
  });

  // Facet filters (#9908): short canonical params only — secret=1 / restartRequired=1 /
  // type=<token>. The bounded-length assertions guard against ever stuffing large filter or
  // token state into the query string (safe URL/header sizes).
  it("round-trips the facet filters with short canonical params", () => {
    const params = serializeConfigurationCatalogUrl(FULL_STATE);
    expect(params.get("secret")).toBe("1");
    expect(params.get("restartRequired")).toBe("1");
    expect(params.get("type")).toBe("integer");
    expect(parseConfigurationCatalogUrl(`?${params.toString()}`)).toEqual(FULL_STATE);
    // Every facet value is a tiny token (flag "1" or a short type name).
    expect(params.get("secret")!.length).toBeLessThanOrEqual(5);
    expect(params.get("restartRequired")!.length).toBeLessThanOrEqual(5);
    expect(params.get("type")!.length).toBeLessThanOrEqual(32);
    expect(params.toString().length).toBeLessThan(300);
  });

  it("accepts facet aliases and canonicalizes them away", () => {
    const parsed = parseConfigurationCatalogUrl(
      "?secretOnly=true&restartRequiredOnly=1&dataType=boolean",
    );
    expect(parsed.secretOnly).toBe(true);
    expect(parsed.restartRequiredOnly).toBe(true);
    expect(parsed.dataType).toBe("boolean");
    const params = serializeConfigurationCatalogUrl(parsed);
    expect(params.get("secret")).toBe("1");
    expect(params.get("restartRequired")).toBe("1");
    expect(params.get("type")).toBe("boolean");
    expect(params.has("secretOnly")).toBe(false);
    expect(params.has("restartRequiredOnly")).toBe(false);
    expect(params.has("dataType")).toBe(false);
  });

  it("drops oversized or malformed type values instead of carrying them in the URL", () => {
    expect(parseConfigurationCatalogUrl(`?type=${"x".repeat(200)}`).dataType).toBe("");
    expect(parseConfigurationCatalogUrl("?type=not%20a%20type").dataType).toBe("");
    expect(parseConfigurationCatalogUrl("?type=1integer").dataType).toBe("");
    expect(parseConfigurationCatalogUrl("?secret=banana&restartRequired=yes")).toEqual(
      DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
    );
    // A stale owned `type` param is stripped when the facet filter is cleared.
    expect(
      serializeConfigurationCatalogUrl(
        DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
        "?type=integer&secret=1",
      ).has("type"),
    ).toBe(false);
  });

  it("removing the selected key keeps the remaining filters", () => {
    const params = serializeConfigurationCatalogUrl(
      { ...FULL_STATE, key: "" },
      serializeConfigurationCatalogUrl(FULL_STATE),
    );
    expect(params.has("key")).toBe(false);
    expect(params.get("q")).toBe("bind");
    expect(params.get("visibility")).toBe("ADMIN");
  });
});
