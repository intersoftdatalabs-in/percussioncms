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

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { resolveContentTypeObjectGuid } from "../api/displayFormatGuid";
import {
  addLocalContentTypeField,
  asContentTypeText,
  createContentTypeFieldSet,
  deleteContentTypeFieldSet,
  CONTENT_TYPE_ICON_FROM_FILE_FIELD,
  CONTENT_TYPE_ICON_NONE,
  CONTENT_TYPE_ICON_SPECIFIED,
  deleteContentType,
  deleteLocalContentTypeField,
  detachSharedContentTypeField,
  getContentTypeAllowedTemplates,
  getContentTypeDetail,
  getContentTypeIcon,
  getContentTypeItemExits,
  getContentTypeSearchIndexing,
  getFieldControlProperties,
  isContentTypeIconNone,
  isContentTypeRenameReady,
  lockContentType,
  normalizeContentTypeIconSource,
  renameContentTypeFieldSet,
  normalizeContentTypeName,
  renameContentType,
  replaceContentTypeAllowedTemplates,
  replaceContentTypeItemExits,
  replaceFieldControlProperties,
  contentTypeIconPutBody,
  setContentTypeAllowedWorkflows,
  setContentTypeEnabled,
  setContentTypeHideFromMenu,
  setContentTypeIcon,
  setContentTypeSearchIndexing,
  unlockContentType,
  updateContentTypeDetail,
  updateContentTypeFieldSet,
  uploadContentTypeIcon,
  unwrapContentTypeIcon,
  type ContentTypeIconSource,
  type ContentTypeUpdateBody,
} from "../api/developer/contentTypesApi";
import {
  downloadXmlFile,
  exportContentType,
} from "../api/developer/contentTypeImportExport";
import {
  cloneContentTypeItemExits,
  contentTypeItemExitsEqual,
  emptyContentTypeItemExits,
  itemExitListsEqual,
} from "../api/developer/contentTypeItemExits";
import { ContentTypeItemExitsSection } from "./ContentTypeItemExitsSection";
import {
  normalizeContentTypeDesignGaps,
  normalizeContentTypeFieldSets,
  normalizeContentTypeFields,
  normalizeContentTypeStringList,
  normalizeNamedObjectRefs,
} from "../api/developer/contentTypeLists";
import type {
  ContentTypeChoiceCatalog,
  ContentTypeControlProperty,
  ContentTypeDetail,
  ContentTypeFieldSetDetail,
  ContentTypeFieldSummary,
  ContentTypeIcon,
  ContentTypeItemExits,
  NamedObjectRef,
} from "../api/developer/types";
import {
  choiceCatalogPayloadError,
  choiceCatalogsEqual,
  cloneChoiceCatalog,
  toChoiceCatalogPayload,
} from "../api/developer/contentTypeChoiceCatalog";
import {
  cloneControlProperties,
  controlPropertiesEqual,
  toControlPropertyPayload,
} from "./contentTypeControlProperties";
import { ContentTypeFieldChoicesSection } from "./ContentTypeFieldChoicesSection";
import {
  buildAllowedWorkflowsReplaceBody,
  cloneNamedObjectRefs,
  namedObjectRefsEqual,
  stageWorkflowRef,
  toNamedObjectRefPayload,
  withDefaultWorkflowFlags,
} from "./contentTypeWorkflows";
import {
  designGapCode,
  designGapKey,
  formatDesignGap,
  type DesignGapWire,
} from "../api/developer/designGaps";
import { ObjectAclSection } from "./ObjectAclSection";
import { ContentTypeIncludeFieldSection } from "./ContentTypeIncludeFieldSection";
import {
  ContentTypeFieldRulesSection,
  type ContentTypeFieldRulesHandle,
} from "./ContentTypeFieldRulesSection";
import { extractRestErrorMessage, isApiError } from "../api/client";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperLockToolbar,
  fillLockTemplate,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import {
  WorkflowAssociationDialog,
} from "./WorkflowAssociationDialog";
import {
  contentTypeDescriptionWrite,
  savedContentTypeDescription,
  storedContentTypeDescription,
} from "./contentTypeDescription";
import { CT_DESC_MSG } from "./contentTypeDescriptionMessages";
import {
  contentTypeLabelWrite,
  savedContentTypeLabel,
  shownContentTypeLabel,
} from "./contentTypeLabel";
import { CT_LABEL_MSG } from "./contentTypeLabelMessages";
import {
  canSaveContentTypeDescriptionEdit,
  canSaveContentTypeLabelEdit,
} from "./contentTypeDetailSaveGuards";
import {
  contentTypeFieldRequiredWrite,
  contentTypeWithFieldRequired,
  localContentTypeFields,
  savedContentTypeFieldRequired,
} from "./contentTypeFieldRequired";
import { CT_FIELD_REQUIRED_MSG } from "./contentTypeFieldRequiredMessages";
import {
  contentTypeFieldSearchableWrite,
  contentTypeSearchableFields,
  contentTypeWithFieldSearchable,
  savedContentTypeFieldSearchable,
} from "./contentTypeFieldSearchable";
import { CT_FIELD_SEARCHABLE_MSG } from "./contentTypeFieldSearchableMessages";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  catalogColors,
  detailSectionGroup,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import {
  DeveloperObjectEditor,
  type DeveloperObjectTab,
} from "./DeveloperObjectEditor";


const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const smallBtnStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "4px 8px",
  cursor: "pointer",
};

export type FieldDraft = {
  name: string;
  fieldSet: string;
  searchable: boolean;
  required: boolean;
  label: string;
  local: boolean;
  storageSize: string;
  defaultValue: string;
  mimeTypeMode: string;
  mimeTypeValue: string;
  mnemonic: string;
  errorLabel: string;
  showInSummary: boolean;
  showInPreview: boolean;
  showClearBinary: boolean;
  includeInMultiFieldQuery: boolean;
  visibleToGlobalQuery: boolean;
  enableTransformation: boolean;
  tokenizeSearchContent: boolean;
  userCustomizable: boolean;
};

function fieldKey(f: ContentTypeFieldSummary): string {
  return `${f.fieldSet || "parent"}:${f.name || ""}`;
}

function toDrafts(fields: unknown): Record<string, FieldDraft> {
  const out: Record<string, FieldDraft> = {};
  for (const f of normalizeContentTypeFields(fields)) {
    if (!f.name) continue;
    // visibleToGlobalQuery is the explicit alias of includeInMultiFieldQuery (#8348); older
    // payloads may carry only one of the two names.
    const ftsVisible = f.visibleToGlobalQuery ?? f.includeInMultiFieldQuery;
    out[fieldKey(f)] = {
      name: f.name,
      fieldSet: f.fieldSet || "",
      searchable: !!f.searchable,
      required: !!f.required,
      label: f.label || "",
      local: (f.fieldType || "").toLowerCase() === "local",
      storageSize: f.storageSize || "",
      defaultValue: f.defaultValue || "",
      mimeTypeMode: f.mimeTypeMode || "default",
      mimeTypeValue: f.mimeTypeValue || "",
      mnemonic: f.mnemonic || "",
      errorLabel: f.errorLabel || "",
      showInSummary: !!f.showInSummary,
      showInPreview: !!f.showInPreview,
      showClearBinary: !!f.showClearBinary,
      includeInMultiFieldQuery: !!ftsVisible,
      visibleToGlobalQuery: !!ftsVisible,
      enableTransformation: !!f.enableTransformation,
      tokenizeSearchContent: !!f.tokenizeSearchContent,
      userCustomizable: !!f.userCustomizable,
    };
  }
  return out;
}

function contentTypeFields(detail: ContentTypeDetail | null | undefined): ContentTypeFieldSummary[] {
  return normalizeContentTypeFields(detail?.fields);
}

export type ContentTypeFieldPatch = {
  name: string;
  fieldSet?: string;
  searchable?: boolean;
  required?: boolean;
  label?: string;
  sequence?: number;
  storageSize?: string;
  defaultValue?: string;
  mimeTypeMode?: string;
  mimeTypeValue?: string;
  mnemonic?: string;
  errorLabel?: string;
  showInSummary?: boolean;
  showInPreview?: boolean;
  showClearBinary?: boolean;
  includeInMultiFieldQuery?: boolean;
  visibleToGlobalQuery?: boolean;
  enableTransformation?: boolean;
  tokenizeSearchContent?: boolean;
  userCustomizable?: boolean;
};

function findInitialFieldDraft(
  initialDrafts: Record<string, FieldDraft>,
  name: string,
): FieldDraft | undefined {
  return Object.values(initialDrafts).find((i) => i.name === name);
}

function isFieldDraftPatchNeeded(
  draft: FieldDraft,
  initial: FieldDraft | undefined,
): boolean {
  if (!initial) {
    return true;
  }
  return (
    initial.searchable !== draft.searchable ||
    initial.required !== draft.required ||
    initial.includeInMultiFieldQuery !== draft.includeInMultiFieldQuery ||
    initial.visibleToGlobalQuery !== draft.visibleToGlobalQuery ||
    initial.enableTransformation !== draft.enableTransformation ||
    initial.tokenizeSearchContent !== draft.tokenizeSearchContent ||
    initial.userCustomizable !== draft.userCustomizable ||
    (draft.local &&
      (initial.label !== draft.label ||
        initial.defaultValue !== draft.defaultValue ||
        initial.mimeTypeMode !== draft.mimeTypeMode ||
        initial.mimeTypeValue !== draft.mimeTypeValue ||
        initial.mnemonic !== draft.mnemonic ||
        initial.errorLabel !== draft.errorLabel ||
        initial.showInSummary !== draft.showInSummary ||
        initial.showInPreview !== draft.showInPreview ||
        initial.showClearBinary !== draft.showClearBinary))
  );
}

function applySharedFieldPatchFlags(
  patch: ContentTypeFieldPatch,
  draft: FieldDraft,
  initial: FieldDraft | undefined,
): void {
  if (!initial || initial.includeInMultiFieldQuery !== draft.includeInMultiFieldQuery) {
    patch.includeInMultiFieldQuery = draft.includeInMultiFieldQuery;
  }
  if (!initial || initial.visibleToGlobalQuery !== draft.visibleToGlobalQuery) {
    patch.visibleToGlobalQuery = draft.visibleToGlobalQuery;
  }
  if (!initial || initial.enableTransformation !== draft.enableTransformation) {
    patch.enableTransformation = draft.enableTransformation;
  }
  if (!initial || initial.tokenizeSearchContent !== draft.tokenizeSearchContent) {
    patch.tokenizeSearchContent = draft.tokenizeSearchContent;
  }
  if (!initial || initial.userCustomizable !== draft.userCustomizable) {
    patch.userCustomizable = draft.userCustomizable;
  }
}

function applyLocalFieldTextPatch(
  patch: ContentTypeFieldPatch,
  draft: FieldDraft,
  initial: FieldDraft,
): void {
  if (initial.label !== draft.label) {
    patch.label = draft.label.trim();
  }
  if (initial.defaultValue !== draft.defaultValue) {
    patch.defaultValue = draft.defaultValue;
  }
  if (
    initial.mimeTypeMode !== draft.mimeTypeMode ||
    initial.mimeTypeValue !== draft.mimeTypeValue
  ) {
    patch.mimeTypeMode = draft.mimeTypeMode;
    patch.mimeTypeValue = draft.mimeTypeValue;
  }
  if (initial.mnemonic !== draft.mnemonic) {
    patch.mnemonic = draft.mnemonic;
  }
  if (initial.errorLabel !== draft.errorLabel) {
    patch.errorLabel = draft.errorLabel;
  }
}

function applyLocalFieldVisibilityPatch(
  patch: ContentTypeFieldPatch,
  draft: FieldDraft,
  initial: FieldDraft,
): void {
  if (initial.showInSummary !== draft.showInSummary) {
    patch.showInSummary = draft.showInSummary;
  }
  if (initial.showInPreview !== draft.showInPreview) {
    patch.showInPreview = draft.showInPreview;
  }
  if (initial.showClearBinary !== draft.showClearBinary) {
    patch.showClearBinary = draft.showClearBinary;
  }
}

export function toContentTypeFieldPatch(
  draft: FieldDraft,
  initial: FieldDraft | undefined,
): ContentTypeFieldPatch {
  const patch: ContentTypeFieldPatch = {
    name: draft.name,
    searchable: draft.searchable,
    required: draft.required,
  };
  if (draft.fieldSet) {
    patch.fieldSet = draft.fieldSet;
  }
  applySharedFieldPatchFlags(patch, draft, initial);
  if (draft.local && initial) {
    applyLocalFieldTextPatch(patch, draft, initial);
    applyLocalFieldVisibilityPatch(patch, draft, initial);
  }
  return patch;
}

function buildBaseContentTypeFieldPatches(
  fieldDrafts: Record<string, FieldDraft>,
  initialDrafts: Record<string, FieldDraft>,
): ContentTypeFieldPatch[] {
  const patches: ContentTypeFieldPatch[] = [];
  for (const draft of Object.values(fieldDrafts)) {
    const initial = findInitialFieldDraft(initialDrafts, draft.name);
    if (!isFieldDraftPatchNeeded(draft, initial)) {
      continue;
    }
    patches.push(toContentTypeFieldPatch(draft, initial));
  }
  return patches;
}

function fieldPatchOrderKey(set: string | undefined, name: string): string {
  return `${set || ""}:${name}`;
}

function applyParentFieldOrderSequences(
  patches: ContentTypeFieldPatch[],
  byKey: Map<string, ContentTypeFieldPatch>,
  fieldOrder: string[],
): void {
  fieldOrder.forEach((name, index) => {
    const key = fieldPatchOrderKey(undefined, name);
    const existing = byKey.get(key);
    if (existing && !existing.fieldSet) {
      existing.sequence = index;
      return;
    }
    const patch: ContentTypeFieldPatch = { name, sequence: index };
    patches.push(patch);
    byKey.set(key, patch);
  });
}

function applyChildFieldOrderSequences(
  patches: ContentTypeFieldPatch[],
  byKey: Map<string, ContentTypeFieldPatch>,
  childFieldOrders: Record<string, string[]>,
): void {
  Object.entries(childFieldOrders).forEach(([setName, names]) => {
    names.forEach((name, index) => {
      const key = fieldPatchOrderKey(setName, name);
      const existing = byKey.get(key);
      if (existing) {
        existing.sequence = index;
        existing.fieldSet = setName;
        return;
      }
      const patch: ContentTypeFieldPatch = { name, fieldSet: setName, sequence: index };
      patches.push(patch);
      byKey.set(key, patch);
    });
  });
}

function applyContentTypeFieldOrderSequences(
  patches: ContentTypeFieldPatch[],
  fieldOrder: string[],
  childFieldOrders: Record<string, string[]>,
): void {
  const byKey = new Map<string, ContentTypeFieldPatch>(
    patches.map((p): [string, ContentTypeFieldPatch] => [fieldPatchOrderKey(p.fieldSet, p.name), p]),
  );
  applyParentFieldOrderSequences(patches, byKey, fieldOrder);
  applyChildFieldOrderSequences(patches, byKey, childFieldOrders);
}

function contentTypeItemExitsSaveFlags(
  current: ContentTypeItemExits,
  saved: ContentTypeItemExits,
): { includePipeExits: boolean; includeMaxErrors: boolean } {
  return {
    includePipeExits:
      !itemExitListsEqual(current.preExits, saved.preExits) ||
      !itemExitListsEqual(current.postExits, saved.postExits),
    includeMaxErrors:
      (current.maxErrorsToStopValidation ?? null) !==
      (saved.maxErrorsToStopValidation ?? null),
  };
}

function parentFieldOrder(fields: ContentTypeFieldSummary[]): string[] {
  const names: string[] = [];
  for (const f of fields) {
    if (f.name && !f.fieldSet) {
      names.push(f.name);
    }
  }
  return names;
}

function orderedFieldRows(
  fields: ContentTypeFieldSummary[],
  order: string[],
  childOrders?: Record<string, string[]>,
): ContentTypeFieldSummary[] {
  const parents = fields.filter((f) => f.name && !f.fieldSet);
  const others = fields.filter((f) => !f.name || !!f.fieldSet);
  const byName = new Map(parents.map((f) => [f.name as string, f]));
  const used = new Set<string>();
  const ordered: ContentTypeFieldSummary[] = [];
  for (const name of order) {
    const row = byName.get(name);
    if (!row || used.has(name)) continue;
    ordered.push(row);
    used.add(name);
  }
  for (const row of parents) {
    if (row.name && !used.has(row.name)) {
      ordered.push(row);
    }
  }
  return [...ordered, ...orderChildRows(others, childOrders)];
}

/**
 * Order child field-set rows by set (first-seen set order) then by the saved
 * per-set order; rows missing from the saved order trail their set.
 */
/**
 * Order one set's rows by the saved per-set order; rows missing from the saved
 * order trail their set.
 */
function orderSetRows(
  list: ContentTypeFieldSummary[],
  order: string[],
): ContentTypeFieldSummary[] {
  const byName = new Map(list.filter((r) => r.name).map((r) => [r.name as string, r]));
  const used = new Set<string>();
  const out: ContentTypeFieldSummary[] = [];
  for (const name of order) {
    const row = byName.get(name);
    if (!row || used.has(name)) continue;
    out.push(row);
    used.add(name);
  }
  for (const row of list) {
    if (!row.name || used.has(row.name)) continue;
    out.push(row);
  }
  return out;
}

function orderChildRows(
  rows: ContentTypeFieldSummary[],
  childOrders?: Record<string, string[]>,
): ContentTypeFieldSummary[] {
  const bySet = new Map<string, ContentTypeFieldSummary[]>();
  for (const row of rows) {
    const set = row.fieldSet || "";
    const list = bySet.get(set);
    if (list) {
      list.push(row);
    } else {
      bySet.set(set, [row]);
    }
  }
  const out: ContentTypeFieldSummary[] = [];
  for (const [set, list] of bySet) {
    out.push(...orderSetRows(list, (childOrders && childOrders[set]) || []));
  }
  return out;
}

/** Per-set saved child order from a detail payload (server sorts by set, sequence). */
function childFieldOrdersFromDetail(
  fields: ContentTypeFieldSummary[],
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const f of fields) {
    if (!f.name || !f.fieldSet) continue;
    const list = out[f.fieldSet];
    if (list) {
      if (!list.includes(f.name)) list.push(f.name);
    } else {
      out[f.fieldSet] = [f.name];
    }
  }
  return out;
}

function contentTypeDesignGaps(detail: ContentTypeDetail | null | undefined): DesignGapWire[] {
  return normalizeContentTypeDesignGaps(detail?.designGaps);
}

/**
 * Design-gap codes whose SPA surface has shipped; the gaps list hides them so
 * the panel never claims Workbench-only status for working editors (#5741).
 * Codes with true remainders (e.g. {@code CT_ICON_STRATEGY} binary upload)
 * stay visible with corrected server text.
 */
export const RETIRED_CONTENT_TYPE_DESIGN_GAPS: readonly string[] = [
  "CT_SHARED_FIELD_INCLUSION",
  "CT_SEARCH_INDEXING",
  "CT_IMPORT_EXPORT",
];

export function withoutRetiredContentTypeDesignGaps(
  gaps: DesignGapWire[] | null | undefined,
): DesignGapWire[] {
  if (!Array.isArray(gaps) || gaps.length === 0) {
    return Array.isArray(gaps) ? gaps : [];
  }
  return gaps.filter(
    (g) => !RETIRED_CONTENT_TYPE_DESIGN_GAPS.includes(designGapCode(g) ?? ""),
  );
}

/**
 * Builds a same-origin {@code /Rhythmyx/...} preview URL for a specified content-type
 * icon value, encoding every path segment and rejecting traversal, backslashes, or
 * scheme-like colons so DOM text cannot be reinterpreted as unsafe HTML/URLs.
 */
export function safeContentTypeIconPreviewSrc(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.includes("\\") || trimmed.includes(":")) {
    return null;
  }
  if (!trimmed.includes("/")) {
    if (trimmed === "." || trimmed === "..") {
      return null;
    }
    return `/Rhythmyx/rx_resources/images/ContentTypeIcons/${encodeURIComponent(trimmed)}`;
  }
  const stripped = trimmed.replace(/^\/+/, "");
  if (!stripped) {
    return null;
  }
  const segments = stripped.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return null;
  }
  const encodedPath = segments.map((seg) => encodeURIComponent(seg)).join("/");
  return `/Rhythmyx/${encodedPath}`;
}

/**
 * Placeholder shown in place of a specified-icon {@code <img>} preview.
 *
 * <p>Why no {@code <img>} (and no reachability probe): the icon file lives on
 * the server filesystem under {@code rx_resources/images/ContentTypeIcons/}
 * (deployed there by the widget package install, e.g.
 * {@code filetypeIconsArchiveList.png} from {@code perc.widget.archiveList}),
 * but {@code /Rhythmyx/rx_resources/} has no static mapping in the Jetty
 * packaging, so the file is never web-served (#8109). Any browser request for
 * it — {@code <img>}, {@code fetch} HEAD/GET alike — fails and the renderer
 * logs {@code Failed to load resource: 404}, which trips the zero-console
 * gate on the Developer content-type detail surface. Probing first does not
 * help: the probe request itself logs the console error. Until static
 * RxDir serving exists (residual), the panel shows this non-requesting badge
 * instead of a broken image. Percent-escapes from
 * {@link safeContentTypeIconPreviewSrc} are decoded for display, so
 * {@code my%20icon.png} reads as {@code my icon.png}.
 */
export function SpecifiedContentTypeIconPreview({ src, alt }: { src: string; alt: string }) {
  const rawSegment = src.split("/").pop() || src;
  let fileName = rawSegment;
  try {
    fileName = decodeURIComponent(rawSegment);
  } catch {
    fileName = rawSegment;
  }
  const extension = fileName.includes(".") ? (fileName.split(".").pop() ?? "") : "";
  return (
    <span
      data-testid="developer-ct-icon-preview"
      role="img"
      aria-label={alt}
      title={fileName}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "20px",
        height: "20px",
        fontSize: "8px",
        fontWeight: 600,
        color: catalogColors.muted,
        backgroundColor: catalogColors.rowBorder,
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "3px",
        overflow: "hidden",
        whiteSpace: "nowrap",
      }}
    >
      {extension.toLowerCase()}
    </span>
  );
}

function normalizeDetailLists(d: ContentTypeDetail): ContentTypeDetail {
  return {
    ...d,
    fields: normalizeContentTypeFields(d.fields),
    childFieldSets: normalizeContentTypeStringList(d.childFieldSets),
    fieldSets: normalizeContentTypeFieldSets(d.fieldSets),
    allowedWorkflows: normalizeNamedObjectRefs(d.allowedWorkflows),
    allowedTemplates: normalizeNamedObjectRefs(d.allowedTemplates),
    designGaps: normalizeContentTypeDesignGaps(d.designGaps),
  };
}

type FieldSetDraft = {
  label: string;
  errorLabel: string;
  repeatability: string;
  count: string;
};

const FIELDSET_REPEATABILITY_OPTIONS = ["zeroOrMore", "oneOrMore", "count"] as const;

/** Child field-set rows: detailed rows when the server supplies them, else names. */
function contentTypeFieldSets(
  detail: ContentTypeDetail | null | undefined,
): ContentTypeFieldSetDetail[] {
  const detailed = normalizeContentTypeFieldSets(detail?.fieldSets);
  if (detailed.length > 0) {
    return detailed;
  }
  return normalizeContentTypeStringList(detail?.childFieldSets).map((name) => ({
    name,
    label: `${name}:`,
    errorLabel: `${name}:`,
    repeatability: "zeroOrMore",
  }));
}

function fieldSetDraftsFromDetail(
  detail: ContentTypeDetail | null | undefined,
): Record<string, FieldSetDraft> {
  const out: Record<string, FieldSetDraft> = {};
  for (const set of contentTypeFieldSets(detail)) {
    const name = (set.name || "").trim();
    if (!name) continue;
    out[name] = {
      label: set.label || `${name}:`,
      errorLabel: set.errorLabel || "",
      repeatability: set.repeatability || "zeroOrMore",
      count: set.count != null ? String(set.count) : "1",
    };
  }
  return out;
}

function emptyIcon(): ContentTypeIcon {
  return { source: CONTENT_TYPE_ICON_NONE };
}

function applyIconEnvelope(icon: ContentTypeIcon | null | undefined): {
  source: ContentTypeIconSource;
  value: string;
} {
  const unwrapped = unwrapContentTypeIcon(icon ?? emptyIcon());
  const source = normalizeContentTypeIconSource(unwrapped.source);
  const value = isContentTypeIconNone(source)
    ? ""
    : typeof unwrapped.value === "string"
      ? unwrapped.value
      : "";
  return { source, value };
}

function refKey(r: NamedObjectRef, index: number): string {
  if (r.name) return `name:${r.name}`;
  if (r.guid?.stringValue) return `guid:${r.guid.stringValue}`;
  if (r.guid?.uuid != null) return `uuid:${r.guid.uuid}`;
  return `idx:${index}`;
}

/** Canonical Percussion GUID shape: type-host-uuid (three numeric groups). */
const PERC_GUID_RE = /^\d+-\d+-\d+$/;

const LOCAL_FIELD_DATA_TYPES = [
  "text",
  "integer",
  "date",
  "datetime",
  "time",
  "bool",
] as const;

const DEFAULT_LOCAL_FIELD_CONTROL = "sys_EditBox";

function isDuplicateFieldConflict(err: unknown): boolean {
  if (!isApiError(err) || err.status !== 409) {
    return false;
  }
  const msg = extractRestErrorMessage(err.body) || "";
  return /already exists/i.test(msg);
}

export function ContentTypeDetailPanel({
  idOrName,
  catalogGuid,
  onBack,
  onDeleted,
  onRenamed,
  onSaved,
}: {
  idOrName: string;
  /** GUID from catalog list row when detail wire omits stringValue (#3319). */
  catalogGuid?: string | null;
  onBack: () => void;
  onDeleted?: () => void;
  /** Catalog refresh after a successful PUT .../name (selection key may change). */
  onRenamed?: (newName: string, detail: ContentTypeDetail) => void;
  /** Catalog refresh after a description-only, label-only, field-required, or field-searchable save. */
  onSaved?: () => void;
}): React.ReactElement {
  const [detail, setDetail] = useState<ContentTypeDetail | null>(null);
  const [activeTab, setActiveTab] = useState<string>("fields");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "type" }
    | { kind: "field"; name: string }
    | { kind: "sharedField"; name: string }
    | { kind: "fieldSet"; name: string }
    | null
  >(null);
  const [label, setLabel] = useState("");
  const [labelShown, setLabelShown] = useState("");
  const [labelDraft, setLabelDraft] = useState("");
  const [labelEditing, setLabelEditing] = useState(false);
  const [labelBusy, setLabelBusy] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [labelNotice, setLabelNotice] = useState<string | null>(null);
  const labelInflight = useRef(false);
  const [description, setDescription] = useState("");
  const [descriptionShown, setDescriptionShown] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [descriptionNotice, setDescriptionNotice] = useState<string | null>(null);
  const descriptionInflight = useRef(false);
  const [requiredFieldName, setRequiredFieldName] = useState("");
  const [requiredDraft, setRequiredDraft] = useState(false);
  const [requiredEditing, setRequiredEditing] = useState(false);
  const [requiredBusy, setRequiredBusy] = useState(false);
  const [requiredError, setRequiredError] = useState<string | null>(null);
  const [requiredNotice, setRequiredNotice] = useState<string | null>(null);
  const requiredInflight = useRef(false);
  const [searchableFieldName, setSearchableFieldName] = useState("");
  const [searchableDraft, setSearchableDraft] = useState(false);
  const [searchableEditing, setSearchableEditing] = useState(false);
  const [searchableBusy, setSearchableBusy] = useState(false);
  const [searchableError, setSearchableError] = useState<string | null>(null);
  const [searchableNotice, setSearchableNotice] = useState<string | null>(null);
  const searchableInflight = useRef(false);
  const [nameDraft, setNameDraft] = useState("");
  const [enabled, setEnabled] = useState(true);
  /** Hide from menus (CD-01 meta write); default shown. Distinct from type state. */
  const [hideFromMenu, setHideFromMenu] = useState(false);
  /** Type-level search indexing (CD-10); default on. Distinct from per-field searchable. */
  const [searchIndexing, setSearchIndexing] = useState(true);
  const [savedSearchIndexing, setSavedSearchIndexing] = useState(true);
  const [searchIndexingLoadError, setSearchIndexingLoadError] = useState<string | null>(
    null,
  );
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, FieldDraft>>({});
  const [fieldOrder, setFieldOrder] = useState<string[]>([]);
  const [childFieldOrders, setChildFieldOrders] = useState<Record<string, string[]>>({});
  const [workflows, setWorkflows] = useState<NamedObjectRef[]>([]);
  const [templates, setTemplates] = useState<NamedObjectRef[]>([]);
  const [newWfName, setNewWfName] = useState("");
  const [wfDialogOpen, setWfDialogOpen] = useState(false);
  const [newTplName, setNewTplName] = useState("");
  const [itemExits, setItemExits] = useState<ContentTypeItemExits>(() =>
    emptyContentTypeItemExits(),
  );
  const [savedItemExits, setSavedItemExits] = useState<ContentTypeItemExits>(() =>
    emptyContentTypeItemExits(),
  );
  const [itemExitsLoaded, setItemExitsLoaded] = useState(false);
  const [itemExitsError, setItemExitsError] = useState<string | null>(null);
  const [selectedFieldName, setSelectedFieldName] = useState("");
  const [controlProps, setControlProps] = useState<ContentTypeControlProperty[]>([]);
  const [controlPropsInitial, setControlPropsInitial] = useState<
    ContentTypeControlProperty[]
  >([]);
  const [controlName, setControlName] = useState("");
  const [choiceCatalog, setChoiceCatalog] = useState<ContentTypeChoiceCatalog | null>(null);
  const [choiceCatalogInitial, setChoiceCatalogInitial] =
    useState<ContentTypeChoiceCatalog | null>(null);
  const [controlPropsLoading, setControlPropsLoading] = useState(false);
  const [controlPropsError, setControlPropsError] = useState<string | null>(null);
  const [newPropName, setNewPropName] = useState("");
  const [newPropValue, setNewPropValue] = useState("");
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldDataType, setNewFieldDataType] = useState<string>("text");
  const [newFieldControl, setNewFieldControl] = useState(DEFAULT_LOCAL_FIELD_CONTROL);
  const [newFieldFieldSet, setNewFieldFieldSet] = useState("");
  const [newFieldSetName, setNewFieldSetName] = useState("");
  const [newFieldSetLabel, setNewFieldSetLabel] = useState("");
  const [newFieldSetErrorLabel, setNewFieldSetErrorLabel] = useState("");
  const [newFieldSetRepeatability, setNewFieldSetRepeatability] = useState("zeroOrMore");
  const [newFieldSetCount, setNewFieldSetCount] = useState("1");
  const [newFieldSetInitialField, setNewFieldSetInitialField] = useState("");
  const [fieldSetDrafts, setFieldSetDrafts] = useState<Record<string, FieldSetDraft>>({});
  const [fieldSetRenameDrafts, setFieldSetRenameDrafts] = useState<Record<string, string>>({});
  const [heldLock, setHeldLock] = useState(false);
  const heldLockRef = useRef(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [activeKey, setActiveKey] = useState(idOrName);
  const activeKeyRef = useRef(idOrName);
  const [iconSource, setIconSource] = useState<ContentTypeIconSource>(CONTENT_TYPE_ICON_NONE);
  const [iconValue, setIconValue] = useState("");
  const [savedIcon, setSavedIcon] = useState<ContentTypeIcon>(() => emptyIcon());
  const [iconLoaded, setIconLoaded] = useState(false);
  const [iconError, setIconError] = useState<string | null>(null);
  const [selectedIconFile, setSelectedIconFile] = useState<File | null>(null);
  const [iconUploading, setIconUploading] = useState(false);
  const [iconUploadNotice, setIconUploadNotice] = useState<string | null>(null);
  const iconTouchedRef = useRef(false);
  const fieldRulesRef = useRef<ContentTypeFieldRulesHandle | null>(null);
  const [fieldRulesDirty, setFieldRulesDirty] = useState(false);
  const labelEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const descriptionEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const labelWasEditingRef = useRef(false);
  const descriptionWasEditingRef = useRef(false);

  useEffect(() => {
    heldLockRef.current = heldLock;
  }, [heldLock]);

  useEffect(() => {
    setActiveKey(idOrName);
    activeKeyRef.current = idOrName;
  }, [idOrName]);

  useEffect(() => {
    return () => {
      if (heldLockRef.current) {
        heldLockRef.current = false;
        void unlockContentType(activeKeyRef.current).catch(() => undefined);
      }
    };
  }, [idOrName]);

  // #6747: when an inline set-label / set-description editor closes (Escape,
  // Cancel, or save), the input unmounts and focus would fall back to
  // <body>. Return focus to the invoking edit button so keyboard and
  // screen-reader users keep their place on the page. Layout effect (same
  // as useDialogEscape) so focus lands before paint with no body flash.
  useLayoutEffect(() => {
    if (labelWasEditingRef.current && !labelEditing) {
      const btn = labelEditButtonRef.current;
      if (btn && !btn.disabled && typeof btn.focus === "function") {
        btn.focus();
      }
    }
    labelWasEditingRef.current = labelEditing;
  }, [labelEditing]);

  useLayoutEffect(() => {
    if (descriptionWasEditingRef.current && !descriptionEditing) {
      const btn = descriptionEditButtonRef.current;
      if (btn && !btn.disabled && typeof btn.focus === "function") {
        btn.focus();
      }
    }
    descriptionWasEditingRef.current = descriptionEditing;
  }, [descriptionEditing]);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setDescriptionShown("");
    setDescriptionDraft("");
    setDescriptionEditing(false);
    setDescriptionError(null);
    setDescriptionNotice(null);
    descriptionInflight.current = false;
    setLabelShown("");
    setLabelDraft("");
    setLabelEditing(false);
    setLabelError(null);
    setLabelNotice(null);
    labelInflight.current = false;
    setRequiredFieldName("");
    setRequiredDraft(false);
    setRequiredEditing(false);
    setRequiredError(null);
    setRequiredNotice(null);
    requiredInflight.current = false;
    setSearchableFieldName("");
    setSearchableDraft(false);
    setSearchableEditing(false);
    setSearchableError(null);
    setSearchableNotice(null);
    searchableInflight.current = false;
    setHeldLock(false);
    heldLockRef.current = false;
    setLockInfo(null);
    setLockConflict(null);
    setHideFromMenu(false);
    setSearchIndexing(true);
    setSavedSearchIndexing(true);
    setSearchIndexingLoadError(null);
    getContentTypeSearchIndexing(idOrName)
      .then((si) => {
        if (cancelled) return;
        const on = si.searchIndexing !== false;
        setSearchIndexing(on);
        setSavedSearchIndexing(on);
        setSearchIndexingLoadError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSearchIndexing(true);
        setSavedSearchIndexing(true);
        setSearchIndexingLoadError(panelErrMsg(err, DEV_MSG.CT_SI_LOAD_ERROR));
      });
    setItemExits(emptyContentTypeItemExits());
    setSavedItemExits(emptyContentTypeItemExits());
    setItemExitsLoaded(false);
    setItemExitsError(null);
    getContentTypeItemExits(idOrName)
      .then((env) => {
        if (cancelled) return;
        const cloned = cloneContentTypeItemExits(env);
        setItemExits(cloned);
        setSavedItemExits(cloneContentTypeItemExits(cloned));
        setItemExitsLoaded(true);
        setItemExitsError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setItemExitsLoaded(false);
        setItemExitsError(panelErrMsg(err, DEV_MSG.CT_IE_LOAD_ERROR));
      });
    setSelectedFieldName("");
    setControlProps([]);
    setControlPropsInitial([]);
    setControlName("");
    setChoiceCatalog(null);
    setChoiceCatalogInitial(null);
    setControlPropsError(null);
    setNewPropName("");
    setNewPropValue("");
    setNewFieldName("");
    setNewFieldLabel("");
    setNewFieldDataType("text");
    setNewFieldControl(DEFAULT_LOCAL_FIELD_CONTROL);
    setNewFieldFieldSet("");
    setNewFieldSetName("");
    setNewFieldSetLabel("");
    setNewFieldSetErrorLabel("");
    setNewFieldSetRepeatability("zeroOrMore");
    setNewFieldSetCount("1");
    setNewFieldSetInitialField("");
    setFieldSetDrafts({});
    setFieldSetRenameDrafts({});
    setFieldRulesDirty(false);
    setIconSource(CONTENT_TYPE_ICON_NONE);
    setIconValue("");
    setSavedIcon(emptyIcon());
    setIconLoaded(false);
    setIconError(null);
    iconTouchedRef.current = false;
    getContentTypeIcon(idOrName)
      .then((icon) => {
        if (cancelled) return;
        if (iconTouchedRef.current) {
          setIconLoaded(true);
          return;
        }
        const applied = applyIconEnvelope(icon);
        setIconSource(applied.source);
        setIconValue(applied.value);
        setSavedIcon(
          applied.source === CONTENT_TYPE_ICON_NONE
            ? emptyIcon()
            : { source: applied.source, value: applied.value },
        );
        setIconLoaded(true);
        setIconError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (!iconTouchedRef.current) {
          setIconSource(CONTENT_TYPE_ICON_NONE);
          setIconValue("");
          setSavedIcon(emptyIcon());
        }
        setIconLoaded(true);
        setIconError(panelErrMsg(err, DEV_MSG.CT_ICON_LOAD_ERROR));
      });
    getContentTypeDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        const normalized = normalizeDetailLists(d);
        setDetail(normalized);
        setNameDraft(asContentTypeText(normalized.name) || idOrName);
        setLabel(asContentTypeText(normalized.label));
        setLabelShown(shownContentTypeLabel(normalized.label, normalized.name));
        setDescription(asContentTypeText(normalized.description));
        setDescriptionShown(storedContentTypeDescription(asContentTypeText(normalized.description)));
        setEnabled(normalized.enabled !== false);
        setHideFromMenu(normalized.hideFromMenu === true);
        setFieldDrafts(toDrafts(normalized.fields));
        setWorkflows(
          withDefaultWorkflowFlags(normalized.allowedWorkflows, normalized.defaultWorkflow),
        );
        setTemplates(cloneNamedObjectRefs(normalized.allowedTemplates));
        setNewWfName("");
        setNewTplName("");
        const firstField =
          normalizeContentTypeFields(normalized.fields).find((f) => !!f.name)?.name || "";
        setSelectedFieldName(firstField);
        setControlProps([]);
        setControlPropsInitial([]);
        setControlName("");
        setChoiceCatalog(null);
        setChoiceCatalogInitial(null);
        setNewPropName("");
        setNewPropValue("");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.CT_DETAIL_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  useEffect(() => {
    const field = selectedFieldName.trim();
    if (!field) {
      setControlProps([]);
      setControlPropsInitial([]);
      setControlName("");
      setChoiceCatalog(null);
      setChoiceCatalogInitial(null);
      setControlPropsLoading(false);
      return;
    }
    let cancelled = false;
    setControlPropsLoading(true);
    setControlPropsError(null);
    getFieldControlProperties(activeKey, field)
      .then((loaded) => {
        if (cancelled) return;
        const props = cloneControlProperties(loaded.properties);
        setControlProps(props);
        setControlPropsInitial(cloneControlProperties(props));
        setControlName(loaded.control || "");
        const choices = cloneChoiceCatalog(loaded.choices);
        setChoiceCatalog(choices);
        setChoiceCatalogInitial(cloneChoiceCatalog(choices));
        setNewPropName("");
        setNewPropValue("");
        setControlPropsError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setControlProps([]);
        setControlPropsInitial([]);
        setControlName("");
        setChoiceCatalog(null);
        setChoiceCatalogInitial(null);
        setControlPropsError(panelErrMsg(err, DEV_MSG.CT_CONTROL_PROPS_ERROR));
      })
      .finally(() => {
        if (!cancelled) {
          setControlPropsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeKey, selectedFieldName]);

  const initialDrafts = toDrafts(detail?.fields);
  const savedParentOrder = parentFieldOrder(contentTypeFields(detail));
  const savedChildOrders = childFieldOrdersFromDetail(contentTypeFields(detail));
  const childOrderDirty =
    detail != null &&
    (Object.keys(savedChildOrders).length !== Object.keys(childFieldOrders).length ||
      Object.keys(childFieldOrders).some((set) => !(set in savedChildOrders)) ||
      Object.entries(savedChildOrders).some(([set, names]) => {
        const current = childFieldOrders[set];
        return (
          !current ||
          current.length !== names.length ||
          current.some((name, i) => name !== names[i])
        );
      }));
  const orderDirty =
    detail != null &&
    ((savedParentOrder.length !== fieldOrder.length ||
      savedParentOrder.some((name, i) => name !== fieldOrder[i])) ||
      childOrderDirty);
  const fieldsDirty =
    detail != null &&
    contentTypeFields(detail).some((f) => {
      if (!f.name) return false;
      const k = fieldKey(f);
      const d = fieldDrafts[k];
      const i = initialDrafts[k];
      if (!d || !i) return false;
      return isFieldDraftPatchNeeded(d, i);
    });

  const initialWorkflows = withDefaultWorkflowFlags(
    detail?.allowedWorkflows,
    detail?.defaultWorkflow,
  );
  /** Persisted default workflow name: restores the flag on re-associate (#6289). */
  const persistedDefaultWfName = initialWorkflows.find((w) => w.isDefault)?.name;
  const initialTemplates = cloneNamedObjectRefs(detail?.allowedTemplates);  const workflowsDirty = detail != null && !namedObjectRefsEqual(workflows, initialWorkflows);
  const templatesDirty = detail != null && !namedObjectRefsEqual(templates, initialTemplates);
  const itemExitsDirty =
    itemExitsLoaded && !contentTypeItemExitsEqual(itemExits, savedItemExits);
  const controlPropsDirty =
    selectedFieldName.trim().length > 0 &&
    !controlPropertiesEqual(controlProps, controlPropsInitial);
  const choicesDirty =
    selectedFieldName.trim().length > 0 &&
    !choiceCatalogsEqual(choiceCatalog, choiceCatalogInitial);
  const controlSectionDirty = controlPropsDirty || choicesDirty;

  const searchIndexingDirty = searchIndexing !== savedSearchIndexing;
  const hideFromMenuDirty = detail != null && hideFromMenu !== (detail.hideFromMenu === true);

  const savedIconApplied = applyIconEnvelope(savedIcon);
  const iconDirty =
    iconLoaded &&
    (iconSource !== savedIconApplied.source ||
      (iconSource === CONTENT_TYPE_ICON_NONE
        ? false
        : iconValue.trim() !== savedIconApplied.value.trim()));

  const dirty =
    detail != null &&
    (label !== (detail.label || "") ||
      description !== (detail.description || "") ||
      enabled !== (detail.enabled !== false) ||
      searchIndexingDirty ||
      hideFromMenuDirty ||
      fieldsDirty ||
      orderDirty ||
      workflowsDirty ||
      templatesDirty ||
      itemExitsDirty ||
      controlSectionDirty ||
      fieldRulesDirty ||
      iconDirty);

  const objectGuid = resolveContentTypeObjectGuid(detail, catalogGuid);
  const fieldRows = orderedFieldRows(contentTypeFields(detail), fieldOrder, childFieldOrders);
  const localRequiredFields = localContentTypeFields(detail);
  const selectedRequiredField =
    localRequiredFields.find((field) => field.name === requiredFieldName) ??
    localRequiredFields[0] ??
    null;
  const searchableFields = contentTypeSearchableFields(detail);
  const selectedSearchableField =
    searchableFields.find((field) => field.name === searchableFieldName) ??
    searchableFields[0] ??
    null;

  useEffect(() => {
    setFieldOrder(parentFieldOrder(contentTypeFields(detail)));
    setChildFieldOrders(childFieldOrdersFromDetail(contentTypeFields(detail)));
    setFieldSetDrafts(fieldSetDraftsFromDetail(detail));
    setFieldSetRenameDrafts({});
  }, [detail]);
  const fieldSets = contentTypeFieldSets(detail);
  const gapRows = withoutRetiredContentTypeDesignGaps(contentTypeDesignGaps(detail));
  const canEdit = heldLock && !busy && detail != null;
  const canEditItemExits = canEdit && itemExitsLoaded;
  const currentInternalName = asContentTypeText(detail?.name) || activeKey;
  const canRename =
    canEdit &&
    isContentTypeRenameReady({
      currentName: currentInternalName,
      nextName: nameDraft,
    });

  function moveParentField(name: string, delta: number) {
    if (!canEdit) {
      return;
    }
    setFieldOrder((prev) => {
      const index = prev.indexOf(name);
      const nextIndex = index + delta;
      if (index < 0 || nextIndex < 0 || nextIndex >= prev.length) {
        return prev;
      }
      const next = prev.slice();
      const [row] = next.splice(index, 1);
      next.splice(nextIndex, 0, row);
      return next;
    });
    setNotice(null);
    setError(null);
  }

  function moveChildField(setName: string, name: string, delta: number): void {
    if (!canEdit) {
      return;
    }
    setChildFieldOrders((prev) => {
      const order = prev[setName];
      if (!order) return prev;
      const index = order.indexOf(name);
      const nextIndex = index + delta;
      if (index < 0 || nextIndex < 0 || nextIndex >= order.length) {
        return prev;
      }
      const next = order.slice();
      const [row] = next.splice(index, 1);
      next.splice(nextIndex, 0, row);
      return { ...prev, [setName]: next };
    });
    setNotice(null);
    setError(null);
  }

  function resetFieldOrder() {
    if (!canEdit) {
      return;
    }
    setFieldOrder(parentFieldOrder(contentTypeFields(detail)));
    setChildFieldOrders(childFieldOrdersFromDetail(contentTypeFields(detail)));
    setNotice(null);
    setError(null);
  }

  function toggleField(key: string, prop: "searchable" | "required") {
    setFieldDrafts((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return { ...prev, [key]: { ...cur, [prop]: !cur[prop] } };
    });
    setNotice(null);
  }

  function setFieldLabel(key: string, value: string) {
    setFieldDrafts((prev) => {
      const cur = prev[key];
      if (!cur || !cur.local) return prev;
      return { ...prev, [key]: { ...cur, label: value } };
    });
    setNotice(null);
  }

  function updateFieldDraft(key: string, patch: Partial<FieldDraft>) {
    setFieldDrafts((prev) => {
      const cur = prev[key];
      if (!cur) return prev;
      return { ...prev, [key]: { ...cur, ...patch } };
    });
    setNotice(null);
  }

  async function handleUploadIcon(): Promise<void> {
    if (!heldLockRef.current || !selectedIconFile || iconUploading || busy) {
      return;
    }
    setBusy(true);
    setIconUploading(true);
    setIconError(null);
    setIconUploadNotice(null);
    try {
      const uploaded = await uploadContentTypeIcon(activeKeyRef.current, selectedIconFile);
      const applied = applyIconEnvelope(uploaded);
      iconTouchedRef.current = false;
      setIconSource(applied.source);
      setIconValue(applied.value);
      setSavedIcon({ source: applied.source, value: applied.value });
      setSelectedIconFile(null);
      setIconUploadNotice(DEV_MSG.CT_ICON_UPLOAD_SUCCESS);
      touchLastSave();
      onSaved?.();
    } catch (err) {
      setIconError(panelErrMsg(err, DEV_MSG.CT_ICON_UPLOAD_ERROR));
    } finally {
      setIconUploading(false);
      setBusy(false);
    }
  }

  function removeWorkflow(index: number) {
    if (!heldLock) {
      return;
    }
    setWorkflows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length > 0 && !next.some((w) => w.isDefault)) {
        next[0] = { ...next[0], isDefault: true };
      }
      return next;
    });
    setNotice(null);
  }

  function addWorkflow() {
    if (!heldLock) {
      return;
    }
    const name = newWfName.trim();
    if (!name) return;
    if (workflows.some((w) => (w.name || "").toLowerCase() === name.toLowerCase())) {
      setNewWfName("");
      return;
    }
    setWorkflows((prev) => stageWorkflowRef(prev, name, persistedDefaultWfName));
    setNewWfName("");
    setNotice(null);
  }

  function setDefaultWorkflow(index: number) {
    if (!heldLock) {
      return;
    }
    setWorkflows((prev) => prev.map((w, i) => ({ ...w, isDefault: i === index })));
    setNotice(null);
  }

  /**
   * FR §5.5 dialog associate: stage one catalog workflow onto the
   * allowed-workflow edge. Duplicate (case-insensitive) and unlocked picks
   * are ignored so cancel + failed saves leave edges unchanged. Staging
   * keeps server GET order and restores the persisted default flag so a
   * remove-then-re-associate round-trip restores the exact edge list (#6289).
   */
  function associateWorkflow(name: string) {
    if (!heldLock) {
      return;
    }
    const trimmed = (name || "").trim();
    if (!trimmed) return;
    if (
      workflows.some((w) => (w.name || "").toLowerCase() === trimmed.toLowerCase())
    ) {
      setWfDialogOpen(false);
      return;
    }
    setWorkflows((prev) => stageWorkflowRef(prev, trimmed, persistedDefaultWfName));
    setWfDialogOpen(false);
    setNotice(null);
  }

  function removeTemplate(index: number) {
    if (!heldLock) {
      return;
    }
    setTemplates((prev) => prev.filter((_, i) => i !== index));
    setNotice(null);
  }

  function addTemplate() {
    if (!heldLock) {
      return;
    }
    const raw = newTplName.trim();
    if (!raw) return;
    const looksLikeGuid = PERC_GUID_RE.test(raw);
    const exists = templates.some((t) => {
      if (looksLikeGuid) return t.guid?.stringValue === raw;
      return (t.name || "").toLowerCase() === raw.toLowerCase();
    });
    if (exists) {
      setNewTplName("");
      return;
    }
    setTemplates((prev) => [
      ...prev,
      looksLikeGuid
        ? { guid: { stringValue: raw }, name: raw, label: raw }
        : { name: raw, label: raw },
    ]);
    setNewTplName("");
    setNotice(null);
  }

  function setControlPropValue(index: number, value: string) {
    if (!heldLock) {
      return;
    }
    setControlProps((prev) => prev.map((p, i) => (i === index ? { ...p, value } : p)));
    setNotice(null);
  }

  function removeControlProp(index: number) {
    if (!heldLock) {
      return;
    }
    setControlProps((prev) => prev.filter((_, i) => i !== index));
    setNotice(null);
  }

  function applyLoadedDetail(saved: ContentTypeDetail) {
    const normalized = normalizeDetailLists(saved);
    setDetail(normalized);
    setLabel(asContentTypeText(normalized.label));
    setLabelShown(shownContentTypeLabel(normalized.label, normalized.name));
    setDescription(asContentTypeText(normalized.description));
    setDescriptionShown(storedContentTypeDescription(asContentTypeText(normalized.description)));
    setEnabled(normalized.enabled !== false);
    setHideFromMenu(normalized.hideFromMenu === true);
    setFieldDrafts(toDrafts(normalized.fields));
    setWorkflows(
      withDefaultWorkflowFlags(normalized.allowedWorkflows, normalized.defaultWorkflow),
    );
    setTemplates(cloneNamedObjectRefs(normalized.allowedTemplates));
    return normalized;
  }

  function handleFieldSetError(err: unknown, fallback: string): void {
    if (isApiError(err) && err.status === 409 && !isDuplicateFieldConflict(err)) {
      heldLockRef.current = false;
      setHeldLock(false);
    }
    setError(panelErrMsg(err, fallback));
  }

  function setFieldSetDraft(
    name: string,
    base: FieldSetDraft,
    patch: Partial<FieldSetDraft>,
  ): void {
    setFieldSetDrafts((prev) => ({ ...prev, [name]: { ...(prev[name] ?? base), ...patch } }));
    setNotice(null);
  }

  async function handleAddFieldSet(): Promise<void> {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const name = newFieldSetName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const count = Number.parseInt(newFieldSetCount, 10);
      const saved = await createContentTypeFieldSet(activeKeyRef.current, {
        name,
        label: newFieldSetLabel.trim() || undefined,
        errorLabel: newFieldSetErrorLabel.trim() || undefined,
        repeatability: newFieldSetRepeatability,
        count:
          newFieldSetRepeatability === "count"
            ? Number.isFinite(count)
              ? count
              : 0
            : undefined,
        ...(newFieldSetInitialField.trim()
          ? { initialFieldName: newFieldSetInitialField.trim() }
          : {}),
      });
      applyLoadedDetail(saved);
      setNewFieldSetName("");
      setNewFieldSetLabel("");
      setNewFieldSetErrorLabel("");
      setNewFieldSetRepeatability("zeroOrMore");
      setNewFieldSetCount("1");
      setNewFieldSetInitialField("");
      setNotice(DEV_MSG.CT_FIELDSET_ADDED);
    } catch (err: unknown) {
      handleFieldSetError(err, DEV_MSG.CT_FIELDSET_ADD_ERROR);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateFieldSet(name: string, draft: FieldSetDraft): Promise<void> {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const count = Number.parseInt(draft.count, 10);
      const saved = await updateContentTypeFieldSet(activeKeyRef.current, name, {
        label: draft.label.trim(),
        errorLabel: draft.errorLabel.trim(),
        repeatability: draft.repeatability,
        count:
          draft.repeatability === "count"
            ? Number.isFinite(count)
              ? count
              : 0
            : undefined,
      });
      applyLoadedDetail(saved);
      setNotice(DEV_MSG.CT_FIELDSET_UPDATED);
    } catch (err: unknown) {
      handleFieldSetError(err, DEV_MSG.CT_FIELDSET_UPDATE_ERROR);
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveFieldSet(name: string, targetSequence: number): Promise<void> {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    if (targetSequence < 0 || targetSequence >= fieldSets.length) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateContentTypeFieldSet(activeKeyRef.current, name, {
        sequence: targetSequence,
      });
      applyLoadedDetail(saved);
      setNotice(DEV_MSG.CT_FIELDSET_UPDATED);
    } catch (err: unknown) {
      handleFieldSetError(err, DEV_MSG.CT_FIELDSET_UPDATE_ERROR);
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameFieldSet(oldName: string): Promise<void> {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const newName = (fieldSetRenameDrafts[oldName] || "").trim();
    if (!newName || newName === oldName) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await renameContentTypeFieldSet(activeKeyRef.current, oldName, newName);
      applyLoadedDetail(saved);
      setFieldSetRenameDrafts((prev) => {
        const next = { ...prev };
        delete next[oldName];
        return next;
      });
      setNewFieldFieldSet((prev) => (prev === oldName ? newName : prev));
      setNotice(DEV_MSG.CT_FIELDSET_RENAMED);
    } catch (err: unknown) {
      handleFieldSetError(err, DEV_MSG.CT_FIELDSET_RENAME_ERROR);
    } finally {
      setBusy(false);
    }
  }

  function requestDeleteFieldSet(
    ev: React.MouseEvent<HTMLElement>,
    fieldSetName: string,
  ): void {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const name = fieldSetName.trim();
    if (!name) {
      return;
    }
    captureDialogOpener(ev.currentTarget);
    setPendingDelete({ kind: "fieldSet", name });
  }

  async function handleDeleteFieldSet(fieldSetName: string): Promise<void> {
    setPendingDelete(null);
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const name = fieldSetName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteContentTypeFieldSet(activeKeyRef.current, name);
      const refreshed = applyLoadedDetail(
        await getContentTypeDetail(activeKeyRef.current),
      );
      const remaining = normalizeContentTypeFields(refreshed.fields);
      if (selectedFieldName && !remaining.some((f) => f.name === selectedFieldName)) {
        setSelectedFieldName(remaining.find((f) => !!f.name)?.name || "");
      }
      setNewFieldFieldSet((prev) => (prev === name ? "" : prev));
      setNotice(DEV_MSG.CT_FIELDSET_DELETED);
    } catch (err: unknown) {
      handleFieldSetError(err, DEV_MSG.CT_FIELDSET_DELETE_ERROR);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddLocalField() {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const name = newFieldName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await addLocalContentTypeField(activeKeyRef.current, {
        name,
        label: newFieldLabel.trim() || undefined,
        dataType: newFieldDataType.trim() || "text",
        control: newFieldControl.trim() || DEFAULT_LOCAL_FIELD_CONTROL,
        fieldSet: newFieldFieldSet || undefined,
      });
      const normalized = applyLoadedDetail(saved);
      const firstField =
        normalizeContentTypeFields(normalized.fields).find((f) => !!f.name)?.name || "";
      if (!selectedFieldName || !normalized.fields?.some((f) => f.name === selectedFieldName)) {
        setSelectedFieldName(firstField);
      }
      setNewFieldName("");
      setNewFieldLabel("");
      setNewFieldDataType("text");
      setNewFieldControl(DEFAULT_LOCAL_FIELD_CONTROL);
      setNewFieldFieldSet("");
      setNotice(DEV_MSG.CT_FIELD_ADDED);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409 && !isDuplicateFieldConflict(err)) {
        heldLockRef.current = false;
        setHeldLock(false);
      }
      setError(panelErrMsg(err, DEV_MSG.CT_FIELD_ADD_ERROR));
    } finally {
      setBusy(false);
    }
  }

  function requestDeleteLocalField(
    ev: React.MouseEvent<HTMLElement>,
    fieldName: string,
  ): void {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const name = fieldName.trim();
    if (!name) {
      return;
    }
    captureDialogOpener(ev.currentTarget);
    setPendingDelete({ kind: "field", name });
  }

  async function handleDeleteLocalField(fieldName: string) {
    setPendingDelete(null);
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return;
    }
    const name = fieldName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteLocalContentTypeField(activeKeyRef.current, name);
      const refreshed = applyLoadedDetail(
        await getContentTypeDetail(activeKeyRef.current),
      );
      const remaining = normalizeContentTypeFields(refreshed.fields);
      if (selectedFieldName === name) {
        setSelectedFieldName(remaining.find((f) => !!f.name)?.name || "");
      }
      setNotice(DEV_MSG.CT_FIELD_DELETED);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        heldLockRef.current = false;
        setHeldLock(false);
      }
      setError(panelErrMsg(err, DEV_MSG.CT_FIELD_DELETE_ERROR));
    } finally {
      setBusy(false);
    }
  }

  function requestDetachSharedField(
    ev: React.MouseEvent<HTMLElement>,
    fieldName: string,
  ): void {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_FIELD_DETACH_LOCK_REQUIRED);
      return;
    }
    const name = fieldName.trim();
    if (!name) {
      return;
    }
    captureDialogOpener(ev.currentTarget);
    setPendingDelete({ kind: "sharedField", name });
  }

  async function handleDetachSharedField(fieldName: string) {
    setPendingDelete(null);
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_FIELD_DETACH_LOCK_REQUIRED);
      return;
    }
    const name = fieldName.trim();
    if (!name) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await detachSharedContentTypeField(activeKeyRef.current, name);
      const refreshed = applyLoadedDetail(
        await getContentTypeDetail(activeKeyRef.current),
      );
      const remaining = normalizeContentTypeFields(refreshed.fields);
      if (selectedFieldName === name) {
        setSelectedFieldName(remaining.find((f) => !!f.name)?.name || "");
      }
      setNotice(DEV_MSG.CT_FIELD_DETACHED);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        heldLockRef.current = false;
        setHeldLock(false);
      }
      setError(panelErrMsg(err, DEV_MSG.CT_FIELD_DETACH_ERROR));
    } finally {
      setBusy(false);
    }
  }

  function addControlProp() {
    if (!heldLock) {
      return;
    }
    const name = newPropName.trim();
    if (!name) {
      return;
    }
    if (controlProps.some((p) => (p.name || "").toLowerCase() === name.toLowerCase())) {
      setNewPropName("");
      setNewPropValue("");
      return;
    }
    setControlProps((prev) => [...prev, { name, value: newPropValue }]);
    setNewPropName("");
    setNewPropValue("");
    setNotice(null);
  }

  /**
   * Best-effort locker name from a failed lock/save call (#8000): the REST
   * layer reports 409 with the holder in the body ({@code locker} or a
   * "locked by …" message). Returns null when the holder is unknown.
   */
  function lockerFromText(text: string): string | null {
    const m = /locked by ([^.}\]]+)/i.exec(text);
    const name = (m?.[1] || "").trim().replace(/["']+$/g, "").trim();
    return name || null;
  }

  function lockerFromRecord(rec: Record<string, unknown>): string | null {
    for (const key of ["locker", "lockedBy", "lockOwner", "user"]) {
      const v = rec[key];
      if (typeof v === "string" && v.trim()) {
        return v.trim();
      }
    }
    if (typeof rec.message === "string") {
      const found = lockerFromText(rec.message);
      if (found) {
        return found;
      }
    }
    return lockerFromText(JSON.stringify(rec));
  }

  function extractLockLocker(err: unknown): string | null {
    if (!isApiError(err)) {
      return err instanceof Error ? lockerFromText(err.message) : null;
    }
    const body = err.body as unknown;
    if (typeof body === "string") {
      return lockerFromText(body);
    }
    if (body != null && typeof body === "object" && !Array.isArray(body)) {
      return lockerFromRecord(body as Record<string, unknown>);
    }
    return null;
  }

  /**
   * Record a successful persist for the lock toast's last-save row (#8000).
   * Inline section saves persist while the lock is held without releasing it.
   */
  function touchLastSave(): void {
    const savedAt = new Date().toISOString();
    setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
  }

  async function handleEdit() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const summary = await lockContentType(activeKeyRef.current);
      heldLockRef.current = true;
      setHeldLock(true);
      setLockConflict(null);
      setLockInfo((prev) => ({
        locker: summary.locker ?? null,
        lockAcquiredTime: summary.lockAcquiredTime ?? null,
        // The server reserves lastSaveTime; keep the session-tracked value
        // across re-locks so the toast never forgets a known save (#8000).
        lastSaveTime: summary.lastSaveTime ?? prev?.lastSaveTime ?? null,
      }));
    } catch (err: unknown) {
      heldLockRef.current = false;
      setHeldLock(false);
      if (isApiError(err) && err.status === 409) {
        const locker = extractLockLocker(err);
        setLockConflict({ locker });
        // Keep the established lock-failure copy when the holder is unknown
        // so existing chrome/tests keep reading "Could not lock…".
        setError(
          panelErrMsg(
            err,
            locker
              ? fillLockTemplate(DEV_MSG.LOCK_EDIT_CONFLICT_ERROR, [locker])
              : DEV_MSG.CT_LOCK_ERROR,
          ),
        );
      } else {
        setLockConflict(null);
        setError(panelErrMsg(err, DEV_MSG.CT_LOCK_ERROR));
      }
    } finally {
      setBusy(false);
    }
  }

  function exportErrMsg(err: unknown): string {
    if (isApiError(err) && err.status === 404) {
      return panelErrMsg(err, DEV_MSG.CT_EXPORT_NOT_FOUND);
    }
    if (isApiError(err) && err.status === 403) {
      return panelErrMsg(err, DEV_MSG.CT_EXPORT_FORBIDDEN);
    }
    return panelErrMsg(err, DEV_MSG.CT_EXPORT_ERROR);
  }

  async function handleExport() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const exported = await exportContentType(activeKeyRef.current);
      downloadXmlFile(exported.xml, exported.filename);
    } catch (err: unknown) {
      setError(exportErrMsg(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unlockContentType(activeKeyRef.current);
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo(null);
      setLockConflict(null);
      discardLocalEdits();
      setNotice(DEV_MSG.CT_EDIT_DISCARDED);
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.CT_UNLOCK_ERROR));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Restore every reachable draft from the last loaded/saved snapshot so
   * Cancel truly discards unsaved local edits (#8000). Field-rule expression
   * drafts reset through the section handle, which restores its own snapshot.
   */
  function discardLocalEdits(): void {
    if (detail != null) {
      applyLoadedDetail(detail);
    }
    setSearchIndexing(savedSearchIndexing);
    setItemExits(cloneContentTypeItemExits(savedItemExits));
    setControlProps(cloneControlProperties(controlPropsInitial));
    setChoiceCatalog(cloneChoiceCatalog(choiceCatalogInitial));
    setNewPropName("");
    setNewPropValue("");
    setNewFieldName("");
    setNewFieldLabel("");
    setNewFieldDataType("text");
    setNewFieldControl(DEFAULT_LOCAL_FIELD_CONTROL);
    setNewWfName("");
    setNewTplName("");
    const restored = applyIconEnvelope(savedIcon);
    setIconSource(restored.source);
    setIconValue(restored.value);
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
    setRequiredEditing(false);
    setRequiredError(null);
    setRequiredNotice(null);
    setSearchableEditing(false);
    setSearchableError(null);
    setSearchableNotice(null);
    fieldRulesRef.current?.reset();
    setFieldRulesDirty(false);
  }

  async function handleBack() {
    if (heldLockRef.current) {
      try {
        await unlockContentType(activeKeyRef.current);
      } catch {
        // Best-effort release so Back cannot trap the operator on a stale lock.
      }
      heldLockRef.current = false;
      setHeldLock(false);
    }
    onBack();
  }

  function deleteErrorFallback(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 409) {
        return DEV_MSG.CT_DELETE_LOCK_REQUIRED;
      }
      if (err.status === 403) {
        return DEV_MSG.CT_FORBIDDEN;
      }
    }
    return DEV_MSG.CT_DELETE_ERROR;
  }

  function renameLooksLikeDuplicate(err: unknown): boolean {
    if (!isApiError(err)) {
      return false;
    }
    const body = err.body;
    const text =
      typeof body === "string"
        ? body
        : body != null && typeof body === "object"
          ? JSON.stringify(body)
          : "";
    return /already exists|duplicate|reserved/i.test(text);
  }

  function renameErrorFallback(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 409) {
        return renameLooksLikeDuplicate(err)
          ? DEV_MSG.CT_DUPLICATE
          : DEV_MSG.CT_RENAME_LOCK_REQUIRED;
      }
      if (err.status === 400) {
        return renameLooksLikeDuplicate(err)
          ? DEV_MSG.CT_DUPLICATE
          : DEV_MSG.CT_INVALID_NAME;
      }
      if (err.status === 403) {
        return DEV_MSG.CT_FORBIDDEN;
      }
    }
    return DEV_MSG.CT_RENAME_ERROR;
  }

  async function handleRename(): Promise<void> {
    if (!heldLockRef.current || busy || detail == null || !canRename) {
      return;
    }
    const next = normalizeContentTypeName(nameDraft);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = normalizeDetailLists(
        await renameContentType(activeKeyRef.current, next),
      );
      const renamed = asContentTypeText(saved.name) || next;
      activeKeyRef.current = renamed;
      setActiveKey(renamed);
      setDetail(saved);
      setNameDraft(renamed);
      setLabel(asContentTypeText(saved.label));
      setLabelShown(shownContentTypeLabel(saved.label, saved.name));
      setDescription(asContentTypeText(saved.description));
      setDescriptionShown(storedContentTypeDescription(asContentTypeText(saved.description)));
      setEnabled(saved.enabled !== false);
      setFieldDrafts(toDrafts(saved.fields));
      setWorkflows(
        withDefaultWorkflowFlags(saved.allowedWorkflows, saved.defaultWorkflow),
      );
      setTemplates(cloneNamedObjectRefs(saved.allowedTemplates));
      setNotice(DEV_MSG.CT_RENAMED);
      onRenamed?.(renamed, saved);
    } catch (err: unknown) {
      // 409: unlocked, another user, or duplicate — never steal by re-locking.
      setError(panelErrMsg(err, renameErrorFallback(err)));
    } finally {
      setBusy(false);
    }
  }

  function requestDeleteType(ev: React.MouseEvent<HTMLElement>): void {
    if (!heldLockRef.current || busy || detail == null) {
      return;
    }
    captureDialogOpener(ev.currentTarget);
    setPendingDelete({ kind: "type" });
  }

  async function handleDelete(): Promise<void> {
    setPendingDelete(null);
    // Require a held lock in chrome; do not call DELETE (or lock) when unlocked.
    if (!heldLockRef.current || busy || detail == null) {
      if (!heldLockRef.current) {
        setError(DEV_MSG.CT_LOCK_REQUIRED);
      }
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteContentType(activeKeyRef.current);
      heldLockRef.current = false;
      setHeldLock(false);
      setNotice(DEV_MSG.CT_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      // 409: unlocked or another user holds the lock — never steal by re-locking.
      setError(panelErrMsg(err, deleteErrorFallback(err)));
    } finally {
      setBusy(false);
    }
  }

  type ContentTypeSaveProgress = {
    saved: ContentTypeDetail | null;
    workflowSaved: ContentTypeDetail | undefined;
    saveFallback: string;
  };

  type ContentTypeSavePrecheck =
    | { ready: true; current: ContentTypeDetail; enabledDirty: boolean; bulkNeeded: boolean }
    | { ready: false };

  function restoreSavedContentTypeCore(saved: ContentTypeDetail | null): void {
    if (saved == null) {
      return;
    }
    setDetail(saved);
    setEnabled(saved.enabled !== false);
    setHideFromMenu(saved.hideFromMenu === true);
  }

  function restoreSavedContentTypeWorkflows(source: ContentTypeDetail | null): void {
    if (source == null) {
      return;
    }
    setWorkflows(withDefaultWorkflowFlags(source.allowedWorkflows, source.defaultWorkflow));
  }

  function hasBlankLocalFieldLabel(): boolean {
    return Object.values(fieldDrafts).some((d) => {
      const initial = findInitialFieldDraft(initialDrafts, d.name);
      return Boolean(d.local && initial && initial.label !== d.label && !d.label.trim());
    });
  }

  function choiceCatalogSaveError(): string | null {
    if (!choicesDirty) {
      return null;
    }
    const payloadErr = choiceCatalogPayloadError(choiceCatalog);
    if (payloadErr === "local-entries") {
      return DEV_MSG.CT_CHOICES_INVALID_LOCAL;
    }
    if (payloadErr === "global-id") {
      return DEV_MSG.CT_CHOICES_INVALID_GLOBAL;
    }
    if (payloadErr === "lookup-href") {
      return DEV_MSG.CT_CHOICES_INVALID_LOOKUP;
    }
    if (payloadErr === "table") {
      return DEV_MSG.CT_CHOICES_INVALID_TABLE;
    }
    return null;
  }

  function isBulkSaveNeeded(current: ContentTypeDetail): boolean {
    return (
      label !== (current.label || "") ||
      description !== (current.description || "") ||
      fieldsDirty ||
      orderDirty
    );
  }

  function hasPendingSaveWork(enabledDirty: boolean, bulkNeeded: boolean): boolean {
    return (
      enabledDirty ||
      hideFromMenuDirty ||
      searchIndexingDirty ||
      workflowsDirty ||
      templatesDirty ||
      bulkNeeded ||
      itemExitsDirty ||
      controlSectionDirty ||
      fieldRulesDirty ||
      iconDirty
    );
  }

  function runSavePrechecks(): ContentTypeSavePrecheck {
    if (!heldLockRef.current) {
      setError(DEV_MSG.CT_LOCK_REQUIRED);
      return { ready: false };
    }
    const current = detail;
    if (current == null) {
      return { ready: false };
    }
    if (iconDirty) {
      try {
        contentTypeIconPutBody(iconSource, iconValue);
      } catch (pre) {
        setError(panelErrMsg(pre, DEV_MSG.CT_SAVE_ERROR));
        return { ready: false };
      }
    }
    const enabledDirty = enabled !== (current.enabled !== false);
    const bulkNeeded = isBulkSaveNeeded(current);
    if (!hasPendingSaveWork(enabledDirty, bulkNeeded)) {
      return { ready: false };
    }
    if (hasBlankLocalFieldLabel()) {
      setError(DEV_MSG.CT_FIELD_LABEL_BLANK);
      return { ready: false };
    }
    const catalogError = choiceCatalogSaveError();
    if (catalogError != null) {
      setError(catalogError);
      return { ready: false };
    }
    return { ready: true, current, enabledDirty, bulkNeeded };
  }

  async function saveContentTypeEnabledSection(
    progress: ContentTypeSaveProgress,
    enabledDirty: boolean,
  ): Promise<void> {
    if (!enabledDirty) {
      return;
    }
    // Enabled PUT first so a failed enable/disable cannot leave bulk fields persisted
    // (CD-13 two-call save; no shared rollback).
    progress.saved = normalizeDetailLists(
      await setContentTypeEnabled(activeKeyRef.current, enabled),
    );
  }

  async function saveContentTypeHideFromMenuSection(
    progress: ContentTypeSaveProgress,
  ): Promise<void> {
    if (!hideFromMenuDirty) {
      return;
    }
    // Hide-from-menu PUT alongside enabled so a failed toggle cannot leave bulk
    // fields persisted (CD-01 meta write; no shared rollback).
    progress.saved = normalizeDetailLists(
      await setContentTypeHideFromMenu(activeKeyRef.current, hideFromMenu),
    );
  }

  async function saveContentTypeSearchIndexingSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!searchIndexingDirty) {
      return;
    }
    try {
      const si = await setContentTypeSearchIndexing(
        activeKeyRef.current,
        searchIndexing,
      );
      const on = si.searchIndexing !== false;
      setSearchIndexing(on);
      setSavedSearchIndexing(on);
      if (progress.saved == null) {
        progress.saved = normalizeDetailLists(current);
      }
    } catch (siErr) {
      setSearchIndexing(savedSearchIndexing);
      setSavedSearchIndexing(savedSearchIndexing);
      restoreSavedContentTypeCore(progress.saved);
      progress.saveFallback = DEV_MSG.CT_SI_SAVE_ERROR;
      throw siErr;
    }
  }

  async function saveContentTypeIconSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!iconDirty) {
      return;
    }
    try {
      const iconSaved = await setContentTypeIcon(
        activeKeyRef.current,
        iconSource,
        iconValue,
      );
      const applied = applyIconEnvelope(iconSaved);
      setIconSource(applied.source);
      setIconValue(applied.value);
      setSavedIcon(
        applied.source === CONTENT_TYPE_ICON_NONE
          ? emptyIcon()
          : { source: applied.source, value: applied.value },
      );
      setIconError(null);
      if (progress.saved == null) {
        progress.saved = normalizeDetailLists(current);
      }
    } catch (iconErr) {
      restoreSavedContentTypeCore(progress.saved);
      progress.saveFallback = DEV_MSG.CT_ICON_SAVE_ERROR;
      throw iconErr;
    }
  }

  async function saveContentTypeWorkflowsSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!workflowsDirty) {
      return;
    }
    try {
      const workflowSaved = await setContentTypeAllowedWorkflows(
        activeKeyRef.current,
        buildAllowedWorkflowsReplaceBody(workflows),
      );
      progress.workflowSaved = workflowSaved;
      progress.saved = progress.saved
        ? {
            ...normalizeDetailLists(workflowSaved),
            enabled: progress.saved.enabled,
            hideFromMenu: progress.saved.hideFromMenu,
          }
        : normalizeDetailLists(workflowSaved);
    } catch (wfErr) {
      // 400/403/409: the PUT replaced nothing server-side, so restore the
      // last-saved edge set locally instead of showing a phantom draft.
      restoreSavedContentTypeCore(progress.saved);
      restoreSavedContentTypeWorkflows(progress.saved ?? current);
      throw wfErr;
    }
  }

  async function saveContentTypeBulkSection(
    progress: ContentTypeSaveProgress,
    bulkNeeded: boolean,
    fieldPatches: ContentTypeFieldPatch[],
  ): Promise<void> {
    if (!bulkNeeded) {
      return;
    }
    const body: ContentTypeUpdateBody = {
      label,
      description,
      fields: fieldPatches,
    };
    try {
      const bulkSaved = normalizeDetailLists(
        await updateContentTypeDetail(activeKeyRef.current, body),
      );
      progress.saved = {
        ...bulkSaved,
        enabled: progress.saved?.enabled ?? bulkSaved.enabled,
        hideFromMenu: progress.saved?.hideFromMenu ?? bulkSaved.hideFromMenu,
        allowedWorkflows: progress.workflowSaved?.allowedWorkflows ?? bulkSaved.allowedWorkflows,
        defaultWorkflow: progress.workflowSaved?.defaultWorkflow ?? bulkSaved.defaultWorkflow,
      };
    } catch (bulkErr) {
      restoreSavedContentTypeCore(progress.saved);
      if (progress.saved != null) {
        restoreSavedContentTypeWorkflows(progress.saved);
      }
      throw bulkErr;
    }
  }

  async function saveContentTypeTemplatesSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!templatesDirty) {
      return;
    }
    try {
      await replaceContentTypeAllowedTemplates(
        activeKeyRef.current,
        toNamedObjectRefPayload(templates),
      );
      const listed = await getContentTypeAllowedTemplates(activeKeyRef.current);
      progress.saved =
        progress.saved != null
          ? { ...progress.saved, allowedTemplates: listed }
          : { ...normalizeDetailLists(current), allowedTemplates: listed };
    } catch (tplErr) {
      restoreSavedContentTypeCore(progress.saved);
      if (progress.saved != null) {
        restoreSavedContentTypeWorkflows(progress.saved);
      }
      throw tplErr;
    }
  }

  async function saveContentTypeItemExitsSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!itemExitsDirty) {
      return;
    }
    try {
      const flags = contentTypeItemExitsSaveFlags(itemExits, savedItemExits);
      const exitsSaved = await replaceContentTypeItemExits(
        activeKeyRef.current,
        itemExits,
        flags.includePipeExits,
        flags.includeMaxErrors,
      );
      const cloned = cloneContentTypeItemExits(exitsSaved);
      setItemExits(cloned);
      setSavedItemExits(cloneContentTypeItemExits(cloned));
      if (progress.saved == null) {
        progress.saved = normalizeDetailLists(current);
      }
    } catch (ieErr) {
      restoreSavedContentTypeCore(progress.saved);
      if (progress.saved != null) {
        restoreSavedContentTypeWorkflows(progress.saved);
        if (progress.saved.allowedTemplates) {
          setTemplates(cloneNamedObjectRefs(progress.saved.allowedTemplates));
        }
      }
      throw ieErr;
    }
  }

  async function saveContentTypeControlSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!controlSectionDirty) {
      return;
    }
    const field = selectedFieldName.trim();
    try {
      const replaced = choicesDirty
        ? await replaceFieldControlProperties(
            activeKeyRef.current,
            field,
            toControlPropertyPayload(controlProps),
            toChoiceCatalogPayload(choiceCatalog),
          )
        : await replaceFieldControlProperties(
            activeKeyRef.current,
            field,
            toControlPropertyPayload(controlProps),
          );
      const listed = await getFieldControlProperties(activeKeyRef.current, field);
      const nextProps = cloneControlProperties(
        listed.properties ?? replaced.properties,
      );
      setControlProps(nextProps);
      setControlPropsInitial(cloneControlProperties(nextProps));
      setControlName(listed.control || replaced.control || controlName);
      const nextChoices = cloneChoiceCatalog(listed.choices ?? replaced.choices);
      setChoiceCatalog(nextChoices);
      setChoiceCatalogInitial(cloneChoiceCatalog(nextChoices));
      if (progress.saved == null) {
        progress.saved = normalizeDetailLists(current);
      }
    } catch (cpErr) {
      restoreSavedContentTypeCore(progress.saved);
      if (progress.saved != null) {
        restoreSavedContentTypeWorkflows(progress.saved);
        setTemplates(cloneNamedObjectRefs(progress.saved.allowedTemplates));
      }
      throw cpErr;
    }
  }

  async function saveContentTypeFieldRulesSection(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): Promise<void> {
    if (!fieldRulesDirty) {
      return;
    }
    try {
      await fieldRulesRef.current?.save();
      if (progress.saved == null) {
        progress.saved = normalizeDetailLists(current);
      }
    } catch (frErr) {
      restoreSavedContentTypeCore(progress.saved);
      if (progress.saved != null) {
        restoreSavedContentTypeWorkflows(progress.saved);
        setTemplates(cloneNamedObjectRefs(progress.saved.allowedTemplates));
      }
      throw frErr;
    }
  }

  function finalizeContentTypeSave(
    progress: ContentTypeSaveProgress,
    current: ContentTypeDetail,
  ): void {
    if (
      progress.saved == null &&
      !itemExitsDirty &&
      !controlSectionDirty &&
      !fieldRulesDirty &&
      !iconDirty
    ) {
      return;
    }
    const afterSave = progress.saved ?? normalizeDetailLists(current);
    const normalized = normalizeDetailLists(afterSave);
    setDetail(normalized);
    setLabel(asContentTypeText(normalized.label));
    setLabelShown(shownContentTypeLabel(normalized.label, normalized.name));
    setDescription(asContentTypeText(normalized.description));
    setDescriptionShown(storedContentTypeDescription(asContentTypeText(normalized.description)));
    setEnabled(normalized.enabled !== false);
    setHideFromMenu(normalized.hideFromMenu === true);
    setFieldDrafts(toDrafts(normalized.fields));
    setWorkflows(
      withDefaultWorkflowFlags(normalized.allowedWorkflows, normalized.defaultWorkflow),
    );
    setTemplates(cloneNamedObjectRefs(normalized.allowedTemplates));
    setNotice(DEV_MSG.CT_SAVED);
  }

  async function handleSave() {
    const pre = runSavePrechecks();
    if (!pre.ready) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const progress: ContentTypeSaveProgress = {
      saved: null,
      workflowSaved: undefined,
      saveFallback: DEV_MSG.CT_SAVE_ERROR,
    };
    try {
      const fieldPatches = buildBaseContentTypeFieldPatches(fieldDrafts, initialDrafts);
      if (orderDirty) {
        applyContentTypeFieldOrderSequences(fieldPatches, fieldOrder, childFieldOrders);
      }
      await saveContentTypeEnabledSection(progress, pre.enabledDirty);
      await saveContentTypeHideFromMenuSection(progress);
      await saveContentTypeSearchIndexingSection(progress, pre.current);
      await saveContentTypeIconSection(progress, pre.current);
      await saveContentTypeWorkflowsSection(progress, pre.current);
      await saveContentTypeBulkSection(progress, pre.bulkNeeded, fieldPatches);
      await saveContentTypeTemplatesSection(progress, pre.current);
      await saveContentTypeItemExitsSection(progress, pre.current);
      await saveContentTypeControlSection(progress, pre.current);
      await saveContentTypeFieldRulesSection(progress, pre.current);
      finalizeContentTypeSave(progress, pre.current);
      // #8000 Edit / Save / Cancel: a successful save persists and releases
      // the lock, returning the screen to read-only. The save instant is
      // tracked locally until the server populates lastSaveTime.
      const savedAt = new Date().toISOString();
      try {
        await unlockContentType(activeKeyRef.current);
        heldLockRef.current = false;
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
      } catch (unlockErr: unknown) {
        // Save succeeded but the release failed: the server may still hold
        // the lock, so stay in edit mode — Cancel retries the release.
        // Report honestly instead of claiming "Lock released". A 404 means
        // the lock (or type) is already gone: treat as released.
        if (isApiError(unlockErr) && unlockErr.status === 404) {
          heldLockRef.current = false;
          setHeldLock(false);
          setLockConflict(null);
          setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
          setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
        } else {
          touchLastSave();
          setError(panelErrMsg(unlockErr, DEV_MSG.CT_UNLOCK_ERROR));
        }
      }
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        heldLockRef.current = false;
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(panelErrMsg(err, progress.saveFallback));
    } finally {
      setBusy(false);
    }
  }

  function descriptionSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return CT_DESC_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return CT_DESC_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return CT_DESC_MSG.CONFLICT;
    return CT_DESC_MSG.ERROR;
  }

  function labelSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return CT_LABEL_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return CT_LABEL_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return CT_LABEL_MSG.CONFLICT;
    return CT_LABEL_MSG.ERROR;
  }

  function startLabelEdit(): void {
    if (
      !heldLockRef.current ||
      !detail ||
      busy ||
      labelBusy ||
      descriptionBusy ||
      labelInflight.current ||
      descriptionInflight.current ||
      requiredInflight.current ||
      searchableInflight.current ||
      descriptionEditing ||
      requiredEditing ||
      requiredBusy ||
      searchableEditing ||
      searchableBusy
    ) {
      return;
    }
    setLabelDraft(labelShown);
    setLabelError(null);
    setLabelNotice(null);
    setLabelEditing(true);
  }

  function cancelLabelEdit(): void {
    if (labelBusy || labelInflight.current) return;
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
  }

  function handleLabelKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelLabelEdit();
    }
  }

  async function handleLabelSave(): Promise<void> {
    if (
      !canSaveContentTypeLabelEdit({
        hasDetail: detail != null,
        hasLock: heldLockRef.current,
        labelEditing,
        descriptionEditing,
        busy,
        labelBusy,
        descriptionBusy,
        labelInflight: labelInflight.current,
        descriptionInflight: descriptionInflight.current,
        requiredInflight: requiredInflight.current,
        searchableInflight: searchableInflight.current,
        requiredEditing,
        requiredBusy,
        searchableEditing,
        searchableBusy,
      })
    ) {
      return;
    }
    if (detail == null) {
      return;
    }
    const sent = contentTypeLabelWrite(detail, labelDraft);
    if (sent === "unchanged") {
      setLabelEditing(false);
      setLabelDraft("");
      setLabelError(null);
      return;
    }
    labelInflight.current = true;
    setLabelBusy(true);
    setBusy(true);
    setLabelError(null);
    setLabelNotice(null);
    const previousShown = labelShown;
    const previousLabel = label;
    try {
      const saved = await updateContentTypeDetail(activeKeyRef.current, sent);
      const accepted = savedContentTypeLabel(sent, detail, saved);
      if (accepted == null) {
        setLabel(previousLabel);
        setLabelShown(previousShown);
        setLabelError(CT_LABEL_MSG.ERROR);
        setLabelNotice(null);
        return;
      }
      setDetail({ ...detail, label: accepted });
      setLabel(accepted);
      setLabelShown(accepted);
      setLabelEditing(false);
      setLabelDraft("");
      setLabelNotice(sent.label ? CT_LABEL_MSG.SAVED : CT_LABEL_MSG.CLEARED);
      touchLastSave();
      onSaved?.();
    } catch (err: unknown) {
      setLabel(previousLabel);
      setLabelShown(previousShown);
      setLabelError(panelErrMsg(err, labelSaveFallback(err)));
      setLabelNotice(null);
    } finally {
      labelInflight.current = false;
      setLabelBusy(false);
      setBusy(false);
    }
  }

  function startDescriptionEdit(): void {
    if (
      !heldLockRef.current ||
      !detail ||
      busy ||
      descriptionBusy ||
      labelBusy ||
      descriptionInflight.current ||
      labelInflight.current ||
      requiredInflight.current ||
      searchableInflight.current ||
      labelEditing ||
      requiredEditing ||
      requiredBusy ||
      searchableEditing ||
      searchableBusy
    ) {
      return;
    }
    setDescriptionDraft(descriptionShown);
    setDescriptionError(null);
    setDescriptionNotice(null);
    setDescriptionEditing(true);
  }

  function cancelDescriptionEdit(): void {
    if (descriptionBusy || descriptionInflight.current) return;
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
  }

  function handleDescriptionKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelDescriptionEdit();
    }
  }

  async function handleDescriptionSave(): Promise<void> {
    if (
      !canSaveContentTypeDescriptionEdit({
        hasDetail: detail != null,
        hasLock: heldLockRef.current,
        descriptionEditing,
        labelEditing,
        busy,
        descriptionBusy,
        labelBusy,
        descriptionInflight: descriptionInflight.current,
        labelInflight: labelInflight.current,
        requiredInflight: requiredInflight.current,
        searchableInflight: searchableInflight.current,
        requiredEditing,
        requiredBusy,
        searchableEditing,
        searchableBusy,
      })
    ) {
      return;
    }
    if (detail == null) {
      return;
    }
    const sent = contentTypeDescriptionWrite(detail, descriptionDraft);
    if (sent === "unchanged") {
      setDescriptionEditing(false);
      setDescriptionDraft("");
      setDescriptionError(null);
      return;
    }
    descriptionInflight.current = true;
    setDescriptionBusy(true);
    setBusy(true);
    setDescriptionError(null);
    setDescriptionNotice(null);
    const previousShown = descriptionShown;
    try {
      const saved = await updateContentTypeDetail(activeKeyRef.current, sent);
      const accepted = savedContentTypeDescription(sent, detail, saved);
      if (accepted == null) {
        setDescriptionShown(previousShown);
        setDescription(previousShown);
        setDescriptionError(CT_DESC_MSG.ERROR);
        setDescriptionNotice(null);
        return;
      }
      setDetail({ ...detail, description: accepted });
      setDescriptionShown(accepted);
      setDescription(accepted);
      setDescriptionEditing(false);
      setDescriptionDraft("");
      setDescriptionNotice(accepted ? CT_DESC_MSG.SAVED : CT_DESC_MSG.CLEARED);
      touchLastSave();
      onSaved?.();
    } catch (err: unknown) {
      setDescriptionShown(previousShown);
      setDescription(previousShown);
      setDescriptionError(panelErrMsg(err, descriptionSaveFallback(err)));
      setDescriptionNotice(null);
    } finally {
      descriptionInflight.current = false;
      setDescriptionBusy(false);
      setBusy(false);
    }
  }

  function requiredSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return CT_FIELD_REQUIRED_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return CT_FIELD_REQUIRED_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return CT_FIELD_REQUIRED_MSG.CONFLICT;
    return CT_FIELD_REQUIRED_MSG.ERROR;
  }

  function startRequiredEdit(): void {
    if (
      !heldLockRef.current ||
      !detail ||
      !selectedRequiredField ||
      busy ||
      requiredBusy ||
      labelBusy ||
      descriptionBusy ||
      requiredInflight.current ||
      searchableInflight.current ||
      labelInflight.current ||
      descriptionInflight.current ||
      labelEditing ||
      descriptionEditing ||
      searchableEditing ||
      searchableBusy
    ) {
      return;
    }
    setRequiredFieldName(selectedRequiredField.name);
    setRequiredDraft(selectedRequiredField.required);
    setRequiredError(null);
    setRequiredNotice(null);
    setRequiredEditing(true);
  }

  function cancelRequiredEdit(): void {
    if (requiredBusy || requiredInflight.current) return;
    setRequiredEditing(false);
    setRequiredError(null);
  }

  function onRequiredFieldChange(name: string): void {
    const next = localRequiredFields.find((field) => field.name === name);
    setRequiredFieldName(name);
    setRequiredDraft(next?.required === true);
    setRequiredError(null);
    setRequiredNotice(null);
  }

  async function handleRequiredSave(): Promise<void> {
    if (
      !detail ||
      !requiredEditing ||
      !selectedRequiredField ||
      !heldLockRef.current ||
      busy ||
      requiredBusy ||
      labelBusy ||
      descriptionBusy ||
      requiredInflight.current ||
      searchableInflight.current ||
      labelInflight.current ||
      descriptionInflight.current ||
      labelEditing ||
      descriptionEditing ||
      searchableEditing ||
      searchableBusy
    ) {
      return;
    }
    const fieldName = selectedRequiredField.name;
    const sent = contentTypeFieldRequiredWrite(detail, fieldName, requiredDraft);
    if (sent === "unchanged") {
      setRequiredEditing(false);
      setRequiredError(null);
      return;
    }
    if (sent === "not-local") {
      setRequiredError(CT_FIELD_REQUIRED_MSG.NOT_LOCAL);
      return;
    }
    if (sent === "missing") {
      setRequiredError(CT_FIELD_REQUIRED_MSG.MISSING);
      return;
    }
    requiredInflight.current = true;
    setRequiredBusy(true);
    setBusy(true);
    setRequiredError(null);
    setRequiredNotice(null);
    try {
      const saved = await updateContentTypeDetail(activeKeyRef.current, sent);
      const accepted = savedContentTypeFieldRequired(sent, detail, saved);
      if (accepted == null) {
        setRequiredError(CT_FIELD_REQUIRED_MSG.ERROR);
        setRequiredNotice(null);
        return;
      }
      const nextDetail = contentTypeWithFieldRequired(detail, accepted);
      setDetail(nextDetail);
      setFieldDrafts((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (next[key]?.name === accepted.name) {
            next[key] = { ...next[key], required: accepted.required };
          }
        }
        return next;
      });
      setRequiredFieldName(accepted.name);
      setRequiredDraft(accepted.required);
      setRequiredEditing(false);
      setRequiredNotice(accepted.required ? CT_FIELD_REQUIRED_MSG.SAVED : CT_FIELD_REQUIRED_MSG.CLEARED);
      touchLastSave();
      onSaved?.();
    } catch (err: unknown) {
      setRequiredError(panelErrMsg(err, requiredSaveFallback(err)));
      setRequiredNotice(null);
    } finally {
      requiredInflight.current = false;
      setRequiredBusy(false);
      setBusy(false);
    }
  }

  function searchableSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return CT_FIELD_SEARCHABLE_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return CT_FIELD_SEARCHABLE_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return CT_FIELD_SEARCHABLE_MSG.CONFLICT;
    return CT_FIELD_SEARCHABLE_MSG.ERROR;
  }

  function startSearchableEdit(): void {
    if (
      !heldLockRef.current ||
      !detail ||
      !selectedSearchableField ||
      busy ||
      searchableBusy ||
      requiredBusy ||
      labelBusy ||
      descriptionBusy ||
      searchableInflight.current ||
      requiredInflight.current ||
      labelInflight.current ||
      descriptionInflight.current ||
      labelEditing ||
      descriptionEditing ||
      requiredEditing
    ) {
      return;
    }
    setSearchableFieldName(selectedSearchableField.name);
    setSearchableDraft(selectedSearchableField.searchable);
    setSearchableError(null);
    setSearchableNotice(null);
    setSearchableEditing(true);
  }

  function cancelSearchableEdit(): void {
    if (searchableBusy || searchableInflight.current) return;
    setSearchableEditing(false);
    setSearchableError(null);
  }

  function onSearchableFieldChange(name: string): void {
    const next = searchableFields.find((field) => field.name === name);
    setSearchableFieldName(name);
    setSearchableDraft(next?.searchable === true);
    setSearchableError(null);
    setSearchableNotice(null);
  }

  async function handleSearchableSave(): Promise<void> {
    if (
      !detail ||
      !searchableEditing ||
      !selectedSearchableField ||
      !heldLockRef.current ||
      busy ||
      searchableBusy ||
      requiredBusy ||
      labelBusy ||
      descriptionBusy ||
      searchableInflight.current ||
      requiredInflight.current ||
      labelInflight.current ||
      descriptionInflight.current ||
      labelEditing ||
      descriptionEditing ||
      requiredEditing
    ) {
      return;
    }
    const fieldName = selectedSearchableField.name;
    const sent = contentTypeFieldSearchableWrite(detail, fieldName, searchableDraft);
    if (sent === "unchanged") {
      setSearchableEditing(false);
      setSearchableError(null);
      return;
    }
    if (sent === "missing") {
      setSearchableError(CT_FIELD_SEARCHABLE_MSG.MISSING);
      return;
    }
    searchableInflight.current = true;
    setSearchableBusy(true);
    setBusy(true);
    setSearchableError(null);
    setSearchableNotice(null);
    try {
      const saved = await updateContentTypeDetail(activeKeyRef.current, sent);
      const accepted = savedContentTypeFieldSearchable(sent, detail, saved);
      if (accepted == null) {
        setSearchableError(CT_FIELD_SEARCHABLE_MSG.ERROR);
        setSearchableNotice(null);
        return;
      }
      const nextDetail = contentTypeWithFieldSearchable(detail, accepted);
      setDetail(nextDetail);
      setFieldDrafts((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (next[key]?.name === accepted.name) {
            next[key] = { ...next[key], searchable: accepted.searchable };
          }
        }
        return next;
      });
      setSearchableFieldName(accepted.name);
      setSearchableDraft(accepted.searchable);
      setSearchableEditing(false);
      setSearchableNotice(
        accepted.searchable ? CT_FIELD_SEARCHABLE_MSG.SAVED : CT_FIELD_SEARCHABLE_MSG.CLEARED,
      );
      touchLastSave();
      onSaved?.();
    } catch (err: unknown) {
      setSearchableError(panelErrMsg(err, searchableSaveFallback(err)));
      setSearchableNotice(null);
    } finally {
      searchableInflight.current = false;
      setSearchableBusy(false);
      setBusy(false);
    }
  }

  useEffect(() => {
    setActiveTab("fields");
  }, [idOrName]);

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-ct"
      toolbarLabel={DEV_MSG.CT_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={dirty}
      canEdit={detail != null}
      onEdit={() => void handleEdit()}
      onSave={() => void handleSave()}
      onCancel={() => void handleCancel()}
      onRetry={() => void handleEdit()}
      extra={
        <>
          <button
            type="button"
            data-testid="developer-ct-export"
            aria-label={DEV_MSG.CT_EXPORT}
            disabled={busy}
            onClick={() => void handleExport()}
            style={{
              padding: "8px 16px",
              background: "transparent",
              color: "inherit",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.CT_EXPORT}
          </button>
          <button
            type="button"
            data-testid="developer-ct-rename"
            aria-label={DEV_MSG.CT_RENAME}
            disabled={!canRename}
            onClick={() => void handleRename()}
            style={{
              padding: "8px 16px",
              background: canRename ? catalogColors.accent : catalogColors.disabled,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: canRename ? "pointer" : "not-allowed",
            }}
          >
            {DEV_MSG.CT_RENAME}
          </button>
          <button
            type="button"
            data-testid="developer-ct-delete"
            aria-label={DEV_MSG.CT_DELETE}
            disabled={busy || !heldLock || detail == null}
            onClick={requestDeleteType}
            style={{
              padding: "8px 16px",
              background: heldLock && detail != null ? "#c53030" : catalogColors.disabled,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: busy || !heldLock || detail == null ? "not-allowed" : "pointer",
              marginLeft: "auto",
            }}
          >
            {DEV_MSG.CT_DELETE}
          </button>
        </>
      }
    />
  );

  const banners = (
    <>
      {error ? (
        <div role="alert" data-testid="developer-ct-detail-error" style={{ color: catalogColors.error }}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div data-testid="developer-ct-detail-notice" style={{ color: "#276749" }}>
          {notice}
        </div>
      ) : null}
      {!error && detail == null ? (
        <div data-testid="developer-ct-detail-loading">{DEV_MSG.CT_DETAIL_LOADING}</div>
      ) : null}
    </>
  );

  const tabs: DeveloperObjectTab[] = [
    {
      id: "fields",
      label: DEV_MSG.CT_TAB_FIELDS,
      count: detail ? fieldRows.length : undefined,
      content: detail ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <section style={{ marginBottom: "16px" }} data-testid="developer-ct-fields">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_FIELDS}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.CT_FIELDS_HINT}</p>
            <button
              type="button"
              data-testid="developer-ct-field-order-reset"
              aria-label={DEV_MSG.CT_FIELD_ORDER_RESET}
              disabled={!canEdit || !orderDirty}
              onClick={resetFieldOrder}
              style={{
                ...smallBtnStyle,
                marginBottom: "8px",
                cursor: canEdit && orderDirty ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.CT_FIELD_ORDER_RESET}
            </button>
            <div
              style={{
                marginBottom: "12px",
                display: "grid",
                gridTemplateColumns: "1.2fr 1fr auto auto auto auto",
                gap: "8px",
                alignItems: "end",
              }}
            >
              <div>
                <label htmlFor="ct-field-add-name" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.CT_FIELD_NAME}
                </label>
                <input
                  id="ct-field-add-name"
                  type="text"
                  autoComplete="off"
                  data-testid="developer-ct-field-add-name"
                  style={inputStyle}
                  placeholder={DEV_MSG.CT_FIELD_NAME_PLACEHOLDER}
                  value={newFieldName}
                  disabled={!canEdit}
                  readOnly={!canEdit}
                  aria-disabled={canEdit ? undefined : true}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewFieldName(e.target.value);
                    setNotice(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (canEdit && newFieldName.trim()) {
                        void handleAddLocalField();
                      }
                    }
                  }}
                />
              </div>
              <div>
                <label htmlFor="ct-field-add-label" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.CT_FIELD_LABEL}
                </label>
                <input
                  id="ct-field-add-label"
                  type="text"
                  autoComplete="off"
                  data-testid="developer-ct-field-add-label"
                  style={inputStyle}
                  placeholder={DEV_MSG.CT_FIELD_LABEL_PLACEHOLDER}
                  value={newFieldLabel}
                  disabled={!canEdit}
                  readOnly={!canEdit}
                  aria-disabled={canEdit ? undefined : true}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewFieldLabel(e.target.value);
                    setNotice(null);
                  }}
                />
              </div>
              <div>
                <label htmlFor="ct-field-add-datatype" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.CT_FIELD_DATATYPE}
                </label>
                <select
                  id="ct-field-add-datatype"
                  data-testid="developer-ct-field-add-datatype"
                  aria-label={DEV_MSG.CT_FIELD_DATATYPE}
                  style={inputStyle}
                  value={newFieldDataType}
                  disabled={!canEdit}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewFieldDataType(e.target.value);
                    setNotice(null);
                  }}
                >
                  {LOCAL_FIELD_DATA_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ct-field-add-control" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.CT_FIELD_CONTROL}
                </label>
                <input
                  id="ct-field-add-control"
                  type="text"
                  autoComplete="off"
                  data-testid="developer-ct-field-add-control"
                  style={inputStyle}
                  placeholder={DEV_MSG.CT_FIELD_CONTROL_PLACEHOLDER}
                  value={newFieldControl}
                  disabled={!canEdit}
                  readOnly={!canEdit}
                  aria-disabled={canEdit ? undefined : true}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewFieldControl(e.target.value);
                    setNotice(null);
                  }}
                />
              </div>
              <div>
                <label htmlFor="ct-field-add-fieldset" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.CT_FIELD_FIELDSET}
                </label>
                <select
                  id="ct-field-add-fieldset"
                  data-testid="developer-ct-field-add-fieldset"
                  aria-label={DEV_MSG.CT_FIELD_FIELDSET}
                  style={inputStyle}
                  value={newFieldFieldSet}
                  disabled={!canEdit}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewFieldFieldSet(e.target.value);
                    setNotice(null);
                  }}
                >
                  <option value="">{DEV_MSG.CT_FIELD_FIELDSET_PARENT}</option>
                  {fieldSets
                    .map((fs) => fs.name || "")
                    .filter((name) => !!name)
                    .map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                </select>
              </div>
              <button
                type="button"
                data-testid="developer-ct-field-add"
                aria-label={DEV_MSG.CT_FIELD_ADD}
                disabled={!canEdit || !newFieldName.trim()}
                onClick={() => void handleAddLocalField()}
                style={{
                  ...smallBtnStyle,
                  padding: "8px 12px",
                  cursor: !canEdit || !newFieldName.trim() ? "not-allowed" : "pointer",
                }}
              >
                {DEV_MSG.CT_FIELD_ADD}
              </button>
            </div>
            <div
              style={{ overflowX: "auto" }}
              tabIndex={0}
              role="region"
              aria-label={DEV_MSG.CT_FIELDS_TABLE_REGION}
              data-testid="developer-ct-fields-scroll-region"
            >
              <table
                data-testid="developer-ct-fields-table"
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.9rem",
                }}
              >
                <thead>
                  <tr style={tableHeaderRow}>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_FIELD}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_ORIGIN}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_DATATYPE}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_CONTROL}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_REQUIRED}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_READONLY}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_OCCURRENCE}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_RULES}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_SEARCH}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_FIELDSET}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.CT_COL_ACTIONS}</th>
                  </tr>
                </thead>
                <tbody>
                  {fieldRows.map((f) => {
                    const rules: string[] = [];
                    if (f.hasValidation) rules.push(DEV_MSG.CT_RULE_VALIDATION);
                    if (f.hasVisibilityRules) rules.push(DEV_MSG.CT_RULE_VISIBILITY);
                    if (f.hasInputTranslation) rules.push(DEV_MSG.CT_RULE_IN_XFORM);
                    if (f.hasOutputTranslation) rules.push(DEV_MSG.CT_RULE_OUT_XFORM);
                    const k = fieldKey(f);
                    const draft = fieldDrafts[k];
                    const isLocal = (f.fieldType || "").toLowerCase() === "local";
                    const isShared = (f.fieldType || "").toLowerCase() === "shared";
                    return (
                      <tr
                        key={k}
                        data-testid="developer-ct-field-row"
                        data-field-name={f.name || ""}
                        data-field-origin={(f.fieldType || "").toLowerCase()}
                        style={tableRow}
                      >
                        <td style={{ padding: "8px" }}>
                          {draft && isLocal ? (
                            <input
                              type="text"
                              autoComplete="off"
                              data-testid={`developer-ct-field-label-${f.name}`}
                              aria-label={`${DEV_MSG.CT_FIELD_LABEL} ${f.name}`}
                              style={inputStyle}
                              value={draft.label}
                              disabled={!canEdit}
                              readOnly={!canEdit}
                              aria-disabled={canEdit ? undefined : true}
                              onChange={(e) => {
                                if (!canEdit) {
                                  return;
                                }
                                setFieldLabel(k, e.target.value);
                              }}
                            />
                          ) : (
                            <div>{f.label || f.name}</div>
                          )}
                          <div
                            style={{
                              fontFamily: "monospace",
                              color: catalogColors.empty,
                              fontSize: "0.85rem",
                            }}
                          >
                            {f.name}
                          </div>
                        </td>
                        <td
                          style={{ padding: "8px" }}
                          data-testid={`developer-ct-field-origin-${f.name || k}`}
                        >
                          {f.fieldType || "—"}
                        </td>
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {f.dataType || "—"}
                        </td>
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {f.control || "—"}
                        </td>
                        <td style={{ padding: "8px" }}>
                          {draft && isLocal ? (
                            <input
                              type="checkbox"
                              data-testid={`developer-ct-field-required-${f.name}`}
                              checked={draft.required}
                              disabled={!canEdit}
                              onChange={() => toggleField(k, "required")}
                              aria-label={`Required ${f.name}`}
                            />
                          ) : f.required ? (
                            DEV_MSG.YES
                          ) : (
                            DEV_MSG.NO
                          )}
                        </td>
                        <td style={{ padding: "8px" }}>
                          {f.readOnly ? DEV_MSG.YES : DEV_MSG.NO}
                        </td>
                        <td
                          style={{ padding: "8px", fontFamily: "monospace" }}
                          data-testid="developer-ct-field-occurrence"
                        >
                          {f.occurrence || "—"}
                        </td>
                        <td
                          style={{ padding: "8px", fontSize: "0.85rem", color: catalogColors.muted }}
                          data-testid="developer-ct-field-rules"
                        >
                          {rules.length > 0 ? rules.join(", ") : "—"}
                        </td>
                        <td style={{ padding: "8px" }}>
                          {draft ? (
                            <input
                              type="checkbox"
                              data-testid={`developer-ct-field-search-${f.name}`}
                              checked={draft.searchable}
                              disabled={!canEdit}
                              onChange={() => toggleField(k, "searchable")}
                              aria-label={`Searchable ${f.name}`}
                            />
                          ) : f.searchable ? (
                            DEV_MSG.YES
                          ) : (
                            DEV_MSG.NO
                          )}
                        </td>
                        <td style={{ padding: "8px", fontFamily: "monospace" }}>
                          {f.fieldSet || "—"}
                        </td>
                        <td style={{ padding: "8px" }}>
                          {!f.fieldSet && f.name ? (
                            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                              <button
                                type="button"
                                data-testid={`developer-ct-field-up-${f.name}`}
                                aria-label={`${DEV_MSG.CT_FIELD_MOVE_UP} ${f.name}`}
                                disabled={
                                  !canEdit || fieldOrder.indexOf(f.name) <= 0
                                }
                                onClick={() => moveParentField(f.name || "", -1)}
                                style={{
                                  ...smallBtnStyle,
                                  cursor: canEdit ? "pointer" : "not-allowed",
                                }}
                              >
                                {DEV_MSG.CT_FIELD_MOVE_UP}
                              </button>
                              <button
                                type="button"
                                data-testid={`developer-ct-field-down-${f.name}`}
                                aria-label={`${DEV_MSG.CT_FIELD_MOVE_DOWN} ${f.name}`}
                                disabled={
                                  !canEdit ||
                                  fieldOrder.indexOf(f.name) < 0 ||
                                  fieldOrder.indexOf(f.name) >= fieldOrder.length - 1
                                }
                                onClick={() => moveParentField(f.name || "", 1)}
                                style={{
                                  ...smallBtnStyle,
                                  cursor: canEdit ? "pointer" : "not-allowed",
                                }}
                              >
                                {DEV_MSG.CT_FIELD_MOVE_DOWN}
                              </button>
                              {isLocal ? (
                                <button
                                  type="button"
                                  data-testid={`developer-ct-field-delete-${f.name}`}
                                  aria-label={`${DEV_MSG.CT_FIELD_DELETE} ${f.name}`}
                                  disabled={!canEdit}
                                  onClick={(ev) => requestDeleteLocalField(ev, f.name || "")}
                                  style={{
                                    ...smallBtnStyle,
                                    cursor: canEdit ? "pointer" : "not-allowed",
                                  }}
                                >
                                  {DEV_MSG.CT_FIELD_DELETE}
                                </button>
                              ) : isShared && f.name ? (
                                <button
                                  type="button"
                                  data-testid={`developer-ct-field-detach-${f.name}`}
                                  aria-label={`${DEV_MSG.CT_FIELD_DETACH} ${f.name}`}
                                  disabled={!canEdit}
                                  onClick={(ev) => requestDetachSharedField(ev, f.name || "")}
                                  style={{
                                    ...smallBtnStyle,
                                    cursor: canEdit ? "pointer" : "not-allowed",
                                  }}
                                >
                                  {DEV_MSG.CT_FIELD_DETACH}
                                </button>
                              ) : null}
                            </div>
                          ) : f.fieldSet && f.name ? (
                            <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                              <button
                                type="button"
                                data-testid={`developer-ct-child-field-up-${f.name}`}
                                aria-label={`${DEV_MSG.CT_FIELD_MOVE_UP} ${f.name}`}
                                disabled={
                                  !canEdit ||
                                  ((childFieldOrders[f.fieldSet] || []).indexOf(f.name) <= 0)
                                }
                                onClick={() =>
                                  moveChildField(f.fieldSet || "", f.name || "", -1)
                                }
                                style={{
                                  ...smallBtnStyle,
                                  cursor: canEdit ? "pointer" : "not-allowed",
                                }}
                              >
                                {DEV_MSG.CT_FIELD_MOVE_UP}
                              </button>
                              <button
                                type="button"
                                data-testid={`developer-ct-child-field-down-${f.name}`}
                                aria-label={`${DEV_MSG.CT_FIELD_MOVE_DOWN} ${f.name}`}
                                disabled={
                                  !canEdit ||
                                  (childFieldOrders[f.fieldSet] || []).indexOf(f.name) < 0 ||
                                  (childFieldOrders[f.fieldSet] || []).indexOf(f.name) >=
                                    (childFieldOrders[f.fieldSet] || []).length - 1
                                }
                                onClick={() =>
                                  moveChildField(f.fieldSet || "", f.name || "", 1)
                                }
                                style={{
                                  ...smallBtnStyle,
                                  cursor: canEdit ? "pointer" : "not-allowed",
                                }}
                              >
                                {DEV_MSG.CT_FIELD_MOVE_DOWN}
                              </button>
                              {isLocal ? (
                                <button
                                  type="button"
                                  data-testid={`developer-ct-field-delete-${f.name}`}
                                  aria-label={`${DEV_MSG.CT_FIELD_DELETE} ${f.name}`}
                                  disabled={!canEdit}
                                  onClick={(ev) => requestDeleteLocalField(ev, f.name || "")}
                                  style={{
                                    ...smallBtnStyle,
                                    cursor: canEdit ? "pointer" : "not-allowed",
                                  }}
                                >
                                  {DEV_MSG.CT_FIELD_DELETE}
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <div
            style={{
              ...detailSectionGroup,
              padding: "16px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "16px",
            }}
          >
          <section
            data-testid="developer-ct-field-required"
            aria-label={CT_FIELD_REQUIRED_MSG.ACTION}
            style={{ marginBottom: "16px" }}
          >
            <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{CT_FIELD_REQUIRED_MSG.ACTION}</h3>
            <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
              {CT_FIELD_REQUIRED_MSG.HINT}
            </p>
            {selectedRequiredField ? (
              <p
                data-testid="developer-ct-field-required-text"
                data-field-name={selectedRequiredField.name}
                data-field-required={selectedRequiredField.required ? "true" : "false"}
                style={{ marginTop: 0 }}
              >
                {selectedRequiredField.name}
                {": "}
                {selectedRequiredField.required
                  ? CT_FIELD_REQUIRED_MSG.REQUIRED
                  : CT_FIELD_REQUIRED_MSG.NOT_REQUIRED}
              </p>
            ) : (
              <p data-testid="developer-ct-field-required-none" style={{ marginTop: 0 }}>
                {CT_FIELD_REQUIRED_MSG.NONE}
              </p>
            )}
            {requiredError ? (
              <div
                role="alert"
                data-testid="developer-ct-field-required-error"
                style={{ color: catalogColors.error }}
              >
                {requiredError}
              </div>
            ) : null}
            {requiredNotice ? (
              <div data-testid="developer-ct-field-required-notice" style={{ color: "#276749" }}>
                {requiredNotice}
              </div>
            ) : null}
            {requiredEditing && selectedRequiredField ? (
              <div data-testid="developer-ct-field-required-editor">
                <label htmlFor="ct-field-required-field" style={{ display: "block", marginBottom: 4 }}>
                  {CT_FIELD_REQUIRED_MSG.FIELD}
                </label>
                <select
                  id="ct-field-required-field"
                  data-testid="developer-ct-field-required-field"
                  value={selectedRequiredField.name}
                  disabled={requiredBusy}
                  onChange={(e) => onRequiredFieldChange(e.target.value)}
                  style={inputStyle}
                >
                  {localRequiredFields.map((field) => (
                    <option key={field.name} value={field.name}>
                      {field.name}
                    </option>
                  ))}
                </select>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "8px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-required-input"
                    checked={requiredDraft}
                    disabled={requiredBusy}
                    aria-label={CT_FIELD_REQUIRED_MSG.REQUIRED}
                    onChange={(e) => setRequiredDraft(e.target.checked)}
                  />
                  {CT_FIELD_REQUIRED_MSG.REQUIRED}
                </label>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                  <button
                    type="button"
                    data-testid="developer-ct-field-required-save"
                    aria-label={CT_FIELD_REQUIRED_MSG.SAVE}
                    disabled={requiredBusy}
                    onClick={() => void handleRequiredSave()}
                    style={{
                      padding: "8px 16px",
                      background: catalogColors.accent,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: requiredBusy ? "wait" : "pointer",
                    }}
                  >
                    {CT_FIELD_REQUIRED_MSG.SAVE}
                  </button>
                  <button
                    type="button"
                    data-testid="developer-ct-field-required-cancel"
                    disabled={requiredBusy}
                    onClick={cancelRequiredEdit}
                    style={smallBtnStyle}
                  >
                    {CT_FIELD_REQUIRED_MSG.CANCEL}
                  </button>
                </div>
              </div>
            ) : selectedRequiredField ? (
              <button
                type="button"
                data-testid="developer-ct-field-required-edit"
                aria-label={CT_FIELD_REQUIRED_MSG.ACTION}
                disabled={
                  !heldLock ||
                  busy ||
                  requiredBusy ||
                  labelEditing ||
                  labelBusy ||
                  descriptionEditing ||
                  descriptionBusy ||
                  searchableEditing ||
                  searchableBusy
                }
                onClick={startRequiredEdit}
                style={{
                  ...smallBtnStyle,
                  cursor: !heldLock || busy || labelEditing || descriptionEditing ? "not-allowed" : "pointer",
                }}
              >
                {CT_FIELD_REQUIRED_MSG.ACTION}
              </button>
            ) : null}
          </section>
          <section
            data-testid="developer-ct-field-searchable"
            aria-label={CT_FIELD_SEARCHABLE_MSG.ACTION}
            style={{ marginBottom: "16px" }}
          >
            <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{CT_FIELD_SEARCHABLE_MSG.ACTION}</h3>
            <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
              {CT_FIELD_SEARCHABLE_MSG.HINT}
            </p>
            {selectedSearchableField ? (
              <p
                data-testid="developer-ct-field-searchable-text"
                data-field-name={selectedSearchableField.name}
                data-field-searchable={selectedSearchableField.searchable ? "true" : "false"}
                style={{ marginTop: 0 }}
              >
                {selectedSearchableField.name}
                {": "}
                {selectedSearchableField.searchable
                  ? CT_FIELD_SEARCHABLE_MSG.SEARCHABLE
                  : CT_FIELD_SEARCHABLE_MSG.NOT_SEARCHABLE}
              </p>
            ) : (
              <p data-testid="developer-ct-field-searchable-none" style={{ marginTop: 0 }}>
                {CT_FIELD_SEARCHABLE_MSG.NONE}
              </p>
            )}
            {searchableError ? (
              <div
                role="alert"
                data-testid="developer-ct-field-searchable-error"
                style={{ color: catalogColors.error }}
              >
                {searchableError}
              </div>
            ) : null}
            {searchableNotice ? (
              <div data-testid="developer-ct-field-searchable-notice" style={{ color: "#276749" }}>
                {searchableNotice}
              </div>
            ) : null}
            {searchableEditing && selectedSearchableField ? (
              <div data-testid="developer-ct-field-searchable-editor">
                <label htmlFor="ct-field-searchable-field" style={{ display: "block", marginBottom: 4 }}>
                  {CT_FIELD_SEARCHABLE_MSG.FIELD}
                </label>
                <select
                  id="ct-field-searchable-field"
                  data-testid="developer-ct-field-searchable-field"
                  value={selectedSearchableField.name}
                  disabled={searchableBusy}
                  onChange={(e) => onSearchableFieldChange(e.target.value)}
                  style={inputStyle}
                >
                  {searchableFields.map((field) => (
                    <option key={field.name} value={field.name}>
                      {field.name}
                    </option>
                  ))}
                </select>
                <label style={{ display: "flex", gap: "8px", alignItems: "center", marginTop: "8px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-searchable-input"
                    checked={searchableDraft}
                    disabled={searchableBusy}
                    aria-label={CT_FIELD_SEARCHABLE_MSG.SEARCHABLE}
                    onChange={(e) => setSearchableDraft(e.target.checked)}
                  />
                  {CT_FIELD_SEARCHABLE_MSG.SEARCHABLE}
                </label>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                  <button
                    type="button"
                    data-testid="developer-ct-field-searchable-save"
                    aria-label={CT_FIELD_SEARCHABLE_MSG.SAVE}
                    disabled={searchableBusy}
                    onClick={() => void handleSearchableSave()}
                    style={{
                      padding: "8px 16px",
                      background: catalogColors.accent,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: searchableBusy ? "wait" : "pointer",
                    }}
                  >
                    {CT_FIELD_SEARCHABLE_MSG.SAVE}
                  </button>
                  <button
                    type="button"
                    data-testid="developer-ct-field-searchable-cancel"
                    disabled={searchableBusy}
                    onClick={cancelSearchableEdit}
                    style={smallBtnStyle}
                  >
                    {CT_FIELD_SEARCHABLE_MSG.CANCEL}
                  </button>
                </div>
              </div>
            ) : selectedSearchableField ? (
              <button
                type="button"
                data-testid="developer-ct-field-searchable-edit"
                aria-label={CT_FIELD_SEARCHABLE_MSG.ACTION}
                disabled={
                  !heldLock ||
                  busy ||
                  searchableBusy ||
                  requiredEditing ||
                  requiredBusy ||
                  labelEditing ||
                  labelBusy ||
                  descriptionEditing ||
                  descriptionBusy
                }
                onClick={startSearchableEdit}
                style={{
                  ...smallBtnStyle,
                  cursor:
                    !heldLock || busy || requiredEditing || labelEditing || descriptionEditing
                      ? "not-allowed"
                      : "pointer",
                }}
              >
                {CT_FIELD_SEARCHABLE_MSG.ACTION}
              </button>
            ) : null}
          </section>
          </div>
        </div>
      ) : null,
    },
    {
      id: "field-config",
      label: DEV_MSG.CT_TAB_FIELD_CONFIG,
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <section style={{ marginBottom: "16px" }} data-testid="developer-ct-control-props">
        <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_CONTROL_PROPS}</h3>
        <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
          {DEV_MSG.CT_CONTROL_PROPS_HINT}
        </p>
        <div style={{ marginBottom: "12px" }}>
          <label htmlFor="ct-cp-field" style={{ display: "block", marginBottom: 4 }}>
            {DEV_MSG.CT_CONTROL_PROPS_FIELD}
          </label>
          <select
            id="ct-cp-field"
            data-testid="developer-ct-cp-field"
            aria-label={DEV_MSG.CT_CONTROL_PROPS_FIELD}
            style={inputStyle}
            value={selectedFieldName}
            disabled={busy || detail == null || controlSectionDirty}
            onChange={(e) => {
              if (busy || detail == null || controlSectionDirty) {
                return;
              }
              setSelectedFieldName(e.target.value);
              setNotice(null);
            }}
          >
            {fieldRows.filter((f) => !!f.name).length === 0 ? (
              <option value="">{DEV_MSG.CT_CONTROL_PROPS_NO_FIELD}</option>
            ) : (
              fieldRows
                .filter((f) => !!f.name)
                .map((f) => (
                  <option key={fieldKey(f)} value={f.name}>
                    {f.label ? `${f.label} (${f.name})` : f.name}
                  </option>
                ))
            )}
          </select>
        </div>
        {(() => {
          const selField = fieldRows.find((f) => f.name === selectedFieldName);
          const selKey = selField ? fieldKey(selField) : "";
          const selDraft = selKey ? fieldDrafts[selKey] : undefined;
          if (!selField || !selDraft) return null;
          const localEdit = canEdit && selDraft.local;
          return (
            <section
              data-testid="developer-ct-field-properties"
              style={{
                marginBottom: "16px",
                padding: "12px",
                border: "1px solid var(--border-subtle, #334155)",
                borderRadius: "6px",
              }}
            >
              <h4 style={{ fontSize: "0.95rem", marginTop: 0 }}>{DEV_MSG.CT_FIELD_PROPS}</h4>
              <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.CT_FIELD_PROPS_HINT}
              </p>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(12rem, 1fr))",
                  gap: "10px",
                  marginBottom: "10px",
                }}
              >
                <div>
                  <label htmlFor="ct-fp-storage-size" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.CT_FIELD_PROP_STORAGE_SIZE}
                  </label>
                  <input
                    id="ct-fp-storage-size"
                    type="text"
                    autoComplete="off"
                    data-testid="developer-ct-field-prop-storage-size"
                    style={inputStyle}
                    value={selDraft.storageSize}
                    disabled
                    readOnly
                  />
                </div>
                <div>
                  <label htmlFor="ct-fp-default-value" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.CT_FIELD_PROP_DEFAULT_VALUE}
                  </label>
                  <input
                    id="ct-fp-default-value"
                    type="text"
                    autoComplete="off"
                    data-testid="developer-ct-field-prop-default-value"
                    style={inputStyle}
                    value={selDraft.defaultValue}
                    disabled={!localEdit}
                    readOnly={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { defaultValue: e.target.value });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="ct-fp-mime-mode" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.CT_FIELD_PROP_MIME_MODE}
                  </label>
                  <select
                    id="ct-fp-mime-mode"
                    data-testid="developer-ct-field-prop-mime-mode"
                    style={inputStyle}
                    value={selDraft.mimeTypeMode}
                    disabled={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      const nextMode = e.target.value;
                      updateFieldDraft(selKey, {
                        mimeTypeMode: nextMode,
                        mimeTypeValue: nextMode === "default" ? "" : selDraft.mimeTypeValue,
                      });
                    }}
                  >
                    <option value="default">{DEV_MSG.CT_FIELD_PROP_MIME_DEFAULT}</option>
                    <option value="fromSelection">{DEV_MSG.CT_FIELD_PROP_MIME_SELECTION}</option>
                    <option value="fromExtField">{DEV_MSG.CT_FIELD_PROP_MIME_EXT_FIELD}</option>
                    <option value="fromMimeTypeField">
                      {DEV_MSG.CT_FIELD_PROP_MIME_TYPE_FIELD}
                    </option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ct-fp-mime-value" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.CT_FIELD_PROP_MIME_VALUE}
                  </label>
                  <input
                    id="ct-fp-mime-value"
                    type="text"
                    autoComplete="off"
                    data-testid="developer-ct-field-prop-mime-value"
                    style={inputStyle}
                    value={selDraft.mimeTypeValue}
                    disabled={!localEdit || selDraft.mimeTypeMode === "default"}
                    readOnly={!localEdit || selDraft.mimeTypeMode === "default"}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { mimeTypeValue: e.target.value });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="ct-fp-mnemonic" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.CT_FIELD_PROP_MNEMONIC}
                  </label>
                  <input
                    id="ct-fp-mnemonic"
                    type="text"
                    maxLength={1}
                    autoComplete="off"
                    data-testid="developer-ct-field-prop-mnemonic"
                    style={inputStyle}
                    value={selDraft.mnemonic}
                    disabled={!localEdit}
                    readOnly={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { mnemonic: e.target.value.slice(0, 1) });
                    }}
                  />
                </div>
                <div>
                  <label htmlFor="ct-fp-error-label" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.CT_FIELD_PROP_ERROR_LABEL}
                  </label>
                  <input
                    id="ct-fp-error-label"
                    type="text"
                    autoComplete="off"
                    data-testid="developer-ct-field-prop-error-label"
                    style={inputStyle}
                    value={selDraft.errorLabel}
                    disabled={!localEdit}
                    readOnly={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { errorLabel: e.target.value });
                    }}
                  />
                </div>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "16px" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-show-summary"
                    checked={selDraft.showInSummary}
                    disabled={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { showInSummary: e.target.checked });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_SHOW_SUMMARY}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-show-preview"
                    checked={selDraft.showInPreview}
                    disabled={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { showInPreview: e.target.checked });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_SHOW_PREVIEW}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-show-clear-binary"
                    checked={selDraft.showClearBinary}
                    disabled={!localEdit}
                    onChange={(e) => {
                      if (!localEdit) return;
                      updateFieldDraft(selKey, { showClearBinary: e.target.checked });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_SHOW_CLEAR_BINARY}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-multi-field-query"
                    checked={selDraft.includeInMultiFieldQuery}
                    disabled={!canEdit}
                    onChange={(e) => {
                      if (!canEdit) return;
                      updateFieldDraft(selKey, {
                        includeInMultiFieldQuery: e.target.checked,
                        visibleToGlobalQuery: e.target.checked,
                      });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_MULTI_FIELD_QUERY}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-enable-transformation"
                    checked={selDraft.enableTransformation}
                    disabled={!canEdit}
                    onChange={(e) => {
                      if (!canEdit) return;
                      updateFieldDraft(selKey, { enableTransformation: e.target.checked });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_ENABLE_TRANSFORMATION}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-tokenize-search"
                    checked={selDraft.tokenizeSearchContent}
                    disabled={!canEdit}
                    onChange={(e) => {
                      if (!canEdit) return;
                      updateFieldDraft(selKey, { tokenizeSearchContent: e.target.checked });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_TOKENIZE_SEARCH}
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    data-testid="developer-ct-field-prop-user-customizable"
                    checked={selDraft.userCustomizable}
                    disabled={!canEdit}
                    onChange={(e) => {
                      if (!canEdit) return;
                      updateFieldDraft(selKey, { userCustomizable: e.target.checked });
                    }}
                  />
                  {DEV_MSG.CT_FIELD_PROP_USER_CUSTOMIZABLE}
                </label>
              </div>
            </section>
          );
        })()}
        {controlName ? (
          <p
            data-testid="developer-ct-cp-control"
            style={{ color: catalogColors.muted, fontSize: "0.9rem", fontFamily: "monospace" }}
          >
            {DEV_MSG.CT_CONTROL_PROPS_CONTROL}: {controlName}
          </p>
        ) : null}
        {controlPropsError ? (
          <p
            role="status"
            data-testid="developer-ct-cp-error"
            style={{ color: catalogColors.error }}
          >
            {controlPropsError}
          </p>
        ) : null}
        {controlPropsLoading ? (
          <p data-testid="developer-ct-cp-loading" style={{ color: catalogColors.muted }}>
            {DEV_MSG.CT_CONTROL_PROPS_LOADING}
          </p>
        ) : null}
        {!controlPropsLoading && selectedFieldName && controlProps.length === 0 ? (
          <p style={{ color: catalogColors.empty }} data-testid="developer-ct-cp-empty">
            {DEV_MSG.CT_CONTROL_PROPS_EMPTY}
          </p>
        ) : null}
        {!controlPropsLoading && controlProps.length > 0 ? (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {controlProps.map((p, i) => (
              <li
                key={`${p.name || "prop"}-${i}`}
                data-testid={`developer-ct-cp-row-${i}`}
                style={{
                  ...tableRow,
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr auto",
                  gap: 8,
                  alignItems: "center",
                  padding: "6px 0",
                }}
              >
                <span
                  data-testid={`developer-ct-cp-name-${i}`}
                  style={{ fontFamily: "monospace" }}
                >
                  {p.name}
                </span>
                <input
                  type="text"
                  data-testid={`developer-ct-cp-value-${i}`}
                  aria-label={`${DEV_MSG.CT_CONTROL_PROPS_VALUE} ${p.name || i}`}
                  style={inputStyle}
                  value={p.value || ""}
                  disabled={!canEdit}
                  readOnly={!canEdit}
                  onChange={(e) => setControlPropValue(i, e.target.value)}
                />
                <button
                  type="button"
                  data-testid={`developer-ct-cp-remove-${i}`}
                  aria-label={`${DEV_MSG.CT_ASSOC_REMOVE} ${p.name || i}`}
                  disabled={!canEdit}
                  onClick={() => removeControlProp(i)}
                  style={{
                    ...smallBtnStyle,
                    cursor: canEdit ? "pointer" : "not-allowed",
                  }}
                >
                  {DEV_MSG.CT_ASSOC_REMOVE}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div
          style={{
            marginTop: "12px",
            display: "grid",
            gridTemplateColumns: "1fr 1fr auto",
            gap: "8px",
            alignItems: "end",
          }}
        >
          <div>
            <label htmlFor="ct-cp-add-name" style={{ display: "block", marginBottom: 4 }}>
              {DEV_MSG.CT_CONTROL_PROPS_NAME}
            </label>
            <input
              id="ct-cp-add-name"
              type="text"
              autoComplete="off"
              data-testid="developer-ct-cp-add-name"
              style={inputStyle}
              placeholder={DEV_MSG.CT_CONTROL_PROPS_NAME_PLACEHOLDER}
              value={newPropName}
              disabled={!canEdit}
              readOnly={!canEdit}
              aria-disabled={canEdit ? undefined : true}
              onChange={(e) => {
                if (!canEdit) {
                  return;
                }
                setNewPropName(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (canEdit) {
                    addControlProp();
                  }
                }
              }}
            />
          </div>
          <div>
            <label htmlFor="ct-cp-add-value" style={{ display: "block", marginBottom: 4 }}>
              {DEV_MSG.CT_CONTROL_PROPS_VALUE}
            </label>
            <input
              id="ct-cp-add-value"
              type="text"
              autoComplete="off"
              data-testid="developer-ct-cp-add-value"
              style={inputStyle}
              placeholder={DEV_MSG.CT_CONTROL_PROPS_VALUE_PLACEHOLDER}
              value={newPropValue}
              disabled={!canEdit}
              readOnly={!canEdit}
              aria-disabled={canEdit ? undefined : true}
              onChange={(e) => {
                if (!canEdit) {
                  return;
                }
                setNewPropValue(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (canEdit) {
                    addControlProp();
                  }
                }
              }}
            />
          </div>
          <button
            type="button"
            data-testid="developer-ct-cp-add"
            disabled={!canEdit || !newPropName.trim()}
            onClick={addControlProp}
            style={{
              ...smallBtnStyle,
              padding: "8px 12px",
              cursor: !canEdit || !newPropName.trim() ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.CT_ASSOC_ADD}
          </button>
        </div>
        <ContentTypeFieldChoicesSection
          catalog={choiceCatalog}
          canEdit={canEdit}
          onChange={(next) => {
            if (!canEdit) {
              return;
            }
            setChoiceCatalog(next);
            setNotice(null);
          }}
        />
      </section>
          {detail ? (
            <>
          <ContentTypeFieldRulesSection
            ref={fieldRulesRef}
            idOrName={activeKey}
            fields={fieldRows}
            canEdit={canEdit}
            onDirtyChange={setFieldRulesDirty}
            onLockLost={() => {
              heldLockRef.current = false;
              setHeldLock(false);
            }}
          />
            </>
          ) : null}
        </div>
      ),
    },
    {
      id: "child-sets",
      label: DEV_MSG.CT_TAB_CHILD_SETS,
      count: detail ? fieldSets.length : undefined,
      content: detail ? (
        <section
          style={{ ...detailSectionGroup, padding: "16px" }}
          data-testid="developer-ct-fieldset-section"
        >
          <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{DEV_MSG.CT_CHILD_SETS}</h3>
          <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
            {DEV_MSG.CT_FIELDSET_HINT}
          </p>
          {fieldSets.length === 0 ? (
            <p style={{ color: catalogColors.empty, margin: 0 }}>{DEV_MSG.CT_FIELDSET_NONE}</p>
          ) : (
            <ul
              data-testid="developer-ct-child-sets"
              style={{ listStyle: "none", padding: 0, margin: 0 }}
            >
              {fieldSets.map((fs, index) => {
                const name = fs.name || "";
                const draft: FieldSetDraft = fieldSetDrafts[name] ?? {
                  label: fs.label || `${name}:`,
                  errorLabel: fs.errorLabel || "",
                  repeatability: fs.repeatability || "zeroOrMore",
                  count: fs.count != null ? String(fs.count) : "1",
                };
                return (
                  <li
                    key={name}
                    data-testid={`developer-ct-fieldset-row-${name}`}
                    data-fieldset-name={name}
                    style={{ ...tableRow, padding: "8px 0" }}
                  >
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontWeight: 600,
                        marginBottom: "6px",
                      }}
                    >
                      {name}
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                        gap: "8px",
                        alignItems: "end",
                      }}
                    >
                      <div>
                        <label
                          htmlFor={`ct-fieldset-label-${name}`}
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DEV_MSG.CT_FIELDSET_LABEL}
                        </label>
                        <input
                          id={`ct-fieldset-label-${name}`}
                          type="text"
                          autoComplete="off"
                          data-testid={`developer-ct-fieldset-label-${name}`}
                          style={inputStyle}
                          value={draft.label}
                          disabled={!canEdit}
                          readOnly={!canEdit}
                          aria-disabled={canEdit ? undefined : true}
                          onChange={(e) => {
                            if (!canEdit) {
                              return;
                            }
                            setFieldSetDraft(name, draft, { label: e.target.value });
                          }}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`ct-fieldset-error-${name}`}
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DEV_MSG.CT_FIELDSET_ERROR_LABEL}
                        </label>
                        <input
                          id={`ct-fieldset-error-${name}`}
                          type="text"
                          autoComplete="off"
                          data-testid={`developer-ct-fieldset-error-${name}`}
                          style={inputStyle}
                          value={draft.errorLabel}
                          disabled={!canEdit}
                          readOnly={!canEdit}
                          aria-disabled={canEdit ? undefined : true}
                          onChange={(e) => {
                            if (!canEdit) {
                              return;
                            }
                            setFieldSetDraft(name, draft, { errorLabel: e.target.value });
                          }}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`ct-fieldset-repeat-${name}`}
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DEV_MSG.CT_FIELDSET_REPEATABILITY}
                        </label>
                        <select
                          id={`ct-fieldset-repeat-${name}`}
                          data-testid={`developer-ct-fieldset-repeatability-${name}`}
                          aria-label={DEV_MSG.CT_FIELDSET_REPEATABILITY}
                          style={inputStyle}
                          value={draft.repeatability}
                          disabled={!canEdit}
                          onChange={(e) => {
                            if (!canEdit) {
                              return;
                            }
                            setFieldSetDraft(name, draft, {
                              repeatability: e.target.value,
                            });
                          }}
                        >
                          {FIELDSET_REPEATABILITY_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>
                      {draft.repeatability === "count" ? (
                        <div>
                          <label
                            htmlFor={`ct-fieldset-count-${name}`}
                            style={{ display: "block", marginBottom: 4 }}
                          >
                            {DEV_MSG.CT_FIELDSET_COUNT}
                          </label>
                          <input
                            id={`ct-fieldset-count-${name}`}
                            type="number"
                            min={1}
                            data-testid={`developer-ct-fieldset-count-${name}`}
                            style={inputStyle}
                            value={draft.count}
                            disabled={!canEdit}
                            readOnly={!canEdit}
                            aria-disabled={canEdit ? undefined : true}
                            onChange={(e) => {
                              if (!canEdit) {
                                return;
                              }
                              setFieldSetDraft(name, draft, { count: e.target.value });
                            }}
                          />
                        </div>
                      ) : null}
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          data-testid={`developer-ct-fieldset-save-${name}`}
                          disabled={!canEdit || busy}
                          onClick={() => void handleUpdateFieldSet(name, draft)}
                          style={{
                            ...smallBtnStyle,
                            cursor: canEdit && !busy ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.CT_FIELDSET_UPDATE}
                        </button>
                        <button
                          type="button"
                          data-testid={`developer-ct-fieldset-up-${name}`}
                          aria-label={`${DEV_MSG.CT_FIELDSET_MOVE_UP} ${name}`}
                          disabled={!canEdit || busy || index <= 0}
                          onClick={() => void handleMoveFieldSet(name, index - 1)}
                          style={{
                            ...smallBtnStyle,
                            cursor: canEdit && !busy && index > 0 ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.CT_FIELDSET_MOVE_UP}
                        </button>
                        <button
                          type="button"
                          data-testid={`developer-ct-fieldset-down-${name}`}
                          aria-label={`${DEV_MSG.CT_FIELDSET_MOVE_DOWN} ${name}`}
                          disabled={!canEdit || busy || index >= fieldSets.length - 1}
                          onClick={() => void handleMoveFieldSet(name, index + 1)}
                          style={{
                            ...smallBtnStyle,
                            cursor:
                              canEdit && !busy && index < fieldSets.length - 1
                                ? "pointer"
                                : "not-allowed",
                          }}
                        >
                          {DEV_MSG.CT_FIELDSET_MOVE_DOWN}
                        </button>
                        <button
                          type="button"
                          data-testid={`developer-ct-fieldset-delete-${name}`}
                          disabled={!canEdit || busy}
                          onClick={(ev) => requestDeleteFieldSet(ev, name)}
                          style={{
                            ...smallBtnStyle,
                            cursor: canEdit && !busy ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.CT_FIELD_DELETE}
                        </button>
                      </div>
                      <div style={{ display: "flex", gap: "6px", alignItems: "end" }}>
                        <div style={{ flex: 1 }}>
                          <label
                            htmlFor={`ct-fieldset-rename-${name}`}
                            style={{ display: "block", marginBottom: 4 }}
                          >
                            {DEV_MSG.CT_FIELDSET_RENAME_PLACEHOLDER}
                          </label>
                          <input
                            id={`ct-fieldset-rename-${name}`}
                            type="text"
                            autoComplete="off"
                            data-testid={`developer-ct-fieldset-rename-input-${name}`}
                            style={inputStyle}
                            placeholder={DEV_MSG.CT_FIELDSET_RENAME_PLACEHOLDER}
                            value={fieldSetRenameDrafts[name] ?? ""}
                            disabled={!canEdit}
                            readOnly={!canEdit}
                            aria-disabled={canEdit ? undefined : true}
                            onChange={(e) => {
                              if (!canEdit) {
                                return;
                              }
                              const value = e.target.value;
                              setFieldSetRenameDrafts((prev) => ({ ...prev, [name]: value }));
                              setNotice(null);
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          data-testid={`developer-ct-fieldset-rename-${name}`}
                          disabled={
                            !canEdit ||
                            busy ||
                            !(fieldSetRenameDrafts[name] || "").trim() ||
                            (fieldSetRenameDrafts[name] || "").trim() === name
                          }
                          onClick={() => void handleRenameFieldSet(name)}
                          style={{
                            ...smallBtnStyle,
                            cursor: canEdit && !busy ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.CT_FIELDSET_RENAME}
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div
            style={{
              marginTop: "16px",
              paddingTop: "12px",
              borderTop: `1px solid ${catalogColors.rowBorder}`,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "8px",
              alignItems: "end",
            }}
            data-testid="developer-ct-fieldset-add-form"
          >
            <div>
              <label
                htmlFor="ct-fieldset-add-name"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DEV_MSG.CT_FIELDSET_NAME}
              </label>
              <input
                id="ct-fieldset-add-name"
                type="text"
                autoComplete="off"
                data-testid="developer-ct-fieldset-add-name"
                style={inputStyle}
                placeholder={DEV_MSG.CT_FIELDSET_NAME_PLACEHOLDER}
                value={newFieldSetName}
                disabled={!canEdit}
                readOnly={!canEdit}
                aria-disabled={canEdit ? undefined : true}
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  setNewFieldSetName(e.target.value);
                  setNotice(null);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="ct-fieldset-add-label"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DEV_MSG.CT_FIELDSET_LABEL}
              </label>
              <input
                id="ct-fieldset-add-label"
                type="text"
                autoComplete="off"
                data-testid="developer-ct-fieldset-add-label"
                style={inputStyle}
                value={newFieldSetLabel}
                disabled={!canEdit}
                readOnly={!canEdit}
                aria-disabled={canEdit ? undefined : true}
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  setNewFieldSetLabel(e.target.value);
                  setNotice(null);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="ct-fieldset-add-error"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DEV_MSG.CT_FIELDSET_ERROR_LABEL}
              </label>
              <input
                id="ct-fieldset-add-error"
                type="text"
                autoComplete="off"
                data-testid="developer-ct-fieldset-add-error"
                style={inputStyle}
                value={newFieldSetErrorLabel}
                disabled={!canEdit}
                readOnly={!canEdit}
                aria-disabled={canEdit ? undefined : true}
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  setNewFieldSetErrorLabel(e.target.value);
                  setNotice(null);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="ct-fieldset-add-initial"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DEV_MSG.CT_FIELDSET_INITIAL_FIELD}
              </label>
              <input
                id="ct-fieldset-add-initial"
                type="text"
                autoComplete="off"
                data-testid="developer-ct-fieldset-add-field-name"
                style={inputStyle}
                placeholder={DEV_MSG.CT_FIELDSET_INITIAL_FIELD_PLACEHOLDER}
                value={newFieldSetInitialField}
                disabled={!canEdit}
                readOnly={!canEdit}
                aria-disabled={canEdit ? undefined : true}
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  setNewFieldSetInitialField(e.target.value);
                  setNotice(null);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="ct-fieldset-add-repeat"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DEV_MSG.CT_FIELDSET_REPEATABILITY}
              </label>
              <select
                id="ct-fieldset-add-repeat"
                data-testid="developer-ct-fieldset-add-repeatability"
                aria-label={DEV_MSG.CT_FIELDSET_REPEATABILITY}
                style={inputStyle}
                value={newFieldSetRepeatability}
                disabled={!canEdit}
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  setNewFieldSetRepeatability(e.target.value);
                  setNotice(null);
                }}
              >
                {FIELDSET_REPEATABILITY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            {newFieldSetRepeatability === "count" ? (
              <div>
                <label
                  htmlFor="ct-fieldset-add-count"
                  style={{ display: "block", marginBottom: 4 }}
                >
                  {DEV_MSG.CT_FIELDSET_COUNT}
                </label>
                <input
                  id="ct-fieldset-add-count"
                  type="number"
                  min={1}
                  data-testid="developer-ct-fieldset-add-count"
                  style={inputStyle}
                  value={newFieldSetCount}
                  disabled={!canEdit}
                  readOnly={!canEdit}
                  aria-disabled={canEdit ? undefined : true}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewFieldSetCount(e.target.value);
                    setNotice(null);
                  }}
                />
              </div>
            ) : null}
            <button
              type="button"
              data-testid="developer-ct-fieldset-add"
              disabled={!canEdit || busy || !newFieldSetName.trim()}
              onClick={() => void handleAddFieldSet()}
              style={{
                ...smallBtnStyle,
                padding: "8px 12px",
                cursor:
                  canEdit && !busy && newFieldSetName.trim() ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.CT_FIELDSET_ADD}
            </button>
          </div>
        </section>
      ) : null,
    },
    {
      id: "associations",
      label: DEV_MSG.CT_TAB_ASSOCIATIONS,
      count: templates.length + (detail ? workflows.length : 0),
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ ...detailSectionGroup, padding: "16px" }}>
      <section style={{ marginBottom: "16px" }} data-testid="developer-ct-templates">
        <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_TEMPLATES}</h3>
        <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.CT_TEMPLATES_HINT}</p>
        {detail == null ? null : templates.length === 0 ? (
          <p style={{ color: catalogColors.empty }} data-testid="developer-ct-tpl-empty">
            {DEV_MSG.CT_NONE}
          </p>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {templates.map((t, i) => (
              <li
                key={refKey(t, i)}
                data-testid={`developer-ct-tpl-row-${i}`}
                style={{
                  ...tableRow,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "6px 0",
                }}
              >
                <span>
                  {t.label || t.name}
                  {t.name ? (
                    <span
                      style={{
                        fontFamily: "monospace",
                        color: catalogColors.empty,
                        marginLeft: "8px",
                        fontSize: "0.85rem",
                      }}
                    >
                      {t.name}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  data-testid={`developer-ct-tpl-remove-${i}`}
                  aria-label={`Remove template ${t.name || t.label}`}
                  disabled={!canEdit}
                  onClick={() => removeTemplate(i)}
                  style={{
                    ...smallBtnStyle,
                    marginLeft: "auto",
                    cursor: canEdit ? "pointer" : "not-allowed",
                  }}
                >
                  {DEV_MSG.CT_ASSOC_REMOVE}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div
          style={{
            marginTop: "12px",
            display: "grid",
            gridTemplateColumns: "1fr auto",
            gap: "8px",
            alignItems: "end",
          }}
        >
          <div>
            <label htmlFor="ct-tpl-add" style={{ display: "block", marginBottom: 4 }}>
              {DEV_MSG.CT_TEMPLATES}
            </label>
            <input
              id="ct-tpl-add"
              type="text"
              autoComplete="off"
              data-testid="developer-ct-tpl-add-name"
              style={inputStyle}
              placeholder={DEV_MSG.CT_TPL_NAME_PLACEHOLDER}
              value={newTplName}
              onChange={(e) => {
                if (!canEdit) {
                  return;
                }
                setNewTplName(e.target.value);
              }}
              disabled={!canEdit}
              aria-disabled={canEdit ? undefined : true}
              readOnly={!canEdit}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (canEdit) {
                    addTemplate();
                  }
                }
              }}
            />
          </div>
          <button
            type="button"
            data-testid="developer-ct-tpl-add"
            disabled={!canEdit || !newTplName.trim()}
            onClick={addTemplate}
            style={{
              ...smallBtnStyle,
              padding: "8px 12px",
              cursor: !canEdit || !newTplName.trim() ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.CT_ASSOC_ADD}
          </button>
        </div>
      </section>
          </div>
          {detail ? (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <section style={{ marginBottom: "16px" }} data-testid="developer-ct-workflows">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_WORKFLOWS}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.CT_WORKFLOWS_HINT}</p>
            {workflows.length === 0 ? (
              <p style={{ color: catalogColors.empty }} data-testid="developer-ct-wf-empty">
                {DEV_MSG.CT_NONE}
              </p>
            ) : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {workflows.map((w, i) => (
                  <li
                    key={refKey(w, i)}
                    data-testid={`developer-ct-wf-row-${i}`}
                    style={{ ...tableRow, display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: "6px 0"  }}
                  >
                    <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <input
                        type="radio"
                        name="ct-default-wf"
                        data-testid={`developer-ct-wf-default-${i}`}
                        checked={!!w.isDefault}
                        disabled={!canEdit}
                        onChange={() => setDefaultWorkflow(i)}
                        aria-label={`${DEV_MSG.CT_SET_DEFAULT} ${w.label || w.name}`}
                      />
                      <span style={{ fontSize: "0.85rem", color: catalogColors.muted }}>
                        {DEV_MSG.CT_SET_DEFAULT}
                      </span>
                    </label>
                    <span>
                      {w.label || w.name}
                      {w.name ? (
                        <span
                          style={{
                            fontFamily: "monospace",
                            color: catalogColors.empty,
                            marginLeft: "8px",
                            fontSize: "0.85rem",
                          }}
                        >
                          {w.name}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      data-testid={`developer-ct-wf-remove-${i}`}
                      aria-label={`Remove workflow ${w.name || w.label}`}
                      disabled={!canEdit}
                      onClick={() => removeWorkflow(i)}
                      style={{
                        ...smallBtnStyle,
                        marginLeft: "auto",
                        cursor: canEdit ? "pointer" : "not-allowed",
                      }}
                    >
                      {DEV_MSG.CT_ASSOC_REMOVE}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div
              style={{
                marginTop: "12px",
                display: "grid",
                gridTemplateColumns: "1fr auto",
                gap: "8px",
                alignItems: "end",
              }}
            >
              <div>
                <label htmlFor="ct-wf-add" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.CT_WORKFLOWS}
                </label>
                <input
                  id="ct-wf-add"
                  data-testid="developer-ct-wf-add-name"
                  style={inputStyle}
                  placeholder={DEV_MSG.CT_WF_NAME_PLACEHOLDER}
                  value={newWfName}
                  onChange={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    setNewWfName(e.target.value);
                  }}
                  disabled={!canEdit}
                  aria-disabled={!canEdit}
                  onKeyDown={(e) => {
                    if (!canEdit) {
                      return;
                    }
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addWorkflow();
                    }
                  }}
                />
              </div>
              <button
                type="button"
                data-testid="developer-ct-wf-browse"
                disabled={!canEdit}
                onClick={(ev) => {
                  if (!canEdit) {
                    return;
                  }
                  captureDialogOpener(ev.currentTarget);
                  setWfDialogOpen(true);
                }}
                style={{
                  ...smallBtnStyle,
                  padding: "8px 12px",
                  cursor: canEdit ? "pointer" : "not-allowed",
                }}
              >
                {DEV_MSG.CT_WF_BROWSE}
              </button>
              <button
                type="button"
                data-testid="developer-ct-wf-add"
                disabled={!canEdit || !newWfName.trim()}
                onClick={addWorkflow}
                style={{
                  ...smallBtnStyle,
                  padding: "8px 12px",
                  cursor: !canEdit || !newWfName.trim() ? "not-allowed" : "pointer",
                }}
              >
                {DEV_MSG.CT_ASSOC_ADD}
              </button>
            </div>
          </section>

          <ContentTypeIncludeFieldSection
            idOrName={activeKey}
            existingFields={fieldRows}
            canEdit={canEdit}
            onBusy={setBusy}
            onIncluded={(updated) => {
              const normalized = normalizeDetailLists(updated);
              setDetail((prev) =>
                prev
                  ? {
                      ...prev,
                      fields: normalized.fields,
                      childFieldSets: normalized.childFieldSets,
                    }
                  : normalized,
              );
              setFieldDrafts(toDrafts(normalized.fields));
              const firstIncluded = normalizeContentTypeFields(normalized.fields).find(
                (f) => !!f.name,
              )?.name;
              if (firstIncluded && !selectedFieldName) {
                setSelectedFieldName(firstIncluded);
              }
            }}
            onError={setError}
            onNotice={setNotice}
            onLockLost={() => {
              heldLockRef.current = false;
              setHeldLock(false);
            }}
          />
            </div>
          ) : null}
        </div>
      ),
    },
    {
      id: "properties",
      label: DEV_MSG.CT_TAB_PROPERTIES,
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div
            style={{
              ...detailSectionGroup,
              padding: "16px",
              display: "flex",
              flexWrap: "wrap",
              gap: "12px 24px",
              alignItems: "center",
            }}
          >
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "8px" }}>
          <input
            type="checkbox"
            data-testid="developer-ct-enabled"
            aria-label={DEV_MSG.CT_FORM_ENABLED}
            checked={enabled}
            onChange={() => {
              if (!canEdit) {
                return;
              }
              setEnabled((v) => !v);
            }}
            disabled={!canEdit}
          />
          {DEV_MSG.CT_FORM_ENABLED}
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "8px" }}>
          <input
            type="checkbox"
            data-testid="developer-ct-hide-from-menu"
            aria-label={DEV_MSG.CT_FORM_HIDE_FROM_MENU}
            checked={hideFromMenu}
            onChange={() => {
              if (!canEdit) {
                return;
              }
              setHideFromMenu((v) => !v);
            }}
            disabled={!canEdit}
          />
          {DEV_MSG.CT_FORM_HIDE_FROM_MENU}
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input
            type="checkbox"
            data-testid="developer-ct-search-indexing"
            aria-label={DEV_MSG.CT_FORM_SEARCH_INDEXING}
            checked={searchIndexing}
            onChange={() => {
              if (!canEdit) {
                return;
              }
              setSearchIndexing((v) => !v);
            }}
            disabled={!canEdit}
          />
          {DEV_MSG.CT_FORM_SEARCH_INDEXING}
        </label>
        {searchIndexingLoadError ? (
          <span
            data-testid="developer-ct-search-indexing-load-error"
            role="status"
            style={{ color: catalogColors.error, fontSize: "0.85rem" }}
          >
            {searchIndexingLoadError}
          </span>
        ) : null}
          </div>
          <div style={{ ...detailSectionGroup, padding: "16px" }}>
      <section style={{ marginBottom: "16px" }} data-testid="developer-ct-icon">
        <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_ICON}</h3>
        <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.CT_ICON_HINT}</p>
        {iconError ? (
          <p
            id="developer-ct-icon-load-error-text"
            role="status"
            data-testid="developer-ct-icon-error"
            style={{ color: catalogColors.error }}
          >
            {iconError}
          </p>
        ) : null}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(12rem, 16rem) 1fr",
            gap: "8px",
            alignItems: "end",
          }}
        >
          <div>
            <label htmlFor="ct-icon-source" style={{ display: "block", marginBottom: 4 }}>
              {DEV_MSG.CT_ICON_SOURCE}
            </label>
            <select
              id="ct-icon-source"
              data-testid="developer-ct-icon-source"
              aria-label={DEV_MSG.CT_ICON_SOURCE}
              aria-describedby={iconError ? "developer-ct-icon-load-error-text" : undefined}
              style={inputStyle}
              value={iconSource}
              disabled={!canEdit}
              onChange={(e) => {
                if (!canEdit) {
                  return;
                }
                const next = normalizeContentTypeIconSource(e.target.value);
                iconTouchedRef.current = true;
                setIconSource(next);
                if (next === CONTENT_TYPE_ICON_NONE) {
                  setIconValue("");
                }
                setNotice(null);
              }}
            >
              <option value={CONTENT_TYPE_ICON_NONE}>{DEV_MSG.CT_ICON_NONE}</option>
              <option value={CONTENT_TYPE_ICON_SPECIFIED}>{DEV_MSG.CT_ICON_SPECIFIED}</option>
              <option value={CONTENT_TYPE_ICON_FROM_FILE_FIELD}>
                {DEV_MSG.CT_ICON_FROM_FILE_FIELD}
              </option>
            </select>
          </div>
          <div>
            <label htmlFor="ct-icon-value" style={{ display: "block", marginBottom: 4 }}>
              {DEV_MSG.CT_ICON_VALUE}
            </label>
            <input
              id="ct-icon-value"
              type="text"
              autoComplete="off"
              list="ct-icon-file-fields"
              data-testid="developer-ct-icon-value"
              aria-label={DEV_MSG.CT_ICON_VALUE}
              aria-describedby={iconError ? "developer-ct-icon-load-error-text" : undefined}
              style={inputStyle}
              placeholder={DEV_MSG.CT_ICON_VALUE_PLACEHOLDER}
              value={iconValue}
              disabled={!canEdit || iconSource === CONTENT_TYPE_ICON_NONE}
              readOnly={!canEdit || iconSource === CONTENT_TYPE_ICON_NONE}
              onChange={(e) => {
                if (!canEdit || iconSource === CONTENT_TYPE_ICON_NONE) {
                  return;
                }
                iconTouchedRef.current = true;
                setIconValue(e.target.value);
                setNotice(null);
              }}
            />
            <datalist id="ct-icon-file-fields">
              {fieldRows
                .filter((f) => {
                  if (!f.name) return false;
                  const dt = (f.dataType || "").toLowerCase();
                  const control = (f.control || "").toLowerCase();
                  return (
                    dt === "binary" ||
                    dt === "image" ||
                    dt === "file" ||
                    control.includes("file") ||
                    control.includes("image")
                  );
                })
                .map((f) => (
                  <option key={fieldKey(f)} value={f.name || ""}>
                    {f.label || f.name}
                  </option>
                ))}
            </datalist>
          </div>
        </div>
        <div
          style={{
            marginTop: "12px",
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            alignItems: "center",
          }}
        >
          <label htmlFor="ct-icon-upload" style={{ fontSize: "0.9rem" }}>
            {DEV_MSG.CT_ICON_UPLOAD_LABEL}
          </label>
          <input
            id="ct-icon-upload"
            type="file"
            accept=".png,.gif,.jpg,.jpeg,.ico"
            data-testid="developer-ct-icon-upload-input"
            disabled={!canEdit || iconUploading}
            onChange={(e) => {
              setSelectedIconFile(e.target.files?.[0] ?? null);
              setIconUploadNotice(null);
              setIconError(null);
            }}
          />
          <button
            type="button"
            data-testid="developer-ct-icon-upload-btn"
            style={smallBtnStyle}
            disabled={!canEdit || !selectedIconFile || iconUploading}
            onClick={() => void handleUploadIcon()}
          >
            {iconUploading ? DEV_MSG.CT_ICON_UPLOADING : DEV_MSG.CT_ICON_UPLOAD_BTN}
          </button>
          {(() => {
            if (iconSource !== CONTENT_TYPE_ICON_SPECIFIED) {
              return null;
            }
            const previewSrc = safeContentTypeIconPreviewSrc(iconValue);
            if (!previewSrc) {
              return null;
            }
            return (
              <SpecifiedContentTypeIconPreview src={previewSrc} alt={DEV_MSG.CT_ICON_PREVIEW_ALT} />
            );
          })()}
        </div>
        {iconUploadNotice ? (
          <p
            role="status"
            data-testid="developer-ct-icon-upload-notice"
            style={{ color: catalogColors.accent, marginTop: "6px", fontSize: "0.85rem" }}
          >
            {iconUploadNotice}
          </p>
        ) : null}
      </section>
          </div>
          {detail ? (
            <>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="ct-name" style={{ display: "block", marginBottom: 4 }}>
                {DEV_MSG.CT_FORM_NAME}
              </label>
              <input
                id="ct-name"
                data-testid="developer-ct-name"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={nameDraft}
                autoComplete="off"
                onChange={(e) => {
                  if (!canEdit) {
                    return;
                  }
                  setNameDraft(e.target.value);
                  setNotice(null);
                }}
                disabled={!canEdit}
              />
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.CT_RENAME_HINT}
              </span>
            </div>
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="ct-label" style={{ display: "block", marginBottom: 4 }}>
                {DEV_MSG.CT_FORM_LABEL}
              </label>
              <input
                id="ct-label"
                data-testid="developer-ct-label"
                style={inputStyle}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <section
              data-testid="developer-ct-set-label"
              aria-label={CT_LABEL_MSG.ACTION}
              style={{ marginTop: "12px" }}
            >
              <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{CT_LABEL_MSG.ACTION}</h3>
              <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
                {CT_LABEL_MSG.HINT}
              </p>
              <p
                data-testid="developer-ct-set-label-text"
                data-ct-label={labelShown}
                style={{ marginTop: 0 }}
              >
                {labelShown}
              </p>
              {labelError ? (
                <div
                  role="alert"
                  data-testid="developer-ct-set-label-error"
                  style={{ color: catalogColors.error }}
                >
                  {labelError}
                </div>
              ) : null}
              {labelNotice ? (
                <div
                  role="status"
                  data-testid="developer-ct-set-label-notice"
                  style={{ color: "#276749" }}
                >
                  {labelNotice}
                </div>
              ) : null}
              {labelEditing ? (
                <div data-testid="developer-ct-set-label-editor">
                  <label htmlFor="ct-set-label-input" style={{ display: "block", marginBottom: 4 }}>
                    {CT_LABEL_MSG.FIELD}
                  </label>
                  <input
                    id="ct-set-label-input"
                    data-testid="developer-ct-set-label-input"
                    style={inputStyle}
                    value={labelDraft}
                    disabled={labelBusy}
                    autoFocus
                    onChange={(e) => setLabelDraft(e.target.value)}
                    onKeyDown={handleLabelKeyDown}
                  />
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                    <button
                      type="button"
                      data-testid="developer-ct-set-label-save"
                      aria-label={CT_LABEL_MSG.SAVE}
                      disabled={labelBusy}
                      onClick={() => void handleLabelSave()}
                      style={{
                        padding: "8px 16px",
                        background: catalogColors.accent,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: labelBusy ? "wait" : "pointer",
                      }}
                    >
                      {CT_LABEL_MSG.SAVE}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-ct-set-label-cancel"
                      disabled={labelBusy}
                      onClick={cancelLabelEdit}
                      style={smallBtnStyle}
                    >
                      {CT_LABEL_MSG.CANCEL}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  ref={labelEditButtonRef}
                  data-testid="developer-ct-set-label-edit"
                  aria-label={CT_LABEL_MSG.ACTION}
                  disabled={
                    !heldLock ||
                    busy ||
                    labelBusy ||
                    descriptionEditing ||
                    descriptionBusy ||
                    requiredEditing ||
                    requiredBusy ||
                    searchableEditing ||
                    searchableBusy
                  }
                  onClick={startLabelEdit}
                  style={{
                    ...smallBtnStyle,
                    cursor: !heldLock || busy || descriptionEditing ? "not-allowed" : "pointer",
                  }}
                >
                  {CT_LABEL_MSG.ACTION}
                </button>
              )}
            </section>
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="ct-desc" style={{ display: "block", marginBottom: 4 }}>
                {DEV_MSG.CT_FORM_DESCRIPTION}
              </label>
              <input
                id="ct-desc"
                data-testid="developer-ct-description"
                style={inputStyle}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!canEdit}
              />
            </div>
            <section
              data-testid="developer-ct-set-description"
              aria-label={CT_DESC_MSG.ACTION}
              style={{ marginTop: "12px" }}
            >
              <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{CT_DESC_MSG.ACTION}</h3>
              <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
                {CT_DESC_MSG.HINT}
              </p>
              <p
                data-testid="developer-ct-set-description-text"
                data-ct-description={descriptionShown}
                style={{ marginTop: 0 }}
              >
                {descriptionShown}
              </p>
              {descriptionError ? (
                <div
                  role="alert"
                  data-testid="developer-ct-set-description-error"
                  style={{ color: catalogColors.error }}
                >
                  {descriptionError}
                </div>
              ) : null}
              {descriptionNotice ? (
                <div
                  role="status"
                  data-testid="developer-ct-set-description-notice"
                  style={{ color: "#276749" }}
                >
                  {descriptionNotice}
                </div>
              ) : null}
              {descriptionEditing ? (
                <div data-testid="developer-ct-set-description-editor">
                  <label htmlFor="ct-set-description-input" style={{ display: "block", marginBottom: 4 }}>
                    {CT_DESC_MSG.FIELD}
                  </label>
                  <input
                    id="ct-set-description-input"
                    data-testid="developer-ct-set-description-input"
                    style={inputStyle}
                    value={descriptionDraft}
                    disabled={descriptionBusy}
                    autoFocus
                    onChange={(e) => setDescriptionDraft(e.target.value)}
                    onKeyDown={handleDescriptionKeyDown}
                  />
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                    <button
                      type="button"
                      data-testid="developer-ct-set-description-save"
                      aria-label={CT_DESC_MSG.SAVE}
                      disabled={descriptionBusy}
                      onClick={() => void handleDescriptionSave()}
                      style={{
                        padding: "8px 16px",
                        background: catalogColors.accent,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: descriptionBusy ? "wait" : "pointer",
                      }}
                    >
                      {CT_DESC_MSG.SAVE}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-ct-set-description-cancel"
                      disabled={descriptionBusy}
                      onClick={cancelDescriptionEdit}
                      style={smallBtnStyle}
                    >
                      {CT_DESC_MSG.CANCEL}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  ref={descriptionEditButtonRef}
                  data-testid="developer-ct-set-description-edit"
                  aria-label={CT_DESC_MSG.ACTION}
                  disabled={
                    !heldLock ||
                    busy ||
                    descriptionBusy ||
                    labelEditing ||
                    labelBusy ||
                    requiredEditing ||
                    requiredBusy ||
                    searchableEditing ||
                    searchableBusy
                  }
                  onClick={startDescriptionEdit}
                  style={{
                    ...smallBtnStyle,
                    cursor: !heldLock || busy ? "not-allowed" : "pointer",
                  }}
                >
                  {CT_DESC_MSG.ACTION}
                </button>
              )}
            </section>
            <dl
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1fr",
                gap: "4px 16px",
                marginTop: "12px",
                fontSize: "0.9rem",
              }}
            >
              <dt>{DEV_MSG.CT_META_HIDDEN}</dt>
              <dd style={{ margin: 0 }}>
                {detail.hideFromMenu ? DEV_MSG.YES : DEV_MSG.NO}
              </dd>
              <dt>{DEV_MSG.CT_META_APP}</dt>
              <dd style={{ margin: 0, fontFamily: "monospace" }}>
                {detail.appName || "—"}
              </dd>
            </dl>
              </div>
          {gapRows.length > 0 ? (
            <section data-testid="developer-ct-gaps">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.CT_GAPS}</h3>
              <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {gapRows.map((g, i) => (
                  <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
                    {formatDesignGap(g)}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
            </>
          ) : null}
        </div>
      ),
    },
    {
      id: "security",
      label: DEV_MSG.CT_TAB_SECURITY,
      content: (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ ...detailSectionGroup, padding: "16px" }}>
      <ContentTypeItemExitsSection
        value={itemExits}
        canEdit={canEditItemExits}
        loadError={itemExitsError}
        onChange={(next) => {
          if (!canEditItemExits) {
            return;
          }
          setItemExits(next);
          setNotice(null);
        }}
      />
          </div>
          <div style={{ ...detailSectionGroup, padding: "16px" }}>
      <ObjectAclSection
        objectGuid={objectGuid}
        objectKind="content-type"
        testIdPrefix="developer-ct-acl"
      />
          </div>
        </div>
      ),
    },
  ];

  return (
    <DeveloperObjectEditor
      testId="developer-ct-detail"
      testIdPrefix="developer-ct"
      backLabel={DEV_MSG.CT_BACK}
      backAriaLabel={DEV_MSG.CT_BACK}
      backTestId="developer-ct-back"
      onBack={() => void handleBack()}
      title={detail ? label || asContentTypeText(detail.name) || activeKey : asContentTypeText(activeKey)}
      titleTestId={detail ? "developer-ct-detail-title" : undefined}
      subtitle={
        <>
          <span data-testid="developer-ct-detail-name">
            {asContentTypeText(detail?.name) || activeKey}
          </span>
          {detail ? (
            <>
              {" · "}
              <span data-testid="developer-ct-detail-guid">{objectGuid || "—"}</span>
            </>
          ) : null}
        </>
      }
      toolbar={lockToolbar}
      banners={banners}
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.CT_TABS_LABEL}
      extra={
        <>
      <CatalogConfirmDialog
        open={pendingDelete != null}
        busy={busy}
        message={
          pendingDelete?.kind === "field"
            ? DEV_MSG.CT_FIELD_DELETE_CONFIRM
            : pendingDelete?.kind === "sharedField"
              ? DEV_MSG.CT_FIELD_DETACH_CONFIRM
              : pendingDelete?.kind === "fieldSet"
                ? DEV_MSG.CT_FIELDSET_DELETE_CONFIRM
                : DEV_MSG.CT_DELETE_CONFIRM
        }
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete?.kind === "field") {
            void handleDeleteLocalField(pendingDelete.name);
          } else if (pendingDelete?.kind === "sharedField") {
            void handleDetachSharedField(pendingDelete.name);
          } else if (pendingDelete?.kind === "fieldSet") {
            void handleDeleteFieldSet(pendingDelete.name);
          } else {
            void handleDelete();
          }
        }}
      />
      <WorkflowAssociationDialog
        open={wfDialogOpen}
        associatedNames={workflows.map((w) => w.name || "")}
        onAssociate={associateWorkflow}
        onCancel={() => setWfDialogOpen(false)}
      />
        </>
      }
    />
  );
}
