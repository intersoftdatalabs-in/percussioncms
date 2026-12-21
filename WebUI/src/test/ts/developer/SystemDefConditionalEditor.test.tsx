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

import { fireEvent, render, screen, within } from "@testing-library/react";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  SystemDefConditionalEditor,
  conditionalsEqual,
  conditionalsValid,
  emptyConditionClause,
  emptyConditionalDraft,
  toConditionalDrafts,
  toWireConditionals,
  type SystemDefConditionalDraft,
} from "../../../main/ts/developer/SystemDefConditionalEditor";

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const rowsFixture: SystemDefConditionalDraft[] = [
  {
    href: "/a.css",
    conditions: [
      { variable: "v1", operator: "=", value: "x", booleanOperator: "AND" },
    ],
  },
  {
    href: "/b.css",
    conditions: [
      { variable: "v2", operator: "!=", value: "y", booleanOperator: "OR" },
      { variable: "v3", operator: "=", value: "z", booleanOperator: "AND" },
    ],
  },
];

const hrefValid = (href: string): boolean => href.endsWith(".css");

function EditorHarness({
  initialRows = rowsFixture,
  disabled = false,
  handlerName = "handler",
  onRows,
}: {
  initialRows?: SystemDefConditionalDraft[];
  disabled?: boolean;
  handlerName?: string;
  onRows?: (next: SystemDefConditionalDraft[]) => void;
}): React.ReactElement {
  const [rows, setRows] = useState<SystemDefConditionalDraft[]>(initialRows);
  return (
    <SystemDefConditionalEditor
      prefix="sys"
      handlerIndex={2}
      handlerName={handlerName}
      rows={rows}
      disabled={disabled}
      defaultConditionalHref="/default.css"
      isHrefValid={hrefValid}
      onChange={(next) => {
        setRows(next);
        onRows?.(next);
      }}
    />
  );
}

describe("SystemDefConditionalEditor helpers", () => {
  it("creates empty clause and draft defaults", () => {
    expect(emptyConditionClause()).toEqual({
      variable: "",
      operator: "=",
      value: "",
      booleanOperator: "AND",
    });
    expect(emptyConditionalDraft("/x.css")).toEqual({
      href: "/x.css",
      conditions: [
        { variable: "", operator: "=", value: "", booleanOperator: "AND" },
      ],
    });
  });

  it("converts wire conditionals to normalized drafts", () => {
    expect(toConditionalDrafts(null)).toEqual([]);
    expect(toConditionalDrafts(undefined)).toEqual([]);
    expect(
      toConditionalDrafts([
        {
          href: "/a.css",
          conditions: [
            { variable: "v", operator: "!=", value: "x", booleanOperator: " or " },
            { booleanOperator: "xor" },
          ],
        },
        {},
      ]),
    ).toEqual([
      {
        href: "/a.css",
        conditions: [
          { variable: "v", operator: "!=", value: "x", booleanOperator: "OR" },
          { variable: "", operator: "=", value: "", booleanOperator: "AND" },
        ],
      },
      { href: "", conditions: [] },
    ]);
  });

  it("compares drafts deeply across rows and clauses", () => {
    const a: SystemDefConditionalDraft[] = [
      {
        href: "/a.css",
        conditions: [
          { variable: "v", operator: "=", value: "x", booleanOperator: "AND" },
        ],
      },
    ];
    expect(conditionalsEqual(a, JSON.parse(JSON.stringify(a)))).toBe(true);
    expect(conditionalsEqual([], [])).toBe(true);
    expect(conditionalsEqual(a, [])).toBe(false);
    expect(conditionalsEqual(a, [{ ...a[0], href: "/b.css" }])).toBe(false);
    expect(
      conditionalsEqual(a, [{ href: "/a.css", conditions: [] }]),
    ).toBe(false);
    for (const patch of [
      { variable: "other" },
      { operator: "!=" },
      { value: "y" },
      { booleanOperator: "OR" },
    ]) {
      expect(
        conditionalsEqual(a, [
          {
            href: "/a.css",
            conditions: [{ ...a[0].conditions[0], ...patch }],
          },
        ]),
      ).toBe(false);
    }
  });

  it("validates hrefs, non-empty clause lists, and clause variable/operator", () => {
    expect(conditionalsValid([], hrefValid)).toBe(true);
    expect(conditionalsValid(rowsFixture, hrefValid)).toBe(true);
    expect(
      conditionalsValid([{ href: "/a.txt", conditions: rowsFixture[0].conditions }], hrefValid),
    ).toBe(false);
    expect(conditionalsValid([{ href: "/a.css", conditions: [] }], hrefValid)).toBe(
      false,
    );
    expect(
      conditionalsValid(
        [
          {
            href: "/a.css",
            conditions: [
              { variable: "  ", operator: "=", value: "x", booleanOperator: "AND" },
            ],
          },
        ],
        hrefValid,
      ),
    ).toBe(false);
    expect(
      conditionalsValid(
        [
          {
            href: "/a.css",
            conditions: [
              { variable: "v", operator: " ", value: "x", booleanOperator: "AND" },
            ],
          },
        ],
        hrefValid,
      ),
    ).toBe(false);
  });

  it("serializes wire conditionals with trimmed identifiers and normalized joins", () => {
    expect(
      toWireConditionals([
        {
          href: "  /a.css  ",
          conditions: [
            {
              variable: "  v  ",
              operator: " != ",
              value: "  keep spaces  ",
              booleanOperator: " or ",
            },
            {
              variable: "w",
              operator: "=",
              value: "z",
              booleanOperator: "bogus",
            },
          ],
        },
      ]),
    ).toEqual([
      {
        href: "/a.css",
        conditions: [
          {
            variable: "v",
            operator: "!=",
            value: "  keep spaces  ",
            booleanOperator: "OR",
          },
          {
            variable: "w",
            operator: "=",
            value: "z",
            booleanOperator: "AND",
          },
        ],
      },
    ]);
  });
});

describe("SystemDefConditionalEditor component", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders an empty-state hint and add button when there are no conditionals", () => {
    render(<EditorHarness initialRows={[]} />);
    expect(screen.getByTestId("sys-cond-panel-2")).toBeTruthy();
    expect(screen.getByText(DEV_MSG.SYS_COND_HINT)).toBeTruthy();
    expect(screen.getByTestId("sys-cond-empty-2").textContent).toBe(
      DEV_MSG.SYS_COND_EMPTY,
    );
    expect(screen.queryByTestId("sys-cond-table-2")).toBeNull();
    expect(screen.queryByTestId("sys-cond-invalid-2")).toBeNull();
    expect(screen.getByTestId("sys-cond-add-2").textContent).toBe(
      DEV_MSG.SYS_COND_ADD,
    );
  });

  it("renders rows, headers, clause inputs, and action button states", () => {
    render(<EditorHarness />);
    const table = screen.getByTestId("sys-cond-table-2");
    const headers = Array.from(table.querySelectorAll("thead th")).map(
      (th) => th.textContent,
    );
    expect(headers).toEqual([
      DEV_MSG.SYS_COND_COL_HREF,
      DEV_MSG.SYS_COND_COL_RULES,
      DEV_MSG.SYS_COND_COL_ACTIONS,
    ]);

    const row0 = screen.getByTestId("sys-cond-row-2-0");
    const href0 = within(row0).getByTestId("sys-cond-href-2-0") as HTMLInputElement;
    expect(href0.value).toBe("/a.css");
    expect(href0.getAttribute("aria-label")).toBe(
      `${DEV_MSG.SYS_COND_COL_HREF} handler 0`,
    );
    expect(within(row0).queryByTestId("sys-cond-clause-2-0-1")).toBeNull();
    const clause0 = within(row0).getByTestId("sys-cond-clause-2-0-0");
    expect(
      (within(clause0).getByTestId("sys-cond-var-2-0-0") as HTMLInputElement).value,
    ).toBe("v1");
    expect(
      (within(clause0).getByTestId("sys-cond-op-2-0-0") as HTMLInputElement).value,
    ).toBe("=");
    expect(
      (within(clause0).getByTestId("sys-cond-val-2-0-0") as HTMLInputElement).value,
    ).toBe("x");
    expect(
      (within(clause0).getByTestId("sys-cond-bool-2-0-0") as HTMLSelectElement).value,
    ).toBe("AND");
    expect(
      within(clause0).getByTestId("sys-cond-clause-remove-2-0-0").getAttribute(
        "aria-label",
      ),
    ).toBe(`${DEV_MSG.SYS_COND_RULE_REMOVE} 1`);

    const up0 = within(row0).getByTestId("sys-cond-up-2-0") as HTMLButtonElement;
    const down0 = within(row0).getByTestId("sys-cond-down-2-0") as HTMLButtonElement;
    expect(up0.disabled).toBe(true);
    expect(down0.disabled).toBe(false);

    const row1 = screen.getByTestId("sys-cond-row-2-1");
    expect(
      (within(row1).getByTestId("sys-cond-up-2-1") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (within(row1).getByTestId("sys-cond-down-2-1") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(within(row1).getByTestId("sys-cond-clause-2-1-0")).toBeTruthy();
    expect(within(row1).getByTestId("sys-cond-clause-2-1-1")).toBeTruthy();
    expect(within(row1).getByTestId("sys-cond-clause-add-2-1")).toBeTruthy();
    expect(screen.queryByTestId("sys-cond-invalid-2")).toBeNull();
  });

  it("flags invalid rows and empty clause lists", () => {
    render(
      <EditorHarness
        initialRows={[
          { href: "/bad.txt", conditions: [] },
        ]}
      />,
    );
    const row = screen.getByTestId("sys-cond-row-2-0");
    expect(within(row).getByTestId("sys-cond-clause-empty-2-0").textContent).toBe(
      DEV_MSG.SYS_COND_RULE_EMPTY,
    );
    const invalid = screen.getByTestId("sys-cond-invalid-2");
    expect(invalid.getAttribute("role")).toBe("status");
    expect(invalid.textContent).toBe(DEV_MSG.SYS_COND_INVALID);
  });

  it("edits href and clause fields through onChange", () => {
    const onRows = vi.fn();
    render(<EditorHarness onRows={onRows} />);

    fireEvent.change(screen.getByTestId("sys-cond-href-2-0"), {
      target: { value: "/edited.css" },
    });
    expect(onRows).toHaveBeenLastCalledWith([
      { ...rowsFixture[0], href: "/edited.css" },
      rowsFixture[1],
    ]);

    fireEvent.change(screen.getByTestId("sys-cond-var-2-1-0"), {
      target: { value: "v2b" },
    });
    expect(onRows).toHaveBeenLastCalledWith([
      {
        ...rowsFixture[0],
        href: "/edited.css",
      },
      {
        href: "/b.css",
        conditions: [
          { variable: "v2b", operator: "!=", value: "y", booleanOperator: "OR" },
          { variable: "v3", operator: "=", value: "z", booleanOperator: "AND" },
        ],
      },
    ]);

    fireEvent.change(screen.getByTestId("sys-cond-op-2-0-0"), {
      target: { value: "<>" },
    });
    expect(
      (screen.getByTestId("sys-cond-op-2-0-0") as HTMLInputElement).value,
    ).toBe("<>");

    fireEvent.change(screen.getByTestId("sys-cond-val-2-0-0"), {
      target: { value: "new-value" },
    });
    expect(
      (screen.getByTestId("sys-cond-val-2-0-0") as HTMLInputElement).value,
    ).toBe("new-value");

    fireEvent.change(screen.getByTestId("sys-cond-bool-2-0-0"), {
      target: { value: "OR" },
    });
    expect(
      (screen.getByTestId("sys-cond-bool-2-0-0") as HTMLSelectElement).value,
    ).toBe("OR");
  });

  it("adds and removes clauses and rows, and appends conditionals", () => {
    const onRows = vi.fn();
    render(<EditorHarness onRows={onRows} />);

    fireEvent.click(screen.getByTestId("sys-cond-clause-add-2-0"));
    expect(onRows).toHaveBeenLastCalledWith([
      {
        href: "/a.css",
        conditions: [...rowsFixture[0].conditions, emptyConditionClause()],
      },
      rowsFixture[1],
    ]);
    expect(screen.getByTestId("sys-cond-clause-2-0-1")).toBeTruthy();

    fireEvent.click(screen.getByTestId("sys-cond-clause-remove-2-1-0"));
    expect(onRows).toHaveBeenLastCalledWith([
      {
        href: "/a.css",
        conditions: [...rowsFixture[0].conditions, emptyConditionClause()],
      },
      { href: "/b.css", conditions: [rowsFixture[1].conditions[1]] },
    ]);
    expect(screen.queryByTestId("sys-cond-clause-2-1-0")).toBeTruthy();
    expect(
      (screen.getByTestId("sys-cond-var-2-1-0") as HTMLInputElement).value,
    ).toBe("v3");

    fireEvent.click(screen.getByTestId("sys-cond-add-2"));
    expect(onRows).toHaveBeenLastCalledWith([
      {
        href: "/a.css",
        conditions: [...rowsFixture[0].conditions, emptyConditionClause()],
      },
      { href: "/b.css", conditions: [rowsFixture[1].conditions[1]] },
      emptyConditionalDraft("/default.css"),
    ]);
    expect(screen.getByTestId("sys-cond-row-2-2")).toBeTruthy();

    fireEvent.click(screen.getByTestId("sys-cond-remove-2-1"));
    expect(screen.getByTestId("sys-cond-row-2-0")).toBeTruthy();
    expect(screen.getByTestId("sys-cond-row-2-1")).toBeTruthy();
    expect(screen.queryByTestId("sys-cond-row-2-2")).toBeNull();
  });

  it("reorders rows with move up/down and ignores boundary moves", () => {
    const onRows = vi.fn();
    render(<EditorHarness onRows={onRows} />);

    fireEvent.click(screen.getByTestId("sys-cond-down-2-0"));
    expect(onRows).toHaveBeenLastCalledWith([rowsFixture[1], rowsFixture[0]]);
    expect(
      (screen.getByTestId("sys-cond-href-2-0") as HTMLInputElement).value,
    ).toBe("/b.css");

    fireEvent.click(screen.getByTestId("sys-cond-up-2-1"));
    expect(onRows).toHaveBeenLastCalledWith([rowsFixture[0], rowsFixture[1]]);
    expect(
      (screen.getByTestId("sys-cond-href-2-0") as HTMLInputElement).value,
    ).toBe("/a.css");

    const callsBefore = onRows.mock.calls.length;
    fireEvent.click(screen.getByTestId("sys-cond-up-2-0"));
    fireEvent.click(screen.getByTestId("sys-cond-down-2-1"));
    expect(onRows.mock.calls.length).toBe(callsBefore);
  });

  it("disables all controls when disabled", () => {
    const onRows = vi.fn();
    render(<EditorHarness disabled onRows={onRows} />);
    const controls = [
      screen.getByTestId("sys-cond-href-2-0"),
      screen.getByTestId("sys-cond-var-2-0-0"),
      screen.getByTestId("sys-cond-op-2-0-0"),
      screen.getByTestId("sys-cond-val-2-0-0"),
      screen.getByTestId("sys-cond-bool-2-0-0"),
      screen.getByTestId("sys-cond-clause-remove-2-0-0"),
      screen.getByTestId("sys-cond-clause-add-2-0"),
      screen.getByTestId("sys-cond-up-2-0"),
      screen.getByTestId("sys-cond-down-2-0"),
      screen.getByTestId("sys-cond-remove-2-0"),
      screen.getByTestId("sys-cond-add-2"),
    ];
    for (const control of controls) {
      expect((control as HTMLInputElement | HTMLButtonElement | HTMLSelectElement).disabled).toBe(
        true,
      );
    }
    fireEvent.click(screen.getByTestId("sys-cond-add-2"));
    fireEvent.click(screen.getByTestId("sys-cond-remove-2-0"));
    expect(onRows).not.toHaveBeenCalled();
  });

  it("falls back to handlerIndex in href aria-label when handlerName is blank", () => {
    render(<EditorHarness handlerName="" />);
    expect(
      screen.getByTestId("sys-cond-href-2-0").getAttribute("aria-label"),
    ).toBe(`${DEV_MSG.SYS_COND_COL_HREF} 2 0`);
  });
});
