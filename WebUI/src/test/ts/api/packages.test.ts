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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../main/ts/api/client";
import {
  checkPackageDependencies,
  convertPackageToSource,
  fetchCommunityPackages,
  fetchPackageCommunities,
  fetchPackages,
  getPackageValidationResults,
  parseCommunityPackagesPayload,
  parsePackageCommunitiesPayload,
  parsePackagesPayload,
  parsePkgUiResponse,
  parseUninstallMessages,
  reapplyPackageConfig,
  reapplyPackageVisibility,
  uninstallPackage,
  updateCommunityPackages,
  updatePackageCommunities,
} from "../../../main/ts/api/packages";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  postForm: vi.fn(),
}));

describe("api/packages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("parses Jackson and JAXB/Jettison package list envelopes", () => {
    const sample = {
      name: "perc.widget.sample",
      desc: "Sample widget",
      publisher: "Percussion",
      version: "1.0.0",
      installdate: "2026-01-01T00:00:00Z",
      installer: "Admin",
      packageStatus: "Success",
      configStatus: "None",
      category: "User",
      lockStatus: "Unlocked",
    };

    expect(parsePackagesPayload({ Packages: { package: [sample] } })).toHaveLength(1);
    expect(parsePackagesPayload({ Packages: { package: sample } })[0].name).toBe(
      "perc.widget.sample",
    );
    expect(parsePackagesPayload({ packages: [sample] })).toHaveLength(1);
    expect(parsePackagesPayload([sample])).toHaveLength(1);
    expect(parsePackagesPayload(null)).toEqual([]);
  });

  it("parses PSPkgUiResponse across wrapped and numeric enum shapes", () => {
    expect(
      parsePkgUiResponse({ Response: { type: "SUCCESS", message: "OK" } }),
    ).toEqual({ type: "SUCCESS", message: "OK" });
    expect(parsePkgUiResponse({ type: 1, message: "Done" })).toEqual({
      type: "SUCCESS",
      message: "Done",
    });
    expect(parsePkgUiResponse({ type: 0, message: "Bad" })).toEqual({
      type: "FAILURE",
      message: "Bad",
    });
  });

  it("parses PSUninstallMessages across wrapped and single-item shapes", () => {
    const single = {
      Messages: {
        status: 1,
        Message: { package: "pkgA", type: "Warning", body: "Used by pkgB" },
      },
    };
    expect(parseUninstallMessages(single)).toEqual({
      status: 1,
      messages: [
        { packageName: "pkgA", type: "Warning", body: "Used by pkgB" },
      ],
    });
  });

  it("calls pkgmgt GET and POST form-urlencoded endpoints with encoded params", async () => {
    vi.mocked(client.get).mockResolvedValue({ Packages: { package: [] } });
    await fetchPackages();
    expect(client.get).toHaveBeenCalledWith("/services/pkgmgt/packages.json");

    vi.mocked(client.get).mockResolvedValue({ type: "SUCCESS", message: "Valid" });
    await getPackageValidationResults("my pkg");
    expect(client.get).toHaveBeenCalledWith(
      "/services/pkgmgt/validationResults.json?packageName=my%20pkg",
    );

    await reapplyPackageConfig(["pkg1", "pkg2"]);
    expect(client.get).toHaveBeenCalledWith(
      "/services/pkgmgt/reapplyConfigs.json?packageNames=pkg1%2Cpkg2",
    );

    await reapplyPackageVisibility(["pkg1"]);
    expect(client.get).toHaveBeenCalledWith(
      "/services/pkgmgt/reapplyVisibility.json?packageNames=pkg1",
    );

    vi.mocked(client.postForm).mockResolvedValue({ Messages: { status: 0 } });
    await checkPackageDependencies("pkg1");
    expect(client.postForm).toHaveBeenCalledWith(
      "/services/pkgmgt/checkPackageDependencies.json?packageName=pkg1",
    );

    await uninstallPackage("pkg1");
    expect(client.postForm).toHaveBeenCalledWith(
      "/services/pkgmgt/uninstallPackage.json?packageName=pkg1",
    );

    vi.mocked(client.postForm).mockResolvedValue({ type: "SUCCESS", message: "Converted" });
    await convertPackageToSource("pkg1");
    expect(client.postForm).toHaveBeenCalledWith(
      "/services/pkgmgt/convertPackage.json?packageName=pkg1",
    );
  });

  it("parses packageCommunities payloads across wrapped and single-item shapes", () => {
    const wrapped = parsePackageCommunitiesPayload({
      Packages: {
        allcommunities: "Default,Enterprise,Publishing",
        package: { package: "perc.widget.form", communities: "Default,Publishing" },
      },
    });
    expect(wrapped.allCommunities).toEqual(["Default", "Enterprise", "Publishing"]);
    expect(wrapped.items).toEqual([
      { packageName: "perc.widget.form", communities: ["Default", "Publishing"] },
    ]);

    const flat = parsePackageCommunitiesPayload({
      packages: [{ pkg: "p1", communities: "Default" }],
    });
    expect(flat.items).toEqual([{ packageName: "p1", communities: ["Default"] }]);
    expect(flat.allCommunities).toEqual(["Default"]);
  });

  it("parses communityPackages payloads across wrapped and single-item shapes", () => {
    const wrapped = parseCommunityPackagesPayload({
      Communities: {
        allpackages: "perc.widget.form,perc.site.core",
        community: [
          { community: "Default", packages: "perc.widget.form" },
          { community: "Enterprise", packages: "" },
        ],
      },
    });
    expect(wrapped.allPackages).toEqual(["perc.widget.form", "perc.site.core"]);
    expect(wrapped.items).toEqual([
      { communityName: "Default", packages: ["perc.widget.form"] },
      { communityName: "Enterprise", packages: [] },
    ]);
  });

  it("calls visibility fetch and update endpoints with encoded query params", async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      Packages: { allcommunities: "Default", package: [] },
    });
    await fetchPackageCommunities();
    expect(client.get).toHaveBeenCalledWith("/services/pkgmgt/packageCommunities.json");

    vi.mocked(client.get).mockResolvedValueOnce({
      Communities: { allpackages: "p1", community: [] },
    });
    await fetchCommunityPackages();
    expect(client.get).toHaveBeenCalledWith("/services/pkgmgt/communityPackages.json");

    vi.mocked(client.postForm).mockResolvedValue({ type: "SUCCESS", message: "" });
    await updatePackageCommunities("my pkg", ["Default", "Site A"]);
    expect(client.postForm).toHaveBeenCalledWith(
      "/services/pkgmgt/updatePackageCommunities.json?packageName=my%20pkg&selectedComms=Default%2CSite%20A",
    );

    await updateCommunityPackages("Site A", ["pkg1"]);
    expect(client.postForm).toHaveBeenCalledWith(
      "/services/pkgmgt/updateCommunityPackages.json?communityName=Site%20A&selectedPkgs=pkg1",
    );
  });
});
