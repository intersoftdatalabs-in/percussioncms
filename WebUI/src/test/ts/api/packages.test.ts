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
  buildPackageArchive,
  checkPackageDependencies,
  convertPackageToSource,
  exportPackageArchive,
  fetchBuilderObjectTypes,
  fetchBuilderObjects,
  fetchCommunityPackages,
  fetchPackageCommunities,
  fetchPackageElements,
  fetchPackages,
  getPackageValidationResults,
  packageExportFilename,
  parseBuilderDependencyPreview,
  parseBuilderObjectsPayload,
  parseBuilderTypesPayload,
  parseCommunityPackagesPayload,
  parsePackageCommunitiesPayload,
  parsePackageElementsPayload,
  parsePackageExportFilename,
  parsePackagesPayload,
  parsePkgUiResponse,
  parseUninstallMessages,
  reapplyPackageConfig,
  reapplyPackageVisibility,
  resolveBuilderDependencies,
  uninstallPackage,
  updateCommunityPackages,
  updatePackageCommunities,
  uploadAndInstallPackage,
} from "../../../main/ts/api/packages";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  getBinary: vi.fn(),
  postForm: vi.fn(),
  postMultipart: vi.fn(),
  postText: vi.fn(),
  postTextBinary: vi.fn(),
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


  it("parses packageElements payloads across wrapped and direct shapes", () => {
    const sample = {
      objectType: 4,
      typeName: "Template",
      objectGuid: "1-4-42",
      version: 3,
    };
    expect(
      parsePackageElementsPayload({
        PackageElements: { packageName: "perc.Test", element: [sample] },
      }),
    ).toEqual({ packageName: "perc.Test", elements: [sample] });
    expect(
      parsePackageElementsPayload({
        packageElements: { packageName: "p", elements: { ...sample, version: "7" } },
      }),
    ).toEqual({
      packageName: "p",
      elements: [{ ...sample, version: 7 }],
    });
    expect(parsePackageElementsPayload([sample]).elements).toEqual([sample]);
    expect(parsePackageElementsPayload(null)).toEqual({
      packageName: "",
      elements: [],
    });
  });

  it("fetches package elements with encoded query params", async () => {
    vi.mocked(client.get).mockResolvedValue({
      PackageElements: { packageName: "my pkg", element: [] },
    });
    const result = await fetchPackageElements("my pkg");
    expect(client.get).toHaveBeenCalledWith(
      "/services/pkgmgt/packageElements.json?packageName=my%20pkg",
    );
    expect(result.packageName).toBe("my pkg");
  });

  it("uploads and installs a .ppkg archive via multipart", async () => {
    const file = new File([new Uint8Array([0x50, 0x4b, 3, 4])], "perc.Test.ppkg", {
      type: "application/octet-stream",
    });
    vi.mocked(client.postMultipart).mockResolvedValue({
      Response: { type: "SUCCESS", message: "Installed package perc.Test." },
    });
    const res = await uploadAndInstallPackage(file);
    expect(res).toEqual({
      type: "SUCCESS",
      message: "Installed package perc.Test.",
    });
    expect(client.postMultipart).toHaveBeenCalledTimes(1);
    const [url, form] = vi.mocked(client.postMultipart).mock.calls[0];
    expect(url).toBe("/services/pkgmgt/installPackage.json");
    expect(form).toBeInstanceOf(FormData);
    expect((form as FormData).get("file")).toBeTruthy();
  });

  it("rejects non-.ppkg uploads client-side and surfaces server validation errors", async () => {
    const bad = new File(["x"], "notes.txt", { type: "text/plain" });
    await expect(uploadAndInstallPackage(bad)).rejects.toThrow("Only .ppkg");
    expect(client.postMultipart).not.toHaveBeenCalled();

    const good = new File([new Uint8Array([0x50, 0x4b])], "evil.ppkg");
    vi.mocked(client.postMultipart).mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { Response: { type: "FAILURE", message: "Only .ppkg package files" } },
    });
    await expect(uploadAndInstallPackage(good)).rejects.toThrow(
      "Only .ppkg package files",
    );
  });

  it("exports a package archive and parses content-disposition filename", async () => {
    const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    vi.mocked(client.getBinary).mockResolvedValue({
      bytes,
      contentType: "application/octet-stream",
      contentDisposition: 'attachment; filename="perc.Test.ppkg"',
      status: 200,
    });
    const result = await exportPackageArchive("perc.Test");
    expect(client.getBinary).toHaveBeenCalledWith(
      "/services/pkgmgt/exportPackage?packageName=perc.Test",
    );
    expect(result).toEqual({
      bytes,
      filename: "perc.Test.ppkg",
      contentType: "application/octet-stream",
    });
    expect(parsePackageExportFilename("attachment; filename*=UTF-8''my%20pkg.ppkg")).toBe(
      "my pkg.ppkg",
    );
    expect(packageExportFilename("a/b:c")).toBe("a_b_c.ppkg");
    expect(packageExportFilename("already.ppkg")).toBe("already.ppkg");
  });

  it("parses Package Builder type, object, and dependency preview payloads", () => {
    expect(
      parseBuilderTypesPayload({
        PackageBuilderTypes: {
          type: [
            { objectType: "Workflow", objectTypeName: "Workflow" },
            { objectType: "ContentEditor", objectTypeName: "Content Type" },
          ],
        },
      }),
    ).toEqual([
      { objectType: "Workflow", objectTypeName: "Workflow" },
      { objectType: "ContentEditor", objectTypeName: "Content Type" },
    ]);
    expect(
      parseBuilderTypesPayload({ type: { objectType: "Slot", objectTypeName: "Slot" } }),
    ).toEqual([{ objectType: "Slot", objectTypeName: "Slot" }]);

    expect(
      parseBuilderObjectsPayload({
        PackageBuilderObjects: {
          objectType: "Workflow",
          object: { objectId: "1", displayName: "Default Workflow" },
        },
      }),
    ).toEqual([
      {
        objectType: "",
        objectTypeName: "",
        objectId: "1",
        displayName: "Default Workflow",
      },
    ]);
    expect(
      parseBuilderObjectsPayload([
        { objectType: "Workflow", objectTypeName: "Workflow", objectId: "1", displayName: "W" },
      ])[0].objectType,
    ).toBe("Workflow");

    const preview = parseBuilderDependencyPreview({
      PackageBuilderDependencyPreview: {
        requested: [
          { objectType: "Workflow", objectTypeName: "Workflow", objectId: "1", displayName: "W" },
        ],
        resolved: [
          {
            objectType: "WorkflowDef",
            objectTypeName: "Workflow Definition",
            dependencyId: "def-1",
            displayName: "W Definition",
            dependencyType: "Local",
            included: true,
          },
          {
            objectType: "RoleDef",
            objectTypeName: "Role Definition",
            dependencyId: "role-1",
            displayName: "Admin",
            dependencyType: "Shared",
            included: "false",
          },
        ],
        missing: [],
        warning: "Preview truncated",
      },
    });
    expect(preview.requested).toHaveLength(1);
    expect(preview.resolved[0].included).toBe(true);
    expect(preview.resolved[1].included).toBe(false);
    expect(preview.warnings).toEqual(["Preview truncated"]);
  });

  it("fetches builder types/objects, resolves dependencies, and builds archives", async () => {
    vi.mocked(client.get).mockResolvedValueOnce({
      PackageBuilderTypes: { type: [{ objectType: "Workflow", objectTypeName: "Workflow" }] },
    });
    expect(await fetchBuilderObjectTypes()).toHaveLength(1);
    expect(client.get).toHaveBeenCalledWith("/services/pkgmgt/builderTypes.json");

    vi.mocked(client.get).mockResolvedValueOnce({
      PackageBuilderObjects: { object: [] },
    });
    await fetchBuilderObjects("Work flow");
    expect(client.get).toHaveBeenCalledWith(
      "/services/pkgmgt/builderObjects.json?type=Work%20flow",
    );

    vi.mocked(client.postText).mockResolvedValueOnce({
      PackageBuilderDependencyPreview: { resolved: [], missing: [], warning: [] },
    });
    const preview = await resolveBuilderDependencies([{ type: "Workflow", id: "1" }]);
    expect(preview.resolved).toEqual([]);
    expect(client.postText).toHaveBeenCalledWith(
      "/services/pkgmgt/resolveBuilderDependencies.json",
      JSON.stringify({ objects: [{ type: "Workflow", id: "1" }] }),
    );

    const bytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    vi.mocked(client.postTextBinary).mockResolvedValueOnce({
      bytes,
      contentType: "application/octet-stream",
      contentDisposition: 'attachment; filename="qa.builder.ppkg"',
      status: 200,
    });
    const built = await buildPackageArchive({
      name: "qa.builder",
      publisher: "QA",
      version: "1.0.0",
      description: "Proof",
      objects: [{ type: "Workflow", id: "1" }],
    });
    expect(built).toEqual({
      bytes,
      filename: "qa.builder.ppkg",
      contentType: "application/octet-stream",
    });
    expect(client.postTextBinary).toHaveBeenCalledWith(
      "/services/pkgmgt/buildPackage",
      JSON.stringify({
        name: "qa.builder",
        publisher: "QA",
        version: "1.0.0",
        description: "Proof",
        objects: [{ type: "Workflow", id: "1" }],
      }),
    );
  });
});
