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

/**
 * Developer → Workflows: notification definition CRUD and transition notification assignment
 * (slice 81 / #8122 / parent #1690).
 *
 * Covers the definitions catalog (create/edit/delete subject, body, description) and attaching a
 * definition to one regular transition with step-role recipient type plus extra TO/CC addresses,
 * then detaching it. Persistence is re-read from the REST API and after a full detail reload.
 * Packaged workflows stay read-only. Console/page errors fail the run.
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-workflow-notifications.spec.js
 *   perc-devctl qa-down
 * </pre>
 */

const { test, expect } = require("@playwright/test");
const {
  loginAsAdmin,
  BASE_URL,
  adminBasicAuthHeaders,
} = require("./helpers/auth");
const { catalogOpenByExactName } = require("./helpers/developer-catalog-selectors");

function developerWorkflowsUrl() {
  const q = new URLSearchParams({
    entry: "developer",
    section: "workflows",
    _: String(Date.now()),
  });
  return `${BASE_URL}/Rhythmyx/cm/app/spa.jsp?${q.toString()}`;
}

function uniqueWorkflowName(prefix) {
  return `${prefix} ${Date.now()}`.slice(0, 50);
}

function jsonHeaders() {
  return {
    ...adminBasicAuthHeaders(),
    Accept: "application/json",
    "Content-Type": "application/json",
  };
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
  return {
    assertClean() {
      expect(pageErrors, `pageerror: ${pageErrors.join(" | ")}`).toEqual([]);
      const unexpectedConsole = consoleErrors.filter(
        (t) => !/Failed to load resource/i.test(t) && !/favicon/i.test(t),
      );
      expect(
        unexpectedConsole,
        `console error: ${unexpectedConsole.join(" | ")}`,
      ).toEqual([]);
    },
  };
}

function workflowUrl(name) {
  return `${BASE_URL}/Rhythmyx/services/workflows/${encodeURIComponent(name)}`;
}

function transitionNotificationsUrl(name, edge) {
  const q = new URLSearchParams({ from: edge.from, label: edge.label });
  if (edge.to) {
    q.set("to", edge.to);
  }
  return `${workflowUrl(name)}/transitions/notifications?${q.toString()}`;
}

function unwrapDefList(body) {
  const wrapped = body && body.WorkflowNotificationDefList ? body.WorkflowNotificationDefList : body || {};
  return listOrSingle(wrapped.notifications);
}

function unwrapDef(body) {
  return body && body.WorkflowNotificationDef ? body.WorkflowNotificationDef : body || {};
}

function unwrapAttachments(body) {
  const wrapped =
    body && body.WorkflowTransitionNotificationList
      ? body.WorkflowTransitionNotificationList
      : body || {};
  const rows = listOrSingle(wrapped.notifications);
  return rows;
}

function listOrSingle(value) {
  if (Array.isArray(value)) {
    return value;
  }
  return value && typeof value === "object" ? [value] : [];
}

function stringList(value) {
  if (typeof value === "string") {
    return value.trim() ? [value.trim()] : [];
  }
  return Array.isArray(value) ? value.filter((item) => typeof item === "string") : [];
}

function regularEdgeFromGraph(body) {
  const graph = body && body.WorkflowGraph ? body.WorkflowGraph : body || {};
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  return edges.find((edge) => edge && typeof edge.approvalsRequired === "number") || null;
}

async function definitionList(request, name) {
  const response = await request.get(`${workflowUrl(name)}/notifications`, {
    headers: jsonHeaders(),
  });
  expect(response.status(), await response.text()).toBe(200);
  return unwrapDefList(await response.json());
}

test.describe("Developer workflow notifications (#8122)", () => {
  test("definition CRUD and transition assignment persist on H2", async ({
    page,
    request,
  }) => {
    test.setTimeout(240_000);
    const guards = attachConsoleGuards(page);
    const headers = jsonHeaders();
    const name = uniqueWorkflowName("Nightly Notif");
    try {
      const created = await request.post(`${BASE_URL}/Rhythmyx/services/workflows`, {
        headers,
        data: { WorkflowCreate: { name, description: "slice 81" } },
      });
      expect(created.status(), await created.text()).toBe(200);

      const graphRes = await request.get(`${workflowUrl(name)}/graph`, { headers });
      expect(graphRes.status()).toBe(200);
      const edge = regularEdgeFromGraph(await graphRes.json());
      expect(edge, "custom workflow has a regular transition").not.toBeNull();

      const seeded = await request.post(`${workflowUrl(name)}/notifications`, {
        headers,
        data: {
          WorkflowNotificationDefWrite: {
            subject: "Seeded subject",
            description: "Seeded definition",
            body: "Seeded body",
          },
        },
      });
      expect(seeded.status(), await seeded.text()).toBe(200);
      const seededDef = unwrapDef(await seeded.json());
      expect(seededDef.notificationId).toBeGreaterThan(0);
      expect(seededDef.subject).toBe("Seeded subject");

      await loginAsAdmin(page);
      await page.goto(developerWorkflowsUrl(), { waitUntil: "networkidle" });
      await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
        timeout: 20_000,
      });
      await page
        .locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", name))
        .click();
      await expect(page.locator('[data-testid="developer-wf-detail"]')).toBeVisible({
        timeout: 30_000,
      });

      await page.locator('[data-testid="developer-wf-tab-notifications"]').click();
      await expect(page.locator('[data-testid="developer-wf-notif-section"]')).toBeVisible();
      // A created workflow copies the base workflow's stock definitions, so address rows by text.
      const defsBefore = await definitionList(request, name);
      await expect(
        page
          .locator('[data-testid^="developer-wf-notif-row-"]')
          .filter({ hasText: "Seeded definition" }),
      ).toBeVisible({ timeout: 30_000 });

      // Create a second definition through the UI.
      await page.locator('[data-testid="developer-wf-notif-add"]').click();
      await page
        .locator('[data-testid="developer-wf-notif-description"]')
        .fill("UI definition");
      await page.locator('[data-testid="developer-wf-notif-subject"]').fill("UI subject");
      await page.locator('[data-testid="developer-wf-notif-body"]').fill("UI body");
      await page.locator('[data-testid="developer-wf-notif-save"]').click();
      await expect(page.locator('[data-testid="developer-wf-notif-notice"]')).toContainText(
        /created/i,
        { timeout: 30_000 },
      );
      const uiRow = page
        .locator('[data-testid^="developer-wf-notif-row-"]')
        .filter({ hasText: "UI definition" });
      await expect(uiRow).toBeVisible({ timeout: 30_000 });

      let defs = await definitionList(request, name);
      expect(defs.length).toBe(defsBefore.length + 1);
      const uiDef = defs.find((def) => def.description === "UI definition");
      expect(uiDef, "created definition is persisted").toBeTruthy();
      expect(uiDef.subject).toBe("UI subject");
      expect(uiDef.body).toBe("UI body");

      // Edit the UI definition subject.
      await uiRow.locator('[data-testid^="developer-wf-notif-edit-"]').click();
      await page
        .locator('[data-testid="developer-wf-notif-subject"]')
        .fill("UI subject edited");
      await page.locator('[data-testid="developer-wf-notif-save"]').click();
      await expect(page.locator('[data-testid="developer-wf-notif-notice"]')).toContainText(
        /saved/i,
        { timeout: 30_000 },
      );
      defs = await definitionList(request, name);
      const edited = defs.find((def) => def.notificationId === uiDef.notificationId);
      expect(edited.subject).toBe("UI subject edited");

      // Attach the seeded definition to the regular transition.
      const optionValue = `${edge.from}\u0000${edge.label}\u0000${edge.to || ""}`;
      await page
        .locator('[data-testid="developer-wf-notif-transition-select"]')
        .selectOption(optionValue);
      await expect(page.locator('[data-testid="developer-wf-notif-attach-def"]')).toBeVisible({
        timeout: 30_000,
      });
      await page
        .locator('[data-testid="developer-wf-notif-attach-def"]')
        .selectOption(String(seededDef.notificationId));
      await page
        .locator('[data-testid="developer-wf-notif-attach-type"]')
        .selectOption("TO_AND_FROM_STATE_RECIPIENTS");
      await page
        .locator('[data-testid="developer-wf-notif-attach-to"]')
        .fill("first@example.com, second@example.com");
      await page.locator('[data-testid="developer-wf-notif-attach-cc"]').fill("cc@example.com");

      // Switching the selected transition clears the attach draft (#8161): fields reset to their
      // defaults and nothing is written until Attach is clicked.
      await page
        .locator('[data-testid="developer-wf-notif-transition-select"]')
        .selectOption("");
      await page
        .locator('[data-testid="developer-wf-notif-transition-select"]')
        .selectOption(optionValue);
      await expect(
        page.locator('[data-testid="developer-wf-notif-attach-def"]'),
      ).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[data-testid="developer-wf-notif-attach-def"]')).toHaveValue("");
      await expect(page.locator('[data-testid="developer-wf-notif-attach-type"]')).toHaveValue(
        "NO_STATE_RECIPIENTS",
      );
      await expect(page.locator('[data-testid="developer-wf-notif-attach-to"]')).toHaveValue("");
      await expect(page.locator('[data-testid="developer-wf-notif-attach-cc"]')).toHaveValue("");

      // Re-enter the draft and attach it.
      await page
        .locator('[data-testid="developer-wf-notif-attach-def"]')
        .selectOption(String(seededDef.notificationId));
      await page
        .locator('[data-testid="developer-wf-notif-attach-type"]')
        .selectOption("TO_AND_FROM_STATE_RECIPIENTS");
      await page
        .locator('[data-testid="developer-wf-notif-attach-to"]')
        .fill("first@example.com, second@example.com");
      await page.locator('[data-testid="developer-wf-notif-attach-cc"]').fill("cc@example.com");
      await page.locator('[data-testid="developer-wf-notif-attach"]').click();
      await expect(page.locator('[data-testid="developer-wf-notif-notice"]')).toContainText(
        /attached/i,
        { timeout: 30_000 },
      );
      await expect(
        page
          .locator('[data-testid^="developer-wf-notif-attached-"]')
          .filter({ hasText: "Seeded definition" }),
      ).toBeVisible({ timeout: 30_000 });

      const attachedRes = await request.get(transitionNotificationsUrl(name, edge), { headers });
      expect(attachedRes.status()).toBe(200);
      const attached = unwrapAttachments(await attachedRes.json());
      const attachedSeeded = attached.find(
        (row) => row.notificationId === seededDef.notificationId,
      );
      expect(attachedSeeded, "seeded definition is attached").toBeTruthy();
      expect(attachedSeeded.stateRoleRecipientType).toBe("TO_AND_FROM_STATE_RECIPIENTS");
      expect(stringList(attachedSeeded.recipients)).toEqual([
        "first@example.com",
        "second@example.com",
      ]);
      expect(stringList(attachedSeeded.ccRecipients)).toEqual(["cc@example.com"]);

      // Full reload keeps both definitions and the assignment.
      await page.locator('[data-testid="developer-wf-back"]').click();
      await page
        .locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", name))
        .click();
      await page.locator('[data-testid="developer-wf-tab-notifications"]').click();
      await expect(
        page
          .locator('[data-testid^="developer-wf-notif-row-"]')
          .filter({ hasText: "UI definition" }),
      ).toBeVisible({ timeout: 30_000 });
      await page
        .locator('[data-testid="developer-wf-notif-transition-select"]')
        .selectOption(optionValue);
      const seededAttachmentRow = page
        .locator('[data-testid^="developer-wf-notif-attached-"]')
        .filter({ hasText: "Seeded definition" });
      await expect(seededAttachmentRow).toBeVisible({ timeout: 30_000 });

      // Detach and verify the seeded link is gone.
      await seededAttachmentRow
        .locator('[data-testid^="developer-wf-notif-detach-"]')
        .click();
      await expect(page.locator('[data-testid="developer-wf-notif-notice"]')).toContainText(
        /detached/i,
        { timeout: 30_000 },
      );
      await expect(seededAttachmentRow).toHaveCount(0);
      const clearedRes = await request.get(transitionNotificationsUrl(name, edge), { headers });
      expect(clearedRes.status()).toBe(200);
      expect(
        unwrapAttachments(await clearedRes.json()).some(
          (row) => row.notificationId === seededDef.notificationId,
        ),
      ).toBe(false);

      // Re-attach, then delete the definition from the UI: it detaches everywhere.
      const reattach = await request.put(transitionNotificationsUrl(name, edge), {
        headers,
        data: {
          WorkflowTransitionNotificationWrite: {
            notificationId: seededDef.notificationId,
            stateRoleRecipientType: "TO_STATE_RECIPIENTS",
          },
        },
      });
      expect(reattach.status(), await reattach.text()).toBe(200);
      await page
        .locator('[data-testid^="developer-wf-notif-row-"]')
        .filter({ hasText: "Seeded definition" })
        .locator('[data-testid^="developer-wf-notif-delete-"]')
        .click();
      await page.locator('[data-testid="developer-catalog-confirm-submit"]').click();
      await expect(page.locator('[data-testid="developer-wf-notif-notice"]')).toContainText(
        /deleted/i,
        { timeout: 30_000 },
      );
      defs = await definitionList(request, name);
      expect(defs.some((def) => def.notificationId === seededDef.notificationId)).toBe(false);
      const afterDelete = await request.get(transitionNotificationsUrl(name, edge), { headers });
      expect(afterDelete.status()).toBe(200);
      expect(
        unwrapAttachments(await afterDelete.json()).some(
          (row) => row.notificationId === seededDef.notificationId,
        ),
      ).toBe(false);

      // Contract negatives.
      const blankSubject = await request.post(`${workflowUrl(name)}/notifications`, {
        headers,
        data: { WorkflowNotificationDefWrite: { subject: " " } },
      });
      expect(blankSubject.status(), "blank subject is 400").toBe(400);
      const unknownType = await request.put(transitionNotificationsUrl(name, edge), {
        headers,
        data: {
          WorkflowTransitionNotificationWrite: {
            notificationId: uiDef.notificationId,
            stateRoleRecipientType: "EVERYONE",
          },
        },
      });
      expect(unknownType.status(), "unknown recipient type is 400").toBe(400);
      const missingDef = await request.put(transitionNotificationsUrl(name, edge), {
        headers,
        data: {
          WorkflowTransitionNotificationWrite: { notificationId: 99999999 },
        },
      });
      expect(missingDef.status(), "unknown definition is 404").toBe(404);
      const detachMissing = await request.delete(
        `${transitionNotificationsUrl(name, edge).split("?")[0]}/99999999?${new URLSearchParams({
          from: edge.from,
          label: edge.label,
          ...(edge.to ? { to: edge.to } : {}),
        }).toString()}`,
        { headers },
      );
      expect(detachMissing.status(), "unknown attachment is 404").toBe(404);

      guards.assertClean();
    } finally {
      await request.delete(workflowUrl(name), { headers });
    }
  });

  test("packaged Default Workflow notifications stay read-only", async ({ page, request }) => {
    test.setTimeout(120_000);
    const guards = attachConsoleGuards(page);
    const headers = jsonHeaders();

    const forbidden = await request.post(`${workflowUrl("Default Workflow")}/notifications`, {
      headers,
      data: {
        WorkflowNotificationDefWrite: {
          subject: "Should not save",
          description: "packaged",
        },
      },
    });
    expect(forbidden.status(), "packaged workflow write is 403").toBe(403);

    await loginAsAdmin(page);
    await page.goto(developerWorkflowsUrl(), { waitUntil: "networkidle" });
    await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
      timeout: 20_000,
    });
    await page
      .locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", "Default Workflow"))
      .click();
    await expect(page.locator('[data-testid="developer-wf-detail"]')).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('[data-testid="developer-wf-tab-notifications"]').click();
    await expect(page.locator('[data-testid="developer-wf-notif-section"]')).toBeVisible();
    await expect(page.locator('[data-testid="developer-wf-notif-add"]')).toHaveCount(0);

    guards.assertClean();
  });
});
