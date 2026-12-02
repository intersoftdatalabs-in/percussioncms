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

import { describe, expect, it, vi } from "vitest";
import {
  CloneRenamePartialError,
  cloneDestFieldReason,
  cloneNameFieldReason,
  formatCloneItemError,
  isCloneRenamePartialError,
  resolveCloneCopyPath,
  runCloneItemToFolder,
} from "../../../main/ts/contentExplorer/cloneItemToFolder";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";

function baseInput() {
  return {
    sourcePath: "/Assets/Src/qa7527itm",
    sourceName: "qa7527itm",
    destPath: "/Assets/Dst",
    newName: "qa7527clone",
    copyOne: vi.fn(async () => undefined),
    renameOne: vi.fn(async () => undefined),
    listDest: vi.fn(async () => ["other"]),
  };
}

describe("cloneDestFieldReason (#7527)", () => {
  it("refuses blank destinations", () => {
    expect(cloneDestFieldReason("")).toBe("blank");
    expect(cloneDestFieldReason("   ")).toBe("blank");
  });

  it("refuses NUL destinations", () => {
    expect(cloneDestFieldReason("/Assets/Dst\u0000")).toBe("nul");
  });

  it("accepts an ordinary destination", () => {
    expect(cloneDestFieldReason("/Assets/Dst")).toBeNull();
  });
});

describe("cloneNameFieldReason (#7527)", () => {
  it("refuses blank names", () => {
    expect(cloneNameFieldReason("", [])).toBe("blank");
    expect(cloneNameFieldReason("   ", [])).toBe("blank");
  });

  it("refuses NUL names", () => {
    expect(cloneNameFieldReason("qa\u0000", [])).toBe("nul");
  });

  it("refuses slashes that would build a nested path", () => {
    expect(cloneNameFieldReason("a/b", [])).toBe("invalid");
    expect(cloneNameFieldReason("a\\b", [])).toBe("invalid");
  });

  it("refuses a case-insensitive destination collision", () => {
    expect(cloneNameFieldReason("Taken", ["taken"])).toBe("collision");
    expect(cloneNameFieldReason("free", ["taken"])).toBeNull();
  });
});

describe("resolveCloneCopyPath (#7527)", () => {
  it("accepts the same-name copy when it is the only addition", () => {
    expect(
      resolveCloneCopyPath("qa7527itm", ["other"], ["other", "qa7527itm"]),
    ).toBe("qa7527itm");
  });

  it("accepts a single server-uniquified addition", () => {
    expect(
      resolveCloneCopyPath("qa7527itm", ["other"], ["other", "qa7527itm-1"]),
    ).toBe("qa7527itm-1");
  });

  it("returns null when the copy is missing", () => {
    expect(resolveCloneCopyPath("qa7527itm", ["other"], ["other"])).toBeNull();
  });

  it("returns null on an ambiguous delta", () => {
    expect(
      resolveCloneCopyPath(
        "qa7527itm",
        ["other"],
        ["other", "stray-a", "stray-b"],
      ),
    ).toBeNull();
  });

  it("fails closed when a concurrent same-name creation makes the delta ambiguous", () => {
    expect(
      resolveCloneCopyPath(
        "qa7527itm",
        ["other"],
        ["other", "qa7527itm", "qa7527itm-1"],
      ),
    ).toBeNull();
  });
});

describe("formatCloneItemError (#7527)", () => {
  it("maps HTTP 403 to permission denied", () => {
    expect(
      formatCloneItemError(
        { status: 403, statusText: "Forbidden", body: {} },
        "qa7527itm",
      ),
    ).toBe(message(EXPLORER_MSG.PERMISSION_DENIED));
  });

  it("maps HTTP 404 to clone not found", () => {
    expect(
      formatCloneItemError(
        { status: 404, statusText: "Not Found", body: {} },
        "qa7527itm",
      ),
    ).toBe(message(EXPLORER_MSG.ACTION_CLONE_NOT_FOUND));
  });

  it("maps HTTP 409 to a conflict that names the item", () => {
    expect(
      formatCloneItemError(
        { status: 409, statusText: "Conflict", body: {} },
        "qa7527itm",
      ),
    ).toMatch(/qa7527itm/);
  });
});

describe("runCloneItemToFolder (#7527)", () => {
  it("copies, resolves the server-uniquified copy by delta, and renames it", async () => {
    const input = {
      ...baseInput(),
      listDest: vi
        .fn()
        .mockResolvedValueOnce(["other"])
        .mockResolvedValueOnce(["other", "qa7527itm-1"]),
    };
    const result = await runCloneItemToFolder(input);
    expect(result).toEqual({ clonedPath: "/Assets/Dst/qa7527clone" });
    expect(input.copyOne).toHaveBeenCalledTimes(1);
    expect(input.copyOne).toHaveBeenCalledWith(
      "/Assets/Src/qa7527itm",
      "/Assets/Dst",
    );
    expect(input.renameOne).toHaveBeenCalledTimes(1);
    expect(input.renameOne).toHaveBeenCalledWith(
      "/Assets/Dst/qa7527itm-1",
      "qa7527clone",
    );
  });

  it("renames the same-name copy when the server keeps the source name", async () => {
    const input = {
      ...baseInput(),
      listDest: vi
        .fn()
        .mockResolvedValueOnce(["other"])
        .mockResolvedValueOnce(["other", "qa7527itm"]),
    };
    const result = await runCloneItemToFolder(input);
    expect(result).toEqual({ clonedPath: "/Assets/Dst/qa7527clone" });
    expect(input.renameOne).toHaveBeenCalledWith(
      "/Assets/Dst/qa7527itm",
      "qa7527clone",
    );
  });

  it("names the item when the copy cannot be resolved unambiguously", async () => {
    const input = {
      ...baseInput(),
      listDest: vi
        .fn()
        .mockResolvedValueOnce(["other"])
        .mockResolvedValueOnce(["other", "stray-a", "stray-b"]),
    };
    await expect(runCloneItemToFolder(input)).rejects.toThrow(/qa7527itm/);
    expect(input.copyOne).toHaveBeenCalledTimes(1);
    expect(input.renameOne).not.toHaveBeenCalled();
  });

  it("never renames when a concurrent same-name creation makes the delta ambiguous", async () => {
    const input = {
      ...baseInput(),
      listDest: vi
        .fn()
        .mockResolvedValueOnce(["other"])
        .mockResolvedValueOnce(["other", "qa7527itm", "qa7527itm-1"]),
    };
    await expect(runCloneItemToFolder(input)).rejects.toThrow(/qa7527itm/);
    expect(input.copyOne).toHaveBeenCalledTimes(1);
    expect(input.renameOne).not.toHaveBeenCalled();
  });

  it("blocks a destination collision before the copy POST", async () => {
    const input = {
      ...baseInput(),
      newName: "Other",
      listDest: vi.fn(async () => ["other"]),
    };
    await expect(runCloneItemToFolder(input)).rejects.toThrow(/Other/);
    expect(input.copyOne).not.toHaveBeenCalled();
    expect(input.renameOne).not.toHaveBeenCalled();
  });

  it("blocks a same-name clone into the same folder", async () => {
    const input = {
      ...baseInput(),
      destPath: "/Assets/Src",
      newName: "qa7527itm",
      listDest: vi.fn(async () => ["qa7527itm", "other"]),
    };
    await expect(runCloneItemToFolder(input)).rejects.toThrow(/qa7527itm/);
    expect(input.copyOne).not.toHaveBeenCalled();
  });

  it("blocks a blank name before any server call", async () => {
    const input = { ...baseInput(), newName: "  " };
    await expect(runCloneItemToFolder(input)).rejects.toThrow();
    expect(input.copyOne).not.toHaveBeenCalled();
  });

  it("names the item when the copy POST fails", async () => {
    const input = {
      ...baseInput(),
      copyOne: vi.fn(async () => {
        throw { status: 409, statusText: "Conflict", body: {} };
      }),
    };
    await expect(runCloneItemToFolder(input)).rejects.toThrow(/qa7527itm/);
    expect(input.renameOne).not.toHaveBeenCalled();
  });

  it("throws a partial error carrying the persisted copy on rename failure (#7551)", async () => {
    const input = {
      ...baseInput(),
      listDest: vi
        .fn()
        .mockResolvedValueOnce(["other"])
        .mockResolvedValueOnce(["other", "qa7527itm-1"]),
      renameOne: vi.fn(async () => {
        throw { status: 404, statusText: "Not Found", body: {} };
      }),
    };
    const failure = await runCloneItemToFolder(input).catch(
      (err: unknown) => err,
    );
    expect(failure).toBeInstanceOf(CloneRenamePartialError);
    expect(isCloneRenamePartialError(failure)).toBe(true);
    expect((failure as CloneRenamePartialError).createdCopyPath).toBe(
      "/Assets/Dst/qa7527itm-1",
    );
    // Names the item, the requested name, and the persisted copy path.
    expect(String((failure as Error).message)).toMatch(/qa7527itm/);
    expect(String((failure as Error).message)).toMatch(/qa7527clone/);
    expect(String((failure as Error).message)).toMatch(/qa7527itm-1/);
    expect(input.copyOne).toHaveBeenCalledTimes(1);
  });

  it("surfaces the partial message verbatim through formatCloneItemError (#7551)", () => {
    const partial = new CloneRenamePartialError(
      "qa7527itm",
      "qa7527clone",
      "/Assets/Dst/qa7527itm-1",
    );
    expect(formatCloneItemError(partial, "qa7527itm")).toBe(partial.message);
    expect(formatCloneItemError(partial, "qa7527itm")).toMatch(/qa7527itm-1/);
  });

  it("does not mistake ordinary errors for a partial failure (#7551)", () => {
    expect(
      isCloneRenamePartialError(new Error("Could not clone qa7527itm")),
    ).toBe(false);
    expect(
      isCloneRenamePartialError({ status: 409, statusText: "Conflict" }),
    ).toBe(false);
    expect(isCloneRenamePartialError(null)).toBe(false);
  });
});
