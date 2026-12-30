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

import { describe, expect, it, vi } from "vitest";
import {
  buildDetailCsv,
  csvEscapeCell,
  detailCsvFileName,
  downloadCsvFile,
  downloadResultCsv,
  resultCsvFileName,
} from "../../../main/ts/contentExplorer/detailCsvExport";

describe("csvEscapeCell", () => {
  it("returns plain values unchanged", () => {
    expect(csvEscapeCell("Home")).toBe("Home");
    expect(csvEscapeCell("0")).toBe("0");
    expect(csvEscapeCell("")).toBe("");
  });

  it("maps nullish values to empty fields", () => {
    expect(csvEscapeCell(null)).toBe("");
    expect(csvEscapeCell(undefined)).toBe("");
  });

  it("quotes fields containing commas, quotes, CR, or LF per RFC 4180", () => {
    expect(csvEscapeCell("a,b")).toBe('"a,b"');
    expect(csvEscapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscapeCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvEscapeCell("line1\r\nline2")).toBe('"line1\r\nline2"');
    expect(csvEscapeCell("trailing\r")).toBe('"trailing\r"');
  });

  it("neutralizes formula-injection prefixes before quoting", () => {
    expect(csvEscapeCell("=1+1")).toBe("'=1+1");
    expect(csvEscapeCell("+2+3")).toBe("'+2+3");
    expect(csvEscapeCell("-2+3")).toBe("'-2+3");
    expect(csvEscapeCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(csvEscapeCell("\t=1+1")).toBe("'\t=1+1");
    expect(csvEscapeCell("\r=1+1")).toBe(`"'\r=1+1"`);
  });

  it("keeps the formula marker inside quoted hostile fields", () => {
    expect(csvEscapeCell('=HYPERLINK("http://x","click")')).toBe(
      `"'=HYPERLINK(""http://x"",""click"")"`,
    );
  });
});

describe("buildDetailCsv", () => {
  it("joins the header and rows with CRLF and a trailing CRLF", () => {
    expect(
      buildDetailCsv(["Name", "Type"], [["Home", "percPage"]]),
    ).toBe("Name,Type\r\nHome,percPage\r\n");
  });

  it("emits only headers when there are no rows", () => {
    expect(buildDetailCsv(["Name", "Type"], [])).toBe("Name,Type\r\n");
  });

  it("escapes headers as well as cells", () => {
    expect(buildDetailCsv(['Say "hi", now'], [["=1+1"]])).toBe(
      '"Say ""hi"", now"\r\n\'=1+1\r\n',
    );
  });

  it("renders nullish cells as empty fields and keeps column count", () => {
    expect(
      buildDetailCsv(
        ["Name", "Type", "Path"],
        [
          ["Home", null, undefined],
          ["=1+1", "x,y", "line\nbreak"],
        ],
      ),
    ).toBe(
      "Name,Type,Path\r\nHome,,\r\n'=1+1,\"x,y\",\"line\nbreak\"\r\n",
    );
  });

  it("supports an empty row producing an empty CSV line", () => {
    expect(buildDetailCsv(["A", "B"], [[], ["1", "2"]])).toBe(
      "A,B\r\n\r\n1,2\r\n",
    );
  });

  it("preserves the order of headers and rows exactly as supplied", () => {
    expect(
      buildDetailCsv(
        ["First", "Second"],
        [
          ["b", "a"],
          ["2", "1"],
        ],
      ),
    ).toBe("First,Second\r\nb,a\r\n2,1\r\n");
  });
});

describe("detailCsvFileName", () => {
  it("uses the leaf folder segment for Unix and Windows separators", () => {
    expect(detailCsvFileName("/Sites/Demo")).toBe("explorer-Demo.csv");
    expect(detailCsvFileName("//Folders/$System$/Assets")).toBe(
      "explorer-Assets.csv",
    );
    expect(detailCsvFileName("C:\\Sites\\Demo")).toBe("explorer-Demo.csv");
  });

  it("sanitizes control chars, quotes, and colon in the leaf segment", () => {
    expect(detailCsvFileName("/Sites/a:b")).toBe("explorer-a_b.csv");
    expect(detailCsvFileName('/Sites/a"b')).toBe("explorer-a_b.csv");
    expect(detailCsvFileName("/Sites/a\u0001b")).toBe("explorer-a_b.csv");
    expect(detailCsvFileName("/Sites/a\u007fb")).toBe("explorer-a_b.csv");
  });

  it("trims the leaf segment and falls back when blank", () => {
    expect(detailCsvFileName("/Sites/  Demo  ")).toBe("explorer-Demo.csv");
    expect(detailCsvFileName("/Sites/   ")).toBe("explorer-folder.csv");
  });

  it("falls back to folder for nullish, empty, or separator-only paths", () => {
    expect(detailCsvFileName(null)).toBe("explorer-folder.csv");
    expect(detailCsvFileName(undefined)).toBe("explorer-folder.csv");
    expect(detailCsvFileName("")).toBe("explorer-folder.csv");
    expect(detailCsvFileName("///")).toBe("explorer-folder.csv");
  });
});

describe("resultCsvFileName (#9667)", () => {
  it("uses a stable explorer-<stem>.csv basename", () => {
    expect(resultCsvFileName("search-results")).toBe(
      "explorer-search-results.csv",
    );
    expect(resultCsvFileName("view-results")).toBe("explorer-view-results.csv");
  });

  it("sanitizes control chars, quotes, separators, and colons in the stem", () => {
    expect(resultCsvFileName("a/b")).toBe("explorer-a_b.csv");
    expect(resultCsvFileName("a\\b")).toBe("explorer-a_b.csv");
    expect(resultCsvFileName('a"b')).toBe("explorer-a_b.csv");
    expect(resultCsvFileName("a:b")).toBe("explorer-a_b.csv");
    expect(resultCsvFileName("a\u0001b")).toBe("explorer-a_b.csv");
    expect(resultCsvFileName("a\u007fb")).toBe("explorer-a_b.csv");
  });

  it("trims and falls back for blank or nullish stems", () => {
    expect(resultCsvFileName("  search-results  ")).toBe(
      "explorer-search-results.csv",
    );
    expect(resultCsvFileName("   ")).toBe("explorer-results.csv");
    expect(resultCsvFileName("")).toBe("explorer-results.csv");
    expect(resultCsvFileName(null)).toBe("explorer-results.csv");
    expect(resultCsvFileName(undefined)).toBe("explorer-results.csv");
  });
});

describe("downloadResultCsv (#9667)", () => {
  it("downloads with the result stem filename", () => {
    let clicked: HTMLAnchorElement | null = null;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked = this;
      });
    const createObjectURL = vi.fn(() => "blob:result-csv");
    const realUrl = globalThis.URL;
    vi.stubGlobal("URL", {
      createObjectURL,
      revokeObjectURL: vi.fn(),
    });
    try {
      downloadResultCsv("Title\r\nHome\r\n", "search-results");
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const anchor = clicked as unknown as HTMLAnchorElement;
      expect(anchor.getAttribute("download")).toBe(
        "explorer-search-results.csv",
      );
      expect(anchor.getAttribute("href")).toBe("blob:result-csv");
    } finally {
      vi.stubGlobal("URL", realUrl);
      clickSpy.mockRestore();
    }
  });
});

describe("downloadCsvFile", () => {
  it("downloads through an object URL and revokes it after the deferred timeout", () => {
    let clicked: HTMLAnchorElement | null = null;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked = this;
      });
    const createObjectURL = vi.fn(() => "blob:explorer-csv");
    const revokeObjectURL = vi.fn();
    const realUrl = globalThis.URL;
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    vi.useFakeTimers();
    try {
      downloadCsvFile("Name\r\nHome\r\n", "/Sites/Demo");

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg).toBeInstanceOf(Blob);
      expect(blobArg.type).toBe("text/csv;charset=utf-8");
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clicked as unknown as HTMLAnchorElement;
      expect(anchor).not.toBeNull();
      expect(anchor.getAttribute("href")).toBe("blob:explorer-csv");
      expect(anchor.getAttribute("download")).toBe("explorer-Demo.csv");
      expect(anchor.getAttribute("rel")).toBe("noopener");
      expect(anchor.style.display).toBe("none");
      // Removed from the DOM after the click.
      expect(anchor.isConnected).toBe(false);

      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(999);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:explorer-csv");
    } finally {
      vi.useRealTimers();
      vi.stubGlobal("URL", realUrl);
      clickSpy.mockRestore();
    }
  });

  it("falls back to a data URI when object URLs are unavailable", () => {
    let clicked: HTMLAnchorElement | null = null;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked = this;
      });
    const realUrl = globalThis.URL;
    // A URL constructor without createObjectURL simulates older browsers.
    vi.stubGlobal("URL", {});
    try {
      downloadCsvFile("Name\r\nHome\r\n", "/Sites/Demo");
      const anchor = clicked as unknown as HTMLAnchorElement;
      expect(anchor).not.toBeNull();
      expect(anchor.getAttribute("href")).toBe(
        `data:text/csv;charset=utf-8,${encodeURIComponent("Name\r\nHome\r\n")}`,
      );
      expect(anchor.getAttribute("download")).toBe("explorer-Demo.csv");
      expect(anchor.isConnected).toBe(false);
    } finally {
      vi.stubGlobal("URL", realUrl);
      clickSpy.mockRestore();
    }
  });

  it("is a no-op when there is no DOM document", () => {
    const originalDocument = globalThis.document;
    const createElementSpy = vi.spyOn(document, "createElement");
    vi.stubGlobal("document", undefined);
    try {
      expect(() => downloadCsvFile("Name\r\n", "/Sites/Demo")).not.toThrow();
      expect(createElementSpy).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal("document", originalDocument);
      createElementSpy.mockRestore();
    }
  });
});
