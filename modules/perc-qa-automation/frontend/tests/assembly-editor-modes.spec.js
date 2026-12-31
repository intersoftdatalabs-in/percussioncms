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
 * Assembly host — unified Page Visual Editor session (spec 998 Phase 3,
 * T011–T013 / #8966): Content/Layout/Style mode tabs over one
 * checkout/dirty/autosave/save/discard lifecycle, inline image alt-text and
 * choice-field editing in Content mode, autosave draft restore after
 * reload, and page region/style overrides (#8967, T014–T015) with
 * locked-template-region protection.
 *
 * <p>Tags: {@code @assembly-editor-modes} {@code @explorer-active-assembly}</p>
 *
 * <p>Spec 998 T016–T017 (#8968) adds chrome coverage for page metadata/SEO
 * updates, workflow transitions through the shared workflow panel, embedded
 * revision compare, and Publish Now.</p>
 *
 * <p>Spec 998 FR-009 (#9196) adds scheduled-transitions chrome coverage:
 * the shared EditorScheduledTransitionsPanel toggle lists embargo/expiry and
 * its Set/Clear dialogs persist through getitemdates/setitemdates without
 * clobbering the unified dirty session.</p>
 *
 * <p>Spec 998 T018–T020 (#8969) adds shared vs. local asset badges,
 * promote/detach, usage impact, and shared-asset drop placement in Layout
 * mode (route-mocked Pages REST asset operations, stateful scopes).</p>
 *
 * <p>Spec 998 FR-010 (#9197) adds inline widget-asset binary/image upload in
 * Layout mode: local upload with immediate preview refresh, client validation
 * and server-error inline feedback, and the shared-asset warning before
 * mutating a shared asset with the detach link.</p>
 *
 * <p>Spec 998 (#9244) adds the live-preview responsive viewport switcher
 * (Desktop/Tablet/Mobile/Custom widths on the real preview iframe) and
 * bounded Layout/Style override undo/redo buttons + Ctrl/Cmd shortcuts.</p>
 *
 * <p>#9218 keeps the axe scans scoped to the full {@code assembly-host} root
 * and asserts the Layout-mode widget move buttons keep their visible
 * "Move up"/"Move down" text in the accessible name (WCAG 2.5.3).</p>
 *
 * <p>#9277 adds the companion item panels from the visual editor chrome:
 * delegation (assignee change), workflow history, related content, and
 * page site impact toggles mount the same shared panels the Content
 * Editor shows, loading only when opened and preserving unsaved edits.</p>
 *
 * <p>#9321 mounts the Content Editor workflow dialogs in the visual editor
 * chrome: the ad-hoc assignee editor + confirm dialog, the quick
 * Approve/Reject bar and comment confirm, and the incremental-queue
 * approve/unapprove/remove dialogs, all preserving unsaved edits.</p>
 *
 * <p>#9323 adds accessible drag-and-drop widget reorder in Layout mode
 * (drop indicator, layout undo/redo history, shared-asset drop
 * coexistence, and locked-region guards).</p>
 *
 * <p>#9370 extends Layout mode with cross-region widget drag-and-drop
 * moves (row and region-append drops, keyboard move-to-region picker,
 * locked-target rejection) and in-region widget duplicate, both wired
 * into the bounded layout undo/redo history with live announcements.</p>
 *
 * <p>#9367 adds the Content Editor item-level publishing actions to the
 * visual editor session bar: Stage, Remove from staging, Take down (linked
 * pages listed on the confirm), and Publishing history (read-only dialog),
 * all confirming through the in-app dialog and preserving unsaved drafts.</p>
 *
 * <p>#9368 mounts the Content Editor item lifecycle actions in the visual
 * editor chrome: rename with field/path refresh, move via the shared
 * destination picker, copy to folder, new copy / promotable version with
 * new-id landing, and recycle to the Explorer folder, all behind the
 * unsaved-changes confirm and hidden in Preview only.</p>
 *
 * <p>#9423 asserts a pending widget-asset detach that completes after an
 * in-app item switch neither reloads the previous item's layout overrides
 * nor paints its result notice on the new item.</p>
 *
 * <p>#9369 mounts revision restore / promote and force check-in in the
 * visual editor chrome: the restore toggle loads the revision list only
 * when opened, restore/promote confirm in-app then refresh content and
 * preview, and force check-in is offered only for another user's
 * checkout behind an owner-naming confirm. Slot mutations serialize
 * with revision writes (round 5): while a restore confirm/write owns
 * the item the slot Move controls lock and send nothing.</p>
 *
 * <p>#9404 adds the unsaved-changes review drawer over the Content-mode
 * dirty session: old→new rows from the Review changes control, per-field
 * revert (painted overlay + autosave draft) and bulk revert, all
 * client-side with no fields PUT.</p>
 *
 * <p>#9473 defines the per-field revert fallback for a non-owner
 * (snippet) row whose baseline snapshot entry is missing (the snippet
 * node appeared after the post-paint snapshot): the revert is refused
 * with an announced reason and the painted value is left unchanged —
 * never the page owner's same-named stored value.</p>
 *
 * <p>#9488 adds the unlocked-region widget inspector in Layout mode
 * (widget name/description, key/value Properties and CSS properties,
 * and the region CSS class), saving through the scoped
 * layout-style-overrides PUT while locked template regions stay
 * read-only.</p>
 *
 * <p>#9661 adds persisted page-template switching from the visual
 * editor: the Change page template dialog (distinct from the
 * preview-only selector) warns about saved page-owned overrides that
 * may not map onto the target, cancel writes nothing, and confirm
 * persists through changeTemplate with fields/overrides/preview
 * refresh (route-mocked catalog, fields, layout XML, and PUT).</p>
 *
 * <p>#9664 adds the Assembly Compare one-click draft-vs-published preset
 * with Draft/Published badges on the revision selects and pane headers,
 * plus the inline never-published / single-revision disable reasons.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/assembly-editor-modes.spec.js}
 * from {@code modules/perc-qa-automation/frontend}.</p>
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, loginAsEditor, BASE_URL } = require("./helpers/auth");
const { expectNoSeriousA11yViolations } = require("./helpers/a11y");

/**
 * Captured layout-style-overrides PUT bodies are root-wrapped
 * ({PageLayoutStyleOverrides:{body/head}}) since the #9099 client fix (the
 * CXF/JAXB binder on /rest/pages rejects flat bodies live). Unwrap tolerantly
 * so assertions read the logical payload either way.
 */
function unwrapOverridesPut(raw) {
  const parsed = JSON.parse(raw);
  return parsed?.PageLayoutStyleOverrides || parsed;
}

function assemblySpaUrl(baseUrl, query = "") {
  const root = String(baseUrl || "").replace(/\/$/, "");
  const q = query.startsWith("?") ? query : query ? `?${query}` : "";
  const params = new URLSearchParams(q.startsWith("?") ? q.slice(1) : q);
  params.set("entry", "assembly");
  return `${root}/Rhythmyx/cm/app/spa.jsp?${params.toString()}`;
}

const FIELD_ROWS = [
  { name: "displaytitle", value: "Welcome" },
  { name: "heroImage", value: "hero.jpg" },
  { name: "heroImage_alt", value: "Team photo" },
  { name: "layoutKind", value: "narrow" },
  { name: "sys_title", value: "Home" },
  { name: "page_title", value: "Home page" },
  { name: "page_description", value: "Welcome to the home page" },
  { name: "page_noindex", value: "no" },
];

function fieldsBody() {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "Admin",
    revision: 1,
    fields: FIELD_ROWS.map((row) => ({ ...row })),
  };
}

function previewHtml() {
  // No field marker and no field-value text on the heading: displaytitle
  // must render as a field-bar input here (a marked node — or one whose
  // text equals the field value — would paint inline and hide it).
  return `<!DOCTYPE html><html><body>
    <h1>Assembled page</h1>
  </body></html>`;
}

/**
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<{fieldPuts: string[], pagePuts: string[]}>} captured PUT bodies
 */
async function installAssemblyRoutes(page) {
  const puts = [];
  const pagePuts = [];
  const overrideGets = [];
  const adminPageRequests = [];
  let savedHead = '<meta name="generator" content="perc">';
  const workflowTransitions = [];
  const publishes = [];
  // Spec 998 FR-009 scheduling parity (#9196): stateful item dates so the
  // scheduled-transitions panel Set/Clear refresh reflects saved values.
  const dateGets = [];
  const datePosts = [];
  const scheduleDates = {
    itemId: "42",
    startDate: "09/18/2026 09:00 am",
    endDate: "09/19/2026 10:00 am",
    comments: "",
  };
  // #9277 companion panels: stateful delegation assignees.
  const assigneePosts = [];
  let assignees = ["editor1"];
  // Spec 998 Phase 4 (#8969): stateful widget asset scopes so promote /
  // detach reloads in the host observe the flipped badge.
  const promoteBodies = [];
  const detachUrls = [];
  const binaryRequests = [];
  const binaryState = { failNext: false };
  let previewRenders = 0;
  const assetState = { promoted: false, detached: false };
  // #9423: item 43 override reads and an optional hold on the item 42
  // detach response so a test can navigate away while the mutation is
  // still in flight.
  const overrideGets43 = [];
  let detachHold = null;
  let releaseDetach = null;
  function pageBody() {
    return [
      {
        name: "Header",
        type: "TEMPLATE",
        editable: false,
        widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
      },
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          assetState.promoted
            ? {
                id: "w2",
                name: "Hero",
                type: "hero",
                editable: true,
                scope: "shared",
                asset: {
                  id: "99",
                  name: "shared-hero",
                  folderPath: "Assets/SiteA/shared",
                },
              }
            : {
                id: "w2",
                name: "Hero",
                type: "hero",
                editable: true,
                scope: "local",
                asset: {
                  // Legacy local wire omits the asset id; the panel resolves
                  // it through the widget-asset usage read (#9197).
                  type: "percImageAsset",
                  fields: [{ name: "text", value: "Hero copy" }],
                },
              },
          assetState.detached
            ? {
                id: "w3",
                name: "Text",
                type: "text",
                editable: true,
                scope: "local",
                asset: { name: "text-local-copy" },
              }
            : {
                id: "w3",
                name: "Text",
                type: "text",
                editable: true,
                scope: "shared",
                asset: {
                  id: "98-101-5",
                  name: "shared-text",
                  folderPath: "Assets/SiteA",
                  type: "percImageAsset",
                  workflow: { checkedOutUser: "Admin" },
                },
              },
        ],
      },
      // #9370: second unlocked region so cross-region move/duplicate
      // flows have a legal destination distinct from locked Header.
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w5", name: "Side", type: "side", editable: true }],
      },
    ];
  }
  await page.route("**/services/actions/find/templates/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ActionMenuList: [
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 0,
            type: "MENUITEM",
          },
        ],
      }),
    });
  });
  await page.route("**/services/assembly/preview-location**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
    });
  });
  await page.route("**/services/assembly/slot-relationships/canvas**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ownerId: 42, templateId: 7, slots: [] }),
    });
  });
  await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ checkOutUser: "Admin", currentUser: "Admin" }),
    });
  });
  await page.route("**/rest/editor/items/**/checkout", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ checkOutUser: "Admin", currentUser: "Admin" }),
    });
  });
  await page.route("**/services/itemmanagement/workflow/getTransitions/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemStateTransition: {
          itemId: "42",
          stateName: "Draft",
          transitionTriggers: ["Submit"],
        },
      }),
    }),
  );
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    const url = route.request().url();
    if (route.request().method() === "PUT") {
      puts.push(route.request().postData() || "");
    }
    if (url.includes("77-101-5") || url.includes("98-101-5")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          contentId: url.includes("77-101-5") ? "77-101-5" : "98-101-5",
          contentType: "percImageAsset",
          name: url.includes("77-101-5") ? "hero-local" : "shared-text",
          checkoutUser: "Admin",
          revision: 1,
          fields: [{ name: "displaytitle", value: "Image asset" }],
        }),
      });
      return;
    }
    if (/\/fields\/43(?:$|[?#])/.test(url)) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ...fieldsBody(),
          contentId: "43",
          name: "About",
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(fieldsBody()),
    });
  });
  await page.route("**/services/contenttypes/**", async (route) => {
    const url = route.request().url();
    if (url.includes("percImageAsset")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          name: "percImageAsset",
          fields: [
            { name: "displaytitle", label: "Title", control: "sys_EditBox" },
            { name: "img", label: "Hero image", control: "sys_Image" },
            { name: "img_filename", label: "Filename", control: "sys_EditBox" },
          ],
        }),
      });
      return;
    }
    if (url.includes("percRichTextAsset")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          name: "percRichTextAsset",
          fields: [{ name: "text", label: "Text", control: "sys_TextArea" }],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          {
            name: "heroImage",
            label: "Hero image",
            control: "sys_Image",
            required: true,
          },
          { name: "heroImage_alt", label: "Hero image", control: "sys_EditBox" },
          { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
          { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
          { name: "page_title", label: "Browser title", control: "sys_EditBox", required: true },
          { name: "page_description", label: "Description", control: "sys_TextArea" },
          {
            name: "page_noindex",
            label: "No index",
            control: "sys_SingleCheckBox",
            dataType: "boolean",
          },
        ],
      }),
    });
  });
  // Registered last so Playwright matches it before the contenttypes route.
  await page.route("**/controlProperties**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        choices: {
          entries: [
            { value: "narrow", label: "Narrow" },
            { value: "wide", label: "Wide" },
          ],
        },
      }),
    });
  });
  await page.route("**/assembler/render**", async (route) => {
    previewRenders += 1;
    await route.fulfill({ status: 200, contentType: "text/html", body: previewHtml() });
  });
  // Spec 998 T014–T015 (#8967) + author-authorized scoped contract (#9052):
  // Layout/Style panels load/save through
  // GET/PUT /rest/pages/{id}/layout-style-overrides. The administrator-only
  // full-page endpoints are trapped so any regression fails the assertions.
  await page.route("**/rest/pages/42", async (route) => {
    adminPageRequests.push(`${route.request().method()} ${route.request().url()}`);
    await route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ message: "Administrator permission required" }),
    });
  });
  await page.route("**/rest/pages/by-path/**", async (route) => {
    adminPageRequests.push(`${route.request().method()} ${route.request().url()}`);
    await route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ message: "Administrator permission required" }),
    });
  });
  await page.route("**/rest/pages/43/layout-style-overrides", async (route) => {
    overrideGets43.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "43",
        name: "About",
        siteName: "SiteA",
        folderPath: "/About/",
        templateName: "Generic",
        body: [
          {
            name: "Main",
            type: "PAGE",
            editable: true,
            widgets: [
              {
                id: "w43",
                name: "AboutOnly",
                type: "hero",
                editable: true,
              },
            ],
          },
        ],
        head: "",
      }),
    });
  });
  await page.route("**/rest/pages/42/layout-style-overrides", async (route) => {
    if (route.request().method() === "GET") {
      overrideGets.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "42",
          name: "Home",
          siteName: "SiteA",
          folderPath: "/About/",
          templateName: "Generic",
          body: pageBody(),
          head: savedHead,
        }),
      });
      return;
    }
    const raw = route.request().postData() || "";
    pagePuts.push(raw);
    const payload = unwrapOverridesPut(raw);
    if (typeof payload.head === "string") {
      savedHead = payload.head;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "42",
        name: "Home",
        siteName: "SiteA",
        folderPath: "/About/",
        templateName: "Generic",
        body: Array.isArray(payload.body) ? payload.body : pageBody(),
        head: savedHead,
      }),
    });
  });
  // Template theme + widget catalog chains are best-effort in the host;
  // 404s keep the preview CSS-only and the add pickers empty here
  // (Vitest covers the catalog flows).
  await page.route("**/pagemanagement/template/Generic**", async (route) => {
    await route.fulfill({ status: 404, body: "{}" });
  });
  // Widget catalog now serves real options (image + richtext) so shared
  // asset placement compatibility can resolve a definition in the drop test.
  await page.route("**/pagemanagement/widget**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/xml",
      body:
        "<WidgetSummaryList>" +
        "<WidgetSummary><id>img-def</id><name>Image</name><label>Image</label><type>image</type></WidgetSummary>" +
        "<WidgetSummary><id>text-def</id><name>Rich Text</name><label>Rich Text</label><type>richtext</type></WidgetSummary>" +
        "</WidgetSummaryList>",
    });
  });
  // Spec 998 Phase 4 (#8969): widget asset promote/detach/usage operations.
  await page.route("**/rest/pages/42/widgets/w2/asset/promote", async (route) => {
    promoteBodies.push(route.request().postData() || "");
    assetState.promoted = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        assetId: "99",
        name: "shared-hero",
        folderPath: "Assets/SiteA/shared",
        scope: "shared",
      }),
    });
  });
  await page.route("**/rest/pages/42/widgets/w3/asset/detach", async (route) => {
    detachUrls.push(route.request().url());
    if (detachHold) {
      await detachHold;
    }
    assetState.detached = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        assetId: "100",
        name: "text-local-copy",
        scope: "local",
      }),
    });
  });
  await page.route("**/rest/pages/42/widgets/w3/asset/usage", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        assetId: "98",
        name: "shared-text",
        folderPath: "Assets/SiteA",
        scope: "shared",
        usageCount: 2,
        referencingPages: ["Home"],
        referencingTemplates: [],
      }),
    });
  });
  await page.route("**/rest/pages/42/widgets/w2/asset/usage", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        assetId: "77-101-5",
        name: "hero-local",
        scope: "local",
        usageCount: 0,
        referencingPages: [],
        referencingTemplates: [],
      }),
    });
  });
  // Spec 998 FR-010 (#9197): inline widget-asset binary upload
  // ({@code PUT /services/itemmanagement/item/binary/{id}/{field}}).
  await page.route("**/itemmanagement/item/binary/**", async (route) => {
    const url = route.request().url();
    let body = "";
    try {
      body = route.request().postData() || "";
    } catch {
      body = "";
    }
    binaryRequests.push({ url, body });
    if (body.includes("fail.png") || binaryState.failNext) {
      binaryState.failNext = false;
      await route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ message: "Checked out by another user" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemEditorBinaryMeta: {
          contentId: url.includes("77-101-5") ? "77-101-5" : "98-101-5",
          field: "img",
          filename: "pixel.png",
          contentType: "image/png",
          present: true,
        },
      }),
    });
  });
  // Spec 998 T016-T017 (#8968): workflow transition, demand publish, and
  // revision compare endpoints behind the visual editor chrome.
  await page.route(
    "**/itemmanagement/workflow/transitionWithComments/**",
    async (route) => {
      workflowTransitions.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{}",
      });
    },
  );
  await page.route("**/sitemanage/publish/page/**", async (route) => {
    publishes.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.route("**/itemmanagement/item/getitemdates/**", async (route) => {
    dateGets.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ItemDates: { ...scheduleDates } }),
    });
  });
  await page.route("**/itemmanagement/item/setitemdates**", async (route) => {
    datePosts.push(route.request().postData() || "");
    const parsed = JSON.parse(route.request().postData() || "{}");
    const next = parsed.ItemDates || parsed;
    scheduleDates.itemId = String(next.itemId || "42");
    scheduleDates.startDate = next.startDate || "";
    scheduleDates.endDate = next.endDate || "";
    scheduleDates.comments = next.comments || "";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ operation: "Success" }),
    });
  });
  await page.route("**/itemmanagement/item/revisions/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        restorable: true,
        currentRevision: 2,
        revisions: [
          {
            revId: 1,
            lastModifiedDate: "2026-12-01T00:00:00Z",
            lastModifier: "Admin",
            status: "Draft",
          },
          {
            revId: 2,
            lastModifiedDate: "2026-12-02T00:00:00Z",
            lastModifier: "Admin",
            status: "Draft",
          },
        ],
        comments: [
          {
            comment: "Ready for review",
            commenter: "Admin",
            commentType: "Submit",
            commentDate: "2026-12-01",
          },
        ],
      }),
    });
  });
  // #9277 companion panels: delegation assignees, site impact, related local.
  await page.route(
    "**/itemmanagement/workflow/assignees/**",
    async (route) => {
      if (route.request().method() === "POST") {
        const raw = route.request().postData() || "";
        assigneePosts.push(raw);
        const parsed = JSON.parse(raw || "{}");
        const next = parsed.ItemAssignees || parsed;
        if (Array.isArray(next.assignees)) {
          assignees = next.assignees;
        }
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ItemAssignees: { itemId: "42", assignees: [...assignees] },
        }),
      });
    },
  );
  await page.route(
    "**/itemmanagement/item/siteimpact/page/**",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          pages: [
            {
              id: "7",
              name: "Landing",
              path: "/Sites/SiteA/Landing",
              status: "Live",
              type: "percPage",
            },
          ],
          templates: [{ name: "Generic", site: "SiteA" }],
        }),
      });
    },
  );
  await page.route(
    "**/content-explorer/relationships/**/local",
    async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          PSLocalDependencySummary: { count: 0, links: [] },
        }),
      });
    },
  );
  await page.route("**/assembly/revision-compare**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contentId: 42,
        templateId: 7,
        rev1: 1,
        rev2: 2,
        leftPreviewUrl: "",
        rightPreviewUrl: "",
        fields: [
          {
            name: "sys_title",
            label: "Title",
            leftValue: "Home",
            rightValue: "Home v2",
            changed: true,
          },
        ],
        slots: [],
      }),
    });
  });
  return {
    fieldPuts: puts,
    pagePuts,
    overrideGets,
    overrideGets43,
    adminPageRequests,
    workflowTransitions,
    publishes,
    dateGets,
    datePosts,
    assigneePosts,
    promoteBodies,
    detachUrls,
    assetState,
    binaryRequests,
    binaryState,
    previewRenders: () => previewRenders,
    holdDetach() {
      detachHold = new Promise((resolve) => {
        releaseDetach = resolve;
      });
    },
    releaseDetach() {
      if (releaseDetach) {
        const release = releaseDetach;
        releaseDetach = null;
        release();
      }
    },
  };
}

/**
 * Item lifecycle route mocks (#9368): pathmanagement item lookup, rename,
 * move, copy-to-folder, new copy / promotable, and recycle. Registered after
 * {@link installAssemblyRoutes} so these handlers win for this spec test
 * (Playwright matches routes last-registered first).
 */
async function installAssemblyLifecycleRoutes(page) {
  const lifecycle = {
    path: "//Sites/SiteA/Home",
    title: "Home",
    renameBodies: [],
    moveBodies: [],
    copyFolderBodies: [],
    newCopyUrls: [],
    promotableUrls: [],
    deletes: [],
  };
  await page.route("**/services/pathmanagement/path/item/id/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PathItem: {
          id: "42",
          path: lifecycle.path,
          name: lifecycle.title,
          type: "percPage",
        },
      }),
    });
  });
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    const match = route.request().url().match(/\/fields\/([^/?]+)/);
    const id = decodeURIComponent(match ? match[1] : "42");
    const name =
      id === "99" ? "Home Copy" : id === "100" ? "Home Promotable" : lifecycle.title;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        contentId: id,
        contentType: "percPage",
        name,
        checkoutUser: "Admin",
        revision: 1,
        fields: fieldsBody().fields.map((field) =>
          field.name === "sys_title" ? { ...field, value: name } : field,
        ),
      }),
    });
  });
  await page.route("**/rest/folders/rename/item", async (route) => {
    const raw = route.request().postData() || "{}";
    const parsed = JSON.parse(raw);
    lifecycle.renameBodies.push(parsed);
    const req = parsed.RenameFolderItemRequest || parsed;
    const newName = String(req.newName || "").trim();
    if (newName) {
      lifecycle.title = newName;
      const slash = lifecycle.path.lastIndexOf("/");
      lifecycle.path = `${lifecycle.path.slice(0, slash + 1)}${newName}`;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
  await page.route("**/rest/folders/move/item", async (route) => {
    const raw = route.request().postData() || "{}";
    const parsed = JSON.parse(raw);
    lifecycle.moveBodies.push(parsed);
    const req = parsed.MoveFolderItem || parsed;
    const itemPath = String(req.itemPath || req.sourcePath || "").trim();
    const target = String(
      req.targetFolderPath || req.targetPath || "",
    )
      .trim()
      .replace(/\/+$/, "");
    const leaf = itemPath.replace(/\/+$/, "").split("/").pop() || "";
    if (target && leaf) {
      lifecycle.path = `${target}/${leaf}`;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
  await page.route("**/rest/folders/copy/item", async (route) => {
    const raw = route.request().postData() || "{}";
    lifecycle.copyFolderBodies.push(JSON.parse(raw));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
  await page.route("**/itemmanagement/item/newCopy/**", async (route) => {
    lifecycle.newCopyUrls.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemCopyResult: {
          itemId: "99",
          folderPath: "//Sites/Other",
          promotable: false,
        },
      }),
    });
  });
  await page.route("**/itemmanagement/item/promotableVersion/**", async (route) => {
    lifecycle.promotableUrls.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ItemCopyResult: {
          itemId: "1-101-100",
          folderPath: "//Sites/Other",
          promotable: true,
        },
      }),
    });
  });
  await page.route("**/rest/folders/item/**", async (route) => {
    lifecycle.deletes.push(`${route.request().method()} ${route.request().url()}`);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
  return lifecycle;
}

/**
 * Persisted page-template switch route mocks (#9661): the percPage
 * content-type catalog gains allowed templates 7 (Generic, current)
 * and 9 (Landing), the item fields carry the persisted
 * {@code templateid} (flipped by the changeTemplate PUT), the PUT
 * itself is captured, and the target template layout XML carries
 * regions Header + Main (so the saved Sidebar override is at risk).
 * Registered after {@link installAssemblyRoutes} so these handlers
 * win (Playwright matches routes last-registered first).
 */
async function installPageTemplateSwitchRoutes(page) {
  const state = {
    templateId: "7",
    templateChangeUrls: [],
  };
  await page.route("**/services/contenttypes/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        name: "percPage",
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          { name: "heroImage", label: "Hero image", control: "sys_Image", required: true },
          { name: "heroImage_alt", label: "Hero image", control: "sys_EditBox" },
          { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
          { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
          { name: "page_title", label: "Browser title", control: "sys_EditBox", required: true },
          { name: "page_description", label: "Description", control: "sys_TextArea" },
          { name: "page_noindex", label: "No index", control: "sys_SingleCheckBox", dataType: "boolean" },
        ],
        allowedTemplates: [
          {
            guid: { stringValue: "7" },
            name: "Generic",
            label: "Generic Page",
          },
          {
            guid: { stringValue: "9" },
            name: "Landing",
            label: "Landing Page",
          },
        ],
      }),
    });
  });
  await page.route("**/itemmanagement/item/fields/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...fieldsBody(),
        fields: [
          ...fieldsBody().fields,
          { name: "templateid", value: state.templateId },
        ],
      }),
    });
  });
  // Folder resolution may consult the pathmanagement lookup when the
  // override document has not landed yet; keep it off the real server
  // (which 500s for the route-mocked item id and poisons the console).
  await page.route("**/pathmanagement/path/item/id/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        PathItem: {
          id: "42",
          path: "//Sites/SiteA/Home",
          name: "Home",
          type: "percPage",
        },
      }),
    });
  });
  await page.route("**/changeTemplate/**", async (route) => {
    const url = route.request().url();
    state.templateChangeUrls.push(url);
    const segments = url.split("?")[0].split("/").filter(Boolean);
    state.templateId = decodeURIComponent(segments[segments.length - 1] || "7");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({}),
    });
  });
  await page.route("**/pagemanagement/template/9**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "text/xml",
      body:
        "<Template><id>9</id><name>Landing</name><label>Landing Page</label>" +
        "<theme></theme><readOnly>false</readOnly><regionTree>" +
        "<rootRegion><regionId>percRoot</regionId>" +
        "<startTag>&lt;div&gt;</startTag><children>" +
        "<region><regionId>Header</regionId></region>" +
        "<region><regionId>Main</regionId></region>" +
        "</children><endTag>&lt;/div&gt;</endTag></rootRegion>" +
        "<regionWidgetAssociations></regionWidgetAssociations>" +
        "</regionTree></Template>",
    });
  });
  return state;
}

function watchConsole(page) {
  const consoleErrors = [];
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  return consoleErrors;
}

function assertQuietConsole(consoleErrors) {
  const serious = consoleErrors.filter(
    (t) =>
      !/favicon|ResizeObserver|net::ERR|404 \(Not Found\)|status of 400|status of 403|status of 409/i.test(
        t,
      ),
  );
  expect(serious, `JS console errors: ${serious.join(" | ")}`).toEqual([]);
}

test.describe("assembly host editor modes and unified session", () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await loginAsAdmin(page);
    await page.evaluate(() => localStorage.clear());
  });

  test(
    "Content/Layout/Style tabs share one dirty/save/discard lifecycle",
    { tag: ["@assembly-editor-modes", "@explorer-active-assembly", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts: puts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator('[data-testid="assembly-overlay-field-displaytitle"]');
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Tabs render with Content selected; Layout/Style panels stay hidden.
      await expect(page.locator('[data-testid="assembly-mode-tab-content"]')).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeHidden();
      await expect(page.locator('[data-testid="assembly-style-panel"]')).toBeHidden();
      await expect(page.locator('[data-testid="assembly-session-clean"]')).toBeVisible();

      // Editing in Content marks the unified session dirty and autosaves.
      await title.fill("Edited title");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toContain("Edited title");

      // The dirty lifecycle spans Layout and Style; edits survive the trip.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-content-panel"]')).toBeHidden();
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(page.locator('[data-testid="assembly-style-panel"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-style-panel"]')).toContainText(
        /style overrides/i,
      );
      await page.locator('[data-testid="assembly-mode-tab-content"]').click();
      await expect(title).toHaveValue("Edited title");

      // C5 Live Proof (#8966): capture the passing surface with the
      // Content/Layout/Style tabs and the dirty unified session visible.
      // Committed copy: docs/ai-generated/proofs/issue-8966-assembly-editor-modes.png
      await page.screenshot({
        path: "test-results/live-proof-8966-assembly-editor-modes.png",
        fullPage: true,
      });

      // Discard restores the loaded value, cleans the session, drops the draft.
      await page.locator('[data-testid="assembly-field-cancel"]').click();
      await expect(page.locator('[data-testid="assembly-session-clean"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(title).toHaveValue("Welcome");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toBe("");
      expect(puts, "discard must not write").toEqual([]);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "unsaved-changes review drawer lists old→new diffs with per-field and bulk revert (#9404)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts: puts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator('[data-testid="assembly-overlay-field-displaytitle"]');
      const alt = page.locator('[data-testid="assembly-overlay-field-heroImage_alt"]');
      await expect(title).toBeVisible({ timeout: 15_000 });
      await expect(alt).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-testid="assembly-review-open"]')).toHaveCount(0);

      await title.fill("Edited title");
      await alt.fill("Crew portrait");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toContain("Edited title");

      // The dirty indicator's Review changes control opens the drawer with
      // one old→new row per changed Content field.
      await page.locator('[data-testid="assembly-review-open"]').click();
      await expect(page.locator('[data-testid="assembly-review-drawer"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="assembly-review-old-42-displaytitle"]')).toHaveText(
        "Welcome",
      );
      await expect(page.locator('[data-testid="assembly-review-new-42-displaytitle"]')).toHaveText(
        "Edited title",
      );
      await expect(page.locator('[data-testid="assembly-review-old-42-heroImage_alt"]')).toHaveText(
        "Team photo",
      );
      await expect(page.locator('[data-testid="assembly-review-new-42-heroImage_alt"]')).toHaveText(
        "Crew portrait",
      );
      await expect(page.locator('[data-testid="assembly-review-notice"]')).toContainText("2");

      // C5 Live Proof (#9404): drawer open over the dirty session.
      // Committed copy: docs/ai-generated/proofs/issue-9404-assembly-review-drawer.png
      await page.screenshot({
        path: "test-results/live-proof-9404-assembly-review-drawer.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });

      // Per-field revert restores only that painted field, updates the
      // autosave draft, and keeps the drawer open for the sibling edit.
      await page.locator('[data-testid="assembly-review-revert-42-displaytitle"]').click();
      await expect(title).toHaveValue("Welcome", { timeout: 10_000 });
      await expect(alt).toHaveValue("Crew portrait");
      await expect(page.locator('[data-testid="assembly-review-row-42-displaytitle"]')).toHaveCount(
        0,
      );
      await expect(page.locator('[data-testid="assembly-review-row-42-heroImage_alt"]')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toContain("Crew portrait");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .not.toContain("Edited title");

      // Bulk revert restores every remaining Content field cleanly and
      // sends no fields PUT (client-side only).
      await page.locator('[data-testid="assembly-review-revert-all"]').click();
      await expect(alt).toHaveValue("Team photo", { timeout: 10_000 });
      await expect(title).toHaveValue("Welcome");
      await expect(page.locator('[data-testid="assembly-session-clean"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.locator('[data-testid="assembly-review-empty"]')).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toBe("");
      expect(puts, "review reverts must not write").toEqual([]);

      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "review drawer refuses revert of a non-owner field with no baseline snapshot (#9473)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts: puts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator('[data-testid="assembly-overlay-field-displaytitle"]');
      await expect(title).toBeVisible({ timeout: 15_000 });
      // Wait until the post-paint baseline snapshot has run (the paint
      // stamps the autosave-listeners marker on the preview document in
      // the same synchronous pass), then simulate the race: a snippet
      // node owned by item 77 appears only after the snapshot, so its
      // review row has no known old value.
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const iframe = document.querySelector(
                '[data-testid="assembly-preview-frame"]',
              );
              return (
                iframe?.contentDocument?.documentElement?.getAttribute(
                  "data-aa-autosave-listeners",
                ) || ""
              );
            }),
          { timeout: 15_000 },
        )
        .toBe("true");
      await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-preview-frame"]',
        );
        const doc = iframe.contentDocument;
        const span = doc.createElement("span");
        span.setAttribute("data-assembly-field", "displaytitle");
        span.setAttribute("data-assembly-content-id", "77");
        span.textContent = "Snippet edit";
        doc.body.appendChild(span);
        span.dispatchEvent(
          new doc.defaultView.Event("input", { bubbles: true }),
        );
      });
      await expect(page.locator('[data-testid="assembly-review-open"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="assembly-review-open"]').click();
      await expect(
        page.locator('[data-testid="assembly-review-row-77-displaytitle"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-review-new-77-displaytitle"]'),
      ).toHaveText("Snippet edit");

      // Per-field revert refuses with an announced reason: the notice
      // names the field and says the change was left unchanged.
      await page.locator('[data-testid="assembly-review-revert-77-displaytitle"]').click();
      await expect(page.locator('[data-testid="assembly-review-notice"]')).toContainText(
        "Could not revert",
      );
      await expect(page.locator('[data-testid="assembly-review-notice"]')).toContainText(
        "left unchanged",
      );
      // C5 Live Proof (#9473): refusal announced, snippet row still listed.
      await page.screenshot({
        path: "test-results/live-proof-9473-review-revert-refused.png",
        fullPage: true,
      });
      // The painted snippet value is untouched — never the page owner's
      // same-named stored "Welcome" — and the row stays listed dirty.
      const snippetText = await page.evaluate(() => {
        const iframe = document.querySelector(
          '[data-testid="assembly-preview-frame"]',
        );
        return (
          iframe?.contentDocument?.querySelector(
            '[data-assembly-content-id="77"]',
          )?.textContent || ""
        );
      });
      expect(snippetText).toBe("Snippet edit");
      await expect(
        page.locator('[data-testid="assembly-review-row-77-displaytitle"]'),
      ).toBeVisible();
      expect(puts, "refused revert must not write").toEqual([]);

      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "image alt text and choice fields save inline; reload offers the autosave draft",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts: puts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const alt = page.locator('[data-testid="assembly-overlay-field-heroImage_alt"]');
      const layout = page.locator('[data-testid="assembly-overlay-field-layoutKind"]');
      await expect(alt).toBeVisible({ timeout: 15_000 });
      await expect(alt).toHaveValue("Team photo");
      await expect(layout).toBeVisible({ timeout: 10_000 });
      await expect(layout.locator('option[value="wide"]')).toHaveCount(1);

      await alt.fill("Crew portrait");
      await layout.selectOption("wide");
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );
      expect(puts.some((body) => body.includes("Crew portrait"))).toBeTruthy();
      expect(puts.some((body) => body.includes('"wide"'))).toBeTruthy();

      // An unsaved edit survives reload as an offered autosave draft.
      await page
        .locator('[data-testid="assembly-overlay-field-displaytitle"]')
        .fill("Draft after reload");
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem("perc-assembly-autosave-42") || ""),
        )
        .toContain("Draft after reload");
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-autosave-banner"]')).toBeVisible({
        timeout: 15_000,
      });
      await page.locator('[data-testid="assembly-autosave-restore"]').click();
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toHaveValue("Draft after reload", { timeout: 10_000 });
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();

      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode protects locked regions and saves unlocked overrides; Style mode saves CSS overrides (#8967)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts, overrideGets, adminPageRequests } =
        await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      // Layout: locked template region is visibly protected (badge, no
      // edit controls); the unlocked page region exposes move/remove.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-Header"]'),
      ).toHaveAttribute("data-locked", "true");
      await expect(
        page.locator('[data-testid="assembly-region-Header-locked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-widget-remove-Header-0"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-Main-unlocked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");

      // Reorder Text above Hero in the unlocked region and save: the
      // scoped body-only PUT carries the new order and the untouched locked
      // region, without touching head or server-owned metadata.
      await page
        .locator('[data-testid="assembly-region-widget-move-up-Main-1"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(1);
      const layoutPut = unwrapOverridesPut(pagePuts[0]);
      expect(layoutPut.head).toBeUndefined();
      const mainRegion = layoutPut.body.find((r) => r.name === "Main");
      const headerRegion = layoutPut.body.find((r) => r.name === "Header");
      expect(mainRegion.widgets.map((w) => w.name)).toEqual(["Text", "Hero"]);
      expect(headerRegion.widgets.map((w) => w.name)).toEqual(["Nav"]);

      // Style: CSS override previews live and persists into the marked
      // head block on save, preserving other head content.
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-preview-frame"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="assembly-style-css"]')
        .fill(".hero { color: red; }");
      await page.locator('[data-testid="assembly-style-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(2);
      const stylePut = unwrapOverridesPut(pagePuts[1]);
      expect(stylePut.body).toBeUndefined();
      expect(stylePut.head).toContain("data-perc-page-css-override");
      expect(stylePut.head).toContain(".hero { color: red; }");
      expect(stylePut.head).toContain('name="generator"');
      expect(overrideGets.length).toBeGreaterThan(0);
      expect(adminPageRequests).toEqual([]);

      // C5 Live Proof (#8967): committed copy under
      // docs/ai-generated/proofs/issue-8967-page-overrides.png
      await page.screenshot({
        path: "test-results/live-proof-8967-page-overrides.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor widget inspector edits unlocked-region properties and region CSS class (#9488)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts, adminPageRequests } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-Header-locked"]'),
      ).toBeVisible();
      // Locked template region: no inspector toggle, no CSS-class editor.
      await expect(
        page.locator('[data-testid="assembly-region-widget-properties-Header-0"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Header"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-Main-unlocked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Main"]'),
      ).toBeVisible();

      // Unlocked widget inspector: name, description, property rows.
      await page
        .locator('[data-testid="assembly-region-widget-properties-Main-0"]')
        .click();
      const inspector = page.locator(
        '[data-testid="assembly-region-widget-inspector-Main-0"]',
      );
      await expect(inspector).toBeVisible();
      await inspector
        .locator('[data-testid="assembly-region-widget-inspector-Main-0-name"]')
        .fill("HeroMain");
      await inspector
        .locator(
          '[data-testid="assembly-region-widget-inspector-Main-0-description"]',
        )
        .fill("Lead banner");
      await inspector
        .locator('[data-testid="assembly-region-widget-inspector-Main-0-prop-add"]')
        .click();
      await inspector
        .locator(
          '[data-testid="assembly-region-widget-inspector-Main-0-prop-name-0"]',
        )
        .fill("variant");
      await inspector
        .locator(
          '[data-testid="assembly-region-widget-inspector-Main-0-prop-value-0"]',
        )
        .fill('"wide"');
      await inspector
        .locator(
          '[data-testid="assembly-region-widget-inspector-Main-0-cssprop-add"]',
        )
        .click();
      await inspector
        .locator(
          '[data-testid="assembly-region-widget-inspector-Main-0-cssprop-name-0"]',
        )
        .fill("class");
      await inspector
        .locator(
          '[data-testid="assembly-region-widget-inspector-Main-0-cssprop-value-0"]',
        )
        .fill('"hero"');
      await page
        .locator('[data-testid="assembly-region-cssclass-Main"]')
        .fill("landing");
      await expect(
        page.locator('[data-testid="assembly-layout-override-save"]'),
      ).toBeEnabled();

      // C5 Live Proof (#9488): committed copy under
      // docs/ai-generated/proofs/issue-9488-widget-inspector.png
      await page.screenshot({
        path: "test-results/live-proof-9488-widget-inspector.png",
        fullPage: true,
      });

      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(1);
      const layoutPut = unwrapOverridesPut(pagePuts[0]);
      const mainRegion = layoutPut.body.find((r) => r.name === "Main");
      const headerRegion = layoutPut.body.find((r) => r.name === "Header");
      expect(mainRegion.cssClass).toBe("landing");
      const hero = mainRegion.widgets.find((w) => w.id === "w2");
      expect(hero.name).toBe("HeroMain");
      expect(hero.description).toBe("Lead banner");
      expect(hero.properties).toEqual([{ name: "variant", valueJson: '"wide"' }]);
      expect(hero.cssProperties).toEqual([{ name: "class", valueJson: '"hero"' }]);
      expect(headerRegion.widgets.map((w) => w.name)).toEqual(["Nav"]);
      expect(headerRegion.cssClass).toBeUndefined();
      expect(adminPageRequests).toEqual([]);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor page region Column span select and Alt+[ / Alt+] resize unlocked regions only (#9711)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts, adminPageRequests } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-Header-locked"]'),
      ).toBeVisible();
      // Locked template region: no Column span select; span stays read-only.
      await expect(
        page.locator('[data-testid="assembly-region-column-span-Header"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-column-span-Header-readonly"]'),
      ).toContainText("Full width (no span)");
      await expect(
        page.locator('[data-testid="assembly-region-Main-unlocked"]'),
      ).toBeVisible();

      const spanSelect = page.locator(
        '[data-testid="assembly-region-column-span-Main"]',
      );
      await expect(spanSelect).toBeVisible();
      // Token-less region reports Full width until a custom class carries a span.
      await expect(spanSelect).toHaveValue("");
      await page
        .locator('[data-testid="assembly-region-cssclass-Main"]')
        .fill("landing hspan_4");
      await expect(spanSelect).toHaveValue("4");

      // Select resize rewrites only the hspan token; custom classes survive.
      await spanSelect.selectOption("8");
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Main"]'),
      ).toHaveValue("landing hspan_8");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Column span for region Main set to 8 of 12 columns");

      // Keyboard resize on the focused unlocked region surface.
      await page.locator('[data-testid="assembly-region-Main"]').focus();
      await page.keyboard.press("Alt+[");
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Main"]'),
      ).toHaveValue("landing hspan_7");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Column span for region Main set to 7 of 12 columns");
      await expect(spanSelect).toHaveValue("7");

      // C5 Live Proof (#9711): committed copy under
      // docs/ai-generated/proofs/issue-9711-region-column-span.png
      await page.screenshot({
        path: "test-results/live-proof-9711-region-column-span.png",
        fullPage: true,
      });

      // Span edits join Layout undo/redo as discrete steps.
      await page.locator('[data-testid="assembly-layout-override-undo"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Main"]'),
      ).toHaveValue("landing hspan_8");
      await page.locator('[data-testid="assembly-layout-override-redo"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Main"]'),
      ).toHaveValue("landing hspan_7");

      // Full width removes the token and keeps the custom class.
      await spanSelect.selectOption("");
      await expect(
        page.locator('[data-testid="assembly-region-cssclass-Main"]'),
      ).toHaveValue("landing");

      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(1);
      const layoutPut = unwrapOverridesPut(pagePuts[0]);
      const mainRegion = layoutPut.body.find((r) => r.name === "Main");
      const headerRegion = layoutPut.body.find((r) => r.name === "Header");
      expect(mainRegion.cssClass).toBe("landing");
      expect(headerRegion.cssClass).toBeUndefined();
      expect(adminPageRequests).toEqual([]);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor chrome manages metadata/SEO, workflow, compare, and Publish Now (#8968)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { fieldPuts, workflowTransitions, publishes } =
        await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      // Page metadata/SEO panel: shared grouped panel; save persists the
      // edited browser title through the same itemmanagement fields PUT.
      await page.locator('[data-testid="assembly-metadata-toggle"]').click();
      await expect(
        page.locator('[data-testid="assembly-metadata-panel"]'),
      ).toBeVisible();
      await page.locator('[data-testid="editor-metadata-group-toggle-seo"]').click();
      const browserTitle = page.locator(
        '[data-testid="assembly-metadata-field-page_title"]',
      );
      await expect(browserTitle).toHaveValue("Home page");
      await browserTitle.fill("SEO home title");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="assembly-field-save"]').click();
      await expect(page.locator('[data-testid="assembly-field-notice"]')).toContainText(
        /saved/i,
        { timeout: 10_000 },
      );
      expect(fieldPuts.some((body) => body.includes("SEO home title"))).toBeTruthy();

      // Workflow transition through the shared EditorWorkflowPanel.
      await page.locator('[data-testid="editor-workflow-comment"]').fill("Ready for review");
      await page.locator('[data-testid="editor-workflow-trigger-Submit"]').click();
      await expect(
        page.locator('[data-testid="assembly-workflow-notice"]'),
      ).toContainText(/completed/i, { timeout: 10_000 });
      expect(
        workflowTransitions.some(
          (url) => url.includes("/Submit") && url.includes("Ready%20for%20review"),
        ),
      ).toBeTruthy();

      // Embedded AssemblyCompareHost opens from chrome and closes back.
      await page.locator('[data-testid="assembly-compare-open"]').click();
      await expect(page.locator('[data-testid="assembly-compare-overlay"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-compare-fields"]')).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        page.locator('[data-testid="assembly-compare-field-sys_title"]'),
      ).toBeVisible();
      await page.locator('[data-testid="assembly-compare-close"]').click();
      await expect(page.locator('[data-testid="assembly-compare-overlay"]')).toHaveCount(0);

      // Publish Now confirms through EditorPublishNowDialog then demand-publishes.
      await page.locator('[data-testid="assembly-publish-now"]').click();
      await expect(
        page.locator('[data-testid="editor-publish-now-dialog"]'),
      ).toBeVisible();
      await page.locator('[data-testid="editor-publish-now-confirm"]').click();
      await expect(
        page.locator('[data-testid="assembly-publish-notice"]'),
      ).toContainText(/publish started/i, { timeout: 10_000 });
      expect(publishes.some((url) => url.includes("/sitemanage/publish/page/42"))).toBeTruthy();

      // C5 Live Proof (#8968): committed copy under
      // docs/ai-generated/proofs/issue-8968-page-editor-chrome.png
      await page.screenshot({
        path: "test-results/live-proof-8968-page-editor-chrome.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "assembly compare one-click draft vs. published preset badges revisions and explains disabled states (#9664)",
    { tag: ["@assembly-editor-modes", "@assembly-compare"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      await installAssemblyRoutes(page);
      const liveRevision = {
        revId: 1,
        lastModifiedDate: "2026-12-01T00:00:00Z",
        lastModifier: "Admin",
        status: "Live",
      };
      const draftRevision = {
        revId: 3,
        lastModifiedDate: "2026-12-03T00:00:00Z",
        lastModifier: "Admin",
        status: "Draft",
      };
      const middleRevision = {
        revId: 2,
        lastModifiedDate: "2026-12-02T00:00:00Z",
        lastModifier: "Admin",
        status: "Draft",
      };
      const revisionPayload = (publishedRevision, revisions, currentRevision) => ({
        restorable: true,
        currentRevision,
        publishedRevision,
        revisions,
        comments: [],
      });
      let revisionBody = revisionPayload(
        1,
        [liveRevision, middleRevision, draftRevision],
        3,
      );
      // Registered after installAssemblyRoutes so these handlers win
      // (Playwright matches routes last-registered first).
      await page.route("**/itemmanagement/item/revisions/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(revisionBody),
        });
      });
      await page.route("**/assembly/revision-compare**", async (route) => {
        const u = new URL(route.request().url());
        const rev1 = Number(u.searchParams.get("rev1"));
        const rev2 = Number(u.searchParams.get("rev2"));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            contentId: 42,
            templateId: 7,
            rev1,
            rev2,
            leftPreviewUrl: `/assembler/render?sys_contentid=42&sys_template=7&sys_revision=${rev1}`,
            rightPreviewUrl: `/assembler/render?sys_contentid=42&sys_template=7&sys_revision=${rev2}`,
            fields: [
              {
                name: "sys_title",
                label: "Title",
                leftValue: `Home r${rev1}`,
                rightValue: `Home r${rev2}`,
                changed: true,
              },
            ],
            slots: [
              {
                slotId: 5,
                name: "main",
                label: "Main",
                changed: false,
                leftItems: [],
                rightItems: [],
                added: [],
                removed: [],
                moved: [],
                retemplated: [],
              },
            ],
          }),
        });
      });

      await page.goto(
        assemblySpaUrl(BASE_URL, "contentId=42&templateId=7&mode=compare"),
      );
      await expect(page.locator('[data-testid="assembly-compare"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-compare-fields"]'),
      ).toBeVisible({ timeout: 15_000 });
      // Default pair is draft 2 -> draft 3; the preset picks published 1 (left)
      // vs. draft 3 (right).
      await expect(
        page.locator('[data-testid="assembly-compare-preset-draft-published"]'),
      ).toBeEnabled();
      await expect(
        page.locator('[data-testid="assembly-compare-preset-reason"]'),
      ).toHaveCount(0);
      await page
        .locator('[data-testid="assembly-compare-preset-draft-published"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-compare-rev1"]'),
      ).toHaveValue("1");
      await expect(
        page.locator('[data-testid="assembly-compare-rev2"]'),
      ).toHaveValue("3");
      await expect(
        page.locator('[data-testid="assembly-compare-rev1-badge-published"]'),
      ).toHaveText("Published");
      await expect(
        page.locator('[data-testid="assembly-compare-rev1-badge-draft"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-compare-rev2-badge-draft"]'),
      ).toHaveText("Draft");
      await expect(
        page.locator('[data-testid="assembly-compare-rev2-badge-published"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-compare-field-rev1-badge-published"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-compare-field-rev2-badge-draft"]'),
      ).toBeVisible();
      // C5 live proof: committed copy under
      // docs/ai-generated/proofs/issue-9664-compare-draft-published.png
      await page.screenshot({
        path: "test-results/live-proof-9664-compare-draft-published.png",
        fullPage: true,
      });
      await page.locator('[data-testid="assembly-compare-tab-slots"]').click();
      await expect(
        page.locator('[data-testid="assembly-compare-slot-5-rev1-badge-published"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-compare-slot-5-rev2-badge-draft"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="assembly-compare-tab-rendered"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-compare-frame-rev1-badge-published"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-compare-frame-rev2-badge-draft"]'),
      ).toBeVisible();

      // Never published: disabled with an inline reason and no Published badge.
      revisionBody = revisionPayload(
        0,
        [liveRevision, middleRevision, draftRevision],
        3,
      );
      await page.reload();
      await expect(
        page.locator('[data-testid="assembly-compare-preset-reason"]'),
      ).toContainText(/never been published/i, { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="assembly-compare-preset-draft-published"]'),
      ).toBeDisabled();
      await expect(
        page.locator('[data-testid="assembly-compare-rev1-badge-published"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-compare-rev2-badge-draft"]'),
      ).toBeVisible();

      // Single revision: disabled with the two-revision explanation.
      revisionBody = revisionPayload(1, [liveRevision], 1);
      await page.reload();
      await expect(
        page.locator('[data-testid="assembly-compare-preset-reason"]'),
      ).toContainText(/fewer than two revisions/i, { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="assembly-compare-preset-draft-published"]'),
      ).toBeDisabled();

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-compare"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor chrome inspects and manages scheduled transitions (#9196)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { dateGets, datePosts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      // Collapsed by default: no dates fetch fires and no panel renders.
      const toggle = page.locator(
        '[data-testid="assembly-scheduled-transitions-toggle"]',
      );
      await expect(toggle).toBeVisible();
      await expect(toggle).toBeEnabled();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(
        page.locator('[data-testid="editor-scheduled-transitions"]'),
      ).toHaveCount(0);
      expect(dateGets.length).toBe(0);
      await toggle.click();
      await expect(
        page.locator('[data-testid="editor-scheduled-transitions-list"]'),
      ).toBeVisible();
      expect(dateGets.length).toBe(1);
      await expect(
        page.locator('[data-testid="editor-scheduled-transition-embargo-date"]'),
      ).toContainText("09/18/2026 09:00 am");
      await expect(
        page.locator('[data-testid="editor-scheduled-transition-expiry-date"]'),
      ).toContainText("09/19/2026 10:00 am");

      // Dirty-state hook: unsaved Content edits survive the Set schedule save.
      await page
        .locator('[data-testid="assembly-overlay-field-displaytitle"]')
        .fill("Edited before scheduling");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible({ timeout: 10_000 });

      await page
        .locator('[data-testid="editor-scheduled-transitions-set"]')
        .click();
      await expect(
        page.locator('[data-testid="explorer-schedule-dialog"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="explorer-schedule-start"]'),
      ).toHaveValue("2026-09-18T09:00");
      await page
        .locator('[data-testid="explorer-schedule-start"]')
        .fill("2026-09-20T09:00");
      await page
        .locator('[data-testid="explorer-schedule-end"]')
        .fill("2026-09-21T10:00");
      await page.locator('[data-testid="explorer-schedule-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-schedule-done"]'),
      ).toBeVisible({ timeout: 10_000 });
      expect(datePosts.length).toBe(1);
      await expect(
        page.locator('[data-testid="editor-scheduled-transition-embargo-date"]'),
      ).toContainText("09/20/2026 09:00 am");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible();

      // Clear schedule confirms, writes empty dates, and refreshes to empty state.
      await page
        .locator('[data-testid="editor-scheduled-transitions-clear"]')
        .click();
      await expect(
        page.locator('[data-testid="editor-clear-schedule-dialog"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="editor-clear-schedule-confirm"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-clear-schedule-done"]'),
      ).toBeVisible({ timeout: 10_000 });
      expect(datePosts.length).toBe(2);
      await expect(
        page.locator('[data-testid="editor-scheduled-transitions-empty"]'),
      ).toBeVisible();

      // C5 Live Proof (#9196): committed copy under
      // docs/ai-generated/proofs/issue-9196-assembly-scheduled-transitions.png
      await page.screenshot({
        path: "test-results/live-proof-9196-assembly-scheduled-transitions.png",
        fullPage: true,
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor chrome mounts workflow assignee, approve/reject, and incremental dialogs (#9321)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      const { assigneePosts } = await installAssemblyRoutes(page);
      const transitionCalls = [];
      const incrementalCalls = [];
      let transitionsState = "Draft";
      await page.route(
        "**/services/itemmanagement/workflow/getTransitions/**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ItemStateTransition: {
                itemId: "42",
                stateName: transitionsState,
                transitionTriggers:
                  transitionsState === "Draft"
                    ? ["Submit", "Approve", "Reject"]
                    : ["Approve", "Reject"],
                commentRequiredTriggers: ["Reject"],
                assigneeRequiredTriggers: ["Submit"],
              },
            }),
          });
        },
      );
      await page.route(
        "**/itemmanagement/workflow/transitionWithComments/**",
        async (route) => {
          const url = route.request().url();
          transitionCalls.push(url);
          if (url.includes("/Submit")) {
            transitionsState = "Review";
          }
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );
      await page.route(
        "**/sitemanage/publish/incremental/explorer/**",
        async (route) => {
          incrementalCalls.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator(
        '[data-testid="assembly-overlay-field-displaytitle"]',
      );
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Unsaved-edit hook: every workflow dialog below must preserve it.
      await title.fill("Edited before workflow dialogs");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible({ timeout: 10_000 });

      // Panel assignee editor renders; Submit is assignee-required.
      await expect(
        page.locator('[data-testid="editor-workflow-assignees"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="editor-workflow-assignee-input"]')
        .fill("reviewer2");
      await page.locator('[data-testid="editor-workflow-assignee-add"]').click();
      await expect(
        page.locator('[data-testid="editor-workflow-assignee-reviewer2"]'),
      ).toBeVisible();

      // Assignee-required Submit opens the confirm dialog; cancel sends nothing.
      await page.locator('[data-testid="editor-workflow-trigger-Submit"]').click();
      await expect(
        page.locator('[data-testid="editor-workflow-assignee-dialog"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="editor-workflow-assignee-chosen"]'),
      ).toContainText("reviewer2");
      await page.locator('[data-testid="editor-workflow-assignee-cancel"]').click();
      await expect(
        page.locator('[data-testid="editor-workflow-assignee-dialog"]'),
      ).toHaveCount(0);
      expect(transitionCalls).toHaveLength(0);

      // Confirm runs the transition with the staged assignee and refreshes
      // workflow state + checkout/revision while keeping the dirty draft.
      await page.locator('[data-testid="editor-workflow-trigger-Submit"]').click();
      await page.locator('[data-testid="editor-workflow-assignee-confirm"]').click();
      await expect(
        page.locator('[data-testid="assembly-workflow-notice"]'),
      ).toContainText(/completed/i, { timeout: 10_000 });
      expect(transitionCalls[0]).toContain("/Submit");
      expect(decodeURIComponent(transitionCalls[0])).toContain("adhocAssignees=reviewer2");
      expect(assigneePosts).toEqual([]);
      await expect(
        page.locator('[data-testid="assembly-workflow-state"]'),
      ).toContainText("Review");
      await expect(title).toHaveValue("Edited before workflow dialogs");

      // Quick Reject: comment required, confirm disabled until filled.
      await expect(
        page.locator('[data-testid="editor-approve-reject-bar"]'),
      ).toBeVisible();
      await page.locator('[data-testid="editor-reject-quick"]').click();
      await expect(
        page.locator('[data-testid="editor-approve-reject-dialog"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="editor-approve-reject-required"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="editor-approve-reject-confirm"]'),
      ).toBeDisabled();
      await page
        .locator('[data-testid="editor-approve-reject-comment"]')
        .fill("Needs rework");
      await page.locator('[data-testid="editor-approve-reject-confirm"]').click();
      await expect(
        page.locator('[data-testid="editor-approve-reject-done"]'),
      ).toContainText(/rejected/i, { timeout: 10_000 });
      expect(transitionCalls.some((url) => url.includes("/Reject"))).toBeTruthy();
      expect(
        decodeURIComponent(
          transitionCalls.find((url) => url.includes("/Reject")) || "",
        ),
      ).toContain("comment=Needs rework");
      await expect(title).toHaveValue("Edited before workflow dialogs");

      // Quick Approve: blank comment allowed (server does not require one).
      await page.locator('[data-testid="editor-approve-quick"]').click();
      await expect(
        page.locator('[data-testid="editor-approve-reject-dialog"]'),
      ).toBeVisible();
      await page.locator('[data-testid="editor-approve-reject-confirm"]').click();
      await expect(
        page.locator('[data-testid="editor-approve-reject-done"]'),
      ).toContainText(/approved/i, { timeout: 10_000 });
      expect(transitionCalls.some((url) => url.includes("/Approve"))).toBeTruthy();
      await expect(title).toHaveValue("Edited before workflow dialogs");

      // Incremental approve / unapprove / remove confirm dialogs.
      await expect(
        page.locator('[data-testid="editor-incremental-approve"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="editor-incremental-approve"]').click();
      await expect(
        page.locator('[data-testid="editor-incremental-approve-dialog"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="editor-incremental-approve-confirm"]')
        .click();
      await expect(
        page.locator('[data-testid="editor-incremental-approved"]'),
      ).toContainText(/approved onto the incremental queue/i, {
        timeout: 10_000,
      });
      expect(
        incrementalCalls.some((url) => url.endsWith("/incremental/explorer/42/approve")),
      ).toBeTruthy();

      await page.locator('[data-testid="editor-incremental-unapprove"]').click();
      await expect(
        page.locator('[data-testid="editor-incremental-unapprove-dialog"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="editor-incremental-unapprove-confirm"]')
        .click();
      await expect(
        page.locator('[data-testid="editor-incremental-unapproved"]'),
      ).toContainText(/unapproved from the incremental queue/i, {
        timeout: 10_000,
      });
      expect(
        incrementalCalls.some((url) =>
          url.endsWith("/incremental/explorer/42/unapprove"),
        ),
      ).toBeTruthy();
      await expect(
        page.locator('[data-testid="editor-incremental-approved"]'),
      ).toHaveCount(0);

      await page.locator('[data-testid="editor-incremental-remove"]').click();
      await expect(
        page.locator('[data-testid="editor-incremental-remove-dialog"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="editor-incremental-remove-confirm"]')
        .click();
      await expect(
        page.locator('[data-testid="editor-incremental-removed"]'),
      ).toContainText(/removed from the incremental queue/i, {
        timeout: 10_000,
      });
      expect(
        incrementalCalls.some((url) => url.endsWith("/incremental/explorer/42/remove")),
      ).toBeTruthy();

      // Unsaved edits survived every dialog/refresh round-trip.
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible();
      await expect(title).toHaveValue("Edited before workflow dialogs");

      // C5 Live Proof (#9321): committed copy under
      // docs/ai-generated/proofs/issue-9321-assembly-workflow-dialogs.png
      await page.screenshot({
        path: "test-results/live-proof-9321-assembly-workflow-dialogs.png",
        fullPage: true,
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor chrome stages, unstages, takes down, and opens publishing history (#9367)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      const { publishes } = await installAssemblyRoutes(page);
      const takedownCalls = [];
      const historyCalls = [];
      await page.route(
        "**/services/itemmanagement/item/findLinkedItems/**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify([{ pagePath: "/Sites/Demo/Home" }]),
          });
        },
      );
      await page.route(
        "**/services/sitemanage/publish/takedown/**",
        async (route) => {
          takedownCalls.push({
            url: route.request().url(),
            method: route.request().method(),
          });
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );
      await page.route(
        "**/services/itemmanagement/item/pubhistory/**",
        async (route) => {
          historyCalls.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ItemPublishingHistory: [
                { server: "prod", operation: "publish", status: "SUCCESS" },
              ],
            }),
          });
        },
      );

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator(
        '[data-testid="assembly-overlay-field-displaytitle"]',
      );
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Unsaved-edit hook: every publishing action below must preserve it.
      await title.fill("Edited before publish actions");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible({ timeout: 10_000 });

      // Stage: cancel sends nothing, confirm calls page/staging/42.
      await expect(
        page.locator('[data-testid="assembly-stage-item"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-stage-item"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText(/Stage this item/i);
      await page.locator('[data-testid="assembly-confirm-cancel"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm"]'),
      ).toHaveCount(0);
      expect(publishes).toHaveLength(0);
      await expect(
        page.locator('[data-testid="assembly-stage-done"]'),
      ).toBeEmpty();
      await page.locator('[data-testid="assembly-stage-item"]').click();
      await page.locator('[data-testid="assembly-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-stage-done"]'),
      ).toContainText(/staged/i, { timeout: 10_000 });
      expect(
        publishes.some((url) => url.includes("/publish/page/staging/42")),
      ).toBeTruthy();
      await expect(
        page.locator('[data-testid="assembly-stage-error"]'),
      ).toHaveCount(0);

      // Remove from staging: confirm calls takedown/page/staging/42.
      await expect(
        page.locator('[data-testid="assembly-unstage-item"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-unstage-item"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText(/Remove this item from staging/i);
      await page.locator('[data-testid="assembly-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-unstage-done"]'),
      ).toContainText(/removed from staging/i, { timeout: 10_000 });
      expect(
        takedownCalls.some((call) =>
          call.url.includes("/publish/takedown/page/staging/42"),
        ),
      ).toBeTruthy();
      await expect(
        page.locator('[data-testid="assembly-unstage-error"]'),
      ).toHaveCount(0);

      // Take down: confirm lists linked pages, then calls takedown/page/42.
      await expect(
        page.locator('[data-testid="assembly-takedown"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-takedown"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText("/Sites/Demo/Home");
      await page.locator('[data-testid="assembly-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-takedown-done"]'),
      ).toContainText(/taken down/i, { timeout: 10_000 });
      expect(
        takedownCalls.some(
          (call) =>
            /\/publish\/takedown\/page\/42(?:$|[?#])/.test(call.url),
        ),
      ).toBeTruthy();
      await expect(
        page.locator('[data-testid="assembly-takedown-error"]'),
      ).toHaveCount(0);

      // Publishing history: read-only dialog lists the loaded rows and closes.
      await expect(
        page.locator('[data-testid="assembly-publishing-history"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-publishing-history"]').click();
      await expect(
        page.locator('[data-testid="explorer-publishing-history-dialog"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-testid="item-history-row"]')).toContainText(
        "prod",
        { timeout: 10_000 },
      );
      expect(historyCalls.length).toBe(1);
      expect(historyCalls[0]).toMatch(/\/item\/pubhistory\/42(?:$|[?#])/);
      await page
        .locator('[data-testid="explorer-publishing-history-close"]')
        .click();
      await expect(
        page.locator('[data-testid="explorer-publishing-history-dialog"]'),
      ).toHaveCount(0);

      // Unsaved edits survived every publishing action and dialog.
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible();
      await expect(title).toHaveValue("Edited before publish actions");

      // C5 Live Proof (#9367): committed copy under
      // docs/ai-generated/proofs/issue-9367-assembly-publish-actions.png
      await page.screenshot({
        path: "test-results/live-proof-9367-assembly-publish-actions.png",
        fullPage: true,
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor chrome restores prior revisions and force checks in another user's checkout (#9369)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      await installAssemblyRoutes(page);
      const restoreCalls = [];
      const forceCalls = [];
      let restored = false;
      // Another user's lock: fields + checkout report editor1 as holder
      // while the session user is Admin, so force check-in is offered.
      await page.route("**/itemmanagement/item/fields/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            contentId: "42",
            contentType: "percPage",
            name: "Home",
            checkoutUser: "editor1",
            revision: restored ? 3 : 2,
            fields: FIELD_ROWS.map((row) =>
              row.name === "displaytitle" && restored
                ? { ...row, value: "Restored welcome" }
                : { ...row },
            ),
          }),
        });
      });
      await page.route("**/itemmanagement/workflow/checkOut/**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ checkOutUser: "editor1", currentUser: "Admin" }),
        });
      });
      await page.route("**/rest/editor/items/**/checkout", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ checkOutUser: "editor1", currentUser: "Admin" }),
        });
      });
      await page.route(
        "**/itemmanagement/item/restoreRevision/**",
        async (route) => {
          restoreCalls.push(route.request().url());
          restored = true;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );
      await page.route(
        "**/itemmanagement/workflow/forceCheckIn/**",
        async (route) => {
          forceCalls.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );
      // Round-5 slot serialization (#9369): a canvas with a selectable
      // slot item plus a captured move endpoint, registered after the
      // shared empty-canvas mock so this test's handlers win.
      const slotMoveCalls = [];
      await page.route(
        "**/services/assembly/slot-relationships/canvas**",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ownerId: 42,
              templateId: 7,
              slots: [
                {
                  slotId: 3,
                  name: "sidebar",
                  label: "Sidebar",
                  items: [
                    {
                      relationshipId: 88,
                      ownerId: 42,
                      dependentId: 7,
                      slotId: 3,
                      templateId: 4,
                      sortRank: 0,
                    },
                    {
                      relationshipId: 89,
                      ownerId: 42,
                      dependentId: 8,
                      slotId: 3,
                      templateId: 4,
                      sortRank: 1,
                    },
                  ],
                },
              ],
            }),
          });
        },
      );
      await page.route(
        "**/services/assembly/slot-relationships/*/move**",
        async (route) => {
          slotMoveCalls.push(route.request().url());
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: "{}",
          });
        },
      );

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator(
        '[data-testid="assembly-overlay-field-displaytitle"]',
      );
      await expect(title).toBeVisible({ timeout: 15_000 });
      await expect(title).toHaveValue("Welcome");

      // Force check-in: cancel sends nothing; the confirm names the owner.
      await expect(
        page.locator('[data-testid="assembly-force-checkin"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-force-checkin"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText(/lose their checkout/i);
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText("editor1");
      await page.locator('[data-testid="assembly-confirm-cancel"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm"]'),
      ).toHaveCount(0);
      expect(forceCalls).toHaveLength(0);

      // Select a slot item (Layout mode) so the slot Move controls are
      // live before the revision write starts.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-slot-3"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="assembly-slot-3"]').click();
      await page.locator('[data-testid="assembly-slot-item-88"]').click();
      await expect(
        page.locator('[data-testid="assembly-slot-move-up"]'),
      ).toBeEnabled();

      // Revision restore: collapsed until opened, then list + promote form.
      await expect(
        page.locator('[data-testid="assembly-restore-toggle"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-restore-toggle"]').click();
      await expect(
        page.locator('[data-testid="assembly-restore-panel"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-restore-select"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="editor-promote-form"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="assembly-restore-select"]')
        .selectOption("1");
      await page.locator('[data-testid="assembly-restore-confirm"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText(/restore the selected revision/i);
      await expect(
        page.locator('[data-testid="assembly-confirm-body"]'),
      ).toContainText(/unsaved edits will be lost/i);
      // Erlang P2 (#9369): while the revision write is pending, the
      // template selector locks (no selector/preview divergence) and
      // incremental approval cannot race the restore.
      await expect(
        page.locator('[data-testid="assembly-template-select"]'),
      ).toBeDisabled();
      await expect(
        page.locator('[data-testid="editor-incremental-approve"]'),
      ).toBeDisabled();
      await expect(
        page.locator('[data-testid="editor-incremental-unapprove"]'),
      ).toBeDisabled();
      await expect(
        page.locator('[data-testid="editor-incremental-remove"]'),
      ).toBeDisabled();
      // Round 5 (#9369): slot mutations lock against the revision write
      // too — Move Up is disabled and sends no move request.
      await expect(
        page.locator('[data-testid="assembly-slot-move-up"]'),
      ).toBeDisabled();
      expect(slotMoveCalls).toHaveLength(0);
      await page.locator('[data-testid="assembly-confirm-cancel"]').click();
      await expect(
        page.locator('[data-testid="assembly-confirm"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-template-select"]'),
      ).toBeEnabled();
      await expect(
        page.locator('[data-testid="editor-incremental-approve"]'),
      ).toBeEnabled();
      await expect(
        page.locator('[data-testid="assembly-slot-move-up"]'),
      ).toBeEnabled();
      expect(restoreCalls).toHaveLength(0);

      await page.locator('[data-testid="assembly-restore-confirm"]').click();
      await page.locator('[data-testid="assembly-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-restore-done"]'),
      ).toContainText(/prior revision restored/i, { timeout: 10_000 });
      expect(restoreCalls).toHaveLength(1);
      expect(restoreCalls[0]).toContain("/restoreRevision/1-101-42");
      await expect(title).toHaveValue("Restored welcome", { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-session-clean"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-restore-panel"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-restore-error"]'),
      ).toHaveCount(0);

      // Round 5 (#9369): once the restore settles the same Move Up goes
      // through against the restored revision.
      await page.locator('[data-testid="assembly-slot-move-up"]').click();
      await expect
        .poll(() => slotMoveCalls.length, { timeout: 10_000 })
        .toBe(1);
      expect(slotMoveCalls[0]).toContain("/slot-relationships/88/move");

      // C5 Live Proof (#9369): reopened restore panel over restored content.
      await page.locator('[data-testid="assembly-restore-toggle"]').click();
      await expect(
        page.locator('[data-testid="assembly-restore-panel"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page.screenshot({
        path: "test-results/live-proof-9369-assembly-revision-restore.png",
        fullPage: true,
      });
      await page.locator('[data-testid="assembly-restore-toggle"]').click();
      await expect(
        page.locator('[data-testid="assembly-restore-panel"]'),
      ).toHaveCount(0);

      // Force check-in confirmed: lock released, button gone, notice shown.
      await page.locator('[data-testid="assembly-force-checkin"]').click();
      await page.locator('[data-testid="assembly-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-force-checkin-done"]'),
      ).toContainText(/checked in/i, { timeout: 10_000 });
      expect(forceCalls).toHaveLength(1);
      expect(forceCalls[0]).toContain("/forceCheckIn/42");
      await expect(
        page.locator('[data-testid="assembly-force-checkin"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-force-checkin-error"]'),
      ).toHaveCount(0);

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor chrome opens delegation, workflow history, related content, and site impact panels (#9277)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { assigneePosts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator(
        '[data-testid="assembly-overlay-field-displaytitle"]',
      );
      await expect(title).toBeVisible({ timeout: 15_000 });

      // All four companion toggles start collapsed with no panel mounted.
      for (const testId of [
        "assembly-delegation-toggle",
        "assembly-workflow-history-toggle",
        "assembly-related-toggle",
        "assembly-site-impact-toggle",
      ]) {
        await expect(page.locator(`[data-testid="${testId}"]`)).toBeEnabled();
        await expect(page.locator(`[data-testid="${testId}"]`)).toHaveAttribute(
          "aria-expanded",
          "false",
        );
      }
      await expect(
        page.locator('[data-testid="editor-workflow-delegation"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="editor-workflow-history"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="editor-related-panel"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="editor-site-impact-panel"]'),
      ).toHaveCount(0);

      // Dirty-state hook: unsaved visual edits survive every panel.
      await title.fill("Edited before companion panels");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible({
        timeout: 10_000,
      });

      // Delegation: loads current assignees on open, saves through POST.
      await page.locator('[data-testid="assembly-delegation-toggle"]').click();
      await expect(
        page.locator('[data-testid="editor-workflow-delegation-current"]'),
      ).toContainText("editor1", { timeout: 10_000 });
      await page
        .locator('[data-testid="editor-workflow-delegation-input"]')
        .fill("reviewer2");
      await page.locator('[data-testid="editor-workflow-delegation-add"]').click();
      await page.locator('[data-testid="editor-workflow-delegation-save"]').click();
      await expect(
        page.locator('[data-testid="editor-workflow-delegation-saved"]'),
      ).toBeVisible({ timeout: 10_000 });
      expect(assigneePosts).toHaveLength(1);
      expect(assigneePosts[0]).toContain("reviewer2");
      await expect(title).toHaveValue("Edited before companion panels");

      // Workflow history: recorded transition comments from revisions.
      await page
        .locator('[data-testid="assembly-workflow-history-toggle"]')
        .click();
      await expect(
        page.locator('[data-testid="editor-workflow-history-comment-0"]'),
      ).toContainText("Ready for review", { timeout: 10_000 });

      // Related content: shared panel mounts with its empty state here.
      await page.locator('[data-testid="assembly-related-toggle"]').click();
      await expect(
        page.locator('[data-testid="editor-related-panel"]'),
      ).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="editor-related-empty"]'),
      ).toBeVisible({ timeout: 10_000 });

      // Site impact: referencing page from the mocked reverse-link read.
      await page.locator('[data-testid="assembly-site-impact-toggle"]').click();
      await expect(
        page.locator('[data-testid="editor-site-impact-pages"]'),
      ).toContainText("Landing", { timeout: 10_000 });

      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();
      await expect(title).toHaveValue("Edited before companion panels");

      // C5 Live Proof (#9277): committed copy under
      // docs/ai-generated/proofs/issue-9277-assembly-companion-panels.png
      await page.screenshot({
        path: "test-results/live-proof-9277-assembly-companion-panels.png",
        fullPage: true,
      });
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "visual editor Translations toggle opens variants, guards unsaved switches, and lands on created copies (#9403)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      await installAssemblyRoutes(page);
      // TranslationsPanel parity (#9403): stateful variant reads echo the
      // requested item; create-variant POST lands on locale copy 44.
      const translationGets = [];
      const translationPosts = [];
      await page.route(
        "**/rest/content-explorer/translations/**",
        async (route) => {
          const url = route.request().url();
          const requested = url.split("/translations/").pop().split(/[?#/]/)[0];
          translationGets.push(requested);
          const sourceId = Number(requested) || 42;
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              itemId: sourceId,
              locale: "en-us",
              variants: [
                { contentId: sourceId, locale: "en-us", role: "source" },
                { contentId: 43, locale: "fr-fr", role: "translation" },
              ],
            }),
          });
        },
      );
      await page.route(
        "**/rest/content-explorer/translations",
        async (route) => {
          translationPosts.push(route.request().postData() || "");
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              created: [
                { contentId: 44, locale: "de-de", role: "translation" },
              ],
            }),
          });
        },
      );
      await page.route("**/services/locales**", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { languageString: "en-us", label: "English", contentUsable: true },
            { languageString: "fr-fr", label: "French", contentUsable: true },
            { languageString: "de-de", label: "German", contentUsable: true },
          ]),
        });
      });
      // The created-copy landing (44) reads layout/style overrides like
      // item 43; without a mock the real endpoint 500s on the fake id.
      await page.route(
        "**/rest/pages/44/layout-style-overrides",
        async (route) => {
          await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              id: "44",
              name: "About",
              siteName: "SiteA",
              folderPath: "/About/",
              templateName: "Generic",
              body: [
                {
                  name: "Main",
                  type: "PAGE",
                  editable: true,
                  widgets: [
                    {
                      id: "w44",
                      name: "AboutOnly",
                      type: "hero",
                      editable: true,
                    },
                  ],
                },
              ],
              head: "",
            }),
          });
        },
      );

      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator(
        '[data-testid="assembly-overlay-field-displaytitle"]',
      );
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Collapsed by default: no panel mounted and no variant read fired.
      const toggle = page.locator('[data-testid="assembly-translations-toggle"]');
      await expect(toggle).toBeEnabled();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(toggle).toHaveAttribute(
        "aria-controls",
        "assembly-translations-panel",
      );
      await expect(page.locator('[data-testid="translations-panel"]')).toHaveCount(0);
      expect(translationGets).toHaveLength(0);

      // Dirty the session: switching variants must ask before discarding.
      await title.fill("Edited before translations switch");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible({ timeout: 10_000 });

      await toggle.click();
      await expect(page.locator('[data-testid="translations-panel"]')).toBeVisible({
        timeout: 10_000,
      });
      await expect(
        page.locator('[data-testid="translations-current-locale-value"]'),
      ).toContainText("en-us");
      await expect(
        page.locator('[data-testid="translations-variant-row-43"]'),
      ).toBeVisible();
      expect(translationGets).toContain("42");

      // C5 Live Proof (#9403): committed copy under
      // docs/ai-generated/proofs/issue-9403-translations-panel.png
      await page.screenshot({
        path: "test-results/live-proof-9403-assembly-translations-panel.png",
        fullPage: true,
      });

      // Cancel keeps the item, the draft, and the panel session intact.
      await page.locator('[data-testid="translations-open-variant-43"]').click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page.locator('[data-testid="assembly-lifecycle-confirm-cancel"]').click();
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("42");
      await expect(title).toHaveValue("Edited before translations switch");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible();

      // Approve discards the draft and switches to the French copy; the
      // translations section closes and resets for the new item.
      await page.locator('[data-testid="translations-open-variant-43"]').click();
      await page.locator('[data-testid="assembly-lifecycle-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("43", { timeout: 10_000 });
      await expect(page.locator('[data-testid="translations-panel"]')).toHaveCount(0);
      await expect(toggle).toHaveAttribute("aria-expanded", "false");

      // Create a German copy from item 43: the single-created landing
      // switches the host to the new copy (44).
      await toggle.click();
      await expect(page.locator('[data-testid="translations-panel"]')).toBeVisible({
        timeout: 10_000,
      });
      await page.locator('[data-testid="translations-locale-option-de-de"]').check();
      await page.locator('[data-testid="translations-create-submit"]').click();
      await expect.poll(() => translationPosts.length).toBe(1);
      expect(translationPosts[0]).toContain('"de-de"');
      await expect(page).toHaveURL(/contentId=44/, { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("44");

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode shows shared/local badges, promotes/detaches assets, warns on usage, and accepts shared-asset drops (#8969)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts, promoteBodies, detachUrls } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeVisible();

      // Badges: Hero is local, Text is shared (stateful fixture scopes).
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-0"]'),
      ).toContainText(/Local asset/i);
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-1"]'),
      ).toContainText(/Shared asset/i);

      // Promote the local Hero asset to shared via the inline form.
      await page
        .locator('[data-testid="assembly-region-widget-asset-promote-Main-0"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-promote-form-Main-0"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="assembly-region-widget-asset-promote-name-Main-0"]')
        .fill("shared-hero");
      await page
        .locator('[data-testid="assembly-region-widget-asset-promote-folder-Main-0"]')
        .fill("Assets/SiteA/shared");
      await page
        .locator('[data-testid="assembly-region-widget-asset-promote-confirm-Main-0"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-0"]'),
      ).toContainText(/Shared asset/i, { timeout: 10_000 });
      expect(promoteBodies).toHaveLength(1);
      expect(promoteBodies[0]).toContain("shared-hero");
      expect(promoteBodies[0]).toContain("Assets/SiteA/shared");

      // Usage drawer on the shared Text asset warns about cross-page impact.
      await page
        .locator('[data-testid="assembly-region-widget-asset-usage-Main-1"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-usage-panel-Main-1"]'),
      ).toContainText(/Home/, { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-usage-panel-Main-1"]'),
      ).toContainText(/used elsewhere/i);

      // Detach the shared Text asset to a local copy.
      await page
        .locator('[data-testid="assembly-region-widget-asset-detach-Main-1"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-1"]'),
      ).toContainText(/Local asset/i, { timeout: 10_000 });
      expect(detachUrls).toHaveLength(1);

      // Drop a shared asset payload onto the unlocked Main region: a new
      // shared-asset widget appears in the working copy.
      await page.evaluate(() => {
        const region = document.querySelector('[data-testid="assembly-region-Main"]');
        const payload = JSON.stringify({
          assetId: "99-101-5",
          assetPath: "Assets/SiteA/hero.jpg",
          name: "hero.jpg",
          type: "percImageAsset",
        });
        const transfer = new DataTransfer();
        transfer.setData("application/x-perc-shared-asset", payload);
        region.dispatchEvent(
          new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
        );
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toContainText("hero.jpg", { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-2"]'),
      ).toContainText(/Shared asset/i);

      // Saving persists the placed shared asset wire (folder/name/scope).
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      const saved = unwrapOverridesPut(pagePuts[pagePuts.length - 1]);
      const mainRegion = saved.body.find((r) => r.name === "Main");
      const placed = mainRegion.widgets.find((w) => w.name === "hero.jpg");
      expect(placed.scope).toBe("shared");
      expect(placed.asset.folderPath).toBe("Assets/SiteA");
      expect(placed.asset.name).toBe("hero.jpg");

      // C5 Live Proof (#8969): committed copy under
      // docs/ai-generated/proofs/issue-8969-shared-assets.png
      await page.screenshot({
        path: "test-results/live-proof-8969-shared-assets.png",
        fullPage: true,
      });

      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode drag-reorders widgets within unlocked regions into undo history, keeps shared-asset drops, and rejects locked reorder (#9323)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-page-regions"]'),
      ).toBeVisible();

      // Accessible affordances: editable rows are draggable drop targets with
      // a hint; locked rows stay inert; keyboard move buttons keep names.
      const heroRow = page.locator('[data-testid="assembly-region-widget-Main-0"]');
      const textRow = page.locator('[data-testid="assembly-region-widget-Main-1"]');
      const lockedRow = page.locator(
        '[data-testid="assembly-region-widget-Header-0"]',
      );
      await expect(heroRow).toHaveAttribute("data-draggable", "true");
      await expect(heroRow).toHaveAttribute("draggable", "true");
      await expect(
        page.locator('[data-testid="assembly-region-drag-hint-Main"]'),
      ).toHaveText("Drag to reorder or move to another region");
      await expect(
        page.locator('[data-testid="assembly-region-widget-drag-handle-Main-0"]'),
      ).toBeVisible();
      await expect(lockedRow).not.toHaveAttribute("data-draggable", "true");
      await expect(
        page.locator('[data-testid="assembly-region-drag-hint-Header"]'),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Move up Hero" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Move down Text" }),
      ).toBeVisible();

      // Drag Hero onto Text: visible drop indicator, reordered working copy,
      // and no server write until Save.
      await page.evaluate(() => {
        const source = document.querySelector(
          '[data-testid="assembly-region-widget-Main-0"]',
        );
        const target = document.querySelector(
          '[data-testid="assembly-region-widget-Main-1"]',
        );
        const transfer = new DataTransfer();
        window.__perc9323Transfer = transfer;
        source.dispatchEvent(
          new DragEvent("dragstart", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      });
      await expect(heroRow).toHaveAttribute("data-dragging", "true");
      await expect(textRow).toHaveAttribute("data-drop-target", "true");
      await page.evaluate(() => {
        const target = document.querySelector(
          '[data-testid="assembly-region-widget-Main-1"]',
        );
        target.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: window.__perc9323Transfer,
          }),
        );
        delete window.__perc9323Transfer;
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toContainText("Hero");
      await expect(textRow).not.toHaveAttribute("data-drop-target", "true");
      await expect(heroRow).not.toHaveAttribute("data-dragging", "true");
      expect(pagePuts).toHaveLength(0);

      // Drag reorder joins the bounded layout history: Undo restores the
      // previous order, Redo reapplies the dropped order.
      const undo = page.locator('[data-testid="assembly-layout-override-undo"]');
      const redo = page.locator('[data-testid="assembly-layout-override-redo"]');
      await expect(undo).toBeEnabled();
      await expect(redo).toBeDisabled();
      await undo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toContainText("Text");
      await expect(redo).toBeEnabled();
      await redo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toContainText("Hero");

      // Locked regions reject drag reorder: dropping onto the locked Header
      // row leaves both regions unchanged.
      await page.evaluate(() => {
        const source = document.querySelector(
          '[data-testid="assembly-region-widget-Main-0"]',
        );
        const target = document.querySelector(
          '[data-testid="assembly-region-widget-Header-0"]',
        );
        const transfer = new DataTransfer();
        source.dispatchEvent(
          new DragEvent("dragstart", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        source.dispatchEvent(
          new DragEvent("dragend", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      });
      await expect(lockedRow).not.toHaveAttribute("data-drop-target", "true");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Header-0"]'),
      ).toContainText("Nav");

      // Shared-asset drops onto the unlocked region still work alongside
      // widget drag reorder (no MIME/handler conflict).
      await page.evaluate(() => {
        const region = document.querySelector(
          '[data-testid="assembly-region-Main"]',
        );
        const payload = JSON.stringify({
          assetId: "99-101-5",
          assetPath: "Assets/SiteA/hero.jpg",
          name: "hero.jpg",
          type: "percImageAsset",
        });
        const transfer = new DataTransfer();
        transfer.setData("application/x-perc-shared-asset", payload);
        region.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toContainText("hero.jpg", { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-2"]'),
      ).toContainText(/Shared asset/i);

      // Saving persists the drag-reordered order plus the placed shared asset.
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      const saved = unwrapOverridesPut(pagePuts[pagePuts.length - 1]);
      const mainRegion = saved.body.find((r) => r.name === "Main");
      expect(mainRegion.widgets.map((w) => w.name)).toEqual([
        "Text",
        "Hero",
        "hero.jpg",
      ]);

      // C5 Live Proof (#9323): committed copy under
      // docs/ai-generated/proofs/issue-9323-widget-drag-reorder.png
      await page.screenshot({
        path: "test-results/live-proof-9323-widget-drag-reorder.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode duplicates widgets and moves them across unlocked regions into undo history, rejecting locked targets (#9370)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-page-regions"]'),
      ).toBeVisible();

      // Fixture shape: Main [Hero, Text], Sidebar [Side], Header locked [Nav].
      await expect(
        page.locator('[data-testid="assembly-region-widget-Sidebar-0"]'),
      ).toContainText("Side");
      // Locked targets are never offered: no duplicate control on the
      // locked widget and Header is absent from move destinations.
      await expect(
        page.locator('[data-testid="assembly-region-widget-duplicate-Header-0"]'),
      ).toHaveCount(0);
      const destinationOptions = await page
        .locator('[data-testid="assembly-region-widget-move-region-Main-0"] option')
        .evaluateAll((opts) => opts.map((o) => o.value).filter((v) => v));
      expect(destinationOptions).toEqual(["Sidebar"]);

      // Duplicate Hero inside Main: copy lands right after the source,
      // announced in the live notice, nothing saved yet.
      await page
        .locator('[data-testid="assembly-region-widget-duplicate-Main-0"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toContainText("Hero 2");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Hero duplicated.");
      expect(pagePuts).toHaveLength(0);

      // The duplicate joins layout history: Undo removes it, Redo restores.
      const undo = page.locator('[data-testid="assembly-layout-override-undo"]');
      const redo = page.locator('[data-testid="assembly-layout-override-redo"]');
      await expect(undo).toBeEnabled();
      await undo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toContainText("Text");
      await redo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toContainText("Hero 2");

      // Keyboard move-to-region: Text (Main-2) appends to Sidebar.
      await page
        .locator('[data-testid="assembly-region-widget-move-region-Main-2"]')
        .selectOption("Sidebar");
      await page
        .locator('[data-testid="assembly-region-widget-move-to-region-Main-2"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Sidebar-1"]'),
      ).toContainText("Text");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Text moved to region Sidebar.");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toHaveCount(0);

      // Cross-region drag: Hero (Main-0) dropped on Side (Sidebar-0)
      // inserts before it in Sidebar.
      await page.evaluate(() => {
        const source = document.querySelector(
          '[data-testid="assembly-region-widget-Main-0"]',
        );
        const target = document.querySelector(
          '[data-testid="assembly-region-widget-Sidebar-0"]',
        );
        const transfer = new DataTransfer();
        window.__perc9370Transfer = transfer;
        source.dispatchEvent(
          new DragEvent("dragstart", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
        delete window.__perc9370Transfer;
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Sidebar-0"]'),
      ).toContainText("Hero");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Hero moved to region Sidebar.");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero 2");

      // Undo the drag move only: Hero returns to Main-0.
      await undo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Sidebar-0"]'),
      ).toContainText("Side");

      // Save persists duplicate + cross-region move; locked Header untouched.
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      const saved = unwrapOverridesPut(pagePuts[pagePuts.length - 1]);
      const mainRegion = saved.body.find((r) => r.name === "Main");
      const sidebarRegion = saved.body.find((r) => r.name === "Sidebar");
      const headerRegion = saved.body.find((r) => r.name === "Header");
      expect(mainRegion.widgets.map((w) => w.name)).toEqual(["Hero", "Hero 2"]);
      expect(sidebarRegion.widgets.map((w) => w.name)).toEqual(["Side", "Text"]);
      expect(headerRegion.widgets.map((w) => w.name)).toEqual(["Nav"]);

      await page.screenshot({
        path: "test-results/live-proof-9370-widget-duplicate-move.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode copies widgets across unlocked regions with Ctrl+C/Ctrl+V, blocks locked paste, and pastes into undo history (#9573)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      const { pagePuts } = await installAssemblyRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-page-regions"]'),
      ).toBeVisible();

      // Fixture shape: Main [Hero, Text], Sidebar [Side], Header locked [Nav].
      await expect(
        page.locator('[data-testid="assembly-region-widget-Sidebar-0"]'),
      ).toContainText("Side");
      // No copy control on the locked widget; paste buttons start
      // disabled while the internal clipboard is empty.
      await expect(
        page.locator('[data-testid="assembly-region-widget-copy-Header-0"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-widget-paste-Sidebar"]'),
      ).toBeDisabled();

      // Copy Hero (Main-0) by button: announced, nothing mutated/saved.
      await page
        .locator('[data-testid="assembly-region-widget-copy-Main-0"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Hero copied.");
      expect(pagePuts).toHaveLength(0);

      // Paste into another unlocked region: fresh instance "Hero 2"
      // appended to Sidebar and announced.
      await page
        .locator('[data-testid="assembly-region-widget-paste-Sidebar"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Sidebar-1"]'),
      ).toContainText("Hero 2");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Hero pasted into region Sidebar.");

      // Keyboard parity: focus Hero's copy button (inside Main), then
      // Ctrl+C / Ctrl+V copy and paste back into Main as "Hero 3".
      await page
        .locator('[data-testid="assembly-region-widget-copy-Main-0"]')
        .focus();
      await page.keyboard.press("Control+c");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Hero copied.");
      await page.keyboard.press("Control+v");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toContainText("Hero 3");
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Widget Hero pasted into region Main.");

      // Locked-region paste is blocked with feedback and changes
      // nothing: Header keeps only Nav, no Header-1 row appears.
      await page
        .locator('[data-testid="assembly-region-widget-paste-Header"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText("Locked by the page template");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Header-0"]'),
      ).toContainText("Nav");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Header-1"]'),
      ).toHaveCount(0);
      expect(pagePuts).toHaveLength(0);

      // Pastes join layout history: Undo removes the Main paste, Redo
      // reapplies it.
      const undo = page.locator('[data-testid="assembly-layout-override-undo"]');
      const redo = page.locator('[data-testid="assembly-layout-override-redo"]');
      await expect(undo).toBeEnabled();
      await undo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toHaveCount(0);
      await redo.click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-2"]'),
      ).toContainText("Hero 3");

      // Save persists both pastes; locked Header untouched.
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      const saved = unwrapOverridesPut(pagePuts[pagePuts.length - 1]);
      const mainRegion = saved.body.find((r) => r.name === "Main");
      const sidebarRegion = saved.body.find((r) => r.name === "Sidebar");
      const headerRegion = saved.body.find((r) => r.name === "Header");
      expect(mainRegion.widgets.map((w) => w.name)).toEqual([
        "Hero",
        "Text",
        "Hero 3",
      ]);
      expect(sidebarRegion.widgets.map((w) => w.name)).toEqual([
        "Side",
        "Hero 2",
      ]);
      expect(headerRegion.widgets.map((w) => w.name)).toEqual(["Nav"]);
      // Pasted copies carry no server id (the server creates fresh
      // widgets on save) and keep the source identity for config cloning.
      const pastedMain = mainRegion.widgets[2];
      expect(pastedMain.id).toBeFalsy();
      expect(pastedMain.duplicateOfId).toBeTruthy();

      await page.screenshot({
        path: "test-results/live-proof-9573-widget-copy-paste.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );
  test(
    "Persisted page template switch warns about unmapped overrides, cancel writes nothing, confirm persists (#9661)",
    { tag: ["@assembly-editor-modes", "@explorer-active-assembly"] },
    async ({ page }) => {
      const consoleErrors = watchConsole(page);
      await installAssemblyRoutes(page);
      const switchState = await installPageTemplateSwitchRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      // The header selector is the preview-only template; the
      // persisted switch is the separate Change page template button.
      await expect(
        page.locator('[data-testid="assembly-template-select"]'),
      ).toHaveAttribute("aria-label", "Preview template");
      await expect(
        page.locator('[data-testid="assembly-change-page-template"]'),
      ).toBeVisible();

      await page.locator('[data-testid="assembly-change-page-template"]').click();
      const dialog = page.locator(
        '[data-testid="assembly-page-template-switch-dialog"]',
      );
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-page-template-switch-current"]'),
      ).toContainText("Generic Page");
      await expect(
        page.locator('[data-testid="assembly-page-template-switch-select"]'),
      ).toHaveValue("9");

      // Saved Sidebar override has no counterpart on the target
      // (Header/Main only); Main maps and locked Header never counts.
      const warning = page.locator(
        '[data-testid="assembly-page-template-switch-warning"]',
      );
      await expect(warning).toBeVisible({ timeout: 10_000 });
      await expect(warning).toHaveAttribute(
        "data-warning-target-known",
        "true",
      );
      await expect(warning).toHaveAttribute(
        "data-at-risk-regions",
        "Sidebar",
      );
      await expect(warning).toContainText("may not map");

      // Cancel closes without any changeTemplate PUT.
      await page
        .locator('[data-testid="assembly-page-template-switch-cancel"]')
        .click();
      await expect(dialog).toBeHidden();
      expect(switchState.templateChangeUrls).toHaveLength(0);
      expect(switchState.templateId).toBe("7");

      // Reopen and confirm: the persisted templateid is written, the
      // dialog closes on the saved notice.
      await page.locator('[data-testid="assembly-change-page-template"]').click();
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-page-template-switch-warning"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="assembly-page-template-switch-confirm"]')
        .click();
      await expect(dialog).toBeHidden({ timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-page-template-switch-notice"]'),
      ).toContainText("Page template saved");
      await expect.poll(() => switchState.templateChangeUrls.length).toBe(1);
      expect(switchState.templateChangeUrls[0]).toContain(
        "/changeTemplate/42/9",
      );
      expect(switchState.templateId).toBe("9");

      // C5 Live Proof (#9661): committed copy under
      // docs/ai-generated/proofs/issue-9661-page-template-switch.png
      await page.screenshot({
        path: "test-results/live-proof-9661-page-template-switch.png",
        fullPage: true,
      });
      assertQuietConsole(consoleErrors);
    },
  );
});

test.describe("assembly host author layout/style overrides (non-admin)", () => {
  test(
    "author loads and saves Layout/Style overrides through the scoped endpoints (#9052)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      const { pagePuts, overrideGets, adminPageRequests } =
        await installAssemblyRoutes(page);
      // Non-admin author (Editor role) — the scoped override contract
      // authorizes page edit assignment; the admin-only full-page
      // endpoints stay trapped and must never be called.
      await loginAsEditor(page);
      await page.evaluate(() => localStorage.clear());
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });

      // Layout: scoped GET loads the regions (locked Header, unlocked Main).
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-Header"]'),
      ).toHaveAttribute("data-locked", "true");
      await expect(
        page.locator('[data-testid="assembly-region-Header-locked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-Main-unlocked"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");

      // Reorder and save: scoped body-only PUT carries the new order.
      await page
        .locator('[data-testid="assembly-region-widget-move-up-Main-1"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await page.locator('[data-testid="assembly-layout-override-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(1);
      const layoutPut = unwrapOverridesPut(pagePuts[0]);
      expect(layoutPut.head).toBeUndefined();
      expect(
        layoutPut.body
          .find((r) => r.name === "Main")
          .widgets.map((w) => w.name),
      ).toEqual(["Text", "Hero"]);
      expect(
        layoutPut.body
          .find((r) => r.name === "Header")
          .widgets.map((w) => w.name),
      ).toEqual(["Nav"]);

      // Style: scoped head-only PUT persists the marked CSS block.
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-preview-frame"]'),
      ).toBeVisible({ timeout: 10_000 });
      await page
        .locator('[data-testid="assembly-style-css"]')
        .fill(".hero { color: red; }");
      await page.locator('[data-testid="assembly-style-save"]').click();
      await expect(
        page.locator('[data-testid="assembly-style-notice"]'),
      ).toContainText(/saved/i, { timeout: 10_000 });
      expect(pagePuts).toHaveLength(2);
      const stylePut = unwrapOverridesPut(pagePuts[1]);
      expect(stylePut.body).toBeUndefined();
      expect(stylePut.head).toContain("data-perc-page-css-override");
      expect(stylePut.head).toContain(".hero { color: red; }");
      expect(stylePut.head).toContain('name="generator"');

      // Both load and save went through the scoped author endpoints only.
      expect(overrideGets.length).toBeGreaterThan(0);
      expect(adminPageRequests).toEqual([]);

      // C5 Live Proof (#9052): committed copy under
      // docs/ai-generated/proofs/issue-9052-author-overrides.png
      await page.screenshot({
        path: "test-results/live-proof-9052-author-overrides.png",
        fullPage: true,
      });

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "Layout mode uploads widget asset images inline with validation, shared warning, and preview refresh (#9197)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      await loginAsAdmin(page);
      await page.evaluate(() => localStorage.clear());
      const { binaryRequests, binaryState, detachUrls, previewRenders } =
        await installAssemblyRoutes(page);
      const pixelPng = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n2UAAAAASUVORK5CYII=",
        "base64",
      );
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator('[data-testid="assembly-overlay-field-displaytitle"]');
      await expect(title).toBeVisible({ timeout: 15_000 });
      await title.fill("Keep me after upload");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();

      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeVisible();

      // Local widget asset (legacy wire without asset id -> usage resolve):
      // validation failure stays inline, then a valid image uploads with an
      // immediate preview refresh.
      const localToggle = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-0"]',
      );
      await expect(localToggle).toBeVisible({ timeout: 15_000 });
      const rendersBefore = previewRenders();
      await localToggle.click();
      const localInput = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-0-input-img"]',
      );
      await expect(localInput).toBeVisible({ timeout: 10_000 });
      await localInput.setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("not an image"),
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-0-error"]'),
      ).toContainText(/image could not be uploaded/i);
      expect(binaryRequests).toHaveLength(0);

      await localInput.setInputFiles({
        name: "pixel.png",
        mimeType: "image/png",
        buffer: pixelPng,
      });
      await expect
        .poll(() => binaryRequests.length, { timeout: 10_000 })
        .toBe(1);
      expect(binaryRequests[0].url).toContain(
        "/itemmanagement/item/binary/77-101-5/img",
      );
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-0-notice"]'),
      ).toContainText(/updated/i);
      await expect
        .poll(() => previewRenders(), { timeout: 10_000 })
        .toBeGreaterThan(rendersBefore);

      // Shared widget asset: warning before any mutation, server error stays
      // inline, retry succeeds, and the existing detach flow is one click away.
      const sharedToggle = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-1"]',
      );
      await expect(sharedToggle).toBeVisible({ timeout: 15_000 });
      await sharedToggle.click();
      const sharedInput = page.locator(
        '[data-testid="assembly-region-widget-asset-binary-Main-1-input-img"]',
      );
      await expect(sharedInput).toBeVisible({ timeout: 10_000 });
      binaryState.failNext = true;
      await sharedInput.setInputFiles({
        name: "fail.png",
        mimeType: "image/png",
        buffer: pixelPng,
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-1-shared-warning"]'),
      ).toContainText(/used elsewhere/i);
      expect(binaryRequests).toHaveLength(1);
      await page
        .locator('[data-testid="assembly-region-widget-asset-binary-Main-1-continue"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-1-error"]'),
      ).toContainText(/not allowed to upload an image/i, { timeout: 10_000 });
      expect(binaryRequests).toHaveLength(2);

      await sharedInput.setInputFiles({
        name: "shared-pixel.png",
        mimeType: "image/png",
        buffer: pixelPng,
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-1-shared-warning"]'),
      ).toBeVisible();
      // C5 Live Proof (#9197): committed copy under
      // docs/ai-generated/proofs/issue-9197-assembly-shared-warning.png
      await page.screenshot({
        path: "test-results/live-proof-9197-assembly-shared-warning.png",
        fullPage: true,
      });
      await page
        .locator('[data-testid="assembly-region-widget-asset-binary-Main-1-continue"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-1-notice"]'),
      ).toContainText(/updated/i, { timeout: 10_000 });
      expect(binaryRequests).toHaveLength(3);
      expect(binaryRequests[2].url).toContain(
        "/itemmanagement/item/binary/98-101-5/img",
      );
      await page.screenshot({
        path: "test-results/live-proof-9197-assembly-binary-upload.png",
        fullPage: true,
      });

      await sharedInput.setInputFiles({
        name: "detach-me.png",
        mimeType: "image/png",
        buffer: pixelPng,
      });
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-binary-Main-1-shared-warning"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="assembly-region-widget-asset-binary-Main-1-detach"]')
        .click();
      await expect
        .poll(() => detachUrls.length, { timeout: 10_000 })
        .toBe(1);
      await expect(
        page.locator('[data-testid="assembly-region-widget-asset-scope-Main-1"]'),
      ).toContainText(/Local asset/i, { timeout: 10_000 });
      expect(binaryRequests).toHaveLength(3);

      // Layout panel is still visible here: the full AssemblyHost root
      // axe scan covers the widget move buttons (#9218).
      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-host"]',
      });
      // C5 Live Proof (#9218): committed copy under
      // docs/ai-generated/proofs/issue-9218-widget-move-buttons.png
      await page.screenshot({
        path: "test-results/live-proof-9218-widget-move-buttons.png",
        fullPage: true,
      });

      // The unsaved Content edit survived every upload and error untouched.
      await page.locator('[data-testid="assembly-mode-tab-content"]').click();
      await expect(title).toHaveValue("Keep me after upload");
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "live preview viewport switcher and Layout/Style undo/redo work end to end (#9244)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      await installAssemblyRoutes(page);
      await loginAsEditor(page);
      await page.evaluate(() => localStorage.clear());
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });

      // Live preview viewport: desktop default, then tablet/mobile presets
      // resize the real preview iframe to the cataloged widths.
      const frame = page.locator('[data-testid="assembly-preview-frame"]');
      await expect(frame).toBeVisible({ timeout: 15_000 });
      await expect(frame).toHaveAttribute("data-viewport", "desktop");
      await expect(frame).toHaveAttribute("data-viewport-width", "1280");
      await page.locator('[data-testid="assembly-preview-viewport-tablet"]').click();
      await expect(frame).toHaveAttribute("data-viewport-width", "768");
      await page.locator('[data-testid="assembly-preview-viewport-mobile"]').click();
      await expect(frame).toHaveAttribute("data-viewport-width", "375");
      const mobileBox = await frame.boundingBox();
      expect(Math.round(mobileBox.width)).toBe(375);

      // Custom width: valid resizes, invalid keeps the last valid width.
      await page.locator('[data-testid="assembly-preview-viewport-custom"]').click();
      const customWidth = page.locator(
        '[data-testid="assembly-preview-viewport-custom-width"]',
      );
      await customWidth.fill("900");
      await expect(frame).toHaveAttribute("data-viewport-width", "900");
      await customWidth.fill("100");
      await expect(
        page.locator('[data-testid="assembly-preview-viewport-invalid"]'),
      ).toBeVisible();
      await expect(frame).toHaveAttribute("data-viewport-width", "900");
      await customWidth.fill("1024");
      await expect(
        page.locator('[data-testid="assembly-preview-viewport-invalid"]'),
      ).toBeHidden();

      // Layout undo/redo: buttons carry proper disabled states, and the
      // Ctrl/Cmd shortcuts act on the active (Layout) history.
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");
      await expect(
        page.locator('[data-testid="assembly-layout-override-undo"]'),
      ).toBeDisabled();
      await expect(
        page.locator('[data-testid="assembly-layout-override-redo"]'),
      ).toBeDisabled();
      await page
        .locator('[data-testid="assembly-region-widget-move-up-Main-1"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");
      await expect(
        page.locator('[data-testid="assembly-layout-override-undo"]'),
      ).toBeEnabled();
      await page.locator('[data-testid="assembly-layout-override-undo"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");
      await page.locator('[data-testid="assembly-layout-override-redo"]').click();
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");

      // Shortcut round-trip from non-editing chrome (the viewport bar).
      await page.locator('[data-testid="assembly-preview-viewport-desktop"]').click();
      await expect(frame).toHaveAttribute("data-viewport-width", "1280");
      await page.keyboard.press("ControlOrMeta+z");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Hero");
      await page.keyboard.press("ControlOrMeta+Shift+z");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("Text");

      // C5 Live Proof (#9244): committed copy under
      // docs/ai-generated/proofs/issue-9244-viewport-undo.png
      await page.screenshot({
        path: "test-results/live-proof-9244-viewport-undo.png",
        fullPage: true,
      });

      // Style undo/redo buttons walk the separate CSS history.
      await page.locator('[data-testid="assembly-mode-tab-style"]').click();
      const css = page.locator('[data-testid="assembly-style-css"]');
      await expect(css).toBeVisible({ timeout: 10_000 });
      await expect(page.locator('[data-testid="assembly-style-undo"]')).toBeDisabled();
      await css.fill(".hero { color: red; }");
      await expect(page.locator('[data-testid="assembly-style-undo"]')).toBeEnabled();
      await page.locator('[data-testid="assembly-style-undo"]').click();
      await expect(css).toHaveValue("");
      await page.locator('[data-testid="assembly-style-redo"]').click();
      await expect(css).toHaveValue(".hero { color: red; }");

      await expectNoSeriousA11yViolations(page, {
        scope: '[data-testid="assembly-preview-viewport-bar"]',
      });
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "item lifecycle actions reuse rename/move/copy/recycle helpers, pickers, and dirty guards (#9368)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(120_000);
      const consoleErrors = watchConsole(page);
      await loginAsEditor(page);
      await page.evaluate(() => localStorage.clear());
      await installAssemblyRoutes(page);
      const lifecycle = await installAssemblyLifecycleRoutes(page);
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      const title = page.locator(
        '[data-testid="assembly-overlay-field-displaytitle"]',
      );
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Rename is guarded by unsaved edits: Cancel keeps the draft and sends
      // no rename POST; a second attempt confirms, discards, and updates the
      // active name/path plus the refreshed overlay.
      const renameName = page.locator('[data-testid="editor-rename-name"]');
      await expect(renameName).toHaveValue("Home");
      await title.fill("Draft change before rename");
      await expect(
        page.locator('[data-testid="assembly-session-dirty"]'),
      ).toBeVisible();
      await renameName.fill("Home Renamed");
      await page.locator('[data-testid="editor-rename"]').click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeVisible();
      await page
        .locator('[data-testid="assembly-lifecycle-confirm-cancel"]')
        .click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeHidden();
      expect(lifecycle.renameBodies).toHaveLength(0);
      await expect(page.locator('[data-testid="assembly-session-dirty"]')).toBeVisible();
      await expect(title).toHaveValue("Draft change before rename");

      await page.locator('[data-testid="editor-rename"]').click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeVisible();
      await page.locator('[data-testid="assembly-lifecycle-confirm-ok"]').click();
      await expect(page.locator('[data-testid="editor-renamed"]')).toBeVisible();
      await expect(renameName).toHaveValue("Home Renamed");
      await expect(page.locator('[data-testid="assembly-host"]')).toHaveAttribute(
        "data-item-path",
        "//Sites/SiteA/Home Renamed",
      );
      expect(lifecycle.renameBodies).toHaveLength(1);
      expect(lifecycle.renameBodies[0].RenameFolderItemRequest).toEqual({
        itemPath: "//Sites/SiteA/Home",
        newName: "Home Renamed",
      });
      await expect(page.locator('[data-testid="assembly-session-clean"]')).toBeVisible();

      // Move through the shared destination picker: updates the tracked path
      // and stays on the same content id.
      await page.locator('[data-testid="editor-move"]').click();
      await expect(
        page.locator('[data-testid="explorer-move-dest-picker"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="explorer-move-dest-input"]'),
      ).toHaveValue("//Sites/SiteA");
      await page
        .locator('[data-testid="explorer-move-dest-input"]')
        .fill("//Sites/Other");
      await page.locator('[data-testid="explorer-move-dest-ok"]').click();
      await expect(page.locator('[data-testid="editor-move-done"]')).toBeVisible();
      await expect(page.locator('[data-testid="assembly-host"]')).toHaveAttribute(
        "data-item-path",
        "//Sites/Other/Home Renamed",
      );
      expect(lifecycle.moveBodies).toHaveLength(1);
      expect(lifecycle.moveBodies[0].MoveFolderItem).toEqual({
        itemPath: "//Sites/SiteA/Home Renamed",
        targetFolderPath: "//Sites/Other",
      });

      // Copy to folder stays on the original item and reports the target.
      await page.locator('[data-testid="editor-copy-to-folder"]').click();
      await expect(
        page.locator('[data-testid="explorer-copy-dest-picker"]'),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid="explorer-copy-dest-input"]'),
      ).toHaveValue("//Sites/Other");
      await page
        .locator('[data-testid="explorer-copy-dest-input"]')
        .fill("//Sites/Archive");
      await page.locator('[data-testid="explorer-copy-dest-ok"]').click();
      await expect(
        page.locator('[data-testid="editor-copy-to-folder-done"]'),
      ).toContainText("//Sites/Archive");
      expect(lifecycle.copyFolderBodies).toHaveLength(1);
      expect(lifecycle.copyFolderBodies[0].CopyFolderItemRequest).toEqual({
        itemPath: "//Sites/Other/Home Renamed",
        targetFolderPath: "//Sites/Archive",
      });
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("42");

      // New copy confirms in-app, calls itemmanagement newCopy, and lands on
      // the new content id.
      await page.locator('[data-testid="editor-new-copy"]').click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeVisible();
      await page.locator('[data-testid="assembly-lifecycle-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("99");
      expect(lifecycle.newCopyUrls).toHaveLength(1);
      expect(lifecycle.newCopyUrls[0]).toMatch(/\/newCopy\/42$/);
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Promotable version lands on the numeric id from the GUID result.
      await expect(renameName).toHaveValue("Home Copy");
      await page.locator('[data-testid="editor-promotable-version"]').click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeVisible();
      await page.locator('[data-testid="assembly-lifecycle-confirm-ok"]').click();
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("100");
      expect(lifecycle.promotableUrls).toHaveLength(1);
      expect(lifecycle.promotableUrls[0]).toMatch(/\/promotableVersion\/99$/);
      await expect(title).toBeVisible({ timeout: 15_000 });

      // Preview only maps to the read-only view session: lifecycle controls
      // disappear and return after toggling back.
      await page.locator('[data-testid="assembly-preview-only-toggle"]').click();
      await expect(page.locator('[data-testid="editor-move"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="editor-rename"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="editor-recycle"]')).toHaveCount(0);
      await page.locator('[data-testid="assembly-preview-only-toggle"]').click();
      await expect(page.locator('[data-testid="editor-recycle"]')).toBeVisible();

      // C5 Live Proof (#9368): committed copy under
      // docs/ai-generated/proofs/issue-9368-assembly-item-lifecycle.png
      await page.screenshot({
        path: "test-results/live-proof-9368-assembly-item-lifecycle.png",
        fullPage: true,
      });

      // Recycle confirms in-app, DELETEs the item path, and leaves for the
      // former parent folder in Explorer.
      await page.locator('[data-testid="editor-recycle"]').click();
      await expect(
        page.locator('[data-testid="assembly-lifecycle-confirm"]'),
      ).toBeVisible();
      await page.locator('[data-testid="assembly-lifecycle-confirm-ok"]').click();
      await expect
        .poll(() => lifecycle.deletes.length, { timeout: 10_000 })
        .toBe(1);
      expect(lifecycle.deletes[0]).toMatch(
        /DELETE .*\/rest\/folders\/item\/.*Sites.*Other.*Home(%20|\s)Renamed/,
      );
      await expect(page).toHaveURL(/\/explorer\?path=%2FSites%2FOther/);
      assertQuietConsole(consoleErrors);
    },
  );

  test(
    "drops a late widget-asset reload after navigating to another item (#9423)",
    { tag: ["@assembly-editor-modes", "@explorer"] },
    async ({ page }) => {
      test.setTimeout(90_000);
      const consoleErrors = watchConsole(page);
      const {
        overrideGets,
        overrideGets43,
        detachUrls,
        holdDetach,
        releaseDetach,
      } = await installAssemblyRoutes(page);
      await loginAsAdmin(page);
      await page.evaluate(() => localStorage.clear());
      holdDetach();
      await page.goto(assemblySpaUrl(BASE_URL, "contentId=42&templateId=7"));
      await expect(page.locator('[data-testid="assembly-host"]')).toBeVisible({
        timeout: 20_000,
      });
      await expect(
        page.locator('[data-testid="assembly-overlay-field-displaytitle"]'),
      ).toBeVisible({ timeout: 15_000 });
      await page.locator('[data-testid="assembly-mode-tab-layout"]').click();
      await expect(page.locator('[data-testid="assembly-layout-panel"]')).toBeVisible();

      // Detach the shared Text asset; the route mock holds the mutation open.
      await page
        .locator('[data-testid="assembly-region-widget-asset-detach-Main-1"]')
        .click();
      await expect.poll(() => detachUrls.length).toBe(1);
      expect(overrideGets).toHaveLength(1);

      // Switch items in-app (SPA history navigation, no reload) while the
      // detach request is still pending.
      await page.evaluate(() => {
        const url = new URL(window.location.href);
        url.searchParams.set("contentId", "43");
        url.searchParams.set("templateId", "7");
        window.history.pushState({}, "", url.toString());
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("43", { timeout: 10_000 });
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("AboutOnly", { timeout: 10_000 });
      expect(overrideGets43).toHaveLength(1);

      // The held detach now completes; the stale continuation must not
      // reload item 42's overrides or paint its notice on item 43.
      const detachResponse = page.waitForResponse((res) =>
        res.url().includes("/rest/pages/42/widgets/w3/asset/detach"),
      );
      releaseDetach();
      await detachResponse;
      await page.waitForTimeout(500);

      expect(overrideGets).toHaveLength(1);
      await expect(
        page.locator('[data-testid="assembly-layout-override-notice"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-0"]'),
      ).toContainText("AboutOnly");
      await expect(
        page.locator('[data-testid="assembly-region-widget-Main-1"]'),
      ).toHaveCount(0);
      await expect(
        page.locator('[data-testid="assembly-content-id"]'),
      ).toContainText("43");

      // C5 Live Proof (#9423): committed copy under
      // docs/ai-generated/proofs/issue-9423-assembly-asset-reload-owner.png
      await page.screenshot({
        path: "test-results/live-proof-9423-asset-reload-owner.png",
        fullPage: true,
      });
      assertQuietConsole(consoleErrors);
    },
  );

});
