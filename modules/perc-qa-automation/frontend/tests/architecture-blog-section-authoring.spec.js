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
 * Architecture SPA first-class blog section authoring (#8396, parent #4530).
 *
 * Live H2 proof:
 *  1. provision blog base templates for a sample site when needed (Design #8343
 *     REST, idempotent — reuses existing eligible templates);
 *  2. Create blog section in Navigation (blog index + blog post template
 *     pickers) → POST /section/create sectionType=blog HTTP 200 and the new
 *     node appears with the Blog badge;
 *  3. Blog section properties dialog edits title / description / post template
 *     → POST /section/updateBlog persists and the tree refreshes;
 *  4. Blog posts dialog lists posts and quick-creates a post with the bound
 *     blog post template → POST /pagemanagement/page HTTP 200, the post rows
 *     reload, and the editor handoff does not raise page errors.
 *  5. (#8443) Regular-only actions (Rename / Convert to folder / Folder ACL)
 *     stay disabled for a blog, and the Create blog / Blog properties dialogs
 *     close when the selected site changes in the Site picker.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/architecture-blog-section-authoring.spec.js
 *
 * QA mode: perc-devctl qa-up --cell-suffix 8396 → qa-health → TEST_CMS_URL +
 * ADMIN_* + PERC_QA_CELL_SUFFIX=8396 → test:surface → qa-down.
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const {
  architectureSpaUrl,
  siteListUrl,
  sectionTreeUrl,
  siteNamesFromPayload,
  firstSampleDemoSite,
  isKnownArchitectureConsoleNoise,
} = require("./helpers/architecture-create-section");

function servicesUrl(path) {
  const root = String(BASE_URL || "").replace(/\/+$/, "");
  return `${root}/Rhythmyx/services${path}`;
}

/**
 * Pull template ids out of a template summary payload (Jackson root-wrapped or
 * bare array). Mirrors the SPA unwrap for the readonly/site template catalogs.
 */
function extractTemplateIds(payload) {
  const ids = [];
  const visit = (node) => {
    if (node == null) return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node !== "object") return;
    const id = node.id ?? node.Id ?? node.templateId ?? node.TemplateId;
    const name =
      node.name ??
      node.Name ??
      node.label ??
      node.Label ??
      node.templateName ??
      node.templateLabel;
    if (id != null && String(id).trim() && name != null) {
      const value = String(id).trim();
      if (value !== "0" && !ids.includes(value)) {
        ids.push(value);
      }
      return;
    }
    for (const v of Object.values(node)) {
      visit(v);
    }
  };
  visit(payload);
  return ids;
}

async function firstSourceTemplateId(request, siteName) {
  const siteResp = await request.get(
    servicesUrl(`/sitemanage/sitetemplates/templates/${encodeURIComponent(siteName)}`),
  );
  if (siteResp.ok()) {
    const siteIds = extractTemplateIds(await siteResp.json());
    if (siteIds.length > 0) {
      return siteIds[0];
    }
  }
  const readonlyResp = await request.get(
    servicesUrl("/pagemanagement/template/summary/all/readonly"),
  );
  if (!readonlyResp.ok()) {
    throw new Error(
      `readonly template catalog failed: HTTP ${readonlyResp.status()}`,
    );
  }
  const readonlyIds = extractTemplateIds(await readonlyResp.json());
  if (readonlyIds.length === 0) {
    throw new Error("no layout template available for blog base provisioning");
  }
  return readonlyIds[0];
}

async function provisionBlogBaseTemplates(request, siteName) {
  const sourceId = await firstSourceTemplateId(request, siteName);
  const resp = await request.post(
    servicesUrl("/sitemanage/sitetemplates/blog-base-templates"),
    {
      data: {
        BlogBaseTemplates: {
          siteId: siteName,
          indexSourceTemplateId: sourceId,
          postSourceTemplateId: sourceId,
          indexTemplateName: "BlogIndexBase",
          postTemplateName: "BlogPostBase",
        },
      },
    },
  );
  if (!resp.ok()) {
    throw new Error(
      `blog base template provisioning failed: HTTP ${resp.status()} ${await resp.text()}`,
    );
  }
  return resp.json();
}

async function siteBlogRow(request, siteName, title) {
  const resp = await request.get(
    servicesUrl(`/sitemanage/section/blogs/${encodeURIComponent(siteName)}`),
  );
  if (!resp.ok()) {
    return null;
  }
  const data = await resp.json();
  let rows = [];
  if (Array.isArray(data)) {
    rows = data;
  } else if (data && typeof data === "object") {
    const wrapped =
      data.SiteBlogProperties ?? data.siteBlogProperties ?? data;
    rows = Array.isArray(wrapped) ? wrapped : wrapped ? [wrapped] : [];
  }
  return (
    rows.find(
      (row) =>
        row &&
        String(row.title || "").trim() === title &&
        String(row.id || "").trim(),
    ) ?? null
  );
}

test.describe("Architecture blog section authoring (#8396)", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(240_000);
    await loginAsAdmin(page);
  });

  test("creates, edits properties, and lists/creates posts @smoke @ui", async ({
    page,
  }) => {
    const consoleErrors = [];
    page.on("pageerror", (err) => {
      consoleErrors.push(String(err && err.message ? err.message : err));
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });

    const sitesResp = await page.request.get(siteListUrl(BASE_URL));
    expect(sitesResp.status(), "site list must be HTTP 200").toBe(200);
    const names = siteNamesFromPayload(await sitesResp.json());
    const site = firstSampleDemoSite(names);
    expect(site, `QA cell must list a sample site; got ${JSON.stringify(names)}`).toBeTruthy();

    // 1. Ensure the site has eligible blog index / post templates.
    await provisionBlogBaseTemplates(page.request, site);

    // 2. Open Navigation for the site.
    await page.goto(architectureSpaUrl(BASE_URL, { site }), {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("perc-architecture-shell")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("architecture-tree-panel")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("architecture-blog-note")).toContainText(
      /first-class/i,
    );
    await expect(page.getByTestId("architecture-blog-note")).not.toContainText(
      /remains outside this editor/i,
    );
    const treeItems = page.locator(
      '[data-testid="architecture-nav-tree"] [role="treeitem"]',
    );
    await expect(treeItems.first()).toBeVisible({ timeout: 30_000 });

    // 3. Create blog section with index + post template pickers.
    const createBlogBtn = page.getByTestId("architecture-action-create-blog");
    await expect(createBlogBtn).toBeEnabled({ timeout: 20_000 });
    await createBlogBtn.click();
    const createDialog = page.getByTestId("architecture-create-blog-dialog");
    await expect(createDialog).toBeVisible({ timeout: 15_000 });

    const indexSel = page.getByTestId("architecture-create-blog-index-template");
    const postSel = page.getByTestId("architecture-create-blog-post-template");
    await expect(indexSel).toBeEnabled({ timeout: 30_000 });
    await expect(postSel).toBeEnabled({ timeout: 30_000 });
    expect(
      await indexSel.locator("option").count(),
      "blog index template picker must offer eligible templates",
    ).toBeGreaterThan(0);
    expect(
      await postSel.locator("option").count(),
      "blog post template picker must offer eligible templates",
    ).toBeGreaterThan(0);

    const stamp = Date.now();
    const title = `QA8396 Blog ${stamp}`;
    await page.getByTestId("architecture-create-blog-title").fill(title);

    const createPostPromise = page.waitForRequest(
      (req) =>
        req.method() === "POST" &&
        /\/section\/create(\/|\?|$)/.test(req.url()) &&
        !/createSection/i.test(req.url()),
      { timeout: 30_000 },
    );
    await page.getByTestId("architecture-create-blog-submit").click();
    const createReq = await createPostPromise;
    const createResp = await createReq.response();
    expect(
      createResp && createResp.status(),
      "POST /section/create must be HTTP 200 for a blog section",
    ).toBe(200);
    const createBody = createReq.postDataJSON();
    const createWire =
      createBody && createBody.CreateSiteSection
        ? createBody.CreateSiteSection
        : createBody;
    expect(createWire.sectionType).toBe("blog");
    expect(String(createWire.templateId || "").trim().length).toBeGreaterThan(0);
    expect(
      String(createWire.blogPostTemplateId || "").trim().length,
    ).toBeGreaterThan(0);
    expect(createWire.copyTemplates).toBe(true);

    await expect(createDialog).toHaveCount(0, { timeout: 30_000 });
    const blogItem = page.getByRole("treeitem", {
      name: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
    });
    await expect(blogItem).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(
        async () => {
          const row = await siteBlogRow(page.request, site, title);
          return row ? row.id : "";
        },
        { timeout: 30_000, message: "new blog section not listed by /section/blogs" },
      )
      .not.toBe("");

    await blogItem.click();
    await expect(
      page
        .locator('[data-testid^="nav-tree-badge-"]')
        .filter({ hasText: /blog/i })
        .first(),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByTestId("architecture-action-blog-posts"),
    ).toBeEnabled({ timeout: 15_000 });
    // Regular-only actions stay gated for a blog (#8443; legacy blogs whose
    // navon still reads "section" are covered by Vitest against the site
    // blog list — a live legacy navon cannot be minted via product APIs).
    await expect(page.getByTestId("architecture-action-rename")).toBeDisabled();
    await expect(
      page.getByTestId("architecture-action-convert-to-folder"),
    ).toBeDisabled();
    await expect(
      page.getByTestId("architecture-action-folder-acl"),
    ).toBeDisabled();

    // 4. Edit blog section properties (title, description, post template).
    await page.getByTestId("architecture-action-properties").click();
    const propsDialog = page.getByTestId("architecture-blog-properties-dialog");
    await expect(propsDialog).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(
        async () =>
          (
            await page
              .getByTestId("architecture-blog-properties-title")
              .inputValue()
              .catch(() => "")
          ).trim(),
        { timeout: 15_000, message: "blog properties title did not load" },
      )
      .toBe(title);
    const editedTitle = `${title} Edited`;
    await page
      .getByTestId("architecture-blog-properties-title")
      .fill(editedTitle);
    const description = `Night 8396 description ${stamp}`;
    await page
      .getByTestId("architecture-blog-properties-description")
      .fill(description);
    const propsPostSel = page.getByTestId(
      "architecture-blog-properties-post-template",
    );
    await expect(propsPostSel).toBeEnabled({ timeout: 20_000 });

    const updatePromise = page.waitForRequest(
      (req) =>
        req.method() === "POST" &&
        /\/section\/updateBlog(\/|\?|$)/.test(req.url()),
      { timeout: 30_000 },
    );
    await page.getByTestId("architecture-blog-properties-submit").click();
    const updateReq = await updatePromise;
    const updateResp = await updateReq.response();
    expect(
      updateResp && updateResp.status(),
      "POST /section/updateBlog must be HTTP 200",
    ).toBe(200);
    await expect(propsDialog).toHaveCount(0, { timeout: 30_000 });
    await expect
      .poll(
        async () => {
          const row = await siteBlogRow(page.request, site, editedTitle);
          return row ? String(row.description || "") : "";
        },
        {
          timeout: 30_000,
          message: "blog title/description update not visible in /section/blogs",
        },
      )
      .toContain(description);

    // 4b. Reopening the dialog reseeds the form from the reloaded blog,
    // including description (seedKey covers description, #8448).
    const refreshedItem = page.getByRole("treeitem", {
      name: new RegExp(editedTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
    });
    await expect(refreshedItem).toBeVisible({ timeout: 30_000 });
    await refreshedItem.click();
    await expect(
      page.getByTestId("architecture-action-properties"),
    ).toBeEnabled({ timeout: 15_000 });
    await page.getByTestId("architecture-action-properties").click();
    await expect(propsDialog).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(
        async () =>
          page
            .getByTestId("architecture-blog-properties-description")
            .inputValue()
            .catch(() => ""),
        {
          timeout: 15_000,
          message: "blog properties description did not reseed on reopen",
        },
      )
      .toBe(description);
    await page.getByTestId("architecture-blog-properties-cancel").click();
    await expect(propsDialog).toHaveCount(0, { timeout: 15_000 });

    // 5. List posts and quick-create a post with the bound blog post template.
    const editedItem = page.getByRole("treeitem", {
      name: new RegExp(editedTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
    });
    await expect(editedItem).toBeVisible({ timeout: 30_000 });
    await editedItem.click();
    await expect(
      page.getByTestId("architecture-action-blog-posts"),
    ).toBeEnabled({ timeout: 15_000 });
    await page.getByTestId("architecture-action-blog-posts").click();
    const postsDialog = page.getByTestId("architecture-blog-posts-dialog");
    await expect(postsDialog).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByTestId("architecture-blog-posts-loading"),
    ).toHaveCount(0, { timeout: 30_000 });

    const postTitle = `QA8396 Post ${stamp}`;
    await page.getByTestId("architecture-blog-post-title-input").fill(postTitle);
    const pageCreatePromise = page.waitForRequest(
      (req) =>
        req.method() === "POST" && /\/pagemanagement\/page(\/|\?|$)/.test(req.url()),
      { timeout: 30_000 },
    );
    await page.getByTestId("architecture-blog-post-create-submit").click();
    const pageReq = await pageCreatePromise;
    const pageResp = await pageReq.response();
    expect(
      pageResp && pageResp.status(),
      "POST /pagemanagement/page must create the blog post",
    ).toBe(200);

    await expect
      .poll(
        async () =>
          page.getByTestId("architecture-blog-posts-dialog").textContent(),
        { timeout: 30_000, message: "new blog post not listed in Blog posts dialog" },
      )
      .toContain(postTitle);

    await page.screenshot({
      path: "test-results/live-proof-8396-blog-authoring.png",
    });

    await page.getByTestId("architecture-blog-posts-close").click();
    await expect(postsDialog).toHaveCount(0);

    // 6. (#8443) Blog dialogs close when the selected site changes.
    await editedItem.click();
    await expect(page.getByTestId("architecture-action-rename")).toBeDisabled();
    await expect(
      page.getByTestId("architecture-action-convert-to-folder"),
    ).toBeDisabled();
    await expect(
      page.getByTestId("architecture-action-folder-acl"),
    ).toBeDisabled();
    await page.screenshot({
      path: "test-results/live-proof-8443-legacy-blog-gating.png",
    });

    // Pick another listed site whose tree loads, so the site switches below
    // exercise only the dialog reset (not a broken sample tree).
    let otherSite = "";
    for (const candidate of names.filter((n) => n !== site)) {
      const treeResp = await page.request.get(
        sectionTreeUrl(BASE_URL, candidate),
      );
      if (treeResp.ok()) {
        otherSite = candidate;
        break;
      }
    }
    expect(
      otherSite,
      "QA cell must list a second site with a loadable tree",
    ).toBeTruthy();

    await page.getByTestId("architecture-action-create-blog").click();
    await expect(createDialog).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("architecture-site-select").selectOption(otherSite);
    await expect(createDialog).toHaveCount(0, { timeout: 15_000 });

    await page.getByTestId("architecture-site-select").selectOption(site);
    const editedItemAgain = page.getByRole("treeitem", {
      name: new RegExp(editedTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"),
    });
    await expect(editedItemAgain).toBeVisible({ timeout: 30_000 });
    await editedItemAgain.click();
    await page.getByTestId("architecture-action-properties").click();
    await expect(propsDialog).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("architecture-site-select").selectOption(otherSite);
    await expect(propsDialog).toHaveCount(0, { timeout: 15_000 });

    expect(
      consoleErrors.filter((e) => !isKnownArchitectureConsoleNoise(e)),
    ).toEqual([]);
  });
});
