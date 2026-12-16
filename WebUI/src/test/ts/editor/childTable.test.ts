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
  buildChildTableModels,
  buildChildTableRenderModels,
  childCellKey,
  childCellValueForKey,
  childDraftFromPayload,
  childDraftIsDirty,
  childReviewDrawerEntries,
  childTablesForEditorSave,
  collectChildTableNulFieldErrors,
  collectRequiredChildFieldErrors,
  isChildReviewEntry,
  maxLocalChildRowCounter,
  parseChildTableDrafts,
  revertChildTableReviewEntry,
  type ChildTableDraft,
} from "../../../main/ts/editor/childTable";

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
  {
    name: "seats",
    label: "Seats",
    control: "sys_Number",
    dataType: "integer",
    fieldSet: "speakers",
  },
];

const STORED = [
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
      { rowId: 9, fields: [{ name: "speaker_name", value: "Grace" }] },
    ],
  },
];

describe("childTable models (#8202)", () => {
  it("joins stored rows with schema columns in set order", () => {
    const [model] = buildChildTableModels(STORED, SCHEMA, ["speakers"]);
    expect(model.name).toBe("speakers");
    expect(model.displayName).toBe("Speakers");
    expect(model.columns.map((column) => column.name)).toEqual([
      "speaker_name",
      "speaker_role",
      "seats",
    ]);
    expect(model.rows).toHaveLength(2);
    expect(model.rows[0].key).toBe("row:7");
    expect(model.rows[0].cells).toEqual({
      speaker_name: "Ada",
      speaker_role: "Keynote",
    });
    expect(model.rows[1].cells).toEqual({ speaker_name: "Grace" });
  });

  it("renders schema-known sets without stored rows so authors can add", () => {
    const [model] = buildChildTableModels([], SCHEMA, ["speakers"]);
    expect(model.name).toBe("speakers");
    expect(model.rows).toEqual([]);
    expect(model.columns).toHaveLength(3);
  });

  it("renders stored-only sets with text columns", () => {
    const [model] = buildChildTableModels(STORED, [], []);
    expect(model.columns.map((column) => column.name)).toEqual([
      "speaker_name",
      "speaker_role",
    ]);
    expect(model.columns[0].kind).toBe("text");
  });

  it("keeps draft keys stable across render passes", () => {
    const draft = childDraftFromPayload(STORED);
    const first = buildChildTableRenderModels(draft, SCHEMA, ["speakers"]);
    const second = buildChildTableRenderModels(draft, SCHEMA, ["speakers"]);
    expect(first[0].rows.map((row) => row.key)).toEqual(
      second[0].rows.map((row) => row.key),
    );
    expect(first[0].rows[0].key).toBe("row:7");
    expect(first[0].rows[1].key).toBe("row:9");
  });

  it("serializes the save payload with catalog data types", () => {
    const models = buildChildTableModels(STORED, SCHEMA, ["speakers"]);
    const [table] = childTablesForEditorSave(models);
    expect(table.name).toBe("speakers");
    expect(table.rows[0].rowId).toBe(7);
    const byName = Object.fromEntries(
      table.rows[0].fields.map((cell) => [cell.name, cell]),
    );
    expect(byName.speaker_name.value).toBe("Ada");
    expect(byName.speaker_name.dataType).toBeUndefined();
    expect(byName.seats.dataType).toBe("integer");
    expect("rowId" in table.rows[0]).toBe(true);
  });

  it("names NUL cells by table, one-based row, and field", () => {
    const models = buildChildTableModels(STORED, SCHEMA, ["speakers"]);
    models[0].rows[1].cells.speaker_name = "bad\0cell";
    const errors = collectChildTableNulFieldErrors(models, "No NUL.");
    expect(errors).toEqual({
      [childCellKey("speakers", 1, "speaker_name")]:
        "No NUL. (Speakers row 2, Speaker)",
    });
  });

  it("ignores blank payloads", () => {
    expect(childDraftFromPayload(undefined)).toEqual([]);
    expect(buildChildTableModels(undefined, SCHEMA, ["speakers"])).toHaveLength(1);
    expect(collectChildTableNulFieldErrors([], "No NUL.")).toEqual({});
    // A stored payload that omits a table reads clean against a draft
    // that holds only inert empty new rows for that table.
    const inertOnly: ChildTableDraft[] = [
      {
        name: "speakers",
        displayName: "Speakers",
        rows: [{ key: "new:speakers:0", rowId: 0, cells: {} }],
      },
    ];
    expect(childDraftIsDirty([], inertOnly)).toBe(false);
    expect(childDraftIsDirty(undefined, inertOnly)).toBe(false);
  });

  it("tracks draft dirtiness for the unsaved-changes guard", () => {
    const draft = childDraftFromPayload(STORED);
    expect(childDraftIsDirty(STORED, draft)).toBe(false);
    expect(childDraftIsDirty(undefined, undefined)).toBe(false);
    // A cell edit dirties.
    draft[0].rows[0].cells.speaker_name = "Ada L";
    expect(childDraftIsDirty(STORED, draft)).toBe(true);
    // Restoring the value cleans.
    draft[0].rows[0].cells.speaker_name = "Ada";
    expect(childDraftIsDirty(STORED, draft)).toBe(false);
    // Reordering dirties.
    draft[0].rows.reverse();
    expect(childDraftIsDirty(STORED, draft)).toBe(true);
    // An empty new row reads clean; a filled one does not.
    const withEmpty = childDraftFromPayload(STORED);
    withEmpty[0].rows.push({ key: "new:speakers:9", rowId: 0, cells: {} });
    expect(childDraftIsDirty(STORED, withEmpty)).toBe(false);
    withEmpty[0].rows[2].cells.speaker_name = "Hopper";
    expect(childDraftIsDirty(STORED, withEmpty)).toBe(true);
    // A dropped row dirties.
    const dropped = childDraftFromPayload(STORED);
    dropped[0].rows.pop();
    expect(childDraftIsDirty(STORED, dropped)).toBe(true);
  });

  it("ignores nested simple-child fieldSets when naming tables", () => {
    // Nested simple-child fields carry a non-empty fieldSet but are scalar
    // fields, not complex child sets (#8202): only childFieldSets and the
    // draft name grids. The schema is still consulted for columns.
    const schemaWithSimple = [
      ...SCHEMA,
      {
        name: "nickname",
        label: "Nickname",
        control: "sys_EditBox",
        fieldSet: "simple_group",
      },
    ];
    const models = buildChildTableModels(STORED, schemaWithSimple, ["speakers"]);
    expect(models.map((model) => model.name)).toEqual(["speakers"]);
    const draft = childDraftFromPayload(STORED);
    const renderModels = buildChildTableRenderModels(draft, schemaWithSimple, [
      "speakers",
    ]);
    expect(renderModels.map((model) => model.name)).toEqual(["speakers"]);
  });
});

describe("childTable companions (#8300)", () => {
  const REQUIRED_SCHEMA = [
    {
      name: "speaker_name",
      label: "Speaker",
      control: "sys_EditBox",
      fieldSet: "speakers",
      required: true,
    },
    {
      name: "speaker_role",
      label: "Role",
      control: "sys_EditBox",
      fieldSet: "speakers",
    },
  ];

  it("blocks save on blank required child cells but exempts inert new rows", () => {
    const draft = childDraftFromPayload([
      {
        name: "speakers",
        displayName: "Speakers",
        rows: [
          { rowId: 7, fields: [{ name: "speaker_name", value: "Ada" }] },
          { rowId: 9, fields: [{ name: "speaker_name", value: " " }] },
        ],
      },
    ]);
    draft[0].rows.push({
      key: "new:speakers:3",
      rowId: 0,
      cells: {},
    });
    const models = buildChildTableRenderModels(
      draft,
      REQUIRED_SCHEMA,
      ["speakers"],
    );
    const errors = collectRequiredChildFieldErrors(models, "Required.");
    expect(errors).toEqual({
      [childCellKey("speakers", 1, "speaker_name")]: "Required.",
    });
  });

  it("parses persisted drafts and drops malformed entries", () => {
    const parsed = parseChildTableDrafts([
      {
        name: "speakers",
        displayName: "Speakers",
        rows: [
          {
            key: "row:7",
            rowId: 7,
            cells: { speaker_name: "Ada", speaker_role: null },
          },
          { rowId: "bad", cells: { speaker_name: 42 } },
        ],
      },
      { name: "  ", rows: [] },
      null,
    ]);
    expect(parsed).toEqual([
      {
        name: "speakers",
        displayName: "Speakers",
        rows: [
          {
            key: "row:7",
            rowId: 7,
            cells: { speaker_name: "Ada", speaker_role: "" },
          },
          {
            key: "new:speakers:1",
            rowId: 0,
            cells: { speaker_name: "42" },
          },
        ],
      },
    ]);
    expect(parseChildTableDrafts("nope")).toEqual([]);
  });

  it("lists edited cells, added rows, and deleted rows with table/row labels", () => {
    const draft = childDraftFromPayload(STORED);
    draft[0].rows[0].cells.speaker_role = "Opening";
    draft[0].rows.splice(1, 1);
    draft[0].rows.push({
      key: "new:speakers:local:1",
      rowId: 0,
      cells: { speaker_name: "Hopper" },
    });
    draft[0].rows.push({
      key: "new:speakers:local:2",
      rowId: 0,
      cells: {},
    });
    const entries = childReviewDrawerEntries(
      STORED,
      draft,
      SCHEMA,
      ["speakers"],
      { newRowLabel: "(new row)", removedLabel: "(removed)" },
    );
    expect(entries).toHaveLength(3);
    expect(entries[0]).toMatchObject({
      label: "Speakers row 1: Role",
      binary: false,
      oldValue: "Keynote",
      newValue: "Opening",
    });
    expect(isChildReviewEntry(entries[0].name)).toBe(true);
    expect(entries[1]).toMatchObject({
      label: "Speakers row 2: (new row)",
      oldValue: "",
      newValue: "Speaker: Hopper",
    });
    expect(entries[2]).toMatchObject({
      label: "Speakers row 2",
      oldValue: "Speaker: Grace",
      newValue: "(removed)",
    });
    // Unchanged payloads produce no child review noise.
    expect(
      childReviewDrawerEntries(
        STORED,
        childDraftFromPayload(STORED),
        SCHEMA,
        ["speakers"],
      ),
    ).toEqual([]);
  });

  it("reverts a cell edit, an added row, and a deleted row client-side", () => {
    const draft = childDraftFromPayload(STORED);
    draft[0].rows[0].cells.speaker_name = "Ada L";
    draft[0].rows.splice(1, 1);
    draft[0].rows.push({
      key: "new:speakers:local:1",
      rowId: 0,
      cells: { speaker_name: "Hopper" },
    });
    const entries = childReviewDrawerEntries(STORED, draft, SCHEMA, ["speakers"]);
    const editName = entries.find((entry) =>
      entry.name.includes(":edit:"),
    )?.name as string;
    const addName = entries.find((entry) =>
      entry.name.includes(":add:"),
    )?.name as string;
    const removeName = entries.find((entry) =>
      entry.name.includes(":remove:"),
    )?.name as string;

    const afterEdit = revertChildTableReviewEntry(STORED, draft, editName);
    expect(afterEdit?.tableName).toBe("speakers");
    expect(afterEdit?.draft[0].rows[0].cells.speaker_name).toBe("Ada");

    const afterAdd = revertChildTableReviewEntry(STORED, draft, addName);
    expect(
      afterAdd?.draft[0].rows.some((row) => row.key === "new:speakers:local:1"),
    ).toBe(false);

    const afterRemove = revertChildTableReviewEntry(STORED, draft, removeName);
    expect(afterRemove?.draft[0].rows.map((row) => row.rowId)).toEqual([7, 9, 0]);
    expect(afterRemove?.draft[0].rows[1].cells.speaker_name).toBe("Grace");
    expect(afterRemove?.draft[0].rows[2].cells.speaker_name).toBe("Hopper");

    // No-op entries return null without touching state.
    expect(revertChildTableReviewEntry(STORED, draft, "sys_title")).toBeNull();
    expect(
      revertChildTableReviewEntry(STORED, draft, "child-review:remove:speakers:999"),
    ).toBeNull();
  });

  it("reads a child cell value by its error key and rejects malformed keys", () => {
    const draft = childDraftFromPayload(STORED);
    draft[0].rows[0].cells.speaker_name = "Ada L";
    expect(
      childCellValueForKey(draft, childCellKey("speakers", 0, "speaker_name")),
    ).toBe("Ada L");
    expect(childCellValueForKey(draft, "sys_title")).toBeUndefined();
    expect(
      childCellValueForKey(draft, childCellKey("speakers", 9, "speaker_name")),
    ).toBeUndefined();
    expect(childCellValueForKey(draft, "child:speakers:x:speaker_name")).toBeUndefined();
  });

  it("finds the highest restored local row counter and ignores server keys", () => {
    expect(maxLocalChildRowCounter(undefined)).toBe(0);
    expect(
      maxLocalChildRowCounter([
        {
          name: "speakers",
          displayName: "Speakers",
          rows: [
            { key: "row:7", rowId: 7, cells: {} },
            { key: "new:speakers:local:2", rowId: 0, cells: {} },
            { key: "new:speakers:local:11", rowId: 0, cells: {} },
            { key: "new:speakers:1", rowId: 0, cells: {} },
            { key: "new:speakers:local:x", rowId: 0, cells: {} },
          ],
        },
      ]),
    ).toBe(11);
  });
});
