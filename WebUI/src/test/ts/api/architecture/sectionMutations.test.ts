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

import { describe, expect, it } from "vitest";
import {
  applyBlogPropertiesForm,
  applySectionPropertiesForm,
  applyTitleToProperties,
  buildCreateSectionFromFolderBody,
  buildCreateSiteSectionBody,
  buildUpdateBlogPropertiesBody,
  mapCreateBlogSectionDialogToFields,
  mapCreateSectionDialogToFields,
  validateBlogPostForm,
  validateBlogPropertiesForm,
  validateCreateBlogSectionForm,
  validateCreateSectionForm,
  buildMoveSiteSectionBody,
  buildReparentMove,
  buildSiblingReorderMove,
  buildUpdateSiteSectionBody,
  canConvertSectionToFolder,
  canCreateChildUnder,
  canDeleteNavNode,
  resolveCreatedNavNodeId,
  canMoveNavNode,
  canMoveNavNodeDown,
  canMoveNavNodeUp,
  canRenameNavNode,
  canEditSectionProperties,
  canReplaceLandingPage,
  isBlogNode,
  isBlogSectionType,
  BLOG_NAVON_NAVIGATION_SUPPORT,
  findNavNodeById,
  findSiblingPlacement,
  isRootNavNode,
  isSectionLinkType,
  isValidMoveTargetParent,
  listMoveTargetPositions,
  omitNavSubtree,
  parseSiteSectionPropertiesPayload,
  resolveCreateFolderPath,
  resolveCreateParentFolderPath,
  splitCmsPagePath,
  validateLandingPageName,
  validateSectionFolderName,
  validateSectionTitle,
  validateSourceFolderPath,
} from "../../../../main/ts/api/architecture/sectionMutations";
import type { NavTreeNode } from "../../../../main/ts/api/architecture/types";

function node(
  id: string,
  title: string,
  children: NavTreeNode[] = [],
  extras: Partial<NavTreeNode> = {},
): NavTreeNode {
  return {
    id,
    title,
    folderPath: extras.folderPath ?? `//Sites/Demo/${title}`,
    sectionType: extras.sectionType ?? "section",
    requiresLogin: false,
    children,
  };
}

const sampleTree: NavTreeNode = node("root", "Home", [
  node("a", "About"),
  node("b", "News", [node("b1", "Press")]),
  node("c", "Link", [], { sectionType: "sectionlink" }),
]);

describe("sectionMutations (#3096)", () => {
  it("validates title and folder name", () => {
    expect(validateSectionTitle("")).toMatch(/required/i);
    expect(validateSectionTitle("  Hello  ")).toBeNull();
    expect(validateSectionFolderName("")).toMatch(/required/i);
    expect(validateSectionFolderName("bad name")).toMatch(/letters/i);
    expect(validateSectionFolderName("good-name_1")).toBeNull();
  });

  it("finds nodes and sibling placement", () => {
    expect(findNavNodeById(sampleTree, "b1")?.title).toBe("Press");
    expect(findSiblingPlacement(sampleTree, "root")).toBeNull();
    const place = findSiblingPlacement(sampleTree, "b");
    expect(place).not.toBeNull();
    expect(place!.parent.id).toBe("root");
    expect(place!.index).toBe(1);
    expect(isRootNavNode(sampleTree, "root")).toBe(true);
    expect(isRootNavNode(sampleTree, "a")).toBe(false);
  });

  it("gates create/delete/move", () => {
    expect(canCreateChildUnder(sampleTree)).toBe(true);
    expect(
      canCreateChildUnder(findNavNodeById(sampleTree, "c")),
    ).toBe(false);
    expect(canDeleteNavNode(sampleTree, sampleTree)).toBe(false);
    expect(
      canDeleteNavNode(sampleTree, findNavNodeById(sampleTree, "a")),
    ).toBe(true);
    expect(canMoveNavNodeUp(sampleTree, "a")).toBe(false);
    expect(canMoveNavNodeUp(sampleTree, "b")).toBe(true);
    expect(canMoveNavNodeDown(sampleTree, "c")).toBe(false);
    expect(canMoveNavNodeDown(sampleTree, "a")).toBe(true);
  });

  it("resolves created child id after tree reload (#3821)", () => {
    const after = node("root", "Home", [
      node("a", "About"),
      node("b", "News", [node("b1", "Press")]),
      node("c", "Link", [], { sectionType: "sectionlink" }),
      node("n1", "Products"),
    ]);
    expect(
      resolveCreatedNavNodeId(sampleTree, after, "root", { id: "n1" }),
    ).toBe("n1");
    expect(
      resolveCreatedNavNodeId(sampleTree, after, "root", {
        title: "Products",
      }),
    ).toBe("n1");
    expect(
      resolveCreatedNavNodeId(sampleTree, after, "root", {}),
    ).toBe("n1");
    expect(
      canDeleteNavNode(after, findNavNodeById(after, "n1")),
    ).toBe(true);
    expect(canDeleteNavNode(after, after)).toBe(false);
    expect(
      resolveCreatedNavNodeId(sampleTree, after, "root", { id: "root" }),
    ).toBe("n1");
    expect(resolveCreatedNavNodeId(sampleTree, after, "missing")).toBeNull();
  });

  it("gates convert-to-folder to regular non-root navons (#3302)", () => {
    expect(canConvertSectionToFolder(sampleTree, sampleTree)).toBe(false);
    expect(
      canConvertSectionToFolder(sampleTree, findNavNodeById(sampleTree, "a")),
    ).toBe(true);
    expect(
      canConvertSectionToFolder(sampleTree, findNavNodeById(sampleTree, "c")),
    ).toBe(false);
    const withBlog: NavTreeNode = node("root", "Home", [
      node("blog1", "News", [], { sectionType: "blog" }),
    ]);
    expect(
      canConvertSectionToFolder(withBlog, findNavNodeById(withBlog, "blog1")),
    ).toBe(false);
    expect(canConvertSectionToFolder(null, findNavNodeById(sampleTree, "a"))).toBe(
      false,
    );
  });

  it("supports first-class blog navons in Navigation (#8396)", () => {
    expect(BLOG_NAVON_NAVIGATION_SUPPORT).toBe("authoring");
    const withBlog: NavTreeNode = node("root", "Home", [
      node("blog1", "News", [], { sectionType: "blog" }),
    ]);
    const blog = findNavNodeById(withBlog, "blog1");
    expect(isBlogSectionType(blog?.sectionType)).toBe(true);
    expect(isBlogNode(blog ?? null)).toBe(true);
    expect(isBlogNode(findNavNodeById(withBlog, "root"))).toBe(false);
    // Blogs created before the navon type was persisted are identified by the
    // site blog property list id.
    const legacyBlog = node("legacy", "Legacy blog");
    expect(isBlogNode(legacyBlog, new Set(["legacy"]))).toBe(true);
    expect(isBlogNode(legacyBlog, new Set(["other"]))).toBe(false);
    // Legacy blogs (#8443): navon still reads "section" but the site blog
    // list carries the id, so regular-only gates must stay closed.
    expect(legacyBlog.sectionType).toBe("section");
    expect(canRenameNavNode(legacyBlog, new Set(["legacy"]))).toBe(false);
    expect(canRenameNavNode(legacyBlog, new Set(["other"]))).toBe(true);
    expect(canRenameNavNode(legacyBlog)).toBe(true);
    const legacyTree: NavTreeNode = node("root", "Home", [legacyBlog]);
    expect(
      canConvertSectionToFolder(legacyTree, legacyBlog, new Set(["legacy"])),
    ).toBe(false);
    expect(
      canConvertSectionToFolder(legacyTree, legacyBlog, new Set(["other"])),
    ).toBe(true);
    expect(canConvertSectionToFolder(legacyTree, legacyBlog)).toBe(true);
    expect(canCreateChildUnder(blog ?? null)).toBe(true);
    expect(canRenameNavNode(blog ?? null)).toBe(false);
    expect(canRenameNavNode(findNavNodeById(withBlog, "root"))).toBe(true);
    expect(canEditSectionProperties(blog ?? null)).toBe(true);
    expect(canReplaceLandingPage(blog ?? null)).toBe(true);
    expect(canConvertSectionToFolder(withBlog, blog)).toBe(false);
    expect(canDeleteNavNode(withBlog, blog)).toBe(true);
    expect(canMoveNavNode(withBlog, blog)).toBe(true);
  });

  it("maps and validates create blog section dialog fields (#8396)", () => {
    const fields = mapCreateBlogSectionDialogToFields(
      {
        title: " News ",
        urlName: " news ",
        pageName: " index.html ",
        blogIndexTemplateId: " tpl-index ",
        blogPostTemplateId: " tpl-post ",
      },
      "/Sites/Demo",
    );
    expect(fields).toEqual({
      pageTitle: "News",
      pageLinkTitle: "News",
      pageName: "index.html",
      pageUrlIdentifier: "news",
      templateId: "tpl-index",
      folderPath: "/Sites/Demo",
      sectionType: "blog",
      copyTemplates: true,
      target: "_self",
      blogPostTemplateId: "tpl-post",
    });
    const body = buildCreateSiteSectionBody(fields);
    expect(body.CreateSiteSection.sectionType).toBe("blog");
    expect(body.CreateSiteSection.blogPostTemplateId).toBe("tpl-post");
    expect(body.CreateSiteSection.templateId).toBe("tpl-index");

    const valid = {
      title: "News",
      urlName: "news",
      pageName: "index.html",
      blogIndexTemplateId: "tpl-index",
      blogPostTemplateId: "tpl-post",
    };
    expect(validateCreateBlogSectionForm(valid)).toBeNull();
    expect(
      validateCreateBlogSectionForm({ ...valid, blogIndexTemplateId: "" }),
    ).toMatch(/blog index template/i);
    expect(
      validateCreateBlogSectionForm({ ...valid, blogPostTemplateId: " " }),
    ).toMatch(/blog post template/i);
    expect(validateCreateBlogSectionForm({ ...valid, title: "" })).toMatch(
      /title/i,
    );
  });

  it("validates and builds blog properties update payload (#8396)", () => {
    const props = {
      id: "blog-1",
      title: "Old",
      description: "Old desc",
      blogPostTemplateId: "tpl-old",
    };
    const form = {
      title: " New ",
      description: " New desc ",
      blogPostTemplateId: " tpl-new ",
    };
    expect(validateBlogPropertiesForm(form)).toBeNull();
    expect(
      validateBlogPropertiesForm({ ...form, blogPostTemplateId: "" }),
    ).toMatch(/blog post template/i);
    expect(validateBlogPropertiesForm({ ...form, title: "" })).toMatch(
      /title/i,
    );
    expect(
      validateBlogPropertiesForm({
        ...form,
        description: "x".repeat(4001),
      }),
    ).toMatch(/too long/i);
    const applied = applyBlogPropertiesForm(props, form);
    expect(applied).toEqual({
      ...props,
      title: "New",
      description: "New desc",
      blogPostTemplateId: "tpl-new",
    });
    expect(buildUpdateBlogPropertiesBody(applied)).toEqual({
      SiteBlogProperties: {
        id: "blog-1",
        title: "New",
        description: "New desc",
        blogPostTemplateId: "tpl-new",
      },
    });
  });

  it("validates the quick-create blog post form (#8396)", () => {
    expect(
      validateBlogPostForm({ title: "Post", fileName: "post.html" }),
    ).toBeNull();
    expect(validateBlogPostForm({ title: "", fileName: "post.html" })).toMatch(
      /title/i,
    );
    expect(validateBlogPostForm({ title: "Post", fileName: " " })).toMatch(
      /file name/i,
    );
    expect(
      validateBlogPostForm({ title: "Post", fileName: "a/b.html" }),
    ).toMatch(/file name/i);
  });

  it("validates create-from-folder fields and splits page paths (#3302)", () => {
    expect(validateSourceFolderPath("")).toMatch(/required/i);
    expect(validateSourceFolderPath("  //Sites/Demo/F  ")).toBeNull();
    expect(validateSourceFolderPath("not-a-sites-path")).toMatch(/Sites/i);
    expect(validateSourceFolderPath("//Sites")).toMatch(/Sites/i);
    expect(validateSourceFolderPath("/Assets/x")).toMatch(/Sites/i);
    expect(validateLandingPageName("")).toMatch(/required/i);
    expect(validateLandingPageName("index.html")).toBeNull();
    expect(validateLandingPageName("a/b")).toMatch(/file name/i);
    const split = splitCmsPagePath("/Sites/Demo/Folder/index.html");
    expect(split).toEqual({
      folderPath: "//Sites/Demo/Folder",
      pageName: "index.html",
    });
    expect(splitCmsPagePath("   ")).toBeNull();
  });

  it("builds create / update / move Jackson bodies", () => {
    const create = buildCreateSiteSectionBody({
      pageTitle: " Products ",
      pageLinkTitle: " Products ",
      pageName: "products",
      pageUrlIdentifier: "products",
      templateId: "tpl-1",
      folderPath: "/Sites/Demo",
      sectionType: "section",
    });
    expect(create.CreateSiteSection.pageTitle).toBe("Products");
    expect(create.CreateSiteSection.pageName).toBe("products");
    expect(create.CreateSiteSection.templateId).toBe("tpl-1");
    expect(create.CreateSiteSection.folderPath).toBe("//Sites/Demo");
    expect(create.CreateSiteSection.copyTemplates).toBe(true);

    const fromDialog = mapCreateSectionDialogToFields(
      {
        title: " Products ",
        urlName: " products ",
        pageName: " products.html ",
        templateId: " tpl-1 ",
      },
      "/Sites/Demo",
    );
    const mappedBody = buildCreateSiteSectionBody(fromDialog);
    expect(mappedBody.CreateSiteSection).toEqual(
      expect.objectContaining({
        pageTitle: "Products",
        pageLinkTitle: "Products",
        pageName: "products.html",
        pageUrlIdentifier: "products",
        templateId: "tpl-1",
        folderPath: "//Sites/Demo",
        sectionType: "section",
        copyTemplates: true,
        target: "_self",
      }),
    );
    expect(validateCreateSectionForm({
      title: "Products",
      urlName: "products",
      pageName: "products.html",
      templateId: "tpl-1",
    })).toBeNull();
    expect(validateCreateSectionForm({
      title: "",
      urlName: "products",
      pageName: "products.html",
      templateId: "tpl-1",
    })).toMatch(/required/i);
    expect(validateCreateSectionForm({
      title: "Products",
      urlName: "products",
      pageName: "",
      templateId: "tpl-1",
    })).toMatch(/required/i);
    expect(validateCreateSectionForm({
      title: "Products",
      urlName: "products",
      pageName: "products.html",
      templateId: "  ",
    })).toMatch(/template/i);

    const blogCreate = buildCreateSiteSectionBody({
      pageTitle: " News ",
      pageLinkTitle: " News ",
      pageName: "news",
      pageUrlIdentifier: "news",
      templateId: "tpl-list",
      folderPath: "/Sites/Demo",
      sectionType: "blog",
      blogPostTemplateId: "tpl-post",
    });
    expect(blogCreate.CreateSiteSection.sectionType).toBe("blog");
    expect(blogCreate.CreateSiteSection.blogPostTemplateId).toBe("tpl-post");

    const update = buildUpdateSiteSectionBody({
      id: "guid-1",
      title: "About Us",
      folderName: "about",
    });
    expect(update.SiteSectionProperties.title).toBe("About Us");

    const move = buildMoveSiteSectionBody({
      sourceId: "a",
      targetId: "root",
      targetIndex: 2,
      sourceParentId: "root",
    });
    expect(move.MoveSiteSection.targetIndex).toBe(2);

    const fromFolder = buildCreateSectionFromFolderBody({
      sourceFolderPath: "/Sites/Demo/Folder",
      pageName: " index.html ",
      parentFolderPath: "/Sites/Demo",
    });
    expect(fromFolder.CreateSectionFromFolderRequest.sourceFolderPath).toBe(
      "//Sites/Demo/Folder",
    );
    expect(fromFolder.CreateSectionFromFolderRequest.pageName).toBe(
      "index.html",
    );
    expect(fromFolder.PSCreateSectionFromFolderRequest.parentFolderPath).toBe(
      "//Sites/Demo",
    );
  });

  it("builds sibling reorder moves", () => {
    const up = buildSiblingReorderMove(sampleTree, "b", "up");
    expect(up).toEqual({
      sourceId: "b",
      targetId: "root",
      sourceParentId: "root",
      targetIndex: 0,
    });
    const down = buildSiblingReorderMove(sampleTree, "a", "down");
    expect(down?.targetIndex).toBe(1);
    expect(buildSiblingReorderMove(sampleTree, "a", "up")).toBeNull();
  });

  it("validates move-section targets and builds reparent payload (#3349)", () => {
    expect(canMoveNavNode(sampleTree, findNavNodeById(sampleTree, "a"))).toBe(
      true,
    );
    expect(canMoveNavNode(sampleTree, sampleTree)).toBe(false);
    expect(isValidMoveTargetParent(sampleTree, "a", "b")).toBe(true);
    expect(isValidMoveTargetParent(sampleTree, "a", "a")).toBe(false);
    expect(isValidMoveTargetParent(sampleTree, "b", "b1")).toBe(false);
    expect(isValidMoveTargetParent(sampleTree, "a", "c")).toBe(false);
    expect(isValidMoveTargetParent(sampleTree, "root", "b")).toBe(false);

    const omitted = omitNavSubtree(sampleTree, "b");
    expect(omitted?.children.map((n) => n.id)).toEqual(["a", "c"]);
    expect(findNavNodeById(omitted, "b1")).toBeNull();

    const positions = listMoveTargetPositions(
      findNavNodeById(sampleTree, "root"),
      "a",
    );
    expect(positions[0]).toEqual({
      targetIndex: 1,
      beforeId: "b",
      beforeTitle: "News",
    });
    expect(positions[positions.length - 1].targetIndex).toBe(-1);

    const reparent = buildReparentMove(sampleTree, "a", "b", -1);
    expect(reparent).toEqual({
      sourceId: "a",
      targetId: "b",
      sourceParentId: "root",
      targetIndex: -1,
    });
    expect(buildReparentMove(sampleTree, "b", "b1", 0)).toBeNull();
    expect(buildReparentMove(sampleTree, "a", "c", 0)).toBeNull();
  });

  it("resolves parent folder path and applies title", () => {
    const parent = node("p", "Parent", [], {
      folderPath: "/Sites/Demo/Parent",
    });
    expect(resolveCreateParentFolderPath(parent, "Demo")).toBe(
      "//Sites/Demo/Parent",
    );
    expect(resolveCreateParentFolderPath(null, "Demo")).toBe("//Sites/Demo");
    expect(
      resolveCreateFolderPath(
        { ...parent, folderPath: null },
        "//Sites/CorporateInvestments",
        "Corporate_Investments",
      ),
    ).toBe("//Sites/CorporateInvestments");
    expect(
      resolveCreateFolderPath(
        { ...parent, folderPath: null },
        null,
        "Corporate_Investments",
      ),
    ).toBe("//Sites/Corporate_Investments");

    const props = applyTitleToProperties(
      {
        id: "1",
        title: "Old",
        folderName: "old",
        folderPermission: { accessLevel: "ADMIN" },
      },
      " New Title ",
    );
    expect(props.title).toBe("New Title");
    expect(props.folderName).toBe("old");
    expect(props.folderPermission).toEqual({ accessLevel: "ADMIN" });
  });

  it("title-only update body omits folderPermission (#3797)", () => {
    const update = buildUpdateSiteSectionBody({
      id: "guid-1",
      title: "About Us",
      folderName: "about",
    });
    expect(update.SiteSectionProperties.title).toBe("About Us");
    expect(update.SiteSectionProperties.folderPermission).toBeUndefined();
  });

  it("applies section properties form without dropping folder ACL", () => {
    const next = applySectionPropertiesForm(
      {
        id: "g1",
        title: "Old",
        folderName: "old",
        target: "_self",
        cssClassNames: "",
        requiresLogin: false,
        allowAccessTo: "",
        secureSite: true,
        secureAncestor: false,
        siteRootSection: false,
        folderPermission: { accessLevel: "WRITE", writePrincipals: ["a"] },
      },
      {
        title: " About ",
        folderName: " about ",
        target: "_blank",
        cssClassNames: "  nav-about   featured  ",
        requiresLogin: true,
        allowAccessTo: " Editors ",
      },
    );
    expect(next.title).toBe("About");
    expect(next.folderName).toBe("about");
    expect(next.target).toBe("_blank");
    expect(next.cssClassNames).toBe("nav-about featured");
    expect(next.requiresLogin).toBe(true);
    expect(next.allowAccessTo).toBe("Editors");
    expect(next.folderPermission).toEqual({
      accessLevel: "WRITE",
      writePrincipals: ["a"],
    });
  });

  it("does not rewrite root folder name or inherited login", () => {
    const next = applySectionPropertiesForm(
      {
        id: "root",
        title: "Home",
        folderName: "Demo",
        siteRootSection: true,
        secureSite: true,
        secureAncestor: true,
        requiresLogin: true,
        allowAccessTo: "Members",
      },
      {
        title: "Home Page",
        folderName: "hacked",
        target: "_self",
        cssClassNames: "",
        requiresLogin: false,
        allowAccessTo: "x",
      },
    );
    expect(next.folderName).toBe("Demo");
    expect(next.requiresLogin).toBe(true);
    expect(next.allowAccessTo).toBe("Members");
    expect(next.title).toBe("Home Page");
  });

  it("parses properties payload and detects section links", () => {
    const parsed = parseSiteSectionPropertiesPayload({
      SiteSectionProperties: {
        id: "guid-9",
        title: "About",
        folderName: "about",
        target: "_blank",
        requiresLogin: true,
      },
    });
    expect(parsed?.id).toBe("guid-9");
    expect(parsed?.requiresLogin).toBe(true);
    expect(isSectionLinkType("sectionlink")).toBe(true);
    expect(isSectionLinkType("section")).toBe(false);
  });
});
