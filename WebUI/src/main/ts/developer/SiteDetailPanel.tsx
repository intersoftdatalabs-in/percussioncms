/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { isApiError } from "../api/client";
import { objectGuidString } from "../api/displayFormatGuid";
import {
  SITE_DESIGN_GAPS,
  coerceDisplayString,
  deleteSite,
  getSite,
  isValidSiteDefaultDocument,
  isValidSiteDefaultFileExtention,
  isValidSiteProtocol,
  updateSite,
  type SiteWriteBody,
} from "../api/developer/sitesApi";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import type { NamedObjectRef, SiteDef } from "../api/developer/types";
import { listWorkflows } from "../api/developer/workflowsApi";
import {
  catalogColors,
  errorAlert,
  metaGrid,
  monoCell,
} from "./catalogStyles";
import { SimpleCatalogTable } from "./CatalogTable";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import {
  DeveloperObjectEditor,
  type DeveloperObjectTab,
} from "./DeveloperObjectEditor";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import {
  cloneNamedObjectRefs,
  namedObjectRefsEqual,
  refKey,
  toNamedObjectRefPayload,
} from "./contentTypeWorkflows";
import {
  CANONICAL_DISTS,
  isValidCanonicalDist,
  normalizeCanonicalDist,
} from "../publishing/siteCanonicalDist";
import { parseCanonicalReplace } from "../publishing/siteCanonicalReplace";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { ObjectAclSection } from "./ObjectAclSection";
import { SiteRenameSection } from "./SiteRenameSection";
import { SiteNavSections } from "./SiteNavSections";
import { VirtualSiteSourcePanel } from "./VirtualSiteSourcePanel";

/** Canonical flag as rendered by the catalog badge (`SitesPanel.tsx`) and this panel. */
function siteCanonicalFlag(site: SiteDef): boolean {
  return (site.isCanonical ?? site.canonical) === true;
}

/**
 * Stored canonical distribution normalized when it is a valid {@code pages}/
 * {@code sections} token; otherwise the trimmed raw value ({@code ""} when the
 * payload omitted it) so an untouched partial save omits the field and the
 * server preserves whatever is stored (#9921).
 */
function siteCanonicalDistValue(site: SiteDef): string {
  const raw = (site.canonicalDist ?? "").trim();
  return isValidCanonicalDist(raw) ? normalizeCanonicalDist(raw) : raw;
}

/** Canonical-replace flag; omitted/string payload variants follow the Publishing panel parser (#9921). */
function siteCanonicalReplaceFlag(site: SiteDef): boolean {
  return parseCanonicalReplace(site.canonicalReplace) === true;
}

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

export function SiteDetailPanel({
  site,
  onBack,
  onDeleted,
  onUpdated,
  onRenamed,
}: {
  site: SiteDef;
  onBack: () => void;
  onDeleted?: () => void;
  onUpdated?: (site: SiteDef) => void;
  /** Fired only after a rename POST succeeds. */
  onRenamed?: (previousName: string, renamed: SiteDef) => void;
}): React.ReactElement {
  const name = coerceDisplayString(site.name) || "—";
  const siteKey = coerceDisplayString(site.name);
  const objectGuid = objectGuidString(site.guid);
  const gaps =
    site.designGaps && site.designGaps.length ? site.designGaps : [...SITE_DESIGN_GAPS];

  const bootstrap = useSpaBootstrap();
  const [description, setDescription] = useState(site.description || "");
  const [baseUrl, setBaseUrl] = useState(site.baseUrl || "");
  const [workflowName, setWorkflowName] = useState(site.workflowName || "");
  const [baselineDescription, setBaselineDescription] = useState(site.description || "");
  const [baselineBaseUrl, setBaselineBaseUrl] = useState(site.baseUrl || "");
  const [baselineWorkflowName, setBaselineWorkflowName] = useState(site.workflowName || "");
  // #9407 HTML injection / jQuery / protocol & default-document parity fields.
  const [siteProtocol, setSiteProtocol] = useState(site.siteProtocol || "");
  const [defaultDocument, setDefaultDocument] = useState(site.defaultDocument || "");
  const [defaultFileExtention, setDefaultFileExtention] = useState(
    site.defaultFileExtention || "",
  );
  const [overrideSystemJQuery, setOverrideSystemJQuery] = useState(
    site.overrideSystemJQuery === true,
  );
  const [overrideSystemJQueryUI, setOverrideSystemJQueryUI] = useState(
    site.overrideSystemJQueryUI === true,
  );
  // #9851 canonical tag rendering flag (wire `canonical` / `isCanonical`).
  const [isCanonical, setIsCanonical] = useState(() => siteCanonicalFlag(site));
  // #9921 canonical distribution (pages/sections) + canonicalReplace flag.
  const [canonicalDist, setCanonicalDist] = useState(() => siteCanonicalDistValue(site));
  const [canonicalReplace, setCanonicalReplace] = useState(() =>
    siteCanonicalReplaceFlag(site),
  );
  const [additionalHeadContent, setAdditionalHeadContent] = useState(
    site.siteAdditionalHeadContent || "",
  );
  const [afterBodyOpenContent, setAfterBodyOpenContent] = useState(
    site.siteAfterBodyOpenContent || "",
  );
  const [beforeBodyCloseContent, setBeforeBodyCloseContent] = useState(
    site.siteBeforeBodyCloseContent || "",
  );
  const [baselineSiteProtocol, setBaselineSiteProtocol] = useState(site.siteProtocol || "");
  const [baselineDefaultDocument, setBaselineDefaultDocument] = useState(
    site.defaultDocument || "",
  );
  const [baselineDefaultFileExtention, setBaselineDefaultFileExtention] = useState(
    site.defaultFileExtention || "",
  );
  const [baselineOverrideSystemJQuery, setBaselineOverrideSystemJQuery] = useState(
    site.overrideSystemJQuery === true,
  );
  const [baselineOverrideSystemJQueryUI, setBaselineOverrideSystemJQueryUI] = useState(
    site.overrideSystemJQueryUI === true,
  );
  const [baselineIsCanonical, setBaselineIsCanonical] = useState(() =>
    siteCanonicalFlag(site),
  );
  const [baselineCanonicalDist, setBaselineCanonicalDist] = useState(() =>
    siteCanonicalDistValue(site),
  );
  const [baselineCanonicalReplace, setBaselineCanonicalReplace] = useState(() =>
    siteCanonicalReplaceFlag(site),
  );
  const [baselineAdditionalHeadContent, setBaselineAdditionalHeadContent] = useState(
    site.siteAdditionalHeadContent || "",
  );
  const [baselineAfterBodyOpenContent, setBaselineAfterBodyOpenContent] = useState(
    site.siteAfterBodyOpenContent || "",
  );
  const [baselineBeforeBodyCloseContent, setBaselineBeforeBodyCloseContent] = useState(
    site.siteBeforeBodyCloseContent || "",
  );
  const [templates, setTemplates] = useState<NamedObjectRef[]>(() =>
    cloneNamedObjectRefs(site.associatedTemplates),
  );
  const [baselineTemplates, setBaselineTemplates] = useState<NamedObjectRef[]>(() =>
    cloneNamedObjectRefs(site.associatedTemplates),
  );
  const [newTplName, setNewTplName] = useState("");
  const [tplError, setTplError] = useState<string | null>(null);
  const [templatesGap, setTemplatesGap] = useState<string | null>(
    () => site.associatedTemplatesGap ?? null,
  );
  // Catalog rows omit associatedTemplates; the detail GET fills them in. While
  // the detail load is pending, template editing stays disabled so an empty
  // baseline can never become a destructive save.
  const [templatesLoading, setTemplatesLoading] = useState(
    () => site.associatedTemplates === undefined,
  );
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<string[]>([]);
  const [workflowLoading, setWorkflowLoading] = useState(true);
  const [workflowLoadError, setWorkflowLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("general");
  useDeveloperDetailActive(true);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const inflight = useRef(false);

  const prevSiteKeyRef = useRef(siteKey);

  useEffect(() => {
    const keyChanged = prevSiteKeyRef.current !== siteKey;
    prevSiteKeyRef.current = siteKey;
    if (keyChanged) {
      setHeldLock(false);
      setLockInfo(null);
      setLockConflict(null);
    } else if (heldLock) {
      return;
    }
    setDescription(site.description || "");
    setBaseUrl(site.baseUrl || "");
    setWorkflowName(site.workflowName || "");
    setBaselineDescription(site.description || "");
    setBaselineBaseUrl(site.baseUrl || "");
    setBaselineWorkflowName(site.workflowName || "");
    setSiteProtocol(site.siteProtocol || "");
    setDefaultDocument(site.defaultDocument || "");
    setDefaultFileExtention(site.defaultFileExtention || "");
    setOverrideSystemJQuery(site.overrideSystemJQuery === true);
    setOverrideSystemJQueryUI(site.overrideSystemJQueryUI === true);
    setIsCanonical(siteCanonicalFlag(site));
    setCanonicalDist(siteCanonicalDistValue(site));
    setCanonicalReplace(siteCanonicalReplaceFlag(site));
    setAdditionalHeadContent(site.siteAdditionalHeadContent || "");
    setAfterBodyOpenContent(site.siteAfterBodyOpenContent || "");
    setBeforeBodyCloseContent(site.siteBeforeBodyCloseContent || "");
    setBaselineSiteProtocol(site.siteProtocol || "");
    setBaselineDefaultDocument(site.defaultDocument || "");
    setBaselineDefaultFileExtention(site.defaultFileExtention || "");
    setBaselineOverrideSystemJQuery(site.overrideSystemJQuery === true);
    setBaselineOverrideSystemJQueryUI(site.overrideSystemJQueryUI === true);
    setBaselineIsCanonical(siteCanonicalFlag(site));
    setBaselineCanonicalDist(siteCanonicalDistValue(site));
    setBaselineCanonicalReplace(siteCanonicalReplaceFlag(site));
    setBaselineAdditionalHeadContent(site.siteAdditionalHeadContent || "");
    setBaselineAfterBodyOpenContent(site.siteAfterBodyOpenContent || "");
    setBaselineBeforeBodyCloseContent(site.siteBeforeBodyCloseContent || "");
    if (site.associatedTemplates !== undefined) {
      setTemplates(cloneNamedObjectRefs(site.associatedTemplates));
      setBaselineTemplates(cloneNamedObjectRefs(site.associatedTemplates));
      setTemplatesGap(site.associatedTemplatesGap ?? null);
      setTemplatesLoading(false);
      setNewTplName("");
      setTplError(null);
    }
  }, [site.description, site.baseUrl, site.workflowName, site.siteProtocol, site.defaultDocument, site.defaultFileExtention, site.overrideSystemJQuery, site.overrideSystemJQueryUI, site.isCanonical, site.canonical, site.canonicalDist, site.canonicalReplace, site.siteAdditionalHeadContent, site.siteAfterBodyOpenContent, site.siteBeforeBodyCloseContent, site.associatedTemplates, site.associatedTemplatesGap, siteKey]);

  // Catalog list rows omit associatedTemplates; load the site detail so the
  // Templates tab edits real server state instead of an empty baseline.
  useEffect(() => {
    if (site.associatedTemplates !== undefined || !siteKey) {
      return;
    }
    let cancelled = false;
    setTemplatesLoading(true);
    getSite(siteKey)
      .then((d) => {
        if (cancelled) return;
        setTemplates(cloneNamedObjectRefs(d.associatedTemplates));
        setBaselineTemplates(cloneNamedObjectRefs(d.associatedTemplates));
        setTemplatesGap(d.associatedTemplatesGap ?? null);
        setNewTplName("");
        setTplError(null);
        setTemplatesLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setTemplates([]);
        setBaselineTemplates([]);
        setTemplatesGap(DEV_MSG.SITE_TPLS_GAP);
        setNewTplName("");
        setTplError(null);
        setTemplatesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [siteKey, site.associatedTemplates]);

  useEffect(() => {
    let cancelled = false;
    setWorkflowLoading(true);
    setWorkflowLoadError(null);
    listWorkflows()
      .then((rows) => {
        if (cancelled) return;
        const names = rows
          .map((row) => (row.workflowName || "").trim())
          .filter((name) => name.length > 0);
        setWorkflowOptions(Array.from(new Set(names)));
        setWorkflowLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setWorkflowLoadError(DEV_MSG.SITE_WF_LOAD_ERROR);
        setWorkflowLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [siteKey]);

  function saveFallback(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 403) return DEV_MSG.SITE_FORBIDDEN;
      if (err.status === 404) return DEV_MSG.SITE_NOT_FOUND;
      if (err.status === 400) {
        const bodyText = JSON.stringify((err as { body?: unknown }).body ?? "");
        if (bodyText.includes("siteProtocol")) return DEV_MSG.SITE_PROTOCOL_INVALID;
        if (bodyText.includes("defaultDocument")) return DEV_MSG.SITE_DEFAULT_DOC_INVALID;
        if (bodyText.includes("defaultFileExtention")) return DEV_MSG.SITE_DEFAULT_EXT_INVALID;
        if (bodyText.includes("canonicalDist")) return DEV_MSG.SITE_CANONICAL_DIST_INVALID;
        return DEV_MSG.SITE_UNKNOWN_WORKFLOW;
      }
    }
    return DEV_MSG.SITE_SAVE_ERROR;
  }

  /** Template refs accept a server template name or a GUID triple (0-10-42). */
  function isAllowedTemplateInput(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.includes("*")) return false;
    return /^\d+-\d+-\d+$/.test(trimmed) || !/\s/.test(trimmed);
  }

  function deleteFallback(err: unknown): string {
    if (isApiError(err) && err.status === 403) {
      return DEV_MSG.SITE_FORBIDDEN;
    }
    return DEV_MSG.SITE_DELETE_ERROR;
  }

  const fieldsLocked = !heldLock;
  // A failed association load leaves an empty list that must not become the
  // save baseline: disable template editing until the server reports success.
  const templatesLoadFailed = templatesGap != null && templatesGap !== "";
  const templatesDirty = !templatesLoadFailed && !namedObjectRefsEqual(templates, baselineTemplates);
  // #9407: string settings compare trimmed (the server trims on save); a field that
  // was never touched stays out of the payload so partial saves preserve stored values.
  const protocolDirty =
    siteProtocol.trim().toLowerCase() !== baselineSiteProtocol.trim().toLowerCase();
  const defaultDocDirty = defaultDocument.trim() !== baselineDefaultDocument.trim();
  const defaultExtDirty = defaultFileExtention.trim() !== baselineDefaultFileExtention.trim();
  const jqueryDirty = overrideSystemJQuery !== baselineOverrideSystemJQuery;
  const jqueryUIDirty = overrideSystemJQueryUI !== baselineOverrideSystemJQueryUI;
  const canonicalDirty = isCanonical !== baselineIsCanonical;
  // #9921: a blank/unknown stored distribution stays the baseline so an
  // untouched save omits canonicalDist and preserves the stored value.
  const canonicalDistDirty = canonicalDist !== baselineCanonicalDist;
  const canonicalReplaceDirty = canonicalReplace !== baselineCanonicalReplace;
  const headContentDirty = additionalHeadContent.trim() !== baselineAdditionalHeadContent.trim();
  const afterBodyDirty = afterBodyOpenContent.trim() !== baselineAfterBodyOpenContent.trim();
  const beforeBodyDirty = beforeBodyCloseContent.trim() !== baselineBeforeBodyCloseContent.trim();
  const protocolInvalid = protocolDirty && !isValidSiteProtocol(siteProtocol);
  const defaultDocInvalid = defaultDocDirty && !isValidSiteDefaultDocument(defaultDocument);
  const defaultExtInvalid =
    defaultExtDirty && !isValidSiteDefaultFileExtention(defaultFileExtention);
  const canonicalDistInvalid = canonicalDistDirty && !isValidCanonicalDist(canonicalDist);
  const settingsInvalid =
    protocolInvalid || defaultDocInvalid || defaultExtInvalid || canonicalDistInvalid;
  const dirty =
    description !== baselineDescription ||
    baseUrl !== baselineBaseUrl ||
    workflowName !== baselineWorkflowName ||
    templatesDirty ||
    protocolDirty ||
    defaultDocDirty ||
    defaultExtDirty ||
    jqueryDirty ||
    jqueryUIDirty ||
    canonicalDirty ||
    canonicalDistDirty ||
    canonicalReplaceDirty ||
    headContentDirty ||
    afterBodyDirty ||
    beforeBodyDirty;
  const trimmedTplInput = newTplName.trim();
  const tplInputValid = !trimmedTplInput || isAllowedTemplateInput(trimmedTplInput);
  const tplAssocLocked = fieldsLocked || saveBusy || deleteBusy || templatesLoading || templatesLoadFailed;
  const canAddTemplate =
    !!trimmedTplInput && tplInputValid && !tplAssocLocked && !!siteKey;

  function handleEdit(): void {
    if (!siteKey || saveBusy || deleteBusy || inflight.current) return;
    setSaveError(null);
    setSaveNotice(null);
    setLockConflict(null);
    setHeldLock(true);
    setLockInfo((prev) => ({
      locker: (bootstrap.userName || "").trim() || null,
      lockAcquiredTime: new Date().toISOString(),
      lastSaveTime: prev?.lastSaveTime ?? null,
    }));
  }

  function handleCancelEdit(): void {
    if (saveBusy || deleteBusy || inflight.current) return;
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    setDescription(baselineDescription);
    setBaseUrl(baselineBaseUrl);
    setWorkflowName(baselineWorkflowName);
    setSiteProtocol(baselineSiteProtocol);
    setDefaultDocument(baselineDefaultDocument);
    setDefaultFileExtention(baselineDefaultFileExtention);
    setOverrideSystemJQuery(baselineOverrideSystemJQuery);
    setOverrideSystemJQueryUI(baselineOverrideSystemJQueryUI);
    setIsCanonical(baselineIsCanonical);
    setCanonicalDist(baselineCanonicalDist);
    setCanonicalReplace(baselineCanonicalReplace);
    setAdditionalHeadContent(baselineAdditionalHeadContent);
    setAfterBodyOpenContent(baselineAfterBodyOpenContent);
    setBeforeBodyCloseContent(baselineBeforeBodyCloseContent);
    setTemplates(cloneNamedObjectRefs(baselineTemplates));
    setNewTplName("");
    setTplError(null);
    setSaveError(null);
    setSaveNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
  }

  function addSiteTemplate(): void {
    const trimmed = newTplName.trim();
    if (!trimmed || tplAssocLocked) {
      return;
    }
    if (!isAllowedTemplateInput(trimmed)) {
      setTplError(DEV_MSG.SITE_TPL_NAME_INVALID);
      return;
    }
    const looksLikeGuid = /^\d+-\d+-\d+$/.test(trimmed);
    const exists = templates.some((r) => {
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
      setTplError(DEV_MSG.SITE_TPL_DUP);
      return;
    }
    setTplError(null);
    setSaveNotice(null);
    setTemplates((prev) => [
      ...prev,
      looksLikeGuid ? { guid: { stringValue: trimmed } } : { name: trimmed },
    ]);
    setNewTplName("");
  }

  function handleTplInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Enter") {
      e.preventDefault();
      addSiteTemplate();
    } else if (e.key === "Escape") {
      setNewTplName("");
      setTplError(null);
      setSaveNotice(null);
    }
  }

  function removeSiteTemplate(index: number): void {
    if (tplAssocLocked) {
      return;
    }
    setTplError(null);
    setSaveNotice(null);
    setTemplates((prev) => prev.filter((_, i) => i !== index));
  }

  function handleRenamedSuccess(renamed: SiteDef): void {
    setSaveNotice(DEV_MSG.SITE_RENAMED);
    onRenamed?.(siteKey, renamed);
    onUpdated?.(renamed);
  }

  /** Adopt the server-saved site as the new field + baseline state (#9407). */
  function applySavedSite(saved: SiteDef): void {
    const nextDesc = saved.description ?? description.trim();
    const nextBaseUrl = saved.baseUrl ?? baseUrl.trim();
    const nextWorkflow = saved.workflowName || workflowName;
    const nextProtocol = saved.siteProtocol ?? siteProtocol.trim();
    const nextDefaultDocument = saved.defaultDocument ?? defaultDocument.trim();
    const nextDefaultFileExtention =
      saved.defaultFileExtention ?? defaultFileExtention.trim();
    const nextOverrideJQuery =
      typeof saved.overrideSystemJQuery === "boolean"
        ? saved.overrideSystemJQuery
        : overrideSystemJQuery;
    const nextOverrideJQueryUI =
      typeof saved.overrideSystemJQueryUI === "boolean"
        ? saved.overrideSystemJQueryUI
        : overrideSystemJQueryUI;
    const nextIsCanonical =
      typeof saved.isCanonical === "boolean"
        ? saved.isCanonical
        : typeof saved.canonical === "boolean"
          ? saved.canonical
          : isCanonical;
    const nextCanonicalDist =
      saved.canonicalDist !== undefined
        ? siteCanonicalDistValue(saved)
        : canonicalDist;
    const parsedSavedReplace = parseCanonicalReplace(saved.canonicalReplace);
    const nextCanonicalReplace =
      parsedSavedReplace !== null ? parsedSavedReplace : canonicalReplace;
    const nextHeadContent = saved.siteAdditionalHeadContent ?? additionalHeadContent.trim();
    const nextAfterBodyContent =
      saved.siteAfterBodyOpenContent ?? afterBodyOpenContent.trim();
    const nextBeforeBodyContent =
      saved.siteBeforeBodyCloseContent ?? beforeBodyCloseContent.trim();
    const nextTemplates = cloneNamedObjectRefs(saved.associatedTemplates);
    setDescription(nextDesc);
    setBaseUrl(nextBaseUrl);
    setWorkflowName(nextWorkflow);
    setSiteProtocol(nextProtocol);
    setDefaultDocument(nextDefaultDocument);
    setDefaultFileExtention(nextDefaultFileExtention);
    setOverrideSystemJQuery(nextOverrideJQuery);
    setOverrideSystemJQueryUI(nextOverrideJQueryUI);
    setIsCanonical(nextIsCanonical);
    setCanonicalDist(nextCanonicalDist);
    setCanonicalReplace(nextCanonicalReplace);
    setAdditionalHeadContent(nextHeadContent);
    setAfterBodyOpenContent(nextAfterBodyContent);
    setBeforeBodyCloseContent(nextBeforeBodyContent);
    setTemplates(nextTemplates);
    setTemplatesGap(saved.associatedTemplatesGap ?? null);
    setBaselineDescription(nextDesc);
    setBaselineBaseUrl(nextBaseUrl);
    setBaselineWorkflowName(nextWorkflow);
    setBaselineSiteProtocol(nextProtocol);
    setBaselineDefaultDocument(nextDefaultDocument);
    setBaselineDefaultFileExtention(nextDefaultFileExtention);
    setBaselineOverrideSystemJQuery(nextOverrideJQuery);
    setBaselineOverrideSystemJQueryUI(nextOverrideJQueryUI);
    setBaselineIsCanonical(nextIsCanonical);
    setBaselineCanonicalDist(nextCanonicalDist);
    setBaselineCanonicalReplace(nextCanonicalReplace);
    setBaselineAdditionalHeadContent(nextHeadContent);
    setBaselineAfterBodyOpenContent(nextAfterBodyContent);
    setBaselineBeforeBodyCloseContent(nextBeforeBodyContent);
    setBaselineTemplates(cloneNamedObjectRefs(nextTemplates));
    setNewTplName("");
    setTplError(null);
  }

  /** Partial PUT body: untouched fields are omitted so the server preserves them (#9407). */
  function buildSiteSaveBody(): SiteWriteBody {
    const chosen = workflowName.trim();
    return {
      name: siteKey,
      description: description.trim(),
      baseUrl: baseUrl.trim(),
      ...(chosen ? { workflowName: chosen } : {}),
      ...(templatesDirty ? { associatedTemplates: toNamedObjectRefPayload(templates) } : {}),
      ...(protocolDirty ? { siteProtocol: siteProtocol.trim().toLowerCase() } : {}),
      ...(defaultDocDirty ? { defaultDocument: defaultDocument.trim() } : {}),
      ...(defaultExtDirty ? { defaultFileExtention: defaultFileExtention.trim() } : {}),
      ...(jqueryDirty ? { overrideSystemJQuery } : {}),
      ...(jqueryUIDirty ? { overrideSystemJQueryUI } : {}),
      ...(canonicalDirty ? { canonical: isCanonical } : {}),
      ...(canonicalDistDirty
        ? { canonicalDist: normalizeCanonicalDist(canonicalDist) }
        : {}),
      ...(canonicalReplaceDirty ? { canonicalReplace } : {}),
      ...(headContentDirty
        ? { siteAdditionalHeadContent: additionalHeadContent.trim() }
        : {}),
      ...(afterBodyDirty ? { siteAfterBodyOpenContent: afterBodyOpenContent.trim() } : {}),
      ...(beforeBodyDirty
        ? { siteBeforeBodyCloseContent: beforeBodyCloseContent.trim() }
        : {}),
    };
  }

  async function handleSave(): Promise<void> {
    if (!siteKey || !heldLock || !dirty || inflight.current) return;
    if (settingsInvalid) {
      setSaveError(
        protocolInvalid
          ? DEV_MSG.SITE_PROTOCOL_INVALID
          : defaultDocInvalid
            ? DEV_MSG.SITE_DEFAULT_DOC_INVALID
            : defaultExtInvalid
              ? DEV_MSG.SITE_DEFAULT_EXT_INVALID
              : DEV_MSG.SITE_CANONICAL_DIST_INVALID,
      );
      return;
    }
    inflight.current = true;
    setSaveBusy(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const saved = await updateSite(siteKey, buildSiteSaveBody());
      applySavedSite(saved);
      const savedAt = new Date().toISOString();
      setHeldLock(false);
      setLockConflict(null);
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setSaveNotice(DEV_MSG.LOCK_SAVED_LOCAL);
      onUpdated?.(saved);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setSaveError(panelErrMsg(err, saveFallback(err)));
    } finally {
      inflight.current = false;
      setSaveBusy(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!siteKey || inflight.current) return;
    inflight.current = true;
    setDeleteBusy(true);
    setConfirmDeleteOpen(false);
    setDeleteError(null);
    try {
      await deleteSite(siteKey);
      onDeleted?.();
    } catch (err: unknown) {
      setDeleteError(panelErrMsg(err, deleteFallback(err)));
    } finally {
      inflight.current = false;
      setDeleteBusy(false);
    }
  }

  const deleteExtra = (
    <button
      type="button"
      data-testid="developer-site-delete"
      disabled={saveBusy || deleteBusy || !siteKey}
      onClick={() => setConfirmDeleteOpen(true)}
      style={{
        padding: "8px 16px",
        background: "#c53030",
        color: "#fff",
        border: "none",
        borderRadius: "4px",
        cursor: deleteBusy ? "wait" : "pointer",
        marginLeft: "auto",
      }}
    >
      {deleteBusy ? DEV_MSG.SITE_DELETING : DEV_MSG.SITE_DELETE}
    </button>
  );

  const toolbar = (
    <DeveloperLockToolbar
      prefix="developer-site"
      toolbarLabel={DEV_MSG.SITE_LOCK_TOOLBAR}
      locked={heldLock}
      // #9072 audit: /services/sites exposes no lock/unlock endpoint and no
      // design-session lock contract (409 is only a template-association
      // conflict). Keep client-only localEditMode (test-pinned).
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={saveBusy || deleteBusy}
      dirty={dirty}
      canEdit={Boolean(siteKey)}
      onEdit={handleEdit}
      onSave={() => void handleSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={deleteExtra}
    />
  );

  const tabs: DeveloperObjectTab[] = [
    {
      id: "general",
      label: DEV_MSG.SITE_TAB_GENERAL,
      content: (
        <>
          <dl style={metaGrid}>
            <dt>{DEV_MSG.SITE_COL_NAME}</dt>
            <dd style={{ margin: 0, ...monoCell }}>{name}</dd>
            <dt>{DEV_MSG.SITE_COL_GUID}</dt>
            <dd
              style={{ margin: 0, ...monoCell }}
              data-testid="developer-site-detail-guid"
            >
              {objectGuid || "—"}
            </dd>
            <dt>{DEV_MSG.SITE_COL_DESC}</dt>
            <dd style={{ margin: 0 }}>
              <input
                data-testid="developer-site-description-input"
                style={inputStyle}
                value={description}
                disabled={fieldsLocked || saveBusy || deleteBusy}
                onChange={(e) => setDescription(e.target.value)}
              />
            </dd>
            <dt>{DEV_MSG.SITE_COL_URL}</dt>
            <dd style={{ margin: 0 }}>
              <input
                data-testid="developer-site-base-url-input"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={baseUrl}
                disabled={fieldsLocked || saveBusy || deleteBusy}
                onChange={(e) => setBaseUrl(e.target.value)}
              />
            </dd>
            <dt>{DEV_MSG.SITE_COL_PROTOCOL}</dt>
            <dd style={{ margin: 0 }}>
              <input
                data-testid="developer-site-protocol-input"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                aria-label={DEV_MSG.SITE_COL_PROTOCOL}
                value={siteProtocol}
                disabled={fieldsLocked || saveBusy || deleteBusy}
                aria-invalid={protocolInvalid || undefined}
                aria-describedby={protocolInvalid ? "developer-site-protocol-error" : undefined}
                onChange={(e) => setSiteProtocol(e.target.value)}
              />
              {protocolInvalid ? (
                <div
                  id="developer-site-protocol-error"
                  role="alert"
                  data-testid="developer-site-protocol-error"
                  style={{ color: catalogColors.error, marginTop: "4px" }}
                >
                  {DEV_MSG.SITE_PROTOCOL_INVALID}
                </div>
              ) : null}
            </dd>
            <dt>{DEV_MSG.SITE_COL_DEFAULT_DOC}</dt>
            <dd style={{ margin: 0 }}>
              <input
                data-testid="developer-site-default-document-input"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                aria-label={DEV_MSG.SITE_COL_DEFAULT_DOC}
                value={defaultDocument}
                disabled={fieldsLocked || saveBusy || deleteBusy}
                aria-invalid={defaultDocInvalid || undefined}
                aria-describedby={
                  defaultDocInvalid ? "developer-site-default-document-error" : undefined
                }
                onChange={(e) => setDefaultDocument(e.target.value)}
              />
              {defaultDocInvalid ? (
                <div
                  id="developer-site-default-document-error"
                  role="alert"
                  data-testid="developer-site-default-document-error"
                  style={{ color: catalogColors.error, marginTop: "4px" }}
                >
                  {DEV_MSG.SITE_DEFAULT_DOC_INVALID}
                </div>
              ) : null}
            </dd>
            <dt>{DEV_MSG.SITE_COL_EXT}</dt>
            <dd style={{ margin: 0 }}>
              <input
                data-testid="developer-site-default-file-extension-input"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                aria-label={DEV_MSG.SITE_COL_EXT}
                value={defaultFileExtention}
                disabled={fieldsLocked || saveBusy || deleteBusy}
                aria-invalid={defaultExtInvalid || undefined}
                aria-describedby={
                  defaultExtInvalid ? "developer-site-default-file-extension-error" : undefined
                }
                onChange={(e) => setDefaultFileExtention(e.target.value)}
              />
              {defaultExtInvalid ? (
                <div
                  id="developer-site-default-file-extension-error"
                  role="alert"
                  data-testid="developer-site-default-file-extension-error"
                  style={{ color: catalogColors.error, marginTop: "4px" }}
                >
                  {DEV_MSG.SITE_DEFAULT_EXT_INVALID}
                </div>
              ) : null}
            </dd>
            {/* #9921: pageBasedSite stays read-only on this surface — it defines
                the site type/structure and the Publishing shell owns its toggle
                (SitePageBasedPanel); flipping the type from Developer detail
                would split that ownership. The value is still shown here. */}
            <dt>{DEV_MSG.SITE_COL_PAGE_BASED}</dt>
            <dd style={{ margin: 0 }}>
              {site.pageBasedSite ? DEV_MSG.SITE_YES : DEV_MSG.SITE_NO}
            </dd>
            <dt>{DEV_MSG.SITE_FLAG_CANONICAL}</dt>
            <dd style={{ margin: 0 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  data-testid="developer-site-canonical"
                  checked={isCanonical}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  aria-label={DEV_MSG.SITE_FLAG_CANONICAL}
                  onChange={(e) => setIsCanonical(e.target.checked)}
                />
                <span>{isCanonical ? DEV_MSG.SITE_YES : DEV_MSG.SITE_NO}</span>
              </label>
            </dd>
            <dt>{DEV_MSG.SITE_COL_CANONICAL_DIST}</dt>
            <dd style={{ margin: 0 }}>
              <select
                data-testid="developer-site-canonical-dist"
                style={inputStyle}
                value={canonicalDist}
                disabled={fieldsLocked || saveBusy || deleteBusy}
                aria-label={DEV_MSG.SITE_COL_CANONICAL_DIST}
                aria-invalid={canonicalDistInvalid || undefined}
                aria-describedby={
                  canonicalDistInvalid ? "developer-site-canonical-dist-error" : undefined
                }
                onChange={(e) => setCanonicalDist(e.target.value)}
              >
                {!isValidCanonicalDist(canonicalDist) ? (
                  <option value={canonicalDist}>{canonicalDist || "—"}</option>
                ) : null}
                {CANONICAL_DISTS.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
              {canonicalDistInvalid ? (
                <div
                  id="developer-site-canonical-dist-error"
                  role="alert"
                  data-testid="developer-site-canonical-dist-error"
                  style={{ color: catalogColors.error, marginTop: "4px" }}
                >
                  {DEV_MSG.SITE_CANONICAL_DIST_INVALID}
                </div>
              ) : null}
            </dd>
            <dt>{DEV_MSG.SITE_FLAG_CANONICAL_REPLACE}</dt>
            <dd style={{ margin: 0 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  data-testid="developer-site-canonical-replace"
                  checked={canonicalReplace}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  aria-label={DEV_MSG.SITE_FLAG_CANONICAL_REPLACE}
                  onChange={(e) => setCanonicalReplace(e.target.checked)}
                />
                <span>{canonicalReplace ? DEV_MSG.SITE_YES : DEV_MSG.SITE_NO}</span>
              </label>
            </dd>
            <dt>{DEV_MSG.SITE_COL_WORKFLOW}</dt>
            <dd style={{ margin: 0 }}>
              <select
                data-testid="developer-site-workflow"
                style={inputStyle}
                value={workflowName}
                disabled={fieldsLocked || saveBusy || deleteBusy || workflowLoading}
                aria-label={DEV_MSG.SITE_COL_WORKFLOW}
                aria-busy={workflowLoading || undefined}
                aria-describedby={
                  workflowLoading ? "developer-site-workflow-loading" : undefined
                }
                onChange={(e) => setWorkflowName(e.target.value)}
              >
                <option value="">{DEV_MSG.SITE_WF_PLACEHOLDER}</option>
                {workflowName && !workflowOptions.includes(workflowName) ? (
                  <option value={workflowName}>{workflowName}</option>
                ) : null}
                {workflowOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              {workflowLoading ? (
                <div
                  id="developer-site-workflow-loading"
                  role="status"
                  data-testid="developer-site-workflow-loading"
                >
                  {DEV_MSG.SITE_WF_LOADING}
                </div>
              ) : null}
              {workflowLoadError ? (
                <div data-testid="developer-site-workflow-error">{workflowLoadError}</div>
              ) : null}
            </dd>
          </dl>

          <section data-testid="developer-site-injection" style={{ marginTop: "16px" }}>
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SITE_COL_HEAD_CONTENT}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
              {DEV_MSG.SITE_INJECTION_HINT}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  data-testid="developer-site-override-jquery"
                  checked={overrideSystemJQuery}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  onChange={(e) => setOverrideSystemJQuery(e.target.checked)}
                />
                <span>{DEV_MSG.SITE_COL_JQUERY}</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <input
                  type="checkbox"
                  data-testid="developer-site-override-jquery-ui"
                  checked={overrideSystemJQueryUI}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  onChange={(e) => setOverrideSystemJQueryUI(e.target.checked)}
                />
                <span>{DEV_MSG.SITE_COL_JQUERY_UI}</span>
              </label>
              <label style={{ display: "block" }}>
                <span style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}>
                  {DEV_MSG.SITE_COL_HEAD_CONTENT}
                </span>
                <textarea
                  data-testid="developer-site-additional-head-input"
                  style={{ ...inputStyle, fontFamily: "monospace" }}
                  rows={4}
                  value={additionalHeadContent}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  onChange={(e) => setAdditionalHeadContent(e.target.value)}
                />
              </label>
              <label style={{ display: "block" }}>
                <span style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}>
                  {DEV_MSG.SITE_COL_AFTER_BODY_OPEN}
                </span>
                <textarea
                  data-testid="developer-site-after-body-open-input"
                  style={{ ...inputStyle, fontFamily: "monospace" }}
                  rows={4}
                  value={afterBodyOpenContent}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  onChange={(e) => setAfterBodyOpenContent(e.target.value)}
                />
              </label>
              <label style={{ display: "block" }}>
                <span style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}>
                  {DEV_MSG.SITE_COL_BEFORE_BODY_CLOSE}
                </span>
                <textarea
                  data-testid="developer-site-before-body-close-input"
                  style={{ ...inputStyle, fontFamily: "monospace" }}
                  rows={4}
                  value={beforeBodyCloseContent}
                  disabled={fieldsLocked || saveBusy || deleteBusy}
                  onChange={(e) => setBeforeBodyCloseContent(e.target.value)}
                />
              </label>
            </div>
          </section>

          {siteKey ? (
            <SiteRenameSection
              siteName={siteKey}
              inflight={inflight}
              onRenamedSuccess={handleRenamedSuccess}
            />
          ) : null}

          <section data-testid="developer-site-gaps">
            <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SITE_GAPS}</h3>
            <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {gaps.map((g, i) => (
                <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
                  {formatDesignGap(g)}
                </li>
              ))}
            </ul>
          </section>
        </>
      ),
    },
    {
      id: "source",
      label: DEV_MSG.SITE_TAB_SOURCE,
      content: (
        <>
          {siteKey ? <VirtualSiteSourcePanel siteName={siteKey} /> : null}
          {siteKey ? <SiteNavSections site={site} /> : null}
        </>
      ),
    },
    {
      id: "templates",
      label: DEV_MSG.SITE_TAB_TEMPLATES,
      content: (
        <section data-testid="developer-site-templates">
          <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
            {DEV_MSG.SITE_TPLS_HINT}
          </p>
          {templatesLoading ? (
            <div data-testid="developer-site-templates-loading" style={{ color: catalogColors.muted }}>
              {DEV_MSG.SITE_TPLS_LOADING}
            </div>
          ) : null}
          {templatesLoadFailed ? (
            <div
              role="alert"
              data-testid="developer-site-templates-gap"
              style={{ color: catalogColors.error, marginBottom: "8px" }}
            >
              {DEV_MSG.SITE_TPLS_GAP}
            </div>
          ) : null}
          {tplError ? (
            <div
              role="alert"
              data-testid="developer-site-templates-error"
              style={{ color: catalogColors.error, marginBottom: "8px" }}
            >
              {tplError}
            </div>
          ) : null}
          {!tplInputValid ? (
            <div
              role="alert"
              data-testid="developer-site-templates-name-invalid"
              style={{ color: catalogColors.error, marginBottom: "8px" }}
            >
              {DEV_MSG.SITE_TPL_NAME_INVALID}
            </div>
          ) : null}
          {templates.length === 0 ? (
            <p
              style={{ color: catalogColors.empty }}
              data-testid="developer-site-templates-empty"
            >
              {DEV_MSG.SITE_TPLS_EMPTY}
            </p>
          ) : (
            <SimpleCatalogTable
              tableTestId="developer-site-templates-table"
              rowTestId="developer-site-templates-row"
              columns={[DEV_MSG.SITE_COL_NAME, DEV_MSG.SITE_COL_GUID, DEV_MSG.TPL_COL_ACTIONS]}
              rows={templates.map((t, i) => ({
                key: refKey(t, i),
                testId: `developer-site-templates-row-${i}`,
                cells: [
                  <span
                    key="name"
                    style={monoCell}
                    data-testid={`developer-site-templates-name-${i}`}
                  >
                    {t.name || t.label || "—"}
                  </span>,
                  <span
                    key="guid"
                    style={monoCell}
                    data-testid={`developer-site-templates-guid-${i}`}
                  >
                    {t.guid?.stringValue ||
                      (t.guid?.uuid != null ? String(t.guid.uuid) : "—")}
                  </span>,
                  <button
                    key="remove"
                    type="button"
                    data-testid={`developer-site-templates-remove-${i}`}
                    aria-label={`${DEV_MSG.SITE_TPL_REMOVE} ${
                      t.name || t.label || `row ${i}`
                    }`}
                    disabled={tplAssocLocked}
                    onClick={() => removeSiteTemplate(i)}
                    style={{
                      background: "transparent",
                      border: `1px solid ${catalogColors.softBorder}`,
                      borderRadius: "4px",
                      padding: "4px 8px",
                      cursor: tplAssocLocked ? "not-allowed" : "pointer",
                    }}
                  >
                    {DEV_MSG.SITE_TPL_REMOVE}
                  </button>,
                ],
              }))}
            />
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
                {DEV_MSG.SITE_TPL_ADD}
              </span>
              <input
                data-testid="developer-site-templates-input"
                style={inputStyle}
                value={newTplName}
                disabled={tplAssocLocked}
                placeholder={DEV_MSG.SITE_TPL_NAME_PLACEHOLDER}
                onChange={(e) => {
                  setNewTplName(e.target.value);
                  setTplError(null);
                }}
                onKeyDown={handleTplInputKeyDown}
              />
            </label>
            <button
              type="button"
              data-testid="developer-site-templates-add"
              disabled={!canAddTemplate}
              onClick={addSiteTemplate}
              style={{
                padding: "8px 12px",
                background: canAddTemplate ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: canAddTemplate ? "pointer" : "not-allowed",
              }}
            >
              {DEV_MSG.SITE_TPL_ADD}
            </button>
          </div>
        </section>
      ),
    },
    {
      id: "security",
      label: DEV_MSG.SITE_TAB_SECURITY,
      content: (
        <ObjectAclSection
          objectGuid={objectGuid}
          objectKind="site"
          testIdPrefix="developer-site-acl"
        />
      ),
    },
  ];

  return (
    <>
      <DeveloperObjectEditor
        testId="developer-site-detail"
        testIdPrefix="developer-site"
        title={name}
        titleTestId="developer-site-detail-title"
        backLabel={DEV_MSG.SITE_BACK}
        backAriaLabel={DEV_MSG.SITE_BACK}
        backTestId="developer-site-back"
        onBack={onBack}
        toolbar={toolbar}
        banners={
          <>
            {saveError ? (
              <div role="alert" data-testid="developer-site-save-error" style={errorAlert}>
                {saveError}
              </div>
            ) : null}
            {saveNotice ? (
              <div data-testid="developer-site-save-notice" style={{ color: "#276749" }}>
                {saveNotice}
              </div>
            ) : null}
            {deleteError ? (
              <div role="alert" data-testid="developer-site-delete-error" style={errorAlert}>
                {deleteError}
              </div>
            ) : null}
          </>
        }
        tabListLabel={DEV_MSG.SITE_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />

      <CatalogConfirmDialog
        open={confirmDeleteOpen}
        busy={deleteBusy}
        message={DEV_MSG.SITE_DELETE_CONFIRM}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
