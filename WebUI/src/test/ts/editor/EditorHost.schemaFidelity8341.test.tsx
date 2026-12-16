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

/**
 * CD-05 schema fidelity and field rules in the React Content Editor
 * (#8341, parent #4530): taxonomy checkbox tree, storageSize, showInPreview,
 * showClearBinary, and visibility / read-only rules.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ContentTypeFieldRuleExpressions } from "../../../main/ts/api/developer/contentTypeFieldRules";
import type { CategoryNode } from "../../../main/ts/workflowAdmin/category/CategoriesSection";

vi.mock("../../../main/ts/api/contentExplorer/pathApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../main/ts/api/contentExplorer/pathApi")>()),
  findChildren: vi.fn(async () => []),
}));
vi.mock("../../../main/ts/api/contentExplorer/searchApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../main/ts/api/contentExplorer/searchApi")>()),
  searchExtended: vi.fn(async () => ({ results: [], totalResults: 0 })),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

function host(
  initialEntry: string,
  overrides: Partial<React.ComponentProps<typeof EditorHost>> = {},
) {
  return (
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/editor" element={<EditorHost {...overrides} />} />
      </Routes>
    </MemoryRouter>
  );
}

const EDIT_URL = "/editor?contentId=42&mode=edit";
const VIEW_URL = "/editor?contentId=42&mode=view";

const checkout = () => vi.fn().mockResolvedValue(undefined);

const categoryTree: CategoryNode[] = [
  {
    id: "cat1",
    title: "News",
    selectable: true,
    childNodes: [{ id: "cat2", title: "Sports", selectable: true, childNodes: [] }],
  },
];

async function baseFields() {
  return {
    contentId: "42",
    contentType: "percArticle",
    name: "Article",
    checkoutUser: "admin",
    fields: [
      { name: "sys_title", value: "Article" },
      { name: "categories", value: "cat1" },
      { name: "body", value: "abc" },
      { name: "secret", value: "s3" },
      { name: "status", value: "draft" },
      { name: "attachment", value: "" },
    ],
  };
}

const loadType = async () => ({
  fields: [
    { name: "sys_title", label: "Title", control: "sys_EditBox", sequence: 1 },
    { name: "categories", label: "Categories", control: "sys_CheckBoxTree", sequence: 2 },
    { name: "body", label: "Body", control: "sys_TextArea", storageSize: "5", sequence: 3 },
    { name: "secret", label: "Secret", control: "sys_EditBox", sequence: 4 },
    { name: "status", label: "Status", control: "sys_EditBox", sequence: 5 },
    { name: "attachment", label: "Attachment", control: "sys_File", sequence: 6 },
  ],
});

function rulesFor(
  map: Record<string, ContentTypeFieldRuleExpressions>,
): (contentType: string, fieldName: string) => Promise<ContentTypeFieldRuleExpressions> {
  return async (_contentType, fieldName) => map[fieldName] ?? {};
}

describe("EditorHost schema fidelity and field rules (#8341)", () => {
  it("renders the taxonomy checkbox tree and saves the selected ids", async () => {
    const saveFields = vi.fn(async () => baseFields());
    render(
      host(EDIT_URL, {
        loadFields: baseFields,
        loadType,
        saveFields,
        checkout: checkout(),
        loadCategoryTree: async () => categoryTree,
        loadFieldRules: rulesFor({}),
      }),
    );
    await screen.findByTestId("editor-field-categories");
    const sports = await screen.findByTestId("editor-checkboxtree-categories-cat2");
    fireEvent.click(sports);
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0][1] as {
      fields: Array<{ name: string; value: string }>;
    };
    // Tree order: the parent id stays first, the newly checked child follows.
    expect(saved.fields).toEqual(
      expect.arrayContaining([{ name: "categories", value: "cat1;cat2" }]),
    );
  });

  it("enforces storageSize with a max length and character counter", async () => {
    render(
      host(EDIT_URL, {
        loadFields: baseFields,
        loadType,
        saveFields: vi.fn(),
        checkout: checkout(),
        loadFieldRules: rulesFor({}),
      }),
    );
    const body = (await screen.findByTestId("editor-field-body")) as HTMLTextAreaElement;
    expect(body.maxLength).toBe(5);
    expect(screen.getByTestId("editor-field-counter-body").textContent).toContain("3/5");
    fireEvent.change(body, { target: { value: "abcdef" } });
    expect(screen.getByTestId("editor-field-counter-body").textContent).toContain("6/5");
    expect(
      screen.getByTestId("editor-field-counter-body").getAttribute("data-over-limit"),
    ).toBe("true");
  });

  it("hides showInPreview=false rows only in view mode", async () => {
    const previewOff = async () => ({
      ...(await baseFields()),
    });
    const loadTypePreviewOff = async () => ({
      fields: [
        ...(await loadType()).fields.map((field) =>
          field.name === "body" ? { ...field, showInPreview: false } : field,
        ),
      ],
    });
    const { unmount } = render(
      host(VIEW_URL, {
        loadFields: previewOff,
        loadType: loadTypePreviewOff,
        saveFields: vi.fn(),
        checkout: checkout(),
        loadFieldRules: rulesFor({}),
      }),
    );
    await screen.findByTestId("editor-field-sys_title");
    expect(screen.queryByTestId("editor-field-row-body")).toBeNull();
    unmount();
    render(
      host(EDIT_URL, {
        loadFields: previewOff,
        loadType: loadTypePreviewOff,
        saveFields: vi.fn(),
        checkout: checkout(),
        loadFieldRules: rulesFor({}),
      }),
    );
    expect(await screen.findByTestId("editor-field-row-body")).not.toBeNull();
  });

  it("honors showClearBinary=false on a present binary", async () => {
    const loadBinaryMeta = vi.fn(async (itemId: string, field: string) => ({
      contentId: itemId,
      field,
      filename: "stored.txt",
      contentType: "text/plain",
      present: true,
    }));
    const { unmount } = render(
      host(EDIT_URL, {
        loadFields: baseFields,
        loadType,
        saveFields: vi.fn(),
        checkout: checkout(),
        loadBinaryMeta,
        loadFieldRules: rulesFor({}),
      }),
    );
    expect(await screen.findByTestId("editor-file-clear-attachment")).not.toBeNull();
    unmount();
    const loadTypeNoClear = async () => ({
      fields: (await loadType()).fields.map((field) =>
        field.name === "attachment" ? { ...field, showClearBinary: false } : field,
      ),
    });
    render(
      host(EDIT_URL, {
        loadFields: baseFields,
        loadType: loadTypeNoClear,
        saveFields: vi.fn(),
        checkout: checkout(),
        loadBinaryMeta,
        loadFieldRules: rulesFor({}),
      }),
    );
    await screen.findByTestId("editor-field-attachment");
    await waitFor(() => {
      expect(loadBinaryMeta).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("editor-file-clear-attachment")).toBeNull();
  });

  it("applies visibility and read-only rules and still round-trips hidden values", async () => {
    const saveFields = vi.fn(async () => baseFields());
    render(
      host(EDIT_URL, {
        loadFields: baseFields,
        loadType,
        saveFields,
        checkout: checkout(),
        loadFieldRules: rulesFor({
          secret: {
            visibility: [
              {
                type: "conditional",
                conditionals: [{ variable: "status", operator: "=", value: "published" }],
              },
            ],
          },
          sys_title: {
            readOnlyRules: [
              {
                type: "conditional",
                conditionals: [{ variable: "status", operator: "=", value: "draft" }],
              },
            ],
          },
        }),
      }),
    );
    const title = (await screen.findByTestId("editor-field-sys_title")) as HTMLInputElement;
    await waitFor(() => {
      expect(title.readOnly).toBe(true);
    });
    // Visibility rule does not match (status=draft), so the row hides but its
    // stored value stays in the form.
    const secret = await screen.findByTestId("editor-field-secret");
    expect(secret.getAttribute("data-editor-kind")).toBe("rule-hidden");
    expect((secret as HTMLInputElement).value).toBe("s3");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0][1] as {
      fields: Array<{ name: string; value: string }>;
    };
    expect(saved.fields).toEqual(
      expect.arrayContaining([{ name: "secret", value: "s3" }]),
    );
  });
});
