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
 * Pure routing helpers for non-page Rhythmyx items and non-page templates
 * (spec 998 FR-011 / T021, issue #8970).
 *
 * <p>Three React editors split the work: the Content Editor form host
 * ({@code EditorHost.tsx}), the Active Assembly preview/slot host
 * ({@code AssemblyHost.tsx}), and the Design template source editor
 * ({@code TemplateSourceEditor.tsx}). This module owns the class decisions
 * they share so a generic Rhythmyx item (non-{@code percPage}, non-asset) or
 * a non-page template (Velocity / snippet / binary) never falls into a
 * CM1-only page/asset assumption or a legacy host.</p>
 *
 * <p>Content item classes mirror the Explorer selection algorithm
 * ({@code contentExplorer/selection.ts}): stock pages keep `page`, assets
 * keep `asset`, customer / FastForward-extra types are `generic` Rhythmyx
 * items, and folders are never opened in an editor host.</p>
 */

import { isExplorerPageType } from "./pageTemplates";

/** Content item class used to pick host chrome and endpoint affinity. */
export type ContentItemClass =
  | "page"
  | "asset"
  | "generic"
  | "folder"
  | "unknown";

/** Requested content action; decides which React host serves the item. */
export type ContentItemIntent = "edit" | "assembly" | "preview";

/** React host for a content item ({@code none} closes the dead end). */
export type ContentItemHost = "editor" | "assembly" | "none";

/** Template class used to pick the Design template editor affordances. */
export type TemplateClass =
  | "page"
  | "global"
  | "snippet"
  | "binary"
  | "database"
  | "velocity"
  | "unknown";

/** React host for a template edit. */
export type TemplateHost = "page-layout" | "source-editor" | "none";

export interface ContentItemRouteInput {
  contentType?: string | null;
  path?: string | null;
  category?: string | null;
}

export interface TemplateRoutingDetail {
  outputFormat?: string | null;
  assembler?: string | null;
}

function foldType(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(/[\s_-]/g, "")
    .toLowerCase();
}

/** Normalize a logical CMS item path for prefix comparison. */
function logicalPath(raw: string | null | undefined): string {
  return String(raw ?? "").trim().toLowerCase();
}

const FOLDER_TYPE_NAMES: ReadonlySet<string> = new Set([
  "folder",
  "fsfolder",
  "site",
  "sectionfolder",
  "externalsectionfolder",
  "system",
]);

/**
 * Stock / FastForward asset types. Kept in sync with
 * {@code contentExplorer/selection.ts} and the editor publish-kind tables.
 */
export const ASSET_TYPE_NAMES: ReadonlySet<string> = new Set([
  "asset",
  "percasset",
  "percrichtext",
  "percfile",
  "percimage",
  "percflash",
  "percform",
  "perccalendar",
  "percperson",
  "percnavimage",
  "percsimpletext",
  "percfileasset",
  "percimageasset",
  "rffimage",
  "rfffile",
  "rffnavimage",
]);

/** CM1 / FastForward page family (types that are neither assets nor custom items). */
export const PAGE_TYPE_NAMES: ReadonlySet<string> = new Set([
  "percpage",
  "page",
  "percblogpost",
  "percevent",
  "percbrief",
  "percpressrelease",
  "percgenericpage",
  "percnavon",
  "perclandingpage",
  "rffhome",
  "rffevent",
  "rffgeneric",
  "rffgenericword",
  "rffbrief",
  "rffcalendar",
  "rffcontacts",
  "rffpressrelease",
  "rffexternallink",
  "rffautoindex",
]);

const TEMPLATE_TYPE_NAMES: ReadonlySet<string> = new Set([
  "systemplate",
  "template",
  "perctemplate",
]);

/** True when the content type names a design template, not a workflowed item. */
export function isTemplateContentType(
  contentType: string | null | undefined,
): boolean {
  const token = foldType(contentType);
  return token.length > 0 && TEMPLATE_TYPE_NAMES.has(token);
}

/**
 * Classify a content item from its content type, logical path, and optional
 * Explorer category. Folders never route to an editor host.
 */
export function classifyContentItem(
  input: ContentItemRouteInput | null | undefined,
): ContentItemClass {
  const type = foldType(input?.contentType);
  const category = foldType(input?.category);
  const path = logicalPath(input?.path);

  if (FOLDER_TYPE_NAMES.has(type) || FOLDER_TYPE_NAMES.has(category)) {
    return "folder";
  }
  if (!type && !path) {
    return "unknown";
  }
  if (path === "/assets" || path.startsWith("/assets/")) {
    return "asset";
  }
  if (type && (type.includes("asset") || ASSET_TYPE_NAMES.has(type))) {
    return "asset";
  }
  if (category === "page" || category === "landingpage") {
    return "page";
  }
  if (path === "/sites" || path.startsWith("/sites/")) {
    return "page";
  }
  if (!type) {
    return "unknown";
  }
  if (isTemplateContentType(input?.contentType)) {
    return "generic";
  }
  if (
    isExplorerPageType(input?.contentType) ||
    PAGE_TYPE_NAMES.has(type) ||
    type.includes("page") ||
    type.includes("landing")
  ) {
    return "page";
  }
  return "generic";
}

/**
 * Pick the React host for a content item. Templates are not workflowed
 * items and route to the Design template source editor elsewhere; folders
 * stay in Explorer browse. Every other workflowed item — page, asset, or
 * generic Rhythmyx item — is a first-class form/assembly host item.
 */
export function resolveContentItemHost(
  input: ContentItemRouteInput | null | undefined,
  intent: ContentItemIntent = "edit",
): ContentItemHost {
  const itemClass = classifyContentItem(input);
  if (itemClass === "folder" || itemClass === "unknown") {
    return "none";
  }
  if (isTemplateContentType(input?.contentType)) {
    return "none";
  }
  return intent === "assembly" ? "assembly" : "editor";
}

/** Short assembler id (segment after the last slash), or null. */
export function assemblerShortId(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return null;
  }
  const tail = trimmed.split("/").pop()?.trim() ?? "";
  return tail || null;
}

/** True when the template uses the Velocity assembler. */
export function isVelocityTemplate(
  detail: TemplateRoutingDetail | null | undefined,
): boolean {
  return assemblerShortId(detail?.assembler) === "velocityAssembler";
}

/** True when the template produces binary output (assembler or format). */
export function isBinaryTemplate(
  detail: TemplateRoutingDetail | null | undefined,
): boolean {
  const format = foldType(detail?.outputFormat);
  if (format === "binary") {
    return true;
  }
  return assemblerShortId(detail?.assembler) === "binaryAssembler";
}

/**
 * Classify an assembly template for Design editing. The output format is
 * authoritative when present; Velocity / Binary assemblers classify a
 * format-less template so operators still see its class.
 */
export function classifyTemplate(
  detail: TemplateRoutingDetail | null | undefined,
): TemplateClass {
  const format = foldType(detail?.outputFormat);
  if (format === "page") {
    return "page";
  }
  if (format === "global") {
    return "global";
  }
  if (format === "snippet") {
    return "snippet";
  }
  if (format === "binary") {
    return "binary";
  }
  if (format === "database") {
    return "database";
  }
  if (isVelocityTemplate(detail)) {
    return "velocity";
  }
  if (assemblerShortId(detail?.assembler) === "binaryAssembler") {
    return "binary";
  }
  return "unknown";
}

/**
 * Route a template edit to the host that can edit it: page / global
 * templates belong to the visual page-template layout editor, while
 * non-page templates (Velocity, snippet, binary, database) open in the
 * Design template source editor.
 */
export function resolveTemplateHost(
  detail: TemplateRoutingDetail | null | undefined,
): TemplateHost {
  const kind = classifyTemplate(detail);
  if (kind === "page" || kind === "global") {
    return "page-layout";
  }
  if (kind === "snippet" || kind === "binary" || kind === "database" || kind === "velocity") {
    return "source-editor";
  }
  return "source-editor";
}
