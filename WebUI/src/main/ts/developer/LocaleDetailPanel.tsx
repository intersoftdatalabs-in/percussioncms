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
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { extractRestErrorMessage, isApiError } from "../api/client";
import { objectGuidString } from "../api/displayFormatGuid";
import {
  createLocale,
  deleteLocale,
  getLocaleDetail,
  isLocaleWriteReady,
  normalizeLanguageString,
  updateLocale,
  type LocaleWriteBody,
} from "../api/developer/localesApi";
import type { LocaleDetail, LocaleFormatSummary } from "../api/developer/types";
import { catalogColors, errorAlert } from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { panelErrMsg } from "./errors";
import {
  localeDescriptionWrite,
  savedLocaleDescription,
  storedLocaleDescription,
} from "./localeDescription";
import { LOC_DESC_MSG } from "./localeDescriptionMessages";
import {
  canSaveLocaleDescriptionEdit,
  canSaveLocaleFieldEdit,
  canStartCalendarEdit,
  canStartCurrencyCodeEdit,
  canStartCurrencyPatternEdit,
  canStartDatePatternEdit,
  canStartDateTimePatternEdit,
  canStartDecimalSepEdit,
  canStartDefaultTzEdit,
  canStartDescriptionEdit,
  canStartFirstDayEdit,
  canStartGroupingSepEdit,
  canStartLabelEdit,
  canStartMeasurementEdit,
  canStartNumberingSystemEdit,
  canStartTextDirEdit,
  canStartTimePatternEdit,
  isLocaleOtherEditorOpen,
  type LocaleFieldEditorsEditing,
  type LocaleSiblingEditorsEditing,
} from "./localeDetailSaveGuards";
import {
  localeDatePatternWrite,
  savedLocaleDatePattern,
  storedLocaleDatePattern,
} from "./localeDatePattern";
import { LOC_DATE_MSG } from "./localeDatePatternMessages";
import {
  localeTimePatternWrite,
  savedLocaleTimePattern,
  storedLocaleTimePattern,
} from "./localeTimePattern";
import { LOC_TIME_MSG } from "./localeTimePatternMessages";
import {
  localeDateTimePatternWrite,
  savedLocaleDateTimePattern,
  storedLocaleDateTimePattern,
} from "./localeDateTimePattern";
import { LOC_DATETIME_MSG } from "./localeDateTimePatternMessages";
import {
  localeDecimalSepWrite,
  savedLocaleDecimalSep,
  storedLocaleDecimalSep,
} from "./localeDecimalSep";
import { LOC_DECIMAL_MSG } from "./localeDecimalSepMessages";
import {
  localeGroupingSepWrite,
  savedLocaleGroupingSep,
  storedLocaleGroupingSep,
} from "./localeGroupingSep";
import { LOC_GROUPING_MSG } from "./localeGroupingSepMessages";
import {
  localeCurrencyCodeWrite,
  savedLocaleCurrencyCode,
  storedLocaleCurrencyCode,
} from "./localeCurrencyCode";
import { LOC_CURRENCY_MSG } from "./localeCurrencyCodeMessages";
import {
  localeCurrencyPatternWrite,
  savedLocaleCurrencyPattern,
  storedLocaleCurrencyPattern,
} from "./localeCurrencyPattern";
import { LOC_CUR_PAT_MSG } from "./localeCurrencyPatternMessages";
import {
  localeTextDirWrite,
  savedLocaleTextDir,
  storedLocaleTextDir,
} from "./localeTextDir";
import { LOC_TEXT_DIR_MSG } from "./localeTextDirMessages";
import {
  localeFirstDayOfWeekWrite,
  savedLocaleFirstDayOfWeek,
  storedLocaleFirstDayOfWeek,
} from "./localeFirstDayOfWeek";
import { LOC_FIRST_DAY_MSG } from "./localeFirstDayOfWeekMessages";
import {
  localeMeasurementSystemWrite,
  savedLocaleMeasurementSystem,
  storedLocaleMeasurementSystem,
} from "./localeMeasurementSystem";
import { LOC_MEASURE_MSG } from "./localeMeasurementSystemMessages";
import {
  localeDefaultTzWrite,
  savedLocaleDefaultTz,
  storedLocaleDefaultTz,
} from "./localeDefaultTz";
import { LOC_DEFAULT_TZ_MSG } from "./localeDefaultTzMessages";
import {
  localeNumberingSystemWrite,
  savedLocaleNumberingSystem,
  storedLocaleNumberingSystem,
} from "./localeNumberingSystem";
import { LOC_NUMBERING_SYSTEM_MSG } from "./localeNumberingSystemMessages";
import {
  localeCalendarWrite,
  savedLocaleCalendar,
  storedLocaleCalendar,
} from "./localeCalendar";
import { LOC_CALENDAR_MSG } from "./localeCalendarMessages";
import {
  localeEnabledStatusWrite,
  savedLocaleEnabledStatus,
  storedLocaleEnabledStatus,
} from "./localeEnabledStatus";
import { LOC_STATUS_MSG } from "./localeEnabledStatusMessages";
import { localeLabelWrite, savedLocaleLabel, storedLocaleLabel } from "./localeLabel";
import { LOC_LABEL_MSG } from "./localeLabelMessages";
import { LocaleAutoTranslationsSection } from "./LocaleAutoTranslationsSection";
import { LocaleFallbackChainSection } from "./LocaleFallbackChainSection";
import { storedLocaleFallbackChain } from "./localeFallbackChain";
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
import { ObjectAclSection } from "./ObjectAclSection";
import { useDeveloperDetailActive } from "./DeveloperShellContext";

const LOC_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.LOC_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.LOC_WIZ_STEP_DETAILS },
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

function emptyFormat(): LocaleFormatSummary {
  return {
    textDir: "",
    datePattern: "",
    timePattern: "",
    dateTimePattern: "",
    decimalSep: "",
    groupingSep: "",
    currencyCode: "",
    currencyPattern: "",
    firstDayOfWeek: undefined,
    measurementSystem: "",
    defaultTz: "",
    numberingSystem: "",
    calendar: "",
  };
}

function formatFromDetail(d: LocaleDetail | null | undefined): LocaleFormatSummary {
  const src = d?.format;
  if (!src) {
    return emptyFormat();
  }
  return {
    textDir: src.textDir || "",
    datePattern: src.datePattern || "",
    timePattern: src.timePattern || "",
    dateTimePattern: src.dateTimePattern || "",
    decimalSep: src.decimalSep || "",
    groupingSep: src.groupingSep || "",
    currencyCode: src.currencyCode || "",
    currencyPattern: src.currencyPattern || "",
    firstDayOfWeek: src.firstDayOfWeek,
    measurementSystem: src.measurementSystem || "",
    defaultTz: src.defaultTz || "",
    numberingSystem: src.numberingSystem || "",
    calendar: src.calendar || "",
  };
}

/** JAXB/Jackson may unwrap a one-element designGaps list to a string. */
function formatGapList(detail: LocaleDetail | null | undefined): string[] {
  const raw = detail?.designGaps as unknown;
  if (raw == null) {
    return [];
  }
  if (Array.isArray(raw)) {
    return raw.filter((g): g is string => typeof g === "string" && g.length > 0);
  }
  if (typeof raw === "string" && raw.trim()) {
    return [raw];
  }
  return [];
}

function compactFormat(fmt: LocaleFormatSummary): LocaleFormatSummary {
  const out: LocaleFormatSummary = {};
  if (fmt.textDir) out.textDir = fmt.textDir;
  if (fmt.datePattern) out.datePattern = fmt.datePattern;
  if (fmt.timePattern) out.timePattern = fmt.timePattern;
  if (fmt.dateTimePattern) out.dateTimePattern = fmt.dateTimePattern;
  if (fmt.decimalSep) out.decimalSep = fmt.decimalSep;
  if (fmt.groupingSep) out.groupingSep = fmt.groupingSep;
  if (fmt.currencyCode) out.currencyCode = fmt.currencyCode;
  if (fmt.currencyPattern) out.currencyPattern = fmt.currencyPattern;
  if (fmt.firstDayOfWeek != null && !Number.isNaN(fmt.firstDayOfWeek)) {
    out.firstDayOfWeek = fmt.firstDayOfWeek;
  }
  if (fmt.measurementSystem) out.measurementSystem = fmt.measurementSystem;
  if (fmt.defaultTz) out.defaultTz = fmt.defaultTz;
  if (fmt.numberingSystem) out.numberingSystem = fmt.numberingSystem;
  if (fmt.calendar) out.calendar = fmt.calendar;
  return out;
}

export function LocaleDetailPanel({
  idOrLang,
  onBack,
  onSaved,
  onDeleted,
}: {
  /** null = create mode */
  idOrLang: string | null;
  onBack: () => void;
  onSaved?: (detail: LocaleDetail) => void;
  onDeleted?: () => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrLang == null && createdKey == null;
  const [createStep, setCreateStep] = useState(0);
  const [activeTab, setActiveTab] = useState<string>("general");
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  useDeveloperDetailActive(true);
  const [detail, setDetail] = useState<LocaleDetail | null>(null);
  const [language, setLanguage] = useState("");
  const [label, setLabel] = useState("");
  const [labelShown, setLabelShown] = useState("");
  const [labelDraft, setLabelDraft] = useState("");
  const [labelEditing, setLabelEditing] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [labelNotice, setLabelNotice] = useState<string | null>(null);
  const [labelBusy, setLabelBusy] = useState(false);
  const [description, setDescription] = useState("");
  const [descriptionShown, setDescriptionShown] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [descriptionNotice, setDescriptionNotice] = useState<string | null>(null);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [datePatternShown, setDatePatternShown] = useState("");
  const [datePatternDraft, setDatePatternDraft] = useState("");
  const [datePatternEditing, setDatePatternEditing] = useState(false);
  const [datePatternError, setDatePatternError] = useState<string | null>(null);
  const [datePatternNotice, setDatePatternNotice] = useState<string | null>(null);
  const [datePatternBusy, setDatePatternBusy] = useState(false);
  const [timePatternShown, setTimePatternShown] = useState("");
  const [timePatternDraft, setTimePatternDraft] = useState("");
  const [timePatternEditing, setTimePatternEditing] = useState(false);
  const [timePatternError, setTimePatternError] = useState<string | null>(null);
  const [timePatternNotice, setTimePatternNotice] = useState<string | null>(null);
  const [timePatternBusy, setTimePatternBusy] = useState(false);
  const [dateTimePatternShown, setDateTimePatternShown] = useState("");
  const [dateTimePatternDraft, setDateTimePatternDraft] = useState("");
  const [dateTimePatternEditing, setDateTimePatternEditing] = useState(false);
  const [dateTimePatternError, setDateTimePatternError] = useState<string | null>(null);
  const [dateTimePatternNotice, setDateTimePatternNotice] = useState<string | null>(null);
  const [dateTimePatternBusy, setDateTimePatternBusy] = useState(false);
  const [decimalSepShown, setDecimalSepShown] = useState("");
  const [decimalSepDraft, setDecimalSepDraft] = useState("");
  const [decimalSepEditing, setDecimalSepEditing] = useState(false);
  const [decimalSepError, setDecimalSepError] = useState<string | null>(null);
  const [decimalSepNotice, setDecimalSepNotice] = useState<string | null>(null);
  const [decimalSepBusy, setDecimalSepBusy] = useState(false);
  const [groupingSepShown, setGroupingSepShown] = useState("");
  const [groupingSepDraft, setGroupingSepDraft] = useState("");
  const [groupingSepEditing, setGroupingSepEditing] = useState(false);
  const [groupingSepError, setGroupingSepError] = useState<string | null>(null);
  const [groupingSepNotice, setGroupingSepNotice] = useState<string | null>(null);
  const [groupingSepBusy, setGroupingSepBusy] = useState(false);
  const [currencyCodeShown, setCurrencyCodeShown] = useState("");
  const [currencyCodeDraft, setCurrencyCodeDraft] = useState("");
  const [currencyCodeEditing, setCurrencyCodeEditing] = useState(false);
  const [currencyCodeError, setCurrencyCodeError] = useState<string | null>(null);
  const [currencyCodeNotice, setCurrencyCodeNotice] = useState<string | null>(null);
  const [currencyCodeBusy, setCurrencyCodeBusy] = useState(false);
  const [currencyPatternShown, setCurrencyPatternShown] = useState("");
  const [currencyPatternDraft, setCurrencyPatternDraft] = useState("");
  const [currencyPatternEditing, setCurrencyPatternEditing] = useState(false);
  const [currencyPatternError, setCurrencyPatternError] = useState<string | null>(null);
  const [currencyPatternNotice, setCurrencyPatternNotice] = useState<string | null>(null);
  const [currencyPatternBusy, setCurrencyPatternBusy] = useState(false);
  const [textDirShown, setTextDirShown] = useState("");
  const [textDirDraft, setTextDirDraft] = useState("");
  const [textDirEditing, setTextDirEditing] = useState(false);
  const [textDirError, setTextDirError] = useState<string | null>(null);
  const [textDirNotice, setTextDirNotice] = useState<string | null>(null);
  const [textDirBusy, setTextDirBusy] = useState(false);
  const [firstDayShown, setFirstDayShown] = useState("");
  const [firstDayDraft, setFirstDayDraft] = useState("");
  const [firstDayEditing, setFirstDayEditing] = useState(false);
  const [firstDayError, setFirstDayError] = useState<string | null>(null);
  const [firstDayNotice, setFirstDayNotice] = useState<string | null>(null);
  const [firstDayBusy, setFirstDayBusy] = useState(false);
  const [measurementShown, setMeasurementShown] = useState("");
  const [measurementDraft, setMeasurementDraft] = useState("");
  const [measurementEditing, setMeasurementEditing] = useState(false);
  const [measurementError, setMeasurementError] = useState<string | null>(null);
  const [measurementNotice, setMeasurementNotice] = useState<string | null>(null);
  const [measurementBusy, setMeasurementBusy] = useState(false);
  const [defaultTzShown, setDefaultTzShown] = useState("");
  const [defaultTzDraft, setDefaultTzDraft] = useState("");
  const [defaultTzEditing, setDefaultTzEditing] = useState(false);
  const [defaultTzError, setDefaultTzError] = useState<string | null>(null);
  const [defaultTzNotice, setDefaultTzNotice] = useState<string | null>(null);
  const [defaultTzBusy, setDefaultTzBusy] = useState(false);
  const [numberingSystemShown, setNumberingSystemShown] = useState("");
  const [numberingSystemDraft, setNumberingSystemDraft] = useState("");
  const [numberingSystemEditing, setNumberingSystemEditing] = useState(false);
  const [numberingSystemError, setNumberingSystemError] = useState<string | null>(null);
  const [numberingSystemNotice, setNumberingSystemNotice] = useState<string | null>(null);
  const [numberingSystemBusy, setNumberingSystemBusy] = useState(false);
  const [calendarShown, setCalendarShown] = useState("");
  const [calendarDraft, setCalendarDraft] = useState("");
  const [calendarEditing, setCalendarEditing] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [statusShown, setStatusShown] = useState("active");
  const [statusDraft, setStatusDraft] = useState("active");
  const [statusEditing, setStatusEditing] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [status, setStatus] = useState("active");
  const [baseLocale, setBaseLocale] = useState(false);
  // Usable-for-content flag (#6387). Absent on pre-flag payloads counts as
  // usable, matching the server default.
  const [contentUsable, setContentUsable] = useState(true);
  const [storeFormat, setStoreFormat] = useState(false);
  const [fmt, setFmt] = useState<LocaleFormatSummary>(emptyFormat);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loading, setLoading] = useState(idOrLang != null);
  const inflight = useRef(false);
  const descriptionInflight = useRef(false);
  const labelInflight = useRef(false);
  const datePatternInflight = useRef(false);
  const timePatternInflight = useRef(false);
  const dateTimePatternInflight = useRef(false);
  const decimalSepInflight = useRef(false);
  const groupingSepInflight = useRef(false);
  const currencyCodeInflight = useRef(false);
  const currencyPatternInflight = useRef(false);
  const textDirInflight = useRef(false);
  const firstDayInflight = useRef(false);
  const measurementInflight = useRef(false);
  const defaultTzInflight = useRef(false);
  const numberingSystemInflight = useRef(false);
  const calendarInflight = useRef(false);
  const statusInflight = useRef(false);
  const labelEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const descriptionEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const labelWasEditingRef = useRef(false);
  const descriptionWasEditingRef = useRef(false);

  useEffect(() => {
    setActiveTab("general");
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    if (idOrLang == null) {
      return;
    }
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setLoading(true);
    getLocaleDetail(idOrLang)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setLanguage(d.languageString || "");
        setLabel(d.label || "");
        setLabelShown(storedLocaleLabel(d.label));
        setLabelDraft("");
        setLabelEditing(false);
        setLabelError(null);
        setLabelNotice(null);
        setDescription(d.description || "");
        setDescriptionShown(storedLocaleDescription(d.description));
        setDescriptionDraft("");
        setDescriptionEditing(false);
        setDescriptionError(null);
        setDescriptionNotice(null);
        setDatePatternShown(storedLocaleDatePattern(d.format?.datePattern));
        setDatePatternDraft("");
        setDatePatternEditing(false);
        setDatePatternError(null);
        setDatePatternNotice(null);
        setTimePatternShown(storedLocaleTimePattern(d.format?.timePattern));
        setTimePatternDraft("");
        setTimePatternEditing(false);
        setTimePatternError(null);
        setTimePatternNotice(null);
        setDateTimePatternShown(storedLocaleDateTimePattern(d.format?.dateTimePattern));
        setDateTimePatternDraft("");
        setDateTimePatternEditing(false);
        setDateTimePatternError(null);
        setDateTimePatternNotice(null);
        setDecimalSepShown(storedLocaleDecimalSep(d.format?.decimalSep));
        setDecimalSepDraft("");
        setDecimalSepEditing(false);
        setDecimalSepError(null);
        setDecimalSepNotice(null);
        setGroupingSepShown(storedLocaleGroupingSep(d.format?.groupingSep));
        setGroupingSepDraft("");
        setGroupingSepEditing(false);
        setGroupingSepError(null);
        setGroupingSepNotice(null);
        setCurrencyCodeShown(storedLocaleCurrencyCode(d.format?.currencyCode));
        setCurrencyCodeDraft("");
        setCurrencyCodeEditing(false);
        setCurrencyCodeError(null);
        setCurrencyCodeNotice(null);
        setCurrencyPatternShown(storedLocaleCurrencyPattern(d.format?.currencyPattern));
        setCurrencyPatternDraft("");
        setCurrencyPatternEditing(false);
        setCurrencyPatternError(null);
        setCurrencyPatternNotice(null);
        setTextDirShown(storedLocaleTextDir(d.format?.textDir));
        setTextDirDraft("");
        setTextDirEditing(false);
        setTextDirError(null);
        setTextDirNotice(null);
        setFirstDayShown(storedLocaleFirstDayOfWeek(d.format?.firstDayOfWeek));
        setFirstDayDraft("");
        setFirstDayEditing(false);
        setFirstDayError(null);
        setFirstDayNotice(null);
        setMeasurementShown(storedLocaleMeasurementSystem(d.format?.measurementSystem));
        setMeasurementDraft("");
        setMeasurementEditing(false);
        setMeasurementError(null);
        setMeasurementNotice(null);
        setDefaultTzShown(storedLocaleDefaultTz(d.format?.defaultTz));
        setDefaultTzDraft("");
        setDefaultTzEditing(false);
        setDefaultTzError(null);
        setDefaultTzNotice(null);
        setNumberingSystemShown(storedLocaleNumberingSystem(d.format?.numberingSystem));
        setNumberingSystemDraft("");
        setNumberingSystemEditing(false);
        setNumberingSystemError(null);
        setNumberingSystemNotice(null);
        setCalendarShown(storedLocaleCalendar(d.format?.calendar));
        setCalendarDraft("");
        setCalendarEditing(false);
        setCalendarError(null);
        setCalendarNotice(null);
        setStatus(d.status || "active");
        setStatusShown(storedLocaleEnabledStatus(d.status) || "active");
        setStatusDraft("active");
        setStatusEditing(false);
        setStatusError(null);
        setStatusNotice(null);
        setBaseLocale(Boolean(d.baseLocale));
        setContentUsable(d.contentUsable !== false);
        setStoreFormat(Boolean(d.hasFormatProfile) || Boolean(d.format));
        setFmt(formatFromDetail(d));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.LOC_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrLang]);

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

  const fieldsLocked = !isNew && !heldLock;

  const editDirty =
    detail != null &&
    (label.trim() !== (detail.label || "").trim() ||
      description !== (detail.description || "") ||
      (storedLocaleEnabledStatus(status) || "active") !==
        (storedLocaleEnabledStatus(detail.status) || "active") ||
      baseLocale !== Boolean(detail.baseLocale) ||
      contentUsable !== (detail.contentUsable !== false) ||
      storeFormat !== (Boolean(detail.hasFormatProfile) || Boolean(detail.format)) ||
      (storeFormat &&
        JSON.stringify(compactFormat(fmt)) !==
          JSON.stringify(compactFormat(formatFromDetail(detail)))));

  const canSave =
    !busy &&
    (isNew || heldLock) &&
    !descriptionBusy &&
    !descriptionEditing &&
    !labelBusy &&
    !labelEditing &&
    !datePatternBusy &&
    !datePatternEditing &&
    !timePatternBusy &&
    !timePatternEditing &&
    !dateTimePatternBusy &&
    !dateTimePatternEditing &&
    !decimalSepBusy &&
    !decimalSepEditing &&
    !groupingSepBusy &&
    !groupingSepEditing &&
    !currencyCodeBusy &&
    !currencyCodeEditing &&
    !currencyPatternBusy &&
    !currencyPatternEditing &&
    !textDirBusy &&
    !textDirEditing &&
    !firstDayBusy &&
    !firstDayEditing &&
    !measurementBusy &&
    !measurementEditing &&
    !defaultTzBusy &&
    !numberingSystemBusy &&
    !calendarBusy &&
    !defaultTzEditing &&
    !numberingSystemEditing &&
    !calendarEditing &&
    !statusBusy &&
    !statusEditing &&
    isLocaleWriteReady({ isNew, language, label });
  // Step-0 Continue gate mirrors the identity half of canSave: language and
  // label readiness. Details stay on step 1 where the save button enforces
  // full readiness.
  const canAdvanceCreate =
    !busy && isLocaleWriteReady({ isNew: true, language, label });
  const writeKey =
    idOrLang || createdKey || normalizeLanguageString(language);

  function writeBody(): LocaleWriteBody {
    const body: LocaleWriteBody = {
      label: label.trim(),
      description,
      status,
      baseLocale,
      contentUsable,
    };
    if (isNew) {
      body.languageString = normalizeLanguageString(language);
    } else if (detail?.languageString) {
      body.languageString = detail.languageString;
    }
    const hadFormat = Boolean(detail?.hasFormatProfile) || Boolean(detail?.format);
    if (storeFormat) {
      body.hasFormatProfile = true;
      body.format = compactFormat(fmt);
    } else if (hadFormat) {
      body.hasFormatProfile = false;
    }
    return body;
  }

  function descriptionSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_DESC_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_DESC_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_DESC_MSG.CONFLICT;
    return LOC_DESC_MSG.ERROR;
  }

  function labelSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_LABEL_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_LABEL_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_LABEL_MSG.CONFLICT;
    return LOC_LABEL_MSG.ERROR;
  }

  function datePatternSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_DATE_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_DATE_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_DATE_MSG.CONFLICT;
    return LOC_DATE_MSG.ERROR;
  }

  function timePatternSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_TIME_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_TIME_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_TIME_MSG.CONFLICT;
    return LOC_TIME_MSG.ERROR;
  }

  function dateTimePatternSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_DATETIME_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_DATETIME_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_DATETIME_MSG.CONFLICT;
    return LOC_DATETIME_MSG.ERROR;
  }

  function decimalSepSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_DECIMAL_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_DECIMAL_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_DECIMAL_MSG.CONFLICT;
    return LOC_DECIMAL_MSG.ERROR;
  }

  function groupingSepSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_GROUPING_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_GROUPING_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_GROUPING_MSG.CONFLICT;
    return LOC_GROUPING_MSG.ERROR;
  }

  function currencyCodeSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_CURRENCY_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_CURRENCY_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_CURRENCY_MSG.CONFLICT;
    return LOC_CURRENCY_MSG.ERROR;
  }

  function currencyPatternSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_CUR_PAT_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_CUR_PAT_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_CUR_PAT_MSG.CONFLICT;
    return LOC_CUR_PAT_MSG.ERROR;
  }

  function textDirSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_TEXT_DIR_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_TEXT_DIR_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_TEXT_DIR_MSG.CONFLICT;
    return LOC_TEXT_DIR_MSG.ERROR;
  }

  function firstDaySaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_FIRST_DAY_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_FIRST_DAY_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_FIRST_DAY_MSG.CONFLICT;
    return LOC_FIRST_DAY_MSG.ERROR;
  }

  function measurementSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_MEASURE_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_MEASURE_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_MEASURE_MSG.CONFLICT;
    return LOC_MEASURE_MSG.ERROR;
  }

  function defaultTzSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_DEFAULT_TZ_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_DEFAULT_TZ_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_DEFAULT_TZ_MSG.CONFLICT;
    return LOC_DEFAULT_TZ_MSG.ERROR;
  }

  function numberingSystemSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_NUMBERING_SYSTEM_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_NUMBERING_SYSTEM_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_NUMBERING_SYSTEM_MSG.CONFLICT;
    return LOC_NUMBERING_SYSTEM_MSG.ERROR;
  }

  function calendarSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_CALENDAR_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_CALENDAR_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_CALENDAR_MSG.CONFLICT;
    return LOC_CALENDAR_MSG.ERROR;
  }

  function enabledStatusSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return LOC_STATUS_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return LOC_STATUS_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return LOC_STATUS_MSG.CONFLICT;
    return LOC_STATUS_MSG.ERROR;
  }

  /**
   * Catalog create/delete failure naming (#6065): Admin 403, lock/dependency
   * 409, and duplicate-language 409 each surface a named message (peer:
   * CommunityDetailPanel createFallback/deleteFallback). A create 409 whose
   * server body names a lock/dependency conflict is a lock, otherwise it is
   * a duplicate language string (mirrors the REST mapWriteFailure heuristic).
   */
  /** True when the server body names a design lock or dependency conflict. */
  function mentionsLockOrDependents(err: { body?: unknown; statusText?: string }): boolean {
    const raw = `${extractRestErrorMessage(err.body) || ""} ${err.statusText || ""}`;
    const lower = raw.toLowerCase();
    return lower.includes("lock") || lower.includes("depend");
  }

  function localeWriteConflictFallback(err: unknown): string {
    if (!isApiError(err)) {
      return DEV_MSG.LOC_DUPLICATE;
    }
    if (mentionsLockOrDependents(err)) {
      return DEV_MSG.LOC_LOCKED;
    }
    return DEV_MSG.LOC_DUPLICATE;
  }

  function localeSaveFallback(err: unknown, isNew: boolean): string {
    if (!isApiError(err)) return DEV_MSG.LOC_SAVE_ERROR;
    if (err.status === 403) return DEV_MSG.LOC_FORBIDDEN;
    if (err.status === 409) {
      // REST contract: every update 409 is a design lock or dependency
      // conflict, so name it directly. A create 409 without lock/dependency
      // wording is a duplicate language string.
      if (!isNew) return DEV_MSG.LOC_LOCKED;
      return localeWriteConflictFallback(err);
    }
    return DEV_MSG.LOC_SAVE_ERROR;
  }

  function localeDeleteFallback(err: unknown): string {
    if (!isApiError(err)) return DEV_MSG.LOC_DELETE_ERROR;
    if (err.status === 403) return DEV_MSG.LOC_FORBIDDEN;
    if (err.status === 409) return DEV_MSG.LOC_LOCKED;
    if (err.status === 404) return DEV_MSG.LOC_MISSING;
    return DEV_MSG.LOC_DELETE_ERROR;
  }

  /**
   * Write-gate helpers (#6434): dedicatedWriteBlocked previously chained
   * every per-field busy/inflight flag in one boolean expression
   * (cyclomatic 34, over budget). Each field now folds its busy flag and
   * inflight ref through fieldWriteBlocked, and fields roll up into small
   * groups so every function stays under budget. No behavior change.
   */
  function fieldWriteBlocked(flag: boolean, ref: { current: boolean }): boolean {
    return flag || ref.current;
  }

  function textFieldsBlocked(): boolean {
    return (
      fieldWriteBlocked(labelBusy, labelInflight) ||
      fieldWriteBlocked(descriptionBusy, descriptionInflight)
    );
  }

  function patternFieldsBlocked(): boolean {
    return (
      fieldWriteBlocked(datePatternBusy, datePatternInflight) ||
      fieldWriteBlocked(timePatternBusy, timePatternInflight) ||
      fieldWriteBlocked(dateTimePatternBusy, dateTimePatternInflight)
    );
  }

  function currencyFieldsBlocked(): boolean {
    return (
      fieldWriteBlocked(decimalSepBusy, decimalSepInflight) ||
      fieldWriteBlocked(groupingSepBusy, groupingSepInflight) ||
      fieldWriteBlocked(currencyCodeBusy, currencyCodeInflight) ||
      fieldWriteBlocked(currencyPatternBusy, currencyPatternInflight)
    );
  }

  function regionalFieldsBlocked(): boolean {
    return (
      fieldWriteBlocked(textDirBusy, textDirInflight) ||
      fieldWriteBlocked(firstDayBusy, firstDayInflight) ||
      fieldWriteBlocked(measurementBusy, measurementInflight) ||
      fieldWriteBlocked(defaultTzBusy, defaultTzInflight)
    );
  }

  function systemFieldsBlocked(): boolean {
    return (
      fieldWriteBlocked(numberingSystemBusy, numberingSystemInflight) ||
      fieldWriteBlocked(calendarBusy, calendarInflight) ||
      fieldWriteBlocked(statusBusy, statusInflight)
    );
  }

  function dedicatedWriteBlocked(): boolean {
    return (
      busy ||
      fieldsLocked ||
      inflight.current ||
      textFieldsBlocked() ||
      patternFieldsBlocked() ||
      currencyFieldsBlocked() ||
      regionalFieldsBlocked() ||
      systemFieldsBlocked()
    );
  }

  // #6952: the remaining start guards funnel through the per-field
  // canStart*Edit helpers in localeDetailSaveGuards. Each start path
  // previously inlined the same ~19-term OR chain (create-mode / detail /
  // dedicated busy fold, one flag per sibling editor), which pushed every
  // starter over the cyclomatic budget. The helpers keep the exact "every
  // other editor open, self excluded" semantics — except the measurement,
  // default-TZ, numbering-system, and calendar starters, whose inline chains
  // also name the self editor and keep blocking a restart. No behavior
  // change. startEnabledStatusEdit keeps its historic narrower sibling set
  // and stays inline.
  function startLabelEdit(): void {
    if (
      !canStartLabelEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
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
      isNew ||
      !detail ||
      !writeKey ||
      !labelEditing ||
      dedicatedWriteBlocked()
    ) {
      return;
    }
    const sent = localeLabelWrite(detail, labelDraft);
    if (sent === "blank") {
      setLabelError(LOC_LABEL_MSG.BLANK);
      setLabelNotice(null);
      return;
    }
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
    setError(null);
    setNotice(null);
    const previousShown = labelShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleLabel(sent, detail, saved);
      if (accepted == null) {
        setLabel(previousShown);
        setLabelShown(previousShown);
        setLabelError(LOC_LABEL_MSG.ERROR);
        setLabelNotice(null);
        return;
      }
      const nextDetail: LocaleDetail = { ...detail, label: accepted };
      setDetail(nextDetail);
      setLabel(accepted);
      setLabelShown(accepted);
      setLabelEditing(false);
      setLabelDraft("");
      setLabelNotice(LOC_LABEL_MSG.SAVED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setLabel(previousShown);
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
      !canStartDescriptionEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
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

  // #6803: save-guard + outcome splits keep handleDescriptionSave at/below
  // the arborist-metrics complexity thresholds. The readiness predicate
  // lives in localeDetailSaveGuards as a pure, unit-tested helper; each
  // outcome helper below owns one result (unchanged / rejected / applied /
  // failed) so the orchestrator stays a flat guard-clause sequence with no
  // nesting. No behavior change.
  function descriptionSaveBlocked(): boolean {
    const siblings: LocaleSiblingEditorsEditing = {
      labelEditing,
      datePatternEditing,
      timePatternEditing,
      dateTimePatternEditing,
      decimalSepEditing,
      groupingSepEditing,
      currencyCodeEditing,
      currencyPatternEditing,
      textDirEditing,
      firstDayEditing,
      measurementEditing,
      defaultTzEditing,
      numberingSystemEditing,
      calendarEditing,
      statusEditing,
    };
    return (
      !canSaveLocaleDescriptionEdit({
        isNew,
        hasDetail: detail != null,
        hasWriteKey: Boolean(writeKey),
        descriptionEditing,
        dedicatedBlocked: dedicatedWriteBlocked(),
        siblings,
      })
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
    setDescriptionError(LOC_DESC_MSG.ERROR);
    setDescriptionNotice(null);
  }

  function applyDescriptionSaved(nextDetail: LocaleDetail, accepted: string): void {
    setDetail(nextDetail);
    setDescription(accepted);
    setDescriptionShown(accepted);
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionNotice(accepted ? LOC_DESC_MSG.SAVED : LOC_DESC_MSG.CLEARED);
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
    const sent = localeDescriptionWrite(detail, descriptionDraft);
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
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleDescription(sent, detail, saved);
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

  // #6841: generic sibling-save guard shared by the thirteen field save
  // paths below. Each handler previously inlined the same ~20-term chain
  // (create-mode / detail / write-key / self preconditions, the dedicated
  // busy fold, one flag per sibling editor — some handlers even repeated
  // terms). Collecting the sixteen editor flags once and funneling the
  // readiness check through canSaveLocaleFieldEdit keeps every handler a
  // flat guard-clause sequence at/below the complexity budget.
  // handleLabelSave stays inline (5-term guard, already small) and
  // handleEnabledStatusSave keeps its historic narrower sibling set, so both
  // are out of scope here. No behavior change.
  function collectLocaleFieldEditors(): LocaleFieldEditorsEditing {
    return {
      labelEditing,
      descriptionEditing,
      datePatternEditing,
      timePatternEditing,
      dateTimePatternEditing,
      decimalSepEditing,
      groupingSepEditing,
      currencyCodeEditing,
      currencyPatternEditing,
      textDirEditing,
      firstDayEditing,
      measurementEditing,
      defaultTzEditing,
      numberingSystemEditing,
      calendarEditing,
      statusEditing,
    };
  }

  function localeFieldSaveBlocked(
    fieldEditing: boolean,
    self: keyof LocaleFieldEditorsEditing,
  ): boolean {
    return (
      !canSaveLocaleFieldEdit({
        isNew,
        hasDetail: detail != null,
        hasWriteKey: Boolean(writeKey),
        fieldEditing,
        dedicatedBlocked: dedicatedWriteBlocked(),
        siblingOpen: isLocaleOtherEditorOpen(collectLocaleFieldEditors(), self),
      })
    );
  }

  // #6888: pattern start guards funnel through the per-field
  // canStart*PatternEdit helpers in localeDetailSaveGuards. Each start path
  // previously inlined the same ~19-term OR chain (create-mode / detail /
  // dedicated busy fold, one flag per sibling editor), which pushed every
  // starter over the cyclomatic budget. The helpers keep the exact "every
  // other editor open, self excluded" semantics. No behavior change.
  function startDatePatternEdit(): void {
    if (
      !canStartDatePatternEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setDatePatternDraft(datePatternShown);
    setDatePatternError(null);
    setDatePatternNotice(null);
    setDatePatternEditing(true);
  }

  function cancelDatePatternEdit(): void {
    if (datePatternBusy || datePatternInflight.current) return;
    setDatePatternEditing(false);
    setDatePatternDraft("");
    setDatePatternError(null);
  }

  async function handleDatePatternSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(datePatternEditing, "datePatternEditing")) {
      return;
    }
    const sent = localeDatePatternWrite(detail, datePatternDraft);
    if (sent === "unchanged") {
      setDatePatternEditing(false);
      setDatePatternDraft("");
      setDatePatternError(null);
      return;
    }
    datePatternInflight.current = true;
    setDatePatternBusy(true);
    setBusy(true);
    setDatePatternError(null);
    setDatePatternNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = datePatternShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleDatePattern(sent, detail, saved);
      if (accepted == null) {
        setDatePatternShown(previousShown);
        setFmt((prev) => ({ ...prev, datePattern: previousShown }));
        setDatePatternError(LOC_DATE_MSG.ERROR);
        setDatePatternNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        datePattern: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setDatePatternShown(accepted);
      setFmt((prev) => ({ ...prev, datePattern: accepted }));
      setStoreFormat(true);
      setDatePatternEditing(false);
      setDatePatternDraft("");
      setDatePatternNotice(accepted ? LOC_DATE_MSG.SAVED : LOC_DATE_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setDatePatternShown(previousShown);
      setFmt((prev) => ({ ...prev, datePattern: previousShown }));
      setDatePatternError(panelErrMsg(err, datePatternSaveFallback(err)));
      setDatePatternNotice(null);
    } finally {
      datePatternInflight.current = false;
      setDatePatternBusy(false);
      setBusy(false);
    }
  }

  function startTimePatternEdit(): void {
    if (
      !canStartTimePatternEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setTimePatternDraft(timePatternShown);
    setTimePatternError(null);
    setTimePatternNotice(null);
    setTimePatternEditing(true);
  }

  function cancelTimePatternEdit(): void {
    if (timePatternBusy || timePatternInflight.current) return;
    setTimePatternEditing(false);
    setTimePatternDraft("");
    setTimePatternError(null);
  }

  async function handleTimePatternSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(timePatternEditing, "timePatternEditing")) {
      return;
    }
    const sent = localeTimePatternWrite(detail, timePatternDraft);
    if (sent === "unchanged") {
      setTimePatternEditing(false);
      setTimePatternDraft("");
      setTimePatternError(null);
      return;
    }
    timePatternInflight.current = true;
    setTimePatternBusy(true);
    setBusy(true);
    setTimePatternError(null);
    setTimePatternNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = timePatternShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleTimePattern(sent, detail, saved);
      if (accepted == null) {
        setTimePatternShown(previousShown);
        setFmt((prev) => ({ ...prev, timePattern: previousShown }));
        setTimePatternError(LOC_TIME_MSG.ERROR);
        setTimePatternNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        timePattern: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setTimePatternShown(accepted);
      setFmt((prev) => ({ ...prev, timePattern: accepted }));
      setStoreFormat(true);
      setTimePatternEditing(false);
      setTimePatternDraft("");
      setTimePatternNotice(accepted ? LOC_TIME_MSG.SAVED : LOC_TIME_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setTimePatternShown(previousShown);
      setFmt((prev) => ({ ...prev, timePattern: previousShown }));
      setTimePatternError(panelErrMsg(err, timePatternSaveFallback(err)));
      setTimePatternNotice(null);
    } finally {
      timePatternInflight.current = false;
      setTimePatternBusy(false);
      setBusy(false);
    }
  }

  function startDateTimePatternEdit(): void {
    if (
      !canStartDateTimePatternEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setDateTimePatternDraft(dateTimePatternShown);
    setDateTimePatternError(null);
    setDateTimePatternNotice(null);
    setDateTimePatternEditing(true);
  }

  function cancelDateTimePatternEdit(): void {
    if (dateTimePatternBusy || dateTimePatternInflight.current) return;
    setDateTimePatternEditing(false);
    setDateTimePatternDraft("");
    setDateTimePatternError(null);
  }

  async function handleDateTimePatternSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(dateTimePatternEditing, "dateTimePatternEditing")) {
      return;
    }
    const sent = localeDateTimePatternWrite(detail, dateTimePatternDraft);
    if (sent === "unchanged") {
      setDateTimePatternEditing(false);
      setDateTimePatternDraft("");
      setDateTimePatternError(null);
      return;
    }
    dateTimePatternInflight.current = true;
    setDateTimePatternBusy(true);
    setBusy(true);
    setDateTimePatternError(null);
    setDateTimePatternNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = dateTimePatternShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleDateTimePattern(sent, detail, saved);
      if (accepted == null) {
        setDateTimePatternShown(previousShown);
        setFmt((prev) => ({ ...prev, dateTimePattern: previousShown }));
        setDateTimePatternError(LOC_DATETIME_MSG.ERROR);
        setDateTimePatternNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        dateTimePattern: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setDateTimePatternShown(accepted);
      setFmt((prev) => ({ ...prev, dateTimePattern: accepted }));
      setStoreFormat(true);
      setDateTimePatternEditing(false);
      setDateTimePatternDraft("");
      setDateTimePatternNotice(accepted ? LOC_DATETIME_MSG.SAVED : LOC_DATETIME_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setDateTimePatternShown(previousShown);
      setFmt((prev) => ({ ...prev, dateTimePattern: previousShown }));
      setDateTimePatternError(panelErrMsg(err, dateTimePatternSaveFallback(err)));
      setDateTimePatternNotice(null);
    } finally {
      dateTimePatternInflight.current = false;
      setDateTimePatternBusy(false);
      setBusy(false);
    }
  }

  function startDecimalSepEdit(): void {
    if (
      !canStartDecimalSepEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setDecimalSepDraft(decimalSepShown);
    setDecimalSepError(null);
    setDecimalSepNotice(null);
    setDecimalSepEditing(true);
  }

  function cancelDecimalSepEdit(): void {
    if (decimalSepBusy || decimalSepInflight.current) return;
    setDecimalSepEditing(false);
    setDecimalSepDraft("");
    setDecimalSepError(null);
  }

  async function handleDecimalSepSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(decimalSepEditing, "decimalSepEditing")) {
      return;
    }
    const sent = localeDecimalSepWrite(detail, decimalSepDraft);
    if (sent === "unchanged") {
      setDecimalSepEditing(false);
      setDecimalSepDraft("");
      setDecimalSepError(null);
      return;
    }
    decimalSepInflight.current = true;
    setDecimalSepBusy(true);
    setBusy(true);
    setDecimalSepError(null);
    setDecimalSepNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = decimalSepShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleDecimalSep(sent, detail, saved);
      if (accepted == null) {
        setDecimalSepShown(previousShown);
        setFmt((prev) => ({ ...prev, decimalSep: previousShown }));
        setDecimalSepError(LOC_DECIMAL_MSG.ERROR);
        setDecimalSepNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        decimalSep: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setDecimalSepShown(accepted);
      setFmt((prev) => ({ ...prev, decimalSep: accepted }));
      setStoreFormat(true);
      setDecimalSepEditing(false);
      setDecimalSepDraft("");
      setDecimalSepNotice(accepted ? LOC_DECIMAL_MSG.SAVED : LOC_DECIMAL_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setDecimalSepShown(previousShown);
      setFmt((prev) => ({ ...prev, decimalSep: previousShown }));
      setDecimalSepError(panelErrMsg(err, decimalSepSaveFallback(err)));
      setDecimalSepNotice(null);
    } finally {
      decimalSepInflight.current = false;
      setDecimalSepBusy(false);
      setBusy(false);
    }
  }

  function startGroupingSepEdit(): void {
    if (
      !canStartGroupingSepEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setGroupingSepDraft(groupingSepShown);
    setGroupingSepError(null);
    setGroupingSepNotice(null);
    setGroupingSepEditing(true);
  }

  function cancelGroupingSepEdit(): void {
    if (groupingSepBusy || groupingSepInflight.current) return;
    setGroupingSepEditing(false);
    setGroupingSepDraft("");
    setGroupingSepError(null);
  }

  async function handleGroupingSepSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(groupingSepEditing, "groupingSepEditing")) {
      return;
    }
    const sent = localeGroupingSepWrite(detail, groupingSepDraft);
    if (sent === "unchanged") {
      setGroupingSepEditing(false);
      setGroupingSepDraft("");
      setGroupingSepError(null);
      return;
    }
    groupingSepInflight.current = true;
    setGroupingSepBusy(true);
    setBusy(true);
    setGroupingSepError(null);
    setGroupingSepNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = groupingSepShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleGroupingSep(sent, detail, saved);
      if (accepted == null) {
        setGroupingSepShown(previousShown);
        setFmt((prev) => ({ ...prev, groupingSep: previousShown }));
        setGroupingSepError(LOC_GROUPING_MSG.ERROR);
        setGroupingSepNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        groupingSep: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setGroupingSepShown(accepted);
      setFmt((prev) => ({ ...prev, groupingSep: accepted }));
      setStoreFormat(true);
      setGroupingSepEditing(false);
      setGroupingSepDraft("");
      setGroupingSepNotice(accepted ? LOC_GROUPING_MSG.SAVED : LOC_GROUPING_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setGroupingSepShown(previousShown);
      setFmt((prev) => ({ ...prev, groupingSep: previousShown }));
      setGroupingSepError(panelErrMsg(err, groupingSepSaveFallback(err)));
      setGroupingSepNotice(null);
    } finally {
      groupingSepInflight.current = false;
      setGroupingSepBusy(false);
      setBusy(false);
    }
  }

  function startCurrencyCodeEdit(): void {
    if (
      !canStartCurrencyCodeEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setCurrencyCodeDraft(currencyCodeShown);
    setCurrencyCodeError(null);
    setCurrencyCodeNotice(null);
    setCurrencyCodeEditing(true);
  }

  function cancelCurrencyCodeEdit(): void {
    if (currencyCodeBusy || currencyCodeInflight.current) return;
    setCurrencyCodeEditing(false);
    setCurrencyCodeDraft("");
    setCurrencyCodeError(null);
  }

  async function handleCurrencyCodeSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(currencyCodeEditing, "currencyCodeEditing")) {
      return;
    }
    const sent = localeCurrencyCodeWrite(detail, currencyCodeDraft);
    if (sent === "unchanged") {
      setCurrencyCodeEditing(false);
      setCurrencyCodeDraft("");
      setCurrencyCodeError(null);
      return;
    }
    currencyCodeInflight.current = true;
    setCurrencyCodeBusy(true);
    setBusy(true);
    setCurrencyCodeError(null);
    setCurrencyCodeNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = currencyCodeShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleCurrencyCode(sent, detail, saved);
      if (accepted == null) {
        setCurrencyCodeShown(previousShown);
        setFmt((prev) => ({ ...prev, currencyCode: previousShown }));
        setCurrencyCodeError(LOC_CURRENCY_MSG.ERROR);
        setCurrencyCodeNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        currencyCode: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setCurrencyCodeShown(accepted);
      setFmt((prev) => ({ ...prev, currencyCode: accepted }));
      setStoreFormat(true);
      setCurrencyCodeEditing(false);
      setCurrencyCodeDraft("");
      setCurrencyCodeNotice(accepted ? LOC_CURRENCY_MSG.SAVED : LOC_CURRENCY_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setCurrencyCodeShown(previousShown);
      setFmt((prev) => ({ ...prev, currencyCode: previousShown }));
      setCurrencyCodeError(panelErrMsg(err, currencyCodeSaveFallback(err)));
      setCurrencyCodeNotice(null);
    } finally {
      currencyCodeInflight.current = false;
      setCurrencyCodeBusy(false);
      setBusy(false);
    }
  }


  function startCurrencyPatternEdit(): void {
    if (
      !canStartCurrencyPatternEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setCurrencyPatternDraft(currencyPatternShown);
    setCurrencyPatternError(null);
    setCurrencyPatternNotice(null);
    setCurrencyPatternEditing(true);
  }

  function cancelCurrencyPatternEdit(): void {
    if (currencyPatternBusy || currencyPatternInflight.current) return;
    setCurrencyPatternEditing(false);
    setCurrencyPatternDraft("");
    setCurrencyPatternError(null);
  }

  async function handleCurrencyPatternSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(currencyPatternEditing, "currencyPatternEditing")) {
      return;
    }
    const sent = localeCurrencyPatternWrite(detail, currencyPatternDraft);
    if (sent === "unchanged") {
      setCurrencyPatternEditing(false);
      setCurrencyPatternDraft("");
      setCurrencyPatternError(null);
      return;
    }
    currencyPatternInflight.current = true;
    setCurrencyPatternBusy(true);
    setBusy(true);
    setCurrencyPatternError(null);
    setCurrencyPatternNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = currencyPatternShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleCurrencyPattern(sent, detail, saved);
      if (accepted == null) {
        setCurrencyPatternShown(previousShown);
        setFmt((prev) => ({ ...prev, currencyPattern: previousShown }));
        setCurrencyPatternError(LOC_CUR_PAT_MSG.ERROR);
        setCurrencyPatternNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        currencyPattern: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setCurrencyPatternShown(accepted);
      setFmt((prev) => ({ ...prev, currencyPattern: accepted }));
      setStoreFormat(true);
      setCurrencyPatternEditing(false);
      setCurrencyPatternDraft("");
      setCurrencyPatternNotice(accepted ? LOC_CUR_PAT_MSG.SAVED : LOC_CUR_PAT_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setCurrencyPatternShown(previousShown);
      setFmt((prev) => ({ ...prev, currencyPattern: previousShown }));
      setCurrencyPatternError(panelErrMsg(err, currencyPatternSaveFallback(err)));
      setCurrencyPatternNotice(null);
    } finally {
      currencyPatternInflight.current = false;
      setCurrencyPatternBusy(false);
      setBusy(false);
    }
  }

  function startTextDirEdit(): void {
    if (
      !canStartTextDirEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setTextDirDraft(textDirShown);
    setTextDirError(null);
    setTextDirNotice(null);
    setTextDirEditing(true);
  }

  function cancelTextDirEdit(): void {
    if (textDirBusy || textDirInflight.current) return;
    setTextDirEditing(false);
    setTextDirDraft("");
    setTextDirError(null);
  }

  async function handleTextDirSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(textDirEditing, "textDirEditing")) {
      return;
    }
    const sent = localeTextDirWrite(detail, textDirDraft);
    if (sent === "invalid") {
      setTextDirError(LOC_TEXT_DIR_MSG.INVALID);
      setTextDirNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setTextDirEditing(false);
      setTextDirDraft("");
      setTextDirError(null);
      return;
    }
    textDirInflight.current = true;
    setTextDirBusy(true);
    setBusy(true);
    setTextDirError(null);
    setTextDirNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = textDirShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleTextDir(sent, detail, saved);
      if (accepted == null) {
        setTextDirShown(previousShown);
        setFmt((prev) => ({ ...prev, textDir: previousShown }));
        setTextDirError(LOC_TEXT_DIR_MSG.ERROR);
        setTextDirNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        textDir: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setTextDirShown(accepted);
      setFmt((prev) => ({ ...prev, textDir: accepted }));
      setStoreFormat(true);
      setTextDirEditing(false);
      setTextDirDraft("");
      setTextDirNotice(accepted ? LOC_TEXT_DIR_MSG.SAVED : LOC_TEXT_DIR_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setTextDirShown(previousShown);
      setFmt((prev) => ({ ...prev, textDir: previousShown }));
      setTextDirError(panelErrMsg(err, textDirSaveFallback(err)));
      setTextDirNotice(null);
    } finally {
      textDirInflight.current = false;
      setTextDirBusy(false);
      setBusy(false);
    }
  }

  function startEnabledStatusEdit(): void {
    if (
      isNew ||
      !detail ||
      dedicatedWriteBlocked() ||
      labelEditing ||
      descriptionEditing ||
      datePatternEditing ||
      timePatternEditing ||
      dateTimePatternEditing ||
      decimalSepEditing ||
      groupingSepEditing ||
      currencyCodeEditing ||
      currencyPatternEditing ||
      textDirEditing
    ) {
      return;
    }
    setStatusDraft(statusShown || "active");
    setStatusError(null);
    setStatusNotice(null);
    setStatusEditing(true);
  }

  function cancelEnabledStatusEdit(): void {
    if (statusBusy || statusInflight.current) return;
    setStatusEditing(false);
    setStatusDraft(statusShown || "active");
    setStatusError(null);
  }

  async function handleEnabledStatusSave(): Promise<void> {
    if (
      isNew ||
      !detail ||
      !writeKey ||
      !statusEditing ||
      dedicatedWriteBlocked() ||
      labelEditing ||
      descriptionEditing ||
      datePatternEditing ||
      timePatternEditing ||
      dateTimePatternEditing ||
      decimalSepEditing ||
      groupingSepEditing ||
      currencyCodeEditing ||
      currencyPatternEditing ||
      textDirEditing
    ) {
      return;
    }
    const sent = localeEnabledStatusWrite(detail, statusDraft);
    if (sent === "invalid") {
      setStatusError(LOC_STATUS_MSG.INVALID);
      setStatusNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setStatusEditing(false);
      setStatusDraft(statusShown || "active");
      setStatusError(null);
      return;
    }
    statusInflight.current = true;
    setStatusBusy(true);
    setBusy(true);
    setStatusError(null);
    setStatusNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = statusShown || "active";
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleEnabledStatus(sent, detail, saved);
      if (accepted == null) {
        setStatus(previousShown);
        setStatusShown(previousShown);
        setStatusError(LOC_STATUS_MSG.ERROR);
        setStatusNotice(null);
        return;
      }
      const nextDetail: LocaleDetail = { ...detail, status: accepted };
      setDetail(nextDetail);
      setStatus(accepted);
      setStatusShown(accepted);
      setStatusEditing(false);
      setStatusDraft(accepted);
      setStatusNotice(LOC_STATUS_MSG.SAVED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setStatus(previousShown);
      setStatusShown(previousShown);
      setStatusError(panelErrMsg(err, enabledStatusSaveFallback(err)));
      setStatusNotice(null);
    } finally {
      statusInflight.current = false;
      setStatusBusy(false);
      setBusy(false);
    }
  }


  function startFirstDayEdit(): void {
    if (
      !canStartFirstDayEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setFirstDayDraft(firstDayShown);
    setFirstDayError(null);
    setFirstDayNotice(null);
    setFirstDayEditing(true);
  }

  function cancelFirstDayEdit(): void {
    if (firstDayBusy || firstDayInflight.current) return;
    setFirstDayEditing(false);
    setFirstDayDraft("");
    setFirstDayError(null);
  }

  async function handleFirstDaySave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(firstDayEditing, "firstDayEditing")) {
      return;
    }
    const sent = localeFirstDayOfWeekWrite(detail, firstDayDraft);
    if (sent === "invalid") {
      setFirstDayError(LOC_FIRST_DAY_MSG.INVALID);
      setFirstDayNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setFirstDayEditing(false);
      setFirstDayDraft("");
      setFirstDayError(null);
      return;
    }
    firstDayInflight.current = true;
    setFirstDayBusy(true);
    setBusy(true);
    setFirstDayError(null);
    setFirstDayNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = firstDayShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleFirstDayOfWeek(sent, detail, saved);
      if (accepted == null) {
        setFirstDayShown(previousShown);
        setFmt((prev) => ({
          ...prev,
          firstDayOfWeek: previousShown === "" ? undefined : Number(previousShown),
        }));
        setFirstDayError(LOC_FIRST_DAY_MSG.ERROR);
        setFirstDayNotice(null);
        return;
      }
      const nextDay = accepted === "" ? undefined : Number(accepted);
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        firstDayOfWeek: accepted === "" ? null : nextDay,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setFirstDayShown(accepted);
      setFmt((prev) => ({ ...prev, firstDayOfWeek: nextDay }));
      setStoreFormat(true);
      setFirstDayEditing(false);
      setFirstDayDraft("");
      setFirstDayNotice(accepted ? LOC_FIRST_DAY_MSG.SAVED : LOC_FIRST_DAY_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setFirstDayShown(previousShown);
      setFmt((prev) => ({
        ...prev,
        firstDayOfWeek: previousShown === "" ? undefined : Number(previousShown),
      }));
      setFirstDayError(panelErrMsg(err, firstDaySaveFallback(err)));
      setFirstDayNotice(null);
    } finally {
      firstDayInflight.current = false;
      setFirstDayBusy(false);
      setBusy(false);
    }
  }


  function startMeasurementEdit(): void {
    if (
      !canStartMeasurementEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setMeasurementDraft(measurementShown);
    setMeasurementError(null);
    setMeasurementNotice(null);
    setMeasurementEditing(true);
  }

  function cancelMeasurementEdit(): void {
    if (measurementBusy || measurementInflight.current) return;
    setMeasurementEditing(false);
    setMeasurementDraft("");
    setMeasurementError(null);
  }

  async function handleMeasurementSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(measurementEditing, "measurementEditing")) {
      return;
    }
    const sent = localeMeasurementSystemWrite(detail, measurementDraft);
    if (sent === "invalid") {
      setMeasurementError(LOC_MEASURE_MSG.INVALID);
      setMeasurementNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setMeasurementEditing(false);
      setMeasurementDraft("");
      setMeasurementError(null);
      return;
    }
    measurementInflight.current = true;
    setMeasurementBusy(true);
    setBusy(true);
    setMeasurementError(null);
    setMeasurementNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = measurementShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleMeasurementSystem(sent, detail, saved);
      if (accepted == null) {
        setMeasurementShown(previousShown);
        setFmt((prev) => ({ ...prev, measurementSystem: previousShown }));
        setMeasurementError(LOC_MEASURE_MSG.ERROR);
        setMeasurementNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        measurementSystem: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setMeasurementShown(accepted);
      setFmt((prev) => ({ ...prev, measurementSystem: accepted }));
      setStoreFormat(true);
      setMeasurementEditing(false);
      setMeasurementDraft("");
      setMeasurementNotice(accepted ? LOC_MEASURE_MSG.SAVED : LOC_MEASURE_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setMeasurementShown(previousShown);
      setFmt((prev) => ({ ...prev, measurementSystem: previousShown }));
      setMeasurementError(panelErrMsg(err, measurementSaveFallback(err)));
      setMeasurementNotice(null);
    } finally {
      measurementInflight.current = false;
      setMeasurementBusy(false);
      setBusy(false);
    }
  }

  function startDefaultTzEdit(): void {
    if (
      !canStartDefaultTzEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setDefaultTzDraft(defaultTzShown);
    setDefaultTzError(null);
    setDefaultTzNotice(null);
    setDefaultTzEditing(true);
  }

  function cancelDefaultTzEdit(): void {
    if (defaultTzBusy || defaultTzInflight.current) return;
    setDefaultTzEditing(false);
    setDefaultTzDraft("");
    setDefaultTzError(null);
  }

  async function handleDefaultTzSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(defaultTzEditing, "defaultTzEditing")) {
      return;
    }
    const sent = localeDefaultTzWrite(detail, defaultTzDraft);
    if (sent === "invalid") {
      setDefaultTzError(LOC_DEFAULT_TZ_MSG.INVALID);
      setDefaultTzNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setDefaultTzEditing(false);
      setDefaultTzDraft("");
      setDefaultTzError(null);
      return;
    }
    defaultTzInflight.current = true;
    setDefaultTzBusy(true);
    setBusy(true);
    setDefaultTzError(null);
    setDefaultTzNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = defaultTzShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleDefaultTz(sent, detail, saved);
      if (accepted == null) {
        setDefaultTzShown(previousShown);
        setFmt((prev) => ({ ...prev, defaultTz: previousShown }));
        setDefaultTzError(LOC_DEFAULT_TZ_MSG.ERROR);
        setDefaultTzNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        defaultTz: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setDefaultTzShown(accepted);
      setFmt((prev) => ({ ...prev, defaultTz: accepted }));
      setStoreFormat(true);
      setDefaultTzEditing(false);
      setDefaultTzDraft("");
      setDefaultTzNotice(accepted ? LOC_DEFAULT_TZ_MSG.SAVED : LOC_DEFAULT_TZ_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setDefaultTzShown(previousShown);
      setFmt((prev) => ({ ...prev, defaultTz: previousShown }));
      setDefaultTzError(panelErrMsg(err, defaultTzSaveFallback(err)));
      setDefaultTzNotice(null);
    } finally {
      defaultTzInflight.current = false;
      setDefaultTzBusy(false);
      setBusy(false);
    }
  }

  function startNumberingSystemEdit(): void {
    if (
      !canStartNumberingSystemEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setNumberingSystemDraft(numberingSystemShown);
    setNumberingSystemError(null);
    setNumberingSystemNotice(null);
    setNumberingSystemEditing(true);
  }

  function cancelNumberingSystemEdit(): void {
    if (numberingSystemBusy || numberingSystemInflight.current) return;
    setNumberingSystemEditing(false);
    setNumberingSystemDraft("");
    setNumberingSystemError(null);
  }

  async function handleNumberingSystemSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(numberingSystemEditing, "numberingSystemEditing")) {
      return;
    }
    const sent = localeNumberingSystemWrite(detail, numberingSystemDraft);
    if (sent === "invalid") {
      setNumberingSystemError(LOC_NUMBERING_SYSTEM_MSG.INVALID);
      setNumberingSystemNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setNumberingSystemEditing(false);
      setNumberingSystemDraft("");
      setNumberingSystemError(null);
      return;
    }
    numberingSystemInflight.current = true;
    setNumberingSystemBusy(true);
    setBusy(true);
    setNumberingSystemError(null);
    setNumberingSystemNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = numberingSystemShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleNumberingSystem(sent, detail, saved);
      if (accepted == null) {
        setNumberingSystemShown(previousShown);
        setFmt((prev) => ({ ...prev, numberingSystem: previousShown }));
        setNumberingSystemError(LOC_NUMBERING_SYSTEM_MSG.ERROR);
        setNumberingSystemNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        numberingSystem: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setNumberingSystemShown(accepted);
      setFmt((prev) => ({ ...prev, numberingSystem: accepted }));
      setStoreFormat(true);
      setNumberingSystemEditing(false);
      setNumberingSystemDraft("");
      setNumberingSystemNotice(
        accepted ? LOC_NUMBERING_SYSTEM_MSG.SAVED : LOC_NUMBERING_SYSTEM_MSG.CLEARED,
      );
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setNumberingSystemShown(previousShown);
      setFmt((prev) => ({ ...prev, numberingSystem: previousShown }));
      setNumberingSystemError(panelErrMsg(err, numberingSystemSaveFallback(err)));
      setNumberingSystemNotice(null);
    } finally {
      numberingSystemInflight.current = false;
      setNumberingSystemBusy(false);
      setBusy(false);
    }
  }

  function startCalendarEdit(): void {
    if (
      !canStartCalendarEdit({
        isNew,
        hasDetail: detail != null,
        dedicatedBlocked: dedicatedWriteBlocked(),
        editing: collectLocaleFieldEditors(),
      })
    ) {
      return;
    }
    setCalendarDraft(calendarShown);
    setCalendarError(null);
    setCalendarNotice(null);
    setCalendarEditing(true);
  }

  function cancelCalendarEdit(): void {
    if (calendarBusy || calendarInflight.current) return;
    setCalendarEditing(false);
    setCalendarDraft("");
    setCalendarError(null);
  }

  async function handleCalendarSave(): Promise<void> {
    if (!detail || localeFieldSaveBlocked(calendarEditing, "calendarEditing")) {
      return;
    }
    const sent = localeCalendarWrite(detail, calendarDraft);
    if (sent === "invalid") {
      setCalendarError(LOC_CALENDAR_MSG.INVALID);
      setCalendarNotice(null);
      return;
    }
    if (sent === "unchanged") {
      setCalendarEditing(false);
      setCalendarDraft("");
      setCalendarError(null);
      return;
    }
    calendarInflight.current = true;
    setCalendarBusy(true);
    setBusy(true);
    setCalendarError(null);
    setCalendarNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = calendarShown;
    try {
      const saved = await updateLocale(writeKey, sent);
      const accepted = savedLocaleCalendar(sent, detail, saved);
      if (accepted == null) {
        setCalendarShown(previousShown);
        setFmt((prev) => ({ ...prev, calendar: previousShown }));
        setCalendarError(LOC_CALENDAR_MSG.ERROR);
        setCalendarNotice(null);
        return;
      }
      const nextFormat: LocaleFormatSummary = {
        ...(detail.format || {}),
        calendar: accepted,
      };
      const nextDetail: LocaleDetail = {
        ...detail,
        hasFormatProfile: true,
        format: nextFormat,
      };
      setDetail(nextDetail);
      setCalendarShown(accepted);
      setFmt((prev) => ({ ...prev, calendar: accepted }));
      setStoreFormat(true);
      setCalendarEditing(false);
      setCalendarDraft("");
      setCalendarNotice(
        accepted ? LOC_CALENDAR_MSG.SAVED : LOC_CALENDAR_MSG.CLEARED,
      );
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setCalendarShown(previousShown);
      setFmt((prev) => ({ ...prev, calendar: previousShown }));
      setCalendarError(panelErrMsg(err, calendarSaveFallback(err)));
      setCalendarNotice(null);
    } finally {
      calendarInflight.current = false;
      setCalendarBusy(false);
      setBusy(false);
    }
  }

  function dedicatedInflight(): boolean {
    return (
      descriptionInflight.current ||
      labelInflight.current ||
      datePatternInflight.current ||
      timePatternInflight.current ||
      dateTimePatternInflight.current ||
      decimalSepInflight.current ||
      groupingSepInflight.current ||
      currencyCodeInflight.current ||
      currencyPatternInflight.current ||
      textDirInflight.current ||
      firstDayInflight.current ||
      measurementInflight.current ||
      statusInflight.current
    );
  }

  function applySavedLocaleEditor(saved: LocaleDetail): void {
    setLanguage(saved.languageString || language);
    setLabel(saved.label || label);
    setLabelShown(storedLocaleLabel(saved.label || label));
    setLabelDraft("");
    setLabelEditing(false);
    setLabelError(null);
    setLabelNotice(null);
    setDescription(saved.description || "");
    setDescriptionShown(storedLocaleDescription(saved.description));
    setDescriptionDraft("");
    setDescriptionEditing(false);
    setDescriptionError(null);
    setDescriptionNotice(null);
    setDatePatternShown(storedLocaleDatePattern(saved.format?.datePattern));
    setDatePatternDraft("");
    setDatePatternEditing(false);
    setDatePatternError(null);
    setDatePatternNotice(null);
    setTimePatternShown(storedLocaleTimePattern(saved.format?.timePattern));
    setTimePatternDraft("");
    setTimePatternEditing(false);
    setTimePatternError(null);
    setTimePatternNotice(null);
    setDateTimePatternShown(storedLocaleDateTimePattern(saved.format?.dateTimePattern));
    setDateTimePatternDraft("");
    setDateTimePatternEditing(false);
    setDateTimePatternError(null);
    setDateTimePatternNotice(null);
    setDecimalSepShown(storedLocaleDecimalSep(saved.format?.decimalSep));
    setDecimalSepDraft("");
    setDecimalSepEditing(false);
    setDecimalSepError(null);
    setDecimalSepNotice(null);
    setGroupingSepShown(storedLocaleGroupingSep(saved.format?.groupingSep));
    setGroupingSepDraft("");
    setGroupingSepEditing(false);
    setGroupingSepError(null);
    setGroupingSepNotice(null);
    setCurrencyCodeShown(storedLocaleCurrencyCode(saved.format?.currencyCode));
    setCurrencyCodeDraft("");
    setCurrencyCodeEditing(false);
    setCurrencyCodeError(null);
    setCurrencyCodeNotice(null);
    setCurrencyPatternShown(storedLocaleCurrencyPattern(saved.format?.currencyPattern));
    setCurrencyPatternDraft("");
    setCurrencyPatternEditing(false);
    setCurrencyPatternError(null);
    setCurrencyPatternNotice(null);
    setTextDirShown(storedLocaleTextDir(saved.format?.textDir));
    setTextDirDraft("");
    setTextDirEditing(false);
    setTextDirError(null);
    setTextDirNotice(null);
    setFirstDayShown(storedLocaleFirstDayOfWeek(saved.format?.firstDayOfWeek));
    setFirstDayDraft("");
    setFirstDayEditing(false);
    setFirstDayError(null);
    setFirstDayNotice(null);
    setMeasurementShown(storedLocaleMeasurementSystem(saved.format?.measurementSystem));
    setMeasurementDraft("");
    setMeasurementEditing(false);
    setMeasurementError(null);
    setMeasurementNotice(null);
    setDefaultTzShown(storedLocaleDefaultTz(saved.format?.defaultTz));
    setDefaultTzDraft("");
    setDefaultTzEditing(false);
    setDefaultTzError(null);
    setDefaultTzNotice(null);
    setNumberingSystemShown(storedLocaleNumberingSystem(saved.format?.numberingSystem));
    setNumberingSystemDraft("");
    setNumberingSystemEditing(false);
    setNumberingSystemError(null);
    setNumberingSystemNotice(null);
    setCalendarShown(storedLocaleCalendar(saved.format?.calendar));
    setCalendarDraft("");
    setCalendarEditing(false);
    setCalendarError(null);
    setCalendarNotice(null);
    setStatus(saved.status || status);
    setStatusShown(storedLocaleEnabledStatus(saved.status) || status);
    setStatusDraft("active");
    setStatusEditing(false);
    setStatusError(null);
    setStatusNotice(null);
    setBaseLocale(Boolean(saved.baseLocale));
    setContentUsable(saved.contentUsable !== false);
    setStoreFormat(Boolean(saved.hasFormatProfile) || Boolean(saved.format));
    setFmt(formatFromDetail(saved));
  }

  function handleEdit(): void {
    if (isNew || detail == null || busy || inflight.current) return;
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
      applySavedLocaleEditor(detail);
    }
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
  }

  async function handleSave(): Promise<void> {
    if (!canSave || inflight.current || dedicatedInflight()) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const wasNew = isNew;
      const saved =
        isNew || !writeKey
          ? await createLocale(writeBody())
          : await updateLocale(writeKey, writeBody());
      setDetail(saved);
      if (isNew) {
        setCreatedKey(
          saved.languageString ||
            (saved.id != null ? String(saved.id) : normalizeLanguageString(language)),
        );
      }
      applySavedLocaleEditor(saved);
      if (wasNew) {
        setNotice(DEV_MSG.LOC_SAVED);
      } else {
        const savedAt = new Date().toISOString();
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
      }
      onSaved?.(saved);
    } catch (err: unknown) {
      if (!isNew && isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(panelErrMsg(err, localeSaveFallback(err, isNew)));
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

  async function handleDelete(): Promise<void> {
    if (isNew || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteLocale(writeKey);
      setNotice(DEV_MSG.LOC_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      setError(panelErrMsg(err, localeDeleteFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const title = isNew
    ? DEV_MSG.LOC_NEW
    : detail?.label || detail?.languageString || idOrLang || DEV_MSG.LOC_EDIT;

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks inside DeveloperObjectEditor tabs below, so every
  // panel-specific field/action testid is unchanged between modes.
  const locLanguageInput = (
    <div style={fieldStyle}>
      <label htmlFor="loc-language">{DEV_MSG.LOC_FORM_LANG}</label>
      <input
        id="loc-language"
        data-testid="developer-loc-language"
        style={{ ...inputStyle, fontFamily: "monospace" }}
        value={language}
        disabled={!isNew || busy}
        onChange={(e) => setLanguage(e.target.value)}
        autoComplete="off"
      />
      {!isNew ? (
        <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
          {DEV_MSG.LOC_LANG_READONLY}
        </span>
      ) : null}
    </div>
  );
  const locLabelInput = (
    <div style={fieldStyle}>
      <label htmlFor="loc-label">{DEV_MSG.LOC_FORM_LABEL}</label>
      <input
        id="loc-label"
        data-testid="developer-loc-label"
        style={inputStyle}
        value={label}
        disabled={busy || fieldsLocked || labelBusy}
        onChange={(e) => setLabel(e.target.value)}
      />
    </div>
  );
  const locDescriptionInput = (
    <div style={fieldStyle}>
      <label htmlFor="loc-desc">{DEV_MSG.LOC_FORM_DESCRIPTION}</label>
      <input
        id="loc-desc"
        data-testid="developer-loc-description"
        style={inputStyle}
        value={description}
        disabled={busy || fieldsLocked || descriptionBusy}
        onChange={(e) => setDescription(e.target.value)}
      />
    </div>
  );
  const locStatusField = (
    <div style={fieldStyle}>
      <label htmlFor="loc-status">{DEV_MSG.LOC_FORM_STATUS}</label>
      <select
        id="loc-status"
        data-testid="developer-loc-status"
        style={inputStyle}
        value={status}
        disabled={busy || fieldsLocked}
        onChange={(e) => setStatus(e.target.value)}
      >
        <option value="active">{DEV_MSG.LOC_STATUS_ACTIVE}</option>
        <option value="inactive">{DEV_MSG.LOC_STATUS_INACTIVE}</option>
      </select>
    </div>
  );
  const locBaseFlag = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "8px",
        marginBottom: "12px",
      }}
    >
      <input
        id="loc-base"
        type="checkbox"
        data-testid="developer-loc-base"
        checked={baseLocale}
        disabled={busy || fieldsLocked}
        onChange={(e) => setBaseLocale(e.target.checked)}
      />
      <label htmlFor="loc-base">{DEV_MSG.LOC_FORM_BASE}</label>
    </div>
  );
  const locContentUsableFlag = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "8px",
        marginBottom: "12px",
      }}
    >
      <input
        id="loc-content-usable"
        type="checkbox"
        data-testid="developer-loc-content-usable"
        checked={contentUsable}
        disabled={busy || fieldsLocked}
        onChange={(e) => setContentUsable(e.target.checked)}
      />
      <label htmlFor="loc-content-usable">
        {DEV_MSG.LOC_FORM_CONTENT_USABLE}
      </label>
    </div>
  );
  const locSaveRow = (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
      <button
        type="button"
        data-testid="developer-loc-save"
        aria-label={DEV_MSG.LOC_SAVE}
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
        {DEV_MSG.LOC_SAVE}
      </button>
      <button
        type="button"
        data-testid="developer-loc-cancel"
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
        {DEV_MSG.LOC_CANCEL}
      </button>
      {!isNew && writeKey ? (
        <button
          type="button"
          data-testid="developer-loc-delete"
          aria-label={DEV_MSG.LOC_DELETE}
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
          {DEV_MSG.LOC_DELETE}
        </button>
      ) : null}
    </div>
  );
  const locFormatSection = (
    <section style={{ marginBottom: "16px" }} data-testid="developer-loc-format">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.LOC_FORMAT}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {DEV_MSG.LOC_FORMAT_HINT}
      </p>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          marginBottom: "12px",
        }}
      >
        <input
          id="loc-format-enable"
          type="checkbox"
          data-testid="developer-loc-format-enable"
          checked={storeFormat}
          disabled={busy || fieldsLocked}
          onChange={(e) => setStoreFormat(e.target.checked)}
        />
        <label htmlFor="loc-format-enable">{DEV_MSG.LOC_FORMAT_ENABLE}</label>
      </div>
      {storeFormat ? (
        <div data-testid="developer-loc-format-grid">
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-dir">{DEV_MSG.LOC_FMT_DIR}</label>
            <select
              id="loc-fmt-dir"
              data-testid="developer-loc-fmt-dir"
              style={inputStyle}
              value={fmt.textDir || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, textDir: e.target.value })}
            >
              <option value=""></option>
              <option value="ltr">ltr</option>
              <option value="rtl">rtl</option>
            </select>
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-date">{DEV_MSG.LOC_FMT_DATE}</label>
            <input
              id="loc-fmt-date"
              data-testid="developer-loc-fmt-date"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.datePattern || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, datePattern: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-time">{DEV_MSG.LOC_FMT_TIME}</label>
            <input
              id="loc-fmt-time"
              data-testid="developer-loc-fmt-time"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.timePattern || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, timePattern: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-datetime">{DEV_MSG.LOC_FMT_DATETIME}</label>
            <input
              id="loc-fmt-datetime"
              data-testid="developer-loc-fmt-datetime"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.dateTimePattern || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, dateTimePattern: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-decimal">{DEV_MSG.LOC_FMT_DECIMAL}</label>
            <input
              id="loc-fmt-decimal"
              data-testid="developer-loc-fmt-decimal"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.decimalSep || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, decimalSep: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-grouping">{DEV_MSG.LOC_FMT_GROUPING}</label>
            <input
              id="loc-fmt-grouping"
              data-testid="developer-loc-fmt-grouping"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.groupingSep || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, groupingSep: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-currency-code">{DEV_MSG.LOC_FMT_CURRENCY_CODE}</label>
            <input
              id="loc-fmt-currency-code"
              data-testid="developer-loc-fmt-currency-code"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.currencyCode || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, currencyCode: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-currency-pattern">
              {DEV_MSG.LOC_FMT_CURRENCY_PATTERN}
            </label>
            <input
              id="loc-fmt-currency-pattern"
              data-testid="developer-loc-fmt-currency-pattern"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.currencyPattern || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, currencyPattern: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-first-day">{DEV_MSG.LOC_FMT_FIRST_DAY}</label>
            <input
              id="loc-fmt-first-day"
              data-testid="developer-loc-fmt-first-day"
              type="number"
              min={1}
              max={7}
              style={inputStyle}
              value={fmt.firstDayOfWeek != null ? String(fmt.firstDayOfWeek) : ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => {
                const raw = e.target.value;
                setFmt({
                  ...fmt,
                  firstDayOfWeek: raw === "" ? undefined : Number(raw),
                });
              }}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-measure">{DEV_MSG.LOC_FMT_MEASURE}</label>
            <select
              id="loc-fmt-measure"
              data-testid="developer-loc-fmt-measure"
              style={inputStyle}
              value={fmt.measurementSystem || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, measurementSystem: e.target.value })}
            >
              <option value=""></option>
              <option value="us">us</option>
              <option value="uk">uk</option>
              <option value="metric">metric</option>
            </select>
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-tz">{DEV_MSG.LOC_FMT_TZ}</label>
            <input
              id="loc-fmt-tz"
              data-testid="developer-loc-fmt-tz"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={fmt.defaultTz || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, defaultTz: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-numbering">{DEV_MSG.LOC_FMT_NUMBERING}</label>
            <input
              id="loc-fmt-numbering"
              data-testid="developer-loc-fmt-numbering"
              style={inputStyle}
              value={fmt.numberingSystem || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, numberingSystem: e.target.value })}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="loc-fmt-calendar">{DEV_MSG.LOC_FMT_CALENDAR}</label>
            <input
              id="loc-fmt-calendar"
              data-testid="developer-loc-fmt-calendar"
              style={inputStyle}
              value={fmt.calendar || ""}
              disabled={busy || fieldsLocked}
              onChange={(e) => setFmt({ ...fmt, calendar: e.target.value })}
            />
          </div>
        </div>
      ) : (
        <p
          style={{ color: catalogColors.empty }}
          data-testid="developer-loc-format-empty"
        >
          {isNew ? DEV_MSG.LOC_FORMAT_EMPTY : DEV_MSG.LOC_FORMAT_CLEAR_HINT}
        </p>
      )}
    </section>
  );

  if (isNew) {
    return (
      <div data-testid="developer-loc-detail">
        {error ? (
          <div role="alert" data-testid="developer-loc-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div data-testid="developer-loc-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div data-testid="developer-loc-detail-loading">{DEV_MSG.LOC_DETAIL_LOADING}</div>
        ) : null}

        {!loading ? (
          <DeveloperCreateWizardShell
            testIdPrefix="developer-loc-create"
            title={title}
            titleTestId="developer-loc-detail-title"
            exitLabel={DEV_MSG.LOC_BACK}
            exitTestId="developer-loc-back"
            exitAriaLabel={DEV_MSG.LOC_BACK}
            onExit={onBack}
            steps={LOC_CREATE_STEPS}
            stepIndex={createStep}
            onStepChange={setCreateStep}
            canAdvance={canAdvanceCreate}
            busy={busy}
          >
            {createStep === 0 ? (
              <>
                {locLanguageInput}
                {locLabelInput}
              </>
            ) : (
              <>
                {locDescriptionInput}
                {locStatusField}
                {locBaseFlag}
                {locContentUsableFlag}
                {locFormatSection}
                {locSaveRow}
              </>
            )}
          </DeveloperCreateWizardShell>
        ) : null}
        <CatalogConfirmDialog
          open={confirmOpen}
          busy={busy}
          message={DEV_MSG.LOC_DELETE_CONFIRM}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => void handleDelete()}
        />
      </div>
    );
  }

  const tabs: DeveloperObjectTab[] =
    !loading && detail
      ? [
          {
            id: "general",
            label: DEV_MSG.LOC_TAB_GENERAL,
            content: (
              <>
                {locLanguageInput}
                {locLabelInput}
                {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-label"
                  aria-label={LOC_LABEL_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_LABEL_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_LABEL_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-label-text"
                    data-loc-label={labelShown}
                    style={{ marginTop: 0 }}
                  >
                    {labelShown}
                  </p>
                  {labelError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-label-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {labelError}
                    </div>
                  ) : null}
                  {labelNotice ? (
                    <div
                      role="status"
                      data-testid="developer-loc-set-label-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {labelNotice}
                    </div>
                  ) : null}
                  {labelEditing ? (
                    <div data-testid="developer-loc-set-label-editor">
                      <label htmlFor="loc-set-label-input">{LOC_LABEL_MSG.FIELD}</label>
                      <input
                        id="loc-set-label-input"
                        data-testid="developer-loc-set-label-input"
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
                          data-testid="developer-loc-set-label-save"
                          aria-label={LOC_LABEL_MSG.SAVE}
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
                          {LOC_LABEL_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-label-cancel"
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
                          {LOC_LABEL_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      ref={labelEditButtonRef}
                      data-testid="developer-loc-set-label-edit"
                      aria-label={LOC_LABEL_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        labelBusy ||
                        descriptionBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        dateTimePatternBusy ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startLabelEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_LABEL_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {locDescriptionInput}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-description"
                  aria-label={LOC_DESC_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_DESC_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_DESC_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-description-text"
                    data-loc-description={descriptionShown}
                    style={{ marginTop: 0 }}
                  >
                    {descriptionShown}
                  </p>
                  {descriptionError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-description-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {descriptionError}
                    </div>
                  ) : null}
                  {descriptionNotice ? (
                    <div
                      role="status"
                      data-testid="developer-loc-set-description-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {descriptionNotice}
                    </div>
                  ) : null}
                  {descriptionEditing ? (
                    <div data-testid="developer-loc-set-description-editor">
                      <label htmlFor="loc-set-description-input">{LOC_DESC_MSG.FIELD}</label>
                      <input
                        id="loc-set-description-input"
                        data-testid="developer-loc-set-description-input"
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
                          data-testid="developer-loc-set-description-save"
                          aria-label={LOC_DESC_MSG.SAVE}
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
                          {LOC_DESC_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-description-cancel"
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
                          {LOC_DESC_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      ref={descriptionEditButtonRef}
                      data-testid="developer-loc-set-description-edit"
                      aria-label={LOC_DESC_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        descriptionBusy ||
                        labelBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        dateTimePatternBusy ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        labelEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startDescriptionEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_DESC_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {locStatusField}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-enabled-status"
                  aria-label={LOC_STATUS_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_STATUS_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_STATUS_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-enabled-status-text"
                    data-loc-enabled-status={statusShown}
                    style={{ marginTop: 0 }}
                  >
                    {statusShown === "inactive" ? LOC_STATUS_MSG.INACTIVE : LOC_STATUS_MSG.ACTIVE}
                  </p>
                  {statusError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-enabled-status-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {statusError}
                    </div>
                  ) : null}
                  {statusNotice ? (
                    <div
                      data-testid="developer-loc-set-enabled-status-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {statusNotice}
                    </div>
                  ) : null}
                  {statusEditing ? (
                    <div data-testid="developer-loc-set-enabled-status-editor">
                      <label htmlFor="loc-set-enabled-status-input">{LOC_STATUS_MSG.FIELD}</label>
                      <select
                        id="loc-set-enabled-status-input"
                        data-testid="developer-loc-set-enabled-status-input"
                        style={inputStyle}
                        value={statusDraft}
                        disabled={statusBusy}
                        onChange={(e) => setStatusDraft(e.target.value)}
                      >
                        <option value="active">{LOC_STATUS_MSG.ACTIVE}</option>
                        <option value="inactive">{LOC_STATUS_MSG.INACTIVE}</option>
                      </select>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-enabled-status-save"
                          aria-label={LOC_STATUS_MSG.SAVE}
                          disabled={statusBusy}
                          onClick={() => void handleEnabledStatusSave()}
                          style={{
                            padding: "8px 16px",
                            background: statusBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: statusBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_STATUS_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-enabled-status-cancel"
                          disabled={statusBusy}
                          onClick={cancelEnabledStatusEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: statusBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_STATUS_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-enabled-status-edit"
                      aria-label={LOC_STATUS_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        statusBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing
                      }
                      onClick={startEnabledStatusEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_STATUS_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {locBaseFlag}
              {locContentUsableFlag}
              {formatGapList(detail).length > 0 ? (
                <section data-testid="developer-loc-gaps">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.LOC_GAPS}</h3>
                  <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {formatGapList(detail).map((g) => (
                      <li key={g}>{g}</li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ),
        },
        {
          id: "formatting",
          label: DEV_MSG.LOC_TAB_FORMATTING,
          content: (
            <>
              {locFormatSection}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-date-pattern"
                  aria-label={LOC_DATE_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_DATE_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_DATE_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-date-pattern-text"
                    data-loc-date-pattern={datePatternShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {datePatternShown}
                  </p>
                  {datePatternError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-date-pattern-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {datePatternError}
                    </div>
                  ) : null}
                  {datePatternNotice ? (
                    <div
                      data-testid="developer-loc-set-date-pattern-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {datePatternNotice}
                    </div>
                  ) : null}
                  {datePatternEditing ? (
                    <div data-testid="developer-loc-set-date-pattern-editor">
                      <label htmlFor="loc-set-date-pattern-input">{LOC_DATE_MSG.FIELD}</label>
                      <input
                        id="loc-set-date-pattern-input"
                        data-testid="developer-loc-set-date-pattern-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={datePatternDraft}
                        disabled={datePatternBusy}
                        onChange={(e) => setDatePatternDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-date-pattern-save"
                          aria-label={LOC_DATE_MSG.SAVE}
                          disabled={datePatternBusy}
                          onClick={() => void handleDatePatternSave()}
                          style={{
                            padding: "8px 16px",
                            background: datePatternBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: datePatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DATE_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-date-pattern-cancel"
                          disabled={datePatternBusy}
                          onClick={cancelDatePatternEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: datePatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DATE_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-date-pattern-edit"
                      aria-label={LOC_DATE_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        datePatternBusy ||
                        timePatternBusy ||
                        dateTimePatternBusy ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startDatePatternEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_DATE_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-time-pattern"
                  aria-label={LOC_TIME_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_TIME_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_TIME_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-time-pattern-text"
                    data-loc-time-pattern={timePatternShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {timePatternShown}
                  </p>
                  {timePatternError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-time-pattern-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {timePatternError}
                    </div>
                  ) : null}
                  {timePatternNotice ? (
                    <div
                      data-testid="developer-loc-set-time-pattern-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {timePatternNotice}
                    </div>
                  ) : null}
                  {timePatternEditing ? (
                    <div data-testid="developer-loc-set-time-pattern-editor">
                      <label htmlFor="loc-set-time-pattern-input">{LOC_TIME_MSG.FIELD}</label>
                      <input
                        id="loc-set-time-pattern-input"
                        data-testid="developer-loc-set-time-pattern-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={timePatternDraft}
                        disabled={timePatternBusy}
                        onChange={(e) => setTimePatternDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-time-pattern-save"
                          aria-label={LOC_TIME_MSG.SAVE}
                          disabled={timePatternBusy}
                          onClick={() => void handleTimePatternSave()}
                          style={{
                            padding: "8px 16px",
                            background: timePatternBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: timePatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_TIME_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-time-pattern-cancel"
                          disabled={timePatternBusy}
                          onClick={cancelTimePatternEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: timePatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_TIME_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-time-pattern-edit"
                      aria-label={LOC_TIME_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        timePatternBusy ||
                        datePatternBusy ||
                        dateTimePatternBusy ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startTimePatternEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_TIME_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-date-time-pattern"
                  aria-label={LOC_DATETIME_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_DATETIME_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_DATETIME_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-date-time-pattern-text"
                    data-loc-date-time-pattern={dateTimePatternShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {dateTimePatternShown}
                  </p>
                  {dateTimePatternError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-date-time-pattern-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {dateTimePatternError}
                    </div>
                  ) : null}
                  {dateTimePatternNotice ? (
                    <div
                      data-testid="developer-loc-set-date-time-pattern-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {dateTimePatternNotice}
                    </div>
                  ) : null}
                  {dateTimePatternEditing ? (
                    <div data-testid="developer-loc-set-date-time-pattern-editor">
                      <label htmlFor="loc-set-date-time-pattern-input">{LOC_DATETIME_MSG.FIELD}</label>
                      <input
                        id="loc-set-date-time-pattern-input"
                        data-testid="developer-loc-set-date-time-pattern-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={dateTimePatternDraft}
                        disabled={dateTimePatternBusy}
                        onChange={(e) => setDateTimePatternDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-date-time-pattern-save"
                          aria-label={LOC_DATETIME_MSG.SAVE}
                          disabled={dateTimePatternBusy}
                          onClick={() => void handleDateTimePatternSave()}
                          style={{
                            padding: "8px 16px",
                            background: dateTimePatternBusy
                              ? catalogColors.disabled
                              : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: dateTimePatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DATETIME_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-date-time-pattern-cancel"
                          disabled={dateTimePatternBusy}
                          onClick={cancelDateTimePatternEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: dateTimePatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DATETIME_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-date-time-pattern-edit"
                      aria-label={LOC_DATETIME_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        dateTimePatternBusy ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startDateTimePatternEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_DATETIME_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-text-dir"
                  aria-label={LOC_TEXT_DIR_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_TEXT_DIR_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_TEXT_DIR_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-text-dir-text"
                    data-loc-text-dir={textDirShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {textDirShown === "rtl"
                      ? LOC_TEXT_DIR_MSG.RTL
                      : textDirShown === "ltr"
                        ? LOC_TEXT_DIR_MSG.LTR
                        : LOC_TEXT_DIR_MSG.BLANK}
                  </p>
                  {textDirError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-text-dir-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {textDirError}
                    </div>
                  ) : null}
                  {textDirNotice ? (
                    <div
                      data-testid="developer-loc-set-text-dir-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {textDirNotice}
                    </div>
                  ) : null}
                  {textDirEditing ? (
                    <div data-testid="developer-loc-set-text-dir-editor">
                      <label htmlFor="loc-set-text-dir-input">{LOC_TEXT_DIR_MSG.FIELD}</label>
                      <select
                        id="loc-set-text-dir-input"
                        data-testid="developer-loc-set-text-dir-input"
                        style={inputStyle}
                        value={textDirDraft}
                        disabled={textDirBusy}
                        onChange={(e) => setTextDirDraft(e.target.value)}
                      >
                        <option value="">{LOC_TEXT_DIR_MSG.BLANK}</option>
                        <option value="ltr">{LOC_TEXT_DIR_MSG.LTR}</option>
                        <option value="rtl">{LOC_TEXT_DIR_MSG.RTL}</option>
                      </select>
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-text-dir-save"
                          aria-label={LOC_TEXT_DIR_MSG.SAVE}
                          disabled={textDirBusy}
                          onClick={() => void handleTextDirSave()}
                          style={{
                            padding: "8px 16px",
                            background: textDirBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: textDirBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_TEXT_DIR_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-text-dir-cancel"
                          disabled={textDirBusy}
                          onClick={cancelTextDirEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: textDirBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_TEXT_DIR_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-text-dir-edit"
                      aria-label={LOC_TEXT_DIR_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        statusBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        statusEditing
                      }
                      onClick={startTextDirEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_TEXT_DIR_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-decimal-sep"
                  aria-label={LOC_DECIMAL_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_DECIMAL_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_DECIMAL_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-decimal-sep-text"
                    data-loc-decimal-sep={decimalSepShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {decimalSepShown}
                  </p>
                  {decimalSepError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-decimal-sep-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {decimalSepError}
                    </div>
                  ) : null}
                  {decimalSepNotice ? (
                    <div
                      data-testid="developer-loc-set-decimal-sep-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {decimalSepNotice}
                    </div>
                  ) : null}
                  {decimalSepEditing ? (
                    <div data-testid="developer-loc-set-decimal-sep-editor">
                      <label htmlFor="loc-set-decimal-sep-input">{LOC_DECIMAL_MSG.FIELD}</label>
                      <input
                        id="loc-set-decimal-sep-input"
                        data-testid="developer-loc-set-decimal-sep-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={decimalSepDraft}
                        disabled={decimalSepBusy}
                        onChange={(e) => setDecimalSepDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-decimal-sep-save"
                          aria-label={LOC_DECIMAL_MSG.SAVE}
                          disabled={decimalSepBusy}
                          onClick={() => void handleDecimalSepSave()}
                          style={{
                            padding: "8px 16px",
                            background: decimalSepBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: decimalSepBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DECIMAL_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-decimal-sep-cancel"
                          disabled={decimalSepBusy}
                          onClick={cancelDecimalSepEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: decimalSepBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DECIMAL_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-decimal-sep-edit"
                      aria-label={LOC_DECIMAL_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        decimalSepBusy ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startDecimalSepEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_DECIMAL_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-grouping-sep"
                  aria-label={LOC_GROUPING_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_GROUPING_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_GROUPING_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-grouping-sep-text"
                    data-loc-grouping-sep={groupingSepShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {groupingSepShown}
                  </p>
                  {groupingSepError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-grouping-sep-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {groupingSepError}
                    </div>
                  ) : null}
                  {groupingSepNotice ? (
                    <div
                      data-testid="developer-loc-set-grouping-sep-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {groupingSepNotice}
                    </div>
                  ) : null}
                  {groupingSepEditing ? (
                    <div data-testid="developer-loc-set-grouping-sep-editor">
                      <label htmlFor="loc-set-grouping-sep-input">{LOC_GROUPING_MSG.FIELD}</label>
                      <input
                        id="loc-set-grouping-sep-input"
                        data-testid="developer-loc-set-grouping-sep-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={groupingSepDraft}
                        disabled={groupingSepBusy}
                        onChange={(e) => setGroupingSepDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-grouping-sep-save"
                          aria-label={LOC_GROUPING_MSG.SAVE}
                          disabled={groupingSepBusy}
                          onClick={() => void handleGroupingSepSave()}
                          style={{
                            padding: "8px 16px",
                            background: groupingSepBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: groupingSepBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_GROUPING_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-grouping-sep-cancel"
                          disabled={groupingSepBusy}
                          onClick={cancelGroupingSepEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: groupingSepBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_GROUPING_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-grouping-sep-edit"
                      aria-label={LOC_GROUPING_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        groupingSepBusy ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startGroupingSepEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_GROUPING_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-currency-code"
                  aria-label={LOC_CURRENCY_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_CURRENCY_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_CURRENCY_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-currency-code-text"
                    data-loc-currency-code={currencyCodeShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {currencyCodeShown}
                  </p>
                  {currencyCodeError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-currency-code-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {currencyCodeError}
                    </div>
                  ) : null}
                  {currencyCodeNotice ? (
                    <div
                      data-testid="developer-loc-set-currency-code-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {currencyCodeNotice}
                    </div>
                  ) : null}
                  {currencyCodeEditing ? (
                    <div data-testid="developer-loc-set-currency-code-editor">
                      <label htmlFor="loc-set-currency-code-input">{LOC_CURRENCY_MSG.FIELD}</label>
                      <input
                        id="loc-set-currency-code-input"
                        data-testid="developer-loc-set-currency-code-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={currencyCodeDraft}
                        disabled={currencyCodeBusy}
                        onChange={(e) => setCurrencyCodeDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-currency-code-save"
                          aria-label={LOC_CURRENCY_MSG.SAVE}
                          disabled={currencyCodeBusy}
                          onClick={() => void handleCurrencyCodeSave()}
                          style={{
                            padding: "8px 16px",
                            background: currencyCodeBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: currencyCodeBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_CURRENCY_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-currency-code-cancel"
                          disabled={currencyCodeBusy}
                          onClick={cancelCurrencyCodeEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: currencyCodeBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_CURRENCY_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-currency-code-edit"
                      aria-label={LOC_CURRENCY_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        currencyCodeBusy ||
                        currencyPatternBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startCurrencyCodeEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_CURRENCY_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}


              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-currency-pattern"
                  aria-label={LOC_CUR_PAT_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_CUR_PAT_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_CUR_PAT_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-currency-pattern-text"
                    data-loc-currency-pattern={currencyPatternShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {currencyPatternShown}
                  </p>
                  {currencyPatternError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-currency-pattern-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {currencyPatternError}
                    </div>
                  ) : null}
                  {currencyPatternNotice ? (
                    <div
                      data-testid="developer-loc-set-currency-pattern-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {currencyPatternNotice}
                    </div>
                  ) : null}
                  {currencyPatternEditing ? (
                    <div data-testid="developer-loc-set-currency-pattern-editor">
                      <label htmlFor="loc-set-currency-pattern-input">{LOC_CUR_PAT_MSG.FIELD}</label>
                      <input
                        id="loc-set-currency-pattern-input"
                        data-testid="developer-loc-set-currency-pattern-input"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={currencyPatternDraft}
                        disabled={currencyPatternBusy}
                        onChange={(e) => setCurrencyPatternDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-currency-pattern-save"
                          aria-label={LOC_CUR_PAT_MSG.SAVE}
                          disabled={currencyPatternBusy}
                          onClick={() => void handleCurrencyPatternSave()}
                          style={{
                            padding: "8px 16px",
                            background: currencyPatternBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: currencyPatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_CUR_PAT_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-currency-pattern-cancel"
                          disabled={currencyPatternBusy}
                          onClick={cancelCurrencyPatternEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: currencyPatternBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_CUR_PAT_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-currency-pattern-edit"
                      aria-label={LOC_CUR_PAT_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        currencyPatternBusy ||
                        currencyCodeBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        textDirEditing ||
          firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startCurrencyPatternEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_CUR_PAT_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}


              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-first-day"
                  aria-label={LOC_FIRST_DAY_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_FIRST_DAY_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_FIRST_DAY_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-first-day-text"
                    data-loc-first-day={firstDayShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {firstDayShown}
                  </p>
                  {firstDayError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-first-day-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {firstDayError}
                    </div>
                  ) : null}
                  {firstDayNotice ? (
                    <div
                      data-testid="developer-loc-set-first-day-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {firstDayNotice}
                    </div>
                  ) : null}
                  {firstDayEditing ? (
                    <div data-testid="developer-loc-set-first-day-editor">
                      <label htmlFor="loc-set-first-day-input">{LOC_FIRST_DAY_MSG.FIELD}</label>
                      <input
                        id="loc-set-first-day-input"
                        data-testid="developer-loc-set-first-day-input"
                        inputMode="numeric"
                        style={inputStyle}
                        value={firstDayDraft}
                        disabled={firstDayBusy}
                        onChange={(e) => setFirstDayDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-first-day-save"
                          aria-label={LOC_FIRST_DAY_MSG.SAVE}
                          disabled={firstDayBusy}
                          onClick={() => void handleFirstDaySave()}
                          style={{
                            padding: "8px 16px",
                            background: firstDayBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: firstDayBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_FIRST_DAY_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-first-day-cancel"
                          disabled={firstDayBusy}
                          onClick={cancelFirstDayEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: firstDayBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_FIRST_DAY_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-first-day-edit"
                      aria-label={LOC_FIRST_DAY_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        firstDayBusy ||
                        measurementBusy ||
                        currencyPatternBusy ||
                        currencyCodeBusy ||
                        textDirBusy ||
                        firstDayBusy ||
                        measurementBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
                        firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startFirstDayEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_FIRST_DAY_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}


              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-measurement"
                  aria-label={LOC_MEASURE_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_MEASURE_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_MEASURE_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-measurement-text"
                    data-loc-measurement={measurementShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {measurementShown}
                  </p>
                  {measurementError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-measurement-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {measurementError}
                    </div>
                  ) : null}
                  {measurementNotice ? (
                    <div
                      data-testid="developer-loc-set-measurement-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {measurementNotice}
                    </div>
                  ) : null}
                  {measurementEditing ? (
                    <div data-testid="developer-loc-set-measurement-editor">
                      <label htmlFor="loc-set-measurement-input">{LOC_MEASURE_MSG.FIELD}</label>
                      <input
                        id="loc-set-measurement-input"
                        data-testid="developer-loc-set-measurement-input"
                        style={inputStyle}
                        value={measurementDraft}
                        disabled={measurementBusy}
                        onChange={(e) => setMeasurementDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-measurement-save"
                          aria-label={LOC_MEASURE_MSG.SAVE}
                          disabled={measurementBusy}
                          onClick={() => void handleMeasurementSave()}
                          style={{
                            padding: "8px 16px",
                            background: measurementBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: measurementBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_MEASURE_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-measurement-cancel"
                          disabled={measurementBusy}
                          onClick={cancelMeasurementEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: measurementBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_MEASURE_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-measurement-edit"
                      aria-label={LOC_MEASURE_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        measurementBusy ||
                        firstDayBusy ||
                        currencyPatternBusy ||
                        currencyCodeBusy ||
                        textDirBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
                        firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startMeasurementEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_MEASURE_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}


              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-default-tz"
                  aria-label={LOC_DEFAULT_TZ_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{LOC_DEFAULT_TZ_MSG.ACTION}</h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_DEFAULT_TZ_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-default-tz-text"
                    data-loc-default-tz={defaultTzShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {defaultTzShown}
                  </p>
                  {defaultTzError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-default-tz-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {defaultTzError}
                    </div>
                  ) : null}
                  {defaultTzNotice ? (
                    <div
                      data-testid="developer-loc-set-default-tz-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {defaultTzNotice}
                    </div>
                  ) : null}
                  {defaultTzEditing ? (
                    <div data-testid="developer-loc-set-default-tz-editor">
                      <label htmlFor="loc-set-default-tz-input">{LOC_DEFAULT_TZ_MSG.FIELD}</label>
                      <input
                        id="loc-set-default-tz-input"
                        data-testid="developer-loc-set-default-tz-input"
                        style={inputStyle}
                        value={defaultTzDraft}
                        disabled={defaultTzBusy}
                        onChange={(e) => setDefaultTzDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-loc-set-default-tz-save"
                          aria-label={LOC_DEFAULT_TZ_MSG.SAVE}
                          disabled={defaultTzBusy}
                          onClick={() => void handleDefaultTzSave()}
                          style={{
                            padding: "8px 16px",
                            background: defaultTzBusy ? catalogColors.disabled : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: defaultTzBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DEFAULT_TZ_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-default-tz-cancel"
                          disabled={defaultTzBusy}
                          onClick={cancelDefaultTzEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: defaultTzBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_DEFAULT_TZ_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-default-tz-edit"
                      aria-label={LOC_DEFAULT_TZ_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        defaultTzBusy ||
                        numberingSystemBusy ||
                        calendarBusy ||
                        measurementBusy ||
                        firstDayBusy ||
                        currencyPatternBusy ||
                        currencyCodeBusy ||
                        textDirBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
                        firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startDefaultTzEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_DEFAULT_TZ_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}

              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-numbering-system"
                  aria-label={LOC_NUMBERING_SYSTEM_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>
                    {LOC_NUMBERING_SYSTEM_MSG.ACTION}
                  </h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_NUMBERING_SYSTEM_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-numbering-system-text"
                    data-loc-numbering-system={numberingSystemShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {numberingSystemShown}
                  </p>
                  {numberingSystemError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-numbering-system-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {numberingSystemError}
                    </div>
                  ) : null}
                  {numberingSystemNotice ? (
                    <div
                      data-testid="developer-loc-set-numbering-system-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {numberingSystemNotice}
                    </div>
                  ) : null}
                  {numberingSystemEditing ? (
                    <div data-testid="developer-loc-set-numbering-system-editor">
                      <label htmlFor="loc-set-numbering-system-input">
                        {LOC_NUMBERING_SYSTEM_MSG.FIELD}
                      </label>
                      <input
                        id="loc-set-numbering-system-input"
                        data-testid="developer-loc-set-numbering-system-input"
                        style={inputStyle}
                        value={numberingSystemDraft}
                        disabled={numberingSystemBusy}
                        onChange={(e) => setNumberingSystemDraft(e.target.value)}
                      />
                      <div
                        style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}
                      >
                        <button
                          type="button"
                          data-testid="developer-loc-set-numbering-system-save"
                          aria-label={LOC_NUMBERING_SYSTEM_MSG.SAVE}
                          disabled={numberingSystemBusy}
                          onClick={() => void handleNumberingSystemSave()}
                          style={{
                            padding: "8px 16px",
                            background: numberingSystemBusy
                              ? catalogColors.disabled
                              : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: numberingSystemBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_NUMBERING_SYSTEM_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-numbering-system-cancel"
                          disabled={numberingSystemBusy}
                          onClick={cancelNumberingSystemEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: numberingSystemBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_NUMBERING_SYSTEM_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-numbering-system-edit"
                      aria-label={LOC_NUMBERING_SYSTEM_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        numberingSystemBusy ||
                        calendarBusy ||
                        defaultTzBusy ||
                        measurementBusy ||
                        firstDayBusy ||
                        currencyPatternBusy ||
                        currencyCodeBusy ||
                        textDirBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
                        firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startNumberingSystemEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_NUMBERING_SYSTEM_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}

              {!isNew && detail ? (
                <section
                  data-testid="developer-loc-set-calendar"
                  aria-label={LOC_CALENDAR_MSG.ACTION}
                  style={{ marginBottom: "16px" }}
                >
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>
                    {LOC_CALENDAR_MSG.ACTION}
                  </h3>
                  <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.85rem" }}>
                    {LOC_CALENDAR_MSG.HINT}
                  </p>
                  <p
                    data-testid="developer-loc-set-calendar-text"
                    data-loc-calendar={calendarShown}
                    style={{ marginTop: 0, fontFamily: "monospace" }}
                  >
                    {calendarShown}
                  </p>
                  {calendarError ? (
                    <div
                      role="alert"
                      data-testid="developer-loc-set-calendar-error"
                      style={{ color: catalogColors.error, marginBottom: "8px" }}
                    >
                      {calendarError}
                    </div>
                  ) : null}
                  {calendarNotice ? (
                    <div
                      data-testid="developer-loc-set-calendar-notice"
                      style={{ color: "#276749", marginBottom: "8px" }}
                    >
                      {calendarNotice}
                    </div>
                  ) : null}
                  {calendarEditing ? (
                    <div data-testid="developer-loc-set-calendar-editor">
                      <label htmlFor="loc-set-calendar-input">
                        {LOC_CALENDAR_MSG.FIELD}
                      </label>
                      <input
                        id="loc-set-calendar-input"
                        data-testid="developer-loc-set-calendar-input"
                        style={inputStyle}
                        value={calendarDraft}
                        disabled={calendarBusy}
                        onChange={(e) => setCalendarDraft(e.target.value)}
                      />
                      <div
                        style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}
                      >
                        <button
                          type="button"
                          data-testid="developer-loc-set-calendar-save"
                          aria-label={LOC_CALENDAR_MSG.SAVE}
                          disabled={calendarBusy}
                          onClick={() => void handleCalendarSave()}
                          style={{
                            padding: "8px 16px",
                            background: calendarBusy
                              ? catalogColors.disabled
                              : catalogColors.accent,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: calendarBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_CALENDAR_MSG.SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-loc-set-calendar-cancel"
                          disabled={calendarBusy}
                          onClick={cancelCalendarEdit}
                          style={{
                            padding: "8px 16px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: calendarBusy ? "wait" : "pointer",
                          }}
                        >
                          {LOC_CALENDAR_MSG.CANCEL}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-loc-set-calendar-edit"
                      aria-label={LOC_CALENDAR_MSG.ACTION}
                      disabled={
                        busy ||
                        fieldsLocked ||
                        calendarBusy ||
                        numberingSystemBusy ||
                        defaultTzBusy ||
                        measurementBusy ||
                        firstDayBusy ||
                        currencyPatternBusy ||
                        currencyCodeBusy ||
                        textDirBusy ||
                        statusBusy ||
                        groupingSepBusy ||
                        decimalSepBusy ||
                        dateTimePatternBusy ||
                        datePatternBusy ||
                        timePatternBusy ||
                        labelBusy ||
                        descriptionBusy ||
                        labelEditing ||
                        descriptionEditing ||
                        datePatternEditing ||
                        timePatternEditing ||
                        dateTimePatternEditing ||
                        decimalSepEditing ||
                        groupingSepEditing ||
                        currencyCodeEditing ||
                        currencyPatternEditing ||
                        textDirEditing ||
                        firstDayEditing ||
                        measurementEditing ||
                        defaultTzEditing ||
                        numberingSystemEditing ||
                        calendarEditing ||
                        statusEditing
                      }
                      onClick={startCalendarEdit}
                      style={{
                        padding: "4px 10px",
                        background: "transparent",
                        border: `1px solid ${catalogColors.softBorder}`,
                        borderRadius: "4px",
                        cursor: busy ? "wait" : "pointer",
                      }}
                    >
                      {LOC_CALENDAR_MSG.ACTION}
                    </button>
                  )}
                </section>
              ) : null}
            </>
          ),
        },
        {
          id: "translations",
          label: DEV_MSG.LOC_TAB_TRANSLATIONS,
          content: (
            <>
              {!isNew && detail && detail.languageString ? (
                <LocaleAutoTranslationsSection
                  key={detail.languageString}
                  languageString={detail.languageString}
                />
              ) : null}

              {!isNew && detail && detail.languageString ? (
                <LocaleFallbackChainSection
                  key={`fallback-${detail.languageString}`}
                  languageString={detail.languageString}
                  initialChain={storedLocaleFallbackChain(detail.format?.fallbackChain)}
                  detail={detail}
                />
              ) : null}
            </>
          ),
        },
        {
          id: "security",
          label: DEV_MSG.LOC_TAB_SECURITY,
          content: (
            <ObjectAclSection
              objectGuid={objectGuidString(detail?.guid)}
              objectKind="locale"
              testIdPrefix="developer-loc-acl"
            />
          ),
        },
      ]
      : [];

  const deleteExtra =
    !isNew && !loading && detail != null && writeKey ? (
      <button
        type="button"
        data-testid="developer-loc-delete"
        aria-label={DEV_MSG.LOC_DELETE}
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
        {DEV_MSG.LOC_DELETE}
      </button>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-loc"
      toolbarLabel={DEV_MSG.LOC_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={editDirty && canSave}
      canEdit={detail != null}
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
        testId="developer-loc-detail"
        testIdPrefix="developer-loc"
        title={!loading && detail ? title : undefined}
        titleTestId="developer-loc-detail-title"
        subtitle={
          !isNew && detail
            ? `${detail.languageString || ""}${detail.id != null ? ` · id ${detail.id}` : ""}`
            : undefined
        }
        backLabel={DEV_MSG.LOC_BACK}
        backAriaLabel={DEV_MSG.LOC_BACK}
        backTestId="developer-loc-back"
        onBack={onBack}
        toolbar={!loading && detail ? lockToolbar : undefined}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-loc-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div data-testid="developer-loc-editor-notice" style={{ color: "#276749" }}>
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-loc-detail-loading">{DEV_MSG.LOC_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.LOC_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.LOC_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
