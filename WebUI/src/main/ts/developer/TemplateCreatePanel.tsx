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

import React, { useEffect, useRef, useState } from "react";
import { extractRestErrorMessage, isApiError } from "../api/client";
import {
  createTemplate,
  listSlots,
  type TemplateCreateBody,
} from "../api/developer/assemblyApi";
import { listContentTypes } from "../api/developer/contentTypesApi";
import type {
  ContentTypeSummary,
  NamedObjectRef,
  SlotSummary,
  TemplateDetail,
  TemplateSlotSummary,
} from "../api/developer/types";
import { catalogColors, errorAlert } from "./catalogStyles";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  TEMPLATE_AA_TYPE_VALUES,
  TEMPLATE_GLOBAL_USAGE_VALUES,
  TEMPLATE_OUTPUT_FORMAT_VALUES,
  TEMPLATE_PUBLISH_WHEN_VALUES,
  enumOptions,
  isValidTemplateName,
} from "./templateProperties";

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
  boxSizing: "border-box",
};

const gridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: "12px",
};

const CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "type", title: DEV_MSG.TPL_META_TYPE },
  { id: "output", title: DEV_MSG.TPL_WIZ_STEP_OUTPUT },
  { id: "general", title: DEV_MSG.TPL_WIZ_STEP_GENERAL },
  { id: "slots", title: DEV_MSG.TPL_WIZ_STEP_SLOTS },
];

const TEMPLATE_KINDS = ["Shared", "Local", "Global"] as const;
type TemplateKind = (typeof TEMPLATE_KINDS)[number];

function createErrorFallback(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 403) return DEV_MSG.TPL_WRITE_FORBIDDEN;
    if (err.status === 400) {
      const msg = extractRestErrorMessage(err.body) || "";
      if (/already exists/i.test(msg)) return DEV_MSG.TPL_IMPORT_DUPLICATE;
    }
  }
  return DEV_MSG.TPL_CREATE_ERROR;
}

function slotCheckboxKey(slot: SlotSummary): string {
  return slot.name || slot.guid?.stringValue || slot.label || "";
}

function contentTypesRef(ct: ContentTypeSummary): NamedObjectRef | null {
  const name = (ct.name || "").trim();
  const guid = ct.guid;
  if (name) {
    return guid ? { name, guid } : { name };
  }
  if (guid) {
    return { guid };
  }
  return null;
}

/**
 * Developer Templates create wizard (AS-03, §7.3; parent #1690).
 *
 * Four steps on the shared {@link DeveloperCreateWizardShell}: template type +
 * identity, output properties, general/publishing properties, then optional
 * slots and content-type associations + Create. POSTs the modern assembly
 * template contract (`TemplateDetail`); a successful create opens the editor.
 */
export function TemplateCreatePanel({
  onBack,
  onCreated,
}: {
  onBack: () => void;
  onCreated?: (detail: TemplateDetail) => void | Promise<void>;
}): React.ReactElement {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<TemplateKind>("Shared");
  const [outputFormat, setOutputFormat] = useState<string>(
    TEMPLATE_OUTPUT_FORMAT_VALUES[0],
  );
  const [aaType, setAaType] = useState<string>(TEMPLATE_AA_TYPE_VALUES[0]);
  const [mimeType, setMimeType] = useState("text/html");
  const [charset, setCharset] = useState("");
  const [assembler, setAssembler] = useState("");
  const [locationPrefix, setLocationPrefix] = useState("");
  const [locationSuffix, setLocationSuffix] = useState("");
  const [publishWhen, setPublishWhen] = useState<string>(
    TEMPLATE_PUBLISH_WHEN_VALUES[0],
  );
  const [globalTemplateUsage, setGlobalTemplateUsage] = useState<string>(
    TEMPLATE_GLOBAL_USAGE_VALUES[0],
  );
  const [globalTemplate, setGlobalTemplate] = useState("");
  const [slots, setSlots] = useState<SlotSummary[]>([]);
  const [slotsLoaded, setSlotsLoaded] = useState(false);
  const [selectedSlotKeys, setSelectedSlotKeys] = useState<Set<string>>(
    new Set(),
  );
  const [contentTypes, setContentTypes] = useState<ContentTypeSummary[]>([]);
  const [ctsLoaded, setCtsLoaded] = useState(false);
  const [selectedCtIndexes, setSelectedCtIndexes] = useState<Set<number>>(
    new Set(),
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void listSlots()
      .then((list) => {
        if (!cancelled) setSlots(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoaded(true);
      });
    void listContentTypes()
      .then((list) => {
        if (!cancelled) setContentTypes(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setContentTypes([]);
      })
      .finally(() => {
        if (!cancelled) setCtsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const nameOk = isValidTemplateName(name);
  const canAdvance = step === 0 ? nameOk : true;
  const canCreate = nameOk && !busy;

  function selectKind(next: TemplateKind): void {
    setKind(next);
    if (next === "Global") {
      setOutputFormat("Global");
    } else if (outputFormat === "Global") {
      setOutputFormat(TEMPLATE_OUTPUT_FORMAT_VALUES[0]);
    }
    setNotice(null);
  }

  function toggleSlot(key: string): void {
    if (!key) return;
    setSelectedSlotKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setNotice(null);
  }

  function toggleContentType(index: number): void {
    setSelectedCtIndexes((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
    setNotice(null);
  }

  function buildBody(): TemplateCreateBody {
    const isGlobal = kind === "Global";
    const body: TemplateCreateBody = {
      name: name.trim(),
      templateType: kind === "Local" ? "Local" : "Shared",
      outputFormat: isGlobal ? "Global" : outputFormat,
      aaType,
      mimeType: mimeType.trim() || "text/html",
      publishWhen,
      globalTemplateUsage,
    };
    if (label.trim()) body.label = label.trim();
    if (description.trim()) body.description = description.trim();
    if (charset.trim()) body.charset = charset.trim();
    if (assembler.trim()) body.assembler = assembler.trim();
    if (locationPrefix.trim()) body.locationPrefix = locationPrefix.trim();
    if (locationSuffix.trim()) body.locationSuffix = locationSuffix.trim();
    if (globalTemplate.trim()) {
      body.globalTemplate = { stringValue: globalTemplate.trim() };
    }
    const chosenSlots: TemplateSlotSummary[] = [];
    for (const slot of slots) {
      const key = slotCheckboxKey(slot);
      if (key && selectedSlotKeys.has(key)) {
        if (slot.name) chosenSlots.push({ name: slot.name });
        else if (slot.guid) chosenSlots.push({ guid: slot.guid, name: slot.label });
      }
    }
    if (chosenSlots.length > 0) body.slots = chosenSlots;
    const chosenCts: NamedObjectRef[] = [];
    for (const idx of Array.from(selectedCtIndexes).sort((a, b) => a - b)) {
      const ct = contentTypes[idx];
      if (!ct) continue;
      const ref = contentTypesRef(ct);
      if (ref) chosenCts.push(ref);
    }
    if (chosenCts.length > 0) body.associatedContentTypes = chosenCts;
    return body;
  }

  async function handleCreate(): Promise<void> {
    if (!canCreate || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await createTemplate(buildBody());
      setNotice(DEV_MSG.TPL_CREATED);
      await onCreated?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, createErrorFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const typeFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-type">{DEV_MSG.TPL_META_TYPE}</label>
        <select
          id="tpl-create-type"
          data-testid="developer-tpl-create-type"
          style={inputStyle}
          value={kind}
          disabled={busy}
          onChange={(e) => selectKind(e.target.value as TemplateKind)}
        >
          {TEMPLATE_KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-name">{DEV_MSG.TPL_FORM_NAME}</label>
        <input
          id="tpl-create-name"
          data-testid="developer-tpl-create-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={busy}
          autoComplete="off"
          placeholder={DEV_MSG.TPL_IMPORT_NAME_PLACEHOLDER}
          onChange={(e) => {
            setName(e.target.value);
            setNotice(null);
          }}
        />
        {name.trim() && !nameOk ? (
          <span
            role="alert"
            data-testid="developer-tpl-create-name-invalid"
            style={{ color: catalogColors.error, fontSize: "0.85rem" }}
          >
            {DEV_MSG.TPL_INVALID_NAME}
          </span>
        ) : null}
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-label">{DEV_MSG.TPL_FORM_LABEL}</label>
        <input
          id="tpl-create-label"
          data-testid="developer-tpl-create-label"
          style={inputStyle}
          value={label}
          disabled={busy}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-description">
          {DEV_MSG.TPL_FORM_DESCRIPTION}
        </label>
        <input
          id="tpl-create-description"
          data-testid="developer-tpl-create-description"
          style={inputStyle}
          value={description}
          disabled={busy}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
    </>
  );

  const outputFields = (
    <div style={gridStyle}>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-output-format">
          {DEV_MSG.TPL_META_OUTPUT}
        </label>
        <select
          id="tpl-create-output-format"
          data-testid="developer-tpl-create-output-format"
          style={inputStyle}
          value={kind === "Global" ? "Global" : outputFormat}
          disabled={busy || kind === "Global"}
          onChange={(e) => setOutputFormat(e.target.value)}
        >
          {enumOptions(
            TEMPLATE_OUTPUT_FORMAT_VALUES,
            kind === "Global" ? "Global" : outputFormat,
          ).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-aa-type">{DEV_MSG.TPL_META_AA}</label>
        <select
          id="tpl-create-aa-type"
          data-testid="developer-tpl-create-aa-type"
          style={inputStyle}
          value={aaType}
          disabled={busy}
          onChange={(e) => setAaType(e.target.value)}
        >
          {enumOptions(TEMPLATE_AA_TYPE_VALUES, aaType).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-mime-type">{DEV_MSG.TPL_META_MIME}</label>
        <input
          id="tpl-create-mime-type"
          data-testid="developer-tpl-create-mime-type"
          style={inputStyle}
          value={mimeType}
          disabled={busy}
          onChange={(e) => setMimeType(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-charset">{DEV_MSG.TPL_FORM_CHARSET}</label>
        <input
          id="tpl-create-charset"
          data-testid="developer-tpl-create-charset"
          style={inputStyle}
          value={charset}
          disabled={busy}
          onChange={(e) => setCharset(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-assembler">
          {DEV_MSG.TPL_META_ASSEMBLER}
        </label>
        <input
          id="tpl-create-assembler"
          data-testid="developer-tpl-create-assembler"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={assembler}
          disabled={busy}
          placeholder="Java/global/percussion/assembly/htmlAssembler"
          onChange={(e) => setAssembler(e.target.value)}
        />
      </div>
    </div>
  );

  const generalFields = (
    <div style={gridStyle}>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-location-prefix">
          {DEV_MSG.TPL_FORM_LOCATION_PREFIX}
        </label>
        <input
          id="tpl-create-location-prefix"
          data-testid="developer-tpl-create-location-prefix"
          style={inputStyle}
          value={locationPrefix}
          disabled={busy}
          onChange={(e) => setLocationPrefix(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-location-suffix">
          {DEV_MSG.TPL_FORM_LOCATION_SUFFIX}
        </label>
        <input
          id="tpl-create-location-suffix"
          data-testid="developer-tpl-create-location-suffix"
          style={inputStyle}
          value={locationSuffix}
          disabled={busy}
          onChange={(e) => setLocationSuffix(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-publish-when">
          {DEV_MSG.TPL_FORM_PUBLISH_WHEN}
        </label>
        <select
          id="tpl-create-publish-when"
          data-testid="developer-tpl-create-publish-when"
          style={inputStyle}
          value={publishWhen}
          disabled={busy}
          onChange={(e) => setPublishWhen(e.target.value)}
        >
          {enumOptions(TEMPLATE_PUBLISH_WHEN_VALUES, publishWhen).map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-global-usage">
          {DEV_MSG.TPL_FORM_GLOBAL_USAGE}
        </label>
        <select
          id="tpl-create-global-usage"
          data-testid="developer-tpl-create-global-usage"
          style={inputStyle}
          value={globalTemplateUsage}
          disabled={busy}
          onChange={(e) => setGlobalTemplateUsage(e.target.value)}
        >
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
      <div style={fieldStyle}>
        <label htmlFor="tpl-create-global-template">
          {DEV_MSG.TPL_FORM_GLOBAL_TEMPLATE}
        </label>
        <input
          id="tpl-create-global-template"
          data-testid="developer-tpl-create-global-template"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={globalTemplate}
          disabled={busy}
          placeholder={DEV_MSG.TPL_FORM_GLOBAL_TEMPLATE_PLACEHOLDER}
          onChange={(e) => setGlobalTemplate(e.target.value)}
        />
      </div>
      <div style={{ ...fieldStyle, gridColumn: "1 / -1", marginBottom: 0 }}>
        <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
          {DEV_MSG.TPL_META_TYPE}:{" "}
          {kind === "Global"
            ? "Global"
            : kind === "Local"
              ? "Local"
              : "Shared"}
          {" · "}
          {DEV_MSG.TPL_META_OUTPUT}:{" "}
          {kind === "Global" ? "Global" : outputFormat}
        </span>
      </div>
    </div>
  );

  const slotsAndAssociations = (
    <>
      <div data-testid="developer-tpl-create-slots" style={fieldStyle}>
        <strong>{DEV_MSG.TPL_SLOTS}</strong>
        {!slotsLoaded ? (
          <span style={{ color: catalogColors.muted }}>
            {DEV_MSG.SLOT_LOADING}
          </span>
        ) : slots.length === 0 ? (
          <span style={{ color: catalogColors.empty }}>
            {DEV_MSG.SLOT_EMPTY}
          </span>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "6px",
            }}
          >
            {slots.map((slot, index) => {
              const key = slotCheckboxKey(slot);
              const checked = key.length > 0 && selectedSlotKeys.has(key);
              return (
                <label
                  key={key || String(index)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "0.9rem",
                  }}
                >
                  <input
                    type="checkbox"
                    data-testid={`developer-tpl-create-slot-${index}`}
                    data-slot-name={slot.name || ""}
                    checked={checked}
                    disabled={busy || !key}
                    onChange={() => toggleSlot(key)}
                  />
                  {slot.label || slot.name || key}
                </label>
              );
            })}
          </div>
        )}
      </div>
      <div data-testid="developer-tpl-create-content-types" style={fieldStyle}>
        <strong>{DEV_MSG.TPL_CT_ASSOC}</strong>
        {!ctsLoaded ? (
          <span style={{ color: catalogColors.muted }}>
            {DEV_MSG.CT_LOADING}
          </span>
        ) : contentTypes.length === 0 ? (
          <span style={{ color: catalogColors.empty }}>
            {DEV_MSG.CT_EMPTY}
          </span>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(180px, 1fr))",
              gap: "6px",
              maxHeight: "180px",
              overflowY: "auto",
            }}
          >
            {contentTypes.map((ct, index) => (
              <label
                key={ct.guid?.stringValue || ct.name || String(index)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.9rem",
                }}
              >
                <input
                  type="checkbox"
                  data-testid={`developer-tpl-create-ct-${index}`}
                  data-ct-name={ct.name || ""}
                  checked={selectedCtIndexes.has(index)}
                  disabled={busy}
                  onChange={() => toggleContentType(index)}
                />
                {ct.label || ct.name || ct.guid?.stringValue || `#${index}`}
              </label>
            ))}
          </div>
        )}
      </div>
      <div
        style={{
          display: "flex",
          gap: "8px",
          flexWrap: "wrap",
          marginBottom: "16px",
        }}
      >
        <button
          type="button"
          data-testid="developer-tpl-create-save"
          aria-label={DEV_MSG.TPL_CREATE_SAVE}
          disabled={!canCreate}
          onClick={() => void handleCreate()}
          style={{
            padding: "8px 16px",
            background: canCreate ? catalogColors.accent : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: canCreate ? "pointer" : "not-allowed",
          }}
        >
          {DEV_MSG.TPL_CREATE_SAVE}
        </button>
        <button
          type="button"
          data-testid="developer-tpl-create-cancel"
          disabled={busy}
          onClick={onBack}
          style={{
            padding: "8px 16px",
            background: "transparent",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: busy ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.CATALOG_CONFIRM_CANCEL}
        </button>
      </div>
    </>
  );

  return (
    <div data-testid="developer-tpl-create">
      <DeveloperCreateWizardShell
        testIdPrefix="developer-tpl-create"
        title={DEV_MSG.TPL_NEW}
        titleTestId="developer-tpl-create-title"
        exitLabel={DEV_MSG.TPL_BACK}
        exitTestId="developer-tpl-create-back"
        exitAriaLabel={DEV_MSG.TPL_BACK}
        onExit={onBack}
        steps={CREATE_STEPS}
        stepIndex={step}
        onStepChange={setStep}
        canAdvance={canAdvance}
        busy={busy}
        alerts={
          <>
            {error ? (
              <div
                role="alert"
                data-testid="developer-tpl-create-error"
                style={{ ...errorAlert, marginBottom: "8px" }}
              >
                {error}
              </div>
            ) : null}
            {notice ? (
              <div
                data-testid="developer-tpl-create-notice"
                style={{ color: "#276749", marginBottom: "8px" }}
              >
                {notice}
              </div>
            ) : null}
          </>
        }
      >
        {step === 0
          ? typeFields
          : step === 1
            ? outputFields
            : step === 2
              ? generalFields
              : slotsAndAssociations}
      </DeveloperCreateWizardShell>
    </div>
  );
}
