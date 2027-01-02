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
 * Client-side TypeScript types mirroring sitemanage server DTOs.
 *
 * <p>Align to live {@code PSPathItem}, {@code PSPagedItemList},
 * {@code PSFolderProperties}, {@code PSRenameFolderItem},
 * {@code PSMoveFolderItem}, {@code PSFolderPermission} per constitution II
 * (Evidence Over Invention). Do not invent fields; if a field is missing on
 * the server, add it via a sitemanage change with a service-contract test
 * (T052a) and threat-model note (T052b).</p>
 *
 * <p>Mirror of {@code specs/992-react-content-explorer/data-model.md}.</p>
 */

export type FolderAccessLevel = "ADMIN" | "WRITE" | "READ" | "VIEW";

export interface PSPathItem {
  id?: string;
  name: string;
  title?: string;
  path: string;
  /** Item type / category (e.g. "folder", "page", "asset"). */
  type?: string;
  /** CMS-side category discriminator; broader than {@link type}. */
  category?: string;
  leaf?: boolean;
  /** Hint flags for tree expansion; may be false on paginated children. */
  hasFolderChildren?: boolean;
  hasItemChildren?: boolean;
  hasSectionChildren?: boolean;
  accessLevel?: FolderAccessLevel;
  displayProperties?: Record<string, unknown>;
  folderPath?: string;
  folderPaths?: string[];
}

/**
 * Wire shape of the sitemanage `PSPagedItemList` response.
 *
 * <p>Mirrors {@code projects/sitemanage/src/main/java/com/percussion/share/data/PSPagedItemList.java}:
 * the server-side DTO has {@code @JsonRootName("PagedItemList")} and
 * fields {@code childrenCount} (Integer), {@code startIndex} (Integer),
 * {@code firstItemId} (String), {@code childrenInPage} (List<PSPathItem>).
 * The root wrapper key is {@code PagedItemList}.</p>
 *
 * <p>Use {@link paginatedFolder} in {@code pathApi.ts} to get a normalized
 * client-facing shape ({@code children}, {@code totalCount}, {@code startIndex})
 * — the pathApi unwraps this wire shape.</p>
 */
export interface PSPagedItemList {
  childrenCount?: number;
  startIndex?: number;
  firstItemId?: string;
  childrenInPage?: PSPathItem[];
}

/**
 * Client-facing paginated result returned by {@link paginatedFolder}.
 *
 * <p>This is a normalized shape (independent of the server wire format).
 * Per-page array is under {@code children}; total under {@code totalCount}.</p>
 */
export interface PSPagedResult {
  children: PSPathItem[];
  totalCount?: number;
  startIndex: number;
}

export interface PSFolderPermission {
  accessLevel: FolderAccessLevel;
  adminPrincipals?: PSPrincipal[];
  writePrincipals?: PSPrincipal[];
  readPrincipals?: PSPrincipal[];
  viewPrincipals?: PSPrincipal[];
}

export interface PSPrincipal {
  /** "USER" or "ROLE". */
  type: "USER" | "ROLE";
  name: string;
}

export interface PSFolderProperties {
  id: string;
  name: string;
  permission?: PSFolderPermission;
  acl?: unknown;
  communityId?: string;
  communityName?: string;
  locale?: string;
  /** Transient catalog name. Not what save persists (#5131). */
  displayFormatName?: string;
  /** Persisted {@code sys_displayformat} id. A name is not an id. */
  displayFormatId?: string;
  workflowId?: string;
  /**
   * Comma-separated publish site ids ({@code sys_allowed_sites}). Empty clears
   * the restriction so assets may publish to all sites (#5132).
   */
  allowedSites?: string;
}

export interface PSRenameFolderItem {
  path: string;
  newName: string;
}

/** Client request for {@code POST /rest/folders/rename/item}. */
export interface PSRenameItemRequest {
  itemPath?: string;
  path?: string;
  newName: string;
}

/** Client request for {@code POST /rest/folders/item/properties} (#4701). */
export interface PSItemPropertiesSaveRequest {
  itemPath: string;
  name: string;
  displayTitle?: string | null;
}

/** Response for item properties GET/POST (#4701). */
export interface PSExplorerItemProperties {
  itemPath?: string;
  name?: string;
  displayTitle?: string | null;
}

/**
 * Client request for {@code POST …/pathmanagement/path/moveItem}.
 *
 * <p>Server {@code PSMoveFolderItem} fields are {@code itemPath} +
 * {@code targetFolderPath} under a {@code MoveFolderItem} root (#3362).
 * {@code sourcePath} / {@code targetPath} are SPA aliases mapped at wrap
 * time (legacy PercPathService names). {@code copy} is a client-only
 * folderMutations router flag and is <strong>never</strong> posted —
 * {@code PSMoveFolderItem} has no copy field.</p>
 */
export interface PSMoveFolderItem {
  itemPath?: string;
  targetFolderPath?: string;
  /** SPA alias for {@link itemPath}. */
  sourcePath?: string;
  /** SPA alias for {@link targetFolderPath}. */
  targetPath?: string;
  /**
   * Client-only: folderMutations routes to {@code copyFolder} when true.
   * Not a server DTO field — do not serialize on moveItem.
   */
  copy?: boolean;
}

/**
 * ReducedAction enum (FR-010a, data-model.md). The intermediate hard-cut set
 * for the Finder / Desktop CE retirement; expanded (not redefined) by the
 * full P-Menu phase in US3.
 */
export enum ReducedAction {
  Open = "open",
  Preview = "preview",
  CreateFolder = "createFolder",
  Rename = "rename",
  Move = "move",
  Copy = "copy",
  Delete = "delete",
}

/** Selection payload returned from ContentBrowser to its host (US2). */
export interface SelectionItem {
  id: string;
  path: string;
  name?: string;
  type?: string;
  category?: string;
  /** Content-type ids the item is associated with; preview selector uses these. */
  contentTypeIds?: string[];
}

export interface SelectionResult {
  /** Single-select returns one-element array; multi-select returns full set. */
  items: SelectionItem[];
}

/**
 * Preview information for the currently-focused item in ContentBrowser.
 * Surface added per PR review on `specs/992-react-content-explorer/contracts/content-browser-host.md`.
 */
export interface PreviewInfo {
  item: SelectionItem;
  templateId: string;
  /** Server-rendered preview URL or rendered HTML — implementation-defined. */
  url: string;
}

// ---------- US7 P-Adv: clipboard / dependency / wizard DTO mirrors ----------
//
// All US7 types are derived from the existing sitemanage + rest DTOs
// already in scope (pathApi: pathmanagement; PSSearchCriteria;
// IPSWidgetAssetRelationshipService). Per constitution II (Evidence
// Over Invention) there are no invented fields — when a new server
// field is required, add it via a `rest` change with a
// service-contract test (T052a) and threat-model note (T052b).
//
// See `specs/992-react-content-explorer/research/relationship-rest-gaps.md`
// for the T074 spike result that drives the gap policy for the
// DependencyViewer + RelationshipsView rows.

/**
 * One clipboard entry. The clipboard is an in-memory store of the
 * items the explorer user has cut or copied; paste operations
 * resolve through the typed {@link ClipboardItem.kind}-switched
 * transport in {@code clipboardApi.ts}.
 */
export interface ClipboardItem {
  /** Stable item id (pathmanagement / itemmanagement id space). */
  id: string;
  /** Item path (e.g. {@code /Sites/Foo/Bar}). */
  path: string;
  /**
   * Item type discriminator (page / asset / generic item / folder).
   *
   * <p>{@code item} is a workflowed content item of a custom (non-stock)
   * content type — Rhythmyx upgrade rows that are neither a stock page,
   * nor a stock asset, nor a folder (#6581). Transport treats it like
   * page/asset (copy/item + move/item); the distinct kind keeps future
   * kind-switched UX (labels, icons, paste rules) honest.</p>
   */
  kind: "page" | "asset" | "item" | "folder";
  /** Display name (title for page/asset, name for folder). */
  name?: string;
  /** Permission snapshot from the source folder; surfaced for the
   *  paste-warning UX (FR-016 read-only without rights). */
  sourceAccessLevel?: FolderAccessLevel;
}

/**
 * The clipboard state. Empty by default; populated by the explorer's
 * cut / copy actions; cleared after a successful paste. The state
 * is intentionally local (not persisted across page reloads) so the
 * accidental re-paste after a session restore can't bypass an
 * explicit user action.
 */
export interface Clipboard {
  /** Operation mode — copy is non-destructive, cut moves the items. */
  operation: "copy" | "cut";
  /** The items in the clipboard (preserves source order). */
  items: ReadonlyArray<ClipboardItem>;
  /** Timestamp the clipboard was last mutated. */
  updatedAt: string;
}

/**
 * Wire body for `POST /Rhythmyx/rest/sitemanage/site/copy` — mirrors
 * {@code com.percussion.sitemanage.data.PSSiteCopyRequest}. The modern
 * SiteCopyWizard UIs this body and submits. The server clones all site
 * content, workflows, and templates; there are no workflow/template
 * narrowing options (#8706 — the former fields were never sent).
 */
export interface PSSiteCopyRequest {
  sourceSite?: string;
  targetSite?: string;
  targetFolder?: string;
  autoCleanup?: boolean;
}

/**
 * Client fields for {@code POST /rest/folders/copy/folder} (and
 * {@code /copy/item}) — mirrors {@code CopyFolderItemRequest}
 * ({@code itemPath} + {@code targetFolderPath}). SPA aliases match
 * {@link PSMoveFolderItem}. There is no {@code copy} property on the
 * move DTO (#3362).
 */
export interface PSCopyRequest {
  itemPath?: string;
  targetFolderPath?: string;
  sourcePath?: string;
  targetPath?: string;
}

/**
 * Result of one clipboard paste operation. Reports the per-item
 * outcome so the explorer shell can refresh the tree / list and
 * surface partial-failure messages.
 *
 * <p>{@link status} carries the HTTP status from the failed REST call
 * when available (e.g. {@code 409} for a concurrent-rename/move
 * conflict). The presence of {@code status} lets the consumer
 * distinguish recoverable conflicts (409) from generic failures
 * (500 / network) without parsing {@link message}.</p>
 */
export interface ClipboardPasteResultItem {
  item: ClipboardItem;
  /** True when the underlying REST call returned 2xx. */
  ok: boolean;
  /** Error message from the failed REST call, present when {@link ok} is false. */
  message?: string;
  /** HTTP status from the failed REST call (e.g. 409 = conflict). Absent when the error is not an HTTP failure (network, transport). */
  status?: number;
}

export interface ClipboardPasteSummary {
  operation: "copy" | "cut" | "link";
  results: ClipboardPasteResultItem[];
}

export type RelationshipDimension =
  | "outgoing"
  | "incoming"
  | "aa"
  | "taxonomy"
  | "local"
  | "reverse";

export interface RelationshipSummary {
  dimension: RelationshipDimension;
  count: number;
  label?: string;
  unknown?: boolean;
}

export interface NodeRelationshipSummary {
  nodeId: string;
  nodePath?: string;
  dimensions: RelationshipSummary[];
  /**
   * True when this summary was assembled client-side from item
   * metadata only (the full server-side graph query is gated). The
   * UI uses this to label the panel "Client-side preview".
   * See `specs/992-react-content-explorer/research/relationship-rest-gaps.md`.
   */
  clientSideOnly: boolean;
}
// ---------- US5 P-Search: searchmanagement REST DTO mirrors ----------
//
// Mirrors `projects/sitemanage/src/main/java/com/percussion/searchmanagement/data/*`
// (PSSearchCriteria, PSPagedItemPropertiesList, PSItemProperties). Align to
// live DTOs per constitution II (Evidence Over Invention). Do not invent
// fields; if a field is missing on the server, add it via a sitemanage
// change with a service-contract test (T052a) and threat-model note (T052b).
//
// Wire contract: the sitemanage DTOs above and the live provider
// `PSSearchRestService` at
// `/Rhythmyx/services/searchmanagement/search/get/extendedresults` (typed
// client: `WebUI/src/main/ts/api/contentExplorer/searchApi.ts`).

/**
 * Wire body for `POST /searchmanagement/search/get/extendedresults`.
 *
 * <p>Mirrors {@code com.percussion.searchmanagement.data.PSSearchCriteria}.
 * The wire is wrapped under `SearchCriteria` (the DTO's
 * {@code @XmlRootElement(name = "SearchCriteria")} triggers Jackson's
 * root-name wrapping); the helper {@code searchExtended} wraps the
 * envelope after {@code normalizeSearchCriteria}.</p>
 *
 * <p><strong>Required for a successful free-text search:</strong>
 * {@code formatId} (classic system list format {@code 9} when omitted —
 * enforced by {@code normalizeSearchCriteria} / server {@code sanitizeCriteria};
 * missing value was HTTP 400 GH-2950). {@code startIndex} is 1-based.</p>
 */
export interface PSSearchCriteria {
  query?: string;
  searchType?: string;
  startIndex?: number;
  maxResults?: number;
  sortColumn?: string;
  sortOrder?: string;
  /**
   * Display format id. Required by {@code PSSearchService.searchForIds}.
   * Prefer omitting and letting {@code searchExtended} default to 9, or set
   * explicitly when a finder display format is known.
   */
  formatId?: number;
  /** Per-field constraint map; matches `PSSearchCriteria.searchFields`. */
  searchFields?: Record<string, string>;
  folderPath?: string;
  /**
   * Optional inclusive lower bound (ISO `yyyy-MM-dd`) for `sys_contentcreateddate`
   * (#9917). Server maps typed ranges to Lucene range criteria.
   */
  createdFrom?: string;
  /** Optional inclusive upper bound (ISO `yyyy-MM-dd`) for `sys_contentcreateddate`. */
  createdTo?: string;
  /**
   * Optional inclusive lower bound (ISO `yyyy-MM-dd`) for `sys_contentlastmodifieddate`.
   */
  modifiedFrom?: string;
  /** Optional inclusive upper bound (ISO `yyyy-MM-dd`) for `sys_contentlastmodifieddate`. */
  modifiedTo?: string;
  /**
   * Client-only hint — not present on the Java DTO. Stripped by
   * {@code normalizeSearchCriteria} before POST (do not send on the wire).
   */
  caseSensitive?: boolean;
}

/**
 * Per-result row from {@code PSPagedItemPropertiesList}. Mirrors
 * {@code com.percussion.share.data.PSItemProperties}.
 */
export interface PSItemProperties {
  /** Item id (pathmanagement / itemmanagement id space). */
  id?: string;
  /** Display title, typically the workflow title field. */
  title?: string;
  name?: string;
  /** Folder path of the item (e.g. {@code /Sites/Foo/Bar}). */
  folderPath?: string;
  /** Item type discriminator (page / asset / folder). */
  type?: string;
  /** Display-format column values keyed by column id. */
  displayProperties?: Record<string, unknown>;
  /** Workflow / state hints surfaced for the list view. */
  workflowState?: string;
  /** Last modified timestamp (ISO 8601 string per server). */
  lastModified?: string;
  /** Locale of the result. */
  locale?: string;
}

/**
 * Wire shape of {@code PSPagedItemPropertiesList} — list wrapper with
 * paged metadata. The server carries
 * {@code @JsonRootName(value = "PagedItemPropertiesList")} (verified
 * against the live CMS on 2026-07-20) and the array of results is
 * under {@code childrenInPage}.
 */
export interface PSPagedItemPropertiesList {
  childrenCount?: number;
  startIndex?: number;
  /** Per-page rows. */
  childrenInPage?: PSItemProperties[];
}

/** Wire envelope for the {@code /search/get/extendedresults} response. */
export interface PSPagedItemPropertiesListEnvelope {
  PagedItemPropertiesList?: PSPagedItemPropertiesList;
}

/**
 * Client-facing search result set (normalized across wire envelopes).
 * Used by the {@code SearchPanel} component and any downstream
 * explorer open / reveal flows.
 */
export interface PSSearchResults {
  children: PSItemProperties[];
  totalCount?: number;
  startIndex: number;
}

// ---------- US3 P-Menu: action-menu REST DTO mirrors ----------
//
// Mirrors `rest/src/main/java/com/percussion/rest/actions/*`. Align to live
// DTOs (`ActionMenu`, `ActionMenuList`, `ActionMenuParameter`,
// `ActionMenuProperty`, `ActionMenuVisibilityContext`,
// `ActionMenuModeUIContext`, `AllowedContentTypeMenusRequest`,
// `AllowedWorkflowTransitionsRequest`) per constitution II
// (Evidence Over Invention). Do not invent fields; if a field is missing
// on the server, add it via a rest change with a service-contract test
// (T052a) and threat-model note (T052b).
//
// See `specs/992-react-content-explorer/contracts/action-menu-api.md` for the
// surface contract and current REST gaps (US3 maturity notes).

/**
 * Mirrors {@code PSAction.TYPE_*} constants on the server:
 * {@code TYPE_MENU}, {@code TYPE_CONTEXTMENU}, {@code TYPE_MENUITEM},
 * {@code DYNAMICMENU}.
 */
export type ActionMenuType = "MENU" | "CONTEXTMENU" | "MENUITEM" | "DYNAMICMENU";

export interface ActionMenuParameter {
  name?: string;
  value?: string;
  description?: string;
}

export interface ActionMenuProperty {
  actionId: number;
  name?: string;
  value?: string;
  description?: string;
}

export interface ActionMenuVisibilityContext {
  // Field shape per server DTO; the typed mapper + Vitest tests pin
  // the until-then-permissive surface until the SPEC exposes the
  // field set explicitly.
  [key: string]: unknown;
}

export interface ActionMenuModeUIContext {
  [key: string]: unknown;
}

/**
 * Server children envelope. Root list responses wrap under
 * {@code ActionMenuList}; nested {@code ActionMenu.children} often arrives
 * as a raw JSON array because {@code ActionMenuList extends ArrayList}.
 * Accept both (see {@code unwrapActionMenuChildren}).
 */
export interface ActionMenuListEnvelope {
  ActionMenuList?: ActionMenu[];
  ActionMenu?: ActionMenu[];
}

/**
 * Mirrors {@code com.percussion.rest.actions.ActionMenu}. See the
 * {@code @Schema} / Javadoc on the server DTO for per-field meaning;
 * fields with non-nullable semantics on the server
 * ({@code name}) are required here.
 */
export interface ActionMenu {
  id: number;
  guid?: { raw?: string };
  name: string;
  label?: string;
  description?: string;
  /** Action URL relative to document base for the page hosting the menu. */
  url?: string;
  sortRank: number;
  menuType: ActionMenuType;
  /** Marker for client-handled vs server-handled actions. */
  handler?: string;
  /**
   * Parent {@link ActionMenu.id} from {@code RXMENUACTIONRELATION} when the
   * wire is a flat catalog (#3379). {@code 0} / omitted means a root.
   */
  parentId?: number;
  /**
   * Cascading children. Wire may be a raw array (Jackson ArrayList field)
   * or an {@link ActionMenuListEnvelope} object.
   */
  children?: ActionMenuListEnvelope | ActionMenu[];
  parameters?: ActionMenuParameter[] | ActionMenuParameter;
  visibilityContexts?:
    | ActionMenuVisibilityContext[]
    | ActionMenuVisibilityContext;
  uiContexts?: ActionMenuModeUIContext[] | ActionMenuModeUIContext;
  properties?: ActionMenuProperty[] | ActionMenuProperty;
}

/**
 * Wire body for {@code POST /actions/find/types}. Mirrors
 * {@code AllowedContentTypeMenusRequest}. Live posts wrap this under
 * {@code AllowedContentTypeMenusRequest} for UNWRAP_ROOT_VALUE (#3855).
 */
export interface AllowedContentTypeMenusRequest {
  contentIds: number[];
}

/**
 * Client-facing flattened menu model used by {@code ContextMenu} /
 * {@code ActionToolbar} (US3 T053 / T054). Decoupled from the wire
 * shape so the UI does not depend on server naming and so unit tests
 * can build menus without mocking the REST envelope.
 */
export interface MenuAction {
  /** Stable identifier (server `name`); used as the React `key`. */
  name: string;
  /** Display label (server `label`); falls back to `name` if absent. */
  label: string;
  description?: string;
  url?: string;
  handler?: string;
  sortRank: number;
  menuType: ActionMenuType;
  /** Server action id (used to nest flat catalogs via {@code parentId}). */
  id?: number;
  /** Parent server action id when the catalog arrived flat (#3379). */
  parentId?: number;
  /**
   * Parent menu name stamped by the toolbar/context menu when a child is
   * invoked. Distinguishes the same template under Preview vs Active Assembly.
   */
  parentName?: string;
  parameters?: ActionMenuParameter[];
  /**
   * Server action properties carried from the wire (#6517). Includes
   * {@code SupportsMultiSelect} ({@code PSAction.PROP_MUTLI_SELECT}),
   * which decides whether the action survives multi-row checks.
   */
  properties?: ActionMenuProperty[];
  /** Empty unless the parent has cascading children. */
  children?: MenuAction[];
  /**
   * Workbench visibility contexts carried from the wire (#6517). The
   * shell evaluates these client-side via
   * {@code menuVisibility#isMenuVisibleByVisibilityContexts} so
   * Workbench rules shape the React menus the way they shaped DCE.
   */
  visibilityContexts?: ActionMenuVisibilityContext[];
  /**
   * Workbench per-mode UI contexts carried from the wire (#6517).
   * Documented but not enforced client-side: the client cannot resolve
   * Workbench mode ids (server gap, see operator docs).
   */
  uiContexts?: ActionMenuModeUIContext[];
  /**
   * Workflow child only: server says this trigger requires a non-blank comment
   * before {@code transitionWithComments} (#4723).
   */
  commentRequired?: boolean;
}
