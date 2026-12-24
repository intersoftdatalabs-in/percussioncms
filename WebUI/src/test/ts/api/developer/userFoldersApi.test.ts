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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import { PATHS } from "../../../../main/ts/api/paths";
import {
  createUserFolder,
  deleteUserFolder,
  listUserFolders,
  moveItemToUserFolder,
  renameUserFolder,
} from "../../../../main/ts/api/developer/userFoldersApi";
import type { UserFolderNode } from "../../../../main/ts/api/developer/types";

vi.mock("../../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

const get = client.get as ReturnType<typeof vi.fn>;
const post = client.post as ReturnType<typeof vi.fn>;
const put = client.put as ReturnType<typeof vi.fn>;
const del = client.del as ReturnType<typeof vi.fn>;

const folder: UserFolderNode = {
  guid: "0-130-1",
  parentGuid: null,
  name: "Editorial",
  nodeType: "FOLDER",
};

describe("listUserFolders", () => {
  beforeEach(() => {
    get.mockReset();
  });

  it("GETs the domain list path and unwraps JAXB envelopes", async () => {
    get.mockResolvedValue({ UserFolderNodeList: [folder] });
    const out = await listUserFolders("content-types");
    expect(get).toHaveBeenCalledWith(PATHS.userFoldersList("content-types"));
    expect(out).toEqual([folder]);

    get.mockResolvedValue({ UserFolderNodeList: folder });
    expect(await listUserFolders("content-types")).toEqual([folder]);
  });

  it("accepts a bare array and a single node object", async () => {
    get.mockResolvedValue([folder]);
    expect(await listUserFolders("templates")).toEqual([folder]);

    get.mockResolvedValue({ UserFolderNode: folder });
    expect(await listUserFolders("slots")).toEqual([folder]);
  });

  it("returns [] for null and empty-bean responses", async () => {
    get.mockResolvedValue(null);
    expect(await listUserFolders("slots")).toEqual([]);

    get.mockResolvedValue({ empty: true });
    expect(await listUserFolders("slots")).toEqual([]);
  });

  it("propagates request errors", async () => {
    const err = new Error("network");
    get.mockRejectedValue(err);
    await expect(listUserFolders("slots")).rejects.toBe(err);
  });
});

describe("createUserFolder", () => {
  beforeEach(() => {
    post.mockReset();
  });

  it("posts a CreateUserFolderRequest without parentGuid when absent/blank", async () => {
    post.mockResolvedValue({ UserFolderNode: folder });
    const out = await createUserFolder("content-types", "Editorial");
    expect(post).toHaveBeenCalledWith(PATHS.userFoldersCreate("content-types"), {
      CreateUserFolderRequest: { name: "Editorial" },
    });
    expect(out).toEqual(folder);

    post.mockClear();
    post.mockResolvedValue({ UserFolderNode: folder });
    await createUserFolder("content-types", "Editorial", "");
    expect(post).toHaveBeenCalledWith(PATHS.userFoldersCreate("content-types"), {
      CreateUserFolderRequest: { name: "Editorial" },
    });
  });

  it("includes parentGuid when provided", async () => {
    post.mockResolvedValue({ ...folder, parentGuid: "0-130-1" });
    await createUserFolder("templates", "Child", "0-130-1");
    expect(post).toHaveBeenCalledWith(PATHS.userFoldersCreate("templates"), {
      CreateUserFolderRequest: { name: "Child", parentGuid: "0-130-1" },
    });
  });

  it("accepts a bare node object response", async () => {
    post.mockResolvedValue(folder);
    expect(await createUserFolder("slots", "Editorial")).toEqual(folder);
  });

  it("throws when the response is empty or not an object", async () => {
    post.mockResolvedValue(null);
    await expect(createUserFolder("slots", "A")).rejects.toThrow(
      "Empty response from createUserFolder",
    );

    post.mockResolvedValue(undefined);
    await expect(createUserFolder("slots", "A")).rejects.toThrow(
      "Empty response from createUserFolder",
    );
  });
});

describe("renameUserFolder", () => {
  beforeEach(() => {
    put.mockReset();
  });

  it("PUTs RenameUserFolderRequest to the encoded folder path", async () => {
    put.mockResolvedValue({ UserFolderNode: { ...folder, name: "News" } });
    const out = await renameUserFolder("templates", "0-130-1", "News");
    expect(put).toHaveBeenCalledWith(
      PATHS.userFoldersFolder("templates", "0-130-1"),
      { RenameUserFolderRequest: { name: "News" } },
    );
    expect(out.name).toBe("News");
  });

  it("throws on empty response and propagates request errors", async () => {
    put.mockResolvedValue(null);
    await expect(renameUserFolder("slots", "0-130-1", "X")).rejects.toThrow(
      "Empty response from renameUserFolder",
    );

    const err = new Error("conflict");
    put.mockRejectedValue(err);
    await expect(renameUserFolder("slots", "0-130-1", "X")).rejects.toBe(err);
  });
});

describe("deleteUserFolder", () => {
  beforeEach(() => {
    del.mockReset();
  });

  it("DELETEs the encoded folder path", async () => {
    del.mockResolvedValue(undefined);
    await expect(deleteUserFolder("content-types", "0-130-1")).resolves
      .toBeUndefined();
    expect(del).toHaveBeenCalledWith(
      PATHS.userFoldersFolder("content-types", "0-130-1"),
    );
  });

  it("propagates delete errors", async () => {
    const err = new Error("forbidden");
    del.mockRejectedValue(err);
    await expect(deleteUserFolder("content-types", "0-130-1")).rejects.toBe(
      err,
    );
  });
});

describe("moveItemToUserFolder", () => {
  beforeEach(() => {
    post.mockReset();
  });

  it("posts only objectKey when optional fields are absent or blank", async () => {
    post.mockResolvedValue({ UserFolderNode: folder });
    const out = await moveItemToUserFolder("content-types", {
      objectKey: "percPage",
      objectGuid: "",
      objectName: null,
      targetFolderGuid: undefined,
    });
    expect(post).toHaveBeenCalledWith(PATHS.userFoldersMoveItem("content-types"), {
      AssignUserFolderItemRequest: { objectKey: "percPage" },
    });
    expect(out).toEqual(folder);
  });

  it("includes all provided optional fields", async () => {
    post.mockResolvedValue({ UserFolderNode: folder });
    await moveItemToUserFolder("templates", {
      objectKey: "percPage",
      objectGuid: "0-6-311",
      objectName: "Home",
      targetFolderGuid: "0-130-1",
    });
    expect(post).toHaveBeenCalledWith(PATHS.userFoldersMoveItem("templates"), {
      AssignUserFolderItemRequest: {
        objectKey: "percPage",
        objectGuid: "0-6-311",
        objectName: "Home",
        targetFolderGuid: "0-130-1",
      },
    });
  });

  it("returns null when the server sends nothing back", async () => {
    post.mockResolvedValue(null);
    expect(
      await moveItemToUserFolder("slots", { objectKey: "percPage" }),
    ).toBeNull();
  });

  it("propagates move errors", async () => {
    const err = new Error("bad target");
    post.mockRejectedValue(err);
    await expect(
      moveItemToUserFolder("slots", { objectKey: "percPage" }),
    ).rejects.toBe(err);
  });
});
