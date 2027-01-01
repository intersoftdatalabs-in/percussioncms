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

import React, { useEffect, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { extractRestErrorMessage, isApiError } from "../api/client";
import {
  DEFAULT_EXTENSION_HANDLER,
  EXTENSION_DESIGN_GAPS,
  JAVASCRIPT_EXTENSION_HANDLER,
  USER_EXTENSION_CONTEXT,
  createExtension,
  deleteExtension,
  extensionClassName,
  extensionScriptBody,
  extensionStringListFingerprint,
  formatExtensionInterfaces,
  getExtensionDetail,
  hasJexlExtensionInterface,
  isExtensionWriteReady,
  isImmutableExtension,
  isJavaScriptExtensionHandler,
  isValidExtensionName,
  isValidExtensionReference,
  isValidExtensionResourceUrl,
  normalizeExtensionName,
  normalizeExtensionStringList,
  parseExtensionInterfaces,
  saveExtension,
  type ExtensionWriteBody,
} from "../api/developer/extensionsApi";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import {
  emptyMethod,
  emptyMethodParam,
  methodsFingerprint,
  methodsToRows,
  rowsToMethods,
} from "../api/developer/extensionMethods";
import {
  emptyRuntimeParam,
  rowsToRuntimeParams,
  runtimeParamsFingerprint,
  runtimeParamsToRows,
} from "../api/developer/extensionRuntimeParams";
import {
  initParamsFingerprint,
  initParamsToRows,
  mergeInitParametersForWrite,
  type InitParamRow,
} from "../api/developer/extensionInitParams";
import {
  isValidExtensionCategory,
  normalizeExtensionCategory,
} from "../api/developer/extensionCategories";
import { ExtensionInitParamDialog } from "./ExtensionInitParamDialog";
import type {
  ExtensionDef,
  ExtensionMethodDef,
  ExtensionMethodParam,
} from "../api/developer/types";
import {
  catalogColors,
  errorAlert,
  metaGrid,
  monoCell,
} from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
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

const EX_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.EX_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.EX_WIZ_STEP_DETAILS },
];

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  marginBottom: "12px",
};

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

/** Select value for a handler that is neither Java nor JavaScript. */
const HANDLER_CUSTOM_VALUE = "custom";

/** Read-only JEXL Extension badge (#9806); mirrors the catalog flag chip. */
const jexlBadgeStyle: React.CSSProperties = {
  display: "inline-block",
  padding: "2px 8px",
  borderRadius: "10px",
  border: `1px solid ${catalogColors.muted}`,
  color: catalogColors.muted,
  fontSize: "0.78rem",
  fontWeight: 600,
};

/**
 * True when the stored handler name selects neither built-in editor
 * (Java class-name input, JavaScript script-body editor).
 */
function isCustomHandlerName(name: string | undefined | null): boolean {
  const h = (name || "").trim().toLowerCase();
  return (
    h !== "" &&
    h !== DEFAULT_EXTENSION_HANDLER.toLowerCase() &&
    h !== JAVASCRIPT_EXTENSION_HANDLER.toLowerCase()
  );
}

/** Editable string-list section (add/remove rows) for extension resource fields (#9408). */
function ExtensionStringListSection({
  sectionTestId,
  rowTestIdPrefix,
  inputTestIdPrefix,
  removeTestIdPrefix,
  addTestId,
  errorTestId,
  title,
  hint,
  addLabel,
  removeLabel,
  errorMessage,
  values,
  readOnly,
  isValid,
  onChange,
}: {
  sectionTestId: string;
  rowTestIdPrefix: string;
  inputTestIdPrefix: string;
  removeTestIdPrefix: string;
  addTestId: string;
  errorTestId: string;
  title: string;
  hint: string;
  addLabel: string;
  removeLabel: string;
  errorMessage: string;
  values: string[];
  readOnly: boolean;
  isValid: (value: string) => boolean;
  onChange: (next: string[]) => void;
}): React.ReactElement {
  const hasInvalid = values.some((v) => v.trim().length > 0 && !isValid(v));
  return (
    <section data-testid={sectionTestId} style={{ marginBottom: "16px" }}>
      <h3 style={{ fontSize: "1rem" }}>{title}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>{hint}</p>
      {values.map((value, i) => {
        const invalid = value.trim().length > 0 && !isValid(value);
        return (
          <div
            key={`${rowTestIdPrefix}-${i}`}
            data-testid={`${rowTestIdPrefix}-${i}`}
            style={{ display: "flex", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}
          >
            <input
              data-testid={`${inputTestIdPrefix}-${i}`}
              aria-label={title}
              aria-invalid={invalid || undefined}
              style={{ ...inputStyle, fontFamily: "monospace", flex: "1 1 16rem" }}
              value={value}
              disabled={readOnly}
              onChange={(e) =>
                onChange(values.map((v, j) => (j === i ? e.target.value : v)))
              }
              autoComplete="off"
            />
            <button
              type="button"
              data-testid={`${removeTestIdPrefix}-${i}`}
              disabled={readOnly}
              onClick={() => onChange(values.filter((_, j) => j !== i))}
              style={{
                padding: "8px",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                background: "transparent",
                cursor: readOnly ? "not-allowed" : "pointer",
              }}
            >
              {removeLabel}
            </button>
          </div>
        );
      })}
      <button
        type="button"
        data-testid={addTestId}
        disabled={readOnly}
        onClick={() => onChange([...values, ""])}
        style={{
          padding: "8px 16px",
          background: readOnly ? catalogColors.disabled : catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: readOnly ? "not-allowed" : "pointer",
        }}
      >
        {addLabel}
      </button>
      {hasInvalid ? (
        <div
          role="alert"
          data-testid={errorTestId}
          style={{ color: catalogColors.error, marginTop: "4px" }}
        >
          {errorMessage}
        </div>
      ) : null}
    </section>
  );
}

export function ExtensionDetailPanel({
  idOrName,
  onBack,
  onSaved,
  onDeleted,
  categorySuggestions = [],
}: {
  /** null = create mode */
  idOrName: string | null;
  onBack: () => void;
  onSaved?: (detail: ExtensionDef) => void;
  onDeleted?: () => void;
  /** Existing catalog categories offered as create-mode datalist suggestions (SY-01). */
  categorySuggestions?: string[];
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  const [createStep, setCreateStep] = useState(0);
  const [activeTab, setActiveTab] = useState<string>("general");
  useDeveloperDetailActive(true);
  const [detail, setDetail] = useState<ExtensionDef | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [handlerName, setHandlerName] = useState(DEFAULT_EXTENSION_HANDLER);
  const [customHandler, setCustomHandler] = useState(false);
  const [interfacesText, setInterfacesText] = useState("");
  const [className, setClassName] = useState("");
  const [scriptBody, setScriptBody] = useState("");
  const [methodRows, setMethodRows] = useState<ExtensionMethodDef[]>([]);
  const [paramRows, setParamRows] = useState<ExtensionMethodParam[]>([]);
  const [initRows, setInitRows] = useState<InitParamRow[]>([]);
  const [initDialogOpen, setInitDialogOpen] = useState(false);
  const [deprecated, setDeprecated] = useState(false);
  // #9408 parity fields: restore-on-error checkbox and the three editable string lists.
  const [restoreOnError, setRestoreOnError] = useState(false);
  const [resourceLocationRows, setResourceLocationRows] = useState<string[]>([]);
  const [suppliedResourceRows, setSuppliedResourceRows] = useState<string[]>([]);
  const [requiredApplicationRows, setRequiredApplicationRows] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(idOrName != null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const inflight = useRef(false);

  useEffect(() => {
    setActiveTab("general");
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    if (idOrName == null) {
      setCategory("");
      return;
    }
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setLoading(true);
    getExtensionDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setName(d.extensionName || idOrName);
        setCategory(normalizeExtensionCategory(d.category));
        setHandlerName(d.handlerName || DEFAULT_EXTENSION_HANDLER);
        setCustomHandler(isCustomHandlerName(d.handlerName));
        setInterfacesText(formatExtensionInterfaces(d.supportedInterfaces));
        setClassName(extensionClassName(d.initParameters));
        setScriptBody(extensionScriptBody(d.initParameters));
        setMethodRows(methodsToRows(d.methods));
        setParamRows(runtimeParamsToRows(d.runtimeParameters));
        setInitRows(initParamsToRows(d.initParameters));
        setDeprecated(Boolean(d.deprecated));
        setRestoreOnError(Boolean(d.restoreRequestParamsOnError));
        setResourceLocationRows(normalizeExtensionStringList(d.resourceLocations));
        setSuppliedResourceRows(normalizeExtensionStringList(d.suppliedResources));
        setRequiredApplicationRows(normalizeExtensionStringList(d.requiredApplications));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.EX_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const immutable = !isNew && isImmutableExtension(detail);
  const readOnly = immutable || busy || (!isNew && !heldLock);
  const interfaces = parseExtensionInterfaces(interfacesText);
  // #9806: jexlExtension is read-only and derived from supportedInterfaces
  // (IPSJexlExpression). The loaded value prefers the server flag (falling
  // back to deriving from the loaded interfaces); the live value previews
  // the flag from the editor textarea while editing/creating.
  const liveJexlExtension = hasJexlExtensionInterface(interfaces);
  const loadedJexlExtension =
    detail != null &&
    (Boolean(detail.jexlExtension) || hasJexlExtensionInterface(detail.supportedInterfaces));
  const loadedName = normalizeExtensionName(detail?.extensionName || idOrName || "");
  const categoryValid = isValidExtensionCategory(category);
  const loadedHandler = detail?.handlerName || DEFAULT_EXTENSION_HANDLER;
  const loadedInterfaces = formatExtensionInterfaces(detail?.supportedInterfaces);
  const loadedClassName = extensionClassName(detail?.initParameters);
  const loadedScriptBody = extensionScriptBody(detail?.initParameters);
  const loadedDeprecated = Boolean(detail?.deprecated);
  const loadedRestoreOnError = Boolean(detail?.restoreRequestParamsOnError);
  const loadedResourceLocationsFp = extensionStringListFingerprint(detail?.resourceLocations);
  const loadedSuppliedResourcesFp = extensionStringListFingerprint(detail?.suppliedResources);
  const loadedRequiredApplicationsFp = extensionStringListFingerprint(
    detail?.requiredApplications,
  );
  const resourceLocations = normalizeExtensionStringList(resourceLocationRows);
  const suppliedResources = normalizeExtensionStringList(suppliedResourceRows);
  const requiredApplications = normalizeExtensionStringList(requiredApplicationRows);
  const resourceLocationsFp = extensionStringListFingerprint(resourceLocations);
  const suppliedResourcesFp = extensionStringListFingerprint(suppliedResources);
  const requiredApplicationsFp = extensionStringListFingerprint(requiredApplications);
  const resourceLocationsDirty = resourceLocationsFp !== loadedResourceLocationsFp;
  const suppliedResourcesDirty = suppliedResourcesFp !== loadedSuppliedResourcesFp;
  const requiredApplicationsDirty = requiredApplicationsFp !== loadedRequiredApplicationsFp;
  const resourceLocationsInvalid =
    resourceLocationsDirty &&
    resourceLocations.some((value) => !isValidExtensionResourceUrl(value));
  const suppliedResourcesInvalid =
    suppliedResourcesDirty &&
    suppliedResources.some((value) => !isValidExtensionResourceUrl(value));
  const requiredApplicationsInvalid =
    requiredApplicationsDirty &&
    requiredApplications.some((value) => !isValidExtensionReference(value));
  const listsInvalid =
    resourceLocationsInvalid || suppliedResourcesInvalid || requiredApplicationsInvalid;
  const loadedMethodsFp = methodsFingerprint(methodsToRows(detail?.methods));
  const loadedParamsFp = runtimeParamsFingerprint(
    runtimeParamsToRows(detail?.runtimeParameters),
  );
  const loadedInitFp = initParamsFingerprint(initParamsToRows(detail?.initParameters));
  // Handler selector value. Custom mode is tracked in state (not derived
  // from the name) so typing a custom name that starts with "Java" cannot
  // unmount the text field mid-keystroke.
  const handlerChoice = customHandler
    ? HANDLER_CUSTOM_VALUE
    : isJavaScriptExtensionHandler(handlerName)
      ? JAVASCRIPT_EXTENSION_HANDLER
      : DEFAULT_EXTENSION_HANDLER;
  const showScriptBody = isJavaScriptExtensionHandler(handlerName);
  // A selected-but-unnamed custom handler must not silently fall back to Java.
  const customHandlerBlank = customHandler && !handlerName.trim();
  // Compare normalized forms so server trim / Jackson map round-trips do not mark dirty on load.
  const dirty =
    isNew ||
    normalizeExtensionName(name) !== loadedName ||
    handlerName.trim() !== loadedHandler.trim() ||
    formatExtensionInterfaces(interfaces) !== loadedInterfaces ||
    className.trim() !== loadedClassName.trim() ||
    scriptBody !== loadedScriptBody ||
    deprecated !== loadedDeprecated ||
    restoreOnError !== loadedRestoreOnError ||
    resourceLocationsDirty ||
    suppliedResourcesDirty ||
    requiredApplicationsDirty ||
    methodsFingerprint(methodRows) !== loadedMethodsFp ||
    runtimeParamsFingerprint(paramRows) !== loadedParamsFp ||
    initParamsFingerprint(initRows) !== loadedInitFp;
  const canSave =
    !busy &&
    dirty &&
    !listsInvalid &&
    categoryValid &&
    !customHandlerBlank &&
    (isNew || heldLock) &&
    isExtensionWriteReady({
      isNew,
      name,
      interfaces,
      className,
      scriptBody,
      handlerName,
      immutable,
    });
  // Step-0 Continue gate mirrors the identity half of canSave: name
  // readiness (plus a named custom handler when custom mode is active).
  // Interfaces/class name stay on step 1 where the save button
  // enforces full readiness.
  const canAdvanceCreate =
    !busy && isValidExtensionName(name) && !customHandlerBlank;
  const writeKey = idOrName || createdKey || normalizeExtensionName(name);
  const canDelete = !isNew && Boolean(writeKey) && !immutable && !busy;

  function updateMethodRow(index: number, patch: Partial<ExtensionMethodDef>): void {
    setMethodRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function removeMethodRow(index: number): void {
    setMethodRows((rows) => rows.filter((_, i) => i !== index));
  }

  function addMethodParam(methodIndex: number): void {
    setMethodRows((rows) =>
      rows.map((row, i) =>
        i === methodIndex
          ? { ...row, parameters: [...(row.parameters ?? []), emptyMethodParam()] }
          : row,
      ),
    );
  }

  function updateMethodParam(
    methodIndex: number,
    paramIndex: number,
    patch: Partial<NonNullable<ExtensionMethodDef["parameters"]>[number]>,
  ): void {
    setMethodRows((rows) =>
      rows.map((row, i) => {
        if (i !== methodIndex) return row;
        const parameters = (row.parameters ?? []).map((p, j) =>
          j === paramIndex ? { ...p, ...patch } : p,
        );
        return { ...row, parameters };
      }),
    );
  }

  function removeMethodParam(methodIndex: number, paramIndex: number): void {
    setMethodRows((rows) =>
      rows.map((row, i) =>
        i === methodIndex
          ? { ...row, parameters: (row.parameters ?? []).filter((_, j) => j !== paramIndex) }
          : row,
      ),
    );
  }

  function updateRuntimeParam(index: number, patch: Partial<ExtensionMethodParam>): void {
    setParamRows((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function removeRuntimeParam(index: number): void {
    setParamRows((rows) => rows.filter((_, i) => i !== index));
  }

  /**
   * PUT writes initParameters from the dialog plus the handler-owned field
   * (className for Java, scriptBody for JavaScript). The hidden field is
   * cleared so switching handlers cannot leak a stale value into the payload.
   * Removed extra keys are sent as null so REST mergeInitParams deletes them.
   */
  function writeBody(): ExtensionWriteBody {
    const initParameters = mergeInitParametersForWrite({
      previous: detail?.initParameters,
      className: showScriptBody ? "" : className,
      scriptBody: showScriptBody ? scriptBody : "",
      rows: initRows,
    });
    const body: ExtensionWriteBody = {
      extensionName: isNew
        ? normalizeExtensionName(name)
        : detail?.extensionName || normalizeExtensionName(name),
      handlerName: isNew ? handlerName.trim() || DEFAULT_EXTENSION_HANDLER : detail?.handlerName,
      context: isNew ? USER_EXTENSION_CONTEXT : detail?.context,
      category: isNew ? normalizeExtensionCategory(category) : detail?.category,
      supportedInterfaces: interfaces,
      initParameters,
      deprecated,
      restoreRequestParamsOnError: restoreOnError,
      resourceLocations,
      suppliedResources,
      requiredApplications,
      version: detail?.version,
      runtimeParameters: rowsToRuntimeParams(paramRows),
      methods: rowsToMethods(methodRows),
    };
    return body;
  }

  function saveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) {
      const fromBody = extractRestErrorMessage(err.body);
      if (fromBody) return fromBody;
      return isNew ? DEV_MSG.EX_DUPLICATE : DEV_MSG.EX_SYSTEM;
    }
    if (isApiError(err) && err.status === 400) {
      const bodyText = JSON.stringify((err as { body?: unknown }).body ?? "");
      if (bodyText.includes("resourceLocations") || bodyText.includes("suppliedResources")) {
        return DEV_MSG.EX_RESOURCE_URL_INVALID;
      }
      if (bodyText.includes("requiredApplications")) {
        return DEV_MSG.EX_REQUIRED_APP_INVALID;
      }
      if (isNew) {
        const fromBody = extractRestErrorMessage(err.body);
        return fromBody || DEV_MSG.EX_INVALID_NAME;
      }
      const fromBody = extractRestErrorMessage(err.body);
      return fromBody || DEV_MSG.EX_SAVE_ERROR;
    }
    if (isApiError(err) && err.status === 403) return DEV_MSG.EX_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.EX_NOT_FOUND;
    return DEV_MSG.EX_SAVE_ERROR;
  }

  function handleEdit(): void {
    if (isNew || immutable || detail == null || busy || inflight.current) return;
    setError(null);
    setNotice(null);
    setLockConflict(null);
    setHeldLock(true);
    setLockInfo((prev) => ({
      locker: (bootstrap.userName || "").trim() || null,
      lockAcquiredTime: new Date().toISOString(),
      lastSaveTime: prev?.lastSaveTime ?? null,
    }));
  }

  function handleCancelEdit(): void {
    if (isNew || busy || inflight.current) return;
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    if (detail) {
      setName(detail.extensionName || idOrName || "");
      setCategory(normalizeExtensionCategory(detail.category));
      setHandlerName(detail.handlerName || DEFAULT_EXTENSION_HANDLER);
      setCustomHandler(isCustomHandlerName(detail.handlerName));
      setInterfacesText(formatExtensionInterfaces(detail.supportedInterfaces));
      setClassName(extensionClassName(detail.initParameters));
      setScriptBody(extensionScriptBody(detail.initParameters));
      setMethodRows(methodsToRows(detail.methods));
      setParamRows(runtimeParamsToRows(detail.runtimeParameters));
      setInitRows(initParamsToRows(detail.initParameters));
      setDeprecated(Boolean(detail.deprecated));
      setRestoreOnError(Boolean(detail.restoreRequestParamsOnError));
      setResourceLocationRows(normalizeExtensionStringList(detail.resourceLocations));
      setSuppliedResourceRows(normalizeExtensionStringList(detail.suppliedResources));
      setRequiredApplicationRows(normalizeExtensionStringList(detail.requiredApplications));
    }
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
  }

  async function handleSave(): Promise<void> {
    if (!canSave || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const wasNew = isNew;
      const saved =
        isNew || !writeKey
          ? await createExtension(writeBody())
          : await saveExtension(writeKey, writeBody());
      setDetail(saved);
      const persistedName = (saved.extensionName || saved.fqn || "").trim();
      if (!persistedName) {
        setError(DEV_MSG.EX_MISSING_PERSISTED_NAME);
        return;
      }
      if (isNew) {
        setCreatedKey(saved.fqn || persistedName);
      }
      setName(saved.extensionName || normalizeExtensionName(name));
      setCategory(normalizeExtensionCategory(saved.category));
      setHandlerName(saved.handlerName || DEFAULT_EXTENSION_HANDLER);
      setCustomHandler(isCustomHandlerName(saved.handlerName));
      setInterfacesText(formatExtensionInterfaces(saved.supportedInterfaces));
      setClassName(extensionClassName(saved.initParameters));
      setScriptBody(extensionScriptBody(saved.initParameters));
      setMethodRows(methodsToRows(saved.methods));
      setParamRows(runtimeParamsToRows(saved.runtimeParameters));
      setInitRows(initParamsToRows(saved.initParameters));
      setDeprecated(Boolean(saved.deprecated));
      setRestoreOnError(Boolean(saved.restoreRequestParamsOnError));
      setResourceLocationRows(normalizeExtensionStringList(saved.resourceLocations));
      setSuppliedResourceRows(normalizeExtensionStringList(saved.suppliedResources));
      setRequiredApplicationRows(normalizeExtensionStringList(saved.requiredApplications));
      if (wasNew) {
        setNotice(DEV_MSG.EX_SAVED);
      } else {
        const savedAt = new Date().toISOString();
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
      }
      onSaved?.(saved);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        if (!isNew) {
          setHeldLock(false);
          setLockInfo(null);
          setLockConflict({ locker: extractLockLocker(err) });
        }
        setError(saveFallback(err));
      } else {
        setError(panelErrMsg(err, saveFallback(err)));
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (!canDelete || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  async function handleDelete(): Promise<void> {
    // Create mode never shows delete chrome; guard so a future refactor cannot
    // delete while selected.idOrName === "new" / idOrName is null.
    if (isNew || !canDelete || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteExtension(writeKey);
      onDeleted?.();
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 403
          ? DEV_MSG.EX_FORBIDDEN
          : isApiError(err) && err.status === 404
            ? DEV_MSG.EX_NOT_FOUND
            : isApiError(err) && err.status === 409
              ? DEV_MSG.EX_SYSTEM
              : DEV_MSG.EX_DELETE_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const title = isNew
    ? DEV_MSG.EX_NEW
    : detail?.extensionName || idOrName || DEV_MSG.EX_EDIT;

  const gapList =
    detail != null && detail.designGaps && detail.designGaps.length > 0
      ? detail.designGaps
      : [...EXTENSION_DESIGN_GAPS];

  const jexlMetadataBadge = loadedJexlExtension ? (
    <span
      data-testid="developer-ex-jexl-metadata-badge"
      data-jexl-extension="true"
      style={jexlBadgeStyle}
    >
      {DEV_MSG.EX_JEXL_EXTENSION}
    </span>
  ) : null;
  const jexlLivePreview = liveJexlExtension ? (
    <span style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
      <span data-testid="developer-ex-jexl-badge" data-jexl-extension="true" style={jexlBadgeStyle}>
        {DEV_MSG.EX_JEXL_EXTENSION}
      </span>
      <span
        data-testid="developer-ex-jexl-hint"
        style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
      >
        {DEV_MSG.EX_JEXL_HINT}
      </span>
    </span>
  ) : null;

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks flat below, so panel testids never change between modes.
  const exHeader = (
    <header style={{ marginBottom: "16px" }}>
      <h2 style={{ margin: "0 0 4px" }} data-testid="developer-ex-detail-title">
        {title}
      </h2>
      {immutable ? (
        <p
          data-testid="developer-ex-immutable-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {DEV_MSG.EX_IMMUTABLE_HINT}
        </p>
      ) : null}
      {!isNew && detail ? (
        <dl style={metaGrid}>
          <dt>{DEV_MSG.EX_COL_FQN}</dt>
          <dd style={{ margin: 0, ...monoCell }}>{detail.fqn || "—"}</dd>
          <dt>{DEV_MSG.EX_COL_CONTEXT}</dt>
          <dd style={{ margin: 0, ...monoCell }}>{detail.context || "—"}</dd>
          <dt>{DEV_MSG.EX_COL_VERSION}</dt>
          <dd style={{ margin: 0 }}>
            {detail.version != null ? String(detail.version) : "—"}
          </dd>
          <dt>{DEV_MSG.EX_JEXL_EXTENSION}</dt>
          <dd style={{ margin: 0 }}>
            {loadedJexlExtension ? DEV_MSG.EX_JEXL_EXTENSION : "—"}
          </dd>
        </dl>
      ) : null}
    </header>
  );
  const identityFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="ex-name">{DEV_MSG.EX_FORM_NAME}</label>
        <input
          id="ex-name"
          data-testid="developer-ex-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={!isNew || readOnly}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        {!isNew ? (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.EX_NAME_READONLY}
          </span>
        ) : (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.EX_NAME_HINT}
          </span>
        )}
      </div>

      <div style={fieldStyle}>
        <label htmlFor="ex-handler">{DEV_MSG.EX_FORM_HANDLER}</label>
        <select
          id="ex-handler"
          data-testid="developer-ex-handler"
          style={inputStyle}
          value={handlerChoice}
          disabled={!isNew || readOnly}
          onChange={(e) => {
            const next = e.target.value;
            if (next === HANDLER_CUSTOM_VALUE) {
              setCustomHandler(true);
              setHandlerName("");
            } else {
              setCustomHandler(false);
              setHandlerName(next);
            }
          }}
        >
          <option value={DEFAULT_EXTENSION_HANDLER}>{DEFAULT_EXTENSION_HANDLER}</option>
          <option value={JAVASCRIPT_EXTENSION_HANDLER}>{JAVASCRIPT_EXTENSION_HANDLER}</option>
          <option value={HANDLER_CUSTOM_VALUE}>{DEV_MSG.EX_HANDLER_CUSTOM}</option>
        </select>
        {handlerChoice === HANDLER_CUSTOM_VALUE ? (
          <input
            id="ex-handler-custom"
            data-testid="developer-ex-handler-custom"
            aria-label={DEV_MSG.EX_FORM_HANDLER_CUSTOM}
            style={{ ...inputStyle, fontFamily: "monospace" }}
            value={handlerName}
            disabled={!isNew || readOnly}
            onChange={(e) => setHandlerName(e.target.value)}
            autoComplete="off"
          />
        ) : null}
        <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
          {DEV_MSG.EX_HANDLER_HINT}
        </span>
      </div>
    </>
  );
  const detailsFields = (
    <>
      {isNew ? (
        <div style={fieldStyle}>
          <label htmlFor="ex-category">{DEV_MSG.EX_COL_CATEGORY}</label>
          <input
            id="ex-category"
            data-testid="developer-ex-category"
            list="developer-ex-category-options"
            style={{ ...inputStyle, fontFamily: "monospace" }}
            value={category}
            disabled={readOnly}
            onChange={(e) => setCategory(e.target.value)}
            autoComplete="off"
            aria-invalid={!categoryValid || undefined}
            aria-describedby={
              !categoryValid ? "ex-category-error ex-category-hint" : "ex-category-hint"
            }
          />
          <datalist id="developer-ex-category-options" data-testid="developer-ex-category-options">
            {categorySuggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {!categoryValid ? (
            <span
              id="ex-category-error"
              role="alert"
              data-testid="developer-ex-category-invalid"
              style={{ color: catalogColors.error, fontSize: "0.85rem" }}
            >
              {DEV_MSG.EX_CAT_INVALID}
            </span>
          ) : null}
          <span
            id="ex-category-hint"
            style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
          >
            {DEV_MSG.EX_CATEGORY_HINT}
          </span>
        </div>
      ) : null}
      <div style={fieldStyle}>
        <label htmlFor="ex-ifaces">{DEV_MSG.EX_FORM_IFACES}</label>
        <textarea
          id="ex-ifaces"
          data-testid="developer-ex-interfaces"
          style={{ ...inputStyle, fontFamily: "monospace", minHeight: "72px" }}
          value={interfacesText}
          disabled={readOnly}
          onChange={(e) => setInterfacesText(e.target.value)}
        />
        <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
          {DEV_MSG.EX_IFACES_HINT}
        </span>
        {jexlLivePreview}
      </div>

      {showScriptBody ? (
        <div style={fieldStyle}>
          <label htmlFor="ex-scriptbody">{DEV_MSG.EX_FORM_SCRIPTBODY}</label>
          <textarea
            id="ex-scriptbody"
            data-testid="developer-ex-scriptbody"
            style={{ ...inputStyle, fontFamily: "monospace", minHeight: "160px" }}
            value={scriptBody}
            disabled={readOnly}
            onChange={(e) => setScriptBody(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.EX_SCRIPTBODY_HINT}
          </span>
        </div>
      ) : (
        <div style={fieldStyle}>
          <label htmlFor="ex-classname">{DEV_MSG.EX_FORM_CLASSNAME}</label>
          <input
            id="ex-classname"
            data-testid="developer-ex-classname"
            style={{ ...inputStyle, fontFamily: "monospace" }}
            value={className}
            disabled={readOnly}
            onChange={(e) => setClassName(e.target.value)}
            autoComplete="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.EX_CLASSNAME_HINT}
          </span>
        </div>
      )}

      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="ex-deprecated"
          data-testid="developer-ex-deprecated"
          type="checkbox"
          checked={deprecated}
          disabled={readOnly}
          onChange={(e) => setDeprecated(e.target.checked)}
        />
        <label htmlFor="ex-deprecated">{DEV_MSG.EX_FORM_DEPRECATED}</label>
      </div>

      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="ex-restore-on-error"
          data-testid="developer-ex-restore-on-error"
          type="checkbox"
          checked={restoreOnError}
          disabled={readOnly}
          onChange={(e) => setRestoreOnError(e.target.checked)}
        />
        <label htmlFor="ex-restore-on-error">{DEV_MSG.EX_FORM_RESTORE_PARAMS}</label>
      </div>

      <ExtensionStringListSection
        sectionTestId="developer-ex-resource-locations"
        rowTestIdPrefix="developer-ex-resourceloc-row"
        inputTestIdPrefix="developer-ex-resourceloc-input"
        removeTestIdPrefix="developer-ex-resourceloc-remove"
        addTestId="developer-ex-resourceloc-add"
        errorTestId="developer-ex-resourceloc-error"
        title={DEV_MSG.EX_RESOURCE_LOCATIONS}
        hint={DEV_MSG.EX_RESOURCE_LOCATIONS_HINT}
        addLabel={DEV_MSG.EX_RESOURCE_LOCATIONS_ADD}
        removeLabel={DEV_MSG.EX_LIST_ENTRY_REMOVE}
        errorMessage={DEV_MSG.EX_RESOURCE_URL_INVALID}
        values={resourceLocationRows}
        readOnly={readOnly}
        isValid={isValidExtensionResourceUrl}
        onChange={setResourceLocationRows}
      />

      <ExtensionStringListSection
        sectionTestId="developer-ex-supplied-resources"
        rowTestIdPrefix="developer-ex-supplied-row"
        inputTestIdPrefix="developer-ex-supplied-input"
        removeTestIdPrefix="developer-ex-supplied-remove"
        addTestId="developer-ex-supplied-add"
        errorTestId="developer-ex-supplied-error"
        title={DEV_MSG.EX_SUPPLIED_RESOURCES}
        hint={DEV_MSG.EX_SUPPLIED_RESOURCES_HINT}
        addLabel={DEV_MSG.EX_SUPPLIED_RESOURCES_ADD}
        removeLabel={DEV_MSG.EX_LIST_ENTRY_REMOVE}
        errorMessage={DEV_MSG.EX_RESOURCE_URL_INVALID}
        values={suppliedResourceRows}
        readOnly={readOnly}
        isValid={isValidExtensionResourceUrl}
        onChange={setSuppliedResourceRows}
      />

      <ExtensionStringListSection
        sectionTestId="developer-ex-required-applications"
        rowTestIdPrefix="developer-ex-reqapp-row"
        inputTestIdPrefix="developer-ex-reqapp-input"
        removeTestIdPrefix="developer-ex-reqapp-remove"
        addTestId="developer-ex-reqapp-add"
        errorTestId="developer-ex-reqapp-error"
        title={DEV_MSG.EX_REQUIRED_APPLICATIONS}
        hint={DEV_MSG.EX_REQUIRED_APPLICATIONS_HINT}
        addLabel={DEV_MSG.EX_REQUIRED_APPLICATIONS_ADD}
        removeLabel={DEV_MSG.EX_LIST_ENTRY_REMOVE}
        errorMessage={DEV_MSG.EX_REQUIRED_APP_INVALID}
        values={requiredApplicationRows}
        readOnly={readOnly}
        isValid={isValidExtensionReference}
        onChange={setRequiredApplicationRows}
      />
    </>
  );
  const saveRow = (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
      <button
        type="button"
        data-testid="developer-ex-save"
        aria-label={DEV_MSG.EX_SAVE}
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
        {DEV_MSG.EX_SAVE}
      </button>
      <button
        type="button"
        data-testid="developer-ex-cancel"
        disabled={busy}
        onClick={onBack}
        style={{
          padding: "8px 16px",
          background: "transparent",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          cursor: "pointer",
        }}
      >
        {DEV_MSG.EX_CANCEL}
      </button>
      {!isNew && writeKey ? (
        <button
          type="button"
          data-testid="developer-ex-delete"
          aria-label={DEV_MSG.EX_DELETE}
          disabled={!canDelete}
          onClick={requestDelete}
          style={{
            padding: "8px 16px",
            background: canDelete ? "#c53030" : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: canDelete ? "pointer" : "not-allowed",
            marginLeft: "auto",
          }}
        >
          {DEV_MSG.EX_DELETE}
        </button>
      ) : null}
    </div>
  );
  const methodsSection = (
    <section data-testid="developer-ex-methods" style={{ marginBottom: "16px" }}>
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.EX_METHODS}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
        {DEV_MSG.EX_METHOD_HINT}
      </p>
      {methodRows.length === 0 ? (
        <p style={{ color: catalogColors.empty }} data-testid="developer-ex-methods-empty">
          {DEV_MSG.EX_METHOD_EMPTY}
        </p>
      ) : (
        methodRows.map((row, i) => (
          <div
            key={`method-${i}`}
            data-testid={`developer-ex-method-row-${i}`}
            style={{
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              padding: "12px",
              marginBottom: "8px",
            }}
          >
            <div style={fieldStyle}>
              <label htmlFor={`ex-method-name-${i}`}>{DEV_MSG.EX_METHOD_NAME}</label>
              <input
                id={`ex-method-name-${i}`}
                data-testid={`developer-ex-method-name-${i}`}
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={row.name ?? ""}
                disabled={readOnly}
                onChange={(e) => updateMethodRow(i, { name: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`ex-method-return-${i}`}>{DEV_MSG.EX_METHOD_RETURN}</label>
              <input
                id={`ex-method-return-${i}`}
                data-testid={`developer-ex-method-return-${i}`}
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={row.returnType ?? ""}
                disabled={readOnly}
                onChange={(e) => updateMethodRow(i, { returnType: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div style={fieldStyle}>
              <label htmlFor={`ex-method-desc-${i}`}>{DEV_MSG.EX_METHOD_DESC}</label>
              <input
                id={`ex-method-desc-${i}`}
                data-testid={`developer-ex-method-desc-${i}`}
                style={inputStyle}
                value={row.description ?? ""}
                disabled={readOnly}
                onChange={(e) => updateMethodRow(i, { description: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div style={{ marginBottom: "8px" }}>
              <div style={{ fontSize: "0.85rem", marginBottom: "4px" }}>
                {DEV_MSG.EX_METHOD_PARAMS}
              </div>
              {(row.parameters ?? []).map((p, j) => (
                <div
                  key={`param-${i}-${j}`}
                  style={{ display: "flex", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}
                >
                  <input
                    data-testid={`developer-ex-method-param-name-${i}-${j}`}
                    aria-label={DEV_MSG.EX_COL_PARAM}
                    style={{ ...inputStyle, fontFamily: "monospace", flex: "1 1 8rem" }}
                    value={p.name ?? ""}
                    disabled={readOnly}
                    onChange={(e) => updateMethodParam(i, j, { name: e.target.value })}
                    autoComplete="off"
                  />
                  <input
                    data-testid={`developer-ex-method-param-type-${i}-${j}`}
                    aria-label={DEV_MSG.EX_COL_TYPE}
                    style={{ ...inputStyle, fontFamily: "monospace", flex: "1 1 8rem" }}
                    value={p.dataType ?? ""}
                    disabled={readOnly}
                    onChange={(e) => updateMethodParam(i, j, { dataType: e.target.value })}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    data-testid={`developer-ex-method-param-remove-${i}-${j}`}
                    disabled={readOnly}
                    onClick={() => removeMethodParam(i, j)}
                    style={{
                      padding: "8px",
                      border: `1px solid ${catalogColors.softBorder}`,
                      borderRadius: "4px",
                      background: "transparent",
                      cursor: readOnly ? "not-allowed" : "pointer",
                    }}
                  >
                    {DEV_MSG.EX_METHOD_PARAM_REMOVE}
                  </button>
                </div>
              ))}
              <button
                type="button"
                data-testid={`developer-ex-method-param-add-${i}`}
                disabled={readOnly}
                onClick={() => addMethodParam(i)}
                style={{
                  padding: "6px 12px",
                  border: `1px solid ${catalogColors.softBorder}`,
                  borderRadius: "4px",
                  background: "transparent",
                  cursor: readOnly ? "not-allowed" : "pointer",
                }}
              >
                {DEV_MSG.EX_METHOD_PARAM_ADD}
              </button>
            </div>
            <button
              type="button"
              data-testid={`developer-ex-method-remove-${i}`}
              disabled={readOnly}
              onClick={() => removeMethodRow(i)}
              style={{
                padding: "6px 12px",
                background: readOnly ? catalogColors.disabled : "#c53030",
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: readOnly ? "not-allowed" : "pointer",
              }}
            >
              {DEV_MSG.EX_METHOD_REMOVE}
            </button>
          </div>
        ))
      )}
      <button
        type="button"
        data-testid="developer-ex-method-add"
        disabled={readOnly}
        onClick={() => setMethodRows((rows) => [...rows, emptyMethod()])}
        style={{
          padding: "8px 16px",
          background: readOnly ? catalogColors.disabled : catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: readOnly ? "not-allowed" : "pointer",
        }}
      >
        {DEV_MSG.EX_METHOD_ADD}
      </button>
    </section>
  );

  const paramsSections = (
    <>
    <section data-testid="developer-ex-init" style={{ marginBottom: "16px" }}>
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.EX_INIT_SECTION}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
        {DEV_MSG.EX_INIT_HINT}
      </p>
      {initRows.length === 0 ? (
        <p style={{ color: catalogColors.empty }} data-testid="developer-ex-init-empty">
          {DEV_MSG.EX_INIT_EMPTY}
        </p>
      ) : (
        <ul data-testid="developer-ex-init-summary" style={{ fontFamily: "monospace" }}>
          {initRows.map((row, i) => (
            <li key={`init-sum-${i}`} data-testid={`developer-ex-init-summary-${i}`}>
              {row.key}={row.value}
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        data-testid="developer-ex-init-open"
        disabled={busy}
        onClick={(ev) => {
          captureDialogOpener(ev.currentTarget);
          setInitDialogOpen(true);
        }}
        style={{
          padding: "8px 16px",
          background: catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: "pointer",
        }}
      >
        {DEV_MSG.EX_INIT_OPEN}
      </button>
    </section>

    <section data-testid="developer-ex-params" style={{ marginBottom: "16px" }}>
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.EX_PARAMS}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
        {DEV_MSG.EX_RTPARAM_HINT}
      </p>
      {paramRows.length === 0 ? (
        <p style={{ color: catalogColors.empty }} data-testid="developer-ex-params-empty">
          {DEV_MSG.EX_RTPARAM_EMPTY}
        </p>
      ) : (
        paramRows.map((row, i) => (
          <div
            key={`rtparam-${i}`}
            data-testid={`developer-ex-rtparam-row-${i}`}
            style={{ display: "flex", gap: "8px", marginBottom: "4px", flexWrap: "wrap" }}
          >
            <input
              data-testid={`developer-ex-rtparam-name-${i}`}
              aria-label={DEV_MSG.EX_RTPARAM_NAME}
              style={{ ...inputStyle, fontFamily: "monospace", flex: "1 1 8rem" }}
              value={row.name ?? ""}
              disabled={readOnly}
              onChange={(e) => updateRuntimeParam(i, { name: e.target.value })}
              autoComplete="off"
            />
            <input
              data-testid={`developer-ex-rtparam-type-${i}`}
              aria-label={DEV_MSG.EX_RTPARAM_TYPE}
              style={{ ...inputStyle, fontFamily: "monospace", flex: "1 1 8rem" }}
              value={row.dataType ?? ""}
              disabled={readOnly}
              onChange={(e) => updateRuntimeParam(i, { dataType: e.target.value })}
              autoComplete="off"
            />
            <input
              data-testid={`developer-ex-rtparam-desc-${i}`}
              aria-label={DEV_MSG.EX_RTPARAM_DESC}
              style={{ ...inputStyle, flex: "2 1 12rem" }}
              value={row.description ?? ""}
              disabled={readOnly}
              onChange={(e) => updateRuntimeParam(i, { description: e.target.value })}
              autoComplete="off"
            />
            <button
              type="button"
              data-testid={`developer-ex-rtparam-remove-${i}`}
              disabled={readOnly}
              onClick={() => removeRuntimeParam(i)}
              style={{
                padding: "8px",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                background: "transparent",
                cursor: readOnly ? "not-allowed" : "pointer",
              }}
            >
              {DEV_MSG.EX_RTPARAM_REMOVE}
            </button>
          </div>
        ))
      )}
      <button
        type="button"
        data-testid="developer-ex-rtparam-add"
        disabled={readOnly}
        onClick={() => setParamRows((rows) => [...rows, emptyRuntimeParam()])}
        style={{
          padding: "8px 16px",
          background: readOnly ? catalogColors.disabled : catalogColors.accent,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: readOnly ? "not-allowed" : "pointer",
        }}
      >
        {DEV_MSG.EX_RTPARAM_ADD}
      </button>
    </section>
    </>
  );

  const gapsSection =
    detail && gapList.length > 0 ? (
      <section style={{ marginTop: "16px" }} data-testid="developer-ex-gaps">
        <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.EX_GAPS}</h3>
        <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
          {gapList.map((g, i) => (
            <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
              {formatDesignGap(g)}
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const configSections = (
    <>
      {methodsSection}
      {paramsSections}
      {gapsSection}
    </>
  );

  if (isNew) {
    return (
      <div data-testid="developer-ex-detail">
        {error ? (
          <div role="alert" data-testid="developer-ex-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div data-testid="developer-ex-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div data-testid="developer-ex-detail-loading">{DEV_MSG.EX_DETAIL_LOADING}</div>
        ) : null}

        {!loading ? (
          <DeveloperCreateWizardShell
            testIdPrefix="developer-ex-create"
            title={DEV_MSG.EX_NEW}
            titleTestId="developer-ex-detail-title"
            exitLabel={DEV_MSG.EX_BACK}
            exitTestId="developer-ex-back"
            exitAriaLabel={DEV_MSG.EX_BACK}
            onExit={onBack}
            steps={EX_CREATE_STEPS}
            stepIndex={createStep}
            onStepChange={setCreateStep}
            canAdvance={canAdvanceCreate}
            busy={busy}
          >
            {createStep === 0 ? (
              identityFields
            ) : (
              <>
                {detailsFields}
                {saveRow}
                {configSections}
              </>
            )}
          </DeveloperCreateWizardShell>
        ) : null}
        <CatalogConfirmDialog
          open={confirmOpen}
          busy={busy}
          message={DEV_MSG.EX_DELETE_CONFIRM}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => void handleDelete()}
        />
        <ExtensionInitParamDialog
          open={initDialogOpen}
          readOnly={readOnly}
          rows={initRows}
          onCancel={() => setInitDialogOpen(false)}
          onApply={(rows) => {
            setInitRows(rows);
            setInitDialogOpen(false);
          }}
        />
      </div>
    );
  }

  const tabs: DeveloperObjectTab[] =
    !loading && detail
      ? [
          {
            id: "general",
            label: DEV_MSG.EX_TAB_GENERAL,
            content: (
              <>
                {immutable ? (
                  <p
                    data-testid="developer-ex-immutable-hint"
                    style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  >
                    {DEV_MSG.EX_IMMUTABLE_HINT}
                  </p>
                ) : null}
                <dl style={metaGrid}>
                  <dt>{DEV_MSG.EX_COL_FQN}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.fqn || "—"}</dd>
                  <dt>{DEV_MSG.EX_COL_CONTEXT}</dt>
                  <dd style={{ margin: 0, ...monoCell }}>{detail.context || "—"}</dd>
                  <dt>{DEV_MSG.EX_COL_CATEGORY}</dt>
                  <dd style={{ margin: 0 }} data-testid="developer-ex-category-value">
                    {detail.category || "—"}
                  </dd>
                  <dt>{DEV_MSG.EX_COL_VERSION}</dt>
                  <dd style={{ margin: 0 }}>
                    {detail.version != null ? String(detail.version) : "—"}
                  </dd>
                  <dt>{DEV_MSG.EX_JEXL_EXTENSION}</dt>
                  <dd
                    style={{ margin: 0 }}
                    data-testid="developer-ex-jexl-value"
                    data-jexl-extension={loadedJexlExtension ? "true" : "false"}
                  >
                    {jexlMetadataBadge ?? "—"}
                  </dd>
                </dl>
                {identityFields}
                {detailsFields}
                {gapsSection}
              </>
            ),
          },
          {
            id: "methods",
            label: DEV_MSG.EX_TAB_METHODS,
            count: methodRows.length,
            content: methodsSection,
          },
          {
            id: "params",
            label: DEV_MSG.EX_TAB_PARAMS,
            content: paramsSections,
          },
        ]
      : [];

  const deleteExtra =
    !isNew && !loading && detail != null && writeKey ? (
      <button
        type="button"
        data-testid="developer-ex-delete"
        aria-label={DEV_MSG.EX_DELETE}
        disabled={!canDelete}
        onClick={requestDelete}
        style={{
          padding: "8px 16px",
          background: canDelete ? "#c53030" : catalogColors.disabled,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: canDelete ? "pointer" : "not-allowed",
          marginLeft: "auto",
        }}
      >
        {DEV_MSG.EX_DELETE}
      </button>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-ex"
      toolbarLabel={DEV_MSG.EX_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={
        dirty &&
        !listsInvalid &&
        isExtensionWriteReady({
          isNew: false,
          name,
          interfaces,
          className,
          scriptBody,
          handlerName,
          immutable,
        })
      }
      canEdit={detail != null && !immutable}
      onEdit={handleEdit}
      onSave={() => void handleSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={deleteExtra}
    />
  );

  return (
    <>
      <DeveloperObjectEditor
        testId="developer-ex-detail"
        testIdPrefix="developer-ex"
        title={!loading && detail ? title : undefined}
        titleTestId="developer-ex-detail-title"
        backLabel={DEV_MSG.EX_BACK}
        backAriaLabel={DEV_MSG.EX_BACK}
        backTestId="developer-ex-back"
        onBack={onBack}
        toolbar={!loading && detail ? lockToolbar : undefined}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-ex-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div data-testid="developer-ex-editor-notice" style={{ color: "#276749" }}>
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-ex-detail-loading">{DEV_MSG.EX_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.EX_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.EX_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      <ExtensionInitParamDialog
        open={initDialogOpen}
        readOnly={readOnly}
        rows={initRows}
        onCancel={() => setInitDialogOpen(false)}
        onApply={(rows) => {
          setInitRows(rows);
          setInitDialogOpen(false);
        }}
      />
    </>
  );
}
