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
 * Admin → Workflow step editor parity with Developer (#8401 fields, #8544).
 *
 * The Admin workflow editor maps, displays, and edits a step's publishing
 * eligibility (`contentValidValue` y/n/i/u/x), `description`, and
 * `sortOrder`; saving persists them through the per-step endpoints and a
 * reload round-trip shows the same values.
 *
 * Surface-filtered QA:
 *   perc-devctl qa-up
 *   python docker/scripts/perc-devctl.py qa-health
 *   cd modules/perc-qa-automation/frontend
 *   TEST_CMS_URL=… ADMIN_USERNAME=Admin ADMIN_PASSWORD=… \
 *     npm run test:surface -- --path tests/admin-workflow-step-parity.spec.js
 *   qa-health again after any hot-deploy / restart
 *
 * Tags: @workflow-admin @administration @8544
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, adminBasicAuthHeaders, BASE_URL } = require("./helpers/auth");

function uniqueWorkflowName(prefix) {
  return `${prefix} ${Date.now()}`.slice(0, 50);
}

async function openAdminWorkflow(page) {
  await page.goto(`${BASE_URL}/cm/app/index.jsp?view=admin`);
  const adminShell = page.locator("[data-testid='perc-admin-shell']");
  await expect(adminShell).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("tab-workflow").click();
  await expect(page.locator("[data-testid='perc-workflow-section']")).toBeVisible({
    timeout: 30_000,
  });
}

test.describe("Admin Workflow step publishing eligibility / description / sort order (#8544)", () => {
  test(
    "step fields persist through save and reload round-trip",
    { tag: ["@workflow-admin", "@administration", "@8544"] },
    async ({ page }) => {
      test.setTimeout(180_000);
      const workflowName = uniqueWorkflowName("Parity8544");
      const stepName = "ReviewStep8544";

      await loginAsAdmin(page);
      try {
        await openAdminWorkflow(page);

        // Create a workflow with one fully-specified step.
        await page.getByTestId("create-workflow-button").click();
        await expect(page.getByTestId("perc-workflow-editor")).toBeVisible();
        await page.getByTestId("workflow-name-input").fill(workflowName);
        await page.getByTestId("add-step-button").click();
        await page.getByTestId("step-name-input").fill(stepName);
        await page.getByTestId("step-description-input").fill("Parity review step");
        await page.getByTestId("step-content-valid-select").selectOption("y");
        await page.getByTestId("step-sort-order-input").fill("42");
        await page.getByTestId("save-step-button").click();

        // The new workflow starts from the base template steps, so locate
        // the created step by name rather than assuming row index 0.
        const newRow = page.locator("tr").filter({ hasText: stepName });
        await expect(newRow).toContainText("Parity review step");
        await expect(newRow).toContainText("Public");
        await expect(newRow).toContainText("42");

        await page.getByTestId("save-workflow-button").click();
        await expect(page.getByTestId("perc-workflow-section")).toBeVisible({
          timeout: 30_000,
        });
        await expect(
          page.getByTestId(`workflow-row-${workflowName}`),
        ).toBeVisible({ timeout: 30_000 });

        // Reload round-trip: reopen the editor and confirm stored fields.
        await page.getByTestId(`edit-wf-${workflowName}`).click();
        await expect(page.getByTestId("perc-workflow-editor")).toBeVisible();
        const reloadedRow = page.locator("tr").filter({ hasText: stepName });
        await expect(reloadedRow).toContainText("Parity review step");
        await expect(reloadedRow).toContainText("Public");
        await expect(reloadedRow).toContainText("42");

        // #8846: step reorder controls resolve their accessible labels from
        // the CmsUi TMX catalog (workflowadmin.steps.move_up/move_down).
        await expect(
          reloadedRow.getByRole("button", { name: "Move Up" }),
        ).toBeVisible();
        await expect(
          reloadedRow.getByRole("button", { name: "Move Down" }),
        ).toBeVisible();

        await reloadedRow.getByRole("button", { name: "Edit" }).click();
        await expect(page.getByTestId("step-description-input")).toHaveValue(
          "Parity review step",
        );
        await expect(page.getByTestId("step-content-valid-select")).toHaveValue("y");
        await expect(page.getByTestId("step-sort-order-input")).toHaveValue("42");

        // Erlang BLOCK regression (#8544): renaming a step must persist as
        // an in-place update. The old create+delete plan persisted a
        // duplicate step, then the delete of the connected original 409'd.
        const renamedStepName = "RenamedStep8544";
        await page.getByTestId("step-name-input").fill(renamedStepName);
        await page.getByTestId("save-step-button").click();
        await page.getByTestId("save-workflow-button").click();
        await expect(page.getByTestId("perc-workflow-section")).toBeVisible({
          timeout: 30_000,
        });
        await page.getByTestId(`edit-wf-${workflowName}`).click();
        await expect(page.getByTestId("perc-workflow-editor")).toBeVisible();
        const renamedRow = page.locator("tr").filter({ hasText: renamedStepName });
        await expect(renamedRow).toContainText("Parity review step");
        await expect(renamedRow).toContainText("Public");
        await expect(
          page.locator("tr").filter({ hasText: stepName }),
        ).toHaveCount(0);

        // Erlang BLOCK regression (#8544): the saves above must not have
        // destroyed the template's transition configuration. The graph
        // still carries Reject (and Submit) edges after metadata saves,
        // the field edit, and the rename.
        const graphRes = await page.request.get(
          `${BASE_URL}/services/workflows/${encodeURIComponent(workflowName)}/graph`,
          { headers: adminBasicAuthHeaders() },
        );
        expect(graphRes.ok(), `graph GET status ${graphRes.status()}`).toBeTruthy();
        const graphPayload = await graphRes.json();
        const graph = graphPayload.WorkflowGraph ?? graphPayload;
        const labels = (graph.edges ?? []).map((e) =>
          String(e.label ?? "").toLowerCase(),
        );
        expect(labels).toContain("reject");
        expect(labels).toContain("submit");
      } finally {
        // Best-effort cleanup: delete the scratch workflow via the public
        // REST association root, ignoring cleanup failures.
        await page
          .request.delete(
            `${BASE_URL}/services/workflows/${encodeURIComponent(workflowName)}`,
          )
          .catch(() => null);
      }
    },
  );
});
