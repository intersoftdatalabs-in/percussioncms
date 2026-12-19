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

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isApiError } from "../api/client";
import { isValidContentTypeName } from "../api/developer/contentTypesApi";
import { resolveTemplateObjectGuid } from "../api/displayFormatGuid";
import {
  copyTemplate,
  deleteTemplate,
  getTemplateDetail,
  listSlots,
  lockTemplate,
  unlockTemplate,
  updateTemplateDetail,
  type TemplateUpdateBody,
} from "../api/developer/assemblyApi";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { downloadXmlFile, exportTemplate } from "../api/developer/templateImportExport";
import { isValidSiteName } from "../api/developer/sitesApi";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import type {
  NamedObjectRef,
  SlotSummary,
  TemplateBindingSummary,
  TemplateDetail,
  TemplateSlotSummary,
} from "../api/developer/types";
import {
  cloneNamedObjectRefs,
  namedObjectRefsEqual,
  refKey,
  toNamedObjectRefPayload,
} from "./contentTypeWorkflows";
import {
  catalogColors,
  detailSectionGroup,
  monoCell,
  mutedCell,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import {
  DeveloperObjectEditor,
  type DeveloperObjectTab,
} from "./DeveloperObjectEditor";
import { DeveloperSlushBucket } from "./DeveloperSlushBucket";
import {
  DeveloperLockToolbar,
  fillLockTemplate,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { ObjectAclSection } from "./ObjectAclSection";
import {
  EXPRESSION_CLAMP_MAX_WIDTH_PX,
  bindingExpressionAriaExpanded,
  bindingExpressionEditorStyle,
  bindingExpressionMinHeightPx,
  bindingExpressionRows,
  isLongBindingExpression,
  resolveBindingExpressionExpanded,
} from "./bindingExpressionPreview";
import {
  SnippetLibraryDialog,
  openSnippetLibrary,
} from "./SnippetLibraryDialog";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { TemplateCopyDialog } from "./TemplateCopyDialog";
import {
  savedTemplateDescription,
  storedTemplateDescription,
  templateDescriptionWrite,
} from "./templateDescription";
import { TPL_DESC_MSG } from "./templateDescriptionMessages";
import {
  templateAssemblerLabel,
  templateAssemblerShortId,
} from "./templateAssembler";
import {
  getDbBindingExpression,
  nextDbChildVariable,
  removeDbTargetBinding,
  selectDbTargetBindings,
  upsertDbTargetBinding,
} from "./templateDbTargets";
import {
  savedTemplateLabel,
  storedTemplateLabel,
  templateLabelWrite,
} from "./templateLabel";
import { TPL_LABEL_MSG } from "./templateLabelMessages";
import {
  TEMPLATE_AA_TYPE_VALUES,
  TEMPLATE_GLOBAL_USAGE_VALUES,
  TEMPLATE_OUTPUT_FORMAT_VALUES,
  TEMPLATE_PUBLISH_WHEN_VALUES,
  TEMPLATE_TYPE_VALUES,
  enumOptions,
  globalTemplateValue,
} from "./templateProperties";
import {
  SOURCE_TOKEN_COLORS,
  copyTextToClipboard,
  highlightTemplateSource,
  insertTextAtSelection,
  lineNumberGutterWidth,
  lineNumbersForSource,
  type SourceToken,
} from "./templateSourceViewer";

const fieldLabelStyle: React.CSSProperties = {
  display: "block",
  marginBottom: 4,
  fontWeight: 500,
  fontSize: "0.88rem",
};

const cardHeadingStyle: React.CSSProperties = {
  fontSize: "0.95rem",
  fontWeight: 600,
  margin: "0 0 12px",
  paddingBottom: "6px",
  borderBottom: `1px solid ${catalogColors.headerBorder}`,
};

const sourceShell: React.CSSProperties = {
  background: "#f7fafc",
  border: `1px solid ${catalogColors.headerBorder}`,
  borderRadius: "4px",
  overflow: "hidden",
  maxHeight: "72vh",
  fontSize: "0.85rem",
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
};

const sourceToolbarBtn: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "4px 10px",
  cursor: "pointer",
  font: "inherit",
  fontSize: "0.85rem",
  color: catalogColors.text,
};

function renderSourceTokens(tokens: SourceToken[]): React.ReactNode {
  return tokens.map((tok, i) => (
    <span key={i} style={{ color: SOURCE_TOKEN_COLORS[tok.kind] }}>
      {tok.text.length === 0 ? "\u00a0" : tok.text}
    </span>
  ));
}

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

function asBindingList(raw: unknown): TemplateBindingSummary[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    const env = raw as {
      Binding?: unknown;
      TemplateBinding?: unknown;
      variable?: unknown;
      expression?: unknown;
      executionOrder?: unknown;
    };
    const nested = env.Binding ?? env.TemplateBinding;
    if (Array.isArray(nested)) return nested as TemplateBindingSummary[];
    if (nested && typeof nested === "object") {
      return [nested as TemplateBindingSummary];
    }
    // Jackson emits one binding as the object itself, not a one-element array.
    if ("variable" in env || "expression" in env || "executionOrder" in env) {
      return [raw as TemplateBindingSummary];
    }
  }
  return [];
}

function asSlotList(raw: unknown): TemplateSlotSummary[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    const env = raw as { Slot?: unknown; TemplateSlot?: unknown };
    const nested = env.Slot ?? env.TemplateSlot;
    if (Array.isArray(nested)) return nested as TemplateSlotSummary[];
    if (nested && typeof nested === "object") {
      return [nested as TemplateSlotSummary];
    }
    // Jackson emits one slot as the object itself, not a one-element array
    // (bare {name,label,guid,...} when a template contains exactly one slot).
    if ("name" in env || "label" in env || "guid" in env) {
      return [raw as TemplateSlotSummary];
    }
  }
  return [];
}

function asSourceText(raw: unknown): string {
  return typeof raw === "string" ? raw : raw == null ? "" : String(raw);
}

function cloneBindings(list: unknown): BindingRow[] {
  return asBindingList(list).map((b) => ({
    executionOrder: b.executionOrder,
    variable: b.variable || "",
    expression: b.expression == null ? "" : String(b.expression),
    rowId: "",
  }));
}

/**
 * Snapshot of the label-save entry state (#7399).
 *
 * Extracted from `handleLabelSave` so the guard logic is unit-testable and
 * the save path stays flat (the entry `if` replaced a 9-condition
 * disjunction plus a nested lock-error branch).
 */
export interface LabelSaveEntryState {
  hasDetail: boolean;
  labelEditing: boolean;
  heldLock: boolean;
  labelBusy: boolean;
  labelInflight: boolean;
  descriptionInflight: boolean;
  descriptionEditing: boolean;
  inflight: boolean;
  busy: boolean;
}

// #7399: entry guard for handleLabelSave. Reports true when the save must
// not run (no detail, not editing, lock missing, label busy, or a
// concurrent description/main save in flight).
export function isLabelSaveBlocked(s: LabelSaveEntryState): boolean {
  return (
    !s.hasDetail ||
    !s.labelEditing ||
    !s.heldLock ||
    s.labelBusy ||
    s.labelInflight ||
    s.descriptionInflight ||
    s.descriptionEditing ||
    s.inflight ||
    s.busy
  );
}

// #7399: lock-required error for the entry-guard trip above. True only when
// the operator lost the lock mid-edit (startLabelEdit already requires a
// held lock), so a stale Save explains itself instead of silently returning.
export function shouldReportLabelLockError(
  s: Pick<LabelSaveEntryState, "heldLock" | "labelEditing" | "labelBusy" | "descriptionEditing">,
): boolean {
  return !s.heldLock && s.labelEditing && !s.labelBusy && !s.descriptionEditing;
}

// #7428: expression textarea split out of BindingExpressionCell so the cell
// stays flat (was cognitive 18: per-branch ternaries for rows, height,
// aria-expanded, and the expand toggle). Renders from precomputed display
// values; no branching of its own.
function BindingExpressionField({
  index,
  value,
  busy,
  long,
  expanded,
  effectiveExpanded,
  onChange,
  onKeyDown,
}: {
  index: number;
  value: string;
  busy: boolean;
  long: boolean;
  expanded: boolean;
  effectiveExpanded: boolean;
  onChange: (next: string) => void;
  /** #7425: Escape in the expression reverts the row to stored values. */
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
}): React.ReactElement {
  return (
    <textarea
      data-testid={`developer-tpl-binding-expr-${index}`}
      aria-expanded={bindingExpressionAriaExpanded(long, expanded)}
      rows={bindingExpressionRows(long, expanded)}
      style={{
        ...inputStyle,
        fontFamily: "monospace",
        width: "100%",
        minHeight: bindingExpressionMinHeightPx(long, expanded),
        ...bindingExpressionEditorStyle(effectiveExpanded),
      }}
      value={value}
      disabled={busy}
      spellCheck={false}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

// #7428: Show more / Show less toggle split out of BindingExpressionCell.
// Guard clause (not a nested conditional) for short expressions, which have
// no expand chrome.
function BindingExpressionExpandToggle({
  index,
  long,
  expanded,
  busy,
  onToggleExpand,
}: {
  index: number;
  long: boolean;
  expanded: boolean;
  busy: boolean;
  onToggleExpand: () => void;
}): React.ReactElement | null {
  if (!long) {
    return null;
  }
  return (
    <button
      type="button"
      data-testid={`developer-tpl-binding-expr-expand-${index}`}
      aria-expanded={expanded}
      disabled={busy}
      onClick={onToggleExpand}
      style={{
        marginTop: 4,
        background: "transparent",
        border: "none",
        padding: 0,
        color: catalogColors.accent,
        cursor: busy ? "not-allowed" : "pointer",
        font: "inherit",
        fontSize: "0.85rem",
        textDecoration: "underline",
      }}
    >
      {expanded ? DEV_MSG.TPL_EXPRESSION_SHOW_LESS : DEV_MSG.TPL_EXPRESSION_SHOW_MORE}
    </button>
  );
}

function BindingExpressionCell({
  index,
  value,
  busy,
  expanded,
  onChange,
  onToggleExpand,
  onKeyDown,
}: {
  index: number;
  value: string;
  busy: boolean;
  expanded: boolean;
  onChange: (next: string) => void;
  onToggleExpand: () => void;
  /** #7425: Escape in the expression reverts the row to stored values. */
  onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
}): React.ReactElement {
  const long = isLongBindingExpression(value);
  const effectiveExpanded = resolveBindingExpressionExpanded(long, expanded);
  return (
    <td
      style={{
        padding: "8px",
        maxWidth: EXPRESSION_CLAMP_MAX_WIDTH_PX,
        verticalAlign: "top",
      }}
    >
      <BindingExpressionField
        index={index}
        value={value}
        busy={busy}
        long={long}
        expanded={expanded}
        effectiveExpanded={effectiveExpanded}
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
      <BindingExpressionExpandToggle
        index={index}
        long={long}
        expanded={expanded}
        busy={busy}
        onToggleExpand={onToggleExpand}
      />
    </td>
  );
}

function bindingsEqual(a: TemplateBindingSummary[], b: TemplateBindingSummary[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      (a[i].executionOrder ?? null) !== (b[i].executionOrder ?? null) ||
      (a[i].variable || "") !== (b[i].variable || "") ||
      (a[i].expression || "") !== (b[i].expression || "")
    ) {
      return false;
    }
  }
  return true;
}

/**
 * #7425: a bindings-table row with a stable identity. `rowId` is
 * client-only (never sent on PUT — the save payload picks the three
 * server fields) so Escape can revert a row to its own stored snapshot
 * even after sibling rows are removed and indices shift.
 */
type BindingRow = TemplateBindingSummary & { rowId: string };

function slotKey(s: { name?: string; guid?: { stringValue?: string; uuid?: number } }): string {
  if (s.name) return `name:${s.name}`;
  if (s.guid?.stringValue) return `guid:${s.guid.stringValue}`;
  if (s.guid?.uuid != null) return `uuid:${s.guid.uuid}`;
  return "";
}

function slotsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size !== b.size) return false;
  for (const k of a) {
    if (!b.has(k)) return false;
  }
  return true;
}

const PERC_GUID_RE = /^\d+-\d+-\d+$/;

function isAllowedContentTypeInput(raw: string): boolean {
  return isValidContentTypeName(raw) || PERC_GUID_RE.test(raw);
}

function isAllowedSiteInput(raw: string): boolean {
  return isValidSiteName(raw) || PERC_GUID_RE.test(raw);
}

function textOrBlank(value: string | undefined): string {
  return value || "";
}

/** Scalar values restored when template drafts are discarded (#8575). */
export interface TemplateDraftResetValues {
  label: string;
  labelShown: string;
  description: string;
  descriptionShown: string;
  source: string;
  assembler: string;
  assemblyUrl: string;
  styleSheet: string;
  templateType: string;
  outputFormat: string;
  aaType: string;
  mimeType: string;
  charset: string;
  locationPrefix: string;
  locationSuffix: string;
  publishWhen: string;
  globalTemplateUsage: string;
  globalTemplate: string;
  slotKeys: Set<string>;
  contentTypes: NamedObjectRef[];
  sites: NamedObjectRef[];
}

/** Pure snapshot of the editable values for a template detail response. */
export function templateDraftResetValues(
  next: TemplateDetail,
): TemplateDraftResetValues {
  return {
    label: textOrBlank(next.label),
    labelShown: storedTemplateLabel(next.label),
    description: textOrBlank(next.description),
    descriptionShown: storedTemplateDescription(next.description),
    source: asSourceText(next.templateSource),
    assembler: textOrBlank(next.assembler),
    assemblyUrl: textOrBlank(next.assemblyUrl),
    styleSheet: textOrBlank(next.styleSheet),
    templateType: textOrBlank(next.templateType),
    outputFormat: textOrBlank(next.outputFormat),
    aaType: textOrBlank(next.aaType),
    mimeType: textOrBlank(next.mimeType),
    charset: textOrBlank(next.charset),
    locationPrefix: textOrBlank(next.locationPrefix),
    locationSuffix: textOrBlank(next.locationSuffix),
    publishWhen: textOrBlank(next.publishWhen),
    globalTemplateUsage: textOrBlank(next.globalTemplateUsage),
    globalTemplate: globalTemplateValue(next),
    slotKeys: new Set(
      asSlotList(next.slots)
        .map((s) => slotKey(s))
        .filter((k) => k.length > 0),
    ),
    contentTypes: cloneNamedObjectRefs(next.associatedContentTypes),
    sites: cloneNamedObjectRefs(next.associatedSites),
  };
}

type TemplateSaveStringField =
  | "assembler"
  | "assemblyUrl"
  | "styleSheet"
  | "templateType"
  | "outputFormat"
  | "aaType"
  | "mimeType"
  | "charset"
  | "locationPrefix"
  | "locationSuffix"
  | "publishWhen"
  | "globalTemplateUsage";

interface TemplateSaveStringFieldInput {
  field: TemplateSaveStringField;
  current: string;
  baseline: string | undefined;
  trim: boolean;
}

function applyChangedTemplateStrings(
  body: TemplateUpdateBody,
  fields: readonly TemplateSaveStringFieldInput[],
): void {
  for (const field of fields) {
    if (field.current === (field.baseline || "")) {
      continue;
    }
    body[field.field] = field.trim ? field.current.trim() : field.current;
  }
}

function applyChangedGlobalTemplate(
  body: TemplateUpdateBody,
  globalTemplate: string,
  detail: TemplateDetail | null,
): void {
  if (globalTemplate !== globalTemplateValue(detail)) {
    body.globalTemplate = { stringValue: globalTemplate.trim() };
  }
}

function applyChangedBindings(
  body: TemplateUpdateBody,
  bindings: TemplateBindingSummary[],
  initialBindings: TemplateBindingSummary[],
): void {
  if (bindingsEqual(bindings, initialBindings)) {
    return;
  }
  body.bindings = bindings.map((b, i) => ({
    executionOrder:
      b.executionOrder != null && b.executionOrder > 0 ? b.executionOrder : i + 1,
    variable: (b.variable || "").trim(),
    expression: (b.expression || "").trim(),
  }));
}

function applyChangedSlots(
  body: TemplateUpdateBody,
  slotKeys: Set<string>,
  initialSlotKeys: Set<string>,
  slotPayloadFor: (keys: Set<string>) => TemplateSlotSummary[],
): void {
  if (!slotsEqual(slotKeys, initialSlotKeys)) {
    body.slots = slotPayloadFor(slotKeys);
  }
}

function applyChangedNamedRefs(
  body: TemplateUpdateBody,
  field: "associatedContentTypes" | "associatedSites",
  current: NamedObjectRef[],
  initial: NamedObjectRef[],
  skip = false,
): void {
  if (skip || namedObjectRefsEqual(current, initial)) {
    return;
  }
  body[field] = toNamedObjectRefPayload(current);
}

/** State and baselines required to build the template PUT body (#8575). */
export interface TemplateSavePayloadInput {
  detail: TemplateDetail | null;
  label: string;
  description: string;
  source: string;
  assembler: string;
  assemblyUrl: string;
  styleSheet: string;
  templateType: string;
  outputFormat: string;
  aaType: string;
  mimeType: string;
  charset: string;
  locationPrefix: string;
  locationSuffix: string;
  publishWhen: string;
  globalTemplateUsage: string;
  globalTemplate: string;
  bindings: TemplateBindingSummary[];
  initialBindings: TemplateBindingSummary[];
  slotKeys: Set<string>;
  initialSlotKeys: Set<string>;
  slotPayloadFor: (keys: Set<string>) => TemplateSlotSummary[];
  contentTypes: NamedObjectRef[];
  initialContentTypes: NamedObjectRef[];
  sites: NamedObjectRef[];
  initialSites: NamedObjectRef[];
  sitesLoadFailed: boolean;
}

/** Build the partial template PUT body from dirty state only. */
export function buildTemplateSavePayload(
  input: TemplateSavePayloadInput,
): TemplateUpdateBody {
  const body: TemplateUpdateBody = {
    label: input.label,
    description: input.description,
    templateSource: input.source,
  };
  applyChangedTemplateStrings(body, [
    {
      field: "assembler",
      current: input.assembler,
      baseline: input.detail?.assembler,
      trim: true,
    },
    {
      field: "assemblyUrl",
      current: input.assemblyUrl,
      baseline: input.detail?.assemblyUrl,
      trim: true,
    },
    {
      field: "styleSheet",
      current: input.styleSheet,
      baseline: input.detail?.styleSheet,
      trim: true,
    },
    {
      field: "templateType",
      current: input.templateType,
      baseline: input.detail?.templateType,
      trim: false,
    },
    {
      field: "outputFormat",
      current: input.outputFormat,
      baseline: input.detail?.outputFormat,
      trim: false,
    },
    {
      field: "aaType",
      current: input.aaType,
      baseline: input.detail?.aaType,
      trim: false,
    },
    {
      field: "mimeType",
      current: input.mimeType,
      baseline: input.detail?.mimeType,
      trim: true,
    },
    {
      field: "charset",
      current: input.charset,
      baseline: input.detail?.charset,
      trim: true,
    },
    {
      field: "locationPrefix",
      current: input.locationPrefix,
      baseline: input.detail?.locationPrefix,
      trim: true,
    },
    {
      field: "locationSuffix",
      current: input.locationSuffix,
      baseline: input.detail?.locationSuffix,
      trim: true,
    },
    {
      field: "publishWhen",
      current: input.publishWhen,
      baseline: input.detail?.publishWhen,
      trim: false,
    },
    {
      field: "globalTemplateUsage",
      current: input.globalTemplateUsage,
      baseline: input.detail?.globalTemplateUsage,
      trim: false,
    },
  ]);
  applyChangedGlobalTemplate(body, input.globalTemplate, input.detail);
  applyChangedBindings(body, input.bindings, input.initialBindings);
  applyChangedSlots(
    body,
    input.slotKeys,
    input.initialSlotKeys,
    input.slotPayloadFor,
  );
  applyChangedNamedRefs(
    body,
    "associatedContentTypes",
    input.contentTypes,
    input.initialContentTypes,
  );
  applyChangedNamedRefs(
    body,
    "associatedSites",
    input.sites,
    input.initialSites,
    input.sitesLoadFailed,
  );
  return body;
}

export function TemplateDetailPanel({
  idOrName,
  catalogGuid,
  onBack,
  onSaved,
  onDeleted,
  onCopied,
}: {
  idOrName: string;
  /** GUID from catalog list (templateId synthesis) when detail omits Guid (#3319). */
  catalogGuid?: string | null;
  onBack: () => void;
  /** Refresh the catalog after a successful template update. */
  onSaved?: (detail: TemplateDetail) => void;
  /** Return to the catalog after a successful delete. */
  onDeleted?: () => void;
  /** Open the newly copied template after POST /templates/{idOrName}/copy succeeds. */
  onCopied?: (detail: TemplateDetail) => void;
}): React.ReactElement {
  const [detail, setDetail] = useState<TemplateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState("");
  const [labelShown, setLabelShown] = useState("");
  const [labelEditing, setLabelEditing] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);
  const [labelNotice, setLabelNotice] = useState<string | null>(null);
  const [labelBusy, setLabelBusy] = useState(false);
  const [description, setDescription] = useState("");
  const [descriptionShown, setDescriptionShown] = useState("");
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [descriptionNotice, setDescriptionNotice] = useState<string | null>(null);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [source, setSource] = useState("");
  const [assembler, setAssembler] = useState("");
  const [assemblyUrl, setAssemblyUrl] = useState("");
  const [styleSheet, setStyleSheet] = useState("");
  const [templateType, setTemplateType] = useState("");
  const [outputFormat, setOutputFormat] = useState("");
  const [aaType, setAaType] = useState("");
  const [mimeType, setMimeType] = useState("");
  const [charset, setCharset] = useState("");
  const [locationPrefix, setLocationPrefix] = useState("");
  const [locationSuffix, setLocationSuffix] = useState("");
  const [publishWhen, setPublishWhen] = useState("");
  const [globalTemplateUsage, setGlobalTemplateUsage] = useState("");
  const [globalTemplate, setGlobalTemplate] = useState("");
  const [bindings, setBindings] = useState<BindingRow[]>([]);
  const [slotKeys, setSlotKeys] = useState<Set<string>>(new Set());
  const [allSlots, setAllSlots] = useState<SlotSummary[]>([]);
  const [contentTypes, setContentTypes] = useState<NamedObjectRef[]>([]);
  const [newCtName, setNewCtName] = useState("");
  const [ctError, setCtError] = useState<string | null>(null);
  const [sites, setSites] = useState<NamedObjectRef[]>([]);
  const [newSiteName, setNewSiteName] = useState("");
  const [siteError, setSiteError] = useState<string | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<"idle" | "ok" | "err">("idle");
  const [snippetOpen, setSnippetOpen] = useState(false);
  const [selectedTab, setSelectedTab] = useState<string | null>(null);
  const [slotFilter, setSlotFilter] = useState("");
  /** Slot key awaiting unassign confirm; the mapping stays until the server succeeds. */
  const [pendingUnassign, setPendingUnassign] = useState<string | null>(null);
  const [unassignBusy, setUnassignBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const heldLockRef = useRef(false);
  const inflight = useRef(false);
  const descriptionInflight = useRef(false);
  const labelInflight = useRef(false);
  /** Pending caret after snippet insert (applied when textarea remounts/edits). */
  const pendingCaretRef = useRef<number | null>(null);
  const labelEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const descriptionEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const labelWasEditingRef = useRef(false);
  const descriptionWasEditingRef = useRef(false);
  /** Content-type add input (stays mounted; Escape clears the draft in place). */
  const ctInputRef = useRef<HTMLInputElement | null>(null);
  const siteInputRef = useRef<HTMLInputElement | null>(null);
  /** Row indices with expanded long binding expressions (UI-SRC-02). */
  const [expandedExprRows, setExpandedExprRows] = useState<Set<number>>(
    () => new Set(),
  );
  /** #7425: Add binding button (focus return after row Remove / Escape-discard). */
  const addBindingButtonRef = useRef<HTMLButtonElement | null>(null);
  /** #7425: variable inputs by row index (autofocus the row appended by Add). */
  const bindingVarInputRefs = useRef(new Map<number, HTMLInputElement>());
  /** #7425: row index awaiting autofocus once the appended row mounts. */
  const pendingBindingFocusRef = useRef<number | null>(null);
  /** #7425: armed when a row unmounts via Remove / Escape-discard. */
  const returnFocusToBindingAddRef = useRef(false);
  /**
   * #7425: monotonically increasing client row identity. Stored rows and
   * appended drafts share one sequence so ids stay unique across
   * load/save/add cycles within this panel mount.
   */
  const bindingRowSeqRef = useRef(0);
  /**
   * #7425: stored (server) snapshot per rowId. Escape reverts through this
   * map instead of positional `initialBindings` so a surviving row keeps
   * its own stored values after a sibling is removed. Rows without an
   * entry were never saved and are discarded on Escape.
   */
  const storedBindingRowsRef = useRef(new Map<string, TemplateBindingSummary>());

  /**
   * #7425: attach fresh stable ids to server rows and record their stored
   * snapshots. Every (re)load and every successful save re-baselines both.
   */
  function baselineBindingRows(list: unknown): BindingRow[] {
    const rows = cloneBindings(list);
    const snapshots = new Map<string, TemplateBindingSummary>();
    for (const row of rows) {
      row.rowId = `binding-${bindingRowSeqRef.current++}`;
      snapshots.set(row.rowId, {
        executionOrder: row.executionOrder,
        variable: row.variable,
        expression: row.expression,
      });
    }
    storedBindingRowsRef.current = snapshots;
    return rows;
  }
  const copyFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const sourceEditRef = useRef<HTMLTextAreaElement | null>(null);
  /** Highlight mirror layered behind the transparent edit textarea (#8004). */
  const sourcePreviewRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimer.current != null) {
        clearTimeout(copyFeedbackTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    setLockInfo(null);
    setLockConflict(null);
    heldLockRef.current = false;
    setHeldLock(false);
    setConfirmDeleteOpen(false);
    setCopyOpen(false);
    setCopyError(null);
    Promise.all([getTemplateDetail(idOrName), listSlots().catch(() => [] as SlotSummary[])])
      .then(([d, slots]) => {
        if (cancelled) return;
        try {
          const sourceText = asSourceText(d?.templateSource);
          const slotRows = asSlotList(d?.slots);
          setDetail(d);
          setLabel(d?.label || "");
          setLabelShown(storedTemplateLabel(d?.label));
          setLabelEditing(false);
          setLabelDraft("");
          setLabelError(null);
          setLabelNotice(null);
          setDescription(d?.description || "");
          setDescriptionShown(storedTemplateDescription(d?.description));
          setDescriptionEditing(false);
          setDescriptionDraft("");
          setDescriptionError(null);
          setDescriptionNotice(null);
          setSource(sourceText);
          setAssembler(d?.assembler || "");
          setAssemblyUrl(d?.assemblyUrl || "");
          setStyleSheet(d?.styleSheet || "");
          setTemplateType(d?.templateType || "");
          setOutputFormat(d?.outputFormat || "");
          setAaType(d?.aaType || "");
          setMimeType(d?.mimeType || "");
          setCharset(d?.charset || "");
          setLocationPrefix(d?.locationPrefix || "");
          setLocationSuffix(d?.locationSuffix || "");
          setPublishWhen(d?.publishWhen || "");
          setGlobalTemplateUsage(d?.globalTemplateUsage || "");
          setGlobalTemplate(globalTemplateValue(d));
          setBindings(baselineBindingRows(d?.bindings));
          setExpandedExprRows(new Set());
          setSlotKeys(
            new Set(slotRows.map((s) => slotKey(s)).filter((k) => k.length > 0)),
          );
          setAllSlots(Array.isArray(slots) ? slots : []);
          setContentTypes(cloneNamedObjectRefs(d?.associatedContentTypes));
          setNewCtName("");
          setCtError(null);
          setSites(cloneNamedObjectRefs(d?.associatedSites));
          setNewSiteName("");
          setSiteError(null);
          setLoading(false);
        } catch (applyErr: unknown) {
          // Missing / envelope fields must stay in-panel — never unmount Developer.
          setError(panelErrMsg(applyErr, DEV_MSG.TPL_DETAIL_ERROR));
          setDetail(null);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.TPL_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  useEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret == null) {
      return;
    }
    const ta = sourceEditRef.current;
    if (!ta) {
      return;
    }
    pendingCaretRef.current = null;
    ta.focus();
    try {
      ta.setSelectionRange(caret, caret);
    } catch {
      // jsdom / older hosts may not support setSelectionRange
    }
  }, [source]);

  // #7390: when an inline set-label / set-description editor closes (Escape,
  // Cancel, or save), the input unmounts and focus would fall back to
  // <body>. Return focus to the invoking edit button so keyboard and
  // screen-reader users keep their place on the page. Layout effect (same
  // as useDialogEscape) so focus lands before paint with no body flash.
  // Mirrors slot #6733.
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

  // #7425: autofocus the appended binding row's variable input once it
  // mounts, so a keyboard operator can type immediately after Add.
  useLayoutEffect(() => {
    const index = pendingBindingFocusRef.current;
    if (index == null) {
      return;
    }
    pendingBindingFocusRef.current = null;
    const input = bindingVarInputRefs.current.get(index);
    if (input && typeof input.focus === "function") {
      input.focus();
    }
  }, [bindings]);

  // #7425: a removed binding row unmounts its invoking Remove button and
  // focus would fall back to <body>. Return focus to the Add binding
  // button so keyboard users keep their place (mirrors #6905/#6733), but
  // only when focus was actually lost — never steal a moved focus.
  useLayoutEffect(() => {
    if (!returnFocusToBindingAddRef.current) {
      return;
    }
    returnFocusToBindingAddRef.current = false;
    if (document.activeElement !== document.body) {
      return;
    }
    const btn = addBindingButtonRef.current;
    if (btn && !btn.disabled && typeof btn.focus === "function") {
      btn.focus();
    }
  }, [bindings]);

  const initialBindings = cloneBindings(detail?.bindings);
  const initialSlotKeys = new Set(
    asSlotList(detail?.slots).map((s) => slotKey(s)).filter((k) => k.length > 0),
  );
  const initialContentTypes = cloneNamedObjectRefs(detail?.associatedContentTypes);
  const initialSites = cloneNamedObjectRefs(detail?.associatedSites);

  const dirty =
    detail != null &&
    (label !== (detail.label || "") ||
      description !== (detail.description || "") ||
      source !== asSourceText(detail.templateSource) ||
      assembler !== (detail.assembler || "") ||
      assemblyUrl !== (detail.assemblyUrl || "") ||
      styleSheet !== (detail.styleSheet || "") ||
      templateType !== (detail.templateType || "") ||
      outputFormat !== (detail.outputFormat || "") ||
      aaType !== (detail.aaType || "") ||
      mimeType !== (detail.mimeType || "") ||
      charset !== (detail.charset || "") ||
      locationPrefix !== (detail.locationPrefix || "") ||
      locationSuffix !== (detail.locationSuffix || "") ||
      publishWhen !== (detail.publishWhen || "") ||
      globalTemplateUsage !== (detail.globalTemplateUsage || "") ||
      globalTemplate !== globalTemplateValue(detail) ||
      !bindingsEqual(bindings, initialBindings) ||
      !slotsEqual(slotKeys, initialSlotKeys) ||
      !namedObjectRefsEqual(contentTypes, initialContentTypes) ||
      !namedObjectRefsEqual(sites, initialSites));

  const trimmedCtInput = newCtName.trim();
  const ctInputValid = !trimmedCtInput || isAllowedContentTypeInput(trimmedCtInput);
  const trimmedSiteInput = newSiteName.trim();
  const siteInputValid = !trimmedSiteInput || isAllowedSiteInput(trimmedSiteInput);
  // A failed association load leaves an empty list that must not become the
  // save baseline: disable site editing until the server reports success.
  const sitesLoadFailed =
    Array.isArray(detail?.designGaps) &&
    detail.designGaps.some((g) => designGapCode(g) === "TPL_SITE_ASSOC_LOAD");
  const canAddSite =
    !!trimmedSiteInput && siteInputValid && !busy && heldLock && detail != null && !sitesLoadFailed;
  const canAddContentType =
    !!trimmedCtInput && ctInputValid && !busy && heldLock && detail != null;

  const objectGuid = resolveTemplateObjectGuid(detail, catalogGuid);

  // Normalized assembler display (#2626 slice 1): canonical epic label for
  // registered assemblers, raw value fallback, em-dash when blank.
  const assemblerLabel = templateAssemblerLabel(detail?.assembler) ?? "—";
  const assemblerShortId = templateAssemblerShortId(detail?.assembler) ?? "";
  const assemblerRaw =
    typeof detail?.assembler === "string" ? detail.assembler.trim() : "";

  function updateBinding(index: number, patch: Partial<TemplateBindingSummary>) {
    setBindings((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
    setNotice(null);
  }

  function removeBinding(index: number) {
    // #7425: arm focus return — the row's Remove button unmounts with it.
    returnFocusToBindingAddRef.current = true;
    setBindings((prev) => prev.filter((_, i) => i !== index));
    setExpandedExprRows((prev) => {
      const next = new Set<number>();
      for (const i of prev) {
        if (i < index) next.add(i);
        else if (i > index) next.add(i - 1);
      }
      return next;
    });
    setNotice(null);
  }

  function addBinding() {
    // #7425: autofocus the appended row's variable input once it mounts.
    // The draft gets a fresh id with no stored snapshot, so Escape
    // discards it instead of restoring a deleted sibling's values.
    pendingBindingFocusRef.current = bindings.length;
    const rowId = `binding-${bindingRowSeqRef.current++}`;
    setBindings((prev) => [
      ...prev,
      {
        executionOrder: prev.length + 1,
        variable: "",
        expression: "",
        rowId,
      },
    ]);
    setNotice(null);
  }

  function toggleExprExpanded(index: number) {
    setExpandedExprRows((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  // #7425: Escape in a row reverts that row to its own stored snapshot
  // without writing — the bindings PUT only fires on Save, so Escape never
  // calls the server. Identity (not position) keys the lookup, so a
  // surviving row keeps its own stored values after a sibling is removed.
  // A row with no stored snapshot was never saved and is discarded instead
  // (focus returns to Add).
  function handleBindingRowKeyDown(index: number, e: React.KeyboardEvent<HTMLElement>): void {
    if (e.key !== "Escape") {
      return;
    }
    if (busy || inflight.current) {
      return;
    }
    const row = bindings[index];
    const stored = row ? storedBindingRowsRef.current.get(row.rowId) : undefined;
    if (stored) {
      setBindings((prev) =>
        prev.map((b, i) =>
          i === index
            ? { executionOrder: stored.executionOrder, variable: stored.variable, expression: stored.expression, rowId: b.rowId }
            : b,
        ),
      );
      setNotice(null);
    } else {
      removeBinding(index);
    }
  }

  function toggleSlot(key: string) {
    setSlotKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setNotice(null);
  }

  function addContentType() {
    const trimmed = newCtName.trim();
    if (!trimmed || busy || !heldLock) {
      return;
    }
    if (!isAllowedContentTypeInput(trimmed)) {
      setCtError(DEV_MSG.TPL_CT_NAME_INVALID);
      return;
    }
    const looksLikeGuid = PERC_GUID_RE.test(trimmed);
    const exists = contentTypes.some((r) => {
      if (looksLikeGuid) {
        return (
          r.guid?.stringValue === trimmed ||
          (r.name || "").toLowerCase() === trimmed.toLowerCase()
        );
      }
      return (
        (r.name || "").toLowerCase() === trimmed.toLowerCase() ||
        r.guid?.stringValue === trimmed
      );
    });
    if (exists) {
      setCtError(DEV_MSG.TPL_CT_DUP);
      return;
    }
    setCtError(null);
    setNotice(null);
    setContentTypes((prev) => [
      ...prev,
      looksLikeGuid
        ? { guid: { stringValue: trimmed } }
        : { name: trimmed },
    ]);
    setNewCtName("");
  }

  // #7391: Escape clears the content-type add draft (no staging, no error
  // left showing) and returns focus to the add input so a replacement name
  // can be typed immediately. The input stays mounted, so focus is restored
  // directly instead of via an unmount layout effect (cf. #7390 editors).
  function handleCtInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Enter") {
      e.preventDefault();
      addContentType();
    } else if (e.key === "Escape") {
      setNewCtName("");
      setCtError(null);
      setNotice(null);
      ctInputRef.current?.focus();
    }
  }

  function removeContentType(index: number) {
    if (busy || !heldLock) {
      return;
    }
    setCtError(null);
    setNotice(null);
    setContentTypes((prev) => prev.filter((_, i) => i !== index));
  }

  function addSite() {
    const trimmed = newSiteName.trim();
    if (!trimmed || busy || !heldLock || sitesLoadFailed) {
      return;
    }
    if (!isAllowedSiteInput(trimmed)) {
      setSiteError(DEV_MSG.TPL_SITE_NAME_INVALID);
      return;
    }
    const looksLikeGuid = PERC_GUID_RE.test(trimmed);
    const exists = sites.some((r) => {
      if (looksLikeGuid) {
        return (
          r.guid?.stringValue === trimmed ||
          (r.name || "").toLowerCase() === trimmed.toLowerCase()
        );
      }
      return (
        (r.name || "").toLowerCase() === trimmed.toLowerCase() ||
        r.guid?.stringValue === trimmed
      );
    });
    if (exists) {
      setSiteError(DEV_MSG.TPL_SITE_DUP);
      return;
    }
    setSiteError(null);
    setNotice(null);
    setSites((prev) => [
      ...prev,
      looksLikeGuid ? { guid: { stringValue: trimmed } } : { name: trimmed },
    ]);
    setNewSiteName("");
  }

  function handleSiteInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Enter") {
      e.preventDefault();
      addSite();
    } else if (e.key === "Escape") {
      setNewSiteName("");
      setSiteError(null);
      setNotice(null);
      siteInputRef.current?.focus();
    }
  }

  function removeSite(index: number) {
    if (busy || !heldLock || sitesLoadFailed) {
      return;
    }
    setSiteError(null);
    setNotice(null);
    setSites((prev) => prev.filter((_, i) => i !== index));
  }

  function touchTemplateLastSave(): void {
    const savedAt = new Date().toISOString();
    setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
  }

  function templateLockerFromText(text: string): string | null {
    const m = /locked by ([A-Za-z0-9_@.\-]+)/i.exec(text || "");
    return m ? m[1] : null;
  }

  function templateLockerFromRecord(rec: Record<string, unknown>): string | null {
    for (const key of ["locker", "lockedBy", "user", "owner"]) {
      const v = rec[key];
      if (typeof v === "string" && v.trim()) {
        return v.trim();
      }
    }
    for (const v of Object.values(rec)) {
      if (typeof v === "string") {
        const found = templateLockerFromText(v);
        if (found) {
          return found;
        }
      } else if (v != null && typeof v === "object" && !Array.isArray(v)) {
        const found = templateLockerFromRecord(v as Record<string, unknown>);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }

  function extractTemplateLockLocker(err: unknown): string | null {
    if (!isApiError(err)) {
      return err instanceof Error ? templateLockerFromText(err.message) : null;
    }
    const body = err.body as unknown;
    if (typeof body === "string") {
      return templateLockerFromText(body);
    }
    if (body != null && typeof body === "object" && !Array.isArray(body)) {
      return templateLockerFromRecord(body as Record<string, unknown>);
    }
    return null;
  }

  function discardTemplateDrafts(next: TemplateDetail | null): void {
    if (next == null) {
      return;
    }
    const drafts = templateDraftResetValues(next);
    setLabel(drafts.label);
    setLabelShown(drafts.labelShown);
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
    setLabelNotice(null);
    setDescription(drafts.description);
    setDescriptionShown(drafts.descriptionShown);
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
    setDescriptionNotice(null);
    setSource(drafts.source);
    setAssembler(drafts.assembler);
    setAssemblyUrl(drafts.assemblyUrl);
    setStyleSheet(drafts.styleSheet);
    setTemplateType(drafts.templateType);
    setOutputFormat(drafts.outputFormat);
    setAaType(drafts.aaType);
    setMimeType(drafts.mimeType);
    setCharset(drafts.charset);
    setLocationPrefix(drafts.locationPrefix);
    setLocationSuffix(drafts.locationSuffix);
    setPublishWhen(drafts.publishWhen);
    setGlobalTemplateUsage(drafts.globalTemplateUsage);
    setGlobalTemplate(drafts.globalTemplate);
    setBindings(baselineBindingRows(next.bindings));
    setExpandedExprRows(new Set());
    setSlotKeys(drafts.slotKeys);
    setContentTypes(drafts.contentTypes);
    setNewCtName("");
    setCtError(null);
    setSites(drafts.sites);
    setNewSiteName("");
    setSiteError(null);
    setPendingUnassign(null);
  }

  async function handleEdit() {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const summary = await lockTemplate(idOrName);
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
        const locker = extractTemplateLockLocker(err);
        setLockConflict({ locker });
        setError(
          panelErrMsg(
            err,
            locker
              ? fillLockTemplate(DEV_MSG.LOCK_EDIT_CONFLICT_ERROR, [locker])
              : DEV_MSG.TPL_LOCK_ERROR,
          ),
        );
      } else {
        setLockConflict(null);
        setError(panelErrMsg(err, DEV_MSG.TPL_LOCK_ERROR));
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unlockTemplate(idOrName);
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo((prev) =>
        prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
      );
      setLockConflict(null);
      discardTemplateDrafts(detail);
      setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.TPL_UNLOCK_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleBack() {
    if (heldLockRef.current) {
      try {
        await unlockTemplate(idOrName);
      } catch {
        // Best-effort release so Back cannot trap the operator on a stale lock.
      }
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo((prev) =>
        prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
      );
      setLockConflict(null);
    }
    onBack();
  }

  function labelSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return TPL_LABEL_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return TPL_LABEL_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return TPL_LABEL_MSG.CONFLICT;
    return TPL_LABEL_MSG.ERROR;
  }

  function startLabelEdit(): void {
    if (
      !detail ||
      busy ||
      labelBusy ||
      descriptionBusy ||
      labelInflight.current ||
      descriptionInflight.current ||
      inflight.current ||
      descriptionEditing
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

  // #7390: Escape cancels the label edit without writing, reusing the
  // cancel guards above (busy/inflight stay, draft cleared, stored kept).
  function handleLabelKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelLabelEdit();
    }
  }

  // #7399: entry-guard wiring for handleLabelSave — snapshots component
  // state into the unit-testable isLabelSaveBlocked pure helper below so
  // the save path stays flat (was a 9-condition disjunction + nested branch).
  function labelSaveEntryBlocked(): boolean {
    return isLabelSaveBlocked({
      hasDetail: detail != null,
      labelEditing,
      heldLock,
      labelBusy,
      labelInflight: labelInflight.current,
      descriptionInflight: descriptionInflight.current,
      descriptionEditing,
      inflight: inflight.current,
      busy,
    });
  }

  // #7399: reports the lock-required error when the entry guard trips on a
  // mid-edit lock loss (startLabelEdit already requires a held lock).
  function reportLabelSaveLockError(): void {
    if (
      shouldReportLabelLockError({ heldLock, labelEditing, labelBusy, descriptionEditing })
    ) {
      setLabelError(DEV_MSG.TPL_LOCK_REQUIRED);
    }
  }

  async function handleLabelSave(): Promise<void> {
    if (labelSaveEntryBlocked()) {
      reportLabelSaveLockError();
      return;
    }
    // #7399: narrowing guard implied by labelSaveEntryBlocked() above
    // (hasDetail). TypeScript cannot narrow across the extracted helper,
    // so re-assert here to keep the non-null detail below type-safe.
    if (detail == null) {
      return;
    }
    const sent = templateLabelWrite(detail, labelDraft);
    if (sent === "unchanged") {
      setLabelEditing(false);
      setLabelDraft("");
      setLabelError(null);
      return;
    }
    if (storedTemplateLabel(labelDraft) === "") {
      // #7392: a blank label blocks the PUT before it fires, so the
      // stored label is kept. Named alert, same as the control
      // display-name required-field pattern (#7345).
      setLabelError(TPL_LABEL_MSG.REQUIRED);
      setLabelNotice(null);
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
      const saved = await updateTemplateDetail(idOrName, sent);
      const accepted = savedTemplateLabel(sent, detail, saved);
      if (accepted == null) {
        setLabel(previousLabel);
        setLabelShown(previousShown);
        setLabelError(TPL_LABEL_MSG.ERROR);
        setLabelNotice(null);
        return;
      }
      const nextDetail: TemplateDetail = { ...detail, label: accepted };
      setDetail(nextDetail);
      setLabel(accepted);
      setLabelShown(accepted);
      setLabelEditing(false);
      setLabelDraft("");
      setLabelNotice(sent.label ? TPL_LABEL_MSG.SAVED : TPL_LABEL_MSG.CLEARED);
      touchTemplateLastSave();
      onSaved?.(nextDetail);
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

  function descriptionSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return TPL_DESC_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return TPL_DESC_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return TPL_DESC_MSG.CONFLICT;
    return TPL_DESC_MSG.ERROR;
  }

  function canSaveDescription(): boolean {
    return !!(
      detail &&
      descriptionEditing &&
      heldLock &&
      !descriptionBusy &&
      !descriptionInflight.current &&
      !labelInflight.current &&
      !labelEditing &&
      !inflight.current &&
      !busy
    );
  }

  function needsDescriptionLockNotice(): boolean {
    return !heldLock && descriptionEditing && !descriptionBusy && !labelEditing;
  }

  function applySavedDescription(baseline: TemplateDetail, accepted: string): void {
    const nextDetail: TemplateDetail = { ...baseline, description: accepted };
    setDetail(nextDetail);
    setDescription(accepted);
    setDescriptionShown(accepted);
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionNotice(accepted ? TPL_DESC_MSG.SAVED : TPL_DESC_MSG.CLEARED);
    touchTemplateLastSave();
    onSaved?.(nextDetail);
  }

  function revertDescriptionSave(previousShown: string, message: string): void {
    setDescription(previousShown);
    setDescriptionShown(previousShown);
    setDescriptionError(message);
    setDescriptionNotice(null);
  }

  function startDescriptionEdit(): void {
    if (
      !detail ||
      busy ||
      descriptionBusy ||
      labelBusy ||
      descriptionInflight.current ||
      labelInflight.current ||
      inflight.current ||
      labelEditing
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

  // #7390: Escape cancels the description edit without writing, reusing the
  // cancel guards above (busy/inflight stay, draft cleared, stored kept).
  function handleDescriptionKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelDescriptionEdit();
    }
  }

  async function handleDescriptionSave(): Promise<void> {
    if (!detail || !canSaveDescription()) {
      if (needsDescriptionLockNotice()) {
        setDescriptionError(DEV_MSG.TPL_LOCK_REQUIRED);
      }
      return;
    }
    const sent = templateDescriptionWrite(detail, descriptionDraft);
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
      const saved = await updateTemplateDetail(idOrName, sent);
      const accepted = savedTemplateDescription(sent, detail, saved);
      if (accepted == null) {
        revertDescriptionSave(previousShown, TPL_DESC_MSG.ERROR);
        return;
      }
      applySavedDescription(detail, accepted);
    } catch (err: unknown) {
      revertDescriptionSave(previousShown, panelErrMsg(err, descriptionSaveFallback(err)));
    } finally {
      descriptionInflight.current = false;
      setDescriptionBusy(false);
      setBusy(false);
    }
  }

  function slotPayloadFor(keys: Set<string>): TemplateSlotSummary[] {
    const slotPayload: TemplateSlotSummary[] = [];
    const seen = new Set<string>();
    for (const s of allSlots) {
      const k = slotKey(s);
      if (!k || !keys.has(k) || seen.has(k)) continue;
      seen.add(k);
      slotPayload.push({
        name: s.name,
        label: s.label,
        guid: s.guid,
      });
    }
    // Keep any selected keys not in catalog (orphan names)
    for (const k of keys) {
      if (seen.has(k)) continue;
      if (k.startsWith("name:")) {
        slotPayload.push({ name: k.slice(5) });
      } else if (k.startsWith("guid:")) {
        slotPayload.push({ guid: { stringValue: k.slice(5) } });
      }
    }
    return slotPayload;
  }

  function templateSavePayload(keys: Set<string>): TemplateUpdateBody {
    return buildTemplateSavePayload({
      detail,
      label,
      description,
      source,
      assembler,
      assemblyUrl,
      styleSheet,
      templateType,
      outputFormat,
      aaType,
      mimeType,
      charset,
      locationPrefix,
      locationSuffix,
      publishWhen,
      globalTemplateUsage,
      globalTemplate,
      bindings,
      initialBindings,
      slotKeys: keys,
      initialSlotKeys,
      slotPayloadFor,
      contentTypes,
      initialContentTypes,
      sites,
      initialSites,
      sitesLoadFailed,
    });
  }

  function applySavedTemplate(saved: TemplateDetail) {
    setDetail(saved);
    setLabel(saved.label || "");
    setLabelShown(storedTemplateLabel(saved.label));
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
    setLabelNotice(null);
    setDescription(saved.description || "");
    setDescriptionShown(storedTemplateDescription(saved.description));
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
    setDescriptionNotice(null);
    setSource(asSourceText(saved.templateSource));
    setAssembler(saved.assembler || "");
    setAssemblyUrl(saved.assemblyUrl || "");
    setStyleSheet(saved.styleSheet || "");
    setTemplateType(saved.templateType || "");
    setOutputFormat(saved.outputFormat || "");
    setAaType(saved.aaType || "");
    setMimeType(saved.mimeType || "");
    setCharset(saved.charset || "");
    setLocationPrefix(saved.locationPrefix || "");
    setLocationSuffix(saved.locationSuffix || "");
    setPublishWhen(saved.publishWhen || "");
    setGlobalTemplateUsage(saved.globalTemplateUsage || "");
    setGlobalTemplate(globalTemplateValue(saved));
    setBindings(baselineBindingRows(saved.bindings));
    setSlotKeys(
      new Set(
        asSlotList(saved.slots)
          .map((s) => slotKey(s))
          .filter((x) => x.length > 0),
      ),
    );
    setContentTypes(cloneNamedObjectRefs(saved.associatedContentTypes));
    setCtError(null);
    setSites(cloneNamedObjectRefs(saved.associatedSites));
    setNewSiteName("");
    setSiteError(null);
  }

  function openUnassign(key: string) {
    if (busy || unassignBusy || !heldLock || detail == null) {
      return;
    }
    setError(null);
    setNotice(null);
    setPendingUnassign(key);
  }

  function cancelUnassign() {
    if (unassignBusy) return;
    // Cancel writes nothing: the slot mapping stays as the server stored it.
    setPendingUnassign(null);
  }

  async function handleUnassignConfirm() {
    const key = pendingUnassign;
    if (!detail || !key || !heldLock) {
      if (!heldLock && key) {
        setError(DEV_MSG.TPL_LOCK_REQUIRED);
      }
      return;
    }
    if (
      inflight.current ||
      descriptionInflight.current ||
      descriptionEditing ||
      labelInflight.current ||
      labelEditing ||
      busy ||
      unassignBusy
    ) {
      return;
    }
    const nextKeys = new Set(slotKeys);
    nextKeys.delete(key);
    if (slotsEqual(nextKeys, slotKeys)) {
      setPendingUnassign(null);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setUnassignBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateTemplateDetail(idOrName, templateSavePayload(nextKeys));
      applySavedTemplate(saved);
      setPendingUnassign(null);
      touchTemplateLastSave();
      setNotice(DEV_MSG.TPL_SAVED);
      onSaved?.(saved);
    } catch (err: unknown) {
      // 400/403/409 keep the mapping: slotKeys untouched, the region still
      // renders assigned; only the dialog closes with the error surfaced.
      setPendingUnassign(null);
      setError(panelErrMsg(err, DEV_MSG.TPL_SAVE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
      setUnassignBusy(false);
    }
  }

  async function handleSave() {
    if (!heldLock) {
      setError(DEV_MSG.TPL_LOCK_REQUIRED);
      return;
    }
    if (
      inflight.current ||
      descriptionInflight.current ||
      descriptionEditing ||
      labelInflight.current ||
      labelEditing
    ) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateTemplateDetail(idOrName, templateSavePayload(slotKeys));
      applySavedTemplate(saved);
      onSaved?.(saved);
      // #8000 Edit / Save / Cancel: a successful save persists and releases
      // the lock, returning the screen to read-only. The save instant is
      // tracked locally until the server populates lastSaveTime.
      const savedAt = new Date().toISOString();
      const savedName = saved.name?.trim();
      const savedGuid =
        saved.guid?.stringValue?.trim() || saved.guidString?.trim();
      const renamedDuringSave =
        Boolean(savedName) && savedName !== idOrName && savedGuid !== idOrName;
      const unlockKey = renamedDuringSave
        ? savedGuid || savedName || idOrName
        : idOrName;
      try {
        await unlockTemplate(unlockKey);
        heldLockRef.current = false;
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
      } catch (unlockErr: unknown) {
        // Save succeeded but the release failed: the server may still hold
        // the lock, so stay in edit mode — Cancel retries the release.
        // A 404 on the unchanged key means the lock is already gone; after a
        // rename, do not treat 404 as released so a lock on the renamed
        // template is never silently leaked.
        if (!renamedDuringSave && isApiError(unlockErr) && unlockErr.status === 404) {
          heldLockRef.current = false;
          setHeldLock(false);
          setLockConflict(null);
          setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
          setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
        } else {
          touchTemplateLastSave();
          setError(panelErrMsg(unlockErr, DEV_MSG.TPL_UNLOCK_ERROR));
        }
      }
    } catch (err: unknown) {
      // 400/403/409 keep the slot mapping: restore the server membership so a
      // failed unassign (or assign) never renders unassigned before success.
      setSlotKeys(new Set(initialSlotKeys));
      setError(panelErrMsg(err, DEV_MSG.TPL_SAVE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function exportErrMsg(err: unknown): string {
    if (isApiError(err) && err.status === 404) {
      return panelErrMsg(err, DEV_MSG.TPL_EXPORT_NOT_FOUND);
    }
    if (isApiError(err) && err.status === 403) {
      return panelErrMsg(err, DEV_MSG.TPL_EXPORT_FORBIDDEN);
    }
    return panelErrMsg(err, DEV_MSG.TPL_EXPORT_ERROR);
  }

  async function handleExport() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const exported = await exportTemplate(idOrName);
      downloadXmlFile(exported.xml, exported.filename);
    } catch (err: unknown) {
      setError(exportErrMsg(err));
    } finally {
      setBusy(false);
    }
  }

  function deleteErrMsg(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 403) return DEV_MSG.TPL_WRITE_FORBIDDEN;
      if (err.status === 404) return DEV_MSG.TPL_EXPORT_NOT_FOUND;
    }
    return panelErrMsg(err, DEV_MSG.TPL_DELETE_ERROR);
  }

  function copyErrMsg(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 409) return panelErrMsg(err, DEV_MSG.TPL_IMPORT_DUPLICATE);
      if (err.status === 400) return panelErrMsg(err, DEV_MSG.TPL_INVALID_NAME);
      if (err.status === 403) return panelErrMsg(err, DEV_MSG.TPL_WRITE_FORBIDDEN);
      if (err.status === 404) return panelErrMsg(err, DEV_MSG.TPL_EXPORT_NOT_FOUND);
    }
    return panelErrMsg(err, DEV_MSG.TPL_COPY_ERROR);
  }

  function requestCopy(ev: React.MouseEvent<HTMLElement>): void {
    if (!detail || busy || heldLockRef.current || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setCopyError(null);
    setCopyOpen(true);
  }

  function closeCopyDialog(): void {
    if (copyBusy) return;
    setCopyOpen(false);
    setCopyError(null);
  }

  async function handleCopyTemplate(targetName: string): Promise<void> {
    if (!detail || copyBusy || inflight.current) return;
    inflight.current = true;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const copied = await copyTemplate(idOrName, targetName);
      setCopyOpen(false);
      if (onCopied) {
        onCopied(copied);
      } else {
        setNotice(DEV_MSG.TPL_COPIED);
      }
    } catch (err: unknown) {
      setCopyError(copyErrMsg(err));
    } finally {
      inflight.current = false;
      setCopyBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (!detail || busy || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmDeleteOpen(true);
  }

  async function handleDelete(): Promise<void> {
    if (!detail || busy || inflight.current) return;
    setConfirmDeleteOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (heldLockRef.current) {
        try {
          await unlockTemplate(idOrName);
        } catch (unlockErr) {
          if (!(isApiError(unlockErr) && unlockErr.status === 404)) {
            throw unlockErr;
          }
        }
        heldLockRef.current = false;
        setHeldLock(false);
        setLockConflict(null);
      }
      await deleteTemplate(idOrName);
      setNotice(DEV_MSG.TPL_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      setError(deleteErrMsg(err));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    setSelectedTab(null);
  }, [idOrName]);

  const defaultTab =
    detail && !detail.variant && asSourceText(detail.templateSource).trim().length > 0
      ? "source"
      : "general";
  const activeTab = selectedTab ?? defaultTab;

  const slotsForTable = useMemo(() => {
    const base =
      allSlots.length > 0
        ? allSlots
        : asSlotList(detail?.slots).map((s) => ({
            name: s.name,
            label: s.label,
            guid: s.guid,
            description: s.description,
          }));
    const indexed = base.map((s, idx) => ({
      slot: s,
      key: slotKey(s) || `idx:${idx}`,
    }));
    indexed.sort((a, b) =>
      (a.slot.label || a.slot.name || "").localeCompare(
        b.slot.label || b.slot.name || "",
        undefined,
        { sensitivity: "base" },
      ),
    );
    return indexed;
  }, [allSlots, detail?.slots]);

  // #8068 (AS-05): editable Database publishing targets backed by $db.* bindings.
  const dbTargetBindings = useMemo(() => selectDbTargetBindings(bindings), [bindings]);

  function setDbTargetField(variable: string, expression: string) {
    setBindings((prev) =>
      upsertDbTargetBinding(prev, variable, expression, (executionOrder, v, expr) => ({
        executionOrder,
        variable: v,
        expression: expr,
        rowId: `binding-${bindingRowSeqRef.current++}`,
      })),
    );
    setNotice(null);
  }

  function removeDbTargetField(variable: string) {
    setBindings((prev) => removeDbTargetBinding(prev, variable));
    setNotice(null);
  }

  function addDbTargetRow() {
    const hasParent = dbTargetBindings.some(
      (b) => (b.variable || "").trim().toLowerCase() === "$db.parent",
    );
    const variable = hasParent ? nextDbChildVariable(bindings) : "$db.parent";
    setDbTargetField(variable, "'RXS_CT_TABLE'");
  }

  const sourceLines = useMemo(() => lineNumbersForSource(source), [source]);
  /** Live highlight mirror — always computed so highlighting stays active while editing (#8004). */
  const highlighted = useMemo(() => highlightTemplateSource(source), [source]);
  const gutterDigits = lineNumberGutterWidth(sourceLines.length);

  function syncSourceScroll(scrollTop: number, scrollLeft: number) {
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
    if (sourcePreviewRef.current) {
      sourcePreviewRef.current.scrollTop = scrollTop;
      sourcePreviewRef.current.scrollLeft = scrollLeft;
    }
  }

  async function handleCopySource() {
    const ok = await copyTextToClipboard(source);
    setCopyFeedback(ok ? "ok" : "err");
    if (copyFeedbackTimer.current != null) {
      clearTimeout(copyFeedbackTimer.current);
    }
    copyFeedbackTimer.current = setTimeout(() => setCopyFeedback("idle"), 2000);
  }

  function handleOpenSnippetLibrary(ev: React.SyntheticEvent) {
    openSnippetLibrary(ev);
    setSnippetOpen(true);
  }

  function handleInsertSnippet(insertText: string) {
    const ta = sourceEditRef.current;
    const start = ta?.selectionStart ?? source.length;
    const end = ta?.selectionEnd ?? start;
    const { next, caret } = insertTextAtSelection(source, insertText, start, end);
    setSource(next);
    setNotice(DEV_MSG.TPL_SNIPPET_INSERTED);
    setSnippetOpen(false);
    pendingCaretRef.current = caret;
  }

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-tpl"
      toolbarLabel={DEV_MSG.TPL_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      // Mirror the pre-migration Save guards (#8008 agy P1): the toolbar
      // enables Save on locked && dirty, so fold the inline-editor guards
      // into dirty to avoid an enabled Save that would silently no-op.
      dirty={dirty && !descriptionEditing && !labelEditing}
      canEdit={detail != null}
      onEdit={() => void handleEdit()}
      onSave={() => void handleSave()}
      onCancel={() => void handleCancel()}
      onRetry={() => void handleEdit()}
      extra={
        <>
          <button
            type="button"
            data-testid="developer-tpl-copy-action"
            aria-label={DEV_MSG.TPL_COPY}
            disabled={busy || heldLock || detail == null}
            onClick={requestCopy}
            style={{
              padding: "6px 12px",
              background: "transparent",
              color: "inherit",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              cursor: busy || heldLock || detail == null ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.TPL_COPY}
          </button>
          <button
            type="button"
            data-testid="developer-tpl-export"
            aria-label={DEV_MSG.TPL_EXPORT}
            disabled={busy || detail == null}
            onClick={() => void handleExport()}
            style={{
              padding: "6px 12px",
              background: "transparent",
              color: "inherit",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              cursor: busy || detail == null ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.TPL_EXPORT}
          </button>
          <button
            type="button"
            data-testid="developer-tpl-delete"
            aria-label={DEV_MSG.TPL_DELETE}
            disabled={busy || detail == null}
            onClick={requestDelete}
            style={{
              padding: "6px 12px",
              background: busy || detail == null ? catalogColors.disabled : "#c53030",
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: busy || detail == null ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.TPL_DELETE}
          </button>
        </>
      }
    />
  );

  const banners = (
    <>
      {error ? (
        <div
          role="alert"
          data-testid="developer-tpl-detail-error"
          style={{ color: catalogColors.error }}
        >
          {error}
        </div>
      ) : null}
      {notice ? (
        <div data-testid="developer-tpl-detail-notice" style={{ color: "#276749" }}>
          {notice}
        </div>
      ) : null}
    </>
  );

  const tabs: DeveloperObjectTab[] = detail
    ? [
        {
          id: "source",
          label: DEV_MSG.TPL_TAB_SOURCE,
          hidden: detail.variant === true,
          content: (
            <section data-testid="developer-tpl-source">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                  marginBottom: "8px",
                }}
              >
                <h3 id="developer-tpl-source-heading" style={{ fontSize: "1rem", margin: 0 }}>
                  {DEV_MSG.TPL_SOURCE}
                </h3>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <button
                    type="button"
                    data-testid="developer-tpl-snippet-open"
                    onClick={handleOpenSnippetLibrary}
                    disabled={busy}
                    style={{
                      ...sourceToolbarBtn,
                      cursor: busy ? "not-allowed" : "pointer",
                    }}
                    aria-label={DEV_MSG.TPL_SNIPPET_OPEN}
                  >
                    {DEV_MSG.TPL_SNIPPET_OPEN}
                  </button>
                  <button
                    type="button"
                    data-testid="developer-tpl-source-copy"
                    onClick={() => void handleCopySource()}
                    style={sourceToolbarBtn}
                    aria-label={DEV_MSG.TPL_SOURCE_COPY}
                  >
                    {DEV_MSG.TPL_SOURCE_COPY}
                  </button>
                  {copyFeedback !== "idle" ? (
                    <span
                      data-testid="developer-tpl-source-copy-feedback"
                      role="status"
                      style={{
                        fontSize: "0.85rem",
                        color: copyFeedback === "ok" ? "#276749" : catalogColors.error,
                      }}
                    >
                      {copyFeedback === "ok"
                        ? DEV_MSG.TPL_SOURCE_COPIED
                        : DEV_MSG.TPL_SOURCE_COPY_FAILED}
                    </span>
                  ) : null}
                </div>
              </div>
              <div style={{ ...sourceShell, display: "flex", minHeight: "55vh" }}>
                {/* Line-number gutter is decorative: numbers duplicate the editable source text. */}
                <div
                  ref={gutterRef}
                  data-testid="developer-tpl-source-lines"
                  aria-hidden="true"
                  style={{
                    flex: "0 0 auto",
                    minWidth: `${Math.max(2, gutterDigits) + 1}ch`,
                    padding: "12px 8px",
                    textAlign: "right",
                    color: catalogColors.empty,
                    background: "#edf2f7",
                    borderRight: `1px solid ${catalogColors.headerBorder}`,
                    overflow: "hidden",
                    userSelect: "none",
                    lineHeight: 1.45,
                    whiteSpace: "pre",
                  }}
                >
                  {sourceLines.map((n) => (
                    <div key={n} data-testid={`developer-tpl-source-ln-${n}`}>
                      {n}
                    </div>
                  ))}
                </div>
                {/*
                  Always-on live highlight (#8004): the highlighted <pre> is a
                  decorative mirror layered behind a transparent-text
                  <textarea>. Both layers share font/padding/line-height so
                  caret and gutter scroll stay aligned. The mirror duplicates
                  the textarea value, so it is hidden from assistive tech.
                */}
                <div
                  style={{
                    position: "relative",
                    flex: 1,
                    minWidth: 0,
                    minHeight: "55vh",
                  }}
                >
                  <pre
                    ref={sourcePreviewRef}
                    data-testid="developer-tpl-source-preview"
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      margin: 0,
                      padding: "12px",
                      overflow: "hidden",
                      font: "inherit",
                      lineHeight: 1.45,
                      whiteSpace: "pre",
                      background: "transparent",
                      pointerEvents: "none",
                    }}
                  >
                    {highlighted.map((line) => (
                      <div key={line.lineNumber} data-testid={`developer-tpl-source-hl-${line.lineNumber}`}>
                        {renderSourceTokens(line.tokens)}
                      </div>
                    ))}
                  </pre>
                  <textarea
                    ref={sourceEditRef}
                    data-testid="developer-tpl-source-edit"
                    aria-labelledby="developer-tpl-source-heading"
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      border: "none",
                      outline: "none",
                      resize: "none",
                      padding: "12px",
                      background: "transparent",
                      color: "transparent",
                      caretColor: "#1a202c",
                      font: "inherit",
                      lineHeight: 1.45,
                      boxSizing: "border-box",
                      whiteSpace: "pre",
                      overflow: "auto",
                    }}
                    value={source}
                    onChange={(e) => {
                      setSource(e.target.value);
                      setNotice(null);
                    }}
                    onScroll={(e) =>
                      syncSourceScroll(
                        e.currentTarget.scrollTop,
                        e.currentTarget.scrollLeft,
                      )
                    }
                    spellCheck={false}
                    disabled={busy}
                  />
                </div>
              </div>
            </section>
          ),
        },
        {
          id: "general",
          label: DEV_MSG.TPL_TAB_GENERAL,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                <h3 style={cardHeadingStyle}>{DEV_MSG.TPL_TAB_GENERAL}</h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                    gap: "16px",
                    alignItems: "start",
                  }}
                >
                  <div>
                    <label htmlFor="tpl-label" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_LABEL}
                    </label>
                    <input
                      id="tpl-label"
                      data-testid="developer-tpl-label"
                      style={inputStyle}
                      value={label}
                      disabled={labelBusy}
                      onChange={(e) => setLabel(e.target.value)}
                    />
                    <section
                      data-testid="developer-tpl-set-label"
                      aria-label={TPL_LABEL_MSG.ACTION}
                      style={{ marginTop: "8px" }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          flexWrap: "wrap",
                          fontSize: "0.85rem",
                        }}
                      >
                        <span
                          data-testid="developer-tpl-set-label-text"
                          data-tpl-label={labelShown}
                          style={{ color: catalogColors.muted }}
                        >
                          {labelShown}
                        </span>
                        {!labelEditing ? (
                          <button
                            type="button"
                            ref={labelEditButtonRef}
                            data-testid="developer-tpl-set-label-edit"
                            aria-label={TPL_LABEL_MSG.ACTION}
                            disabled={busy || labelBusy || descriptionBusy}
                            onClick={startLabelEdit}
                            style={{
                              padding: "3px 8px",
                              background: "transparent",
                              border: `1px solid ${catalogColors.softBorder}`,
                              borderRadius: "4px",
                              fontSize: "0.82rem",
                              cursor: busy ? "wait" : "pointer",
                            }}
                          >
                            {TPL_LABEL_MSG.ACTION}
                          </button>
                        ) : null}
                      </div>
                      {labelError ? (
                        <div
                          role="alert"
                          data-testid="developer-tpl-set-label-error"
                          style={{ color: catalogColors.error, marginTop: "4px", fontSize: "0.85rem" }}
                        >
                          {labelError}
                        </div>
                      ) : null}
                      {labelNotice ? (
                        <div
                          role="status"
                          data-testid="developer-tpl-set-label-notice"
                          style={{ color: "#276749", marginTop: "4px", fontSize: "0.85rem" }}
                        >
                          {labelNotice}
                        </div>
                      ) : null}
                      {labelEditing ? (
                        <div data-testid="developer-tpl-set-label-editor" style={{ marginTop: "8px" }}>
                          <label htmlFor="tpl-set-label-input" style={fieldLabelStyle}>
                            {TPL_LABEL_MSG.FIELD}
                          </label>
                          <input
                            id="tpl-set-label-input"
                            data-testid="developer-tpl-set-label-input"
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
                              data-testid="developer-tpl-set-label-save"
                              aria-label={TPL_LABEL_MSG.SAVE}
                              disabled={labelBusy || !heldLock}
                              onClick={() => void handleLabelSave()}
                              style={{
                                padding: "6px 12px",
                                background:
                                  labelBusy || !heldLock ? catalogColors.disabled : catalogColors.accent,
                                color: "#fff",
                                border: "none",
                                borderRadius: "4px",
                                cursor: labelBusy ? "wait" : heldLock ? "pointer" : "not-allowed",
                              }}
                            >
                              {TPL_LABEL_MSG.SAVE}
                            </button>
                            <button
                              type="button"
                              data-testid="developer-tpl-set-label-cancel"
                              disabled={labelBusy}
                              onClick={cancelLabelEdit}
                              style={{
                                padding: "6px 12px",
                                background: "transparent",
                                border: `1px solid ${catalogColors.softBorder}`,
                                borderRadius: "4px",
                                cursor: labelBusy ? "wait" : "pointer",
                              }}
                            >
                              {TPL_LABEL_MSG.CANCEL}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </section>
                  </div>

                  <div>
                    <label htmlFor="tpl-desc" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_DESCRIPTION}
                    </label>
                    <input
                      id="tpl-desc"
                      data-testid="developer-tpl-description"
                      style={inputStyle}
                      value={description}
                      disabled={descriptionBusy}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                    <section
                      data-testid="developer-tpl-set-description"
                      aria-label={TPL_DESC_MSG.ACTION}
                      style={{ marginTop: "8px" }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          flexWrap: "wrap",
                          fontSize: "0.85rem",
                        }}
                      >
                        <span
                          data-testid="developer-tpl-set-description-text"
                          data-tpl-description={descriptionShown}
                          style={{ color: catalogColors.muted }}
                        >
                          {descriptionShown}
                        </span>
                        {!descriptionEditing ? (
                          <button
                            type="button"
                            ref={descriptionEditButtonRef}
                            data-testid="developer-tpl-set-description-edit"
                            aria-label={TPL_DESC_MSG.ACTION}
                            disabled={busy || descriptionBusy}
                            onClick={startDescriptionEdit}
                            style={{
                              padding: "3px 8px",
                              background: "transparent",
                              border: `1px solid ${catalogColors.softBorder}`,
                              borderRadius: "4px",
                              fontSize: "0.82rem",
                              cursor: busy ? "wait" : "pointer",
                            }}
                          >
                            {TPL_DESC_MSG.ACTION}
                          </button>
                        ) : null}
                      </div>
                      {descriptionError ? (
                        <div
                          role="alert"
                          data-testid="developer-tpl-set-description-error"
                          style={{ color: catalogColors.error, marginTop: "4px", fontSize: "0.85rem" }}
                        >
                          {descriptionError}
                        </div>
                      ) : null}
                      {descriptionNotice ? (
                        <div
                          role="status"
                          data-testid="developer-tpl-set-description-notice"
                          style={{ color: "#276749", marginTop: "4px", fontSize: "0.85rem" }}
                        >
                          {descriptionNotice}
                        </div>
                      ) : null}
                      {descriptionEditing ? (
                        <div data-testid="developer-tpl-set-description-editor" style={{ marginTop: "8px" }}>
                          <label htmlFor="tpl-set-description-input" style={fieldLabelStyle}>
                            {TPL_DESC_MSG.FIELD}
                          </label>
                          <input
                            id="tpl-set-description-input"
                            data-testid="developer-tpl-set-description-input"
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
                              data-testid="developer-tpl-set-description-save"
                              aria-label={TPL_DESC_MSG.SAVE}
                              disabled={descriptionBusy || !heldLock}
                              onClick={() => void handleDescriptionSave()}
                              style={{
                                padding: "6px 12px",
                                background:
                                  descriptionBusy || !heldLock
                                    ? catalogColors.disabled
                                    : catalogColors.accent,
                                color: "#fff",
                                border: "none",
                                borderRadius: "4px",
                                cursor: descriptionBusy ? "wait" : heldLock ? "pointer" : "not-allowed",
                              }}
                            >
                              {TPL_DESC_MSG.SAVE}
                            </button>
                            <button
                              type="button"
                              data-testid="developer-tpl-set-description-cancel"
                              disabled={descriptionBusy}
                              onClick={cancelDescriptionEdit}
                              style={{
                                padding: "6px 12px",
                                background: "transparent",
                                border: `1px solid ${catalogColors.softBorder}`,
                                borderRadius: "4px",
                                cursor: descriptionBusy ? "wait" : "pointer",
                              }}
                            >
                              {TPL_DESC_MSG.CANCEL}
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </section>
                  </div>
                </div>
              </div>

              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                    gap: "12px 24px",
                  }}
                >
                  <dl
                    style={{
                      display: "grid",
                      gridTemplateColumns: "auto 1fr",
                      gap: "6px 16px",
                      margin: 0,
                      fontSize: "0.9rem",
                    }}
                  >
                    <dt style={{ color: catalogColors.muted }}>{DEV_MSG.TPL_META_ASSEMBLER}</dt>
                    <dd
                      style={{ margin: 0, ...monoCell }}
                      data-testid="developer-tpl-detail-assembler"
                      data-assembler-id={assemblerShortId}
                      title={assemblerRaw && assemblerRaw !== assemblerLabel ? assemblerRaw : undefined}
                    >
                      {assemblerLabel}
                    </dd>
                    <dt style={{ color: catalogColors.muted }}>{DEV_MSG.TPL_META_OUTPUT}</dt>
                    <dd style={{ margin: 0 }}>{detail.outputFormat || "—"}</dd>
                    <dt style={{ color: catalogColors.muted }}>{DEV_MSG.TPL_META_TYPE}</dt>
                    <dd style={{ margin: 0 }}>{detail.templateType || "—"}</dd>
                  </dl>
                  <dl
                    style={{
                      display: "grid",
                      gridTemplateColumns: "auto 1fr",
                      gap: "6px 16px",
                      margin: 0,
                      fontSize: "0.9rem",
                    }}
                  >
                    <dt style={{ color: catalogColors.muted }}>{DEV_MSG.TPL_META_AA}</dt>
                    <dd style={{ margin: 0 }}>{detail.aaType || "—"}</dd>
                    <dt style={{ color: catalogColors.muted }}>{DEV_MSG.TPL_META_MIME}</dt>
                    <dd style={{ margin: 0, ...monoCell }}>{detail.mimeType || "—"}</dd>
                    <dt style={{ color: catalogColors.muted }}>{DEV_MSG.TPL_META_VARIANT}</dt>
                    <dd style={{ margin: 0 }}>{detail.variant ? DEV_MSG.YES : DEV_MSG.NO}</dd>
                  </dl>
                </div>
              </div>

              <div
                data-testid="developer-tpl-props"
                style={{ ...detailSectionGroup, padding: "16px" }}
              >
                <h3 style={cardHeadingStyle}>{DEV_MSG.TPL_PROPS_HEADING}</h3>
                <p
                  style={{
                    color: catalogColors.muted,
                    fontSize: "0.9rem",
                    marginTop: 0,
                  }}
                >
                  {DEV_MSG.TPL_PROPS_HINT}
                </p>
                {detail.variant === true ? (
                  <p
                    data-testid="developer-tpl-variant-props-hint"
                    style={{
                      color: catalogColors.muted,
                      fontSize: "0.9rem",
                      marginTop: 0,
                    }}
                  >
                    {DEV_MSG.TPL_VARIANT_PROPS_HINT}
                  </p>
                ) : null}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "12px",
                  }}
                >
                  <div>
                    <label htmlFor="tpl-prop-assembler" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_META_ASSEMBLER}
                    </label>
                    <input
                      id="tpl-prop-assembler"
                      data-testid="developer-tpl-prop-assembler"
                      style={{ ...inputStyle, fontFamily: "monospace" }}
                      value={assembler}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setAssembler(e.target.value);
                        setNotice(null);
                      }}
                    />
                  </div>
                  {detail.variant === true ? (
                    <>
                      <div>
                        <label htmlFor="tpl-prop-assembly-url" style={fieldLabelStyle}>
                          {DEV_MSG.TPL_FORM_ASSEMBLY_URL}
                        </label>
                        <input
                          id="tpl-prop-assembly-url"
                          data-testid="developer-tpl-prop-assembly-url"
                          style={{ ...inputStyle, fontFamily: "monospace" }}
                          value={assemblyUrl}
                          disabled={!heldLock || busy}
                          onChange={(e) => {
                            setAssemblyUrl(e.target.value);
                            setNotice(null);
                          }}
                        />
                      </div>
                      <div>
                        <label htmlFor="tpl-prop-style-sheet" style={fieldLabelStyle}>
                          {DEV_MSG.TPL_FORM_STYLE_SHEET}
                        </label>
                        <input
                          id="tpl-prop-style-sheet"
                          data-testid="developer-tpl-prop-style-sheet"
                          style={{ ...inputStyle, fontFamily: "monospace" }}
                          value={styleSheet}
                          disabled={!heldLock || busy}
                          onChange={(e) => {
                            setStyleSheet(e.target.value);
                            setNotice(null);
                          }}
                        />
                      </div>
                    </>
                  ) : null}
                  <div>
                    <label htmlFor="tpl-prop-template-type" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_META_TYPE}
                    </label>
                    <select
                      id="tpl-prop-template-type"
                      data-testid="developer-tpl-prop-template-type"
                      style={inputStyle}
                      value={templateType}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setTemplateType(e.target.value);
                        setNotice(null);
                      }}
                    >
                      {templateType === "" ? <option value="">—</option> : null}
                      {enumOptions(TEMPLATE_TYPE_VALUES, templateType).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-output-format" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_META_OUTPUT}
                    </label>
                    <select
                      id="tpl-prop-output-format"
                      data-testid="developer-tpl-prop-output-format"
                      style={inputStyle}
                      value={outputFormat}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setOutputFormat(e.target.value);
                        setNotice(null);
                      }}
                    >
                      {outputFormat === "" ? <option value="">—</option> : null}
                      {enumOptions(TEMPLATE_OUTPUT_FORMAT_VALUES, outputFormat).map(
                        (v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-aa-type" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_META_AA}
                    </label>
                    <select
                      id="tpl-prop-aa-type"
                      data-testid="developer-tpl-prop-aa-type"
                      style={inputStyle}
                      value={aaType}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setAaType(e.target.value);
                        setNotice(null);
                      }}
                    >
                      {aaType === "" ? <option value="">—</option> : null}
                      {enumOptions(TEMPLATE_AA_TYPE_VALUES, aaType).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-mime-type" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_META_MIME}
                    </label>
                    <input
                      id="tpl-prop-mime-type"
                      data-testid="developer-tpl-prop-mime-type"
                      style={inputStyle}
                      value={mimeType}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setMimeType(e.target.value);
                        setNotice(null);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-charset" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_CHARSET}
                    </label>
                    <input
                      id="tpl-prop-charset"
                      data-testid="developer-tpl-prop-charset"
                      style={inputStyle}
                      value={charset}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setCharset(e.target.value);
                        setNotice(null);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-location-prefix" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_LOCATION_PREFIX}
                    </label>
                    <input
                      id="tpl-prop-location-prefix"
                      data-testid="developer-tpl-prop-location-prefix"
                      style={inputStyle}
                      value={locationPrefix}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setLocationPrefix(e.target.value);
                        setNotice(null);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-location-suffix" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_LOCATION_SUFFIX}
                    </label>
                    <input
                      id="tpl-prop-location-suffix"
                      data-testid="developer-tpl-prop-location-suffix"
                      style={inputStyle}
                      value={locationSuffix}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setLocationSuffix(e.target.value);
                        setNotice(null);
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-publish-when" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_PUBLISH_WHEN}
                    </label>
                    <select
                      id="tpl-prop-publish-when"
                      data-testid="developer-tpl-prop-publish-when"
                      style={inputStyle}
                      value={publishWhen}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setPublishWhen(e.target.value);
                        setNotice(null);
                      }}
                    >
                      {publishWhen === "" ? <option value="">—</option> : null}
                      {enumOptions(TEMPLATE_PUBLISH_WHEN_VALUES, publishWhen).map(
                        (v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-global-usage" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_GLOBAL_USAGE}
                    </label>
                    <select
                      id="tpl-prop-global-usage"
                      data-testid="developer-tpl-prop-global-usage"
                      style={inputStyle}
                      value={globalTemplateUsage}
                      disabled={!heldLock || busy}
                      onChange={(e) => {
                        setGlobalTemplateUsage(e.target.value);
                        setNotice(null);
                      }}
                    >
                      {globalTemplateUsage === "" ? <option value="">—</option> : null}
                      {enumOptions(
                        TEMPLATE_GLOBAL_USAGE_VALUES,
                        globalTemplateUsage,
                      ).map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tpl-prop-global-template" style={fieldLabelStyle}>
                      {DEV_MSG.TPL_FORM_GLOBAL_TEMPLATE}
                    </label>
                    <input
                      id="tpl-prop-global-template"
                      data-testid="developer-tpl-prop-global-template"
                      style={{ ...inputStyle, fontFamily: "monospace" }}
                      value={globalTemplate}
                      disabled={!heldLock || busy}
                      placeholder={DEV_MSG.TPL_FORM_GLOBAL_TEMPLATE_PLACEHOLDER}
                      onChange={(e) => {
                        setGlobalTemplate(e.target.value);
                        setNotice(null);
                      }}
                    />
                  </div>
                </div>
              </div>

              {Array.isArray(detail.designGaps) && detail.designGaps.length > 0 ? (
                <section
                  data-testid="developer-tpl-gaps"
                  style={{ ...detailSectionGroup, padding: "16px" }}
                >
                  <h3 style={cardHeadingStyle}>{DEV_MSG.TPL_GAPS}</h3>
                  <ul style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: 0 }}>
                    {detail.designGaps.map((g, i) => (
                      <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
                        {formatDesignGap(g)}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          ),
        },
        {
          id: "bindings",
          label: DEV_MSG.TPL_TAB_BINDINGS,
          count: bindings.length,
          hidden: detail.variant === true,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <section data-testid="developer-tpl-bindings">
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
                  {DEV_MSG.TPL_BINDINGS_HINT}
                </p>
                {bindings.length === 0 ? (
                  <p style={{ color: catalogColors.empty }}>{DEV_MSG.TPL_NONE}</p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-tpl-bindings-table"
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "0.95rem",
                      }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_ORDER}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_VARIABLE}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_EXPRESSION}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_ACTIONS}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bindings.map((b, i) => (
                          <tr
                            key={b.rowId}
                            style={tableRow}
                            data-testid={`developer-tpl-binding-row-${i}`}
                          >
                            <td style={{ padding: "8px", width: 72 }}>
                              <input
                                type="number"
                                data-testid={`developer-tpl-binding-order-${i}`}
                                style={{ ...inputStyle, width: 64 }}
                                value={b.executionOrder ?? i + 1}
                                min={1}
                                disabled={busy}
                                onChange={(e) =>
                                  updateBinding(i, {
                                    executionOrder: Number(e.target.value) || i + 1,
                                  })
                                }
                                onKeyDown={(e) => handleBindingRowKeyDown(i, e)}
                              />
                            </td>
                            <td style={{ padding: "8px" }}>
                              <input
                                data-testid={`developer-tpl-binding-var-${i}`}
                                style={{ ...inputStyle, fontFamily: "monospace" }}
                                value={b.variable || ""}
                                disabled={busy}
                                ref={(el) => {
                                  if (el) {
                                    bindingVarInputRefs.current.set(i, el);
                                  } else {
                                    bindingVarInputRefs.current.delete(i);
                                  }
                                }}
                                onChange={(e) => updateBinding(i, { variable: e.target.value })}
                                onKeyDown={(e) => handleBindingRowKeyDown(i, e)}
                              />
                            </td>
                            <BindingExpressionCell
                              index={i}
                              value={b.expression || ""}
                              busy={busy}
                              expanded={expandedExprRows.has(i)}
                              onChange={(next) => updateBinding(i, { expression: next })}
                              onToggleExpand={() => toggleExprExpanded(i)}
                              onKeyDown={(e) => handleBindingRowKeyDown(i, e)}
                            />
                            <td style={{ padding: "8px" }}>
                              <button
                                type="button"
                                data-testid={`developer-tpl-binding-remove-${i}`}
                                disabled={busy}
                                onClick={() => removeBinding(i)}
                                style={{
                                  background: "transparent",
                                  border: `1px solid ${catalogColors.softBorder}`,
                                  borderRadius: "4px",
                                  padding: "4px 8px",
                                  cursor: busy ? "not-allowed" : "pointer",
                                }}
                              >
                                {DEV_MSG.TPL_BINDING_REMOVE}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <button
                  type="button"
                  data-testid="developer-tpl-binding-add"
                  ref={addBindingButtonRef}
                  disabled={busy}
                  onClick={addBinding}
                  style={{
                    marginTop: 8,
                    padding: "6px 12px",
                    background: catalogColors.accent,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: busy ? "not-allowed" : "pointer",
                  }}
                >
                  {DEV_MSG.TPL_BINDING_ADD}
                </button>
              </section>
            </div>
          ),
        },
        {
          id: "db-targets",
          label: DEV_MSG.TPL_DB_TARGETS,
          count: dbTargetBindings.length,
          hidden: detail.variant === true,
          content: (
            <section
              style={{ display: "flex", flexDirection: "column", gap: "16px" }}
              data-testid="developer-tpl-db-targets"
              aria-label={DEV_MSG.TPL_DB_TARGETS}
            >
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: 0 }}>
                {DEV_MSG.TPL_DB_TARGETS_HINT}
              </p>

              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                <h3 style={cardHeadingStyle}>{DEV_MSG.TPL_DB_CONNECTION_HEADING}</h3>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "12px",
                  }}
                >
                  {(
                    [
                      {
                        variable: "$db.database",
                        label: DEV_MSG.TPL_DB_FIELD_DATABASE,
                        testId: "developer-tpl-db-field-database",
                      },
                      {
                        variable: "$db.drivertype",
                        label: DEV_MSG.TPL_DB_FIELD_DRIVERTYPE,
                        testId: "developer-tpl-db-field-drivertype",
                      },
                      {
                        variable: "$db.resource",
                        label: DEV_MSG.TPL_DB_FIELD_RESOURCE,
                        testId: "developer-tpl-db-field-resource",
                      },
                      {
                        variable: "$db.origin",
                        label: DEV_MSG.TPL_DB_FIELD_ORIGIN,
                        testId: "developer-tpl-db-field-origin",
                      },
                      {
                        variable: "$db.action",
                        label: DEV_MSG.TPL_DB_FIELD_ACTION,
                        testId: "developer-tpl-db-field-action",
                      },
                      {
                        variable: "$db.parent",
                        label: DEV_MSG.TPL_DB_FIELD_PARENT,
                        testId: "developer-tpl-db-field-parent",
                      },
                    ] as const
                  ).map((field) => (
                    <label
                      key={field.variable}
                      style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "0.9rem" }}
                    >
                      <span>{field.label}</span>
                      <input
                        type="text"
                        data-testid={field.testId}
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={getDbBindingExpression(bindings, field.variable)}
                        disabled={busy}
                        onChange={(e) => setDbTargetField(field.variable, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginBottom: "8px",
                  }}
                >
                  <h3 style={{ ...cardHeadingStyle, margin: 0 }}>{DEV_MSG.TPL_DB_TABLES_HEADING}</h3>
                  <button
                    type="button"
                    data-testid="developer-tpl-db-target-add"
                    disabled={busy}
                    onClick={addDbTargetRow}
                    style={{
                      padding: "6px 12px",
                      background: catalogColors.accent,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: busy ? "not-allowed" : "pointer",
                    }}
                  >
                    {dbTargetBindings.some(
                      (b) => (b.variable || "").trim().toLowerCase() === "$db.parent",
                    )
                      ? DEV_MSG.TPL_DB_CHILD_ADD
                      : DEV_MSG.TPL_DB_PARENT_ADD}
                  </button>
                </div>
                {dbTargetBindings.length === 0 ? (
                  <p style={{ color: catalogColors.empty, margin: 0 }}>
                    {DEV_MSG.TPL_DB_TABLES_NONE}
                  </p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-tpl-db-targets-table"
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "0.95rem",
                      }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_ORDER}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_VARIABLE}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_EXPRESSION}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_ACTIONS}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dbTargetBindings.map((b, i) => (
                          <tr
                            key={(b as BindingRow).rowId ?? `${b.variable ?? ""}-${i}`}
                            style={tableRow}
                            data-testid={`developer-tpl-db-target-row-${i}`}
                          >
                            <td style={{ padding: "8px", ...monoCell }}>
                              {b.executionOrder ?? i + 1}
                            </td>
                            <td style={{ padding: "8px", ...monoCell }}>
                              {b.variable || ""}
                            </td>
                            <td style={{ padding: "8px" }}>
                              <input
                                type="text"
                                data-testid={`developer-tpl-db-target-expr-${i}`}
                                style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                                value={b.expression || ""}
                                disabled={busy}
                                onChange={(e) =>
                                  setDbTargetField(b.variable || "", e.target.value)
                                }
                              />
                            </td>
                            <td style={{ padding: "8px" }}>
                              <button
                                type="button"
                                data-testid={`developer-tpl-db-target-remove-${i}`}
                                disabled={busy}
                                onClick={() => removeDbTargetField(b.variable || "")}
                                style={{
                                  background: "transparent",
                                  border: `1px solid ${catalogColors.softBorder}`,
                                  borderRadius: "4px",
                                  padding: "4px 8px",
                                  cursor: busy ? "not-allowed" : "pointer",
                                }}
                              >
                                {DEV_MSG.TPL_BINDING_REMOVE}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ),
        },
        {
          id: "slots",
          label: DEV_MSG.TPL_TAB_SLOTS,
          count: slotKeys.size,
          content: (
            <section data-testid="developer-tpl-slots">
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
                {DEV_MSG.TPL_SLOTS_HINT}
              </p>
              {slotsForTable.length === 0 ? (
                <p style={{ color: catalogColors.empty }}>{DEV_MSG.TPL_NONE}</p>
              ) : (
                <DeveloperSlushBucket
                  testId="developer-tpl-slots-table"
                  testIdPrefix="developer-tpl-slot-slush"
                  items={slotsForTable.map(({ slot: s, key }) => ({
                    key,
                    label: s.label || s.name || key,
                    subtitle: s.name || undefined,
                    selected: slotKeys.has(key),
                    checkboxTestId: `developer-tpl-slot-check-${key}`,
                    checkboxAriaLabel: `Include slot ${s.label || s.name || key}`,
                  }))}
                  onToggle={(key) => toggleSlot(key)}
                  onToggleMany={(keys, nextSelected) => {
                    setSlotKeys((prev) => {
                      const next = new Set(prev);
                      for (const k of keys) {
                        if (nextSelected) next.add(k);
                        else next.delete(k);
                      }
                      return next;
                    });
                    setNotice(null);
                  }}
                  disabled={busy}
                  availableFilter={slotFilter}
                  onAvailableFilterChange={setSlotFilter}
                  availableFilterTestId="developer-tpl-slot-filter"
                  availableFilterAriaLabel={DEV_MSG.TPL_SLOT_FILTER_LABEL}
                  availableFilterPlaceholder={DEV_MSG.TPL_SLOT_FILTER_PLACEHOLDER}
                  filterBothPanes={true}
                  renderSelectedAction={(item) => (
                    <button
                      type="button"
                      data-testid={`developer-tpl-slot-unassign-${item.key}`}
                      disabled={busy || unassignBusy || !heldLock}
                      onClick={() => openUnassign(item.key)}
                      aria-label={`${DEV_MSG.TPL_SLOT_UNASSIGN} ${item.label}`}
                      style={{
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        padding: "4px 8px",
                        cursor:
                          busy || unassignBusy || !heldLock ? "not-allowed" : "pointer",
                      }}
                    >
                      {DEV_MSG.TPL_SLOT_UNASSIGN}
                    </button>
                  )}
                />
              )}
            </section>
          ),
        },
        {
          id: "content-types",
          label: DEV_MSG.TPL_TAB_CONTENT_TYPES,
          count: contentTypes.length,
          content: (
            <section data-testid="developer-tpl-ct-assoc">
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
                {DEV_MSG.TPL_CT_ASSOC_HINT}
              </p>
              {ctError ? (
                <div
                  role="alert"
                  data-testid="developer-tpl-ct-error"
                  style={{ color: catalogColors.error, marginBottom: "8px" }}
                >
                  {ctError}
                </div>
              ) : null}
              {!ctInputValid ? (
                <div
                  role="alert"
                  data-testid="developer-tpl-ct-name-invalid"
                  style={{ color: catalogColors.error, marginBottom: "8px" }}
                >
                  {DEV_MSG.TPL_CT_NAME_INVALID}
                </div>
              ) : null}
              {contentTypes.length === 0 ? (
                <p style={{ color: catalogColors.empty }} data-testid="developer-tpl-ct-empty">
                  {DEV_MSG.TPL_CT_EMPTY}
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table
                    data-testid="developer-tpl-ct-table"
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "0.95rem",
                    }}
                  >
                    <thead>
                      <tr style={tableHeaderRow}>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_LABEL}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_NAME}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_CT_COL_GUID}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_ACTIONS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {contentTypes.map((ct, i) => (
                        <tr
                          key={refKey(ct, i)}
                          style={tableRow}
                          data-testid={`developer-tpl-ct-row-${i}`}
                        >
                          <td style={{ padding: "8px" }}>{ct.label || "—"}</td>
                          <td
                            style={{ padding: "8px", fontFamily: "monospace" }}
                            data-testid={`developer-tpl-ct-name-${i}`}
                          >
                            {ct.name || "—"}
                          </td>
                          <td
                            style={{ padding: "8px", fontFamily: "monospace" }}
                            data-testid={`developer-tpl-ct-guid-${i}`}
                          >
                            {ct.guid?.stringValue ||
                              (ct.guid?.uuid != null ? String(ct.guid.uuid) : "—")}
                          </td>
                          <td style={{ padding: "8px" }}>
                            <button
                              type="button"
                              data-testid={`developer-tpl-ct-remove-${i}`}
                              aria-label={`${DEV_MSG.TPL_CT_REMOVE} ${
                                ct.name || ct.label || `row ${i}`
                              }`}
                              disabled={busy || !heldLock}
                              onClick={() => removeContentType(i)}
                              style={{
                                background: "transparent",
                                border: `1px solid ${catalogColors.softBorder}`,
                                borderRadius: "4px",
                                padding: "4px 8px",
                                cursor: busy || !heldLock ? "not-allowed" : "pointer",
                              }}
                            >
                              {DEV_MSG.TPL_CT_REMOVE}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
                <label style={{ display: "block" }}>
                  <span style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}>
                    {DEV_MSG.TPL_CT_ADD}
                  </span>
                  <input
                    data-testid="developer-tpl-ct-input"
                    ref={ctInputRef}
                    style={inputStyle}
                    value={newCtName}
                    disabled={busy || !heldLock}
                    placeholder={DEV_MSG.TPL_CT_NAME_PLACEHOLDER}
                    onChange={(e) => {
                      setNewCtName(e.target.value);
                      setCtError(null);
                    }}
                    onKeyDown={handleCtInputKeyDown}
                  />
                </label>
                <button
                  type="button"
                  data-testid="developer-tpl-ct-add"
                  disabled={!canAddContentType}
                  onClick={addContentType}
                  style={{
                    padding: "8px 12px",
                    background: canAddContentType ? catalogColors.accent : catalogColors.disabled,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: canAddContentType ? "pointer" : "not-allowed",
                  }}
                >
                  {DEV_MSG.TPL_CT_ADD}
                </button>
              </div>
            </section>
          ),
        },
        {
          id: "sites",
          label: DEV_MSG.TPL_TAB_SITES,
          count: sites.length,
          content: (
            <section data-testid="developer-tpl-sites">
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
                {DEV_MSG.TPL_SITES_HINT}
              </p>
              {sitesLoadFailed ? (
                <div
                  role="alert"
                  data-testid="developer-tpl-sites-gap"
                  style={{ color: catalogColors.error, marginBottom: "8px" }}
                >
                  {DEV_MSG.TPL_SITES_GAP}
                </div>
              ) : null}
              {siteError ? (
                <div
                  role="alert"
                  data-testid="developer-tpl-sites-error"
                  style={{ color: catalogColors.error, marginBottom: "8px" }}
                >
                  {siteError}
                </div>
              ) : null}
              {!siteInputValid ? (
                <div
                  role="alert"
                  data-testid="developer-tpl-sites-name-invalid"
                  style={{ color: catalogColors.error, marginBottom: "8px" }}
                >
                  {DEV_MSG.TPL_SITE_NAME_INVALID}
                </div>
              ) : null}
              {sites.length === 0 ? (
                <p style={{ color: catalogColors.empty }} data-testid="developer-tpl-sites-empty">
                  {DEV_MSG.TPL_SITES_EMPTY}
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table
                    data-testid="developer-tpl-sites-table"
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "0.95rem",
                    }}
                  >
                    <thead>
                      <tr style={tableHeaderRow}>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_LABEL}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_NAME}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_CT_COL_GUID}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.TPL_COL_ACTIONS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sites.map((site, i) => (
                        <tr
                          key={refKey(site, i)}
                          style={tableRow}
                          data-testid={`developer-tpl-sites-row-${i}`}
                        >
                          <td style={{ padding: "8px" }}>{site.label || "—"}</td>
                          <td
                            style={{ padding: "8px", fontFamily: "monospace" }}
                            data-testid={`developer-tpl-sites-name-${i}`}
                          >
                            {site.name || "—"}
                          </td>
                          <td
                            style={{ padding: "8px", fontFamily: "monospace" }}
                            data-testid={`developer-tpl-sites-guid-${i}`}
                          >
                            {site.guid?.stringValue ||
                              (site.guid?.uuid != null ? String(site.guid.uuid) : "—")}
                          </td>
                          <td style={{ padding: "8px" }}>
                            <button
                              type="button"
                              data-testid={`developer-tpl-sites-remove-${i}`}
                              aria-label={`${DEV_MSG.TPL_SITE_REMOVE} ${
                                site.name || site.label || `row ${i}`
                              }`}
                              disabled={busy || !heldLock}
                              onClick={() => removeSite(i)}
                              style={{
                                background: "transparent",
                                border: `1px solid ${catalogColors.softBorder}`,
                                borderRadius: "4px",
                                padding: "4px 8px",
                                cursor: busy || !heldLock ? "not-allowed" : "pointer",
                              }}
                            >
                              {DEV_MSG.TPL_SITE_REMOVE}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
                <label style={{ display: "block" }}>
                  <span style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}>
                    {DEV_MSG.TPL_SITE_ADD}
                  </span>
                  <input
                    data-testid="developer-tpl-sites-input"
                    ref={siteInputRef}
                    style={inputStyle}
                    value={newSiteName}
                    disabled={busy || !heldLock || sitesLoadFailed}
                    placeholder={DEV_MSG.TPL_SITE_NAME_PLACEHOLDER}
                    onChange={(e) => {
                      setNewSiteName(e.target.value);
                      setSiteError(null);
                    }}
                    onKeyDown={handleSiteInputKeyDown}
                  />
                </label>
                <button
                  type="button"
                  data-testid="developer-tpl-sites-add"
                  disabled={!canAddSite}
                  onClick={addSite}
                  style={{
                    padding: "8px 12px",
                    background: canAddSite ? catalogColors.accent : catalogColors.disabled,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: canAddSite ? "pointer" : "not-allowed",
                  }}
                >
                  {DEV_MSG.TPL_SITE_ADD}
                </button>
              </div>
            </section>
          ),
        },
        {
          id: "security",
          label: DEV_MSG.TPL_TAB_SECURITY,
          content: (
            <ObjectAclSection
              objectGuid={objectGuid}
              objectKind="template"
              testIdPrefix="developer-tpl-acl"
            />
          ),
        },
      ]
    : [];

  return (
    <DeveloperObjectEditor
      testId="developer-tpl-detail"
      testIdPrefix="developer-tpl"
      backLabel={DEV_MSG.TPL_BACK}
      backTestId="developer-tpl-back"
      onBack={() => void handleBack()}
      title={detail ? label || detail.name || idOrName : undefined}
      titleTestId="developer-tpl-detail-title"
      subtitle={
        detail ? (
          <>
            <span data-testid="developer-tpl-detail-name">{detail.name}</span>
            {detail.templateId != null ? ` · ${detail.templateId}` : ""}
            {" · "}
            <span data-testid="developer-tpl-detail-guid">{objectGuid || "—"}</span>
          </>
        ) : undefined
      }
      toolbar={lockToolbar}
      banners={banners}
      loading={
        detail == null ? (
          loading ? (
            <div data-testid="developer-tpl-detail-loading">
              {DEV_MSG.TPL_DETAIL_LOADING}
            </div>
          ) : (
            <></>
          )
        ) : undefined
      }
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setSelectedTab}
      tabListLabel={DEV_MSG.TPL_TABS_LABEL}
      extra={
        detail ? (
          <>
            <SnippetLibraryDialog
              open={snippetOpen}
              onCancel={() => setSnippetOpen(false)}
              onInsert={(text) => handleInsertSnippet(text)}
            />
            {copyOpen ? (
              <TemplateCopyDialog
                sourceName={detail.name || idOrName}
                busy={copyBusy}
                error={copyError}
                onCancel={closeCopyDialog}
                onConfirm={(targetName) => void handleCopyTemplate(targetName)}
              />
            ) : null}
            <CatalogConfirmDialog
              open={pendingUnassign != null}
              busy={unassignBusy}
              message={
                pendingUnassign
                  ? `${DEV_MSG.TPL_SLOT_UNASSIGN_CONFIRM} (${pendingUnassign.replace(/^name:|^guid:/, "")})`
                  : ""
              }
              onCancel={cancelUnassign}
              onConfirm={() => void handleUnassignConfirm()}
            />
            <CatalogConfirmDialog
              open={confirmDeleteOpen}
              busy={busy}
              message={DEV_MSG.TPL_DELETE_CONFIRM}
              onCancel={() => setConfirmDeleteOpen(false)}
              onConfirm={() => void handleDelete()}
            />
          </>
        ) : undefined
      }
    />
  );
}
