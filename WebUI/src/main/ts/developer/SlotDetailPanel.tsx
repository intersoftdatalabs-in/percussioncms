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
import { detailSectionGroup } from "./catalogStyles";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { ObjectAclSection } from "./ObjectAclSection";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { extractRestErrorMessage, isApiError } from "../api/client";
import { objectGuidString } from "../api/displayFormatGuid";
import {
  copySlot,
  createSlot,
  deleteSlot,
  getSlotDetail,
  isSlotCreateReady,
  isValidSlotName,
  lockSlot,
  unlockSlot,
  updateSlotDetail,
} from "../api/developer/assemblyApi";
import { extensionRefsForInterface, listExtensions } from "../api/developer/extensionsApi";
import { listRelationshipTypes } from "../api/developer/relationshipTypesApi";
import {
  buildSlotUpdateBody,
  normalizeSlotAssociations,
  normalizeSlotDesignGaps,
  normalizeSlotStringMap,
  slotAssociationWriteRequested,
  slotAssociationsEqual,
  slotFinderWriteRequested,
} from "../api/developer/slotLists";
import {
  emptyLayoutDraft,
  emptyStylesDraft,
  layoutDraftFromMap,
  layoutDraftsEqual,
  stylesDraftFromMap,
  stylesDraftsEqual,
  type SlotLayoutDraft,
  type SlotStylesDraft,
} from "../design/slotLayoutStyles";
import { DESIGN_MSG } from "../design/messages";
import {
  designGapCode,
  designGapKey,
  formatDesignGap,
  type DesignGap,
} from "../api/developer/designGaps";
import type { SlotAssociationSummary, SlotDetail } from "../api/developer/types";
import { catalogColors, backButton, errorAlert, metaGrid, monoCell } from "./catalogStyles";
import { SimpleCatalogTable } from "./CatalogTable";
import {
  DeveloperLockToolbar,
  fillLockTemplate,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { savedSlotDescription, slotDescriptionWrite, storedSlotDescription } from "./slotDescription";
import { SLOT_DESC_MSG } from "./slotDescriptionMessages";
import { savedSlotLabel, slotLabelWrite, storedSlotLabel } from "./slotLabel";
import { SLOT_LABEL_MSG } from "./slotLabelMessages";

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

/** Create-flow wizard steps: identity first, type + create last (#7641, parent #1690). */
const SLOT_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.SLOT_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.SLOT_WIZ_STEP_DETAILS },
];

function guidKey(g: { stringValue?: string; uuid?: number } | undefined, fallback: string): string {
  if (g?.stringValue) return g.stringValue;
  if (g?.uuid != null) return String(g.uuid);
  return fallback;
}

function assocKey(a: SlotAssociationSummary, index: number): string {
  return `${guidKey(a.contentTypeGuid, "ct")}:${guidKey(a.templateGuid, "tpl")}:${index}`;
}

const PERC_GUID_RE = /^\d+-\d+-\d+$/;

function cloneAssociations(list: unknown): SlotAssociationSummary[] {
  return normalizeSlotAssociations(list).map((a) => ({
    contentTypeGuid: a.contentTypeGuid ? { ...a.contentTypeGuid } : undefined,
    contentTypeName: a.contentTypeName,
    contentTypeLabel: a.contentTypeLabel,
    templateGuid: a.templateGuid ? { ...a.templateGuid } : undefined,
    templateName: a.templateName,
    templateLabel: a.templateLabel,
  }));
}

function assocDisplay(name?: string, label?: string, guid?: { stringValue?: string; uuid?: number }): string {
  if (name) return name;
  if (label) return label;
  if (guid?.stringValue) return guid.stringValue;
  if (guid?.uuid != null) return String(guid.uuid);
  return "—";
}

function assocRefFromInput(raw: string): Pick<SlotAssociationSummary, "contentTypeName" | "contentTypeGuid"> {
  const trimmed = raw.trim();
  if (PERC_GUID_RE.test(trimmed)) {
    return { contentTypeGuid: { stringValue: trimmed } };
  }
  return { contentTypeName: trimmed };
}

function slotDesignGaps(list: unknown): DesignGap[] {
  return normalizeSlotDesignGaps(list);
}

type FinderArgRow = { key: string; value: string };

function argsFromMap(map: Record<string, string>): FinderArgRow[] {
  return Object.entries(map).map(([key, value]) => ({ key, value }));
}

function mapFromArgRows(rows: FinderArgRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) {
    const k = row.key.trim();
    if (!k) {
      continue;
    }
    out[k] = row.value;
  }
  return out;
}

/**
 * ADR-003 layout/styles drafts for a loaded slot (#9922). Maps are normalized
 * first so JAXB {@code entry} envelopes and numeric values read the same way
 * the Design template slot editor reads them.
 */
function layoutStylesDraftsFromDetail(detail: SlotDetail | null | undefined): {
  layout: SlotLayoutDraft;
  styles: SlotStylesDraft;
} {
  return {
    layout: layoutDraftFromMap(normalizeSlotStringMap(detail?.slotLayout)),
    styles: stylesDraftFromMap(normalizeSlotStringMap(detail?.slotStyles)),
  };
}

function revertFinderFromDetail(detail: SlotDetail | null): {
  finderName: string;
  relationshipName: string;
  argRows: FinderArgRow[];
} {
  return {
    finderName: detail?.finderName || "",
    relationshipName: detail?.relationshipName || "",
    argRows: argsFromMap(normalizeSlotStringMap(detail?.finderArguments)),
  };
}

function createSaveFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.SLOT_SAVE_ERROR;
  if (err.status === 409) return DEV_MSG.SLOT_DUPLICATE;
  if (err.status === 403) return DEV_MSG.SLOT_FORBIDDEN;
  if (err.status === 400) {
    const msg = extractRestErrorMessage(err.body) || "";
    if (/slotType.*(invalid|must be|REGULAR|INLINE)/i.test(msg)) {
      return DEV_MSG.SLOT_TYPE_INVALID;
    }
    return DEV_MSG.SLOT_NAME_INVALID;
  }
  return DEV_MSG.SLOT_SAVE_ERROR;
}

function deleteFallback(err: unknown, systemSlot: boolean | undefined): string {
  if (!isApiError(err)) return DEV_MSG.SLOT_DELETE_ERROR;
  if (err.status === 403) return DEV_MSG.SLOT_FORBIDDEN;
  if (err.status === 409) {
    const msg = extractRestErrorMessage(err.body) || "";
    if (systemSlot || /system.?slot/i.test(msg)) return DEV_MSG.SLOT_DELETE_SYSTEM;
  }
  return DEV_MSG.SLOT_DELETE_ERROR;
}

function updateSaveFallback(err: unknown): string {
  if (!isApiError(err)) return DEV_MSG.SLOT_SAVE_ERROR;
  if (err.status === 403) return DEV_MSG.SLOT_FORBIDDEN;
  if (err.status === 409) {
    const msg = extractRestErrorMessage(err.body) || "";
    if (/already exists/i.test(msg)) return DEV_MSG.SLOT_DUPLICATE;
    if (/system slot/i.test(msg)) return DEV_MSG.SLOT_RENAME_SYSTEM;
    return DEV_MSG.SLOT_LOCK_REQUIRED;
  }
  if (err.status === 400) {
    const msg = extractRestErrorMessage(err.body) || "";
    if (/name is required|cannot contain whitespace|must not contain wildcards/i.test(msg)) {
      return DEV_MSG.SLOT_NAME_INVALID;
    }
    if (/invalid finder|extension name not valid/i.test(msg)) {
      return DEV_MSG.SLOT_FINDER_INVALID;
    }
    if (/unknown relationship/i.test(msg)) return DEV_MSG.SLOT_RELATIONSHIP_INVALID;
    if (/association\[|not found|requires name or guid/i.test(msg)) {
      return DEV_MSG.SLOT_ASSOC_UNKNOWN;
    }
  }
  return DEV_MSG.SLOT_SAVE_ERROR;
}

export function SlotDetailPanel({
  idOrName,
  onBack,
  onSaved,
  onDeleted,
}: {
  /** null = create mode */
  idOrName: string | null;
  onBack: () => void;
  onSaved?: (detail: SlotDetail) => void;
  onDeleted?: () => void;
}): React.ReactElement {
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  /** Create-flow wizard step (0 = identity, 1 = type and create). */
  const [createStep, setCreateStep] = useState(0);
  const [detail, setDetail] = useState<SlotDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("general");
  const [loading, setLoading] = useState(idOrName != null);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionShown, setDescriptionShown] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [descriptionNotice, setDescriptionNotice] = useState<string | null>(null);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [labelShown, setLabelShown] = useState("");
  const [labelDraft, setLabelDraft] = useState("");
  const [labelEditing, setLabelEditing] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [labelNotice, setLabelNotice] = useState<string | null>(null);
  const [labelBusy, setLabelBusy] = useState(false);
  const [slotType, setSlotType] = useState("REGULAR");
  const [associations, setAssociations] = useState<SlotAssociationSummary[]>([]);
  const [newCtGuid, setNewCtGuid] = useState("");
  const [newTplGuid, setNewTplGuid] = useState("");
  const [slotLayoutDraft, setSlotLayoutDraft] = useState<SlotLayoutDraft>(() =>
    emptyLayoutDraft(),
  );
  const [slotStylesDraft, setSlotStylesDraft] = useState<SlotStylesDraft>(() =>
    emptyStylesDraft(),
  );
  const [finderName, setFinderName] = useState("");
  const [relationshipName, setRelationshipName] = useState("");
  const [argRows, setArgRows] = useState<FinderArgRow[]>([]);
  const [newArgKey, setNewArgKey] = useState("");
  const [newArgValue, setNewArgValue] = useState("");
  const [heldLock, setHeldLock] = useState(false);
  /** Registered slot-content-finder extension refs for the finder datalist (#8402). */
  const [finderOptions, setFinderOptions] = useState<string[]>([]);
  /** Relationship type names for the relationship datalist (#8402). */
  const [relationshipOptions, setRelationshipOptions] = useState<string[]>([]);
  const [copyEditing, setCopyEditing] = useState(false);
  const [copyDraft, setCopyDraft] = useState("");
  const [renameEditing, setRenameEditing] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const inflight = useRef(false);
  const descriptionInflight = useRef(false);
  const labelInflight = useRef(false);
  const heldLockRef = useRef(false);
  const labelEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const descriptionEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const labelWasEditingRef = useRef(false);
  const descriptionWasEditingRef = useRef(false);

  useEffect(() => {
    // writeKey prefers createdKey (post copy/rename/create); reset it when the
    // route target changes so a stale committed name cannot override the new
    // idOrName (mirrors ItemFilterDetailPanel).
    setCreatedKey(null);
    if (idOrName == null) {
      return;
    }
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setNewCtGuid("");
    setNewTplGuid("");
    setNewArgKey("");
    setNewArgValue("");
    setLockInfo(null);
    setLockConflict(null);
    setCopyEditing(false);
    setCopyDraft("");
    setRenameEditing(false);
    setRenameDraft("");
    heldLockRef.current = false;
    setHeldLock(false);
    setLoading(true);
    getSlotDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        const associations = cloneAssociations(d.associations);
        const designGaps = slotDesignGaps(d.designGaps);
        const finderArguments = normalizeSlotStringMap(d.finderArguments);
        setDetail({ ...d, associations, designGaps, finderArguments });
        setName(d.name || idOrName);
        setLabel(d.label || "");
        setLabelShown(storedSlotLabel(d.label));
        setLabelDraft("");
        setLabelEditing(false);
        setLabelError(null);
        setLabelNotice(null);
        setDescription(d.description || "");
        setDescriptionShown(storedSlotDescription(d.description));
        setDescriptionDraft("");
        setDescriptionEditing(false);
        setDescriptionError(null);
        setDescriptionNotice(null);
        setSlotType((d.slotType || "REGULAR").toUpperCase());
        setAssociations(associations);
        const loadedLayoutStyles = layoutStylesDraftsFromDetail(d);
        setSlotLayoutDraft(loadedLayoutStyles.layout);
        setSlotStylesDraft(loadedLayoutStyles.styles);
        setFinderName(d.finderName || "");
        setRelationshipName(d.relationshipName || "");
        setArgRows(argsFromMap(finderArguments));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.SLOT_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  // #8402: registered finder / relationship pickers for the edit form. Load failures
  // leave empty option lists — the inputs stay free-text (custom fallback preserved).
  useEffect(() => {
    if (isNew || detail == null) {
      return;
    }
    let cancelled = false;
    listExtensions()
      .then((list) => {
        if (cancelled) return;
        setFinderOptions(extensionRefsForInterface(list, "IPSSlotContentFinder"));
      })
      .catch(() => {
        if (!cancelled) setFinderOptions([]);
      });
    listRelationshipTypes()
      .then((list) => {
        if (cancelled) return;
        const names = (list || [])
          .map((t) => (t?.name || "").trim())
          .filter(Boolean);
        setRelationshipOptions(Array.from(new Set(names)));
      })
      .catch(() => {
        if (!cancelled) setRelationshipOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, detail?.name]);

  // #6733: when an inline set-label / set-description editor closes (Escape,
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

  const writeKey = createdKey || idOrName || name.trim();
  const initialAssocs = cloneAssociations(detail?.associations);
  const finderArgs = mapFromArgRows(argRows);
  const putPreview =
    detail != null
      ? buildSlotUpdateBody({
          label,
          description,
          name,
          slotType,
          associations,
          finderName,
          relationshipName,
          finderArguments: finderArgs,
          slotLayoutDraft,
          slotStylesDraft,
          initial: detail,
        })
      : null;
  const finderDirty = putPreview != null && slotFinderWriteRequested(putPreview);
  const slotTypeDirty = putPreview != null && putPreview.slotType != null;
  const assocDirty = putPreview != null && slotAssociationWriteRequested(putPreview);
  const initialLayoutStyles = layoutStylesDraftsFromDetail(detail);
  const layoutStylesDirty =
    detail != null &&
    (!layoutDraftsEqual(slotLayoutDraft, initialLayoutStyles.layout) ||
      !stylesDraftsEqual(slotStylesDraft, initialLayoutStyles.styles));
  const loadedName = detail?.name || "";
  const nameDirty = detail != null && name.trim() !== loadedName.trim();
  const nameInvalid =
    nameDirty &&
    (!name.trim() || /\s/.test(name) || name.includes("*") || name.includes("%"));
  const dirty =
    detail != null &&
    (nameDirty ||
      label !== (detail.label || "") ||
      description !== (detail.description || "") ||
      !slotAssociationsEqual(associations, initialAssocs) ||
      finderDirty ||
      layoutStylesDirty ||
      slotTypeDirty);
  const canSave = isNew
    ? !busy && isSlotCreateReady({ name, slotType })
    : !busy &&
      !descriptionEditing &&
      !labelEditing &&
      dirty &&
      !nameInvalid &&
      !(nameDirty && detail?.systemSlot);
  // Step-0 Continue gate mirrors the identity half of canSave: name readiness
  // only (slot type defaults to REGULAR and stays valid until changed).
  const canAdvanceCreate =
    !busy && isSlotCreateReady({ name, slotType });

  function removeAssociation(index: number) {
    if (!heldLock) return;
    setAssociations((prev) => prev.filter((_, i) => i !== index));
    setNotice(null);
  }

  function addAssociation() {
    const ct = newCtGuid.trim();
    const tpl = newTplGuid.trim();
    if (!ct || !tpl || !heldLock) return;
    const ctRef = assocRefFromInput(ct);
    const tplRaw = assocRefFromInput(tpl);
    setAssociations((prev) => [
      ...prev,
      {
        contentTypeName: ctRef.contentTypeName,
        contentTypeGuid: ctRef.contentTypeGuid,
        templateName: tplRaw.contentTypeName,
        templateGuid: tplRaw.contentTypeGuid,
      },
    ]);
    setNewCtGuid("");
    setNewTplGuid("");
    setNotice(null);
  }

  function addFinderArg() {
    const k = newArgKey.trim();
    if (!k || !heldLock) return;
    setArgRows((prev) => [...prev.filter((r) => r.key.trim() !== k), { key: k, value: newArgValue }]);
    setNewArgKey("");
    setNewArgValue("");
    setNotice(null);
  }

  function removeFinderArg(index: number) {
    if (!heldLock) return;
    setArgRows((prev) => prev.filter((_, i) => i !== index));
    setNotice(null);
  }

  function applyFinderFromDetail(next: SlotDetail | null) {
    const restored = revertFinderFromDetail(next);
    setFinderName(restored.finderName);
    setRelationshipName(restored.relationshipName);
    setArgRows(restored.argRows);
  }

  async function handleEdit() {
    if (isNew || !writeKey || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const summary = await lockSlot(writeKey);
      heldLockRef.current = true;
      setHeldLock(true);
      // Copy/Rename act on the committed slot and are unavailable while locked;
      // close any open inline editors so they cannot fire mid-edit (#8402 review).
      setCopyEditing(false);
      setRenameEditing(false);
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
        const locker = extractSlotLockLocker(err);
        setLockConflict({ locker });
        setError(
          panelErrMsg(
            err,
            locker
              ? fillLockTemplate(DEV_MSG.LOCK_EDIT_CONFLICT_ERROR, [locker])
              : DEV_MSG.SLOT_LOCK_ERROR,
          ),
        );
      } else {
        setLockConflict(null);
        setError(panelErrMsg(err, DEV_MSG.SLOT_LOCK_ERROR));
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function touchSlotLastSave(): void {
    const savedAt = new Date().toISOString();
    setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
  }

  function slotLockerFromText(text: string): string | null {
    const m = /locked by ([A-Za-z0-9_@.\-]+)/i.exec(text || "");
    return m ? m[1] : null;
  }

  function slotLockerFromRecord(rec: Record<string, unknown>): string | null {
    for (const key of ["locker", "lockedBy", "user", "owner"]) {
      const v = rec[key];
      if (typeof v === "string" && v.trim()) {
        return v.trim();
      }
    }
    for (const v of Object.values(rec)) {
      if (typeof v === "string") {
        const found = slotLockerFromText(v);
        if (found) {
          return found;
        }
      } else if (v != null && typeof v === "object" && !Array.isArray(v)) {
        const found = slotLockerFromRecord(v as Record<string, unknown>);
        if (found) {
          return found;
        }
      }
    }
    return null;
  }

  function extractSlotLockLocker(err: unknown): string | null {
    if (!isApiError(err)) {
      return err instanceof Error ? slotLockerFromText(err.message) : null;
    }
    const body = err.body as unknown;
    if (typeof body === "string") {
      return slotLockerFromText(body);
    }
    if (body != null && typeof body === "object" && !Array.isArray(body)) {
      return slotLockerFromRecord(body as Record<string, unknown>);
    }
    return null;
  }

  function revertDraftName(): void {
    if (!isNew && detail?.name) {
      setName(detail.name);
    }
  }

  function discardSlotDrafts(next: SlotDetail | null): void {
    if (next == null) {
      return;
    }
    setName(next.name || "");
    setLabel(next.label || "");
    setLabelShown(storedSlotLabel(next.label));
    clearLabelEditor();
    const savedDescription = next.description || "";
    setDescription(savedDescription);
    setDescriptionShown(storedSlotDescription(savedDescription));
    clearDescriptionEditor();
    setSlotType((next.slotType || "REGULAR").toUpperCase());
    setAssociations(cloneAssociations(next.associations));
    const discardedLayoutStyles = layoutStylesDraftsFromDetail(next);
    setSlotLayoutDraft(discardedLayoutStyles.layout);
    setSlotStylesDraft(discardedLayoutStyles.styles);
    applyFinderFromDetail(next);
    setNewCtGuid("");
    setNewTplGuid("");
    setNewArgKey("");
    setNewArgValue("");
  }

  async function handleCancel() {
    if (isNew) {
      revertDraftName();
      await handleBack();
      return;
    }
    if (inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unlockSlot(writeKey);
      heldLockRef.current = false;
      setHeldLock(false);
      setLockInfo((prev) =>
        prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
      );
      setLockConflict(null);
      discardSlotDrafts(detail);
      setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.SLOT_UNLOCK_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleBack() {
    if (heldLockRef.current && writeKey) {
      try {
        await unlockSlot(writeKey);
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

  function descriptionSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return SLOT_DESC_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return SLOT_DESC_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return SLOT_DESC_MSG.CONFLICT;
    return SLOT_DESC_MSG.ERROR;
  }

  function startDescriptionEdit(): void {
    if (
      isNew ||
      !detail ||
      busy ||
      descriptionBusy ||
      labelBusy ||
      descriptionInflight.current ||
      labelInflight.current ||
      labelEditing ||
      inflight.current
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

  // #6732: save-guard + outcome splits keep handleDescriptionSave at/below
  // the arborist-metrics complexity thresholds. Each helper owns one
  // outcome (blocked / unchanged / rejected / applied / failed) so the
  // orchestrator stays a flat guard-clause sequence with no nesting.
  function descriptionSaveBlocked(): boolean {
    return (
      isNew ||
      !detail ||
      !writeKey ||
      !descriptionEditing ||
      labelEditing ||
      descriptionBusy ||
      labelBusy ||
      descriptionInflight.current ||
      labelInflight.current ||
      inflight.current ||
      busy
    );
  }

  function finishDescriptionUnchanged(): void {
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
  }

  function rejectDescriptionSave(previousShown: string): void {
    setDescription(previousShown);
    setDescriptionShown(previousShown);
    setDescriptionError(SLOT_DESC_MSG.ERROR);
    setDescriptionNotice(null);
  }

  function applyDescriptionSaved(nextDetail: SlotDetail, accepted: string): void {
    setDetail(nextDetail);
    setDescription(accepted);
    setDescriptionShown(accepted);
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionNotice(accepted ? SLOT_DESC_MSG.SAVED : SLOT_DESC_MSG.CLEARED);
    touchSlotLastSave();
    onSaved?.(nextDetail);
  }

  function failDescriptionSave(err: unknown, previousShown: string): void {
    setDescription(previousShown);
    setDescriptionShown(previousShown);
    setDescriptionError(panelErrMsg(err, descriptionSaveFallback(err)));
    setDescriptionNotice(null);
  }

  async function handleDescriptionSave(): Promise<void> {
    if (!detail || descriptionSaveBlocked()) {
      return;
    }
    const sent = slotDescriptionWrite(detail, descriptionDraft);
    if (sent === "unchanged") {
      finishDescriptionUnchanged();
      return;
    }
    descriptionInflight.current = true;
    setDescriptionBusy(true);
    setBusy(true);
    setDescriptionError(null);
    setDescriptionNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = descriptionShown;
    try {
      const saved = await updateSlotDetail(writeKey, sent);
      const accepted = savedSlotDescription(sent, detail, saved);
      if (accepted == null) {
        rejectDescriptionSave(previousShown);
        return;
      }
      applyDescriptionSaved({ ...detail, description: accepted }, accepted);
    } catch (err: unknown) {
      failDescriptionSave(err, previousShown);
    } finally {
      descriptionInflight.current = false;
      setDescriptionBusy(false);
      setBusy(false);
    }
  }

  function labelSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return SLOT_LABEL_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return SLOT_LABEL_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return SLOT_LABEL_MSG.CONFLICT;
    return SLOT_LABEL_MSG.ERROR;
  }

  function startLabelEdit(): void {
    if (
      isNew ||
      !detail ||
      busy ||
      labelBusy ||
      descriptionBusy ||
      labelInflight.current ||
      descriptionInflight.current ||
      descriptionEditing ||
      inflight.current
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

  // #6732: save-guard + outcome splits keep handleLabelSave at/below the
  // arborist-metrics complexity thresholds. Each helper owns one outcome
  // (blocked / unchanged / rejected / applied / failed) so the
  // orchestrator stays a flat guard-clause sequence with no nesting.
  function labelSaveBlocked(): boolean {
    return (
      isNew ||
      !detail ||
      !writeKey ||
      !labelEditing ||
      descriptionEditing ||
      labelBusy ||
      descriptionBusy ||
      labelInflight.current ||
      descriptionInflight.current ||
      inflight.current ||
      busy
    );
  }

  function finishLabelUnchanged(): void {
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
  }

  function rejectLabelSave(previousShown: string, previousLabel: string): void {
    setLabel(previousLabel);
    setLabelShown(previousShown);
    setLabelError(SLOT_LABEL_MSG.ERROR);
    setLabelNotice(null);
  }

  function applyLabelSaved(nextDetail: SlotDetail, accepted: string, sentLabel: string): void {
    setDetail(nextDetail);
    setLabel(accepted);
    setLabelShown(accepted);
    setLabelEditing(false);
    setLabelDraft("");
    setLabelNotice(sentLabel ? SLOT_LABEL_MSG.SAVED : SLOT_LABEL_MSG.CLEARED);
    touchSlotLastSave();
    onSaved?.(nextDetail);
  }

  function failLabelSave(err: unknown, previousShown: string, previousLabel: string): void {
    setLabel(previousLabel);
    setLabelShown(previousShown);
    setLabelError(panelErrMsg(err, labelSaveFallback(err)));
    setLabelNotice(null);
  }

  async function handleLabelSave(): Promise<void> {
    if (!detail || labelSaveBlocked()) {
      return;
    }
    const sent = slotLabelWrite(detail, labelDraft);
    if (sent === "unchanged") {
      finishLabelUnchanged();
      return;
    }
    labelInflight.current = true;
    setLabelBusy(true);
    setBusy(true);
    setLabelError(null);
    setLabelNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = labelShown;
    const previousLabel = label;
    try {
      const saved = await updateSlotDetail(writeKey, sent);
      const accepted = savedSlotLabel(sent, detail, saved);
      if (accepted == null) {
        rejectLabelSave(previousShown, previousLabel);
        return;
      }
      applyLabelSaved({ ...detail, label: accepted }, accepted, sent.label);
    } catch (err: unknown) {
      failLabelSave(err, previousShown, previousLabel);
    } finally {
      labelInflight.current = false;
      setLabelBusy(false);
      setBusy(false);
    }
  }

  function slotPropertyWriteOpen(): boolean {
    return (
      inflight.current ||
      descriptionInflight.current ||
      labelInflight.current ||
      descriptionEditing ||
      labelEditing
    );
  }

  function applySavedSlot(saved: SlotDetail): void {
    const savedAssocs = cloneAssociations(saved.associations);
    const savedGaps = slotDesignGaps(saved.designGaps);
    const savedArgs = normalizeSlotStringMap(saved.finderArguments);
    const nextDetail = {
      ...saved,
      associations: savedAssocs,
      designGaps: savedGaps,
      finderArguments: savedArgs,
    };
    setDetail(nextDetail);
    if (isNew) {
      setCreatedKey(saved.name || name.trim());
    } else {
      // Track the committed name unconditionally: a rename back to the route
      // key (A -> B -> A) must clear the stale intermediate key so writeKey
      // falls back to idOrName instead of targeting the renamed-away slot.
      setCreatedKey(saved.name && saved.name !== idOrName ? saved.name : null);
    }
    setName(saved.name || name);
    setLabel(saved.label || label);
    setLabelShown(storedSlotLabel(saved.label || label));
    clearLabelEditor();
    const savedDescription = saved.description || "";
    setDescription(savedDescription);
    setDescriptionShown(storedSlotDescription(savedDescription));
    clearDescriptionEditor();
    setSlotType((saved.slotType || slotType || "REGULAR").toUpperCase());
    setAssociations(savedAssocs);
    const savedLayoutStyles = layoutStylesDraftsFromDetail(nextDetail);
    setSlotLayoutDraft(savedLayoutStyles.layout);
    setSlotStylesDraft(savedLayoutStyles.styles);
    applyFinderFromDetail(nextDetail);
    setNotice(DEV_MSG.SLOT_SAVED);
    onSaved?.(saved);
  }

  function clearLabelEditor(): void {
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
    setLabelNotice(null);
  }

  function clearDescriptionEditor(): void {
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
    setDescriptionNotice(null);
  }

  async function handleSave() {
    if (!canSave || slotPropertyWriteOpen()) return;
    if (!isNew && !heldLock) {
      setError(DEV_MSG.SLOT_LOCK_REQUIRED);
      return;
    }
    if (!isNew && nameDirty && detail?.systemSlot) {
      setError(DEV_MSG.SLOT_RENAME_SYSTEM);
      return;
    }
    if (!isNew && nameInvalid) {
      setError(DEV_MSG.SLOT_NAME_INVALID);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = isNew
        ? await createSlot({
            name: name.trim(),
            label: label.trim() || undefined,
            description: description.trim() || undefined,
            slotType: slotType.trim() || undefined,
          })
        : await updateSlotDetail(writeKey, putPreview as NonNullable<typeof putPreview>);
      applySavedSlot(saved);
      if (!isNew) {
        // #8000 Edit / Save / Cancel: a successful save persists and releases
        // the lock, returning the screen to read-only. The save instant is
        // tracked locally until the server populates lastSaveTime.
        const savedAt = new Date().toISOString();
        const savedName = saved.name?.trim();
        const savedGuid = saved.guid?.stringValue?.trim();
        const renamedDuringSave =
          Boolean(savedName) && savedName !== writeKey && savedGuid !== writeKey;
        const unlockKey = renamedDuringSave
          ? savedGuid || savedName || writeKey
          : writeKey;
        try {
          await unlockSlot(unlockKey);
          heldLockRef.current = false;
          setHeldLock(false);
          setLockConflict(null);
          setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
          setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
        } catch (unlockErr: unknown) {
          // Save succeeded but the release failed: the server may still hold
          // the lock, so stay in edit mode — Cancel retries the release.
          // A 404 on the pre-rename/unchanged key means the lock is already
          // gone; after a rename, do not treat 404 as released so a lock on
          // the renamed slot is never silently leaked.
          if (!renamedDuringSave && isApiError(unlockErr) && unlockErr.status === 404) {
            heldLockRef.current = false;
            setHeldLock(false);
            setLockConflict(null);
            setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
            setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
          } else {
            touchSlotLastSave();
            setError(panelErrMsg(unlockErr, DEV_MSG.SLOT_UNLOCK_ERROR));
          }
        }
      }
    } catch (err: unknown) {
      const fallback = isNew ? createSaveFallback(err) : updateSaveFallback(err);
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  async function handleDelete() {
    if (isNew || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteSlot(writeKey);
      setNotice(DEV_MSG.SLOT_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      setError(panelErrMsg(err, deleteFallback(err, detail?.systemSlot)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const copyReady =
    !busy &&
    !heldLock &&
    isValidSlotName(copyDraft) &&
    copyDraft.trim().toLowerCase() !== loadedName.toLowerCase();
  const renameReady =
    !busy &&
    !heldLock &&
    !detail?.systemSlot &&
    isValidSlotName(renameDraft) &&
    renameDraft.trim() !== loadedName.trim();

  function copyFallback(err: unknown): string {
    if (!isApiError(err)) return DEV_MSG.SLOT_COPY_ERROR;
    if (err.status === 409) return DEV_MSG.SLOT_DUPLICATE;
    if (err.status === 403) return DEV_MSG.SLOT_FORBIDDEN;
    if (err.status === 400) return DEV_MSG.SLOT_NAME_INVALID;
    return DEV_MSG.SLOT_COPY_ERROR;
  }

  function renameFallback(err: unknown): string {
    const mapped = updateSaveFallback(err);
    return mapped === DEV_MSG.SLOT_SAVE_ERROR ? DEV_MSG.SLOT_RENAME_ERROR : mapped;
  }

  async function handleCopy() {
    if (isNew || !writeKey || inflight.current || !copyReady) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const copied = await copySlot(writeKey, copyDraft.trim());
      setCopyEditing(false);
      setCopyDraft("");
      applySavedSlot(copied);
      setNotice(DEV_MSG.SLOT_COPIED);
    } catch (err: unknown) {
      setError(panelErrMsg(err, copyFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleRename() {
    if (isNew || !writeKey || inflight.current || !renameReady) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateSlotDetail(writeKey, { name: renameDraft.trim() });
      setRenameEditing(false);
      setRenameDraft("");
      applySavedSlot(saved);
      setNotice(DEV_MSG.SLOT_RENAMED);
    } catch (err: unknown) {
      setError(panelErrMsg(err, renameFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const gaps = slotDesignGaps(detail?.designGaps);
  const finderEditable = !isNew && heldLock && !busy;
  const assocEditable = finderEditable;
  // Layout & Styles edits ride the same lock toolbar as finder/associations (#9922).
  const layoutEditable = finderEditable;
  const layoutResetReady =
    layoutEditable &&
    (!layoutDraftsEqual(slotLayoutDraft, emptyLayoutDraft()) ||
      !stylesDraftsEqual(slotStylesDraft, emptyStylesDraft()));

  function resetLayoutStylesToDefaults() {
    if (!layoutEditable) return;
    setSlotLayoutDraft(emptyLayoutDraft());
    setSlotStylesDraft(emptyStylesDraft());
    setNotice(null);
  }

  const slotDeleteExtra = !isNew && !loading && detail != null && writeKey ? (
    <button
      type="button"
      data-testid="developer-slot-delete"
      aria-label={DEV_MSG.SLOT_DELETE}
      disabled={busy}
      onClick={requestDelete}
      style={{
        padding: "8px 16px",
        background: busy ? catalogColors.disabled : "#c53030",
        color: "#fff",
        border: "none",
        borderRadius: "4px",
        cursor: busy ? "not-allowed" : "pointer",
        marginLeft: "auto",
      }}
    >
      {DEV_MSG.SLOT_DELETE}
    </button>
  ) : null;

  const slotLockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-slot"
      toolbarLabel={DEV_MSG.SLOT_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      // Mirror the pre-migration Save guards (#8008 agy P1): the toolbar
      // enables Save on locked && dirty, so fold name-validity, system-slot
      // rename, and inline-editor guards into dirty to avoid an enabled Save
      // that would silently no-op in handleSave.
      dirty={
        dirty &&
        !nameInvalid &&
        !(nameDirty && detail?.systemSlot) &&
        !descriptionEditing &&
        !labelEditing
      }
      canEdit={detail != null}
      onEdit={() => void handleEdit()}
      onSave={() => void handleSave()}
      onCancel={() => void handleCancel()}
      onRetry={() => void handleEdit()}
      extra={slotDeleteExtra}
    />
  );
  // Shared step bodies: edit mode renders them flat; create mode renders
  // them inside the wizard shell (#7641, parent #1690). Testids unchanged.
  const nameLabelFields = (
    <>
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="slot-name" style={{ display: "block", marginBottom: 4 }}>
                {DEV_MSG.SLOT_FORM_NAME}
              </label>
              <input
                id="slot-name"
                data-testid="developer-slot-name"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={name}
                disabled={busy || (!isNew && !!detail?.systemSlot)}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
              {!isNew && detail?.systemSlot ? (
                <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                  {DEV_MSG.SLOT_NAME_READONLY}
                </span>
              ) : null}
            </div>
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="slot-label" style={{ display: "block", marginBottom: 4 }}>
                {DEV_MSG.SLOT_FORM_LABEL}
              </label>
              <input
                id="slot-label"
                data-testid="developer-slot-label"
                style={inputStyle}
                value={label}
                disabled={busy}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
    </>
  );

  const descriptionField = (
            <div style={{ marginTop: "12px" }}>
              <label htmlFor="slot-desc" style={{ display: "block", marginBottom: 4 }}>
                {DEV_MSG.SLOT_FORM_DESCRIPTION}
              </label>
              <input
                id="slot-desc"
                data-testid="developer-slot-description"
                style={inputStyle}
                value={description}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
  );

  const slotTypeField = (
              <div style={{ marginTop: "12px" }}>
                <label htmlFor="slot-type" style={{ display: "block", marginBottom: 4 }}>
                  {DEV_MSG.SLOT_FORM_TYPE}
                </label>
                <select
                  id="slot-type"
                  data-testid="developer-slot-type"
                  style={inputStyle}
                  value={slotType}
                  disabled={busy}
                  onChange={(e) => setSlotType(e.target.value)}
                >
                  <option value="REGULAR">{DEV_MSG.SLOT_TYPE_REGULAR}</option>
                  <option value="INLINE">{DEV_MSG.SLOT_TYPE_INLINE}</option>
                </select>
              </div>
  );

  const saveRow = (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
            <button
              type="button"
              data-testid="developer-slot-save"
              aria-label={DEV_MSG.SLOT_SAVE}
              disabled={!canSave}
              onClick={() => void handleSave()}
              style={{
                padding: "8px 16px",
                background: canSave ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: canSave ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.SLOT_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-slot-cancel"
              disabled={busy}
              onClick={() => void handleCancel()}
              style={{
                padding: "8px 16px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: "pointer",
              }}
            >
              {DEV_MSG.SLOT_CANCEL}
            </button>
            {!isNew && writeKey ? (
              <button
                type="button"
                data-testid="developer-slot-delete"
                aria-label={DEV_MSG.SLOT_DELETE}
                disabled={busy}
                onClick={requestDelete}
                style={{
                  padding: "8px 16px",
                  background: "#c53030",
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: busy ? "wait" : "pointer",
                  marginLeft: "auto",
                }}
              >
                {DEV_MSG.SLOT_DELETE}
              </button>
            ) : null}
          </div>

  );

  const title = isNew
    ? DEV_MSG.SLOT_NEW
    : label || detail?.name || idOrName || DEV_MSG.SLOT_NEW;
  const showForm = isNew || (!loading && detail != null);

  useDeveloperDetailActive(true);

  useEffect(() => {
    setActiveTab("general");
  }, [idOrName]);

  if (isNew) {
    return (
      <div data-testid="developer-slot-detail">
        {error ? (
          <div role="alert" data-testid="developer-slot-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div data-testid="developer-slot-detail-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}
            <DeveloperCreateWizardShell
              testIdPrefix="developer-slot-create"
              title={DEV_MSG.SLOT_NEW}
              titleTestId="developer-slot-detail-title"
              exitLabel={DEV_MSG.SLOT_BACK}
              exitTestId="developer-slot-back"
              exitAriaLabel="Back to slots list"
              onExit={onBack}
              steps={SLOT_CREATE_STEPS}
              stepIndex={createStep}
              onStepChange={setCreateStep}
              canAdvance={canAdvanceCreate}
              busy={busy}
            >
              {createStep === 0 ? (
                <>
                  {nameLabelFields}
                  {descriptionField}
                </>
              ) : (
                <>
                  {slotTypeField}
                  {saveRow}
                </>
              )}
            </DeveloperCreateWizardShell>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.SLOT_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      </div>
    );
  }

  const slotBanners = (
    <>
      {error ? (
        <div role="alert" data-testid="developer-slot-detail-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div data-testid="developer-slot-detail-notice" style={{ color: "#276749" }}>
          {notice}
        </div>
      ) : null}
    </>
  );

  const slotTabs: DeveloperObjectTab[] = showForm && detail
    ? [
        {
          id: "general",
          label: DEV_MSG.SLOT_TAB_GENERAL,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
            {nameLabelFields}
            {!isNew && detail ? (
              <section
                data-testid="developer-slot-set-label"
                aria-label={SLOT_LABEL_MSG.ACTION}
                style={{ marginTop: "16px" }}
              >
                <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{SLOT_LABEL_MSG.ACTION}</h3>
                <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
                  {SLOT_LABEL_MSG.HINT}
                </p>
                <p
                  data-testid="developer-slot-set-label-text"
                  data-slot-label={labelShown}
                  style={{ marginTop: 0 }}
                >
                  {labelShown}
                </p>
                {labelError ? (
                  <div
                    role="alert"
                    data-testid="developer-slot-set-label-error"
                    style={{ color: catalogColors.error }}
                  >
                    {labelError}
                  </div>
                ) : null}
                {labelNotice ? (
                  <div
                    role="status"
                    data-testid="developer-slot-set-label-notice"
                    style={{ color: "#276749" }}
                  >
                    {labelNotice}
                  </div>
                ) : null}
                {labelEditing ? (
                  <div data-testid="developer-slot-set-label-editor">
                    <label htmlFor="slot-set-label-input">{SLOT_LABEL_MSG.FIELD}</label>
                    <input
                      id="slot-set-label-input"
                      data-testid="developer-slot-set-label-input"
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
                        data-testid="developer-slot-set-label-save"
                        aria-label={SLOT_LABEL_MSG.SAVE}
                        disabled={labelBusy}
                        onClick={() => void handleLabelSave()}
                        style={{
                          padding: "8px 16px",
                          background: labelBusy ? catalogColors.disabled : catalogColors.accent,
                          color: "#fff",
                          border: "none",
                          borderRadius: "4px",
                          cursor: labelBusy ? "wait" : "pointer",
                        }}
                      >
                        {SLOT_LABEL_MSG.SAVE}
                      </button>
                      <button
                        type="button"
                        data-testid="developer-slot-set-label-cancel"
                        disabled={labelBusy}
                        onClick={cancelLabelEdit}
                        style={{
                          padding: "8px 16px",
                          background: "transparent",
                          border: `1px solid ${catalogColors.softBorder}`,
                          borderRadius: "4px",
                          cursor: labelBusy ? "wait" : "pointer",
                        }}
                      >
                        {SLOT_LABEL_MSG.CANCEL}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    ref={labelEditButtonRef}
                    data-testid="developer-slot-set-label-edit"
                    aria-label={SLOT_LABEL_MSG.ACTION}
                    disabled={busy || labelBusy || descriptionEditing || descriptionBusy}
                    onClick={startLabelEdit}
                    style={{
                      padding: "4px 10px",
                      background: "transparent",
                      border: `1px solid ${catalogColors.softBorder}`,
                      borderRadius: "4px",
                      cursor: busy ? "wait" : "pointer",
                    }}
                  >
                    {SLOT_LABEL_MSG.ACTION}
                  </button>
                )}
              </section>
            ) : null}
            {descriptionField}
            {!isNew && detail ? (
              <section
                data-testid="developer-slot-set-description"
                aria-label={SLOT_DESC_MSG.ACTION}
                style={{ marginTop: "16px" }}
              >
                <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{SLOT_DESC_MSG.ACTION}</h3>
                <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
                  {SLOT_DESC_MSG.HINT}
                </p>
                <p
                  data-testid="developer-slot-set-description-text"
                  data-slot-description={descriptionShown}
                  style={{ marginTop: 0 }}
                >
                  {descriptionShown}
                </p>
                {descriptionError ? (
                  <div
                    role="alert"
                    data-testid="developer-slot-set-description-error"
                    style={{ color: catalogColors.error }}
                  >
                    {descriptionError}
                  </div>
                ) : null}
                {descriptionNotice ? (
                  <div
                    role="status"
                    data-testid="developer-slot-set-description-notice"
                    style={{ color: "#276749" }}
                  >
                    {descriptionNotice}
                  </div>
                ) : null}
                {descriptionEditing ? (
                  <div data-testid="developer-slot-set-description-editor">
                    <label htmlFor="slot-set-description-input">{SLOT_DESC_MSG.FIELD}</label>
                    <input
                      id="slot-set-description-input"
                      data-testid="developer-slot-set-description-input"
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
                        data-testid="developer-slot-set-description-save"
                        aria-label={SLOT_DESC_MSG.SAVE}
                        disabled={descriptionBusy}
                        onClick={() => void handleDescriptionSave()}
                        style={{
                          padding: "8px 16px",
                          background: descriptionBusy ? catalogColors.disabled : catalogColors.accent,
                          color: "#fff",
                          border: "none",
                          borderRadius: "4px",
                          cursor: descriptionBusy ? "wait" : "pointer",
                        }}
                      >
                        {SLOT_DESC_MSG.SAVE}
                      </button>
                      <button
                        type="button"
                        data-testid="developer-slot-set-description-cancel"
                        disabled={descriptionBusy}
                        onClick={cancelDescriptionEdit}
                        style={{
                          padding: "8px 16px",
                          background: "transparent",
                          border: `1px solid ${catalogColors.softBorder}`,
                          borderRadius: "4px",
                          cursor: descriptionBusy ? "wait" : "pointer",
                        }}
                      >
                        {SLOT_DESC_MSG.CANCEL}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    ref={descriptionEditButtonRef}
                    data-testid="developer-slot-set-description-edit"
                    aria-label={SLOT_DESC_MSG.ACTION}
                    disabled={busy || descriptionBusy || labelEditing || labelBusy}
                    onClick={startDescriptionEdit}
                    style={{
                      padding: "4px 10px",
                      background: "transparent",
                      border: `1px solid ${catalogColors.softBorder}`,
                      borderRadius: "4px",
                      cursor: busy ? "wait" : "pointer",
                    }}
                  >
                    {SLOT_DESC_MSG.ACTION}
                  </button>
                )}
              </section>
            ) : null}
              <dl style={metaGrid}>
                <dt>{DEV_MSG.SLOT_META_TYPE}</dt>
                <dd style={{ margin: 0 }} data-testid="developer-slot-type-value">
                  {detail?.slotType || "—"}
                </dd>
                <dt>{DEV_MSG.SLOT_META_SYSTEM}</dt>
                <dd style={{ margin: 0 }}>
                  {detail?.systemSlot ? DEV_MSG.YES : DEV_MSG.NO}
                </dd>
              </dl>
            {!isNew && detail ? (
              <>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {DEV_MSG.SLOT_FINDER_HINT}
                </p>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {DEV_MSG.SLOT_PICKER_HINT}
                </p>
                <div style={{ marginTop: "12px" }}>
                  <label htmlFor="slot-type-edit" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.SLOT_FORM_TYPE}
                  </label>
                  <select
                    id="slot-type-edit"
                    data-testid="developer-slot-type-edit"
                    style={inputStyle}
                    value={slotType}
                    disabled={!finderEditable}
                    onChange={(e) => setSlotType(e.target.value)}
                  >
                    <option value="REGULAR">{DEV_MSG.SLOT_TYPE_REGULAR}</option>
                    <option value="INLINE">{DEV_MSG.SLOT_TYPE_INLINE}</option>
                  </select>
                </div>
                <div style={{ marginTop: "12px" }}>
                  <label htmlFor="slot-finder" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.SLOT_FORM_FINDER}
                  </label>
                  <input
                    id="slot-finder"
                    data-testid="developer-slot-finder"
                    style={{ ...inputStyle, ...monoCell }}
                    value={finderName}
                    disabled={!finderEditable}
                    onChange={(e) => setFinderName(e.target.value)}
                    autoComplete="off"
                    list="developer-slot-finder-options"
                  />
                  <datalist id="developer-slot-finder-options" data-testid="developer-slot-finder-options">
                    {finderOptions.map((ref) => (
                      <option key={ref} value={ref} />
                    ))}
                  </datalist>
                </div>
                <div style={{ marginTop: "12px" }}>
                  <label htmlFor="slot-relationship" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.SLOT_FORM_RELATIONSHIP}
                  </label>
                  <input
                    id="slot-relationship"
                    data-testid="developer-slot-relationship"
                    style={{ ...inputStyle, ...monoCell }}
                    value={relationshipName}
                    disabled={!finderEditable}
                    onChange={(e) => setRelationshipName(e.target.value)}
                    autoComplete="off"
                    list="developer-slot-relationship-options"
                  />
                  <datalist id="developer-slot-relationship-options" data-testid="developer-slot-relationship-options">
                    {relationshipOptions.map((relName) => (
                      <option key={relName} value={relName} />
                    ))}
                  </datalist>
                </div>
                <section data-testid="developer-slot-copy" style={{ marginTop: "16px" }}>
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DEV_MSG.SLOT_COPY}</h3>
                  <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {DEV_MSG.SLOT_COPY_HINT}
                  </p>
                  {copyEditing ? (
                    <>
                      <label htmlFor="slot-copy-name" style={{ display: "block", marginBottom: 4 }}>
                        {DEV_MSG.SLOT_COPY_NAME}
                      </label>
                      <input
                        id="slot-copy-name"
                        data-testid="developer-slot-copy-name"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={copyDraft}
                        disabled={busy}
                        autoComplete="off"
                        autoFocus
                        onChange={(e) => setCopyDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-slot-copy-save"
                          disabled={!copyReady}
                          onClick={() => void handleCopy()}
                          style={{
                            padding: "8px 16px",
                            background: copyReady ? catalogColors.accent : catalogColors.disabled,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: copyReady ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.SLOT_COPY_SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-slot-copy-cancel"
                          disabled={busy}
                          onClick={() => {
                            setCopyEditing(false);
                            setCopyDraft("");
                          }}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: busy ? "wait" : "pointer",
                          }}
                        >
                          {DEV_MSG.SLOT_CANCEL}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-slot-copy-edit"
                      aria-label={DEV_MSG.SLOT_COPY}
                      disabled={busy || heldLock}
                      onClick={() => {
                        setCopyDraft("");
                        setCopyEditing(true);
                      }}
                      style={{
                        padding: "8px 16px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy || heldLock ? "not-allowed" : "pointer",
                      }}
                    >
                      {DEV_MSG.SLOT_COPY}
                    </button>
                  )}
                </section>
                {!detail.systemSlot ? (
                  <section data-testid="developer-slot-rename" style={{ marginTop: "16px" }}>
                    <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DEV_MSG.SLOT_RENAME}</h3>
                    <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                      {DEV_MSG.SLOT_RENAME_HINT}
                    </p>
                    {renameEditing ? (
                      <>
                        <label htmlFor="slot-rename-name" style={{ display: "block", marginBottom: 4 }}>
                          {DEV_MSG.SLOT_FORM_NAME}
                        </label>
                        <input
                          id="slot-rename-name"
                          data-testid="developer-slot-rename-name"
                          style={{ ...inputStyle, fontFamily: "monospace" }}
                          value={renameDraft}
                          disabled={busy}
                          autoComplete="off"
                          autoFocus
                          onChange={(e) => setRenameDraft(e.target.value)}
                        />
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                          <button
                            type="button"
                            data-testid="developer-slot-rename-save"
                            disabled={!renameReady}
                            onClick={() => void handleRename()}
                            style={{
                              padding: "8px 16px",
                              background: renameReady ? catalogColors.accent : catalogColors.disabled,
                              color: "#fff",
                              border: "none",
                              borderRadius: "4px",
                              cursor: renameReady ? "pointer" : "not-allowed",
                            }}
                          >
                            {DEV_MSG.SLOT_RENAME}
                          </button>
                          <button
                            type="button"
                            data-testid="developer-slot-rename-cancel"
                            disabled={busy}
                            onClick={() => {
                              setRenameEditing(false);
                              setRenameDraft("");
                            }}
                            style={{
                              padding: "8px 16px",
                              background: "transparent",
                              border: `1px solid ${catalogColors.softBorder}`,
                              borderRadius: "4px",
                              cursor: busy ? "wait" : "pointer",
                            }}
                          >
                            {DEV_MSG.SLOT_CANCEL}
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="developer-slot-rename-edit"
                        aria-label={DEV_MSG.SLOT_RENAME}
                        disabled={busy || heldLock}
                        onClick={() => {
                          setRenameDraft("");
                          setRenameEditing(true);
                        }}
                        style={{
                          padding: "8px 16px",
                          background: "transparent",
                          border: `1px solid ${catalogColors.softBorder}`,
                          borderRadius: "4px",
                          cursor: busy || heldLock ? "not-allowed" : "pointer",
                        }}
                      >
                        {DEV_MSG.SLOT_RENAME}
                      </button>
                    )}
                  </section>
                ) : null}
              </>
            ) : null}
              </div>
          {!isNew && gaps.length > 0 ? (
            <section data-testid="developer-slot-gaps">
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SLOT_GAPS}</h3>
              <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {gaps.map((g, i) => (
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
          id: "args",
          label: DEV_MSG.SLOT_TAB_ARGS,
          count: argRows.length,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <section style={{ marginBottom: "16px" }} data-testid="developer-slot-args">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SLOT_ARGS}</h3>
                {argRows.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-slot-args-empty">
                    {DEV_MSG.SLOT_NONE}
                  </p>
                ) : (
                  <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {argRows.map((row, i) => (
                      <li
                        key={`${row.key}:${i}`}
                        data-testid={`developer-slot-arg-row-${i}`}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr auto",
                          gap: "8px",
                          marginBottom: "8px",
                          alignItems: "center",
                        }}
                      >
                        <input
                          data-testid={`developer-slot-arg-key-${i}`}
                          aria-label={`${DEV_MSG.SLOT_ARG_KEY} ${i + 1}`}
                          style={{ ...inputStyle, ...monoCell }}
                          value={row.key}
                          disabled={!finderEditable}
                          onChange={(e) => {
                            const next = e.target.value;
                            setArgRows((prev) =>
                              prev.map((r, idx) => (idx === i ? { ...r, key: next } : r)),
                            );
                          }}
                        />
                        <input
                          data-testid={`developer-slot-arg-value-${i}`}
                          aria-label={`${DEV_MSG.SLOT_ARG_VALUE} ${i + 1}`}
                          style={{ ...inputStyle, ...monoCell }}
                          value={row.value}
                          disabled={!finderEditable}
                          onChange={(e) => {
                            const next = e.target.value;
                            setArgRows((prev) =>
                              prev.map((r, idx) => (idx === i ? { ...r, value: next } : r)),
                            );
                          }}
                        />
                        <button
                          type="button"
                          data-testid={`developer-slot-arg-remove-${i}`}
                          aria-label={`${DEV_MSG.SLOT_ARG_REMOVE} ${row.key || i + 1}`}
                          disabled={!finderEditable}
                          onClick={() => removeFinderArg(i)}
                          style={{
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            padding: "4px 8px",
                            cursor: finderEditable ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.SLOT_ARG_REMOVE}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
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
                    <label htmlFor="slot-arg-key" style={{ display: "block", marginBottom: 4 }}>
                      {DEV_MSG.SLOT_ARG_KEY}
                    </label>
                    <input
                      id="slot-arg-key"
                      data-testid="developer-slot-arg-key"
                      style={{ ...inputStyle, ...monoCell }}
                      placeholder={DEV_MSG.SLOT_ARG_KEY_PLACEHOLDER}
                      value={newArgKey}
                      disabled={!finderEditable}
                      onChange={(e) => setNewArgKey(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="slot-arg-value" style={{ display: "block", marginBottom: 4 }}>
                      {DEV_MSG.SLOT_ARG_VALUE}
                    </label>
                    <input
                      id="slot-arg-value"
                      data-testid="developer-slot-arg-value"
                      style={{ ...inputStyle, ...monoCell }}
                      placeholder={DEV_MSG.SLOT_ARG_VALUE_PLACEHOLDER}
                      value={newArgValue}
                      disabled={!finderEditable}
                      onChange={(e) => setNewArgValue(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="developer-slot-arg-add"
                    aria-label={DEV_MSG.SLOT_ARG_ADD}
                    disabled={!finderEditable || !newArgKey.trim()}
                    onClick={addFinderArg}
                    style={{
                      padding: "8px 12px",
                      background:
                        finderEditable && newArgKey.trim()
                          ? catalogColors.accent
                          : catalogColors.disabled,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor:
                        !finderEditable || !newArgKey.trim() ? "not-allowed" : "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {DEV_MSG.SLOT_ARG_ADD}
                  </button>
                </div>
              </section>
              </div>
            </div>
          ),
        },
        {
          id: "associations",
          label: DEV_MSG.SLOT_TAB_ASSOCIATIONS,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <section style={{ marginBottom: "16px" }} data-testid="developer-slot-associations">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SLOT_ASSOCIATIONS}</h3>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.SLOT_ASSOCIATIONS_HINT}</p>
                {associations.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-slot-assoc-empty">
                    {DEV_MSG.SLOT_NONE}
                  </p>
                ) : (
                  <SimpleCatalogTable
                    tableTestId="developer-slot-assoc-table"
                    rowTestId="developer-slot-assoc-row"
                    columns={[
                      DEV_MSG.SLOT_COL_CT,
                      DEV_MSG.SLOT_COL_TPL,
                      DEV_MSG.SLOT_COL_ACTIONS,
                    ]}
                    rows={associations.map((a, i) => {
                      const ctDisplay = assocDisplay(
                        a.contentTypeName,
                        a.contentTypeLabel,
                        a.contentTypeGuid,
                      );
                      const tplDisplay = assocDisplay(
                        a.templateName,
                        a.templateLabel,
                        a.templateGuid,
                      );
                      return {
                        key: assocKey(a, i),
                        cells: [
                          <span
                            key="ct"
                            style={{ fontFamily: "monospace" }}
                            data-testid={`developer-slot-assoc-ct-name-${i}`}
                          >
                            {ctDisplay}
                          </span>,
                          <span
                            key="tpl"
                            style={{ fontFamily: "monospace" }}
                            data-testid={`developer-slot-assoc-tpl-name-${i}`}
                          >
                            {tplDisplay}
                          </span>,
                          <button
                            key="remove"
                            type="button"
                            data-testid={`developer-slot-assoc-remove-${i}`}
                            aria-label={`Remove association ${ctDisplay} / ${tplDisplay}`}
                            disabled={!assocEditable}
                            onClick={() => removeAssociation(i)}
                            style={{
                              background: "transparent",
                              border: `1px solid ${catalogColors.softBorder}`,
                              borderRadius: "4px",
                              padding: "4px 8px",
                              cursor: assocEditable ? "pointer" : "not-allowed",
                            }}
                          >
                            {DEV_MSG.SLOT_ASSOC_REMOVE}
                          </button>,
                        ],
                      };
                    })}
                  />
                )}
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
                    <label htmlFor="slot-assoc-ct" style={{ display: "block", marginBottom: 4 }}>
                      {DEV_MSG.SLOT_COL_CT}
                    </label>
                    <input
                      id="slot-assoc-ct"
                      data-testid="developer-slot-assoc-ct"
                      style={inputStyle}
                      placeholder={DEV_MSG.SLOT_ASSOC_CT_PLACEHOLDER}
                      value={newCtGuid}
                      onChange={(e) => setNewCtGuid(e.target.value)}
                      disabled={!assocEditable}
                    />
                  </div>
                  <div>
                    <label htmlFor="slot-assoc-tpl" style={{ display: "block", marginBottom: 4 }}>
                      {DEV_MSG.SLOT_COL_TPL}
                    </label>
                    <input
                      id="slot-assoc-tpl"
                      data-testid="developer-slot-assoc-tpl"
                      style={inputStyle}
                      placeholder={DEV_MSG.SLOT_ASSOC_TPL_PLACEHOLDER}
                      value={newTplGuid}
                      onChange={(e) => setNewTplGuid(e.target.value)}
                      disabled={!assocEditable}
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="developer-slot-assoc-add"
                    aria-label={DEV_MSG.SLOT_ASSOC_ADD_ARIA}
                    disabled={!assocEditable || !newCtGuid.trim() || !newTplGuid.trim()}
                    onClick={addAssociation}
                    style={{
                      padding: "8px 12px",
                      background:
                        assocEditable && newCtGuid.trim() && newTplGuid.trim()
                          ? catalogColors.accent
                          : catalogColors.disabled,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor:
                        !assocEditable || !newCtGuid.trim() || !newTplGuid.trim()
                          ? "not-allowed"
                          : "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {DEV_MSG.SLOT_ASSOC_ADD}
                  </button>
                </div>
              </section>
              </div>
            </div>
          ),
        },
        {
          id: "layoutStyles",
          // Reuse the Design editor keys (#9922): same ADR-003 fields, already
          // cataloged in every ship locale. New perc.ui.developer@ keys would
          // need a 21-locale TMX back-fill (Batch 3/5 parity guards in
          // PSDeveloperMessagesTmxParityTest), serialized to a separate seat.
          label: DESIGN_MSG.EDITOR_SLOTS,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                <section data-testid="developer-slot-layoutstyles">
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>
                    {DESIGN_MSG.EDITOR_SLOTS}
                  </h3>
                  <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
                    {DESIGN_MSG.EDITOR_SLOTS_HINT}
                  </p>
                  <div style={{ marginTop: "12px" }}>
                    <div style={{ fontSize: "0.9rem", color: catalogColors.muted }}>
                      {DESIGN_MSG.EDITOR_SLOT_LAYOUT}
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                        gap: "10px",
                        marginTop: "8px",
                      }}
                    >
                      <div>
                        <label
                          htmlFor="slot-layout-orientation"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_ORIENTATION}
                        </label>
                        <select
                          id="slot-layout-orientation"
                          data-testid="developer-slot-layout-orientation"
                          style={inputStyle}
                          value={slotLayoutDraft.orientation}
                          disabled={!layoutEditable}
                          onChange={(e) =>
                            setSlotLayoutDraft((prev) => ({
                              ...prev,
                              orientation: e.target.value,
                            }))
                          }
                        >
                          <option value="">{DESIGN_MSG.EDITOR_SLOT_ORIENTATION_NONE}</option>
                          <option value="horizontal">{DESIGN_MSG.EDITOR_SLOT_ORIENTATION_H}</option>
                          <option value="vertical">{DESIGN_MSG.EDITOR_SLOT_ORIENTATION_V}</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="slot-layout-columns"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_COLUMNS}
                        </label>
                        <input
                          id="slot-layout-columns"
                          data-testid="developer-slot-layout-columns"
                          style={inputStyle}
                          value={slotLayoutDraft.columns}
                          disabled={!layoutEditable}
                          autoComplete="off"
                          onChange={(e) =>
                            setSlotLayoutDraft((prev) => ({
                              ...prev,
                              columns: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-layout-maxitems"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_MAX_ITEMS}
                        </label>
                        <input
                          id="slot-layout-maxitems"
                          data-testid="developer-slot-layout-maxitems"
                          style={inputStyle}
                          value={slotLayoutDraft.maxItems}
                          disabled={!layoutEditable}
                          autoComplete="off"
                          onChange={(e) =>
                            setSlotLayoutDraft((prev) => ({
                              ...prev,
                              maxItems: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-layout-emptystate"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_EMPTY_STATE}
                        </label>
                        <input
                          id="slot-layout-emptystate"
                          data-testid="developer-slot-layout-emptystate"
                          style={inputStyle}
                          value={slotLayoutDraft.emptyState}
                          disabled={!layoutEditable}
                          autoComplete="off"
                          onChange={(e) =>
                            setSlotLayoutDraft((prev) => ({
                              ...prev,
                              emptyState: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-layout-wrapper"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_WRAPPER}
                        </label>
                        <input
                          id="slot-layout-wrapper"
                          data-testid="developer-slot-layout-wrapper"
                          style={inputStyle}
                          value={slotLayoutDraft.wrapperClassPolicy}
                          disabled={!layoutEditable}
                          autoComplete="off"
                          onChange={(e) =>
                            setSlotLayoutDraft((prev) => ({
                              ...prev,
                              wrapperClassPolicy: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div style={{ marginTop: "16px" }}>
                    <div style={{ fontSize: "0.9rem", color: catalogColors.muted }}>
                      {DESIGN_MSG.EDITOR_SLOT_STYLES}
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                        gap: "10px",
                        marginTop: "8px",
                      }}
                    >
                      <div>
                        <label
                          htmlFor="slot-styles-rootclass"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_ROOTCLASS}
                        </label>
                        <input
                          id="slot-styles-rootclass"
                          data-testid="developer-slot-styles-rootclass"
                          style={{ ...inputStyle, fontFamily: "monospace" }}
                          value={slotStylesDraft.rootclass}
                          disabled={!layoutEditable}
                          autoComplete="off"
                          onChange={(e) =>
                            setSlotStylesDraft((prev) => ({
                              ...prev,
                              rootclass: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="slot-styles-itemclass"
                          style={{ display: "block", marginBottom: 4 }}
                        >
                          {DESIGN_MSG.EDITOR_SLOT_ITEMCLASS}
                        </label>
                        <input
                          id="slot-styles-itemclass"
                          data-testid="developer-slot-styles-itemclass"
                          style={{ ...inputStyle, fontFamily: "monospace" }}
                          value={slotStylesDraft.itemclass}
                          disabled={!layoutEditable}
                          autoComplete="off"
                          onChange={(e) =>
                            setSlotStylesDraft((prev) => ({
                              ...prev,
                              itemclass: e.target.value,
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div style={{ marginTop: "16px" }}>
                    <button
                      type="button"
                      data-testid="developer-slot-layoutstyles-reset"
                      aria-label={DEV_MSG.PREF_ACL_RESET}
                      disabled={!layoutResetReady}
                      onClick={resetLayoutStylesToDefaults}
                      style={{
                        padding: "8px 12px",
                        background: layoutResetReady
                          ? catalogColors.accent
                          : catalogColors.disabled,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: layoutResetReady ? "pointer" : "not-allowed",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {DEV_MSG.PREF_ACL_RESET}
                    </button>
                  </div>
                </section>
              </div>
            </div>
          ),
        },
        {
          id: "security",
          label: DEV_MSG.SLOT_TAB_SECURITY,
          content: (
            <ObjectAclSection
              objectGuid={objectGuidString(detail?.guid)}
              objectKind="slot"
              testIdPrefix="developer-slot-acl"
            />
          ),
        },
      ]
    : [];

  return (
    <DeveloperObjectEditor
      testId="developer-slot-detail"
      testIdPrefix="developer-slot"
      backLabel={DEV_MSG.SLOT_BACK}
      backTestId="developer-slot-back"
      onBack={() => void handleBack()}
      title={showForm ? title : undefined}
      titleTestId={showForm ? "developer-slot-detail-title" : undefined}
      subtitle={
        showForm && detail ? (
          <span data-testid="developer-slot-committed-name">
            {detail.name}
            {detail.guid?.stringValue ? ` · ${detail.guid.stringValue}` : ""}
          </span>
        ) : undefined
      }
      toolbar={slotLockToolbar}
      banners={slotBanners}
      loading={
        !showForm ? (
          loading ? (
            <div data-testid="developer-slot-detail-loading">{DEV_MSG.SLOT_DETAIL_LOADING}</div>
          ) : (
            <></>
          )
        ) : undefined
      }
      tabs={slotTabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.SLOT_TABS_LABEL}
      extra={
        <>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.SLOT_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
        </>
      }
    />
  );
}
