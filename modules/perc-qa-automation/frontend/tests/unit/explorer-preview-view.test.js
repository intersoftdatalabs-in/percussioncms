/**
 * Unit tests for Explorer preview + View residual helpers (no live CMS).
 *
 * Run from modules/perc-qa-automation/frontend:
 *   npm run test:unit
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  TEST_IDS,
  explorerEntryUrl,
  pageRenderPreviewPath,
  workflowCheckInPath,
  numericContentIdFromItemId,
  pickPreferredListedPage,
  sitePathPreviewUrl,
  noPreviewableItemSkipMessage,
  noListedPageSkipMessage,
  isH2QaEnv,
  shouldSkipListedPagePreview,
  encodeCmsRelPath,
  isPreviewableRow,
  isListedPageRow,
  unwrapPathItems,
  resolveExplorerListPath,
  parentFolderCmsPath,
  isEditorHostPreviewUrl,
  isProductPagePreviewUrl,
  isAssembledPreviewHtml,
  isPsErrorsHtmlWriterFailure,
  listedPagePreviewCmsPath,
  cmsSitePathPreviewGetUrl,
  listedPageSiteNames,
  foldSiteName,
  isExplorerSiteRootTestId,
  detailRowHasExactName,
  detailRowHasExactFoldedName,
  detailRowMatchesFoldedSite,
  treeNodeMatchesFoldedSite,
  pickSiteTreeNodeTestId,
  classifyListSnapshot,
  candidateRestFoldersForSites,
  isListedPageKid,
  isRestFolderKid,
  nestedRestFolderRel,
  formatSiteTreeSeenEntry,
  siteTreeNodeMatchesWanted,
  classifySiteTreeNodes,
  detailSiteRowMatchesWanted,
  nonMatchingSiteTestIds,
  shouldThrowNoPreviewableRow,
  formatNoPreviewableRowError,
} = require("../helpers/explorer-preview-view");

describe("explorer-preview-view helpers (#2733)", () => {
  it("exports stable test ids used by shell chrome", () => {
    assert.equal(TEST_IDS.shell, "content-explorer-shell");
    assert.equal(TEST_IDS.preview, "action-preview");
    assert.equal(TEST_IDS.refresh, "explorer-refresh-list");
    assert.equal(TEST_IDS.viewTools, "explorer-view-tools");
  });

  it("workflowCheckInPath encodes bare numeric content ids (#3688 / #3722)", () => {
    assert.equal(
      workflowCheckInPath("/Rhythmyx/services", "594"),
      "/Rhythmyx/services/itemmanagement/workflow/checkIn/594",
    );
    assert.equal(workflowCheckInPath("/services/", ""), "");
  });

  it("numericContentIdFromItemId accepts bare and hyphenated GUIDs", () => {
    assert.equal(numericContentIdFromItemId("594"), "594");
    assert.equal(numericContentIdFromItemId("0-101-594"), "594");
    assert.equal(numericContentIdFromItemId(""), "");
  });

  it("pickPreferredListedPage prefers FastForward content id 594", () => {
    const pages = [
      { id: "501", name: "Other", path: "/Sites/EnterpriseInvestments/Pages/x" },
      { id: "594", name: "Dow futures", path: "/Sites/CorporateInvestments/Pages/y" },
    ];
    assert.equal(pickPreferredListedPage(pages).id, "594");
  });

  it("explorerEntryUrl builds spa.jsp explorer entry with cache-buster", () => {
    assert.equal(
      explorerEntryUrl("http://127.0.0.1:9993", { cacheBuster: "42" }),
      "http://127.0.0.1:9993/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=42",
    );
    assert.equal(
      explorerEntryUrl("http://localhost:9992/", { cacheBuster: "a b" }),
      "http://localhost:9992/Rhythmyx/cm/app/spa.jsp?entry=explorer&_=a%20b",
    );
  });

  it("pageRenderPreviewPath encodes content id", () => {
    assert.equal(
      pageRenderPreviewPath("/Rhythmyx/services", "16777215-101-1"),
      "/Rhythmyx/services/pagemanagement/render/page/16777215-101-1",
    );
    assert.equal(pageRenderPreviewPath("/services", ""), "");
  });

  it("sitePathPreviewUrl only for Sites paths", () => {
    assert.equal(
      sitePathPreviewUrl("/Sites/Demo/Home"),
      "/Sites/Demo/Home?percmobilepreview=false",
    );
    assert.equal(sitePathPreviewUrl("/Assets/x"), "");
    assert.equal(
      sitePathPreviewUrl("/Sites/Corporate Investments/Q?A"),
      "/Sites/Corporate%20Investments/Q%3FA?percmobilepreview=false",
    );
  });

  it("isPreviewableRow accepts pages/assets with ids", () => {
    assert.equal(
      isPreviewableRow({ type: "page", path: "/Sites/D/H", id: "1" }),
      true,
    );
    assert.equal(
      isPreviewableRow({ type: "folder", path: "/Sites/D" }),
      false,
    );
    assert.equal(
      isPreviewableRow({ type: "asset", path: "/Assets/a", id: "9" }),
      true,
    );
    assert.equal(
      isPreviewableRow({ type: "asset", path: "/Assets/a" }),
      false,
    );
  });

  it("isListedPageRow accepts percPage/Page and rejects folders (#3456)", () => {
    assert.equal(
      isListedPageRow({
        type: "percPage",
        path: "/Sites/Corporate_Investments/Pages/About",
        id: "16777215-101-9",
      }),
      true,
    );
    assert.equal(
      isListedPageRow({ type: "Page", path: "/Sites/D/Home", id: "1" }),
      true,
    );
    assert.equal(
      isListedPageRow({
        type: "rffHome",
        path: "/Sites/CorporateInvestments/Pages/Home",
        id: "16777215-101-551",
      }),
      true,
    );
    assert.equal(
      isListedPageRow({ type: "folder", path: "/Sites/D/Pages/" }),
      false,
    );
    assert.equal(
      isListedPageRow({ type: "site", path: "/Sites/D/" }),
      false,
    );
    assert.equal(
      isListedPageRow({
        type: "NewsArticle",
        category: "ASSET",
        path: "/Sites/Demo/Pages/Q3 Brief",
        id: "16777215-101-88",
      }),
      true,
    );
    assert.equal(
      isListedPageRow({
        type: "rffImage",
        path: "/Sites/Demo/Images/logo.png",
        id: "16777216-101-9",
      }),
      false,
    );
    assert.equal(
      isListedPageRow({
        type: "rffFile",
        path: "/Sites/Demo/Files/spec.pdf",
        id: "16777216-101-10",
      }),
      false,
    );
  });

  it("unwrapPathItems reads PathItem, PagedItemList, and PSPathItemList (#3627)", () => {
    assert.deepEqual(
      unwrapPathItems({ PathItem: [{ name: "A" }, { name: "B" }] }).map(
        (i) => i.name,
      ),
      ["A", "B"],
    );
    assert.deepEqual(
      unwrapPathItems({ PathItem: { name: "Solo", type: "percPage" } }).map(
        (i) => i.name,
      ),
      ["Solo"],
    );
    assert.deepEqual(
      unwrapPathItems({
        PagedItemList: {
          childrenInPage: [{ name: "About", type: "percPage" }],
          childrenCount: 1,
        },
      }).map((i) => i.name),
      ["About"],
    );
    assert.deepEqual(
      unwrapPathItems({
        PSPathItemList: {
          PathItem: [{ name: "Corporate Investments" }],
        },
      }).map((i) => i.name),
      ["Corporate Investments"],
    );
    assert.deepEqual(unwrapPathItems(null), []);
  });

  it("shouldSkipListedPagePreview never skips when H2 or a previewable row exists (#3627)", () => {
    assert.equal(
      shouldSkipListedPagePreview(
        { listedPage: { name: "Home" }, previewableRowCount: 0 },
        {},
      ),
      false,
    );
    assert.equal(
      shouldSkipListedPagePreview(
        { listedPage: null, previewableRowCount: 1 },
        {},
      ),
      false,
    );
    assert.equal(
      shouldSkipListedPagePreview(
        { listedPage: null, previewableRowCount: 0, h2: true },
        {},
      ),
      false,
    );
    assert.equal(
      shouldSkipListedPagePreview(
        { listedPage: null, previewableRowCount: 0 },
        { TEST_DB_TYPE: "h2" },
      ),
      false,
    );
    assert.equal(
      shouldSkipListedPagePreview(
        { listedPage: null, previewableRowCount: 0 },
        { TEST_DB_TYPE: "mssql" },
      ),
      true,
    );
    assert.equal(isH2QaEnv({ TEST_DB_TYPE: "h2" }), true);
    assert.equal(isH2QaEnv({ TEST_DB_TYPE: "mysql" }), false);
    // QA-mode cells (perc-devctl qa-up) are H2-only and must never skip
    // Preview on a missing fixture (#8650).
    assert.equal(isH2QaEnv({ TEST_CMS_URL: "http://127.0.0.1:9993" }), true);
    assert.equal(isH2QaEnv({ QA_CMS_URL: "http://127.0.0.1:9993" }), true);
    assert.equal(isH2QaEnv({}), false);
    assert.equal(
      shouldSkipListedPagePreview(
        { listedPage: null, previewableRowCount: 0 },
        { TEST_CMS_URL: "http://127.0.0.1:9993" },
      ),
      false,
    );
  });

  it("encodeCmsRelPath encodes site-name spaces", () => {
    assert.equal(
      encodeCmsRelPath("/Sites/Corporate Investments/Pages"),
      "Sites/Corporate%20Investments/Pages",
    );
    assert.equal(encodeCmsRelPath("Sites/Demo"), "Sites/Demo");
    assert.equal(encodeCmsRelPath(""), "");
  });

  it("resolveExplorerListPath prefers folderPath over site-name path", () => {
    assert.equal(
      resolveExplorerListPath({
        path: "/Sites/Corporate_Investments/",
        folderPath: "//Sites/CorporateInvestments",
      }),
      "/Sites/CorporateInvestments",
    );
    assert.equal(
      resolveExplorerListPath({ path: "/Sites/Demo/" }),
      "/Sites/Demo",
    );
  });

  it("parentFolderCmsPath is a logical CMS parent", () => {
    assert.equal(
      parentFolderCmsPath("/Sites/Demo/Pages/About"),
      "/Sites/Demo/Pages",
    );
    assert.equal(parentFolderCmsPath("/Sites/Demo"), "/Sites");
    assert.equal(parentFolderCmsPath("Sites/Demo/Home"), "/Sites/Demo");
  });

  it("isProductPagePreviewUrl matches render and site-path preview", () => {
    assert.equal(
      isProductPagePreviewUrl(
        "/Rhythmyx/services/pagemanagement/render/page/16777215-101-9",
      ),
      true,
    );
    assert.equal(
      isProductPagePreviewUrl("/Sites/Demo/Home?percmobilepreview=false"),
      true,
    );
    assert.equal(
      isProductPagePreviewUrl(
        "/Rhythmyx/Sites/CorporateInvestments/Home?percmobilepreview=false",
      ),
      true,
    );
    assert.equal(
      isProductPagePreviewUrl(
        "/Rhythmyx/psx_cerffHome/rffHome.html?sys_command=preview&sys_contentid=551",
      ),
      true,
    );
    assert.equal(
      isProductPagePreviewUrl(
        "/Rhythmyx/cm/app/spa.jsp?entry=editor&contentId=551&mode=view",
      ),
      false,
    );
    assert.equal(
      isProductPagePreviewUrl(
        "/Rhythmyx/cm/app/editor?contentId=551&mode=view",
      ),
      false,
    );
    assert.equal(isEditorHostPreviewUrl("/cm/app/editor?contentId=551&mode=view"), true);
    assert.equal(
      isEditorHostPreviewUrl(
        "/Rhythmyx/cm/app/spa.jsp?entry=editor&contentId=551",
      ),
      true,
    );
    assert.equal(isEditorHostPreviewUrl(""), false);
    assert.equal(isEditorHostPreviewUrl("/cm/app/editorial"), false);
    assert.equal(isEditorHostPreviewUrl("/cm/app/spa.jsp?entry=editorial"), false);
    assert.equal(isProductPagePreviewUrl("/Rhythmyx/cm/app/spa.jsp"), false);
    assert.equal(
      isProductPagePreviewUrl("/Rhythmyx/psx_ce/admin/preview-settings"),
      false,
    );
  });

  it("isAssembledPreviewHtml rejects NPE / JSP compile text (#3719)", () => {
    assert.equal(isAssembledPreviewHtml(""), false);
    assert.equal(
      isAssembledPreviewHtml("java.lang.NullPointerException: The validated object is null"),
      false,
    );
    assert.equal(
      isAssembledPreviewHtml(
        "Unable to compile class for JSP: StringEscapeUtils.escapeHtml",
      ),
      false,
    );
    assert.equal(
      isAssembledPreviewHtml("<html><body>Corporate Investments Home</body></html>"),
      true,
    );
  });

  it("isAssembledPreviewHtml rejects PSErrors HTML writer failure (#3809)", () => {
    assert.equal(
      isPsErrorsHtmlWriterFailure(
        "No message body writer has been found for class com.percussion.share.validation.PSErrors, ContentType: text/html",
      ),
      true,
    );
    assert.equal(
      isAssembledPreviewHtml(
        "No message body writer has been found for class com.percussion.share.validation.PSErrors, ContentType: text/html",
      ),
      false,
    );
    assert.equal(
      isAssembledPreviewHtml(
        "<!DOCTYPE html><html><head><title>Preview error</title></head><body><p>Failed to preview page</p></body></html>",
      ),
      false,
    );
  });

  it("cmsSitePathPreviewGetUrl prefixes Rhythmyx and encodes spaces", () => {
    assert.equal(
      cmsSitePathPreviewGetUrl(
        "http://127.0.0.1:9993",
        "/Sites/CorporateInvestments/Corporate Investments Home",
      ),
      "http://127.0.0.1:9993/Rhythmyx/Sites/CorporateInvestments/Corporate%20Investments%20Home?percmobilepreview=false",
    );
    assert.equal(cmsSitePathPreviewGetUrl("http://x", "/Assets/a"), "");
    assert.equal(
      cmsSitePathPreviewGetUrl(
        "http://127.0.0.1:9993",
        "/Sites/Corporate Investments/Q?A",
      ),
      "http://127.0.0.1:9993/Rhythmyx/Sites/Corporate%20Investments/Q%3FA?percmobilepreview=false",
    );
  });

  it("listedPagePreviewCmsPath joins parent folder + page name", () => {
    assert.equal(
      listedPagePreviewCmsPath({
        path: "/Sites/CorporateInvestments/Corporate Investments Home",
        name: "Corporate Investments Home",
      }),
      "/Sites/CorporateInvestments/Corporate Investments Home",
    );
    assert.equal(
      listedPagePreviewCmsPath({
        folderPath: "//Sites/CorporateInvestments",
        name: "Corporate Investments Home",
      }),
      "/Sites/CorporateInvestments/Corporate Investments Home",
    );
  });

  it("listedPageSiteNames reads finder and repository site folders", () => {
    assert.deepEqual(
      listedPageSiteNames({
        path: "/Sites/Corporate_Investments/Pages/About",
        folderPath: "//Sites/CorporateInvestments",
      }),
      ["CorporateInvestments"],
    );
    assert.deepEqual(listedPageSiteNames({ path: "/Assets/x" }), []);
    assert.equal(foldSiteName("Corporate Investments"), "corporateinvestments");
    assert.equal(foldSiteName("Corporate_Investments"), "corporateinvestments");
  });

  it("listedPageSiteNames adds a site hint from Corporate Investments Home (#3684)", () => {
    assert.deepEqual(
      listedPageSiteNames({
        name: "Corporate Investments Home",
        path: "/Sites/16777215-101-703/Home",
      }),
      ["16777215-101-703", "Corporate Investments"],
    );
    assert.deepEqual(
      listedPageSiteNames({
        name: "Home",
        path: "/Assets/x",
      }),
      [],
    );
  });

  it("noPreviewableItemSkipMessage is stable and cites issue", () => {
    assert.match(noPreviewableItemSkipMessage(), /#2733/);
  });

  it("noListedPageSkipMessage cites listing slice", () => {
    assert.match(noListedPageSkipMessage(), /#3457/);
    assert.match(noListedPageSkipMessage(), /#3456/);
  });

  it("detailRowHasExactName matches a name cell, not whole-row /^Pages$/", () => {
    const rowText = "Pages\nFolder\n/Sites/Corporate_Investments/Pages/";
    assert.equal(detailRowHasExactName(rowText, "Pages"), true);
    assert.equal(detailRowHasExactName(rowText, "Files"), false);
    assert.equal(/^Pages$/.test(rowText), false);
  });

  it("detailRowMatchesFoldedSite matches finder underscore site rows", () => {
    const rowText =
      "Corporate_Investments\nsite\n/Sites/Corporate_Investments/";
    assert.equal(
      detailRowMatchesFoldedSite(rowText, ["corporateinvestments"]),
      true,
    );
    assert.equal(
      detailRowMatchesFoldedSite(rowText, ["enterpriseinvestments"]),
      false,
    );
  });

  it("detailRowHasExactFoldedName rejects child folders containing the site name (#7193)", () => {
    assert.equal(
      detailRowHasExactFoldedName("Corporate_Investments", [
        "corporateinvestments",
      ]),
      true,
    );
    assert.equal(
      detailRowHasExactFoldedName("CorporateInvestments", [
        "corporateinvestments",
      ]),
      true,
    );
    assert.equal(
      detailRowHasExactFoldedName("AboutCorporateInvestments", [
        "corporateinvestments",
      ]),
      false,
    );
    assert.equal(
      detailRowHasExactFoldedName("Corporate_Investments", []),
      false,
    );
    assert.equal(
      detailRowHasExactFoldedName("", ["corporateinvestments"]),
      false,
    );
  });

  it("isExplorerSiteRootTestId rejects nested Pages nodes", () => {
    assert.equal(
      isExplorerSiteRootTestId("tree-node-/Sites/Corporate_Investments/"),
      true,
    );
    assert.equal(
      isExplorerSiteRootTestId("tree-node-/Sites/16777215-101-703/"),
      true,
    );
    assert.equal(isExplorerSiteRootTestId("tree-node-/Sites/"), false);
    assert.equal(
      isExplorerSiteRootTestId("tree-node-/Sites/Corporate_Investments/Pages/"),
      false,
    );
  });

  it("pickSiteTreeNodeTestId prefers the exact site root over nested false-matches (#7193)", () => {
    const nodes = [
      "tree-node-/Sites/CorporateInvestments/AboutCorporateInvestments",
      "tree-node-/Sites/CorporateInvestments/",
    ];
    assert.equal(
      pickSiteTreeNodeTestId(nodes, ["corporateinvestments"]),
      "tree-node-/Sites/CorporateInvestments/",
    );
    assert.equal(pickSiteTreeNodeTestId([], ["corporateinvestments"]), null);
    assert.equal(pickSiteTreeNodeTestId(nodes, []), nodes[1]);
    // Underscore finder names still fold to the repository site name.
    assert.equal(
      pickSiteTreeNodeTestId(
        ["tree-node-/Sites/Corporate_Investments/"],
        ["corporateinvestments"],
      ),
      "tree-node-/Sites/Corporate_Investments/",
    );
  });

  it("candidateRestFoldersForSites enumerates list path, Pages, and name fallbacks (#7212)", () => {
    assert.deepEqual(candidateRestFoldersForSites([]), []);
    assert.deepEqual(candidateRestFoldersForSites(null), []);
    assert.deepEqual(
      candidateRestFoldersForSites([
        { folderPath: "//Sites/CorporateInvestments", name: "CorporateInvestments" },
      ]),
      [
        "Sites/CorporateInvestments",
        "Sites/CorporateInvestments/Pages",
        "Sites/CorporateInvestments",
        "Sites/CorporateInvestments/Pages",
      ],
    );
    // A site without a list path still contributes the name fallbacks.
    assert.deepEqual(candidateRestFoldersForSites([{ name: "Demo" }]), [
      "Sites/Demo",
      "Sites/Demo/Pages",
    ]);
    // A nameless entry with no path contributes nothing.
    assert.deepEqual(candidateRestFoldersForSites([{}]), []);
  });

  it("isListedPageKid covers listed pages and previewable items, not folders (#7212)", () => {
    assert.equal(
      isListedPageKid({ type: "percPage", path: "/Sites/Demo/Home", id: "1" }),
      true,
    );
    assert.equal(
      isListedPageKid({ type: "rffImage", path: "/Assets/x.png", id: "2" }),
      true,
    );
    assert.equal(
      isListedPageKid({ type: "Folder", path: "/Sites/Demo/", id: "3" }),
      false,
    );
  });

  it("isRestFolderKid matches folders, sites, and trailing-slash paths (#7212)", () => {
    assert.equal(isRestFolderKid({ type: "Folder", path: "/Sites/Demo" }), true);
    assert.equal(
      isRestFolderKid({ type: "Site", category: "", path: "/Sites/Demo" }),
      true,
    );
    assert.equal(
      isRestFolderKid({ type: "percPage", path: "/Sites/Demo/" }),
      true,
    );
    assert.equal(
      isRestFolderKid({ type: "percPage", path: "/Sites/Demo/Home" }),
      false,
    );
    assert.equal(isRestFolderKid(null), false);
  });

  it("nestedRestFolderRel prefers the list path, else parent plus name (#7212)", () => {
    assert.equal(
      nestedRestFolderRel(
        { folderPath: "//Sites/Demo/Pages", name: "Pages" },
        "Sites/Demo",
      ),
      "Sites/Demo/Pages",
    );
    assert.equal(
      nestedRestFolderRel({ name: "Assets" }, "Sites/Demo"),
      "Sites/Demo/Assets",
    );
  });

  it("content-editor spec decomposes the complexity-flagged REST/nav helpers (#7212)", () => {
    const specPath = path.join(__dirname, "..", "explorer-content-editor.spec.js");
    const src = fs.readFileSync(specPath, "utf8");
    assert.match(src, /candidateRestFoldersForSites/);
    assert.match(src, /isListedPageKid/);
    assert.match(src, /isRestFolderKid/);
    assert.match(src, /nestedRestFolderRel/);
    assert.match(src, /expandSitesTreeNodes/);
    assert.match(src, /clickPickedSiteNode/);
    assert.match(src, /openSiteRowIfNeeded/);
    assert.match(src, /awaitListedCandidateRow/);
  });

  it("classifyListSnapshot drives the settled poll state machine (#7193)", () => {
    assert.equal(classifyListSnapshot(null), "detached");
    assert.equal(classifyListSnapshot({ loading: true }), "loading");
    assert.equal(classifyListSnapshot({ error: true }), "error");
    assert.equal(classifyListSnapshot({ rows: [] }), "empty");
    assert.equal(classifyListSnapshot({}), "empty");
    assert.equal(
      classifyListSnapshot({
        rows: [{ named: true, texted: true }],
      }),
      "settled",
    );
    // A text-only row (icon cells render no name) still counts as settled.
    assert.equal(
      classifyListSnapshot({
        rows: [{ named: false, texted: true }],
      }),
      "settled",
    );
    // One blank row (skeleton / churning layout) keeps the poll waiting.
    assert.equal(
      classifyListSnapshot({
        rows: [{ named: true, texted: true }, { named: false, texted: false }],
      }),
      "loading",
    );
  });

  it("treeNodeMatchesFoldedSite matches finder path, GUID+name, and folderPath (#3684)", () => {
    assert.equal(
      treeNodeMatchesFoldedSite(
        "tree-node-/Sites/Corporate_Investments/",
        "Corporate_Investments",
        "Corporate_Investments",
        ["corporateinvestments"],
      ),
      true,
    );
    assert.equal(
      treeNodeMatchesFoldedSite(
        "tree-node-/Sites/16777215-101-703/",
        "Corporate_Investments",
        "Corporate_Investments",
        ["corporateinvestments"],
      ),
      true,
    );
    assert.equal(
      treeNodeMatchesFoldedSite(
        "tree-node-/Sites/16777215-101-703/",
        "16777215-101-703",
        "16777215-101-703",
        ["corporateinvestments"],
        "//Sites/CorporateInvestments",
      ),
      true,
    );
    assert.equal(
      treeNodeMatchesFoldedSite(
        "tree-node-/Sites/16777215-101-703/",
        "Corporate Investments",
        "Corporate Investments",
        ["corporateinvestments"],
      ),
      true,
    );
    assert.equal(
      treeNodeMatchesFoldedSite(
        "tree-node-/Sites/16777215-101-703/",
        "",
        "",
        ["corporateinvestments"],
      ),
      false,
    );
    assert.equal(
      treeNodeMatchesFoldedSite(
        "tree-node-/Sites/Enterprise_Investments/",
        "Enterprise_Investments",
        "Enterprise_Investments",
        ["corporateinvestments"],
      ),
      false,
    );
  });

  it("preview spec imports adminBasicAuthHeaders for REST listing (#3463)", () => {
    const specPath = path.join(__dirname, "..", "explorer-preview-view.spec.js");
    const src = fs.readFileSync(specPath, "utf8");
    assert.match(
      src,
      /const\s*\{[^}]*adminBasicAuthHeaders[^}]*\}\s*=\s*require\(["']\.\/helpers\/auth["']\)/,
    );
    assert.match(src, /adminBasicAuthHeaders\s*\(\s*\)/);
    assert.match(src, /shouldSkipListedPagePreview/);
    assert.doesNotMatch(
      src,
      /if\s*\(\s*!listed\s*\)\s*\{\s*test\.skip/,
    );
  });

  it("preview spec asserts pagemanagement render is not PSErrors writer (#3809)", () => {
    const specPath = path.join(__dirname, "..", "explorer-preview-view.spec.js");
    const src = fs.readFileSync(specPath, "utf8");
    assert.match(src, /isPsErrorsHtmlWriterFailure/);
    assert.match(src, /pageRenderPreviewPath/);
    assert.match(src, /#3809/);
    assert.match(src, /Accept:\s*["']text\/html["']/);
  });

  it("formatSiteTreeSeenEntry prefers nodeName over label (#8741)", () => {
    assert.equal(
      formatSiteTreeSeenEntry({
        testid: "tree-node-/Sites/Corporate_Investments/",
        nodeName: "CorporateInvestments",
        folderPath: "//Sites/CorporateInvestments",
        label: "Corporate_Investments",
      }),
      "tree-node-/Sites/Corporate_Investments/|CorporateInvestments|//Sites/CorporateInvestments",
    );
    assert.equal(
      formatSiteTreeSeenEntry({
        testid: "tree-node-/Sites/Demo/",
        nodeName: "",
        folderPath: "",
        label: "Demo",
      }),
      "tree-node-/Sites/Demo/|Demo|",
    );
    assert.equal(formatSiteTreeSeenEntry(null), "||");
  });

  it("siteTreeNodeMatchesWanted folds finder GUID/name/folderPath (#8741)", () => {
    const wanted = ["corporateinvestments"];
    // Empty wanted matches every root (legacy wanted.size===0 branch).
    assert.equal(siteTreeNodeMatchesWanted({}, []), true);
    assert.equal(siteTreeNodeMatchesWanted(null, new Set()), true);
    assert.equal(
      siteTreeNodeMatchesWanted(
        { testid: "tree-node-/Sites/Corporate_Investments/", label: "", nodeName: "", folderPath: "" },
        wanted,
      ),
      true,
    );
    assert.equal(
      siteTreeNodeMatchesWanted(
        { testid: "tree-node-/Sites/16777215-101-703/", label: "Corporate Investments", nodeName: "", folderPath: "" },
        wanted,
      ),
      true,
    );
    assert.equal(
      siteTreeNodeMatchesWanted(
        { testid: "tree-node-/Sites/16777215-101-703/", label: "", nodeName: "", folderPath: "//Sites/CorporateInvestments" },
        wanted,
      ),
      true,
    );
    assert.equal(
      siteTreeNodeMatchesWanted(
        { testid: "tree-node-/Sites/Enterprise_Investments/", label: "Enterprise_Investments", nodeName: "", folderPath: "" },
        wanted,
      ),
      false,
    );
  });

  it("classifySiteTreeNodes keeps roots in order and drops nested nodes (#8741)", () => {
    const result = classifySiteTreeNodes(
      [
        { testid: "tree-node-/Sites/", nodeName: "Sites", folderPath: "", label: "Sites" },
        {
          testid: "tree-node-/Sites/Corporate_Investments/",
          nodeName: "CorporateInvestments",
          folderPath: "//Sites/CorporateInvestments",
          label: "Corporate_Investments",
        },
        {
          testid: "tree-node-/Sites/Corporate_Investments/Pages/",
          nodeName: "Pages",
          folderPath: "",
          label: "Pages",
        },
        {
          testid: "tree-node-/Sites/Enterprise_Investments/",
          nodeName: "",
          folderPath: "",
          label: "Enterprise_Investments",
        },
      ],
      ["corporateinvestments"],
    );
    assert.deepEqual(result.allSiteTestIds, [
      "tree-node-/Sites/Corporate_Investments/",
      "tree-node-/Sites/Enterprise_Investments/",
    ]);
    assert.deepEqual(result.matchingTestIds, [
      "tree-node-/Sites/Corporate_Investments/",
    ]);
    assert.deepEqual(result.seen, [
      "tree-node-/Sites/Corporate_Investments/|CorporateInvestments|//Sites/CorporateInvestments",
      "tree-node-/Sites/Enterprise_Investments/|Enterprise_Investments|",
    ]);
    // Empty wanted: every root is a match.
    assert.deepEqual(
      classifySiteTreeNodes(
        [{ testid: "tree-node-/Sites/Demo/", label: "Demo" }],
        [],
      ).matchingTestIds,
      ["tree-node-/Sites/Demo/"],
    );
    assert.deepEqual(classifySiteTreeNodes(null, ["x"]), {
      seen: [],
      matchingTestIds: [],
      allSiteTestIds: [],
    });
  });

  it("detailSiteRowMatchesWanted matches row text or exact item name (#8741)", () => {
    assert.equal(detailSiteRowMatchesWanted({}, []), true);
    assert.equal(
      detailSiteRowMatchesWanted(
        { rowText: "Corporate_Investments\nsite\n/Sites/Corporate_Investments/", itemName: "" },
        ["corporateinvestments"],
      ),
      true,
    );
    assert.equal(
      detailSiteRowMatchesWanted(
        { rowText: "Folder\n/Sites/x/", itemName: "Corporate Investments" },
        ["corporateinvestments"],
      ),
      true,
    );
    assert.equal(
      detailSiteRowMatchesWanted(
        { rowText: "Enterprise_Investments", itemName: "Enterprise_Investments" },
        ["corporateinvestments"],
      ),
      false,
    );
  });

  it("nonMatchingSiteTestIds returns untried roots in order (#8741)", () => {
    assert.deepEqual(
      nonMatchingSiteTestIds(["a", "b", "c"], ["b"]),
      ["a", "c"],
    );
    assert.deepEqual(nonMatchingSiteTestIds([], ["b"]), []);
    assert.deepEqual(nonMatchingSiteTestIds(null, null), []);
  });

  it("shouldThrowNoPreviewableRow/formatNoPreviewableRowError fail loudly only for listed pages (#8741)", () => {
    assert.equal(shouldThrowNoPreviewableRow(new Set(["x"]), { id: "1" }), true);
    assert.equal(shouldThrowNoPreviewableRow(new Set(), { id: "1" }), false);
    assert.equal(shouldThrowNoPreviewableRow(["x"], null), false);
    assert.equal(
      formatNoPreviewableRowError({
        listed: { id: "16777215-101-9" },
        listedName: "",
        wantedFolded: ["corporateinvestments"],
        seen: ["tree-node-/Sites/Corporate_Investments/|CorporateInvestments|"],
      }),
      "REST listed page 16777215-101-9 but Explorer list has no previewable row after opening site among corporateinvestments (tree=tree-node-/Sites/Corporate_Investments/|CorporateInvestments|)",
    );
    assert.match(
      formatNoPreviewableRowError({
        listed: { id: "9", name: "Home" },
        listedName: "Home",
        wantedFolded: [],
        seen: [],
      }),
      /REST listed page Home.*\(tree=none\)$/,
    );
  });

  it("preview spec opens REST-listed site via tree-node then Pages (#3696)", () => {
    const specPath = path.join(__dirname, "..", "explorer-preview-view.spec.js");
    const src = fs.readFileSync(specPath, "utf8");
    // #8741: matching/classification moved to pure helpers; the spec
    // orchestrates the tree-node, detail-row, then remaining-node phases.
    assert.match(src, /classifySiteTreeNodes/);
    assert.match(src, /detailSiteRowMatchesWanted/);
    assert.match(src, /nonMatchingSiteTestIds/);
    assert.match(src, /trySiteTreeNodes/);
    assert.match(src, /trySiteDetailRows/);
    assert.match(src, /openSitesTree/);
    assert.match(src, /collectSiteTreeNodes/);
    assert.match(src, /expandSitesTreeNode/);
    assert.match(src, /data-item-name/);
    assert.match(src, /errors\.TimeoutError/);
  });
});
