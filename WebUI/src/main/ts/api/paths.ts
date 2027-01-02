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
 * Service roots matching WebUI perc_path_constants (SERVER_ROOT + /services).
 *
 * <p>Jetty deploys the CMS webapp at context {@code /} (folder name Rhythmyx does not
 * mean context path /Rhythmyx). Hardcoding {@code /Rhythmyx/services} 404s or redirects
 * to login incorrectly when the UI is served from {@code /cm/...}. Detect context from
 * the current location; fall back to {@code /services}.
 */
export function detectServicesRoot(): string {
  try {
    if (typeof window !== "undefined" && window.location?.pathname) {
      const p = window.location.pathname;
      if (p === "/Rhythmyx" || p.startsWith("/Rhythmyx/")) {
        return "/Rhythmyx/services";
      }
    }
  } catch {
    /* ignore */
  }
  return "/services";
}

/**
 * Prefix a root-relative URL with the CMS webapp context when the SPA is
 * served under {@code /Rhythmyx} (same contract as {@link detectServicesRoot}).
 * Other context paths are not rewritten. Do not wrap server-supplied asset
 * view URLs — those are already context-rooted or absolute.
 *
 * <p>The check is case-insensitive and the existing context segment is
 * normalized to the browser's actual case. {@code PSServer.getRequestRoot()}
 * lowercases the root when CMS URLs are case-insensitive, so a server-supplied
 * {@code /rhythmyx/assembler/render…} must not become
 * {@code /Rhythmyx/rhythmyx/assembler/render…} (a 404, #8363).</p>
 */
export function withCmsContextPrefix(path: string): string {
  const trimmed = path.startsWith("/") ? path : `/${path}`;
  if (typeof window === "undefined") {
    return trimmed;
  }
  const locPath = window.location?.pathname ?? "";
  const contextRoot = cmsContextRoot(locPath);
  if (contextRoot == null) {
    return trimmed;
  }
  const lowerRoot = contextRoot.toLowerCase();
  if (trimmed.toLowerCase() === lowerRoot) {
    return contextRoot;
  }
  if (trimmed.toLowerCase().startsWith(`${lowerRoot}/`)) {
    return `${contextRoot}${trimmed.slice(contextRoot.length)}`;
  }
  return `${contextRoot}${trimmed}`;
}

/** Actual-case CMS context segment ({@code /Rhythmyx}) when the SPA runs under it. */
function cmsContextRoot(locPath: string): string | null {
  const segment = locPath.split("/")[1] ?? "";
  if (segment.toLowerCase() !== "rhythmyx") {
    return null;
  }
  return `/${segment}`;
}

/** Mutable so tests can override; initialized for the current page context. */
export let SERVICES_ROOT = detectServicesRoot();

/**
 * Public JAX-RS root ({@code /Rhythmyx/rest} or {@code /rest}) derived from
 * {@link detectServicesRoot}. Used by CM1 {@code FoldersResource} copy
 * ({@code /folders/copy/folder}) — not pathmanagement {@code /services}.
 */
export function detectRestRoot(): string {
  const services = detectServicesRoot();
  if (services.endsWith("/services")) {
    return `${services.slice(0, -"/services".length)}/rest`;
  }
  return "/rest";
}

export let REST_ROOT = detectRestRoot();

/** Test / re-init helper when pathname changes. */
export function refreshServicesRoot(): string {
  SERVICES_ROOT = detectServicesRoot();
  REST_ROOT = detectRestRoot();
  return SERVICES_ROOT;
}

export const PATHS = {
  get RECENT_ROOT() {
    return `${SERVICES_ROOT}/recentmanagement/recent/`;
  },
  get SITES_ALL() {
    return `${SERVICES_ROOT}/sitemanage/site`;
  },
  get PATH_FOLDER() {
    return `${SERVICES_ROOT}/pathmanagement/path/folder`;
  },
  get FINDER_SEARCH_EXTENDED() {
    return `${SERVICES_ROOT}/searchmanagement/search/get/extendedresults`;
  },
  get PAGE_CREATE() {
    return `${SERVICES_ROOT}/pagemanagement/page`;
  },
  /**
   * Page render / product preview by content id (legacy {@code PAGE_PREVIEW}).
   * Append {@code /{id}} — used by Explorer selection preview (#2733).
   */
  get PAGE_PREVIEW() {
    return `${SERVICES_ROOT}/pagemanagement/render/page`;
  },
  /**
   * Inline render-link preview by content id (legacy
   * {@code RENDER_LINK_PREVIEW}). Append {@code /{id}/default} — the CMS
   * content-picker lookup backing the TipTap adv link/image dialogs (#5900).
   * Server: sitemanage {@code PSRenderLinkService#restRenderPreviewLinkDefault}.
   */
  get RENDER_LINK_PREVIEW() {
    return `${SERVICES_ROOT}/pagemanagement/renderlink/preview`;
  },
  /** Page-level copy (US7 clipboard paste; PSPageRestService#copy). */
  get PAGE_COPY() {
    return `${SERVICES_ROOT}/pagemanagement/page/copy`;
  },
  /** Permanent page purge (`DELETE …/pagemanagement/page/purge/{id}`). */
  get PAGE_PURGE() {
    return `${SERVICES_ROOT}/pagemanagement/page/purge`;
  },
  /** Permanent asset purge (`DELETE …/assetmanagement/asset/purge/{id}`). */
  get ASSET_PURGE() {
    return `${SERVICES_ROOT}/assetmanagement/asset/purge`;
  },
  /**
   * Asset read-only view URL lookup (legacy {@code ASSET_VIEW_URL_FOR_ASSET_ID}).
   * Append {@code /{id}}; response is plain text URL.
   */
  get ASSET_VIEW_URL() {
    return `${SERVICES_ROOT}/assetmanagement/asset/assetViewUrl`;
  },
  get MY_CONTENT() {
    return `${SERVICES_ROOT}/itemmanagement/item/mycontent`;
  },
  /** Favorite / My Pages (classic CUI bookmarks) — PUT with page id */
  get ADD_TO_MYPAGES() {
    return `${SERVICES_ROOT}/itemmanagement/item/addtomypages`;
  },
  /** Favorite / My Pages — DELETE with page id */
  get REMOVE_FROM_MYPAGES() {
    return `${SERVICES_ROOT}/itemmanagement/item/removefrommypages`;
  },
  /** Favorite / My Pages membership — GET returns plain boolean */
  get IS_MY_PAGE() {
    return `${SERVICES_ROOT}/itemmanagement/item/ismypage`;
  },
  get TEMPLATES_BY_SITE() {
    return `${SERVICES_ROOT}/sitemanage/sitetemplates/templates`;
  },
  /**
   * Provision blog base templates for a site (issue #8343):
   * {@code POST /sitemanage/sitetemplates/blog-base-templates} with a
   * {@code BlogBaseTemplates} body (site + source layout template per kind).
   */
  get SITE_TEMPLATES_BLOG_BASE() {
    return `${SERVICES_ROOT}/sitemanage/sitetemplates/blog-base-templates`;
  },
  /**
   * Blog eligibility catalog for the Design library (issue #8343):
   * {@code GET /sitemanage/sitetemplates/blog-eligibility} — one row per user
   * template with Blog List / Blog Post widget presence, computed server-side.
   */
  get SITE_TEMPLATES_BLOG_ELIGIBILITY() {
    return `${SERVICES_ROOT}/sitemanage/sitetemplates/blog-eligibility`;
  },
  /**
   * Read-only template summaries (base / responsive libraries).
   * Query: {@code ?type=base|resp} — used by Create Site (#3002).
   */
  get TEMPLATES_READONLY() {
    return `${SERVICES_ROOT}/pagemanagement/template/summary/all/readonly`;
  },
  /** Full template load (widgets / region associations). */
  get TEMPLATE_LOAD() {
    return `${SERVICES_ROOT}/pagemanagement/template`;
  },
  /** CM1 page-template summaries (GET pagemanagement/template/summary/all). */
  get PAGE_TEMPLATES() {
    return `${SERVICES_ROOT}/pagemanagement/template/summary/all`;
  },
  /** CM1 page-template save (POST pagemanagement/template/). */
  get PAGE_TEMPLATE_SAVE() {
    return `${SERVICES_ROOT}/pagemanagement/template/`;
  },
  /**
   * CM1 page-template site-filed save (issue #8540):
   * {@code POST /pagemanagement/template/site/{siteId}} — creates/saves the
   * template directly in the site's Templates folder (XML import path), so
   * the result is discoverable via the summary list.
   */
  get PAGE_TEMPLATE_SAVE_FOR_SITE() {
    return `${SERVICES_ROOT}/pagemanagement/template/site`;
  },
  /**
   * CM1 page-template create/clone (issue #8540):
   * {@code GET /pagemanagement/template/create/{name}/{srcId}} — the
   * existing {@code PSTemplateRestService#createTemplate} contract clones
   * a source template under a new name and returns its summary.
   */
  get PAGE_TEMPLATE_CREATE() {
    return `${SERVICES_ROOT}/pagemanagement/template/create`;
  },
  /**
   * CM1 page-template HTML metadata load (issue #8540):
   * {@code GET /pagemanagement/template/loadTemplateMetadata/{id}} returns
   * the {@code HtmlMetadata} document (head/body code slots, protected
   * regions, doc type).
   */
  get PAGE_TEMPLATE_METADATA_LOAD() {
    return `${SERVICES_ROOT}/pagemanagement/template/loadTemplateMetadata`;
  },
  /**
   * CM1 page-template HTML metadata save (issue #8540):
   * {@code POST /pagemanagement/template/saveTemplateMetadata} with a
   * root-wrapped {@code HtmlMetadata} JSON body.
   */
  get PAGE_TEMPLATE_METADATA_SAVE() {
    return `${SERVICES_ROOT}/pagemanagement/template/saveTemplateMetadata`;
  },
  /**
   * Pages that use a CM1 page template (issue #9709):
   * {@code GET /pagemanagement/page/pagesByTemplate/{templateId}} returns a
   * paged {@code PagedItemList} of {@code PSPathItem} rows (name, path, id).
   * Query: {@code startIndex}, {@code maxResults}, {@code sortColumn},
   * {@code sortOrder}, optional {@code pageId} cursor.
   */
  get PAGE_TEMPLATE_PAGES_BY_TEMPLATE() {
    return `${SERVICES_ROOT}/pagemanagement/page/pagesByTemplate`;
  },
  /**
   * Site-template assignment root (issue #8540):
   * {@code POST /sitemanage/sitetemplates/} with a root-wrapped
   * {@code SiteTemplates} body ({@code assignTemplates} /
   * {@code createTemplates}).
   */
  get SITE_TEMPLATES() {
    return `${SERVICES_ROOT}/sitemanage/sitetemplates/`;
  },
  /**
   * Sites a CM1 page template is assigned to (issue #8540):
   * {@code GET /sitemanage/sitetemplates/sites/{templateId}}.
   */
  get SITE_TEMPLATES_SITES() {
    return `${SERVICES_ROOT}/sitemanage/sitetemplates/sites`;
  },
  /**
   * Create a template from an existing page (issue #9802):
   * {@code POST /sitemanage/sitetemplates/createFromPage} with a
   * root-wrapped {@code PageToTemplatePair} body ({@code pageId} +
   * {@code siteId} — the site NAME, mirroring the legacy CM1 caller —
   * plus an optional operator-supplied {@code templateName}).
   */
  get SITE_TEMPLATE_CREATE_FROM_PAGE() {
    return `${SERVICES_ROOT}/sitemanage/sitetemplates/createFromPage`;
  },
  /** Widget definition summaries (GET pagemanagement/widget). */
  get WIDGET_SUMMARIES() {
    return `${SERVICES_ROOT}/pagemanagement/widget`;
  },
  get BLOGS_FOR_SITE() {
    return `${SERVICES_ROOT}/sitemanage/section/blogs`;
  },
  /** All blogs across sites (PSSiteSectionRestService#getAllBlogs). */
  get ALL_BLOGS() {
    return `${SERVICES_ROOT}/sitemanage/section/allBlogs`;
  },
  /**
   * Blog posts for one blog section (#8396). Append {@code /{blogId}} —
   * {@code PSSiteSectionRestService#getBlogPosts}.
   */
  get SECTION_BLOG_POSTS() {
    return `${SERVICES_ROOT}/sitemanage/section/blogPosts`;
  },
  /**
   * Update blog section properties (#8396). POST body root
   * {@code SiteBlogProperties} ({@code PSSiteSectionRestService#updateBlog}).
   */
  get SECTION_UPDATE_BLOG() {
    return `${SERVICES_ROOT}/sitemanage/section/updateBlog`;
  },
  /**
   * Create site section base (BlogsWidget and peers).
   * Prefer {@link SECTION_CREATE_SECTION} ({@code /section/create}) for Architecture.
   */
  get SECTION_CREATE() {
    return `${SERVICES_ROOT}/sitemanage/section`;
  },
  /**
   * Create regular / blog section — {@code PSSiteSectionRestService#create}.
   * POST body root {@code CreateSiteSection}.
   */
  get SECTION_CREATE_SECTION() {
    return `${SERVICES_ROOT}/sitemanage/section/create`;
  },
  /**
   * Full section/navon tree for a site (Architecture Slice C).
   * Append {@code /{siteName}} — {@code PSSiteSectionRestService#loadTree}.
   */
  get SECTION_TREE() {
    return `${SERVICES_ROOT}/sitemanage/section/tree`;
  },
  /**
   * Root section for a site.
   * Append {@code /{siteName}} — {@code PSSiteSectionRestService#loadRoot}.
   */
  get SECTION_ROOT() {
    return `${SERVICES_ROOT}/sitemanage/section/root`;
  },
  /**
   * Section service base (load / properties / mutations).
   * Append paths such as {@code /{id}} or {@code /properties/{id}}.
   */
  get SECTION() {
    return `${SERVICES_ROOT}/sitemanage/section`;
  },
  /**
   * Section properties — append {@code /{id}}.
   * {@code GET} {@code PSSiteSectionRestService#getSectionProperties}.
   */
  get SECTION_PROPERTIES() {
    return `${SERVICES_ROOT}/sitemanage/section/properties`;
  },
  /**
   * Update section properties — {@code POST} body root {@code SiteSectionProperties}.
   */
  get SECTION_UPDATE() {
    return `${SERVICES_ROOT}/sitemanage/section/update`;
  },
  /**
   * Move / reorder section — {@code POST} body root {@code MoveSiteSection}.
   */
  get SECTION_MOVE() {
    return `${SERVICES_ROOT}/sitemanage/section/move`;
  },
  /**
   * Delete section link — append {@code /{sectionGuid}/{parentGuid}} (GET mutation).
   */
  get SECTION_DELETE_SECTION_LINK() {
    return `${SERVICES_ROOT}/sitemanage/section/deleteSectionLink`;
  },
  /**
   * Convert section to folder — append {@code /{id}} (DELETE).
   */
  get SECTION_CONVERT_TO_FOLDER() {
    return `${SERVICES_ROOT}/sitemanage/section/convertToFolder`;
  },
  /**
   * Create a section from an existing folder — {@code POST} body root
   * {@code CreateSectionFromFolderRequest} / {@code PSCreateSectionFromFolderRequest}.
   */
  get SECTION_CREATE_FROM_FOLDER() {
    return `${SERVICES_ROOT}/sitemanage/section/createSectionFromFolder`;
  },
  /**
   * Replace section landing page — {@code POST} body root {@code ReplaceLandingPage}.
   * Architecture Slice E (#3097).
   */
  get SECTION_REPLACE_LANDING_PAGE() {
    return `${SERVICES_ROOT}/sitemanage/section/replaceLandingPage`;
  },
  /**
   * Create section link — append {@code /{targetGuid}/{parentGuid}} (GET mutation).
   */
  get SECTION_CREATE_SECTION_LINK() {
    return `${SERVICES_ROOT}/sitemanage/section/createSectionLink`;
  },
  /**
   * Create external link section — {@code POST} body root {@code CreateExternalLinkSection}.
   */
  get SECTION_CREATE_EXTERNAL_LINK() {
    return `${SERVICES_ROOT}/sitemanage/section/createExternalLinkSection`;
  },
  /**
   * Update section link target — {@code POST} body root {@code UpdateSectionLink}.
   */
  get SECTION_UPDATE_SECTION_LINK() {
    return `${SERVICES_ROOT}/sitemanage/section/updateSectionLink`;
  },
  /**
   * Update external link — append {@code /{sectionGuid}} (POST body CreateExternalLinkSection).
   */
  get SECTION_UPDATE_EXTERNAL_LINK() {
    return `${SERVICES_ROOT}/sitemanage/section/updateExternalLink`;
  },
  get ASSET_TYPES() {
    return `${SERVICES_ROOT}/assetmanagement/asset/assetTypes`;
  },
  /**
   * Unused/orphan assets for a page (`GET …/asset/unusedAssets/{pageId}`, #9843).
   * Append `/{pageId}`.
   */
  get ASSET_UNUSED() {
    return `${SERVICES_ROOT}/assetmanagement/asset/unusedAssets`;
  },
  /**
   * Clear orphan asset-widget relationships
   * (`POST …/asset/clearOrphanAssetsWidgetRelationship`, #9843).
   */
  get ASSET_CLEAR_ORPHAN_RELATIONSHIPS() {
    return `${SERVICES_ROOT}/assetmanagement/asset/clearOrphanAssetsWidgetRelationship`;
  },
  /**
   * Server-authoritative widget drop criteria for one page/template
   * (GET …/assetmanagement/asset/assetWidgetDropCriteria/{id}/{isPage},
   * #9844). Append {@code /{ownerId}/{isPage}}.
   */
  get ASSET_WIDGET_DROP_CRITERIA() {
    return `${SERVICES_ROOT}/assetmanagement/asset/assetWidgetDropCriteria`;
  },
  get WIDGET_BUILDER() {
    return `${SERVICES_ROOT}/widgetmanagement/widgetbuilder`;
  },
  /** Site publish / status (sitemanage) — see specs/990-unified-publishing-ui/research/ops-path-inventory.md */
  get SITE_PUBLISH() {
    return `${SERVICES_ROOT}/sitemanage/publish`;
  },
  get PUBLISH_CURRENT_STATUS() {
    return `${SERVICES_ROOT}/sitemanage/pubstatus/current`;
  },
  get PUBLISH_LOGS() {
    return `${SERVICES_ROOT}/sitemanage/pubstatus/logs`;
  },
  get PUBLISH_LOGS_DETAILS() {
    return `${SERVICES_ROOT}/sitemanage/pubstatus/details`;
  },
  get PUBLISH_PURGE() {
    return `${SERVICES_ROOT}/sitemanage/pubstatus/purge`;
  },
  get INCREMENTAL_LIST() {
    return `${SERVICES_ROOT}/sitemanage/publish/incremental/content/`;
  },
  get INCREMENTAL_RELATED_LIST() {
    return `${SERVICES_ROOT}/sitemanage/publish/incremental/relatedcontent/`;
  },
  get INCREMENTAL_PUBLISH() {
    return `${SERVICES_ROOT}/sitemanage/publish/incremental/publish/`;
  },
  /** Publish servers (publishmanagement) */
  get PUB_SERVERS() {
    return `${SERVICES_ROOT}/publishmanagement/servers/`;
  },
  /** Sitemanage path management — used by ContentBrowser (US2). */
  get PATH_PAGINATED_FOLDER() {
    return `${SERVICES_ROOT}/pathmanagement/path/paginatedFolder`;
  },
  get PATH_ITEM() {
    return `${SERVICES_ROOT}/pathmanagement/path/item`;
  },
  /** Pages/items by workflow state (classic Pages By Status gadget). POST body. */
  get PATH_ITEM_BY_WF_STATE() {
    return `${SERVICES_ROOT}/pathmanagement/path/item/wfState`;
  },
  get PATH_ITEM_ID() {
    return `${SERVICES_ROOT}/pathmanagement/path/item/id`;
  },
  /**
   * Content activity metrics (classic Activity gadget).
   * POST body: {@code ContentActivityRequest} (path, durationType, duration).
   */
  get ACTIVITY_CONTENT() {
    return `${SERVICES_ROOT}/activitymanagement/activity/contentactivity`;
  },
  /** What's Working / effectiveness (POST EffectivenessRequest). */
  get ACTIVITY_EFFECTIVENESS() {
    return `${SERVICES_ROOT}/activitymanagement/activity/effectiveness`;
  },
  /** Traffic gadget (POST ContentTrafficRequest). */
  get ACTIVITY_TRAFFIC() {
    return `${SERVICES_ROOT}/activitymanagement/activity/contenttraffic`;
  },
  /**
   * Process Monitor list (classic PROCESS_STATUS_ALL).
   * {@code GET /sitemanage/monitor/all}
   */
  get MONITOR_ALL() {
    return `${SERVICES_ROOT}/sitemanage/monitor/all`;
  },
  /** Metadata find by key — e.g. {@code percglobalvariables}. */
  get METADATA_FIND() {
    return `${SERVICES_ROOT}/metadatamanagement/metadata`;
  },
  /** Form Tracker — GET asset forms for a site. */
  get ASSET_FORMS() {
    return `${SERVICES_ROOT}/assetmanagement/asset/forms`;
  },
  /** Cookie consent totals (proxies DTS; may fail if delivery not configured). */
  get COOKIE_CONSENT_TOTALS() {
    return `${SERVICES_ROOT}/delivery/consent/log/totals`;
  },
  get COOKIE_CONSENT_TOTALS_SITE() {
    return `${SERVICES_ROOT}/delivery/consent/log/totals`;
  },
  /** Pages with comments (proxies DTS comments service). */
  get COMMENTS_PAGES_WITH_COMMENTS() {
    return `${SERVICES_ROOT}/delivery/comment/pageswithcomments`;
  },
  /** Membership users for a site (proxies DTS membership). */
  get MEMBERSHIP_USERS() {
    return `${SERVICES_ROOT}/delivery/membership/admin/users`;
  },
  /** Non-SEO pages (classic SEO Audit gadget). POST NonSEOPagesRequest. */
  get PAGE_NON_SEO() {
    return `${SERVICES_ROOT}/pagemanagement/page/nonSEOPages`;
  },
  /** Siteimprove integration (token / publish config). */
  get SITEIMPROVE_TOKEN() {
    return `${SERVICES_ROOT}/integrations/siteimprove/token`;
  },
  get SITEIMPROVE_PUBLISH_CONFIG() {
    return `${SERVICES_ROOT}/integrations/siteimprove/publish/config`;
  },
  /**
   * Google Analytics provider config (classic Google Setup gadget).
   * GET/POST/DELETE {@code /analytics/provider/config}
   */
  get ANALYTICS_CONFIG() {
    return `${SERVICES_ROOT}/analytics/provider/config`;
  },
  /** Whether a site has a GA profile mapping. Returns plain {@code "true"|"false"}. */
  get ANALYTICS_IS_PROFILE_CONFIGURED() {
    return `${SERVICES_ROOT}/analytics/provider/isProfileConfigured`;
  },
  /** List GA profiles (requires stored credentials). */
  get ANALYTICS_PROFILES() {
    return `${SERVICES_ROOT}/analytics/provider/profiles`;
  },
  /**
   * Test connection + store keyfile.
   * {@code POST multipart /analytics/provider/testConnection/{uid}} field {@code file}.
   */
  get ANALYTICS_TEST_CONNECTION() {
    return `${SERVICES_ROOT}/analytics/provider/testConnection`;
  },
  /** Theme summaries (Sitewide Framework / Design themes). */
  get THEME_SUMMARY_ALL() {
    return `${SERVICES_ROOT}/pagemanagement/theme/summary/all`;
  },
  /**
   * Theme CSS load ({@code PSThemeRestService} {@code /theme/css/{name}},
   * issue #9822): append {@code /{name}}.
   */
  get THEME_CSS() {
    return `${SERVICES_ROOT}/pagemanagement/theme/css`;
  },
  /**
   * Theme create ({@code PSThemeRestService}, issue #9822) — the legacy GET
   * contract: {@code /theme/create/{newTheme}} copies the default theme and
   * {@code /theme/create/{newTheme}/{existingTheme}} copies an existing one.
   */
  get THEME_CREATE() {
    return `${SERVICES_ROOT}/pagemanagement/theme/create`;
  },
  /** Theme delete ({@code DELETE /theme/delete/{theme}}, issue #9822). */
  get THEME_DELETE() {
    return `${SERVICES_ROOT}/pagemanagement/theme/delete`;
  },
  /** Rich-text custom styles ({@code GET /theme/customstyles}, issue #9822). */
  get THEME_CUSTOM_STYLES() {
    return `${SERVICES_ROOT}/pagemanagement/theme/customstyles`;
  },
  /**
   * Per-region theme CSS ({@code PSThemeRestService} {@code /theme/regioncss},
   * issue #9801): GET/DELETE
   * {@code .../{theme}/{templatename}/{outerregion}/{region}} and POST
   * {@code .../{theme}/{templatename}}; lifecycle actions below.
   */
  get THEME_REGION_CSS() {
    return `${SERVICES_ROOT}/pagemanagement/theme/regioncss`;
  },
  /** POST {@code /theme/regioncss/merge/{theme}/{templateId}}. */
  get THEME_REGION_CSS_MERGE() {
    return `${SERVICES_ROOT}/pagemanagement/theme/regioncss/merge`;
  },
  /** POST {@code /theme/regioncss/prepareForEdit/{theme}/{templatename}}. */
  get THEME_REGION_CSS_PREPARE_FOR_EDIT() {
    return `${SERVICES_ROOT}/pagemanagement/theme/regioncss/prepareForEdit`;
  },
  /** DELETE {@code /theme/regioncss/clearCache/{theme}/{templatename}}. */
  get THEME_REGION_CSS_CLEAR_CACHE() {
    return `${SERVICES_ROOT}/pagemanagement/theme/regioncss/clearCache`;
  },
  get PATH_ADD_NEW_FOLDER() {
    return `${SERVICES_ROOT}/pathmanagement/path/addNewFolder`;
  },
  get PATH_RENAME_FOLDER() {
    return `${SERVICES_ROOT}/pathmanagement/path/renameFolder`;
  },
  get PATH_MOVE_ITEM() {
    return `${SERVICES_ROOT}/pathmanagement/path/moveItem`;
  },
  /**
   * Public REST folder copy ({@code FoldersResource#copyFolder}).
   * {@code PSMoveFolderItem} is move-only — do not POST {@code copy:true}.
   */
  get FOLDERS_COPY_FOLDER() {
    return `${REST_ROOT}/folders/copy/folder`;
  },
  /** Public REST item copy ({@code FoldersResource#copyFolderItem}). */
  get FOLDERS_COPY_ITEM() {
    return `${REST_ROOT}/folders/copy/item`;
  },
  /** Public REST folder move ({@code FoldersResource#moveFolder}). */
  get FOLDERS_MOVE_FOLDER() {
    return `${REST_ROOT}/folders/move/folder`;
  },
  /** Public REST item move ({@code FoldersResource#moveFolderItem}). */
  get FOLDERS_MOVE_ITEM() {
    return `${REST_ROOT}/folders/move/item`;
  },
  /**
   * Public Pages REST ({@code PagesResource}): the author-authorized scoped
   * override pair ({@code GET}/{@code PUT /pages/{id}/layout-style-overrides},
   * spec 998 T014–T015 / #8967 / #9052) plus the widget asset operations.
   */
  get PAGES() {
    return `${REST_ROOT}/pages`;
  },
  /** Public REST item link ({@code FoldersResource#linkFolderItem}, #8205). */
  get FOLDERS_LINK_ITEM() {
    return `${REST_ROOT}/folders/link/item`;
  },
  /** Public REST item unlink ({@code FoldersResource#unlinkFolderItem}, #8205). */
  get FOLDERS_UNLINK_ITEM() {
    return `${REST_ROOT}/folders/unlink/item`;
  },
  /** Public REST item rename ({@code FoldersResource#renameFolderItem}). */
  get FOLDERS_RENAME_ITEM() {
    return `${REST_ROOT}/folders/rename/item`;
  },
  /** Public REST item properties save ({@code FoldersResource#saveItemProperties}). */
  get FOLDERS_ITEM_PROPERTIES() {
    return `${REST_ROOT}/folders/item-properties`;
  },
  /** Public REST create folder ({@code FoldersResource#createFolder}). */
  get FOLDERS_CREATE() {
    return `${REST_ROOT}/folders/create`;
  },
  /**
   * Recycle a non-folder item ({@code DELETE FoldersResource#deleteFolderItem}).
   */
  get FOLDERS_DELETE_ITEM() {
    return `${REST_ROOT}/folders/item`;
  },
  /**
   * Restore a recycled item or folder by GUID
   * ({@code PUT FoldersResource#restoreRecycledItem}).
   */
  get FOLDERS_RESTORE_ITEM() {
    return `${REST_ROOT}/folders/recycle/restore`;
  },
  /**
   * Empty the recycle bin ({@code POST FoldersResource#emptyRecycleBin}).
   */
  get FOLDERS_EMPTY_RECYCLE() {
    return `${REST_ROOT}/folders/recycle/empty`;
  },
  /**
   * Permanently purge one recycled item ({@code DELETE FoldersResource#purgeRecycledItem}).
   */
  get FOLDERS_PURGE_ITEM() {
    return `${REST_ROOT}/folders/recycle`;
  },
  /**
   * Folder recycle/delete ({@code POST} {@code PSDeleteFolderCriteria}).
   * Classic Finder uses this resource; there is no {@code /path/delete/{path}}.
   */
  get PATH_DELETE_FOLDER() {
    return `${SERVICES_ROOT}/pathmanagement/path/deleteFolder`;
  },
  /**
   * Alias of {@link PATH_DELETE_FOLDER} (product ReducedActions delete).
   */
  get PATH_DELETE_ITEM() {
    return this.PATH_DELETE_FOLDER;
  },
  get PATH_FOLDER_PROPERTIES() {
    return `${SERVICES_ROOT}/pathmanagement/path/folderProperties`;
  },
  get PATH_SAVE_FOLDER_PROPERTIES() {
    return `${SERVICES_ROOT}/pathmanagement/path/saveFolderProperties`;
  },
  /** Workflow id catalog for Explorer folder assignment (#5104). */
  get PATH_FOLDER_WORKFLOW_CATALOG() {
    return `${SERVICES_ROOT}/pathmanagement/path/folderWorkflowCatalog`;
  },
  /** Community id catalog for Explorer folder assignment (#5105). */
  get PATH_FOLDER_COMMUNITY_CATALOG() {
    return `${SERVICES_ROOT}/pathmanagement/path/folderCommunityCatalog`;
  },
  /** Locale code catalog for Explorer folder assignment (#5106). */
  get PATH_FOLDER_LOCALE_CATALOG() {
    return `${SERVICES_ROOT}/pathmanagement/path/folderLocaleCatalog`;
  },
  /** Display-format id catalog for Explorer folder assignment (#5131). */
  get PATH_FOLDER_DISPLAY_FORMAT_CATALOG() {
    return `${SERVICES_ROOT}/pathmanagement/path/folderDisplayFormatCatalog`;
  },
  /** Publish site id catalog for Explorer folder assignment (#5132). */
  get PATH_FOLDER_ALLOWED_SITES_CATALOG() {
    return `${SERVICES_ROOT}/pathmanagement/path/folderAllowedSitesCatalog`;
  },
  get PATH_VALIDATE() {
    return `${SERVICES_ROOT}/pathmanagement/path/validate`;
  },
  get PATH_LAST_EXISTING() {
    return `${SERVICES_ROOT}/pathmanagement/path/lastExisting`;
  },
  /** Action menu (US3) — see capability-matrix.md P-Menu. */
  get ACTIONS_ROOT() {
    return `${SERVICES_ROOT}/actions`;
  },
  /**
   * Assembly preview location (Explorer template preview).
   * {@code GET ?contentId=&templateId=&revision=}
   */
  get ASSEMBLY_PREVIEW_LOCATION() {
    return `${SERVICES_ROOT}/assembly/preview-location`;
  },
  /** React Action Page item state (#8206). Append {@code /{contentId}}. */
  get ACTION_PAGE_ITEM() {
    return `${SERVICES_ROOT}/actionpage/item`;
  },
  /**
   * Assembly revision compare (field + slot diff and both render URLs).
   * {@code GET ?contentId=&templateId=&rev1=&rev2=}
   */
  get ASSEMBLY_REVISION_COMPARE() {
    return `${SERVICES_ROOT}/assembly/revision-compare`;
  },
  /** POST — flush assembler cache (Explorer Flush Cache). */
  get ASSEMBLY_FLUSH_CACHE() {
    return `${SERVICES_ROOT}/assembly/flush-cache`;
  },
  /** POST — reload managed navigation (Explorer Nav Reset). */
  get ASSEMBLY_NAV_RESET() {
    return `${SERVICES_ROOT}/assembly/nav-reset`;
  },
  /**
   * Active Assembly slot relationships (add / arrange / remove).
   * {@code GET /canvas?ownerId=&templateId=}
   */
  get ASSEMBLY_SLOT_RELATIONSHIPS() {
    return `${SERVICES_ROOT}/assembly/slot-relationships`;
  },
  /** GET revisions + audit comments for an item. Append {@code /{id}}. */
  get ITEM_REVISIONS() {
    return `${SERVICES_ROOT}/itemmanagement/item/revisions`;
  },
  /** GET restore a prior revision. Append {@code /{revisionGuid}}. */
  get ITEM_RESTORE_REVISION() {
    return `${SERVICES_ROOT}/itemmanagement/item/restoreRevision`;
  },
  /**
   * GET field-level compare of two revisions.
   * Append {@code /{id}/{rev1}/{rev2}}.
   */
  get ITEM_REVISION_COMPARE() {
    return `${SERVICES_ROOT}/itemmanagement/item/compare`;
  },
  /** POST new copy in the item's folder. Append {@code /{id}}. */
  get ITEM_NEW_COPY() {
    return `${SERVICES_ROOT}/itemmanagement/item/newCopy`;
  },
  /** POST promotable version in the item's folder. Append {@code /{id}}. */
  get ITEM_PROMOTABLE_VERSION() {
    return `${SERVICES_ROOT}/itemmanagement/item/promotableVersion`;
  },
  /** GET/PUT scalar content-editor fields. Append {@code /{id}}. */
  get ITEM_EDITOR_FIELDS() {
    return `${SERVICES_ROOT}/itemmanagement/item/fields`;
  },
  /** GET page reverse-link site impact ({@code PercSiteImpactService} parity). Append {@code /{id}}. */
  get PAGE_SITE_IMPACT() {
    return `${SERVICES_ROOT}/itemmanagement/item/siteimpact/page`;
  },
  /** GET metadata / PUT multipart binary field. Append {@code /{id}/{field}}. */
  get ITEM_EDITOR_BINARY() {
    return `${SERVICES_ROOT}/itemmanagement/item/binary`;
  },
  /** POST create a content item in a folder. */
  get ITEM_CREATE() {
    return `${SERVICES_ROOT}/itemmanagement/item/create`;
  },
  /**
   * Public REST content type catalog ({@code rest} module ContentTypesResource).
   * List only — design-time field editor APIs are a P0 gap survey.
   */
  get CONTENT_TYPES() {
    return `${SERVICES_ROOT}/contenttypes`;
  },
  /** Public REST template summaries (assembly design list). */
  get TEMPLATES() {
    return `${SERVICES_ROOT}/templates`;
  },
  /** Legacy-variant template summaries (AS-10, #7494). */
  get TEMPLATES_VARIANTS() {
    return `${SERVICES_ROOT}/templates/variants`;
  },
  /**
   * Durable template version history (rest TemplateVersionResource, #7546 / #7569).
   * Same {@code rest-jax-rs} CXF server as {@link #TEMPLATES}.
   */
  get TEMPLATE_VERSIONS() {
    return `${SERVICES_ROOT}/template-versions`;
  },
  /** Keyword design catalog. */
  get KEYWORDS() {
    return `${SERVICES_ROOT}/keywords`;
  },
  /**
   * Operator legacy definition-XML migration readiness status (rest
   * {@code LegacyDefinitionXmlMigrationResource}, parent #2626, UI slice
   * #7632). Same {@code rest-jax-rs} CXF server as {@link #TEMPLATES}.
   * Requires the Admin role (403 otherwise).
   */
  get MIGRATION_LEGACY_DEFINITION_XML_STATUS() {
    return `${SERVICES_ROOT}/migration/legacy-definition-xml/status`;
  },
  /** Assembly slots design catalog. */
  get SLOTS() {
    return `${SERVICES_ROOT}/slots`;
  },
  /** Communities design catalog. */
  get COMMUNITIES() {
    return `${SERVICES_ROOT}/communities`;
  },
  /** Security roles REST resource (get / list / CRUD). */
  get ROLES() {
    return `${SERVICES_ROOT}/roles`;
  },
  /** Admin SE-03 roles browse catalog (community / workflow / unassigned). */
  get ROLES_CATALOG() {
    return `${SERVICES_ROOT}/roles/catalog`;
  },
  /** Role names by wildcard pattern (GET /roles/list/{pattern}, #9848). */
  get ROLES_LIST() {
    return `${SERVICES_ROOT}/roles/list`;
  },
  /** Pipeline / XML application design catalog. */
  get PIPELINES() {
    return `${SERVICES_ROOT}/pipelines`;
  },
  /** CMS locale design catalog (RXLOCALE + format profile flag). */
  get LOCALES() {
    return `${SERVICES_ROOT}/locales`;
  },
  /** Singleton auto-translation set (locale × content type). Admin GET/PUT. */
  get AUTO_TRANSLATIONS() {
    return `${SERVICES_ROOT}/locales/auto-translations`;
  },
  /** Shared field groups design catalog (content-editor shared def). */
  get SHARED_FIELDS() {
    return `${SERVICES_ROOT}/sharedfields`;
  },
  /** Content-editor system definition field catalog. */
  get SYSTEM_DEF() {
    return `${SERVICES_ROOT}/systemdef`;
  },
  /** Assembly item filter design catalog. */
  get ITEM_FILTERS() {
    return `${SERVICES_ROOT}/itemfilters`;
  },
  /** Content Explorer display format design catalog. */
  get DISPLAY_FORMATS() {
    return `${SERVICES_ROOT}/displayformats`;
  },
  /** Session overlay of Explorer folder-list columns (#4722). */
  get EXPLORER_LIST_COLUMNS() {
    return `${SERVICES_ROOT}/explorer/list-columns`;
  },
  /** CX action menu design catalog (GET list/detail). */
  get ACTION_MENUS() {
    return `${SERVICES_ROOT}/actions/catalog`;
  },
  /** CX action menu write root (POST create, PUT/DELETE by idOrName). */
  get ACTION_MENUS_ROOT() {
    return `${SERVICES_ROOT}/actions`;
  },
  /** CX search design catalog. */
  get SEARCHES() {
    return `${SERVICES_ROOT}/searches`;
  },
  /** CX view design catalog. */
  get VIEWS() {
    return `${SERVICES_ROOT}/views`;
  },
  /** Server extension design catalog (GET list/detail). */
  get EXTENSIONS() {
    return `${SERVICES_ROOT}/extensions/catalog`;
  },
  /** Server extension write root (POST register; PUT/DELETE use catalog/item?key=). */
  get EXTENSIONS_ROOT() {
    return `${SERVICES_ROOT}/extensions`;
  },
  /** System relationship type design catalog (SY-03). */
  get RELATIONSHIP_TYPES() {
    return `${SERVICES_ROOT}/relationshiptypes`;
  },
  /** Server configuration files catalog (SY-02). */
  get SERVER_CONFIGS() {
    return `${SERVICES_ROOT}/serverconfigs`;
  },
  /** XML application CMS/resource files (SY-05). */
  get APPLICATION_FILES() {
    return `${SERVICES_ROOT}/applicationfiles`;
  },
  /** Built-in Velocity macro snippet catalog (AS-09). */
  get VELOCITY_SNIPPETS() {
    return `${SERVICES_ROOT}/velocity/snippets`;
  },
  /**
   * Allow-listed File Explorer browse (#4325 / #4326). Distinct from
   * {@link SERVER_CONFIGS} and application CMS/resource files (SY-05).
   */
  get FILE_EXPLORER() {
    return `${SERVICES_ROOT}/fileexplorer`;
  },
  /**
   * Allow-listed Database Explorer JDBC catalog browse (#4343). Distinct from
   * {@link FILE_EXPLORER}.
   */
  get DATABASE_EXPLORER() {
    return `${SERVICES_ROOT}/databaseexplorer`;
  },
  /**
   * Developer Problems session list (#4345 / Workbench §12.4). Distinct from
   * pipeline {@code GET /pipelines/{id}/validation}.
   */
  get PROBLEMS() {
    return `${SERVICES_ROOT}/problems`;
  },
  /** Content editor control catalog (UI-01). */
  get CE_CONTROLS() {
    return `${SERVICES_ROOT}/cecontrols`;
  },
  /** Site design catalog (SY-04 association browse) — rest SitesResource. */
  get SITES() {
    return `${SERVICES_ROOT}/sites`;
  },
  /** Object ACL catalog (design-time security). */
  get ACLS() {
    return `${SERVICES_ROOT}/acls`;
  },
  /** User preferences (persistent name/value; Developer default ACL template). */
  get PREFERENCES() {
    return `${SERVICES_ROOT}/preferences`;
  },
  /** Developer API key scope registry (#6481): catalog, presets, and per-key assignments. */
  get API_KEYS() {
    return `${SERVICES_ROOT}/developer/apikeys`;
  },

  /** Workflow management (workflowmanagement) — Feature 993 / SY-04 browse */
  get WORKFLOWS() {
    return `${SERVICES_ROOT}/workflowmanagement/workflows/`;
  },
  get WORKFLOW_METADATA() {
    return `${SERVICES_ROOT}/workflowmanagement/workflows/metadata`;
  },
  get WORKFLOW_METADATA_DEFAULT() {
    return `${SERVICES_ROOT}/workflowmanagement/workflows/metadata/default`;
  },
  /**
   * Public REST workflow association root ({@code rest} WorkflowsResource).
   * SY-06 allowed content types — not {@link WORKFLOWS} (workflowmanagement).
   */
  get WORKFLOWS_ASSOC() {
    return `${SERVICES_ROOT}/workflows`;
  },
  /** Folder workflow assignment (foldermanagement) — Feature 993 */
  get FOLDER_ASSIGNMENT_JOB_START() {
    return `${SERVICES_ROOT}/foldermanagement/GetAssociatedFoldersJob/start/`;
  },
  get FOLDER_ASSIGNMENT_JOB_STATUS() {
    return `${SERVICES_ROOT}/foldermanagement/workflowassignment/isInProgress`;
  },
  /** User management (user) — Feature 993 */
  get USERS() {
    return `${SERVICES_ROOT}/user/user/users`;
  },
  /** User names by wildcard pattern (GET /users/list/{pattern}, #9848). */
  get USERS_LIST() {
    return `${SERVICES_ROOT}/users/list`;
  },
  get USER_ROLES() {
    return `${SERVICES_ROOT}/user/user/roles`;
  },
  get USER_FIND() {
    return `${SERVICES_ROOT}/user/user/find`;
  },
  get USER_CREATE() {
    return `${SERVICES_ROOT}/user/user/create`;
  },
  get USER_UPDATE() {
    return `${SERVICES_ROOT}/user/user/update`;
  },
  get USER_DELETE() {
    return `${SERVICES_ROOT}/user/user/delete`;
  },
  get USER_CHANGE_PW() {
    return `${SERVICES_ROOT}/user/user/changepw`;
  },
  /**
   * Signed-in user identity (GET {@code /user/user/current}).
   * Used by profile account (#2395) and avatar (#2397) for primary email.
   */
  get USER_CURRENT() {
    return `${SERVICES_ROOT}/user/user/current`;
  },
  /**
   * Self-service account profile update (PUT) — current user only, no path
   * user name (no IDOR). Body: UserAccountUpdate { email }.
   */
  get USER_PROFILE() {
    return `${SERVICES_ROOT}/user/user/profile`;
  },
  /**
   * Self-service default community (PUT text/plain) — current user only
   * (issue #3508). Blank body clears {@code sys_defaultCommunity}.
   */
  get USER_DEFAULT_COMMUNITY() {
    return `${SERVICES_ROOT}/user/user/defaultCommunity`;
  },
  get USER_LDAP_FIND() {
    return `${SERVICES_ROOT}/user/user/external/find`;
  },
  get USER_LDAP_IMPORT() {
    return `${SERVICES_ROOT}/user/user/import`;
  },
  get USER_LDAP_STATUS() {
    return `${SERVICES_ROOT}/user/user/external/status`;
  },
  /**
   * User default CMS landing override (slice 2 / #2209).
   * GET/PUT/DELETE plain text at {@code /homepage} (current) or
   * {@code /homepage/{userName}} (admin-managed).
   */
  get USER_HOMEPAGE() {
    return `${SERVICES_ROOT}/user/user/homepage`;
  },
  /** Role management (rolemanagement) — Feature 993 */
  get ROLES_FIND() {
    return `${SERVICES_ROOT}/rolemanagement/role/find`;
  },
  get ROLE_CREATE() {
    return `${SERVICES_ROOT}/rolemanagement/role/create`;
  },
  get ROLE_UPDATE() {
    return `${SERVICES_ROOT}/rolemanagement/role/update`;
  },
  get ROLE_DELETE() {
    return `${SERVICES_ROOT}/rolemanagement/role/delete`;
  },
  get ROLE_DELETE_VALIDATE() {
    return `${SERVICES_ROOT}/rolemanagement/role/validateForDelete`;
  },
  get ROLE_REMOVE_USERS_VALIDATE() {
    return `${SERVICES_ROOT}/rolemanagement/role/validateDeleteUsers`;
  },
  get ROLE_AVAILABLE_USERS() {
    return `${SERVICES_ROOT}/rolemanagement/role/availableUsers`;
  },
  /** Category tree management (categorymanagement) — Feature 993 */
  get CATEGORY_ALL() {
    return `${SERVICES_ROOT}/categorymanagement/category/all`;
  },
  get CATEGORY_UPDATE() {
    return `${SERVICES_ROOT}/categorymanagement/category/update`;
  },
  get CATEGORY_LOCK_INFO() {
    return `${SERVICES_ROOT}/categorymanagement/category/lockinfo`;
  },
  get CATEGORY_LOCK_TAB() {
    return `${SERVICES_ROOT}/categorymanagement/category/locktab/`;
  },
  get CATEGORY_REMOVE_LOCK_TAB() {
    return `${SERVICES_ROOT}/categorymanagement/category/removelocktab`;
  },
  /** Item workflow management (itemmanagement) — Feature 993 */
  get ITEM_WORKFLOW_TRANSITIONS() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/getTransitions/`;
  },
  /** Content-type workflows the editor may assign (#4861). */
  get ITEM_WORKFLOW_ALLOWED() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/allowedWorkflows/`;
  },
  itemWorkflowChange(itemId: string, workflowId: string) {
    return `${SERVICES_ROOT}/itemmanagement/workflow/changeWorkflow/${encodeURIComponent(itemId)}/${encodeURIComponent(workflowId)}`;
  },
  /** Communities Explorer may assign to one page or asset (#5077). */
  get ITEM_COMMUNITY_ALLOWED() {
    return `${SERVICES_ROOT}/itemmanagement/item/community/allowed/`;
  },
  itemCommunityChange(itemId: string, communityId: string) {
    return `${SERVICES_ROOT}/itemmanagement/item/community/change/${encodeURIComponent(itemId)}/${encodeURIComponent(communityId)}`;
  },
  get ITEM_WORKFLOW_CHECKIN() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/checkIn/`;
  },
  get ITEM_WORKFLOW_CHECKOUT() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/checkOut/`;
  },
  /** EditorHost lock actions (#4644) — HTTP 403/409 are failures. */
  editorItemCheckout(itemId: string) {
    return `${REST_ROOT}/editor/items/${encodeURIComponent(itemId)}/checkout`;
  },
  editorItemCheckin(itemId: string, comment?: string) {
    const base = `${REST_ROOT}/editor/items/${encodeURIComponent(itemId)}/checkin`;
    const trimmed = (comment ?? "").trim();
    if (trimmed.length === 0) {
      return base;
    }
    return `${base}?comment=${encodeURIComponent(trimmed)}`;
  },
  /** Read-only checkout owner (#4910). Does not check the item out. */
  editorItemCheckoutOwner(itemId: string) {
    return `${REST_ROOT}/editor/items/${encodeURIComponent(itemId)}/checkout-owner`;
  },
  /** Batch visibility identity for Explorer rows (#6783). POST ids, get identity facts. */
  get EXPLORER_IDENTITY_BATCH() {
    return `${REST_ROOT}/explorer/identity/batch`;
  },
  get ITEM_WORKFLOW_FORCE_CHECKOUT() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/forceCheckOut/`;
  },
  get ITEM_WORKFLOW_FORCE_CHECKIN() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/forceCheckIn/`;
  },
  get ITEM_WORKFLOW_TRANSITION() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/transition/`;
  },
  get ITEM_WORKFLOW_TRANSITION_WITH_COMMENTS() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/transitionWithComments/`;
  },
  /** Item ad-hoc assignees (delegation) the editor host may read and replace (#7811). */
  get ITEM_WORKFLOW_ASSIGNEES() {
    return `${SERVICES_ROOT}/itemmanagement/workflow/assignees/`;
  },
  /** Scheduled task management — Feature 993 */
  get SCHEDULED_TASKS() {
    return `${SERVICES_ROOT}/taskmanagement/tasks`;
  },
  /**
   * System security audit log (rest AuditLogResource / Phase 3 #2618).
   * {@code GET /services/auditlog/entries} and {@code …/entries/{auditId}}.
   * AuthZ: Admin or role property {@code sys_securityAuditLogViewer}.
   */
  get AUDIT_LOG_ENTRIES() {
    return `${SERVICES_ROOT}/auditlog/entries`;
  },
  /**
   * System security audit log CSV/JSON export (rest AuditLogResource#exportEntries,
   * Phase 5 #2715). Same filters/AuthZ as {@link AUDIT_LOG_ENTRIES};
   * {@code ?format=csv|json} (default json). Downloads via Content-Disposition.
   */
  get AUDIT_LOG_EXPORT() {
    return `${SERVICES_ROOT}/auditlog/export`;
  },
  /**
   * Unified Admin Doctor REST surface (#8197): diagnostics, cleanups, and
   * repository/DB fixes (folded RxFix).
   * {@code GET /services/doctor/commands}, {@code POST /services/doctor/commands/{command}},
   * {@code GET /services/doctor/fixes}, {@code POST /services/doctor/fixes/preview},
   * {@code POST /services/doctor/fixes/execute}. AuthZ: Admin role only.
   */
  get DOCTOR_COMMANDS() {
    return `${SERVICES_ROOT}/doctor/commands`;
  },
  DOCTOR_COMMAND(command: string) {
    return `${SERVICES_ROOT}/doctor/commands/${encodeURIComponent(command)}`;
  },
  get DOCTOR_FIXES() {
    return `${SERVICES_ROOT}/doctor/fixes`;
  },
  get DOCTOR_FIXES_PREVIEW() {
    return `${SERVICES_ROOT}/doctor/fixes/preview`;
  },
  get DOCTOR_FIXES_EXECUTE() {
    return `${SERVICES_ROOT}/doctor/fixes/execute`;
  },
  /**
   * Admin Variant Migration (ConvertVariant) tool (#8176).
   * {@code GET /services/variantmigration/variants},
   * {@code POST /services/variantmigration/convert}. AuthZ: Admin role only.
   */
  get VARIANT_MIGRATION_VARIANTS() {
    return `${SERVICES_ROOT}/variantmigration/variants`;
  },
  get VARIANT_MIGRATION_CONVERT() {
    return `${SERVICES_ROOT}/variantmigration/convert`;
  },
  /**
   * Authentication, MFA, and recovery readiness administration API (Milestone 1).
   * {@code GET /services/auth/admin/readiness} and {@code POST /services/auth/admin/mail/test}.
   * AuthZ: Admin role only.
   */
  get AUTH_ADMIN_READINESS() {
    return `${SERVICES_ROOT}/auth/admin/readiness`;
  },
  /**
   * Admin-only redacted readiness report download (#9566).
   * {@code GET /services/auth/admin/readiness/export?format=json|csv} — attachment response
   * with {@code Cache-Control: no-store}; secrets are never emitted.
   */
  get AUTH_ADMIN_READINESS_EXPORT() {
    return `${SERVICES_ROOT}/auth/admin/readiness/export`;
  },
  get AUTH_ADMIN_MAIL_TEST() {
    return `${SERVICES_ROOT}/auth/admin/mail/test`;
  },
  /**
   * Admin server console command execution (React Server Console panel, #8175).
   * {@code POST /services/admin/console/execute} with
   * {@code {"ServerConsoleRequest": {"command": "..."}}} (CXF UNWRAP_ROOT_VALUE).
   * AuthZ: Admin role only (403 otherwise); blank/invalid commands are 400.
   */
  get ADMIN_SERVER_CONSOLE_EXECUTE() {
    return `${SERVICES_ROOT}/admin/console/execute`;
  },
  /**
   * Centralized configuration catalog, read-only Server/JVM domain (#9029 Slice 1).
   * {@code GET /services/configcatalog} (+ {@code /{key}} detail). Secrets always masked.
   */
  get CONFIG_CATALOG() {
    return `${SERVICES_ROOT}/configcatalog`;
  },
  /**
   * Self-service email verification and staged email change REST API (Milestone 2).
   */
  get AUTH_PROFILE_EMAIL() {
    return `${SERVICES_ROOT}/auth/profile/email`;
  },
  get AUTH_PROFILE_EMAIL_CHANGE() {
    return `${SERVICES_ROOT}/auth/profile/email/change`;
  },
  get AUTH_PROFILE_EMAIL_RESEND() {
    return `${SERVICES_ROOT}/auth/profile/email/resend`;
  },
  /**
   * Self-service MFA status, TOTP enrollment, recovery codes, and step-up REST API (Milestone 3).
   */
  get AUTH_MFA_STATUS() {
    return `${SERVICES_ROOT}/auth/mfa/status`;
  },
  get AUTH_MFA_STEP_UP() {
    return `${SERVICES_ROOT}/auth/mfa/step-up`;
  },
  get AUTH_MFA_TOTP_START() {
    return `${SERVICES_ROOT}/auth/mfa/totp/start`;
  },
  get AUTH_MFA_TOTP_CONFIRM() {
    return `${SERVICES_ROOT}/auth/mfa/totp/confirm`;
  },
  get AUTH_MFA_TOTP() {
    return `${SERVICES_ROOT}/auth/mfa/totp`;
  },
  get AUTH_MFA_RECOVERY_REGENERATE() {
    return `${SERVICES_ROOT}/auth/mfa/recovery-codes/regenerate`;
  },
  /** Passkeys (WebAuthn) self-service and step-up API (Milestone 4). */
  get AUTH_MFA_PASSKEYS() {
    return `${SERVICES_ROOT}/auth/mfa/passkeys`;
  },
  get AUTH_MFA_PASSKEY_REGISTER_START() {
    return `${SERVICES_ROOT}/auth/mfa/passkeys/register/start`;
  },
  get AUTH_MFA_PASSKEY_REGISTER_FINISH() {
    return `${SERVICES_ROOT}/auth/mfa/passkeys/register/finish`;
  },
  authMfaPasskey(passkeyId: string) {
    return `${SERVICES_ROOT}/auth/mfa/passkeys/${encodeURIComponent(passkeyId)}`;
  },
  get AUTH_MFA_STEP_UP_PASSKEY_START() {
    return `${SERVICES_ROOT}/auth/mfa/step-up/passkey/start`;
  },
  get AUTH_MFA_STEP_UP_PASSKEY_VERIFY() {
    return `${SERVICES_ROOT}/auth/mfa/step-up/passkey/verify`;
  },
  /** Trusted (remembered) devices (#9320). */
  get AUTH_MFA_TRUSTED_DEVICES() {
    return `${SERVICES_ROOT}/auth/mfa/trusted-devices`;
  },
  authMfaTrustedDevice(deviceId: string) {
    return `${SERVICES_ROOT}/auth/mfa/trusted-devices/${encodeURIComponent(deviceId)}`;
  },
  /** Self-service active SSO sessions and sign-out everywhere (#9909). */
  get AUTH_MFA_SESSIONS() {
    return `${SERVICES_ROOT}/auth/mfa/sessions`;
  },
  get AUTH_MFA_SESSIONS_REVOKE_ALL() {
    return `${SERVICES_ROOT}/auth/mfa/sessions/revoke-all`;
  },
  /** Self-service single-session SSO revocation by opaque registration-hash handle (#9951). */
  authMfaSession(sessionHandle: string) {
    return `${SERVICES_ROOT}/auth/mfa/sessions/${encodeURIComponent(sessionHandle)}`;
  },
  /** Administrator break-glass MFA recovery endpoint (Milestone 5). */
  get AUTH_ADMIN_RECOVERY() {
    return `${SERVICES_ROOT}/auth/admin/recovery`;
  },
  /**
   * Admin passkey &amp; MFA factor inspector with selective revocation (#9240).
   * {@code GET /services/auth/admin/users/{userName}/factors} and the two DELETE mutations.
   * AuthZ: Admin role only; mutations also require recent Admin step-up MFA (428).
   */
  authAdminUserFactors(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/factors`;
  },
  authAdminUserPasskey(userName: string, passkeyId: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/passkeys/${encodeURIComponent(passkeyId)}`;
  },
  authAdminUserTotp(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/totp`;
  },
  /** Admin trusted-device inspection/revocation (#9402). */
  authAdminUserTrustedDevices(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/trusted-devices`;
  },
  authAdminUserTrustedDevice(userName: string, deviceId: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/trusted-devices/${encodeURIComponent(deviceId)}`;
  },
  /**
   * Admin per-user account security policy &amp; MFA enforcement cohort (#9400).
   * {@code GET/PUT /services/auth/admin/users/{userName}/policy}. AuthZ: Admin role only;
   * PUT also requires recent Admin step-up MFA (428) and rejects self/system-service targets.
   */
  authAdminUserPolicy(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/policy`;
  },
  /** Admin SSO account-link inspection and force-unlink (#9401). */
  authAdminUserSsoLinks(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/sso-links`;
  },
  authAdminUserSsoLink(userName: string, providerId: string, subject: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/sso-links/${encodeURIComponent(providerId)}?subject=${encodeURIComponent(subject)}`;
  },
  /** Admin active SSO session inspection and force sign-out everywhere (#9657). */
  authAdminUserSsoSessions(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/sessions`;
  },
  authAdminUserSsoSessionsRevokeAll(userName: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/sessions/revoke-all`;
  },
  /** Admin single-session SSO revocation by opaque registration-hash handle (#9951). */
  authAdminUserSsoSession(userName: string, sessionHandle: string) {
    return `${SERVICES_ROOT}/auth/admin/users/${encodeURIComponent(userName)}/sessions/${encodeURIComponent(sessionHandle)}`;
  },
  /**
   * SSO identity-provider configurations (#8978, parent #8977 Track A).
   * {@code /services/sso/idp-configs} — Admin only; secrets write-only/encrypted at rest.
   */
  get SSO_IDP_CONFIGS() {
    return `${SERVICES_ROOT}/sso/idp-configs`;
  },
  ssoIdpConfig(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}`;
  },
  /**
   * Secret-redacted configuration bundle export/import (#9568, parent #8977). `GET .../export`
   * downloads the bundle; `POST .../import` previews (dryRun default) or applies it.
   */
  get SSO_IDP_CONFIGS_EXPORT() {
    return `${SERVICES_ROOT}/sso/idp-configs/export`;
  },
  get SSO_IDP_CONFIGS_IMPORT() {
    return `${SERVICES_ROOT}/sso/idp-configs/import`;
  },
  /**
   * Cached OIDC JWKS diagnostics for one provider (#9192, parent #8977 Track A).
   * {@code GET} reads the in-memory cache only; {@code .../jwks/refresh} ({@code POST}) performs
   * the SSRF-safe manual refresh against the stored provider endpoint.
   */
  ssoIdpJwksDiagnostics(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/jwks`;
  },
  ssoIdpJwksRefresh(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/jwks/refresh`;
  },
  /**
   * Public SP JWKS document for OIDC {@code private_key_jwt} registration (#9512): Admin GET of
   * the JWKS built from the stored SP signing certificate only. The same document is served
   * without sign-in at {@code /auth/sso/{id}/jwks} for JWKS-URI based IdP registrations.
   */
  ssoIdpSpJwks(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/sp-jwks`;
  },
  /**
   * Downloadable PEM form of the stored SP signing certificate (#9512), for IdP
   * certificate-upload registration. Admin GET. With {@code secondary} the staged secondary
   * signing certificate for zero-downtime rollover is requested instead (#9659:
   * {@code ?role=secondary}).
   */
  ssoIdpSpSigningCertificate(id: string, secondary?: boolean) {
    const base = `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/sp-signing-certificate`;
    return secondary ? `${base}?role=secondary` : base;
  },
  /**
   * SP keypair promotion for one provider (#9799): `POST` atomically moves the staged secondary
   * signing/encryption certificate and encrypted private key into the primary slot and clears
   * the secondary slot.
   */
  ssoIdpSigningKeypairPromote(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/signing-keypair/promote`;
  },
  ssoIdpEncryptionKeypairPromote(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/encryption-keypair/promote`;
  },
  /**
   * Claim-mapping dry-run preview for one provider (#9241 OIDC, #9564 SAML): `POST` with sample
   * claims or sample SAML attributes plus an optional NameID; strictly read-only (no
   * user/role/configuration mutation).
   */
  ssoIdpClaimMappingPreview(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/claim-mapping/preview`;
  },
  /**
   * OIDC discovery auto-import / refresh for one provider (#9273, parent #8977).
   * {@code POST} fetches the stored provider's issuer discovery document SSRF-safely and
   * returns a field-level change summary.
   */
  ssoIdpDiscoveryRefresh(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/discovery/refresh`;
  },
  /**
   * Provider-scoped active SSO session inspection and emergency kill switch (#9911, parent
   * #8977): `GET` returns the live count + metadata-only summaries; `POST .../revoke-all`
   * revokes every active session for that provider (Admin + recent step-up MFA when enrolled).
   */
  ssoIdpSessions(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/sessions`;
  },
  ssoIdpSessionsRevokeAll(id: string) {
    return `${SERVICES_ROOT}/sso/idp-configs/${encodeURIComponent(id)}/sessions/revoke-all`;
  },
  /**
   * Signed-in user's own SSO account links (#8981, parent #8977 Track A).
   * {@code /services/sso/account-links} — self-service list/unlink only.
   */
  get SSO_ACCOUNT_LINKS() {
    return `${SERVICES_ROOT}/sso/account-links`;
  },
  ssoAccountLink(providerId: string, subject: string) {
    return `${SERVICES_ROOT}/sso/account-links/${encodeURIComponent(providerId)}?subject=${encodeURIComponent(subject)}`;
  },
  /**
   * Admin SCIM provisioning configuration (#9124, parent #8977).
   * {@code /services/scim/admin/config} — Admin only; token shown once, stored hashed.
   */
  get SCIM_ADMIN_CONFIG() {
    return `${SERVICES_ROOT}/scim/admin/config`;
  },
  /** Admin SCIM named bearer-token collection: create (POST) (#9124, #9366). */
  get SCIM_ADMIN_TOKENS() {
    return `${SERVICES_ROOT}/scim/admin/tokens`;
  },
  /**
   * Admin SCIM named bearer-token resource: DELETE revokes and PUT updates metadata without
   * rotating the secret (#9366, #9910).
   */
  scimAdminToken(tokenId: string) {
    return `${SERVICES_ROOT}/scim/admin/tokens/${encodeURIComponent(tokenId)}`;
  },
  /** Admin SCIM named bearer-token rotate: POST /scim/admin/tokens/{id}/rotate (#9910). */
  scimAdminTokenRotate(tokenId: string) {
    return `${SERVICES_ROOT}/scim/admin/tokens/${encodeURIComponent(tokenId)}/rotate`;
  },
  /** Admin SCIM deactivated-user registry list (#9660, parent #8977). */
  get SCIM_ADMIN_DEACTIVATED_USERS() {
    return `${SERVICES_ROOT}/scim/admin/deactivated-users`;
  },
  /** Admin SCIM deactivated-user clear/reactivate: DELETE .../{userName} (#9660). */
  scimAdminDeactivatedUser(userName: string) {
    return `${SERVICES_ROOT}/scim/admin/deactivated-users/${encodeURIComponent(userName)}`;
  },
  /** SCIM 2.0 provisioning base URL for identity-provider configuration (#9124). */
  get SCIM_BASE() {
    return `${SERVICES_ROOT}/scim/v2`;
  },
  /** Package Manager CXF JAX-RS endpoints (deployer PSPackageService, #8046 / #8052). */
  get PKGMGT_PACKAGES() {
    return `${SERVICES_ROOT}/pkgmgt/packages.json`;
  },
  get PKGMGT_REAPPLY_VISIBILITY() {
    return `${SERVICES_ROOT}/pkgmgt/reapplyVisibility.json`;
  },
  get PKGMGT_REAPPLY_CONFIGS() {
    return `${SERVICES_ROOT}/pkgmgt/reapplyConfigs.json`;
  },
  get PKGMGT_VALIDATION_RESULTS() {
    return `${SERVICES_ROOT}/pkgmgt/validationResults.json`;
  },
  get PKGMGT_CHECK_DEPENDENCIES() {
    return `${SERVICES_ROOT}/pkgmgt/checkPackageDependencies.json`;
  },
  get PKGMGT_UNINSTALL() {
    return `${SERVICES_ROOT}/pkgmgt/uninstallPackage.json`;
  },
  get PKGMGT_CONVERT_TO_SOURCE() {
    return `${SERVICES_ROOT}/pkgmgt/convertPackage.json`;
  },
  get PKGMGT_INSTALL_PACKAGE() {
    return `${SERVICES_ROOT}/pkgmgt/installPackage.json`;
  },
  get PKGMGT_PACKAGE_ELEMENTS() {
    return `${SERVICES_ROOT}/pkgmgt/packageElements.json`;
  },
  get PKGMGT_EXPORT_PACKAGE() {
    return `${SERVICES_ROOT}/pkgmgt/exportPackage`;
  },
  get PKGMGT_BUILDER_TYPES() {
    return `${SERVICES_ROOT}/pkgmgt/builderTypes.json`;
  },
  get PKGMGT_BUILDER_OBJECTS() {
    return `${SERVICES_ROOT}/pkgmgt/builderObjects.json`;
  },
  get PKGMGT_RESOLVE_BUILDER_DEPENDENCIES() {
    return `${SERVICES_ROOT}/pkgmgt/resolveBuilderDependencies.json`;
  },
  get PKGMGT_BUILD_PACKAGE() {
    return `${SERVICES_ROOT}/pkgmgt/buildPackage`;
  },
  get PKGMGT_PACKAGE_COMMUNITIES() {
    return `${SERVICES_ROOT}/pkgmgt/packageCommunities.json`;
  },
  get PKGMGT_COMMUNITY_PACKAGES() {
    return `${SERVICES_ROOT}/pkgmgt/communityPackages.json`;
  },
  get PKGMGT_UPDATE_PACKAGE_COMMUNITIES() {
    return `${SERVICES_ROOT}/pkgmgt/updatePackageCommunities.json`;
  },
  get PKGMGT_UPDATE_COMMUNITY_PACKAGES() {
    return `${SERVICES_ROOT}/pkgmgt/updateCommunityPackages.json`;
  },
  /** Workbench user folders (USER_FILE / PSHierarchyNode, CD-02). */
  userFoldersList(domain: string) {
    return `${SERVICES_ROOT}/user-folders/${encodeURIComponent(domain)}`;
  },
  userFoldersCreate(domain: string) {
    return `${SERVICES_ROOT}/user-folders/${encodeURIComponent(domain)}/folders`;
  },
  userFoldersFolder(domain: string, folderGuid: string) {
    return `${SERVICES_ROOT}/user-folders/${encodeURIComponent(domain)}/folders/${encodeURIComponent(folderGuid)}`;
  },
  userFoldersMoveItem(domain: string) {
    return `${SERVICES_ROOT}/user-folders/${encodeURIComponent(domain)}/items/move`;
  },
} as const;
