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
 * Live-cell verification of widget-asset promote/detach copy semantics (#9099, residual of
 * #8969 Spec 998 Phase 4). Unlike assembly-editor-modes.spec.js (route-mocked), this spec drives
 * the REAL Pages REST endpoints on the H2 QA cell:
 *
 *   create percPage + place percRichText widget (layout-style-overrides PUT)
 *   -> attach a local percRichTextAsset (legacy assetmanagement relationship)
 *   -> POST /pages/{id}/widgets/{wid}/asset/promote   (local -> shared)
 *   -> attach the SAME shared asset to a second page's widget
 *   -> POST /pages/{id}/widgets/{wid}/asset/detach    (shared -> local copy)
 *   -> assert: page1 scope flips shared -> local, page2 still resolves the shared
 *      original, the detached copy carries the LocalContent workflow, and editing
 *      either copy's text does not change the other.
 *
 * The live run surfaced (and this PR fixes) three defects that made the sequence
 * impossible against a real cell:
 *   1. PSWidgetContentFinderUtils rejected template-owner guids (type 4) in
 *      getItemGuid, so every usage/promote/detach/override read 400'd.
 *   2. Flat (unwrapped) JSON bodies for promote/detach/overrides-PUT are rejected
 *      by the CXF/JAXB binder live; the WebUI client now root-wraps (this spec
 *      sends the same wrapped bodies the fixed client sends).
 *   3. PSPathUtils.getBaseFolderFromPath threw StringIndexOutOfBounds for pages
 *      in a one-level subfolder (this spec's fixture lives in Pages/).
 *
 * Service-level detach semantics are unit-tested in PSAssetServiceDetachTest
 * (sitemanage); repository copy/workflow semantics are proven here.
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/widget-asset-detach-live.spec.js
 *
 * QA mode: perc-devctl qa-up -> TEST_CMS_URL + PERC_QA_CELL_SUFFIX=<shard>.
 *
 * @tag widget-asset-detach
 * @tag spec998
 */

const { test, expect } = require("@playwright/test");
const { loginAsAdmin, BASE_URL } = require("./helpers/auth");

const TEMPLATE_ID = "0-4-1016"; // perc.base.Box (regions header/leftsidebar/content/rightsidebar/footer)
const SITE_PAGES_FOLDER = "//Sites/EnterpriseInvestments/Pages";
const WIDGET_TYPE = "percRichText";
const ASSET_CONTENT_TYPE = "percRichTextAsset";

function assetFields(assetObj) {
  const out = {};
  for (const entry of assetObj?.fields?.entry || []) {
    const v = entry.value;
    out[entry.key] = v && typeof v === "object" ? v["$"] : v;
  }
  return out;
}

function scopeChangeOf(body) {
  return body?.WidgetAssetScopeChange || body || {};
}

function usageOf(body) {
  return body?.WidgetAssetUsage || body || {};
}

// Pages REST returns legacy-form asset ids ("1-101-<contentId>") while item
// creation returns finder-form ids ("16777215-101-<contentId>") for the same
// item; compare by content-id suffix.
function contentIdOf(id) {
  return String(id || "").split("-").pop();
}

test.describe("Widget asset promote/detach live copy semantics (#9099)", () => {
  test(
    "promote -> second-page shared attach -> detach -> edit isolation on the H2 cell",
    { tag: ["@widget-asset-detach", "@spec998"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const ts = Date.now();
      const consoleErrors = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => consoleErrors.push(String(err)));

      await loginAsAdmin(page);
      // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9099,
      // same precedent as #5946) — best-effort SPA mount for the CSRF meta tags; login already
      // authenticated, and token extraction below fails loudly if the shell never mounted.
      await page.goto(`${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home`, {
        waitUntil: "domcontentloaded",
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
      const cleanupPaths = [];
      async function recycleBestEffort(finderPath) {
        // DELETE /rest/folders/item/<finder path> recycles; purge by guid when known here is
        // intentionally tolerant: a leftover unique-named QA fixture is harmless, a hard
        // cleanup failure must not mask the verification result.
        const res = await api("delete", `/Rhythmyx/rest/folders/item/${finderPath}`).catch(
          () => null,
        );
        if (res) cleanup.push(`${finderPath} -> ${res.status}`);
      }

      async function createPage(name) {
        const created = await api("post", "/Rhythmyx/services/itemmanagement/item/create", {
          ItemCreateRequest: {
            contentType: "percPage",
            folderPath: SITE_PAGES_FOLDER,
            name,
            templateId: TEMPLATE_ID,
          },
        });
        expect(created.status, `create page ${name}: ${created.text}`).toBe(200);
        const pageId = created.body?.ItemCreateResult?.itemId || "";
        expect(pageId, "created page id").toBeTruthy();
        return pageId;
      }

      async function placeWidget(pageId) {
        const put = await api(
          "put",
          `/Rhythmyx/rest/pages/${encodeURIComponent(pageId)}/layout-style-overrides`,
          {
            PageLayoutStyleOverrides: {
              body: [
                { name: "content", widgets: [{ name: "qa9099widget", type: WIDGET_TYPE }] },
              ],
            },
          },
        );
        expect(put.status, `place widget PUT: ${put.text}`).toBe(200);
        // Server assigns the numeric widget id on save. Read it back from the legacy page
        // load raw text: JS JSON numbers would lose precision on 64-bit random ids, so the
        // exact digit string is extracted with a regex instead.
        const legacy = await api(
          "get",
          `/Rhythmyx/services/pagemanagement/page/${encodeURIComponent(pageId)}`,
        );
        expect(legacy.status, `legacy page load: ${legacy.text}`).toBe(200);
        const match = legacy.text.match(/"widgetItem":\{"id":\[(-?\d+),/);
        expect(match, `widget id in legacy page: ${legacy.text.slice(0, 400)}`).toBeTruthy();
        return match[1];
      }

      async function loadAsset(assetId) {
        const res = await api(
          "get",
          `/Rhythmyx/services/assetmanagement/asset/${encodeURIComponent(assetId)}`,
        );
        expect(res.status, `load asset ${assetId}: ${res.text}`).toBe(200);
        const obj = res.body?.Asset || res.body;
        return { obj, fields: assetFields(obj) };
      }

      async function editAssetText(assetId, text) {
        // Product edit path (EditorHost): checkout, GET editor fields, PUT the mutated
        // field set back. The legacy assetmanagement asset-save endpoint 500s on a
        // round-tripped loaded asset (revision/checkout semantics), while the editor
        // fields contract is what the UI actually saves through.
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9099,
        // same precedent as #5946) — best-effort checkout; assets created by this spec are already
        // checked out to Admin, and the fields PUT below fails loudly if checkout really is required.
        await api("post", `/Rhythmyx/rest/editor/items/${encodeURIComponent(assetId)}/checkout`, {}).catch(
          () => null,
        );
        const fieldsRes = await api(
          "get",
          `/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(assetId)}`,
        );
        expect(fieldsRes.status, `get editor fields: ${fieldsRes.text}`).toBe(200);
        const payload = fieldsRes.body?.ItemEditorFields || fieldsRes.body;
        expect(Array.isArray(payload?.fields), `editor fields shape: ${fieldsRes.text}`).toBe(true);
        const textField = payload.fields.find((f) => f.name === "text");
        expect(textField, `text field present in ${JSON.stringify(payload.fields.map((f) => f.name))}`).toBeTruthy();
        textField.value = text;
        let saved = await api(
          "put",
          `/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(assetId)}`,
          payload,
        );
        if (saved.status >= 400) {
          saved = await api(
            "put",
            `/Rhythmyx/services/itemmanagement/item/fields/${encodeURIComponent(assetId)}`,
            { ItemEditorFields: payload },
          );
        }
        expect(saved.status, `save editor fields: ${saved.text}`).toBe(200);
        const reloaded = await loadAsset(assetId);
        return reloaded.fields.text;
      }

      async function createRichTextAsset(name, text) {
        const created = await api("post", "/Rhythmyx/services/itemmanagement/item/create", {
          ItemCreateRequest: {
            contentType: ASSET_CONTENT_TYPE,
            folderPath: "//Folders/$System$/Assets",
            name,
          },
        });
        expect(created.status, `create asset: ${created.text}`).toBe(200);
        const assetId = created.body?.ItemCreateResult?.itemId || "";
        expect(assetId).toBeTruthy();
        expect(await editAssetText(assetId, text)).toContain(text);
        return assetId;
      }

      async function attach(ownerPageId, widgetId, assetId, resourceType) {
        const rawBody = `{"AssetWidgetRelationship":{"ownerId":"${ownerPageId}","widgetId":${widgetId},"widgetName":"${WIDGET_TYPE}","assetId":"${assetId}","assetOrder":0,"resourceType":"${resourceType}","folderPath":"/Assets"}}`;
        const res = await page.request.post(
          `${BASE_URL}/Rhythmyx/services/assetmanagement/asset/createAssetWidgetRelationship`,
          {
            headers: { "Content-Type": "application/json", Accept: "text/plain", ...csrf },
            data: rawBody,
          },
        );
        const text = await res.text().catch(() => "");
        expect(res.status(), `attach ${resourceType}: ${text}`).toBe(200);
        return text.trim();
      }

      async function usage(pageId, widgetId) {
        const res = await api(
          "get",
          `/Rhythmyx/rest/pages/${encodeURIComponent(pageId)}/widgets/${widgetId}/asset/usage`,
        );
        expect(res.status, `usage: ${res.text}`).toBe(200);
        return usageOf(res.body);
      }

      const pageName1 = `qa9099a${ts}`;
      const pageName2 = `qa9099b${ts}`;
      const sharedName = `qa9099shared${ts}`;
      const sharedFolder = `Assets/${sharedName}`;
      const originalText = "<p>qa9099-original-body</p>";

      let pageId1;
      let pageId2;
      try {
        // 1) Page 1 + widget + local rich-text asset.
        pageId1 = await createPage(pageName1);
        const widgetId1 = await placeWidget(pageId1);
        const localAssetId = await createRichTextAsset(`qa9099asset${ts}`, originalText);
        cleanupPaths.push(`Assets/qa9099asset${ts}`);
        await attach(pageId1, widgetId1, localAssetId, "local");

        const usageLocal = await usage(pageId1, widgetId1);
        expect(usageLocal.scope, JSON.stringify(usageLocal)).toBe("local");
        expect(contentIdOf(usageLocal.assetId)).toBe(contentIdOf(localAssetId));

        // 2) Promote local -> shared.
        const promote = await api(
          "post",
          `/Rhythmyx/rest/pages/${encodeURIComponent(pageId1)}/widgets/${widgetId1}/asset/promote`,
          {
            WidgetAssetPromoteRequest: {
              widgetType: WIDGET_TYPE,
              name: sharedName,
              folderPath: sharedFolder,
            },
          },
        );
        expect(promote.status, `promote: ${promote.text}`).toBe(200);
        const promoted = scopeChangeOf(promote.body);
        expect(promoted.scope).toBe("shared");
        expect(promoted.name).toBe(sharedName);
        const sharedAssetId = promoted.assetId;
        expect(sharedAssetId).toBeTruthy();
        expect(contentIdOf(sharedAssetId)).not.toBe(contentIdOf(localAssetId));

        const usageShared = await usage(pageId1, widgetId1);
        expect(usageShared.scope).toBe("shared");
        expect(contentIdOf(usageShared.assetId)).toBe(contentIdOf(sharedAssetId));

        const sharedLoaded = await loadAsset(sharedAssetId);
        expect(sharedLoaded.fields.text).toContain(originalText);
        const sharedWorkflow = sharedLoaded.fields.sys_workflowid;

        // 3) Second page referencing the same shared original.
        pageId2 = await createPage(pageName2);
        const widgetId2 = await placeWidget(pageId2);
        await attach(pageId2, widgetId2, sharedAssetId, "shared");
        const usagePage2Shared = await usage(pageId2, widgetId2);
        expect(usagePage2Shared.scope).toBe("shared");
        expect(contentIdOf(usagePage2Shared.assetId)).toBe(contentIdOf(sharedAssetId));

        // 4) Detach page 1 back to a local copy.
        const detach = await api(
          "post",
          `/Rhythmyx/rest/pages/${encodeURIComponent(pageId1)}/widgets/${widgetId1}/asset/detach`,
          { WidgetAssetDetachRequest: { widgetType: WIDGET_TYPE } },
        );
        expect(detach.status, `detach: ${detach.text}`).toBe(200);
        const detached = scopeChangeOf(detach.body);
        expect(detached.scope).toBe("local");
        const detachedAssetId = detached.assetId;
        expect(detachedAssetId).toBeTruthy();
        expect(contentIdOf(detachedAssetId)).not.toBe(contentIdOf(sharedAssetId));
        expect(contentIdOf(detachedAssetId)).not.toBe(contentIdOf(localAssetId));

        // 5) Scope flips on page 1; page 2 still resolves the shared original.
        const usagePage1Local = await usage(pageId1, widgetId1);
        expect(usagePage1Local.scope).toBe("local");
        expect(contentIdOf(usagePage1Local.assetId)).toBe(contentIdOf(detachedAssetId));
        const usagePage2StillShared = await usage(pageId2, widgetId2);
        expect(usagePage2StillShared.scope).toBe("shared");
        expect(contentIdOf(usagePage2StillShared.assetId)).toBe(contentIdOf(sharedAssetId));

        // 6) Detached copy: same content, LocalContent workflow.
        const ctRes = await api(
          "get",
          `/Rhythmyx/services/contenttypes/${ASSET_CONTENT_TYPE}`,
        );
        const detail = ctRes.body?.ContentTypeDetail || ctRes.body || {};
        const localWf = (detail.allowedWorkflows || []).find((w) => w.name === "LocalContent");
        const localWorkflowId = localWf?.guid ? String(localWf.guid.uuid) : "7";
        const detachedLoaded = await loadAsset(detachedAssetId);
        if (detachedLoaded.fields.sys_title) {
          cleanupPaths.push(`Assets/${sharedName}/${detachedLoaded.fields.sys_title}`);
        }
        expect(detachedLoaded.fields.text).toContain(originalText);
        expect(
          detachedLoaded.fields.sys_workflowid,
          `detached workflow (shared was ${sharedWorkflow})`,
        ).toBe(localWorkflowId);

        // 7) Edit isolation in both directions.
        // Server wraps saved rich text in <div class="rxbodyfield">; assert on the
        // unique markers rather than exact equality.
        expect(await editAssetText(detachedAssetId, "<p>qa9099-detached-edit</p>")).toContain(
          "qa9099-detached-edit",
        );
        const sharedAfterDetachedEdit = (await loadAsset(sharedAssetId)).fields.text;
        expect(sharedAfterDetachedEdit).toContain(originalText);
        expect(sharedAfterDetachedEdit).not.toContain("qa9099-detached-edit");

        expect(await editAssetText(sharedAssetId, "<p>qa9099-shared-edit</p>")).toContain(
          "qa9099-shared-edit",
        );
        const detachedAfterSharedEdit = (await loadAsset(detachedAssetId)).fields.text;
        expect(detachedAfterSharedEdit).toContain("qa9099-detached-edit");
        expect(detachedAfterSharedEdit).not.toContain("qa9099-shared-edit");

        expect(consoleErrors, consoleErrors.join("\n")).toEqual([]);
      } finally {
        if (pageId1) await recycleBestEffort(`Sites/EnterpriseInvestments/Pages/${pageName1}.html`);
        if (pageId2) await recycleBestEffort(`Sites/EnterpriseInvestments/Pages/${pageName2}.html`);
        for (const assetPath of cleanupPaths) await recycleBestEffort(assetPath);
        await recycleBestEffort(`Assets/${sharedName}/${sharedName}`);
      }
    },
  );
});
