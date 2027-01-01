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

import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIGURATION_CATALOG_URL_STATE,
  parseConfigurationCatalogUrl,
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
