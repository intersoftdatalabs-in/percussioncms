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
 * Live-cell proof that a template region rename migrates the theme's persisted
 * {@code perc/perc_region.css} rules in the same template save (#9648, residual
 * of #9584 server-side theme region CSS migration, PR #9649). The #9624 spec
 * (template-region-rename-page-live.spec.js) proves the page-widget leg; this
 * spec proves the theme CSS leg end-to-end against a real H2 QA cell through
 * the same REST contracts the Design/legacy template flows use:
 *
 *   create a unique theme (copied from default) and assign it to a writable
 *   template copy (perc.base.Box clone)
 *   -> create a percPage on the copy
 *   -> seed persisted region CSS rules through the legacy region-CSS lifecycle
 *      (prepareForEdit -> saveRegionCSS -> mergeRegionCSS): a self rule for
 *      the outer "container" region, a rule for the inner "content" region and
 *      a descendant rule for "header" under the renamed outer region
 *   -> baseline assembled render carries the rules under the old ids
 *   -> rename container -> new outer and content -> new inner in the template
 *      XML and POST the template save
 *   -> stored template carries only the new ids; the theme's persisted
 *      perc_region.css has the migrated selectors (no stale #container/#content
 *      selectors for the migrated rules) and keeps the property values
 *   -> assembled render (pagemanagement/render/page — the assembly publish
 *      consumes per page) links the migrated CSS, computes the migrated
 *      styling on the renamed region divs, and no longer has the old ids
 *   -> a no-op template re-save leaves the CSS byte-identical
 *
 * Publish-to-server is not asserted here: the CMS-only H2 QA cell provisions no
 * publish server (GET /sitemanage/publish/page/{id} fails with a pubServer-null
 * error on this cell topology, verified while authoring #9624), so the
 * assembled render plus the persisted CSS file rendered into it is the
 * strongest publish-path evidence available without a DTS cell; DTS-backed
 * published-site specs keep their own skip contract (published-site-smoke.spec.js).
 *
 * Surface-filtered only:
 *   npm run test:surface -- --path tests/template-region-rename-region-css-live.spec.js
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

const SOURCE_TEMPLATE_NAME = "perc.base.Box"; // regions container/header/content/...
const OLD_OUTER = "container";
const OLD_INNER = "content";
const OLD_DESCENDANT = "header";

function rowsOf(payload, keys) {
  if (Array.isArray(payload)) return payload;
  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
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

/** Point the template XML at the unique QA theme (inserts the element if omitted). */
function setTemplateThemeXml(xml, theme) {
  if (/<theme>[^<]*<\/theme>/.test(xml)) {
    return xml.replace(/<theme>[^<]*<\/theme>/, `<theme>${theme}</theme>`);
  }
  if (/<description>[\s\S]*?<\/description>/.test(xml)) {
    return xml.replace(
      /(<description>[\s\S]*?<\/description>)/,
      `$1<theme>${theme}</theme>`,
    );
  }
  return xml.replace(/<bodyMarkup>/, `<theme>${theme}</theme><bodyMarkup>`);
}

function templateRegionIds(xml) {
  return [...xml.matchAll(/<regionId>([^<]*)<\/regionId>/g)].map((m) => m[1]);
}

function templateTheme(xml) {
  const match = xml.match(/<theme>([^<]*)<\/theme>/);
  return match ? match[1] : "";
}

/** Rendered HTML slice from a region's opening div to the next region div. */
function regionSlice(html, regionId) {
  const start = html.indexOf(`<div id="${regionId}"`);
  expect(start, `render contains <div id="${regionId}">`).toBeGreaterThanOrEqual(0);
  const rest = html.slice(start + 1);
  const next = rest.search(/<div id="[A-Za-z]/);
  return next >= 0 ? rest.slice(0, next) : rest;
}

/** The persisted region CSS link the assembled page renders. */
function regionCssHref(renderHtml) {
  const match = renderHtml.match(
    /<link[^>]+href="([^"]*perc_region\.css[^"]*)"/i,
  );
  return match ? match[1] : "";
}

test.describe("Template region rename: theme region CSS migrates on save (#9648)", () => {
  test(
    "persisted perc_region.css selectors and rendered styling follow a renamed region + outer region",
    { tag: ["@template-region-rename", "@spec998"] },
    async ({ page }) => {
      test.setTimeout(300_000);
      const ts = Date.now();
      const themeName = `qa9648theme${ts}`;
      const templateName = `qa9648tpl${ts}`;
      const pageName = `qa9648pg${ts}`;
      const newOuter = `qa9648outer${ts}`;
      const newInner = `qa9648inner${ts}`;
      const cssOuter = "rgb(17, 34, 51)";
      const cssInner = "rgb(68, 85, 102)";
      const cssDescendant = "rgb(102, 119, 136)";
      const consoleErrors = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
      page.on("pageerror", (err) => consoleErrors.push(String(err)));

      await loginAsAdmin(page);
      await page.goto(`${BASE_URL}/Rhythmyx/cm/app/spa.jsp?entry=home`, {
        waitUntil: "domcontentloaded",
        // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9648, same precedent as #9624/#9099/#5946) — best-effort SPA mount for CSRF meta tags; token extraction below fails loudly if the shell never mounted.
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

      async function postNoBody(path) {
        const res = await page.request.post(`${BASE_URL}${path}`, {
          headers: { Accept: "application/json, text/plain, */*", ...csrf },
        });
        const text = await res.text().catch(() => "");
        return { status: res.status(), text };
      }

      async function saveTemplateXml(xml) {
        const res = await page.request.post(
          `${BASE_URL}/Rhythmyx/services/pagemanagement/template/`,
          {
            headers: {
              "Content-Type": "application/xml",
              Accept: "application/xml",
              ...csrf,
            },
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

      /** Fetch the persisted theme region CSS the page render links (cache-busted). */
      async function fetchPersistedRegionCss(href) {
        expect(href, "render links perc_region.css").toContain("perc_region.css");
        const sep = href.includes("?") ? "&" : "?";
        const url = href.startsWith("http") ? href : `${BASE_URL}${href}`;
        const res = await page.request.get(`${url}${sep}qa9648=${Date.now()}`, {
          headers: { Accept: "text/css,*/*", "Cache-Control": "no-cache" },
        });
        const text = await res.text().catch(() => "");
        expect(res.status(), `region CSS fetch (${url}): ${text.slice(0, 300)}`).toBe(200);
        return text;
      }

      /** Computed background-color of a rendered region div (waits for the linked CSS). */
      async function regionBackground(regionId) {
        const evaluate = () =>
          page.evaluate((id) => {
            const el = document.getElementById(id);
            return el ? getComputedStyle(el).backgroundColor : "";
          }, regionId);
        await page
          .waitForFunction(
            (id) => {
              const el = document.getElementById(id);
              return !!el && getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)";
            },
            regionId,
            { timeout: 15_000 },
          )
          // mkd-code-review[patterns.hard_gate]: adjudicated intentional tests.empty-catch (issue #9648, same precedent as #9624/#9099) — best-effort CSS-applied wait; the computed-style assertion below fails loudly when the styling never loads.
          .catch(() => {});
        return evaluate();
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

      let templateId = "";
      let pageId = "";
      let pagesFolder = "//Sites/EnterpriseInvestments/Pages";
      let siteFolderRelPath = "Sites/EnterpriseInvestments";
      let themeCreated = false;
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
        // layout the hardcoded-style paths could not support.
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

        // 1) Unique theme so the region CSS migration targets only this
        //    template's theme (shared-theme conflicts cannot occur) and the
        //    cleanup deletes the seeded CSS with the theme folder.
        const themeCreatedRes = await api(
          "get",
          `/Rhythmyx/services/pagemanagement/theme/create/${encodeURIComponent(themeName)}`,
        );
        expect(
          themeCreatedRes.status,
          `create theme: ${themeCreatedRes.text.slice(0, 500)}`,
        ).toBe(200);
        themeCreated = true;

        // 2) Writable template copy filed on the selected site, pointed at the
        //    unique theme (no region rename on this first save).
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

        const initialXml = await loadTemplateXml(templateId);
        expect(templateRegionIds(initialXml)).toEqual(
          expect.arrayContaining([OLD_OUTER, OLD_INNER, OLD_DESCENDANT]),
        );
        const themedSave = await saveTemplateXml(
          ensureRootTemplateId(setTemplateThemeXml(initialXml, themeName), templateId),
        );
        expect(
          themedSave.status,
          `template theme save: ${themedSave.text.slice(0, 500)}`,
        ).toBe(200);
        const themedXml = await loadTemplateXml(templateId);
        expect(templateTheme(themedXml), "template uses the unique QA theme").toBe(themeName);

        // 3) Page on the copy (renders the template's regions for the live
        //    styling assertion).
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

        // 4) Seed persisted region CSS through the legacy region-CSS lifecycle
        //    the template editor uses: prepareForEdit copies the persisted file
        //    to the session cache, saveRegionCSS writes rules into the cache,
        //    mergeRegionCSS persists the cache rules for this template's regions.
        const prepare = await postNoBody(
          `/Rhythmyx/services/pagemanagement/theme/regioncss/prepareForEdit/${encodeURIComponent(themeName)}/${encodeURIComponent(templateName)}`,
        );
        expect(
          [200, 204],
          `prepareForEdit region CSS: ${prepare.status} ${prepare.text.slice(0, 300)}`,
        ).toContain(prepare.status);

        const seededRules = [
          {
            outerRegionName: OLD_OUTER,
            regionName: OLD_OUTER,
            properties: [{ name: "background-color", value: cssOuter }],
          },
          {
            outerRegionName: OLD_OUTER,
            regionName: OLD_INNER,
            properties: [{ name: "background-color", value: cssInner }],
          },
          {
            outerRegionName: OLD_OUTER,
            regionName: OLD_DESCENDANT,
            properties: [{ name: "background-color", value: cssDescendant }],
          },
        ];
        for (const regionCSS of seededRules) {
          const saved = await api(
            "post",
            `/Rhythmyx/services/pagemanagement/theme/regioncss/${encodeURIComponent(themeName)}/${encodeURIComponent(templateName)}`,
            { RegionCSS: regionCSS },
          );
          expect(
            [200, 204],
            `save region CSS ${regionCSS.outerRegionName}/${regionCSS.regionName}: ${saved.status} ${saved.text.slice(0, 300)}`,
          ).toContain(saved.status);
        }
        const merged = await api(
          "post",
          `/Rhythmyx/services/pagemanagement/theme/regioncss/merge/${encodeURIComponent(themeName)}/${encodeURIComponent(templateId)}`,
          { RegionCssList: null },
        );
        expect(
          [200, 204],
          `merge region CSS: ${merged.status} ${merged.text.slice(0, 300)}`,
        ).toContain(merged.status);

        // 5) Baseline assembled render: persisted CSS carries the old selectors
        //    and the browser applies the styling to the old region ids.
        const renderBefore = await renderPage(pageId);
        const cssBefore = await fetchPersistedRegionCss(regionCssHref(renderBefore));
        const compact = (s) => String(s).replace(/\s+/g, "");
        expect(cssBefore).toContain(`#${OLD_OUTER}.perc-region {`);
        expect(cssBefore).toContain(`#${OLD_OUTER}.perc-region #${OLD_INNER}.perc-region {`);
        expect(cssBefore).toContain(`#${OLD_OUTER}.perc-region #${OLD_DESCENDANT}.perc-region {`);
        expect(compact(cssBefore)).toContain(compact(cssOuter));
        expect(compact(cssBefore)).toContain(compact(cssInner));
        expect(compact(cssBefore)).toContain(compact(cssDescendant));

        await page.goto(
          `${BASE_URL}/Rhythmyx/services/pagemanagement/render/page/${encodeURIComponent(pageId)}`,
          { waitUntil: "networkidle" },
        );
        expect(await regionBackground(OLD_OUTER)).toBe(cssOuter);
        expect(await regionBackground(OLD_INNER)).toBe(cssInner);
        expect(await regionBackground(OLD_DESCENDANT)).toBe(cssDescendant);

        // 6) Rename the outer region and the inner region in the template XML
        //    and POST the template save. The #9584 save-layer migration must
        //    rewrite the theme's persisted perc_region.css in the same save.
        let renameXml = await loadTemplateXml(templateId);
        const renamedOuter = renameRegionInTemplateXml(renameXml, OLD_OUTER, newOuter);
        expect(renamedOuter.counts.regionId).toBeGreaterThanOrEqual(1);
        expect(renamedOuter.counts.idAttr).toBeGreaterThanOrEqual(1);
        renameXml = renamedOuter.xml;
        const renamedInner = renameRegionInTemplateXml(renameXml, OLD_INNER, newInner);
        expect(renamedInner.counts.regionId).toBeGreaterThanOrEqual(1);
        expect(renamedInner.counts.idAttr).toBeGreaterThanOrEqual(1);
        expect(renamedInner.counts.macro).toBeGreaterThanOrEqual(1);
        renameXml = renamedInner.xml;
        const saveRes = await saveTemplateXml(
          ensureRootTemplateId(renameXml, templateId),
        );
        expect(
          saveRes.status,
          `template rename save: ${saveRes.text.slice(0, 700)}`,
        ).toBe(200);

        const storedAfter = await loadTemplateXml(templateId);
        expect(templateRegionIds(storedAfter)).toContain(newOuter);
        expect(templateRegionIds(storedAfter)).toContain(newInner);
        expect(templateRegionIds(storedAfter)).not.toContain(OLD_OUTER);
        expect(templateRegionIds(storedAfter)).not.toContain(OLD_INNER);
        expect(storedAfter).not.toContain(`id="${OLD_OUTER}"`);
        expect(storedAfter).not.toContain(`#region("${OLD_INNER}"`);

        // 7) Persisted CSS migrated: new selectors carry the preserved property
        //    values and stale old-id selectors for the migrated rules are gone
        //    (including the descendant rule under the renamed outer region).
        const renderAfter = await renderPage(pageId);
        const cssAfter = await fetchPersistedRegionCss(regionCssHref(renderAfter));
        expect(cssAfter).toContain(`#${newOuter}.perc-region {`);
        expect(cssAfter).toContain(`#${newOuter}.perc-region #${newInner}.perc-region {`);
        expect(cssAfter).toContain(`#${newOuter}.perc-region #${OLD_DESCENDANT}.perc-region {`);
        expect(compact(cssAfter)).toContain(compact(cssOuter));
        expect(compact(cssAfter)).toContain(compact(cssInner));
        expect(compact(cssAfter)).toContain(compact(cssDescendant));
        expect(cssAfter).not.toContain(`#${OLD_OUTER}.perc-region`);
        expect(cssAfter).not.toContain(`#${OLD_INNER}.perc-region`);

        // 8) Assembled render: renamed region divs keep the migrated styling
        //    in the browser and the old ids are gone from the output.
        expect(renderAfter).toContain(`<div id="${newOuter}"`);
        expect(renderAfter).toContain(`<div id="${newInner}"`);
        expect(renderAfter).not.toContain(`<div id="${OLD_OUTER}"`);
        expect(renderAfter).not.toContain(`<div id="${OLD_INNER}"`);
        expect(regionSlice(renderAfter, newInner)).not.toContain(`<div id="${OLD_OUTER}"`);
        await page.goto(
          `${BASE_URL}/Rhythmyx/services/pagemanagement/render/page/${encodeURIComponent(pageId)}`,
          { waitUntil: "networkidle" },
        );
        expect(await regionBackground(newOuter)).toBe(cssOuter);
        expect(await regionBackground(newInner)).toBe(cssInner);
        expect(await regionBackground(OLD_DESCENDANT)).toBe(cssDescendant);
        await proofScreenshot(
          page.locator(`div[id="${newInner}"]`),
          "issue-9648-template-region-rename-region-css-live.png",
        );

        // 9) No-op re-save leaves the migrated CSS byte-identical.
        const resaveXml = await loadTemplateXml(templateId);
        const resave = await saveTemplateXml(
          ensureRootTemplateId(resaveXml, templateId),
        );
        expect(resave.status, `template no-op re-save: ${resave.text.slice(0, 500)}`).toBe(200);
        const cssAfterNoop = await fetchPersistedRegionCss(regionCssHref(renderAfter));
        expect(cssAfterNoop).toBe(cssAfter);

        // The assembled render page references PercGlobalVariables.js, which
        // this QA cell serves as text/html (browser MIME refusal) — a
        // pre-existing render-page quirk unrelated to the rename migration,
        // observed on the #9624 authoring probe run. Exclude that one refusal;
        // every other console/page error still fails the spec.
        const actionableErrors = filterConsoleNoise(consoleErrors).filter(
          (e) => !/PercGlobalVariables\.js.*MIME type.*not executable/i.test(String(e)),
        );
        expect(actionableErrors, consoleErrors.join("\n")).toEqual([]);
      } finally {
        if (themeCreated) {
          await api(
            "delete",
            `/Rhythmyx/services/pagemanagement/theme/regioncss/clearCache/${encodeURIComponent(themeName)}/${encodeURIComponent(templateName)}`,
          ).catch(() => null);
        }
        if (pageId) {
          await recycleBestEffort(`${siteFolderRelPath}/Pages/${pageName}.html`);
        }
        if (templateId) {
          await api(
            "delete",
            `/Rhythmyx/services/pagemanagement/template/${encodeURIComponent(templateId)}`,
          ).catch(() => null);
        }
        if (themeCreated) {
          await api(
            "delete",
            `/Rhythmyx/services/pagemanagement/theme/delete/${encodeURIComponent(themeName)}`,
          ).catch(() => null);
        }
      }
    },
  );
});
