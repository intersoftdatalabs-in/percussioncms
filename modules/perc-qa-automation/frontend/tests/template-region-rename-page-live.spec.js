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
 * Live-cell proof that a page-owned widget survives a template region rename
 * (#9624, residual of #9582 server-side migration, PR #9626). The #9570 spec
 * (design-page-template-layout.spec.js) proves the Design editor rename UI
 * round-trips the template; this spec proves the page leg end-to-end against
 * a real H2 QA cell by driving the same REST contracts the UI uses:
 *
 *   create writable template copy (perc.base.Box clone)
 *   -> create percPage on the copy + place a percRichText widget in the
 *      "content" region (layout-style-overrides PUT) with a marker-text asset
 *   -> baseline assembled render contains the marker inside #content
 *   -> rename region content -> qa9624main<ts> in the template XML
 *      (regionId element, start-tag/bodyMarkup id attributes, #region(...)
 *      macros, legacy id attributes) and POST the template save
 *   -> stored template carries only the new id; the page's region branches
 *      and widget associations are migrated to the new id in the same save
 *   -> assembled render (pagemanagement/render/page — the assembly publish
 *      consumes per page) still contains the marker inside the renamed
 *      region; re-saving the renamed template is idempotent
 *
 * Publish-to-server is not asserted here: the CMS-only H2 QA cell provisions
 * no publish server (GET /sitemanage/publish/page/{id} fails with a
 * pubServer-null error on this cell topology, verified while authoring), so
 * the assembled render is the strongest publish-path evidence available
 * without a DTS cell; DTS-backed published-site specs keep their own skip
 * contract (published-site-smoke.spec.js).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/template-region-rename-page-live.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + PERC_QA_CELL_SUFFIX=<shard>.
 *
 * @tag template-region-rename
 * @tag spec998
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");
const { filterConsoleNoise } = require("./helpers/design-spa-surface");
const { proofScreenshot } = require("./helpers/proof-shot");

const SOURCE_TEMPLATE_NAME = "perc.base.Box"; // regions header/leftsidebar/content/rightsidebar/footer
const SITE_PAGES_FOLDER = "//Sites/EnterpriseInvestments/Pages";
const OLD_REGION = "content";
const WIDGET_TYPE = "percRichText";
const ASSET_CONTENT_TYPE = "percRichTextAsset";

function rowsOf(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

/** Every {@code regionId} value anywhere in a parsed legacy-page payload. */
function collectRegionIds(node, out = []) {
  if (Array.isArray(node)) {
    for (const item of node) collectRegionIds(item, out);
  } else if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node)) {
      if (key === "regionId" && typeof value === "string") out.push(value);
      else collectRegionIds(value, out);
    }
  }
  return out;
}

/**
 * Rename a region in a {@code GET /pagemanagement/template/{id}} XML document
 * the same way the Design editor's {@code renamedRegion} does (see
 * pageTemplateLayoutModel.ts): regionId element, start-tag/bodyMarkup
 * {@code id="..."} attributes, direct {@code #region("...")} macros, and any
 * legacy {@code id} attribute entry. Returns the rewritten XML plus carrier
 * counts so callers can assert every expected carrier was rewritten.
 */
function renameRegionInTemplateXml(xml, fromId, toId) {
  const counts = { regionId: 0, idAttr: 0, macro: 0, legacyAttr: 0 };
  const esc = fromId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let out = xml.replace(new RegExp(`<regionId>${esc}</regionId>`, "g"), () => {
    counts.regionId += 1;
    return `<regionId>${toId}</regionId>`;
  });
  out = out.replace(new RegExp(`id="${esc}"`, "g"), () => {
    counts.idAttr += 1;
    return `id="${toId}"`;
  });
  out = out.replace(new RegExp(`#region\\("${esc}"`, "g"), () => {
    counts.macro += 1;
    return `#region("${toId}"`;
  });
  out = out.replace(
    new RegExp(`(<name>id</name><value>)${esc}(</value>)`, "g"),
    (match, open, close) => {
      counts.legacyAttr += 1;
      return `${open}${toId}${close}`;
    },
  );
  out = out.replace(
    new RegExp(`(<value>)${esc}(</value><name>id</name>)`, "g"),
    (match, open, close) => {
      counts.legacyAttr += 1;
      return `${open}${toId}${close}`;
    },
  );
  return { xml: out, counts };
}

/**
 * The template save endpoint resolves the existing template from the root
 * {@code <id>} element, which the GET response omits (WebUI
 * pageTemplateXml.ts injects it the same way). Append it as the last root
 * child when no root id precedes {@code <bodyMarkup>}.
 */
function ensureRootTemplateId(xml, templateId) {
  if (/^<\?xml[^>]*\?><Template>(?:(?!<bodyMarkup>)[\s\S])*?<id>/.test(xml)) {
    return xml;
  }
  return xml.replace(/<\/Template>\s*$/, `<id>${templateId}</id></Template>`);
}

function templateRegionIds(xml) {
  return [...xml.matchAll(/<regionId>([^<]*)<\/regionId>/g)].map((m) => m[1]);
}

/** Rendered HTML slice from a region's opening div to the next region div. */
function regionSlice(html, regionId) {
  const start = html.indexOf(`<div id="${regionId}"`);
  expect(start, `render contains <div id="${regionId}">`).toBeGreaterThanOrEqual(0);
  const rest = html.slice(start + 1);
  const next = rest.search(/<div id="[A-Za-z]/);
  return next >= 0 ? rest.slice(0, next) : rest;
}

test.describe("Template region rename: page widget survives rename + republish assembly (#9624)", () => {
  test(
    "page-owned widget migrates with the renamed template region on the H2 cell",
    { tag: ["@template-region-rename", "@spec998"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const ts = Date.now();
      const marker = `qa9624-live-marker-${ts}`;
      const newRegionId = `qa9624main${ts}`;
      const templateName = `qa9624tpl${ts}`;
      const pageName = `qa9624pg${ts}`;
      const assetName = `qa9624asset${ts}`;
      const consoleErrors = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => consoleErrors.push(String(err)));

      await loginAsAdmin(page);
      await page.goto(`${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home`, {
        waitUntil: "domcontentloaded",
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9624, same precedent as #9099/#5946) — best-effort SPA mount for CSRF meta tags; token extraction below fails loudly if the shell never mounted.
      }).catch(() => {});
      await page.waitForTimeout(1500);
      const tokenInfo = await page.evaluate(() => {
        const meta = (n) =>
          document.querySelector(`meta[name="${n}"]`)?.getAttribute("content") || "";
        return {
          owasp: (window.OWASP_CSRFTOKEN && window.OWASP_CSRFTOKEN.token) || "",
          metaCsrf: meta("_csrf"),
          metaHeader: meta("_csrf_header") || "OWASP-CSRFTOKEN",
        };
      });
      const csrf = {};
      const tok = tokenInfo.owasp || tokenInfo.metaCsrf;
      if (tok) csrf[tokenInfo.metaHeader || "OWASP-CSRFTOKEN"] = tok;
      const jsonHeaders = {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
        ...csrf,
      };

      async function api(method, path, data, headers = jsonHeaders) {
        const res =
          data === undefined
            ? await page.request[method](`${BASE_URL}${path}`, { headers })
            : await page.request[method](`${BASE_URL}${path}`, { headers, data });
        const text = await res.text().catch(() => "");
        let body = null;
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
        return { status: res.status(), body, text };
      }

      const cleanup = [];
      async function recycleBestEffort(finderPath) {
        // DELETE /rest/folders/item/<finder path> recycles; intentionally tolerant:
        // a leftover unique-named QA fixture is harmless, a hard cleanup failure
        // must not mask the verification result.
        const res = await api("delete", `/Rhythmyx/rest/folders/item/${finderPath}`).catch(
          () => null,
        );
        if (res) cleanup.push(`${finderPath} -> ${res.status}`);
      }

      async function loadPageRegionIds96(pageId) {
        const legacy = await api(
          "get",
          `/Rhythmyx/services/pagemanagement/page/${encodeURIComponent(pageId)}`,
        );
        expect(legacy.status, `legacy page load: ${legacy.text}`).toBe(200);
        return { legacy, regionIds: collectRegionIds(legacy.body) };
      }

      async function renderPage(pageId) {
        const res = await api(
          "get",
          `/Rhythmyx/services/pagemanagement/render/page/${encodeURIComponent(pageId)}`,
          undefined,
          { Accept: "text/html", ...csrf },
        );
        expect(res.status, `page render: ${res.text.slice(0, 300)}`).toBe(200);
        return res.text;
      }

      async function saveTemplateXml(templateId, xml) {
        const res = await page.request.post(
          `${BASE_URL}/Rhythmyx/services/pagemanagement/template/`,
          {
            headers: { "Content-Type": "application/xml", Accept: "application/xml", ...csrf },
            data: xml,
          },
        );
        const text = await res.text().catch(() => "");
        return { status: res.status(), text };
      }

      async function loadTemplateXml(templateId) {
        const res = await api(
          "get",
          `/Rhythmyx/services/pagemanagement/template/${encodeURIComponent(templateId)}`,
          undefined,
          { Accept: "application/xml", ...csrf },
        );
        expect(res.status, `template load: ${res.text.slice(0, 300)}`).toBe(200);
        return res.text;
      }

      let templateId = "";
      let pageId = "";
      let assetId = "";
      let pagesFolder = SITE_PAGES_FOLDER;
      let siteFolderRelPath = "Sites/EnterpriseInvestments";
      try {
        // Catalog preconditions (skip cleanly on a cell without CM1 seeds).
        const summaries = await api(
          "get",
          "/Rhythmyx/services/pagemanagement/template/summary/all",
        );
        expect(summaries.status, `template summaries: ${summaries.text}`).toBe(200);
        const templateRows = rowsOf(summaries.body, [
          "TemplateSummary",
          "TemplateSummaryList",
        ]);
        const source = templateRows.find((row) => row && row.name === SOURCE_TEMPLATE_NAME);
        const sitesRes = await api("get", "/Rhythmyx/services/sitemanage/site");
        const siteRows = rowsOf(sitesRes.body, ["SiteSummary"]);
        // Fixture folder/cleanup paths derive from the selected site's own
        // folderPath, so the prerequisites never pass on a cell whose site
        // layout the hardcoded-style paths could not support (Codex P2).
        const site =
          siteRows.find((row) => row && String(row.name || "").includes("Enterprise")) ||
          null;
        if (!source || !site || !site.folderPath) {
          test.skip(
            true,
            "Needs perc.base.Box + the EnterpriseInvestments site (with folderPath) on this QA cell",
          );
          return;
        }
        pagesFolder = `${String(site.folderPath).replace(/\/+$/, "")}/Pages`;
        siteFolderRelPath = String(site.folderPath).replace(/^\/+/, "").replace(/\/+$/, "");

        // 1) Writable template copy filed on the selected site.
        const created = await api("post", "/Rhythmyx/services/sitemanage/sitetemplates/", {
          SiteTemplates: {
            createTemplates: [
              { name: templateName, sourceTemplateId: source.id, siteIds: [site.id] },
            ],
          },
        });
        expect(created.status, `create template copy: ${created.text}`).toBe(200);
        const createdRows = rowsOf(created.body, [
          "TemplateSummary",
          "TemplateSummaryList",
        ]);
        const createdRow =
          createdRows.find((row) => row && row.name === templateName) || createdRows[0];
        templateId = createdRow && createdRow.id ? String(createdRow.id) : "";
        expect(templateId, "created template id").toBeTruthy();

        // 2) Page on the copy + page-owned percRichText widget in OLD_REGION.
        const pageCreated = await api("post", "/Rhythmyx/services/itemmanagement/item/create", {
          ItemCreateRequest: {
            contentType: "percPage",
            folderPath: pagesFolder,
            name: pageName,
            templateId,
          },
        });
        expect(pageCreated.status, `create page: ${pageCreated.text}`).toBe(200);
        pageId = pageCreated.body?.ItemCreateResult?.itemId || "";
        expect(pageId, "created page id").toBeTruthy();

        const placed = await api(
          "put",
          `/Rhythmyx/rest/pages/${encodeURIComponent(pageId)}/layout-style-overrides`,
          {
            PageLayoutStyleOverrides: {
              body: [
                { name: OLD_REGION, widgets: [{ name: "qa9624widget", type: WIDGET_TYPE }] },
              ],
            },
          },
        );
        expect(placed.status, `place widget: ${placed.text}`).toBe(200);
        // Server assigns the numeric widget id on save; read the exact digit
        // string from the raw legacy payload (JS numbers lose 64-bit precision).
        const legacy0 = await api(
          "get",
          `/Rhythmyx/services/pagemanagement/page/${encodeURIComponent(pageId)}`,
        );
        const widgetMatch = legacy0.text.match(/"widgetItem":\{"id":\[(-?\d+),/);
        expect(widgetMatch, `widget id in legacy page: ${legacy0.text.slice(0, 400)}`).toBeTruthy();
        const widgetId = widgetMatch[1];

        // 3) Marker-text local rich-text asset attached to the widget.
        const assetCreated = await api(
          "post",
          "/Rhythmyx/services/itemmanagement/item/create",
          {
            ItemCreateRequest: {
              contentType: ASSET_CONTENT_TYPE,
              folderPath: "//Folders/$System$/Assets",
              name: assetName,
            },
          },
        );
        expect(assetCreated.status, `create asset: ${assetCreated.text}`).toBe(200);
        assetId = assetCreated.body?.ItemCreateResult?.itemId || "";
        expect(assetId, "created asset id").toBeTruthy();
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9624, same precedent as #9099) — best-effort checkout; spec-created assets are already checked out to Admin and the fields PUT below fails loudly if checkout really is required.
        await api("post", `/Rhythmyx/rest/editor/items/${encodeURIComponent(assetId)}/checkout`, {}).catch(
          () => null,
        );
        const fieldsRes = await api(
          "get",
          `/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(assetId)}`,
        );
        expect(fieldsRes.status, `get editor fields: ${fieldsRes.text}`).toBe(200);
        const payload = fieldsRes.body?.ItemEditorFields || fieldsRes.body;
        const textField = payload.fields.find((f) => f.name === "text");
        expect(textField, "asset text field present").toBeTruthy();
        textField.value = `<p>${marker}</p>`;
        let savedAsset = await api(
          "put",
          `/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(assetId)}`,
          payload,
        );
        if (savedAsset.status >= 400) {
          savedAsset = await api(
            "put",
            `/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(assetId)}`,
            { ItemEditorFields: payload },
          );
        }
        expect(savedAsset.status, `save asset text: ${savedAsset.text}`).toBe(200);

        const rawBody = `{"AssetWidgetRelationship":{"ownerId":"${pageId}","widgetId":${widgetId},"widgetName":"${WIDGET_TYPE}","assetId":"${assetId}","assetOrder":0,"resourceType":"local","folderPath":"/Assets"}}`;
        const attachRes = await page.request.post(
          `${BASE_URL}/Rhythmyx/services/assetmanagement/asset/createAssetWidgetRelationship`,
          {
            headers: { "Content-Type": "application/json", Accept: "text/plain", ...csrf },
            data: rawBody,
          },
        );
        const attachText = await attachRes.text().catch(() => "");
        expect(attachRes.status(), `attach asset: ${attachText}`).toBe(200);

        // 4) Baseline: assembled output carries the marker in OLD_REGION.
        const renderBefore = await renderPage(pageId);
        expect(regionSlice(renderBefore, OLD_REGION)).toContain(marker);

        // 5) Rename OLD_REGION -> newRegionId in the template XML + save.
        //    The #9582 save-layer migration must rewrite the page's branches
        //    in the same save operation.
        const storedXml = await loadTemplateXml(templateId);
        expect(templateRegionIds(storedXml)).toContain(OLD_REGION);
        const renamed = renameRegionInTemplateXml(storedXml, OLD_REGION, newRegionId);
        expect(renamed.counts.regionId).toBeGreaterThanOrEqual(1);
        expect(renamed.counts.idAttr).toBeGreaterThanOrEqual(1);
        expect(renamed.counts.macro).toBeGreaterThanOrEqual(1);
        const saveRes = await saveTemplateXml(
          templateId,
          ensureRootTemplateId(renamed.xml, templateId),
        );
        expect(saveRes.status, `template rename save: ${saveRes.text.slice(0, 500)}`).toBe(200);

        const storedAfter = await loadTemplateXml(templateId);
        expect(templateRegionIds(storedAfter)).toContain(newRegionId);
        expect(templateRegionIds(storedAfter)).not.toContain(OLD_REGION);
        expect(storedAfter).not.toContain(`id="${OLD_REGION}"`);
        expect(storedAfter).not.toContain(`#region("${OLD_REGION}"`);

        // 6) Page branches migrated to the new id (regions + associations).
        const afterPage = await loadPageRegionIds96(pageId);
        expect(afterPage.regionIds).toContain(newRegionId);
        expect(afterPage.regionIds).not.toContain(OLD_REGION);

        // 7) Assembled output still renders the widget inside the renamed
        //    region — browser proof on the live render URL.
        const renderAfter = await renderPage(pageId);
        expect(regionSlice(renderAfter, newRegionId)).toContain(marker);
        expect(regionSlice(renderAfter, newRegionId)).not.toContain(
          `<div id="${OLD_REGION}"`,
        );
        await page.goto(
          `${BASE_URL}/Rhythmyx/services/pagemanagement/render/page/${encodeURIComponent(pageId)}`,
          { waitUntil: "networkidle" },
        );
        const renamedRegionDiv = page.locator(`div[id="${newRegionId}"]`);
        await expect(renamedRegionDiv).toContainText(marker);
        await proofScreenshot(
          renamedRegionDiv,
          "issue-9624-template-region-rename-live.png",
        );

        // 8) Idempotent re-save: verdict unchanged, page still migrated.
        const resaveXml = await loadTemplateXml(templateId);
        const resave = await saveTemplateXml(
          templateId,
          ensureRootTemplateId(resaveXml, templateId),
        );
        expect(resave.status, `template idempotent re-save: ${resave.text.slice(0, 500)}`).toBe(200);
        const afterResave = await loadPageRegionIds96(pageId);
        expect(afterResave.regionIds).toContain(newRegionId);
        expect(afterResave.regionIds).not.toContain(OLD_REGION);
        const renderResaved = await renderPage(pageId);
        expect(regionSlice(renderResaved, newRegionId)).toContain(marker);

        // The assembled render page references PercGlobalVariables.js, which
        // this QA cell serves as text/html (browser MIME refusal) — a
        // pre-existing render-page quirk unrelated to the rename migration,
        // observed on the authoring probe run. Exclude that one refusal;
        // every other console/page error still fails the spec.
        const actionableErrors = filterConsoleNoise(consoleErrors).filter(
          (e) => !/PercGlobalVariables\.js.*MIME type.*not executable/i.test(String(e)),
        );
        expect(actionableErrors, consoleErrors.join("\n")).toEqual([]);
      } finally {
        if (pageId) {
          await recycleBestEffort(`${siteFolderRelPath}/Pages/${pageName}.html`);
        }
        if (assetId) {
          await recycleBestEffort(`Assets/${assetName}`);
        }
        if (templateId) {
          await api(
            "delete",
            `/Rhythmyx/services/pagemanagement/template/${encodeURIComponent(templateId)}`,
          ).catch(() => null);
        }
      }
    },
  );
});
