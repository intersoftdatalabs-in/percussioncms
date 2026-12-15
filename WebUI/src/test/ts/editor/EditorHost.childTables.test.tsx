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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";

const SCHEMA = [
  { name: "sys_title", label: "Title", control: "sys_EditBox" },
  {
    name: "speaker_name",
    label: "Speaker",
    control: "sys_EditBox",
    fieldSet: "speakers",
  },
  {
    name: "speaker_role",
    label: "Role",
    control: "sys_EditBox",
    fieldSet: "speakers",
  },
];

function storedFields() {
  return {
    contentId: "42",
    contentType: "percChoice",
    name: "Intro",
    checkoutUser: "admin",
    fields: [{ name: "sys_title", value: "Intro" }],
    childTables: [
      {
        name: "speakers",
        displayName: "Speakers",
        rows: [
          {
            rowId: 7,
            fields: [
              { name: "speaker_name", value: "Ada" },
              { name: "speaker_role", value: "Keynote" },
            ],
          },
        ],
      },
    ],
  };
}

function renderChildHost({
  mode = "edit",
  stored,
  saved,
  schema = SCHEMA,
  loads,
  saves,
}: {
  mode?: string;
  stored?: unknown;
  saved?: unknown;
  schema?: typeof SCHEMA;
  loads?: unknown[];
  saves?: ({ resolve?: unknown } | { reject: unknown })[];
}) {
  const checkout = vi.fn().mockResolvedValue(undefined);
  const baseStored = stored ?? storedFields();
  let loadIndex = 0;
  const loadFields = vi.fn(async () => {
    if (loads && loadIndex < loads.length) {
      return loads[loadIndex++];
    }
    return baseStored;
  });
  let saveIndex = 0;
  const saveFields = vi.fn(async (_itemId: unknown, payload: unknown) => {
    if (saves && saveIndex < saves.length) {
      const step = saves[saveIndex++];
      if ("reject" in step) {
        throw step.reject;
      }
      return step.resolve ?? payload;
    }
    return saved ?? baseStored;
  });
  const loadType = vi
    .fn()
    .mockResolvedValue({ fields: schema, childFieldSets: ["speakers"] });
  render(
    <MemoryRouter initialEntries={[`/editor?contentId=42&mode=${mode}`]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={checkout}
              loadFields={loadFields}
              saveFields={saveFields}
              loadType={loadType}
              loadKeywords={async () => []}
              loadCommunities={async () => []}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { checkout, loadFields, saveFields, loadType };
}

describe("EditorHost child tables (#8202)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders stored child rows from the schema columns", async () => {
    renderChildHost({});
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    await screen.findByTestId("editor-child-table-speakers");
    const name = screen.getByTestId(
      "editor-field-child:speakers:0:speaker_name",
    );
    expect((name as HTMLInputElement).value).toBe("Ada");
    // Schema-only columns render even without stored cells.
    expect(
      screen.getByTestId("editor-field-child:speakers:0:speaker_role"),
    ).toBeTruthy();
    expect(screen.getByTestId("editor-child-add-speakers")).toBeTruthy();
  });

  it("edits a cell and submits child tables on save", async () => {
    const { saveFields } = renderChildHost({});
    await screen.findByTestId("editor-child-table-speakers");
    expect(screen.queryByTestId("editor-revert")).toBeNull();
    fireEvent.change(
      screen.getByTestId("editor-field-child:speakers:0:speaker_name"),
      { target: { value: "Ada L" } },
    );
    // A child-only edit arms the unsaved-changes guard and revert.
    expect(screen.getByTestId("editor-revert")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const payload = saveFields.mock.calls[0][1] as {
      childTables?: {
        name: string;
        rows: { rowId?: number; fields: { name: string; value: string }[] }[];
      }[];
    };
    expect(payload.childTables).toHaveLength(1);
    expect(payload.childTables?.[0].name).toBe("speakers");
    expect(payload.childTables?.[0].rows[0].rowId).toBe(7);
    expect(
      payload.childTables?.[0].rows[0].fields.find(
        (cell) => cell.name === "speaker_name",
      )?.value,
    ).toBe("Ada L");
  });

  it("adds, reorders, and removes rows", async () => {
    renderChildHost({});
    await screen.findByTestId("editor-child-table-speakers");
    fireEvent.click(screen.getByTestId("editor-child-add-speakers"));
    // The new row renders after the stored row.
    await screen.findByTestId("editor-field-child:speakers:1:speaker_name");
    fireEvent.change(
      screen.getByTestId("editor-field-child:speakers:1:speaker_name"),
      { target: { value: "Grace" } },
    );
    // Move the new row above the stored row.
    fireEvent.click(screen.getByTestId("editor-child-up-speakers-1"));
    expect(
      (screen.getByTestId("editor-field-child:speakers:0:speaker_name") as HTMLInputElement)
        .value,
    ).toBe("Grace");
    expect(
      (screen.getByTestId("editor-field-child:speakers:1:speaker_name") as HTMLInputElement)
        .value,
    ).toBe("Ada");
    // Remove the moved (first) row; the stored row keeps its values.
    fireEvent.click(screen.getByTestId("editor-child-remove-speakers-0"));
    expect(
      (screen.getByTestId("editor-field-child:speakers:0:speaker_name") as HTMLInputElement)
        .value,
    ).toBe("Ada");
    expect(
      screen.queryByTestId("editor-field-child:speakers:1:speaker_name"),
    ).toBeNull();
  });

  it("blocks save on a child NUL cell with an inline error", async () => {
    const { saveFields } = renderChildHost({});
    await screen.findByTestId("editor-child-table-speakers");
    // Two rows so the errored row can move.
    fireEvent.click(screen.getByTestId("editor-child-add-speakers"));
    fireEvent.change(
      screen.getByTestId("editor-field-child:speakers:0:speaker_name"),
      { target: { value: "bad\0cell" } },
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await screen.findByTestId("editor-field-error-summary");
    expect(saveFields).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(
        "editor-field-error-child:speakers:0:speaker_name",
      ),
    ).toBeTruthy();
  });

  it("adds the first row to a schema-only child set", async () => {
    const { saveFields } = renderChildHost({
      stored: {
        contentId: "42",
        contentType: "percChoice",
        name: "Intro",
        checkoutUser: "admin",
        fields: [{ name: "sys_title", value: "Intro" }],
      },
    });
    await screen.findByTestId("editor-child-table-speakers");
    // No stored rows: the grid still offers Add from the schema set.
    expect(
      screen.queryByTestId("editor-field-child:speakers:0:speaker_name"),
    ).toBeNull();
    fireEvent.click(screen.getByTestId("editor-child-add-speakers"));
    const name = await screen.findByTestId(
      "editor-field-child:speakers:0:speaker_name",
    );
    fireEvent.change(name, { target: { value: "Hopper" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const payload = saveFields.mock.calls[0][1] as {
      childTables?: { name: string; rows: { rowId?: number }[] }[];
    };
    expect(payload.childTables).toHaveLength(1);
    expect(payload.childTables?.[0].rows).toHaveLength(1);
    expect(payload.childTables?.[0].rows[0].rowId).toBeUndefined();
  });

  it("keeps schema-injected child columns out of the scalar form", async () => {
    const { saveFields } = renderChildHost({
      schema: [
        ...SCHEMA,
        {
          name: "start_date",
          label: "Start",
          control: "sys_Calendar",
          fieldSet: "speakers",
          required: true,
        },
      ],
      stored: {
        contentId: "42",
        contentType: "percChoice",
        name: "Intro",
        checkoutUser: "admin",
        fields: [{ name: "sys_title", value: "Intro" }],
        childTables: [],
      },
    });
    await screen.findByTestId("editor-child-table-speakers");
    // A required schema-injected child column (date) renders only in the
    // grid, never as a scalar row, so it cannot block save.
    expect(screen.queryByTestId("editor-field-start_date")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-child-add-speakers"));
    expect(
      screen.getByTestId("editor-field-child:speakers:0:start_date"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
  });

  it("renders nested simple-child fields as scalar rows, never as grids", async () => {
    renderChildHost({
      schema: [
        ...SCHEMA,
        {
          name: "nickname",
          label: "Nickname",
          control: "sys_EditBox",
          fieldSet: "simple_group",
        },
      ],
      stored: {
        contentId: "42",
        contentType: "percChoice",
        name: "Intro",
        checkoutUser: "admin",
        fields: [
          { name: "sys_title", value: "Intro" },
          { name: "nickname", value: "Hopper" },
        ],
        childTables: [
          {
            name: "speakers",
            displayName: "Speakers",
            rows: [
              {
                rowId: 7,
                fields: [{ name: "speaker_name", value: "Ada" }],
              },
            ],
          },
        ],
      },
    });
    await screen.findByTestId("editor-child-table-speakers");
    // A fieldSet that is not a complex child set (absent from
    // childFieldSets) never renders a grid (#8202).
    expect(screen.queryByTestId("editor-child-table-simple_group")).toBeNull();
    // The nested simple-child field keeps its scalar row with the stored
    // value instead of being stripped from the scalar schema.
    const nickname = screen.getByTestId("editor-field-nickname");
    expect((nickname as HTMLInputElement).value).toBe("Hopper");
  });

  it("retries a 409 with the refreshed child grid when the grid is untouched", async () => {
    const initial = storedFields();
    const refreshed = {
      contentId: "42",
      contentType: "percChoice",
      name: "Intro",
      checkoutUser: "other",
      revision: 2,
      fields: [{ name: "sys_title", value: "Intro Theirs" }],
      childTables: [
        {
          name: "speakers",
          displayName: "Speakers",
          rows: [
            {
              rowId: 7,
              fields: [
                { name: "speaker_name", value: "Ada" },
                { name: "speaker_role", value: "Keynote" },
              ],
            },
            {
              rowId: 8,
              fields: [
                { name: "speaker_name", value: "Bea" },
                { name: "speaker_role", value: "Guest" },
              ],
            },
          ],
        },
      ],
    };
    const { saveFields } = renderChildHost({
      stored: initial,
      loads: [initial, refreshed],
      saves: [
        { reject: { status: 409, statusText: "Conflict", body: null } },
        {},
      ],
    });
    await screen.findByTestId("editor-child-table-speakers");
    // The author edits only the scalar title; the child grid is untouched.
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Intro Mine" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await screen.findByTestId("editor-retry-stale-save");
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(2);
    });
    const retry = saveFields.mock.calls[1][1] as {
      fields: { name: string; value: string }[];
      childTables?: {
        name: string;
        rows: { rowId?: number; fields: { name: string; value: string }[] }[];
      }[];
    };
    // The scalar edit wins over the refreshed server value.
    expect(
      retry.fields.find((field) => field.name === "sys_title")?.value,
    ).toBe("Intro Mine");
    // The untouched grid retries from the refreshed server rows, so the
    // other author's row survives instead of being deleted (#8202).
    expect(retry.childTables).toHaveLength(1);
    expect(retry.childTables?.[0].rows.map((row) => row.rowId)).toEqual([
      7, 8,
    ]);
  });

  it("clears table errors when a row moves", async () => {
    const { saveFields } = renderChildHost({});
    await screen.findByTestId("editor-child-table-speakers");
    // Two rows so the errored row can move.
    fireEvent.click(screen.getByTestId("editor-child-add-speakers"));
    fireEvent.change(
      screen.getByTestId("editor-field-child:speakers:0:speaker_name"),
      { target: { value: "bad\0cell" } },
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await screen.findByTestId("editor-field-error-summary");
    expect(saveFields).not.toHaveBeenCalled();
    // Moving the errored row drops the stale index-keyed error.
    fireEvent.click(screen.getByTestId("editor-child-down-speakers-0"));
    expect(
      screen.queryByTestId(
        "editor-field-error-child:speakers:0:speaker_name",
      ),
    ).toBeNull();
    expect(
      screen.queryByTestId("editor-field-error-summary"),
    ).toBeNull();
  });

  it("hides row operations in view mode", async () => {
    renderChildHost({ mode: "view" });
    await screen.findByTestId("editor-child-table-speakers");
    expect(screen.queryByTestId("editor-child-add-speakers")).toBeNull();
    const name = screen.getByTestId(
      "editor-field-child:speakers:0:speaker_name",
    );
    expect((name as HTMLInputElement).readOnly).toBe(true);
  });
});
