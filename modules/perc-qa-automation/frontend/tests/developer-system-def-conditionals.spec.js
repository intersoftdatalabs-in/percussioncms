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
 * Developer System Def conditional stylesheets and conditional application-flow redirects
 * (#8180 / CD-16 / parent #1690).
 *
 * REST: conditional entries expose href + condition clauses, PUT adds/edits/reorders/removes
 * conditionals while preserving unedited handlers, and invalid conditions return 400.
 * SPA: expand the Conditionals table, edit/add/reorder/remove a conditional, save, and verify.
 *
 * Surface:
 *   npm run test:surface -- --path tests/developer-system-def-conditionals.spec.js
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL, adminBasicAuthHeaders } = require("./helpers/auth");

function jsonHeaders() {
  return {
    ...adminBasicAuthHeaders(),
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

function asHandlerArray(value, name) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value && typeof value === "object") {
    if (Array.isArray(value[name])) {
      return value[name];
    }
    if (value[name]) {
      return [value[name]];
    }
  }
  return [];
}

function asConditionList(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value && typeof value === "object") {
    if (Array.isArray(value.SystemDefCondition)) {
      return value.SystemDefCondition;
    }
    if (value.SystemDefCondition) {
      return [value.SystemDefCondition];
    }
    if (typeof value.variable === "string" || typeof value.operator === "string") {
      return [value];
    }
  }
  return [];
}

function asConditionalEntries(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value && typeof value === "object") {
    const raw =
      value.SystemDefConditionalStylesheet ??
      value.systemDefConditionalStylesheet ??
      value.SystemDefConditionalRedirect ??
      value.systemDefConditionalRedirect;
    if (Array.isArray(raw)) {
      return raw;
    }
    if (raw && typeof raw === "object") {
      return [raw];
    }
    if (
      "href" in value ||
      "Href" in value ||
      "conditions" in value ||
      "Conditions" in value
    ) {
      return [value];
    }
  }
  return [];
}

function normalizeConditionals(list) {
  return asConditionalEntries(list).map((entry) => {
    const rec = entry && typeof entry === "object" ? entry : {};
    const href =
      typeof rec.href === "string"
        ? rec.href
        : typeof rec.Href === "string"
          ? rec.Href
          : "";
    const rawConditions = rec.conditions !== undefined ? rec.conditions : rec.Conditions;
    return {
      href,
      conditions: asConditionList(rawConditions).map((clause) => {
        const c = clause && typeof clause === "object" ? clause : {};
        return {
          variable: typeof c.variable === "string" ? c.variable : "",
          operator: typeof c.operator === "string" ? c.operator : "",
          value: typeof c.value === "string" ? c.value : "",
          booleanOperator: String(c.booleanOperator || c.boolean || "AND").toUpperCase(),
        };
      }),
    };
  });
}

function unwrapStylesheets(body) {
  const nested =
    body && typeof body === "object"
      ? body.SystemDefStylesheets || body.systemDefStylesheets || body
      : {};
  const rawHandlers = nested.handlers;
  const handlers = asHandlerArray(rawHandlers, "SystemDefCommandHandlerStylesheet").map((h) => {
    const rec = h && typeof h === "object" ? h : {};
    return {
      commandHandler: rec.commandHandler || rec.CommandHandler || "",
      href: rec.href || rec.Href || "",
      conditionals: normalizeConditionals(rec.conditionals || rec.Conditionals),
    };
  });
  return { ...nested, handlers };
}

function unwrapApplicationFlow(body) {
  const nested =
    body && typeof body === "object"
      ? body.SystemDefApplicationFlow || body.systemDefApplicationFlow || body
      : {};
  const rawHandlers = nested.handlers;
  const handlers = asHandlerArray(rawHandlers, "SystemDefCommandHandlerRedirect").map((h) => {
    const rec = h && typeof h === "object" ? h : {};
    return {
      commandHandler: rec.commandHandler || rec.CommandHandler || "",
      href: rec.href || rec.Href || "",
      conditionals: normalizeConditionals(rec.conditionals || rec.Conditionals),
    };
  });
  return { ...nested, handlers };
}

function minimalHandlers(handlers) {
  return handlers.map((h) => ({ commandHandler: h.commandHandler, href: h.href }));
}

function wireConditionals(conditionals) {
  return conditionals.map((c) => ({
    href: c.href,
    conditions: c.conditions.map((clause) => ({
      variable: clause.variable,
      operator: clause.operator,
      value: clause.value,
      booleanOperator: clause.booleanOperator || "AND",
    })),
  }));
}

function developerSystemDefUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "system-def",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function attachConsoleGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (err) => {
    pageErrors.push(String(err && err.message ? err.message : err));
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return { pageErrors, consoleErrors };
}

function assertConsoleClean(pageErrors, consoleErrors) {
  expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
  const unexpectedConsole = consoleErrors.filter(
    (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
  );
  expect(
    unexpectedConsole,
    `console error: ${unexpectedConsole.join(" | ")}`,
  ).toEqual([]);
}

function syntheticConditionals() {
  return [
    {
      href: "file:../sys_resources/stylesheets/singleFieldEdit.xsl",
      conditions: [
        {
          variable: "sys_view",
          operator: "LIKE",
          value: "qa_cond_%",
          booleanOperator: "OR",
        },
        {
          variable: "sys_userview",
          operator: "=",
          value: "qa_second",
          booleanOperator: "AND",
        },
      ],
    },
    {
      href: "file:../sys_resources/stylesheets/contentEdit.xsl",
      conditions: [
        {
          variable: "sys_view",
          operator: "=",
          value: "qa_edited",
          booleanOperator: "AND",
        },
      ],
    },
  ];
}

test.describe("System def conditional rules (#8180 / CD-16)", () => {
  test("REST: conditional stylesheets add/edit/reorder/remove round-trip and 400", async ({
    request,
  }) => {
    test.setTimeout(90_000);
    const headers = jsonHeaders();
    const url = `${BASE_URL}/Rhythmyx/services/systemdef/stylesheets`;
    const handlerName = `qaCond${Date.now().toString(36)}`;

    const loaded = await request.get(url, { headers });
    expect(loaded.status(), `GET ${url}`).toBe(200);
    const original = unwrapStylesheets(await loaded.json());
    expect(original.handlers.length, "H2 system def has at least preview").toBeGreaterThan(0);
    const originalMinimal = minimalHandlers(original.handlers);
    const existingConditionalCount = original.handlers.reduce(
      (n, h) => n + h.conditionals.length,
      0,
    );
    expect(
      existingConditionalCount,
      "H2 system def exposes conditional stylesheet entries",
    ).toBeGreaterThan(0);
    const previewLike = original.handlers.find((h) => h.conditionals.length > 0);
    expect(previewLike.conditionals[0].conditions.length).toBeGreaterThan(0);

    const desired = syntheticConditionals();
    try {
      const added = await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: [
              ...originalMinimal,
              { commandHandler: handlerName, href: "file:../sys_resources/stylesheets/activeEdit.xsl", conditionals: desired },
            ],
          },
        },
      });
      expect(added.status(), `PUT add ${handlerName} conditionals`).toBe(200);
      let saved = unwrapStylesheets(await added.json());
      let row = saved.handlers.find(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      );
      expect(row, `handler ${handlerName} saved`).toBeTruthy();
      expect(row.conditionals).toEqual(desired);
      const preserved = saved.handlers.find(
        (h) =>
          h.commandHandler.toLowerCase() ===
            previewLike.commandHandler.toLowerCase() && h.conditionals.length > 0,
      );
      expect(preserved, "unedited handler conditionals preserved").toBeTruthy();

      const edited = [
        {
          href: "file:../sys_resources/stylesheets/contentEdit.xsl",
          conditions: [
            {
              variable: "sys_view",
              operator: "=",
              value: "qa_edited_2",
              booleanOperator: "AND",
            },
          ],
        },
        {
          href: "file:../sys_resources/stylesheets/singleFieldEdit.xsl",
          conditions: [
            {
              variable: "sys_view",
              operator: "LIKE",
              value: "qa_cond_%",
              booleanOperator: "OR",
            },
            {
              variable: "sys_userview",
              operator: "=",
              value: "qa_second",
              booleanOperator: "AND",
            },
          ],
        },
        {
          href: "file:../sys_resources/stylesheets/revisionEdit.xsl",
          conditions: [
            {
              variable: "sys_userview",
              operator: "=",
              value: "qa_third",
              booleanOperator: "AND",
            },
          ],
        },
      ];
      const updated = await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "file:../sys_resources/stylesheets/activeEdit.xsl",
                conditionals: edited,
              },
            ],
          },
        },
      });
      expect(updated.status(), "PUT edit/reorder/add conditionals").toBe(200);
      saved = unwrapStylesheets(await updated.json());
      row = saved.handlers.find(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      );
      expect(row.conditionals).toEqual(edited);

      const removed = await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "file:../sys_resources/stylesheets/activeEdit.xsl",
                conditionals: [edited[0]],
              },
            ],
          },
        },
      });
      expect(removed.status(), "PUT remove conditionals").toBe(200);
      saved = unwrapStylesheets(await removed.json());
      row = saved.handlers.find(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      );
      expect(row.conditionals).toEqual([edited[0]]);

      const badConditions = await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "file:../sys_resources/stylesheets/activeEdit.xsl",
                conditionals: [
                  {
                    href: "file:../sys_resources/stylesheets/contentEdit.xsl",
                    conditions: [],
                  },
                ],
              },
            ],
          },
        },
      });
      expect(badConditions.status(), "empty conditions must be 400").toBe(400);

      const badVar = await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "file:../sys_resources/stylesheets/activeEdit.xsl",
                conditionals: [
                  {
                    href: "file:../sys_resources/stylesheets/contentEdit.xsl",
                    conditions: [{ variable: " ", operator: "=", value: "x" }],
                  },
                ],
              },
            ],
          },
        },
      });
      expect(badVar.status(), "blank variable must be 400").toBe(400);

      const badHref = await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "file:../sys_resources/stylesheets/activeEdit.xsl",
                conditionals: [
                  {
                    href: "https://evil.example/x.xsl",
                    conditions: [{ variable: "sys_view", operator: "=", value: "x" }],
                  },
                ],
              },
            ],
          },
        },
      });
      expect(badHref.status(), "invalid conditional href must be 400").toBe(400);
    } finally {
      await request.put(url, {
        headers,
        data: { SystemDefStylesheets: { handlers: originalMinimal } },
      });
    }
    const restored = unwrapStylesheets(await (await request.get(url, { headers })).json());
    expect(
      restored.handlers.some(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      ),
      "synthetic handler removed on restore",
    ).toBe(false);
  });

  test("REST: conditional application-flow redirects round-trip and 400", async ({
    request,
  }) => {
    test.setTimeout(90_000);
    const headers = jsonHeaders();
    const url = `${BASE_URL}/Rhythmyx/services/systemdef/applicationFlow`;
    const handlerName = `qaFlowCond${Date.now().toString(36)}`;

    const loaded = await request.get(url, { headers });
    expect(loaded.status(), `GET ${url}`).toBe(200);
    const original = unwrapApplicationFlow(await loaded.json());
    expect(original.handlers.length, "H2 system def has application flow").toBeGreaterThan(0);
    const originalMinimal = minimalHandlers(original.handlers);
    const existingConditionalCount = original.handlers.reduce(
      (n, h) => n + h.conditionals.length,
      0,
    );
    expect(
      existingConditionalCount,
      "H2 system def exposes conditional redirect entries",
    ).toBeGreaterThan(0);
    const existing = original.handlers.find((h) => h.conditionals.length > 0);
    expect(existing.conditionals[0].conditions.length).toBeGreaterThan(0);

    const desired = [
      {
        href: "../sys_action/checkoutedit.xml",
        conditions: [
          {
            variable: "sys_relationshiptype",
            operator: "=",
            value: "NewCopy",
            booleanOperator: "OR",
          },
          {
            variable: "sys_view",
            operator: "LIKE",
            value: "qa_flow_%",
            booleanOperator: "AND",
          },
        ],
      },
      {
        href: "../sys_cx/mainpage.html",
        conditions: [
          {
            variable: "sys_userview",
            operator: "=",
            value: "qa_flow_edited",
            booleanOperator: "AND",
          },
        ],
      },
    ];
    try {
      const added = await request.put(url, {
        headers,
        data: {
          SystemDefApplicationFlow: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "../sys_cx/mainpage.html",
                conditionals: desired,
              },
            ],
          },
        },
      });
      expect(added.status(), `PUT add ${handlerName} conditional redirects`).toBe(200);
      let saved = unwrapApplicationFlow(await added.json());
      let row = saved.handlers.find(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      );
      expect(row.conditionals).toEqual(desired);

      const reordered = [desired[1], desired[0]];
      const updated = await request.put(url, {
        headers,
        data: {
          SystemDefApplicationFlow: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "../sys_cx/mainpage.html",
                conditionals: reordered,
              },
            ],
          },
        },
      });
      expect(updated.status(), "PUT reorder conditional redirects").toBe(200);
      saved = unwrapApplicationFlow(await updated.json());
      row = saved.handlers.find(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      );
      expect(row.conditionals).toEqual(reordered);

      const bad = await request.put(url, {
        headers,
        data: {
          SystemDefApplicationFlow: {
            handlers: [
              ...originalMinimal,
              {
                commandHandler: handlerName,
                href: "../sys_cx/mainpage.html",
                conditionals: [
                  { href: "../sys_action/checkoutedit.xml", conditions: [] },
                ],
              },
            ],
          },
        },
      });
      expect(bad.status(), "empty redirect conditions must be 400").toBe(400);
    } finally {
      await request.put(url, {
        headers,
        data: { SystemDefApplicationFlow: { handlers: originalMinimal } },
      });
    }
    const restored = unwrapApplicationFlow(
      await (await request.get(url, { headers })).json(),
    );
    expect(
      restored.handlers.some(
        (h) => h.commandHandler.toLowerCase() === handlerName.toLowerCase(),
      ),
      "synthetic application-flow handler removed on restore",
    ).toBe(false);
  });

  test("Admin expands and edits conditional stylesheets in the panel", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const headers = jsonHeaders();
    const url = `${BASE_URL}/Rhythmyx/services/systemdef/stylesheets`;
    const original = unwrapStylesheets(await (await request.get(url, { headers })).json());
    const originalMinimal = minimalHandlers(original.handlers);
    let targetIndex = original.handlers.findIndex(
      (h) =>
        h.conditionals.length > 0 &&
        h.conditionals.every((c) => c.conditions.length > 0),
    );
    if (targetIndex < 0) {
      targetIndex = original.handlers.findIndex((h) => h.conditionals.length === 0);
    }
    if (targetIndex < 0) {
      targetIndex = 0;
    }
    const target = original.handlers[targetIndex];
    const originalTargetConditionals = target.conditionals;

    const { pageErrors, consoleErrors } = attachConsoleGuards(page);
    try {
      await loginAsAdmin(page);
      await page.goto(developerSystemDefUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      const panel = page.locator('[data-testid="developer-sys-panel"]');
      const listError = page.locator('[data-testid="developer-sys-error"]');
      await expect(panel.or(listError).first()).toBeVisible({ timeout: 30_000 });
      if (await listError.isVisible()) {
        throw new Error(
          `Developer system def catalog error: ${(await listError.innerText()).trim()}`,
        );
      }

      const toggle = page.locator(
        `[data-testid="developer-sys-ss-cond-toggle-${targetIndex}"]`,
      );
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(
        page.locator(`[data-testid="developer-sys-ss-cond-panel-${targetIndex}"]`),
      ).toBeVisible();
      if (originalTargetConditionals.length > 0) {
        await expect(
          page.locator(`[data-testid="developer-sys-ss-cond-table-${targetIndex}"]`),
        ).toBeVisible();
      } else {
        await expect(
          page.locator(`[data-testid="developer-sys-ss-cond-empty-${targetIndex}"]`),
        ).toBeVisible();
      }

      const afBase = unwrapApplicationFlow(
        await (
          await request.get(`${BASE_URL}/Rhythmyx/services/systemdef/applicationFlow`, {
            headers,
          })
        ).json(),
      );
      let afTargetIndex = afBase.handlers.findIndex((h) => h.conditionals.length > 0);
      if (afTargetIndex < 0) {
        afTargetIndex = 0;
      }
      const afToggle = page.locator(
        `[data-testid="developer-sys-af-cond-toggle-${afTargetIndex}"]`,
      );
      await expect(afToggle).toBeVisible();
      await afToggle.click();
      await expect(afToggle).toHaveAttribute("aria-expanded", "true");
      await expect(
        page.locator(`[data-testid="developer-sys-af-cond-panel-${afTargetIndex}"]`),
      ).toBeVisible();
      if (afBase.handlers[afTargetIndex].conditionals.length > 0) {
        await expect(
          page.locator(`[data-testid="developer-sys-af-cond-table-${afTargetIndex}"]`),
        ).toBeVisible();
      }

      const newConditionalIndex = originalTargetConditionals.length;
      await page.locator(`[data-testid="developer-sys-ss-cond-add-${targetIndex}"]`).click();
      const hrefInput = page.locator(
        `[data-testid="developer-sys-ss-cond-href-${targetIndex}-${newConditionalIndex}"]`,
      );
      await expect(hrefInput).toBeVisible();
      await hrefInput.fill("file:../sys_resources/stylesheets/singleFieldEdit.xsl");
      await page
        .locator(`[data-testid="developer-sys-ss-cond-var-${targetIndex}-${newConditionalIndex}-0"]`)
        .fill("sys_view");
      await page
        .locator(`[data-testid="developer-sys-ss-cond-op-${targetIndex}-${newConditionalIndex}-0"]`)
        .fill("=");
      await page
        .locator(`[data-testid="developer-sys-ss-cond-val-${targetIndex}-${newConditionalIndex}-0"]`)
        .fill("qa_ui_cond");
      await page
        .locator(`[data-testid="developer-sys-ss-cond-bool-${targetIndex}-${newConditionalIndex}-0"]`)
        .selectOption("OR");
      await page
        .locator(`[data-testid="developer-sys-ss-cond-clause-add-${targetIndex}-${newConditionalIndex}"]`)
        .click();
      await page
        .locator(`[data-testid="developer-sys-ss-cond-var-${targetIndex}-${newConditionalIndex}-1"]`)
        .fill("sys_userview");
      await page
        .locator(`[data-testid="developer-sys-ss-cond-val-${targetIndex}-${newConditionalIndex}-1"]`)
        .fill("qa_ui_second");

      let expectedNewIndex = newConditionalIndex;
      if (newConditionalIndex > 0) {
        await page
          .locator(`[data-testid="developer-sys-ss-cond-up-${targetIndex}-${newConditionalIndex}"]`)
          .click();
        expectedNewIndex = newConditionalIndex - 1;
        // Remove the last row (the original final conditional) to prove remove.
        await page
          .locator(`[data-testid="developer-sys-ss-cond-remove-${targetIndex}-${newConditionalIndex}"]`)
          .click();
      }

      const save = page.locator('[data-testid="developer-sys-ss-save"]');
      await expect(save).toBeEnabled();
      await save.click();
      const notice = page.locator('[data-testid="developer-sys-notice"]');
      const writeErr = page.locator('[data-testid="developer-sys-write-error"]');
      await expect(notice.or(writeErr).first()).toBeVisible({ timeout: 30_000 });
      if (await writeErr.isVisible()) {
        throw new Error(`conditional stylesheet save error: ${(await writeErr.innerText()).trim()}`);
      }

      const after = unwrapStylesheets(await (await request.get(url, { headers })).json());
      const row = after.handlers[targetIndex];
      expect(row.commandHandler).toBe(target.commandHandler);
      const addedRow = row.conditionals[expectedNewIndex];
      expect(addedRow.href).toBe("file:../sys_resources/stylesheets/singleFieldEdit.xsl");
      expect(addedRow.conditions).toEqual([
        { variable: "sys_view", operator: "=", value: "qa_ui_cond", booleanOperator: "OR" },
        { variable: "sys_userview", operator: "=", value: "qa_ui_second", booleanOperator: "AND" },
      ]);
      if (newConditionalIndex > 0) {
        expect(row.conditionals.length).toBe(originalTargetConditionals.length);
      } else {
        expect(row.conditionals.length).toBe(1);
      }

      assertConsoleClean(pageErrors, consoleErrors);
    } finally {
      await request.put(url, {
        headers,
        data: {
          SystemDefStylesheets: {
            handlers: original.handlers.map((h, i) =>
              i === targetIndex
                ? {
                    commandHandler: h.commandHandler,
                    href: h.href,
                    conditionals: wireConditionals(originalTargetConditionals),
                  }
                : { commandHandler: h.commandHandler, href: h.href },
            ),
          },
        },
      });
    }
  });
});
