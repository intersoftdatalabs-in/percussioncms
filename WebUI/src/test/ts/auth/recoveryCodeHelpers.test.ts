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
  copyTextToClipboard,
  downloadRecoveryCodesTxt,
} from "../../../main/ts/auth/recoveryCodeHelpers";

async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === "function") {
    return blob.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

describe("copyTextToClipboard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("writes the exact text through navigator.clipboard and reports success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });

    await expect(copyTextToClipboard("AAAA1-BBBB2\nCCCC3-DDDD4")).resolves.toBe(
      true,
    );
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith("AAAA1-BBBB2\nCCCC3-DDDD4");
  });

  it("reports failure when the clipboard API rejects or is unavailable", async () => {
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
    });
    await expect(copyTextToClipboard("secret-key")).resolves.toBe(false);

    vi.stubGlobal("navigator", { clipboard: {} });
    await expect(copyTextToClipboard("secret-key")).resolves.toBe(false);

    vi.stubGlobal("navigator", undefined);
    await expect(copyTextToClipboard("secret-key")).resolves.toBe(false);
  });
});

describe("downloadRecoveryCodesTxt", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("formats recovery codes as plain text, clicks a hidden download link, and revokes the URL", async () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:recovery-codes");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    let clickedAnchor: HTMLAnchorElement | null = null;
    let anchorAttachedWhenClicked = false;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        clickedAnchor = this;
        anchorAttachedWhenClicked = document.body.contains(this);
      },
    );

    downloadRecoveryCodesTxt(["AAAA1-BBBB2", "CCCC3-DDDD4"]);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe("text/plain;charset=utf-8");
    expect(await readBlobText(blob)).toBe(
      [
        "Percussion CMS — Single-Use MFA Recovery Codes",
        "Store these codes safely. Each code can only be used once.",
        "",
        "AAAA1-BBBB2",
        "CCCC3-DDDD4",
        "",
      ].join("\n"),
    );

    expect(clickedAnchor).not.toBeNull();
    expect(anchorAttachedWhenClicked).toBe(true);
    expect(clickedAnchor!.getAttribute("href")).toBe("blob:recovery-codes");
    expect(clickedAnchor!.download).toBe("percussion-recovery-codes.txt");
    expect(clickedAnchor!.style.display).toBe("none");
    expect(document.body.contains(clickedAnchor!)).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:recovery-codes");
  });

  it("uses a caller-supplied filename", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:custom-name");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    let clickedAnchor: HTMLAnchorElement | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        clickedAnchor = this;
      },
    );

    downloadRecoveryCodesTxt(["ZZZZ9-YYYY8"], "team-codes.txt");

    expect(clickedAnchor?.download).toBe("team-codes.txt");
  });

  it("is a no-op for an empty code list", () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL");
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click");

    downloadRecoveryCodesTxt([]);

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it("is a no-op when document or URL APIs are unavailable", () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:unused");
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click");

    vi.stubGlobal("document", undefined);
    try {
      expect(() => downloadRecoveryCodesTxt(["AAAA1-BBBB2"])).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }

    vi.stubGlobal("URL", undefined);
    try {
      expect(() => downloadRecoveryCodesTxt(["AAAA1-BBBB2"])).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it("removes the link and revokes the object URL even when click() throws", () => {
    const createObjectURL = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:click-throws");
    const revokeObjectURL = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
      throw new Error("download blocked");
    });

    expect(() => downloadRecoveryCodesTxt(["AAAA1-BBBB2"])).toThrow(
      "download blocked",
    );
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:click-throws");
    expect(document.body.querySelectorAll("a")).toHaveLength(0);
  });
});
