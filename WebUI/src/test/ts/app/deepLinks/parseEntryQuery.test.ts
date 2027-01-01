/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { afterEach, describe, expect, it } from "vitest";
import { applyEntryQueryToPath } from "../../../../main/ts/app/App";
import {
  parseClientPath,
  parseEntryQuery,
  resolveSpaReturnFromLocation,
  toSpaEntryUrl,
} from "../../../../main/ts/app/deepLinks/parseEntryQuery";
import {
  detectSpaBasename,
  pathAfterBasename,
} from "../../../../main/ts/app/deepLinks/spaBasename";

describe("parseEntryQuery", () => {
  it("defaults to home", () => {
    expect(parseEntryQuery("")).toEqual({
      entry: "home",
      clientPath: "/home",
    });
  });

  it("maps home section and aliases", () => {
    expect(parseEntryQuery("?entry=home&section=library").clientPath).toBe(
      "/home/library",
    );
    expect(parseEntryQuery("?entry=home&initialScreen=list").section).toBe(
      "recent",
    );
  });

  it("maps publish with ids", () => {
    const p = parseEntryQuery(
      "?entry=publish&section=logs&siteId=site1&serverId=srv2",
    );
    expect(p.entry).toBe("publish");
    expect(p.clientPath).toContain("/publish/logs");
    expect(p.siteId).toBe("site1");
    expect(p.serverId).toBe("srv2");
  });

  it("forwards publish itemId for history deep links", () => {
    const p = parseEntryQuery(
      "?entry=publish&section=status&itemId=16777215-101-9",
    );
    expect(p.itemId).toBe("16777215-101-9");
    expect(p.clientPath).toContain("/publish/status");
    expect(p.clientPath).toContain("itemId=16777215-101-9");
    expect(
      parseClientPath("/publish/logs", "?itemId=42").itemId,
    ).toBe("42");
    expect(
      toSpaEntryUrl({
        entry: "publish",
        section: "logs",
        itemId: "42",
        clientPath: "/publish/logs?itemId=42",
      }),
    ).toContain("itemId=42");
  });

  it("forwards publish jobId and requestId for deep links (#6215)", () => {
    const logs = parseEntryQuery("?entry=publish&section=logs&jobId=77");
    expect(logs.jobId).toBe("77");
    expect(logs.clientPath).toContain("/publish/logs");
    expect(logs.clientPath).toContain("jobId=77");
    const status = parseEntryQuery(
      "?entry=publish&section=status&requestId=42",
    );
    expect(status.requestId).toBe("42");
    expect(status.clientPath).toContain("/publish/status");
    expect(status.clientPath).toContain("requestId=42");
    expect(
      parseClientPath("/publish/logs", "?jobId=77").jobId,
    ).toBe("77");
    expect(
      parseClientPath("/publish/status", "?requestId=42").requestId,
    ).toBe("42");
    expect(
      toSpaEntryUrl({
        entry: "publish",
        section: "logs",
        jobId: "77",
        clientPath: "/publish/logs?jobId=77",
      }),
    ).toContain("jobId=77");
    expect(
      toSpaEntryUrl({
        entry: "publish",
        section: "status",
        requestId: "42",
        clientPath: "/publish/status?requestId=42",
      }),
    ).toContain("requestId=42");
  });

  it("rejects bad ids", () => {
    const p = parseEntryQuery("?entry=publish&siteId=bad/id");
    expect(p.siteId).toBeUndefined();
  });

  it("maps widgetbuilder alias", () => {
    expect(parseEntryQuery("?entry=widgetbuilder").entry).toBe("widget-builder");
    expect(parseEntryQuery("?entry=widgetbuilder").clientPath).toBe(
      "/widget-builder",
    );
  });

  it("maps developer entry and section aliases", () => {
    expect(parseEntryQuery("?entry=developer").clientPath).toBe("/developer");
    expect(
      parseEntryQuery("?entry=developer&section=content-types").clientPath,
    ).toBe("/developer/content-types");
    expect(parseEntryQuery("?entry=developer&section=contenttypes").section).toBe(
      "content-types",
    );
    expect(parseClientPath("/developer/pipelines").entry).toBe("developer");
    expect(parseClientPath("/developer/pipelines").section).toBe("pipelines");
    expect(parseEntryQuery("?entry=developer&section=fileexplorer").section).toBe(
      "file-explorer",
    );
    expect(parseClientPath("/developer/file-explorer").section).toBe("file-explorer");
    expect(parseEntryQuery("?entry=developer&section=databaseexplorer").section).toBe(
      "database-explorer",
    );
    expect(parseClientPath("/developer/database-explorer").section).toBe(
      "database-explorer",
    );
    expect(parseEntryQuery("?entry=developer&section=validation").section).toBe("problems");
    expect(parseClientPath("/developer/problems").section).toBe("problems");
    expect(parseEntryQuery("?entry=developer&section=objectsorter").section).toBe(
      "object-sorter",
    );
    expect(parseClientPath("/developer/object-sorter").section).toBe("object-sorter");
  });

  it("carries the developer object deep-link token (#8179)", () => {
    expect(
      parseEntryQuery("?entry=developer&section=templates&object=perc.page").objectId,
    ).toBe("perc.page");
    expect(
      parseEntryQuery("?entry=developer&section=templates&object=perc.page").clientPath,
    ).toBe("/developer/templates?object=perc.page");
    expect(
      parseEntryQuery("?entry=developer&section=templates&object=../evil").objectId,
    ).toBeUndefined();
    expect(
      parseEntryQuery("?entry=developer&section=templates&object=..").objectId,
    ).toBeUndefined();
    expect(
      parseEntryQuery("?entry=developer&section=workflows&object=Default%20Workflow").objectId,
    ).toBe("Default Workflow");
    expect(
      parseEntryQuery("?entry=developer&section=templates&object=.").objectId,
    ).toBeUndefined();
    expect(
      toSpaEntryUrl(
        parseEntryQuery("?entry=developer&section=templates&object=perc.page"),
      ),
    ).toContain("object=perc.page");
  });

  it("maps design entry and section aliases (#2808)", () => {
    expect(parseEntryQuery("?entry=design").entry).toBe("design");
    expect(parseEntryQuery("?entry=design").clientPath).toBe("/design");
    expect(
      parseEntryQuery("?entry=design&section=templates").clientPath,
    ).toBe("/design/templates");
    expect(parseEntryQuery("?entry=design&section=library").section).toBe(
      "templates",
    );
    expect(parseClientPath("/design/templates").entry).toBe("design");
    expect(parseClientPath("/design/templates").section).toBe("templates");
    // #8395: CM1 page-template layout editor section + aliases.
    expect(
      parseEntryQuery("?entry=design&section=page-templates").clientPath,
    ).toBe("/design/page-templates");
    expect(parseEntryQuery("?entry=design&section=layouts").section).toBe(
      "page-templates",
    );
    expect(parseClientPath("/design/page-templates").section).toBe(
      "page-templates",
    );
  });

  it("preserves the retired editTemplate bridge selection (#8074)", () => {
    // Server translates the legacy memento to ?entry=design&templateId=.
    expect(parseEntryQuery("?entry=design&templateId=551").templateId).toBe(
      "551",
    );
    expect(parseEntryQuery("?entry=design&templateId=551").clientPath).toBe(
      "/design?templateId=551",
    );
    expect(
      parseEntryQuery("?entry=design&section=templates&templateId=551")
        .clientPath,
    ).toBe("/design/templates?templateId=551");
    // Non-allowlisted ids are dropped, never routed.
    expect(parseEntryQuery("?entry=design&templateId=../../x").templateId).toBe(
      undefined,
    );
    expect(
      parseEntryQuery("?entry=design&templateId=../../x").clientPath,
    ).toBe("/design");
    // Round-trips through the login-return builder.
    expect(
      toSpaEntryUrl(parseEntryQuery("?entry=design&templateId=551")),
    ).toBe("/cm/app/spa.jsp?entry=design&templateId=551");
  });

  it("maps architecture, arch, and navigation aliases plus site (#3094/#3219)", () => {
    expect(parseEntryQuery("?entry=architecture").entry).toBe("architecture");
    expect(parseEntryQuery("?entry=architecture").clientPath).toBe(
      "/architecture",
    );
    expect(parseEntryQuery("?entry=arch").entry).toBe("architecture");
    expect(parseEntryQuery("?entry=navigation").entry).toBe("architecture");
    expect(parseEntryQuery("?entry=navigation").clientPath).toBe(
      "/architecture",
    );
    expect(parseClientPath("/navigation").entry).toBe("architecture");
    expect(parseEntryQuery("?entry=architecture&site=Demo").site).toBe("Demo");
    expect(parseEntryQuery("?entry=architecture&site=Demo").clientPath).toBe(
      "/architecture/Demo",
    );
    expect(parseClientPath("/architecture").entry).toBe("architecture");
    expect(parseClientPath("/architecture/Demo").site).toBe("Demo");
    expect(parseClientPath("/architecture/Demo").clientPath).toBe(
      "/architecture/Demo",
    );
    expect(parseClientPath("/navigation/Demo").entry).toBe("architecture");
    expect(parseClientPath("/navigation/Demo").site).toBe("Demo");
    expect(parseClientPath("/navigation/Demo").clientPath).toBe(
      "/architecture/Demo",
    );
  });

  it("unknown entry falls back to home", () => {
    expect(parseEntryQuery("?entry=nope").entry).toBe("home");
  });

  it("maps profile entry to /profile client path", () => {
    expect(parseEntryQuery("?entry=profile").entry).toBe("profile");
    expect(parseEntryQuery("?entry=profile").clientPath).toBe("/profile");
    expect(parseClientPath("/profile").entry).toBe("profile");
    expect(parseClientPath("/profile").clientPath).toBe("/profile");
  });

  it("maps editor entry to chrome-less /editor with mode", () => {
    const p = parseEntryQuery("?entry=editor&contentId=42&mode=view");
    expect(p.entry).toBe("editor");
    expect(p.contentId).toBe("42");
    expect(p.mode).toBe("view");
    expect(p.clientPath).toBe("/editor?contentId=42&mode=view");
    expect(parseClientPath("/editor", "?contentId=42&mode=edit").entry).toBe(
      "editor",
    );
  });

  it("drops the retired ?engine param from the editor handoff (#5902)", () => {
    // The TipTap-only editor ignores the escape-hatch param entirely:
    // neither the parsed entry nor the rebuilt client path carries it.
    for (const engine of ["tiptap", "tinymce", "prosemirror"]) {
      const p = parseEntryQuery(`?entry=editor&contentId=42&mode=edit&engine=${engine}`);
      expect("engine" in p).toBe(false);
      expect(p.clientPath).toBe("/editor?contentId=42&mode=edit");
      const c = parseClientPath("/editor", `?contentId=42&mode=edit&engine=${engine}`);
      expect("engine" in c).toBe(false);
      expect(c.clientPath).toBe("/editor?contentId=42&mode=edit");
    }
  });

  it("maps assembly entry to chrome-less /assembly with ids", () => {
    const p = parseEntryQuery(
      "?entry=assembly&contentId=42&templateId=7",
    );
    expect(p.entry).toBe("assembly");
    expect(p.contentId).toBe("42");
    expect(p.templateId).toBe("7");
    expect(p.clientPath).toBe("/assembly?contentId=42&templateId=7");
    expect(parseClientPath("/assembly", "?contentId=42&templateId=7").entry).toBe(
      "assembly",
    );
    expect(
      toSpaEntryUrl({
        entry: "assembly",
        contentId: "42",
        templateId: "7",
        clientPath: "/assembly?contentId=42&templateId=7",
      }),
    ).toBe(
      "/cm/app/spa.jsp?entry=assembly&contentId=42&templateId=7",
    );
  });

  it("maps actionpage entry to the chooser and no-access contract", () => {
    const chooser = parseEntryQuery("?entry=actionpage&contentId=42&choose=true");
    expect(chooser.entry).toBe("actionpage");
    expect(chooser.contentId).toBe("42");
    expect(chooser.choose).toBe(true);
    expect(chooser.clientPath).toBe("/actionpage?contentId=42&choose=true");
    expect(parseClientPath("/actionpage", "?contentId=42&choose=true").entry).toBe(
      "actionpage",
    );

    const denied = parseEntryQuery(
      "?entry=actionpage&contentId=42&noAccess=true&title=Secret",
    );
    expect(denied.noAccess).toBe(true);
    expect(denied.title).toBe("Secret");
    expect(toSpaEntryUrl(denied)).toBe(
      "/cm/app/spa.jsp?entry=actionpage&contentId=42&noAccess=true&title=Secret",
    );
  });

  it("keeps the assembly compare mode and revision pair on the deep link", () => {
    const p = parseEntryQuery(
      "?entry=assembly&mode=compare&contentId=42&templateId=7&rev1=2&rev2=5",
    );
    expect(p.entry).toBe("assembly");
    expect(p.mode).toBe("compare");
    expect(p.contentId).toBe("42");
    expect(p.templateId).toBe("7");
    expect(p.rev1).toBe("2");
    expect(p.rev2).toBe("5");
    expect(p.clientPath).toBe(
      "/assembly?contentId=42&templateId=7&mode=compare&rev1=2&rev2=5",
    );
    expect(
      toSpaEntryUrl({
        entry: "assembly",
        mode: "compare",
        contentId: "42",
        templateId: "7",
        rev1: "2",
        rev2: "5",
        clientPath: p.clientPath,
      }),
    ).toBe(
      "/cm/app/spa.jsp?entry=assembly&contentId=42&templateId=7&mode=compare&rev1=2&rev2=5",
    );
  });

  it("drops a non-numeric assembly compare revision instead of guessing", () => {
    const p = parseEntryQuery(
      "?entry=assembly&mode=compare&contentId=42&rev1=abc&rev2=0",
    );
    expect(p.rev1).toBeUndefined();
    expect(p.rev2).toBeUndefined();
    expect(p.clientPath).toBe("/assembly?contentId=42&mode=compare");
  });

  it("toSpaEntryUrl rebuilds query contract", () => {
    const url = toSpaEntryUrl({
      entry: "home",
      section: "library",
      clientPath: "/home/library",
    });
    expect(url).toBe("/cm/app/spa.jsp?entry=home&section=library");
  });

  it("forwards a validated admin tool deep-link (?tool=, #8266)", () => {
    const p = parseEntryQuery("?entry=admin&tab=tools&tool=server-console");
    expect(p.entry).toBe("admin");
    expect(p.tool).toBe("server-console");
    expect(p.clientPath).toBe("/admin/tools?tool=server-console");
    // Path contract agrees: /admin/tools?tool= preselects the tool.
    expect(
      parseClientPath("/admin/tools", "?tool=server-console").tool,
    ).toBe("server-console");
    // Login-return round trip preserves the tool.
    expect(
      toSpaEntryUrl({
        entry: "admin",
        tab: "tools",
        tool: "server-console",
        clientPath: "/admin/tools?tool=server-console",
      }),
    ).toBe("/cm/app/spa.jsp?entry=admin&tab=tools&tool=server-console");
  });

  it("drops an unknown admin tool instead of echoing it (#8266)", () => {
    expect(
      parseEntryQuery("?entry=admin&tab=tools&tool=<script>alert(1)").tool,
    ).toBeUndefined();
    expect(
      parseEntryQuery("?entry=admin&tab=tools&tool=<script>alert(1)")
        .clientPath,
    ).toBe("/admin/tools");
    expect(
      parseEntryQuery("?entry=admin&tab=tools&tool=not-a-tool").tool,
    ).toBeUndefined();
  });

  it("drops Object.prototype member names as admin tools (#8266)", () => {
    for (const evil of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const p = parseEntryQuery(`?entry=admin&tab=tools&tool=${evil}`);
      expect(p.tool).toBeUndefined();
      expect(p.clientPath).toBe("/admin/tools");
    }
  });

  it("ignores ?tool= outside the tools tab (#8266)", () => {
    const p = parseEntryQuery("?entry=admin&tab=tasks&tool=server-console");
    expect(p.tool).toBeUndefined();
    expect(p.clientPath).toBe("/admin/tasks");
  });

  it("normalizes the serverconsole tool alias (#8266)", () => {
    const p = parseEntryQuery("?entry=admin&tab=tools&tool=serverconsole");
    expect(p.tool).toBe("server-console");
    expect(p.clientPath).toBe("/admin/tools?tool=server-console");
  });

  it("canonicalizes the folded consistency tool to doctor (#8266/#8207)", () => {
    const p = parseEntryQuery("?entry=admin&tab=tools&tool=consistency");
    expect(p.tool).toBe("doctor");
    expect(p.clientPath).toBe("/admin/tools?tool=doctor");
  });
});

describe("path-based SPA URLs (PR-9)", () => {
  it("detectSpaBasename handles context prefix and dual-tree", () => {
    expect(detectSpaBasename("/cm/app/home")).toBe("/cm/app");
    expect(detectSpaBasename("/Rhythmyx/cm/app/spa.jsp")).toBe(
      "/Rhythmyx/cm/app",
    );
    expect(detectSpaBasename("/Rhythmyx/cm/pages/app/publish")).toBe(
      "/Rhythmyx/cm/pages/app",
    );
  });

  it("pathAfterBasename strips spa.jsp and keeps client path", () => {
    expect(pathAfterBasename("/cm/app/spa.jsp", "/cm/app")).toBe("");
    expect(pathAfterBasename("/cm/app/home/library", "/cm/app")).toBe(
      "/home/library",
    );
    expect(
      pathAfterBasename("/Rhythmyx/cm/app/explorer", "/Rhythmyx/cm/app"),
    ).toBe("/explorer");
  });

  it("parseClientPath maps path segments to entry", () => {
    expect(parseClientPath("/home/gadgets").entry).toBe("home");
    expect(parseClientPath("/home/gadgets").section).toBe("gadgets");
    expect(parseClientPath("/publish/logs", "?siteId=s1").siteId).toBe("s1");
    // Legacy /workflow/* still parses, client path folds into Admin (#3088)
    expect(parseClientPath("/workflow/users").tab).toBe("users");
    expect(parseClientPath("/workflow/users").clientPath).toBe("/admin/users");
    expect(parseClientPath("/admin/tools").clientPath).toBe("/admin/tools");
    expect(parseClientPath("/admin/roles").tab).toBe("roles");
    expect(
      parseClientPath("/explorer", "?path=/Sites/demo").path,
    ).toBe("/Sites/demo");
  });

  it("workflow entry maps to unified Admin client paths (#3088)", () => {
    expect(parseEntryQuery("?entry=workflow").clientPath).toBe(
      "/admin/workflow",
    );
    expect(parseEntryQuery("?entry=workflow&tab=roles").clientPath).toBe(
      "/admin/roles",
    );
    expect(parseEntryQuery("?entry=workflow&tab=roles").tab).toBe("roles");
  });

  it("resolveSpaReturnFromLocation prefers query then path", () => {
    expect(
      resolveSpaReturnFromLocation(
        "/cm/app/spa.jsp",
        "?entry=publish&section=logs",
      ),
    ).toBe("/cm/app/spa.jsp?entry=publish&section=logs");
    expect(
      resolveSpaReturnFromLocation("/cm/app/home/library", ""),
    ).toBe("/cm/app/spa.jsp?entry=home&section=library");
    expect(
      resolveSpaReturnFromLocation("/Rhythmyx/cm/app/workflow/roles", ""),
    ).toBe("/cm/app/spa.jsp?entry=workflow&tab=roles");
  });

  it("applyEntryQueryToPath rewrites spa.jsp?entry= to client path", () => {
    window.history.replaceState({}, "", "/cm/app/spa.jsp?entry=home&section=library");
    const next = applyEntryQueryToPath(
      "/cm/app/spa.jsp",
      "?entry=home&section=library",
      "/cm/app",
    );
    expect(next).toBe("/cm/app/home/library");
    expect(window.location.pathname).toBe("/cm/app/home/library");
  });

  it("applyEntryQueryToPath keeps rxFolderMutations on explorer path (#3654)", () => {
    window.history.replaceState(
      {},
      "",
      "/cm/app/spa.jsp?entry=explorer&rxFolderMutations=1",
    );
    const next = applyEntryQueryToPath(
      "/cm/app/spa.jsp",
      "?entry=explorer&rxFolderMutations=1",
      "/cm/app",
    );
    expect(next).toBe("/cm/app/explorer?rxFolderMutations=1");
  });

  afterEach(() => {
    window.history.replaceState({}, "", "/");
  });
});

describe("parse entry refactor parity (#6113)", () => {
  it("query and path contracts agree on every entry", () => {
    const cases: Array<[string, string, string, string]> = [
      ["?entry=home&section=library", "/home/library", "home", "/home/library"],
      ["?entry=publish&section=logs&siteId=s1", "/publish/logs?siteId=s1", "publish", "/publish/logs?siteId=s1"],
      ["?entry=publish&section=logs&jobId=77", "/publish/logs?jobId=77", "publish", "/publish/logs?jobId=77"],
      ["?entry=publish&section=status&requestId=42", "/publish/status?requestId=42", "publish", "/publish/status?requestId=42"],
      ["?entry=workflow&tab=roles", "/workflow/roles", "workflow", "/admin/roles"],
      ["?entry=admin&tab=roles", "/admin/roles", "admin", "/admin/roles"],
      ["?entry=admin&tab=tools&tool=server-console", "/admin/tools?tool=server-console", "admin", "/admin/tools?tool=server-console"],
      ["?entry=widget-builder", "/widget-builder", "widget-builder", "/widget-builder"],
      ["?entry=developer&section=pipelines", "/developer/pipelines", "developer", "/developer/pipelines"],
      ["?entry=design&section=templates", "/design/templates", "design", "/design/templates"],
      ["?entry=architecture&site=Demo", "/architecture/Demo", "architecture", "/architecture/Demo"],
      ["?entry=explorer&path=/Sites/demo", "/explorer?path=/Sites/demo", "explorer", "/explorer?path=%2FSites%2Fdemo"],
      ["?entry=profile", "/profile", "profile", "/profile"],
      ["?entry=assembly&contentId=42&templateId=7", "/assembly?contentId=42&templateId=7", "assembly", "/assembly?contentId=42&templateId=7"],
      ["?entry=editor&contentId=42&mode=view", "/editor?contentId=42&mode=view", "editor", "/editor?contentId=42&mode=view"],
      ["?entry=unavailable", "/unavailable", "unavailable", "/unavailable"],
    ];
    for (const [query, path, entry, clientPath] of cases) {
      const fromQuery = parseEntryQuery(query);
      const [pathOnly, pathSearch] = path.split("?");
      const fromPath = parseClientPath(pathOnly, pathSearch ? `?${pathSearch}` : "");
      expect(fromQuery.entry).toBe(entry);
      expect(fromQuery.clientPath).toBe(clientPath);
      expect(fromPath.entry).toBe(entry);
      expect(fromPath.clientPath).toBe(clientPath);
    }
  });

  it("tolerates slash and casing variants in client paths", () => {
    expect(parseClientPath("/publish/logs/").clientPath).toBe("/publish/logs");
    expect(parseClientPath("home/library").clientPath).toBe("/home/library");
    expect(parseClientPath("/PUBLISH/logs").entry).toBe("publish");
    expect(parseClientPath("/").entry).toBe("home");
    expect(parseClientPath("").entry).toBe("home");
  });

  it("trims and lowercases the query entry before aliasing", () => {
    expect(parseEntryQuery("?entry=%20PUBLISH%20&section=logs").entry).toBe("publish");
    expect(parseEntryQuery("?entry=WidgetBuilder").entry).toBe("widget-builder");
    expect(parseEntryQuery("?entry=ARCH").entry).toBe("architecture");
  });

  it("never throws on malformed architecture path segments", () => {
    expect(() => parseClientPath("/architecture/100%")).not.toThrow();
    expect(parseClientPath("/architecture/100%").entry).toBe("architecture");
  });

  it("prefers the architecture path segment over the query site", () => {
    expect(parseClientPath("/architecture", "?site=Demo").clientPath).toBe(
      "/architecture/Demo",
    );
    expect(
      parseClientPath("/architecture/PathSite", "?site=QuerySite").site,
    ).toBe("PathSite");
  });

  it("builds id-less assembly/editor/explorer paths", () => {
    expect(parseClientPath("/assembly").clientPath).toBe("/assembly");
    expect(parseClientPath("/editor").clientPath).toBe("/editor");
    expect(parseEntryQuery("?entry=assembly").clientPath).toBe("/assembly");
    expect(parseEntryQuery("?entry=editor").clientPath).toBe("/editor");
    expect(parseClientPath("/explorer").clientPath).toBe("/explorer");
    expect(parseEntryQuery("?entry=explorer").clientPath).toBe("/explorer");
  });

  it("forwards validated Configuration Catalog filters and key on the admin handoff (#9795)", () => {
    const p = parseEntryQuery(
      "?entry=admin&tab=configuration&q=bind&category=Server&visibility=ADMIN" +
        "&access=readonly&modifiedOnly=1&key=bindPort&bogus=dropped",
    );
    expect(p.clientPath).toBe(
      "/admin/configuration?q=bind&category=Server&visibility=ADMIN" +
        "&access=readonly&modifiedOnly=1&key=bindPort",
    );
    // Invalid enum/flag values fall back to defaults (omitted), never echoed.
    expect(
      parseEntryQuery(
        "?entry=admin&tab=configuration&visibility=ROOT&modifiedOnly=yes",
      ).clientPath,
    ).toBe("/admin/configuration");
    // Config params do not leak onto other admin tabs.
    expect(
      parseEntryQuery("?entry=admin&tab=tasks&q=bind&key=bindPort").clientPath,
    ).toBe("/admin/tasks");
  });

  // #9832 review: the catalog params live only in clientPath, so the
  // session-expiry login return (resolveSpaReturnFromLocation ->
  // toSpaEntryUrl) must re-serialize the validated set or the return lands
  // on a plain, unfiltered catalog.
  it("preserves validated catalog params through the login-return round trip (#9832)", () => {
    const parsed = parseEntryQuery(
      "?entry=admin&tab=configuration&q=bind&category=Server&visibility=ADMIN" +
        "&access=readonly&modifiedOnly=1&key=bindPort&bogus=dropped",
    );
    const returnUrl = toSpaEntryUrl(parsed);
    expect(returnUrl).toBe(
      "/cm/app/spa.jsp?entry=admin&tab=configuration&q=bind&category=Server" +
        "&visibility=ADMIN&access=readonly&modifiedOnly=1&key=bindPort",
    );
    // Full round trip: the return URL parses back to the same client path.
    expect(parseEntryQuery(new URL(returnUrl, "http://localhost").search).clientPath).toBe(
      parsed.clientPath,
    );
  });

  it("resolveSpaReturnFromLocation preserves catalog params on path-based catalog URLs (#9832)", () => {
    expect(
      resolveSpaReturnFromLocation(
        "/cm/app/admin/configuration",
        "?q=bind&key=bindPort",
      ),
    ).toBe("/cm/app/spa.jsp?entry=admin&tab=configuration&q=bind&key=bindPort");
    // Invalid/unknown values fall back to defaults (omitted), never echoed.
    expect(
      resolveSpaReturnFromLocation(
        "/Rhythmyx/cm/app/admin/configuration",
        "?q=bind&visibility=ROOT&modifiedOnly=yes&bogus=1&key=bindPort",
      ),
    ).toBe("/cm/app/spa.jsp?entry=admin&tab=configuration&q=bind&key=bindPort");
  });

  it("toSpaEntryUrl carries catalog params from a hand-built configuration entry only (#9832)", () => {
    expect(
      toSpaEntryUrl({
        entry: "admin",
        tab: "configuration",
        clientPath: "/admin/configuration?q=bind&key=bindPort",
      }),
    ).toBe("/cm/app/spa.jsp?entry=admin&tab=configuration&q=bind&key=bindPort");
    // No leak onto other tabs, mirroring buildAdminEntry gating.
    expect(
      toSpaEntryUrl({
        entry: "admin",
        tab: "tasks",
        clientPath: "/admin/tasks?q=bind&key=bindPort",
      }),
    ).toBe("/cm/app/spa.jsp?entry=admin&tab=tasks");
  });

  it("forwards validated Explorer URL state (view/search/panel) alongside path (#9849)", () => {
    const p = parseEntryQuery(
      "?entry=explorer&path=/Sites/Demo&view=View_All&search=home&panel=recent,clipboard,bogus",
    );
    expect(p.entry).toBe("explorer");
    expect(p.path).toBe("/Sites/Demo");
    expect(p.view).toBe("View_All");
    expect(p.search).toBe("home");
    expect(p.panel).toBe("search,clipboard,recent");
    expect(p.clientPath).toBe(
      "/explorer?path=%2FSites%2FDemo&view=View_All&search=home&panel=search%2Cclipboard%2Crecent",
    );
    // Invalid values are dropped, never echoed.
    const hostile = parseEntryQuery(
      "?entry=explorer&view=bad/view&search=%00&panel=nope",
    );
    expect(hostile.view).toBeUndefined();
    expect(hostile.search).toBeUndefined();
    expect(hostile.panel).toBeUndefined();
    expect(hostile.clientPath).toBe("/explorer");
  });

  it("path-based explorer URLs keep the same URL state contract (#9849)", () => {
    const p = parseClientPath(
      "/explorer",
      "?path=/Sites/Demo&view=Inbox&panel=search&search=home",
    );
    expect(p.path).toBe("/Sites/Demo");
    expect(p.view).toBe("Inbox");
    expect(p.search).toBe("home");
    expect(p.clientPath).toBe(
      "/explorer?path=%2FSites%2FDemo&view=Inbox&search=home&panel=search",
    );
  });

  it("login return preserves Explorer URL state and applyEntryQueryToPath keeps it (#9849)", () => {
    const q =
      "?entry=explorer&path=/Sites/Demo&view=View_All&search=home&panel=recent";
    expect(resolveSpaReturnFromLocation("/cm/app/spa.jsp", q)).toBe(
      "/cm/app/spa.jsp?entry=explorer&path=%2FSites%2FDemo&view=View_All&search=home&panel=search%2Crecent",
    );
    window.history.replaceState({}, "", `/cm/app/spa.jsp${q}`);
    const next = applyEntryQueryToPath("/cm/app/spa.jsp", q, "/cm/app");
    expect(next).toBe(
      "/cm/app/explorer?path=%2FSites%2FDemo&view=View_All&search=home&panel=search%2Crecent",
    );
    window.history.replaceState({}, "", "/");
  });
});


