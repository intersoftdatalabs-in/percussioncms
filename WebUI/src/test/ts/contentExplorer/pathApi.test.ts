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
  addNewFolder,
  copyFolder,
  copyFolderItem,
  COPY_FOLDER_ITEM_REQUEST_ROOT,
  deleteFolderItem,
  deleteItem,
  foldersDeleteItemUrl,
  foldersRestoreItemUrl,
  foldersPurgeItemUrl,
  linkFolderItem,
  purgeRecycledItem,
  restoreRecycledItem,
  emptyRecycleBin,
  unlinkFolderItem,
  wrapDeleteFolderCriteria,
  folderDeleteGuid,
  encodePath,
  findChildren,
  findItemByPath,
  isPathItemLookupPath,
  folderProperties,
  FOLDER_PROPERTIES_ROOT,
  joinPathUrl,
  lastExisting,
  moveItem,
  MOVE_FOLDER_ITEM_ROOT,
  isNumericDisplayFormatId,
  paginatedFolder,
  renameFolder,
  renameFolderItem,
  wrapItemPropertiesRequest,
  getItemProperties,
  saveItemProperties,
  saveFolderProperties,
  unwrapFolderProperties,
  unwrapPrincipalList,
  validatePath,
  wrapCopyFolderItemRequest,
  wrapFolderProperties,
  wrapMoveFolderItem,
} from "../../../main/ts/api/contentExplorer/pathApi";
import { mockFetch } from "./setup";

describe("encodePath", () => {
  it("strips leading/trailing slashes for the folder/{path:.*} URL suffix", () => {
    // Wire form must be "Sites/Foo/Bar", never "/Sites/…" (that becomes folder//Sites → 400).
    expect(encodePath("/Sites/Foo/Bar")).toBe("Sites/Foo/Bar");
    expect(encodePath("Sites/Foo/Bar")).toBe("Sites/Foo/Bar");
    expect(encodePath("/Sites/")).toBe("Sites");
  });

  it("encodes spaces and special characters per segment", () => {
    expect(encodePath("/Folder With Space/Child")).toBe(
      "Folder%20With%20Space/Child",
    );
    expect(encodePath("/A&B/C D")).toBe("A%26B/C%20D");
  });

  it("handles the empty / root path as empty suffix (folder/)", () => {
    expect(encodePath("/")).toBe("");
    expect(encodePath("")).toBe("");
    expect(encodePath("///")).toBe("");
  });

  it("encodes each segment independently so the slash separator is preserved", () => {
    // Defensive: if a future change accidentally encodes /, this test fails.
    const out = encodePath("a/b/c");
    expect(out.split("/")).toHaveLength(3);
    expect(out).toBe("a/b/c");
  });
});

describe("joinPathUrl", () => {
  const base = "/Rhythmyx/services/pathmanagement/path/folder";

  it("appends a single trailing slash for CMS root paths", () => {
    expect(joinPathUrl(base, "/")).toBe(`${base}/`);
    expect(joinPathUrl(base, "")).toBe(`${base}/`);
    expect(joinPathUrl(base, "///")).toBe(`${base}/`);
  });

  it("never produces a double slash before the first segment", () => {
    expect(joinPathUrl(base, "/Sites/")).toBe(`${base}/Sites`);
    expect(joinPathUrl(base, "/Sites/Foo")).toBe(`${base}/Sites/Foo`);
    expect(joinPathUrl(base, "Sites/Foo")).toBe(`${base}/Sites/Foo`);
  });
});

describe("isNumericDisplayFormatId", () => {
  it("accepts positive integers only", () => {
    expect(isNumericDisplayFormatId("7")).toBe(true);
    expect(isNumericDisplayFormatId("0")).toBe(false);
    expect(isNumericDisplayFormatId("FolderList")).toBe(false);
  });
});

describe("paginatedFolder", () => {
  it("binds parseable content ids onto childrenInPage rows (#3546)", async () => {
    mockFetch(async () => {
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: [
              {
                id: "ci-home",
                name: "Home",
                path: "/Sites/Corporate_Investments/Pages/Home",
                type: "rffHome",
                category: "PAGE",
                displayProperties: { sys_contentid: "708" },
              },
            ],
            childrenCount: 1,
            startIndex: 0,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const res = await paginatedFolder("/Sites/Corporate_Investments/Pages", {
      startIndex: 0,
      maxResults: 50,
    });
    expect(res.children).toHaveLength(1);
    expect(res.children[0]?.id).toBe("708");
  });

  it("prefers GUID-shaped ids on childrenInPage rows (#3871)", async () => {
    mockFetch(async () => {
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: [
              {
                PathItem: {
                  id: "551",
                  name: "Corporate Investments Home",
                  path: "/Sites/CorporateInvestments/Pages/Corporate Investments Home",
                  type: "rffHome",
                  category: "PAGE",
                  guid: { hostId: 16777215, type: 101, uuid: 551 },
                },
              },
            ],
            childrenCount: 1,
            startIndex: 0,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const res = await paginatedFolder("/Sites/CorporateInvestments/Pages", {
      startIndex: 0,
      maxResults: 50,
    });
    expect(res.children[0]?.id).toBe("16777215-101-551");
    expect(res.children[0]?.name).toBe("Corporate Investments Home");
  });

  it("builds the paginated URL with required pagination params", async () => {
    const fn = mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      expect(url).toContain("/pathmanagement/path/paginatedFolder/Sites/Foo");
      expect(url).not.toContain("paginatedFolder//");
      expect(url).toContain("startIndex=0");
      expect(url).toContain("maxResults=50");
      return new Response(
        JSON.stringify({ startIndex: 0, maxResults: 50, children: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const res = await paginatedFolder("/Sites/Foo", {
      startIndex: 0,
      maxResults: 50,
    });
    expect(res.children ?? res.items ?? []).toEqual([]);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("includes numeric displayFormatId and omits names (#3618)", async () => {
    const seen: string[] = [];
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      seen.push(url);
      return new Response(JSON.stringify({ startIndex: 0, maxResults: 50 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await paginatedFolder("/Sites/Foo", {
      startIndex: 0,
      maxResults: 50,
      displayFormatId: "7",
    });
    await paginatedFolder("/Sites/Foo", {
      startIndex: 0,
      maxResults: 50,
      displayFormatId: "FolderList",
    });
    expect(seen[0]).toContain("displayFormatId=7");
    expect(seen[1]).not.toContain("displayFormatId=");
  });

  it("passes optional sortColumn / sortOrder / category / type when set", async () => {
    const fn = mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      expect(url).toContain("sortColumn=name");
      expect(url).toContain("sortOrder=asc");
      expect(url).toContain("category=page");
      expect(url).toContain("type=html");
      expect(url).toContain("child=true");
      return new Response(JSON.stringify({ startIndex: 0, maxResults: 50 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await paginatedFolder("/Sites/Foo", {
      startIndex: 0,
      maxResults: 50,
      sortColumn: "name",
      sortOrder: "asc",
      category: "page",
      type: "html",
      child: true,
    });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("propagates HTTP errors via the typed ApiError contract", async () => {
    mockFetch(async () => {
      return new Response(
        JSON.stringify({ message: "permission denied" }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      );
    });
    await expect(
      paginatedFolder("/Sites/Foo", { startIndex: 0, maxResults: 50 }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("pathmanagement URL shape (no double-slash)", () => {
  function mockJson(body: unknown = { PathItem: [] }): {
    lastUrl: () => string;
    lastBody: () => unknown;
  } {
    let last = "";
    let lastBody: unknown;
    mockFetch(async (input, init) => {
      last = typeof input === "string" ? input : (input as Request).url;
      const raw = (init as RequestInit | undefined)?.body;
      lastBody = raw ? JSON.parse(String(raw)) : undefined;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    return { lastUrl: () => last, lastBody: () => lastBody };
  }

  it("findChildren root uses folder/ not folder//", async () => {
    const cap = mockJson({
      PathItem: [{ name: "Sites", path: "/Sites/" }],
    });
    await findChildren("/");
    expect(cap.lastUrl()).toMatch(/\/path\/folder\/$/);
    expect(cap.lastUrl()).not.toContain("folder//");
  });

  it("findChildren throws when PathItem is a PSErrors envelope (#3196)", async () => {
    mockJson({
      PathItem: [
        {
          Errors: {
            globalError: {
              defaultMessage: "1 counts of IllegalAnnotationExceptions",
            },
          },
        },
      ],
    });
    await expect(findChildren("/")).rejects.toMatchObject({
      status: 500,
      body: {
        PathItem: [{ Errors: { globalError: expect.any(Object) } }],
      },
    });
  });

  it("findChildren Sites strips leading slash", async () => {
    const cap = mockJson({ PathItem: [] });
    await findChildren("/Sites/");
    expect(cap.lastUrl()).toContain("/path/folder/Sites");
    expect(cap.lastUrl()).not.toContain("folder//Sites");
  });

  it("findItemByPath joins without double slash", async () => {
    const cap = mockJson({ PathItem: { name: "Foo", path: "/Sites/Foo" } });
    await findItemByPath("/Sites/Foo");
    expect(cap.lastUrl()).toContain("/path/item/Sites/Foo");
    expect(cap.lastUrl()).not.toContain("item//Sites");
  });

  it("isPathItemLookupPath skips root so path/item/ is not probed (#3468)", () => {
    expect(isPathItemLookupPath(null)).toBe(false);
    expect(isPathItemLookupPath(undefined)).toBe(false);
    expect(isPathItemLookupPath("")).toBe(false);
    expect(isPathItemLookupPath("/")).toBe(false);
    expect(isPathItemLookupPath("///")).toBe(false);
    expect(isPathItemLookupPath("/Sites")).toBe(true);
    expect(isPathItemLookupPath("/Sites/Foo")).toBe(true);
  });

  it("findItemByPath does not GET path/item/ for CMS root (#3468)", async () => {
    const fn = mockFetch(async () => {
      return new Response(JSON.stringify({ PathItem: { name: "root" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const empty = await findItemByPath("/");
    expect(empty).toEqual({});
    expect(fn).not.toHaveBeenCalled();
    await findItemByPath("");
    expect(fn).not.toHaveBeenCalled();
  });

  it("addNewFolder joins path and query without double slash", async () => {
    const cap = mockJson({ PathItem: { name: "New", path: "/Sites/New" } });
    await addNewFolder("/Sites/", "New");
    expect(cap.lastUrl()).toContain("/path/addNewFolder/Sites?name=New");
    expect(cap.lastUrl()).not.toContain("addNewFolder//");
  });

  it("renameFolder posts server field name with a trailing slash path (#3640)", async () => {
    const cap = mockJson({ PathItem: { name: "qa3640", path: "/Assets/qa3640/" } });
    await renameFolder({ path: "/Assets/New-Folder", newName: "qa3640" });
    expect(cap.lastUrl()).toContain("/path/renameFolder");
    expect(cap.lastBody()).toEqual({
      RenameFolderItem: {
        path: "/Assets/New-Folder/",
        name: "qa3640",
      },
    });
  });

  it("deleteItem POSTs DeleteFolderCriteria wrap to deleteFolder (#3646)", async () => {
    const cap = mockJson("0");
    await deleteItem("/Sites/Foo", { guid: "1-101-1" });
    expect(cap.lastUrl()).toContain("/path/deleteFolder");
    expect(cap.lastUrl()).not.toContain("/path/delete/Sites");
    expect(cap.lastBody()).toEqual({
      DeleteFolderCriteria: {
        path: "/Sites/Foo/",
        skipItems: "NO",
        shouldPurge: false,
        guid: "1-101-1",
      },
    });
  });

  it("restoreRecycledItem PUTs public REST recycle restore (#4700)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Ok" } });
    await restoreRecycledItem("1-101-9");
    expect(cap.lastUrl()).toContain("/rest/folders/recycle/restore/1-101-9");
    expect(cap.lastUrl()).not.toContain("targetFolderPath");
    expect(foldersRestoreItemUrl("1-101-9")).toContain(
      "/folders/recycle/restore/1-101-9",
    );
  });

  it("restoreRecycledItem with a target folder PUTs the alternate-destination query (#9919)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Ok" } });
    await restoreRecycledItem("1-101-9", "/Assets/archive folder");
    expect(cap.lastUrl()).toContain(
      "/rest/folders/recycle/restore/1-101-9?targetFolderPath=%2FAssets%2Farchive%20folder",
    );
    expect(foldersRestoreItemUrl("1-101-9", "  ")).not.toContain(
      "targetFolderPath",
    );
  });

  it("emptyRecycleBin POSTs public REST recycle empty (#4762)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Ok" } });
    await emptyRecycleBin();
    expect(cap.lastUrl()).toContain("/rest/folders/recycle/empty");
  });

  it("purgeRecycledItem DELETEs one recycled guid (#4763)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Ok" } });
    await purgeRecycledItem("1-101-9");
    expect(cap.lastUrl()).toContain("/rest/folders/recycle/1-101-9");
    expect(cap.lastUrl()).not.toContain("/recycle/empty");
    expect(foldersPurgeItemUrl("1-101-9")).toContain("/folders/recycle/1-101-9");
  });

  it("linkFolderItem POSTs MoveFolderItem wrap to folders/link/item (#8205)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Linked OK" } });
    await linkFolderItem({ sourcePath: "/Sites/Foo/p-1", targetPath: "/Assets/dst" });
    expect(cap.lastUrl()).toContain("/rest/folders/link/item");
    expect(cap.lastUrl()).not.toContain("/folders/copy/item");
    expect(cap.lastBody()).toEqual({
      MoveFolderItem: {
        itemPath: "/Sites/Foo/p-1",
        targetFolderPath: "/Assets/dst",
      },
    });
  });

  it("unlinkFolderItem POSTs MoveFolderItem wrap to folders/unlink/item (#8205)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Unlinked OK" } });
    await unlinkFolderItem({ sourcePath: "/Assets/src/p-1", targetPath: "/Assets/src" });
    expect(cap.lastUrl()).toContain("/rest/folders/unlink/item");
    expect(cap.lastBody()).toEqual({
      MoveFolderItem: {
        itemPath: "/Assets/src/p-1",
        targetFolderPath: "/Assets/src",
      },
    });
  });

  it("deleteFolderItem DELETEs public REST folders/item path (#4602)", async () => {
    const cap = mockJson({ Status: { statusCode: 200, message: "Ok" } });
    await deleteFolderItem("/Assets/src/qa4602itm");
    expect(cap.lastUrl()).toContain("/rest/folders/item/Assets/src/qa4602itm");
    expect(cap.lastUrl()).not.toContain("/path/deleteFolder");
    expect(foldersDeleteItemUrl("/Assets/a b")).toContain("a%20b");
  });

  it("wrapDeleteFolderCriteria always sends guid string (never null)", () => {
    expect(wrapDeleteFolderCriteria("/Assets/Bar")).toEqual({
      DeleteFolderCriteria: {
        path: "/Assets/Bar/",
        skipItems: "NO",
        shouldPurge: false,
        guid: "",
      },
    });
    expect(folderDeleteGuid("n-3646")).toBe("");
    expect(folderDeleteGuid("1-101-708")).toBe("1-101-708");
  });

  it("validatePath joins without double slash", async () => {
    const cap = mockJson("ok");
    await validatePath("/Sites/");
    expect(cap.lastUrl()).toContain("/path/validate/Sites");
    expect(cap.lastUrl()).not.toContain("validate//");
  });

  it("lastExisting joins without double slash", async () => {
    const cap = mockJson("/Sites");
    await lastExisting("/Sites/Missing");
    expect(cap.lastUrl()).toContain("/path/lastExisting/Sites/Missing");
    expect(cap.lastUrl()).not.toContain("lastExisting//");
  });
});

/**
 * #2749 — Jackson WRAP_ROOT_VALUE / UNWRAP_ROOT_VALUE for PSFolderProperties.
 * GET must unwrap FolderProperties; POST must wrap so server id is non-null.
 */
describe("folderProperties Jackson root wrap (#2749)", () => {
  it("unwrapFolderProperties prefers FolderProperties root", () => {
    const props = unwrapFolderProperties({
      [FOLDER_PROPERTIES_ROOT]: {
        id: "16777215-101-703",
        name: "Design",
        permission: { accessLevel: "ADMIN" },
        locale: "en-us",
      },
    });
    expect(props).not.toBeNull();
    expect(props!.id).toBe("16777215-101-703");
    expect(props!.name).toBe("Design");
    expect(props!.permission?.accessLevel).toBe("ADMIN");
    expect(props!.locale).toBe("en-us");
  });

  it("unwrapFolderProperties accepts flat body for tests", () => {
    const props = unwrapFolderProperties({
      id: "1-101-1",
      name: "Flat",
      permission: { accessLevel: "WRITE" },
    });
    expect(props?.id).toBe("1-101-1");
    expect(props?.permission?.accessLevel).toBe("WRITE");
  });

  it("unwrapFolderProperties returns null for empty envelope", () => {
    expect(unwrapFolderProperties({})).toBeNull();
    expect(unwrapFolderProperties(null)).toBeNull();
    expect(unwrapFolderProperties({ [FOLDER_PROPERTIES_ROOT]: {} })).toBeNull();
  });

  it("wrapFolderProperties nests under FolderProperties root", () => {
    const wrapped = wrapFolderProperties({
      id: "9-101-1",
      name: "Assets",
      permission: { accessLevel: "ADMIN" },
    });
    expect(Object.keys(wrapped)).toEqual([FOLDER_PROPERTIES_ROOT]);
    expect(wrapped[FOLDER_PROPERTIES_ROOT].id).toBe("9-101-1");
  });

  it("folderProperties GET unwraps Jackson FolderProperties envelope", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      expect(url).toContain("/path/folderProperties/16777215-101-703");
      return new Response(
        JSON.stringify({
          FolderProperties: {
            id: "16777215-101-703",
            name: "Design",
            permission: { accessLevel: "ADMIN", adminPrincipals: [] },
            communityId: 1001,
            locale: "en-us",
            workflowId: -1,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const props = await folderProperties("16777215-101-703");
    expect(props.id).toBe("16777215-101-703");
    expect(props.name).toBe("Design");
    expect(props.permission?.accessLevel).toBe("ADMIN");
    expect(props.locale).toBe("en-us");
  });

  it("folderProperties rejects blank id client-side", async () => {
    await expect(folderProperties("")).rejects.toThrow(/non-empty folder id/);
    await expect(folderProperties("   ")).rejects.toThrow(/non-empty folder id/);
  });

  it("saveFolderProperties POSTs wrapped FolderProperties body with id", async () => {
    let posted: unknown;
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      expect(url).toContain("/path/saveFolderProperties");
      posted = JSON.parse(String(init?.body ?? "{}"));
      return new Response(JSON.stringify({ NoContent: { operation: "saveFolderProperties" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await saveFolderProperties({
      id: "16777215-101-703",
      name: "Design",
      permission: {
        accessLevel: "ADMIN",
        adminPrincipals: [{ type: "USER", name: "Admin" }],
      },
      locale: "en-us",
    });
    expect(posted).toEqual({
      FolderProperties: {
        id: "16777215-101-703",
        name: "Design",
        permission: {
          accessLevel: "ADMIN",
          adminPrincipals: [{ type: "USER", name: "Admin" }],
        },
        locale: "en-us",
      },
    });
  });

  it("unwrapPrincipalList accepts array, JAXB wrap, and single principal (#3206)", () => {
    expect(
      unwrapPrincipalList([{ type: "ROLE", name: "Admin" }]),
    ).toEqual([{ type: "ROLE", name: "Admin" }]);
    expect(
      unwrapPrincipalList({
        Principal: [{ type: "ROLE", name: "Admin" }, { type: "USER", name: "alice" }],
      }),
    ).toEqual([
      { type: "ROLE", name: "Admin" },
      { type: "USER", name: "alice" },
    ]);
    expect(unwrapPrincipalList({ type: "USER", name: "solo" })).toEqual([
      { type: "USER", name: "solo" },
    ]);
    expect(unwrapPrincipalList(null)).toEqual([]);
  });

  it("unwrapFolderProperties normalizes JAXB-wrapped ROLE identities (#3206)", () => {
    const props = unwrapFolderProperties({
      FolderProperties: {
        id: "16777215-101-703",
        name: "Design",
        locale: "en-us",
        permission: {
          accessLevel: "ADMIN",
          adminPrincipals: { Principal: [{ type: "ROLE", name: "Admin" }] },
        },
      },
    });
    expect(props?.permission?.adminPrincipals).toEqual([
      { type: "ROLE", name: "Admin" },
    ]);
  });

  it("saveFolderProperties defaults missing permission and rejects missing id", async () => {
    let posted: unknown;
    mockFetch(async (_input, init) => {
      posted = JSON.parse(String(init?.body ?? "{}"));
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await saveFolderProperties({
      id: "1-101-2",
      name: "NoPerm",
    });
    expect(
      (posted as { FolderProperties: { permission: { accessLevel: string } } })
        .FolderProperties.permission.accessLevel,
    ).toBe("ADMIN");

    await expect(
      saveFolderProperties({ id: "", name: "x" } as { id: string; name: string }),
    ).rejects.toThrow(/props\.id/);
  });

  it("saveFolderProperties maps HTTP 403 to Error, not success (#4672)", async () => {
    mockFetch(async () => {
      return new Response("Not authorized to save folder ACL", {
        status: 403,
        statusText: "Forbidden",
        headers: { "Content-Type": "text/plain" },
      });
    });
    await expect(
      saveFolderProperties({
        id: "16777215-101-703",
        name: "Design",
        permission: { accessLevel: "READ" },
      }),
    ).rejects.toThrow(/Not authorized to save folder ACL|HTTP 403/);
  });

  it("saveFolderProperties maps HTTP 404 to Error, not success (#4672)", async () => {
    mockFetch(async () => {
      return new Response("Folder not found", {
        status: 404,
        statusText: "Not Found",
        headers: { "Content-Type": "text/plain" },
      });
    });
    await expect(
      saveFolderProperties({
        id: "16777215-101-999999",
        name: "Gone",
      }),
    ).rejects.toThrow(/Folder not found|HTTP 404/);
  });
});

/**
 * #3362 — JAXB MoveFolderItem envelope. Copy must not POST a bare sourcePath
 * root (or an invented copy field) to moveItem.
 */
describe("moveItem / copyFolder wire envelopes (#3362)", () => {
  it("wrapMoveFolderItem maps sourcePath/targetPath to itemPath/targetFolderPath", () => {
    const wrapped = wrapMoveFolderItem({
      sourcePath: "/Folders/A",
      targetPath: "/Folders/B",
      copy: true,
    });
    expect(Object.keys(wrapped)).toEqual([MOVE_FOLDER_ITEM_ROOT]);
    expect(wrapped.MoveFolderItem).toEqual({
      itemPath: "/Folders/A",
      targetFolderPath: "/Folders/B",
    });
    expect(wrapped.MoveFolderItem).not.toHaveProperty("sourcePath");
    expect(wrapped.MoveFolderItem).not.toHaveProperty("copy");
  });

  it("wrapMoveFolderItem keeps Assets finder paths (server getFolderPath, #3655)", () => {
    const wrapped = wrapMoveFolderItem({
      sourcePath: "/Assets/qa3655_src",
      targetPath: "/Assets/qa3655_dst",
    });
    expect(wrapped.MoveFolderItem).toEqual({
      itemPath: "/Assets/qa3655_src",
      targetFolderPath: "/Assets/qa3655_dst",
    });
  });

  it("wrapMoveFolderItem prefixes a missing finder slash (#3655)", () => {
    const wrapped = wrapMoveFolderItem({
      sourcePath: "Assets/qa3655_src",
      targetPath: "Assets/qa3655_dst/",
    });
    expect(wrapped.MoveFolderItem).toEqual({
      itemPath: "/Assets/qa3655_src",
      targetFolderPath: "/Assets/qa3655_dst/",
    });
  });

  it("wrapMoveFolderItem accepts itemPath aliases and does not double-wrap", () => {
    expect(
      wrapMoveFolderItem({
        MoveFolderItem: {
          itemPath: "/Sites/X",
          targetFolderPath: "/Sites/Y",
        },
      }),
    ).toEqual({
      MoveFolderItem: { itemPath: "/Sites/X", targetFolderPath: "/Sites/Y" },
    });
  });

  it("moveItem POSTs MoveFolderItem wrap, never a bare sourcePath root", async () => {
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await moveItem({
      sourcePath: "/Folders/Child",
      targetPath: "/Folders/Other",
      copy: true,
    });
    expect(url).toContain("/pathmanagement/path/moveItem");
    expect(posted).toEqual({
      MoveFolderItem: {
        itemPath: "/Folders/Child",
        targetFolderPath: "/Folders/Other",
      },
    });
    expect(posted).not.toHaveProperty("sourcePath");
    expect(posted).not.toHaveProperty("copy");
  });

  it("wrapCopyFolderItemRequest uses CopyFolderItemRequest root", () => {
    const wrapped = wrapCopyFolderItemRequest({
      sourcePath: "/Folders/A",
      targetPath: "/Folders/B",
    });
    expect(Object.keys(wrapped)).toEqual([COPY_FOLDER_ITEM_REQUEST_ROOT]);
    expect(wrapped.CopyFolderItemRequest).toEqual({
      itemPath: "/Folders/A",
      targetFolderPath: "/Folders/B",
    });
  });

  it("copyFolder POSTs CopyFolderItemRequest, not moveItem / sourcePath root", async () => {
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await copyFolder({
      sourcePath: "/Folders/Child",
      targetPath: "/Folders/Other",
    });
    expect(url).toContain("/folders/copy/folder");
    expect(url).not.toContain("/folders/copy/item");
    expect(url).not.toContain("/pathmanagement/path/moveItem");
    expect(posted).toEqual({
      CopyFolderItemRequest: {
        itemPath: "/Folders/Child",
        targetFolderPath: "/Folders/Other",
      },
    });
    expect(posted).not.toHaveProperty("sourcePath");
  });

  it("copyFolderItem POSTs CopyFolderItemRequest to /folders/copy/item, not copy/folder (#3656)", async () => {
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await copyFolderItem({
      sourcePath: "/Assets/qa3656_src",
      targetPath: "/Assets/qa3656_dst",
    });
    expect(url).toContain("/folders/copy/item");
    expect(url).not.toContain("/folders/copy/folder");
    expect(url).not.toContain("/pathmanagement/path/moveItem");
    expect(posted).toEqual({
      CopyFolderItemRequest: {
        itemPath: "/Assets/qa3656_src",
        targetFolderPath: "/Assets/qa3656_dst",
      },
    });
    expect(posted).not.toHaveProperty("sourcePath");
  });

  it("renameFolderItem POSTs RenameFolderItemRequest to /folders/rename/item (#4636)", async () => {
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await renameFolderItem({
      itemPath: "/Assets/qa4636_src",
      newName: "qa4636_new",
    });
    expect(url).toContain("/folders/rename/item");
    expect(url).not.toContain("/pathmanagement/path/renameFolder");
    expect(posted).toEqual({
      RenameFolderItemRequest: {
        itemPath: "/Assets/qa4636_src",
        newName: "qa4636_new",
      },
    });
  });

  it("saveItemProperties POSTs ItemPropertiesRequest (#4701)", async () => {
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          ItemProperties: {
            itemPath: "/Assets/qa4701",
            name: "qa-name",
            displayTitle: "qa-title",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    const saved = await saveItemProperties({
      itemPath: "/Assets/qa4701",
      name: "qa-name",
      displayTitle: "qa-title",
    });
    expect(url).toContain("/folders/item-properties");
    expect(posted).toEqual(
      wrapItemPropertiesRequest({
        itemPath: "/Assets/qa4701",
        name: "qa-name",
        displayTitle: "qa-title",
      }),
    );
    expect(saved.name).toBe("qa-name");
    expect(saved.displayTitle).toBe("qa-title");
  });

  it("saveItemProperties posts an empty displayTitle (#5297)", async () => {
    let posted: unknown;
    mockFetch(async (_input, init) => {
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          ItemProperties: {
            itemPath: "/Assets/qa5297",
            name: "qa-name",
            displayTitle: "",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    const saved = await saveItemProperties({
      itemPath: "/Assets/qa5297",
      name: "qa-name",
      displayTitle: "",
    });
    expect(posted).toEqual(
      wrapItemPropertiesRequest({
        itemPath: "/Assets/qa5297",
        name: "qa-name",
        displayTitle: "",
      }),
    );
    expect(
      (posted as { ItemPropertiesRequest: { displayTitle: string } })
        .ItemPropertiesRequest.displayTitle,
    ).toBe("");
    expect(saved.name).toBe("qa-name");
    expect(saved.displayTitle).toBe("");
  });

  it("getItemProperties unwraps full metadata (#8113)", async () => {
    mockFetch(async () => {
      return new Response(
        JSON.stringify({
          ItemProperties: {
            itemPath: "/Assets/qa8113",
            name: "qa-name",
            displayTitle: "qa-title",
            contentType: "percPage",
            contentTypeLabel: "Page",
            workflow: "Default Workflow",
            state: "Live",
            checkoutUser: "editor2",
            author: "author1",
            lastModifier: "editor1",
            createdDate: "2026-01-01T00:00:00.000+0000",
            lastModifiedDate: "2026-01-02T00:00:00.000+0000",
            lastPublishedDate: "2026-01-03T00:00:00.000+0000",
            scheduledPublishDate: "2026-02-01T00:00:00.000+0000",
            scheduledUnpublishDate: "2026-03-01T00:00:00.000+0000",
            size: "2048",
            summary: "Welcome home",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    const loaded = await getItemProperties("/Assets/qa8113");
    expect(loaded.name).toBe("qa-name");
    expect(loaded.displayTitle).toBe("qa-title");
    expect(loaded.contentType).toBe("percPage");
    expect(loaded.contentTypeLabel).toBe("Page");
    expect(loaded.workflow).toBe("Default Workflow");
    expect(loaded.state).toBe("Live");
    expect(loaded.checkoutUser).toBe("editor2");
    expect(loaded.author).toBe("author1");
    expect(loaded.lastModifier).toBe("editor1");
    expect(loaded.size).toBe("2048");
    expect(loaded.summary).toBe("Welcome home");
  });

  it("getItemProperties omits missing metadata (#8113)", async () => {
    mockFetch(async () => {
      return new Response(
        JSON.stringify({
          ItemProperties: {
            itemPath: "/Assets/qa8113",
            name: "qa-name",
            displayTitle: "qa-title",
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    const loaded = await getItemProperties("/Assets/qa8113");
    expect(loaded.name).toBe("qa-name");
    expect(loaded.workflow).toBeUndefined();
    expect(loaded.state).toBeUndefined();
    expect(loaded.summary).toBeUndefined();
  });
});

/**
 * #3645 — Jackson WRAP_ROOT_VALUE / JAXB RenameFolderItem. SPA {@code newName}
 * maps to server field {@code name}; a bare {path,newName} body 400s.
 */
describe("renameFolder Jackson root wrap (#3645)", () => {
  it("posts RenameFolderItem with trailing-slash path and server field name", async () => {
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          PathItem: { name: "qa3645", path: "/Assets/qa3645/" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    const item = await renameFolder({
      path: "/Assets/Old-Folder",
      newName: "qa3645",
    });
    expect(url).toContain("/path/renameFolder");
    expect(posted).toEqual({
      RenameFolderItem: {
        path: "/Assets/Old-Folder/",
        name: "qa3645",
      },
    });
    expect(posted).not.toHaveProperty("newName");
    expect(item.name).toBe("qa3645");
  });
});
