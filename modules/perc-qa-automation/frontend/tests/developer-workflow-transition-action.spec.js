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
 * Developer → Workflows: transition action (IPSWorkflowAction) assignment & readback (#8178 /
 * parent #1690).
 *
 * Surface-filtered QA:
 * <pre>
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… TEST_DB_TYPE=h2 TEST_PRODUCT=cms \
 *     npm run test:surface -- --path tests/developer-workflow-transition-action.spec.js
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
      expect(unexpectedConsole, `console error: ${unexpectedConsole.join(" | ")}`).toEqual([]);
    },
  };
}

async function openWorkflowsCatalog(page) {
  await page.goto(developerWorkflowsUrl(), { waitUntil: "networkidle" });
  await expect(page.locator('[data-testid="nav-developer"]')).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-testid="tab-developer-workflows"]')).toBeVisible({
    timeout: 15_000,
  });
}

function jsonHeaders() {
  return {
    ...adminBasicAuthHeaders(),
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

function graphUrl(name) {
  return `${BASE_URL}/Rhythmyx/services/workflows/${encodeURIComponent(name)}/graph`;
}

function graphPayload(body) {
  return body && body.WorkflowGraph ? body.WorkflowGraph : body || {};
}

function graphEdges(body) {
  const graph = graphPayload(body);
  return Array.isArray(graph.edges) ? graph.edges : [];
}

function edgeText(edge) {
  return `${edge.from} — ${edge.label} → ${edge.to}`;
}

async function openCreatedWorkflow(page, name) {
  await loginAsAdmin(page);
  await openWorkflowsCatalog(page);
  await page
    .locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", name))
    .click();
  await expect(page.locator('[data-testid="developer-wf-detail"]')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.locator('[data-testid="developer-wf-graph-kind"]')).toContainText(
    /Custom workflow/i,
  );
}

async function createWorkflow(request, name, description) {
  const created = await request.post(`${BASE_URL}/Rhythmyx/services/workflows`, {
    headers: jsonHeaders(),
    data: { WorkflowCreate: { name, description } },
  });
  expect(created.status(), await created.text()).toBe(200);
}

test.describe("Developer workflow transition action (#8178)", () => {
  test("Admin assigns a registered workflow action on a regular transition and it reads back after reload", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const guards = attachConsoleGuards(page);
    const headers = jsonHeaders();
    const name = uniqueWorkflowName("Nightly Act");
    await createWorkflow(request, name, "transition action readback");

    const graphRes = await request.get(graphUrl(name), { headers });
    expect(graphRes.status()).toBe(200);
    const before = await graphRes.json();
    const actions = graphPayload(before).transitionActions || [];
    expect(actions.length, JSON.stringify(before)).toBeGreaterThan(0);
    const target = graphEdges(before).find((edge) => edge && edge.aging !== true);
    expect(target, JSON.stringify(before)).toBeTruthy();
    const initialAction = target.transitionAction || "";
    const chosen = actions.find((action) => action !== initialAction) || actions[0];

    await openCreatedWorkflow(page, name);
    const edgeRow = page
      .locator('[data-testid="developer-wf-graph-edges"] li')
      .filter({ hasText: edgeText(target) });
    await expect(edgeRow).toBeVisible();
    const badge = edgeRow.locator("[data-transition-action]");
    await expect(badge).toHaveAttribute("data-transition-action", initialAction);

    await edgeRow
      .locator('button[data-testid^="developer-wf-graph-action-edit-"]')
      .click();
    const picker = page.locator('[data-testid="developer-wf-action-value"]');
    await expect(picker).toBeVisible();
    const optionValues = await picker.locator("option").evaluateAll((opts) =>
      opts.map((o) => o.value),
    );
    expect(optionValues).toContain(chosen);
    expect(optionValues[0]).toBe("");
    await picker.selectOption(chosen);
    await page.locator('[data-testid="developer-wf-action-save"]').click();
    await expect(page.locator('[data-testid="developer-wf-graph-notice"]')).toContainText(
      /Transition action saved/i,
      { timeout: 30_000 },
    );
    await expect(badge).toHaveAttribute("data-transition-action", chosen);

    const savedRes = await request.get(graphUrl(name), { headers });
    expect(savedRes.status()).toBe(200);
    const saved = graphEdges(await savedRes.json()).find(
      (edge) =>
        edge &&
        edge.aging !== true &&
        edge.from === target.from &&
        edge.label === target.label &&
        edge.to === target.to,
    );
    expect(saved && saved.transitionAction).toBe(chosen);

    await page.locator('[data-testid="developer-wf-back"]').click();
    await page
      .locator(catalogOpenByExactName("developer-wf-open", "data-wf-name", name))
      .click();
    const reloadedRow = page
      .locator('[data-testid="developer-wf-graph-edges"] li')
      .filter({ hasText: edgeText(target) });
    const reloaded = reloadedRow.locator("[data-transition-action]");
    await expect(reloaded).toHaveAttribute("data-transition-action", chosen, {
      timeout: 30_000,
    });

    await reloadedRow
      .locator('button[data-testid^="developer-wf-graph-action-edit-"]')
      .click();
    await page.locator('[data-testid="developer-wf-action-value"]').selectOption("");
    await page.locator('[data-testid="developer-wf-action-save"]').click();
    await expect(reloaded).toHaveAttribute("data-transition-action", "", { timeout: 30_000 });
    guards.assertClean();
  });

  test("Admin assigns a registered workflow action on an aging transition and it reads back", async ({
    page,
    request,
  }) => {
    test.setTimeout(180_000);
    const guards = attachConsoleGuards(page);
    const headers = jsonHeaders();
    const name = uniqueWorkflowName("Nightly ActAge");
    await createWorkflow(request, name, "aging transition action readback");

    const graphRes = await request.get(graphUrl(name), { headers });
    expect(graphRes.status()).toBe(200);
    const before = await graphRes.json();
    const actions = graphPayload(before).transitionActions || [];
    expect(actions.length, JSON.stringify(before)).toBeGreaterThan(0);
    const chosen = actions[0];

    const agingRes = await request.post(
      `${BASE_URL}/Rhythmyx/services/workflows/${encodeURIComponent(name)}/aging-transitions`,
      {
        headers,
        data: {
          WorkflowAgingTransitionWrite: {
            from: "Draft",
            to: "Review",
            intervalMinutes: 15,
          },
        },
      },
    );
    expect(agingRes.status(), await agingRes.text()).toBe(200);
    const afterCreate = await agingRes.json();
    const agingEdge = graphEdges(afterCreate).find(
      (edge) =>
        edge &&
        edge.aging === true &&
        edge.from === "Draft" &&
        edge.to === "Review" &&
        edge.intervalMinutes === 15,
    );
    expect(agingEdge, JSON.stringify(afterCreate)).toBeTruthy();

    await openCreatedWorkflow(page, name);
    const agingRow = page
      .locator('[data-testid^="developer-wf-aging-edge-"]')
      .filter({ hasText: edgeText(agingEdge) });
    await expect(agingRow).toBeVisible();
    const badge = agingRow.locator("[data-transition-action]");
    await expect(badge).toHaveAttribute("data-transition-action", "");
    await agingRow
      .locator('button[data-testid^="developer-wf-aging-action-edit-"]')
      .click();
    await page.locator('[data-testid="developer-wf-action-value"]').selectOption(chosen);
    await page.locator('[data-testid="developer-wf-action-save"]').click();
    await expect(page.locator('[data-testid="developer-wf-graph-notice"]')).toContainText(
      /Transition action saved/i,
      { timeout: 30_000 },
    );
    const savedRes = await request.get(graphUrl(name), { headers });
    expect(savedRes.status()).toBe(200);
    const savedAging = graphEdges(await savedRes.json()).find(
      (edge) =>
        edge &&
        edge.aging === true &&
        edge.from === "Draft" &&
        edge.to === "Review" &&
        edge.intervalMinutes === 15,
    );
    expect(savedAging && savedAging.transitionAction).toBe(chosen);
    guards.assertClean();
  });
});
