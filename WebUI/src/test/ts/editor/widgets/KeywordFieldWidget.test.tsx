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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get } from "../../../../main/ts/api/client";
import { clearKeywordsCache } from "../../../../main/ts/api/developer/keywordsApi";
import type { KeywordSummary } from "../../../../main/ts/api/developer/types";
import {
  catalogText,
  collectKeywordNulFieldErrors,
  collectKeywordOutsideCatalogErrors,
  keywordChoicesForField,
  keywordContainsNul,
  keywordOutsideCatalogMessage,
  keywordValueOutsideCatalog,
  KeywordFieldWidget,
  type KeywordOption,
} from "../../../../main/ts/editor/widgets/KeywordFieldWidget";

vi.mock("../../../../main/ts/api/client", () => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

const getMock = get as unknown as ReturnType<typeof vi.fn>;

const catalog: KeywordSummary[] = [
  {
    value: "keywords",
    label: "Keywords",
    choices: [
      { value: "news", label: "News" },
      { value: "events", label: "Events" },
    ],
  },
];

describe("catalogText", () => {
  it("stringifies numbers and nested objects", () => {
    expect(catalogText(42)).toBe("42");
    expect(catalogText({ value: 7 })).toBe("7");
    expect(catalogText({ label: "Keywords" })).toBe("Keywords");
    expect(catalogText(null)).toBe("");
  });
});

describe("keywordValueOutsideCatalog", () => {
  const choices = [
    { value: "news", label: "News" },
    { value: "events", label: "Events" },
  ];

  it("allows an empty clear and a loaded catalog choice", () => {
    expect(keywordValueOutsideCatalog("", choices)).toBe(false);
    expect(keywordValueOutsideCatalog("  ", choices)).toBe(false);
    expect(keywordValueOutsideCatalog("events", choices)).toBe(false);
    expect(keywordValueOutsideCatalog("news", undefined)).toBe(false);
  });

  it("rejects a non-empty value that is not a loaded choice", () => {
    expect(keywordValueOutsideCatalog("legacy", choices)).toBe(true);
    const errors = collectKeywordOutsideCatalogErrors(
      [
        { name: "keywords", kind: "keyword", label: "Keywords", value: "legacy" },
        { name: "sys_title", kind: "text", label: "Title", value: "Home" },
      ],
      { keywords: choices },
      keywordOutsideCatalogMessage,
    );
    expect(errors.keywords).toMatch(/Keywords/);
    expect(errors.sys_title).toBeUndefined();
    expect(
      collectKeywordOutsideCatalogErrors(
        [{ name: "keywords", kind: "keyword", label: "Keywords", value: "events" }],
        { keywords: choices },
        keywordOutsideCatalogMessage,
      ),
    ).toEqual({});
  });
});

describe("keywordContainsNul", () => {
  it("accepts a catalog choice and an empty clear, and rejects an embedded NUL", () => {
    expect(keywordContainsNul("news")).toBe(false);
    expect(keywordContainsNul("events")).toBe(false);
    expect(keywordContainsNul("")).toBe(false);
    expect(keywordContainsNul("news\u0000")).toBe(true);
    expect(keywordContainsNul("\u0000")).toBe(true);
  });
});

describe("collectKeywordNulFieldErrors", () => {
  it("flags only keyword rows and leaves catalog membership for values without a NUL", () => {
    const rows = [
      { name: "keywords", kind: "keyword" as const, value: "news\u0000" },
      { name: "topic", kind: "keyword" as const, value: "events" },
      { name: "title", kind: "text" as const, value: "z\u0000" },
      { name: "legacy", kind: "keyword" as const, value: "legacy" },
    ];
    expect(collectKeywordNulFieldErrors(rows, "cannot save")).toEqual({
      keywords: "cannot save",
    });
    expect(
      collectKeywordOutsideCatalogErrors(
        rows.map((row) => ({ ...row, label: row.name })),
        {
          keywords: [{ value: "news", label: "News" }],
          topic: [{ value: "events", label: "Events" }],
          legacy: [{ value: "news", label: "News" }],
        },
        keywordOutsideCatalogMessage,
      ).legacy,
    ).toMatch(/legacy/i);
  });
});

describe("keywordChoicesForField", () => {
  it("prefers the matching keyword set", () => {
    const opts = keywordChoicesForField(catalog, "keywords");
    expect(opts.map((o) => o.value)).toEqual(["news", "events"]);
  });

  it("coerces numeric catalog values without throwing and still matches/dedupes", () => {
    const numeric = [
      {
        value: 42,
        label: "Keywords",
        choices: [
          { value: 1, label: "News" },
          { value: 1, label: "News dup" },
          { value: 2, label: "Events" },
        ],
      },
    ] as unknown as KeywordSummary[];
    expect(() => keywordChoicesForField(numeric, "42")).not.toThrow();
    expect(() => keywordChoicesForField(numeric, "Keywords")).not.toThrow();
    expect(keywordChoicesForField(numeric, "42").map((o) => o.value)).toEqual([
      "1",
      "2",
    ]);
    expect(keywordChoicesForField(numeric, "Keywords").map((o) => o.value)).toEqual(
      ["1", "2"],
    );
  });

  it("coerces object catalog values without throwing and still matches/dedupes", () => {
    const objects = [
      {
        value: { value: "keywords" },
        label: { label: "Keywords" },
        choices: [
          { value: { value: "news" }, label: { label: "News" } },
          { value: { value: "news" }, label: { label: "News dup" } },
          { value: { value: "events" }, label: { label: "Events" } },
        ],
      },
    ] as unknown as KeywordSummary[];
    expect(() => keywordChoicesForField(objects, "keywords")).not.toThrow();
    const opts = keywordChoicesForField(objects, "keywords");
    expect(opts.map((o) => o.value)).toEqual(["news", "events"]);
    expect(opts.map((o) => o.label)).toEqual(["News", "Events"]);
  });
});

describe("KeywordFieldWidget", () => {
  beforeEach(() => {
    clearKeywordsCache();
    getMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("fetches the catalog once for the default loader across re-renders (#7986)", async () => {
    // Two default-loader widgets mount concurrently (one editor field each)
    // while the first GET is still in flight: they must share it and never
    // refetch on re-render. Before the fix the default loader was a new
    // arrow identity per render, so the fetch effect re-ran in a loop.
    let release!: (rows: unknown) => void;
    const gate = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    getMock.mockReturnValue(gate);
    const view = render(
      <>
        <KeywordFieldWidget
          name="keywords-a"
          value=""
          readOnly={false}
          onChange={vi.fn()}
        />
        <KeywordFieldWidget
          name="keywords-b"
          value=""
          readOnly={false}
          onChange={vi.fn()}
        />
      </>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(getMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      release(catalog);
      await gate;
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-keywords-a")).toBeTruthy();
    });
    expect(screen.getAllByText("News").length).toBeGreaterThan(0);
    view.rerender(
      <>
        <KeywordFieldWidget
          name="keywords-a"
          value="news"
          readOnly={false}
          onChange={vi.fn()}
        />
        <KeywordFieldWidget
          name="keywords-b"
          value=""
          readOnly={false}
          onChange={vi.fn()}
        />
      </>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it("does not publish choices when the catalog request fails", async () => {
    const onChoices = vi.fn();
    const started = vi.fn();
    render(
      <KeywordFieldWidget
        name="keywords"
        value="legacy"
        readOnly={false}
        onChange={vi.fn()}
        onChoices={onChoices}
        loadKeywords={async () => {
          started();
          throw new Error("catalog down");
        }}
      />,
    );
    await waitFor(() => {
      expect(started).toHaveBeenCalled();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("editor-field-keywords")).toBeTruthy();
    expect(onChoices).not.toHaveBeenCalled();
  });

  it("publishes catalog choices in the same commit as the options", async () => {
    const onChoices = vi.fn();
    const publishedWhenOptionInserted: boolean[] = [];
    const observer = new MutationObserver(() => {
      if (document.querySelector('option[value="events"]')) {
        publishedWhenOptionInserted.push(onChoices.mock.calls.length > 0);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      render(
        <KeywordFieldWidget
          name="keywords"
          value="legacy"
          readOnly={false}
          onChange={vi.fn()}
          onChoices={onChoices}
          loadKeywords={async () => catalog}
        />,
      );
      await waitFor(() => {
        expect(document.querySelector('option[value="events"]')).toBeTruthy();
        expect(onChoices).toHaveBeenCalled();
      });
    } finally {
      observer.disconnect();
    }
    expect(publishedWhenOptionInserted.length).toBeGreaterThan(0);
    expect(publishedWhenOptionInserted.every(Boolean)).toBe(true);
    expect(onChoices.mock.calls[0][0].map((option: KeywordOption) => option.value)).toEqual([
      "news",
      "events",
    ]);
  });

  it("renders choices and reports the selected value", async () => {
    const onChange = vi.fn();
    render(
      <KeywordFieldWidget
        name="keywords"
        value=""
        readOnly={false}
        onChange={onChange}
        loadKeywords={async () => catalog}
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("News")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-keywords"), {
      target: { value: "events" },
    });
    expect(onChange).toHaveBeenCalledWith("events");
  });

  it("renders a numeric selected value without crashing", async () => {
    const onChange = vi.fn();
    render(
      <KeywordFieldWidget
        name="keywords"
        value={7 as unknown as string}
        readOnly={false}
        onChange={onChange}
        loadKeywords={async () =>
          [
            {
              value: 7,
              label: "Keywords",
              choices: [{ value: 7, label: "Seven" }],
            },
          ] as unknown as typeof catalog
        }
      />,
    );
    await waitFor(() => {
      expect(screen.getByText("Seven")).toBeTruthy();
    });
    const select = screen.getByTestId("editor-field-keywords") as HTMLSelectElement;
    expect(select.value).toBe("7");
  });

  it("clears a chosen keyword locally and hides clear when empty or read-only", async () => {
    const onChange = vi.fn();
    const view = render(
      <KeywordFieldWidget
        name="keywords"
        value="news"
        readOnly={false}
        onChange={onChange}
        loadKeywords={async () => catalog}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-keyword-clear-keywords")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-keyword-clear-keywords"));
    expect(onChange).toHaveBeenCalledWith("");
    view.rerender(
      <KeywordFieldWidget
        name="keywords"
        value=""
        readOnly={false}
        onChange={onChange}
        loadKeywords={async () => catalog}
      />,
    );
    expect(screen.queryByTestId("editor-keyword-clear-keywords")).toBeNull();
    view.rerender(
      <KeywordFieldWidget
        name="keywords"
        value="news"
        readOnly
        onChange={onChange}
        loadKeywords={async () => catalog}
      />,
    );
    expect(screen.queryByTestId("editor-keyword-clear-keywords")).toBeNull();
  });
});
