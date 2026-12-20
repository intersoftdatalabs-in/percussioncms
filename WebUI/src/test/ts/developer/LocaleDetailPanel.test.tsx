/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as localesApi from "../../../main/ts/api/developer/localesApi";
import { LocaleDetailPanel } from "../../../main/ts/developer/LocaleDetailPanel";

vi.mock("../../../main/ts/developer/ObjectAclSection", () => ({
  ObjectAclSection: (props: {
    objectGuid?: string | null;
    objectKind?: string | null;
    testIdPrefix?: string;
  }) => (
    <div
      data-testid={`${props.testIdPrefix ?? "developer-acl"}-stub`}
      data-object-guid={props.objectGuid ?? ""}
      data-object-kind={props.objectKind ?? ""}
    />
  ),
}));
import { LOC_DATE_MSG } from "../../../main/ts/developer/localeDatePatternMessages";
import { LOC_DESC_MSG } from "../../../main/ts/developer/localeDescriptionMessages";
import { LOC_LABEL_MSG } from "../../../main/ts/developer/localeLabelMessages";
import { LOC_DATETIME_MSG } from "../../../main/ts/developer/localeDateTimePatternMessages";
import { LOC_DECIMAL_MSG } from "../../../main/ts/developer/localeDecimalSepMessages";
import { LOC_CURRENCY_MSG } from "../../../main/ts/developer/localeCurrencyCodeMessages";
import { LOC_CUR_PAT_MSG } from "../../../main/ts/developer/localeCurrencyPatternMessages";
import { LOC_STATUS_MSG } from "../../../main/ts/developer/localeEnabledStatusMessages";
import { LOC_TEXT_DIR_MSG } from "../../../main/ts/developer/localeTextDirMessages";
import { LOC_FIRST_DAY_MSG } from "../../../main/ts/developer/localeFirstDayOfWeekMessages";
import { LOC_MEASURE_MSG } from "../../../main/ts/developer/localeMeasurementSystemMessages";
import { LOC_DEFAULT_TZ_MSG } from "../../../main/ts/developer/localeDefaultTzMessages";
import { LOC_NUMBERING_SYSTEM_MSG } from "../../../main/ts/developer/localeNumberingSystemMessages";
import { LOC_CALENDAR_MSG } from "../../../main/ts/developer/localeCalendarMessages";
import { LOC_GROUPING_MSG } from "../../../main/ts/developer/localeGroupingSepMessages";
import { LOC_TIME_MSG } from "../../../main/ts/developer/localeTimePatternMessages";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/localesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/localesApi")
  >();
  return {
    ...actual,
    listLocales: vi.fn(),
    getLocaleDetail: vi.fn(),
    createLocale: vi.fn(),
    updateLocale: vi.fn(),
    deleteLocale: vi.fn(),
  };
});

const getLocaleDetail = localesApi.getLocaleDetail as ReturnType<typeof vi.fn>;
const createLocale = localesApi.createLocale as ReturnType<typeof vi.fn>;
const updateLocale = localesApi.updateLocale as ReturnType<typeof vi.fn>;
const deleteLocale = localesApi.deleteLocale as ReturnType<typeof vi.fn>;

const sampleDetail = {
  id: 1,
  languageString: "en-us",
  label: "English",
  status: "active",
  baseLocale: false,
  hasFormatProfile: true,
  description: "US English",
  guid: { stringValue: "0-100-1" },
  format: {
    languageString: "en-us",
    textDir: "ltr",
    datePattern: "MM/dd/yyyy",
    timePattern: "HH:mm:ss",
    dateTimePattern: "MM/dd/yyyy HH:mm:ss",
    decimalSep: ".",
    groupingSep: ",",
    currencyCode: "USD",
    firstDayOfWeek: 1,
    measurementSystem: "us",
  },
  designGaps: [
    {
      code: "LOC_FORMAT_CHAIN_RUNTIME_ONLY",
      message:
        "Format resolution chain (regional → base → en-us defaults) is runtime-only",
    },
  ],
};

describe("LocaleDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getLocaleDetail.mockReset();
    createLocale.mockReset();
    updateLocale.mockReset();
    deleteLocale.mockReset();
  });

  it("loads detail on success and supports back", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<LocaleDetailPanel idOrLang="en-us" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-title").textContent).toContain("English");
    expect(screen.getByTestId("developer-loc-format-grid")).toBeTruthy();
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    const gaps = screen.getByTestId("developer-loc-gaps");
    expect(gaps).toBeTruthy();
    expect(gaps.textContent).toContain("Format resolution chain");
    expect(gaps.querySelector('[data-gap-code="LOC_FORMAT_CHAIN_RUNTIME_ONLY"]')).toBeTruthy();
    expect(getLocaleDetail).toHaveBeenCalledWith("en-us");
    fireEvent.click(screen.getByTestId("developer-loc-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows empty format section when detail has no format", async () => {
    getLocaleDetail.mockResolvedValue({
      ...sampleDetail,
      hasFormatProfile: false,
      format: undefined,
      designGaps: [],
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-format-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-format-empty").textContent).toBe(
      DEV_MSG.LOC_FORMAT_CLEAR_HINT,
    );
    expect(screen.queryByTestId("developer-loc-format-grid")).toBeNull();
    expect(screen.queryByTestId("developer-loc-gaps")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getLocaleDetail.mockRejectedValue(new SessionRedirectError());
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-loc-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-loc-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getLocaleDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toBe(
      `${DEV_MSG.LOC_DETAIL_ERROR} (500)`,
    );
  });

  it("shows 404 missing locale via panelErrMsg", async () => {
    getLocaleDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Locale not found" },
    });
    render(<LocaleDetailPanel idOrLang="xx-missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_DETAIL_ERROR,
    );
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      "Locale not found",
    );
    expect(screen.queryByTestId("developer-loc-save")).toBeNull();
  });

  it("shows 404 status when missing locale has no body message", async () => {
    getLocaleDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<LocaleDetailPanel idOrLang="xx-missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toBe(
      `${DEV_MSG.LOC_DETAIL_ERROR} (404)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getLocaleDetail.mockRejectedValue(new Error("network down"));
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toBe(
      `${DEV_MSG.LOC_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-loc-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getLocaleDetail.mockRejectedValue("boom");
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toBe(
      DEV_MSG.LOC_DETAIL_ERROR,
    );
  });

  it("gates Continue on language and label and shows save only on the details step", () => {
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-loc-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-loc-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "fr-ca" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "French Canada" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-loc-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-loc-create-wizard-next")).toBeNull();
    expect(
      (screen.getByTestId("developer-loc-save") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("walks the wizard: identity then details then back", () => {
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-loc-create-wizard-step-0")).toBeTruthy();
    expect(screen.queryByTestId("developer-loc-description")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "fr-ca" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "French Canada" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    expect(screen.getByTestId("developer-loc-description")).toBeTruthy();
    expect(screen.getByTestId("developer-loc-format")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-prev"));
    expect(screen.getByTestId("developer-loc-language")).toBeTruthy();
    expect(screen.queryByTestId("developer-loc-description")).toBeNull();
  });

  it("keeps language read-only on edit", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-language")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-loc-lock-edit") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect((screen.getByTestId("developer-loc-lock-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("surfaces 409 duplicate language on create", async () => {
    createLocale.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Locale already exists: en-us" },
    });
    const onSaved = vi.fn();
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "en-us" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "English" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(createLocale).toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_DUPLICATE,
    );
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      "Locale already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces Admin 403 on create with a named message", async () => {
    createLocale.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    const onSaved = vi.fn();
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "xx-qa6065" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "QA 6065" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_FORBIDDEN,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces lock-conflict 409 on create with a named message", async () => {
    createLocale.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Could not save locale; design lock required" },
    });
    const onSaved = vi.fn();
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "xx-qa6065" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "QA 6065" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_LOCKED,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces dependency-conflict 409 on create with a named message", async () => {
    createLocale.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Locale has dependents" },
    });
    const onSaved = vi.fn();
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "xx-qa6065" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "QA 6065" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_LOCKED,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createLocale.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "fr-ca" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "French Canada" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    expect(createLocale).toHaveBeenCalledTimes(1);
    resolveCreate({
      id: 99,
      languageString: "fr-ca",
      label: "French Canada",
      status: "active",
      baseLocale: false,
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-editor-notice")).toBeTruthy();
    });
  });

  it("creates a locale when language and label are valid", async () => {
    createLocale.mockResolvedValue({
      id: 99,
      languageString: "fr-ca",
      label: "French Canada",
      status: "active",
      baseLocale: false,
    });
    const onSaved = vi.fn();
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-loc-language"), {
      target: { value: "FR_CA" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "French Canada" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-loc-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createLocale).toHaveBeenCalledWith(
      expect.objectContaining({
        languageString: "fr-ca",
        label: "French Canada",
      }),
    );
    expect(createLocale.mock.calls[0][0].hasFormatProfile).toBeUndefined();
    expect(screen.getByTestId("developer-loc-editor-notice").textContent).toBe(
      DEV_MSG.LOC_SAVED,
    );
  });

  it("sends contentUsable false when the usable-for-content box is cleared", async () => {
    getLocaleDetail.mockResolvedValue({ ...sampleDetail, contentUsable: true });
    updateLocale.mockResolvedValue({ ...sampleDetail, contentUsable: false });
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={() => undefined} />,
    );
    const box = (await screen.findByTestId(
      "developer-loc-content-usable",
    )) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(box);
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(updateLocale).toHaveBeenCalled();
    });
    expect(updateLocale.mock.calls[0][1]).toEqual(
      expect.objectContaining({ contentUsable: false }),
    );
  });

  it("defaults the usable-for-content box to checked for pre-flag payloads", async () => {
    const { contentUsable: _dropped, ...preFlag } = sampleDetail;
    void _dropped;
    getLocaleDetail.mockResolvedValue(preFlag);
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={() => undefined} />,
    );
    const box = (await screen.findByTestId(
      "developer-loc-content-usable",
    )) as HTMLInputElement;
    expect(box.checked).toBe(true);
  });

  it("saves label changes on an existing locale", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "US English",
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-label")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-label"), {
      target: { value: "US English" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith(
      "en-us",
      expect.objectContaining({
        label: "US English",
        languageString: "en-us",
        hasFormatProfile: true,
        format: expect.objectContaining({ datePattern: "MM/dd/yyyy", currencyCode: "USD" }),
      }),
    );
  });

  it("blocks other field edits while a label save is in flight (#6434)", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    let releaseLabelSave!: (saved: unknown) => void;
    updateLocale.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseLabelSave = resolve as (saved: unknown) => void;
        }),
    );
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "Blocked Gate" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
    await waitFor(() => {
      expect(updateLocale).toHaveBeenCalledTimes(1);
    });
    // Label write still in flight: the grouped write gate must hold, so the
    // description editor must not open.
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    expect(screen.queryByTestId("developer-loc-set-description-editor")).toBeNull();
    releaseLabelSave({ ...sampleDetail, label: "Blocked Gate" });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-loc-set-label-editor")).toBeNull();
    });
    // Gate released: description editing opens again.
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    expect(screen.getByTestId("developer-loc-set-description-editor")).toBeTruthy();
  });

  it("saves format profile fields on the locale PUT", async () => {
    getLocaleDetail.mockResolvedValue({
      ...sampleDetail,
      hasFormatProfile: false,
      format: undefined,
    });
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      hasFormatProfile: true,
      format: { languageString: "en-us", datePattern: "yyyy-MM-dd", textDir: "ltr" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-format-enable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-format-enable"));
    fireEvent.change(screen.getByTestId("developer-loc-fmt-date"), {
      target: { value: "yyyy-MM-dd" },
    });
    fireEvent.change(screen.getByTestId("developer-loc-fmt-dir"), {
      target: { value: "ltr" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith(
      "en-us",
      expect.objectContaining({
        hasFormatProfile: true,
        format: expect.objectContaining({ datePattern: "yyyy-MM-dd", textDir: "ltr" }),
      }),
    );
    expect(
      screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
    ).toBe("ltr");
  });

  it("clears format profile when store-format is unchecked", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      hasFormatProfile: false,
      format: undefined,
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-format-enable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-format-enable"));
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(updateLocale).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith(
      "en-us",
      expect.objectContaining({ hasFormatProfile: false }),
    );
    const body = updateLocale.mock.calls[0][1] as { format?: unknown };
    expect(body.format).toBeUndefined();
  });

  it("names lock 409 on update and keeps the previous label", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Could not save locale; design lock required" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-label"), { target: { value: "English (US)" } });
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_LOCKED,
    );
    expect(updateLocale).toHaveBeenCalled();
  });

  it("names lock 409 on update even without lock wording in the body", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Conflict" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-label"), { target: { value: "English (US)" } });
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_LOCKED,
    );
    expect(updateLocale).toHaveBeenCalled();
  });

  it("names Admin 403 on update", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-label"), { target: { value: "English (US)" } });
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_FORBIDDEN,
    );
    expect(updateLocale).toHaveBeenCalled();
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    deleteLocale.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onDeleted={onDeleted} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteLocale).toHaveBeenCalledWith("en-us");
  });

  it("names Admin 403 on delete and stays on the detail", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    deleteLocale.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    const onDeleted = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onDeleted={onDeleted} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_FORBIDDEN,
    );
    // Still on detail; the locale was not deleted.
    expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("names lock 409 on delete and keeps the row", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    deleteLocale.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Locale has dependents" },
    });
    const onDeleted = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onDeleted={onDeleted} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_LOCKED,
    );
    expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("names missing 404 on delete and keeps the row", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    deleteLocale.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Locale not found" },
    });
    const onDeleted = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onDeleted={onDeleted} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-loc-detail-error").textContent).toContain(
      DEV_MSG.LOC_MISSING,
    );
    expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("cancel on the delete confirm does not call delete", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onDeleted={onDeleted} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-delete"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    });
    expect(deleteLocale).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-delete")).toBeTruthy();
  });

  it("does not show delete on create", () => {
    render(<LocaleDetailPanel idOrLang={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-loc-delete")).toBeNull();
    expect(screen.queryByTestId("developer-loc-set-description")).toBeNull();
    expect(screen.queryByTestId("developer-loc-set-label")).toBeNull();
    expect(screen.queryByTestId("developer-loc-set-date-pattern")).toBeNull();
    expect(screen.queryByTestId("developer-loc-set-time-pattern")).toBeNull();
  });

  it("sets the description only after success and leaves language, label, status, and format", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({ ...sampleDetail, description: "note" });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
      ).toBe("US English");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-description-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-description-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: " note " },
    });
    expect(
      screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
    ).toBe("US English");
    fireEvent.click(screen.getByTestId("developer-loc-set-description-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
    ).toBe("US English");

    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-description-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { description: "note" });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("format");
    expect(
      screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
    ).toBe("note");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe("note");
    expect(screen.getByTestId("developer-loc-set-description-notice").textContent).toBe(
      LOC_DESC_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("clears a blank description and keeps the previous description on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({ ...sampleDetail, description: "" });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-description-notice").textContent).toBe(
        LOC_DESC_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { description: "" });
    expect(
      screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-description-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-description-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-description-cancel"));
    }
  });

  it("does not show a description when the update changes the label or format", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      description: "note",
      label: "Renamed",
      format: { ...sampleDetail.format, datePattern: "yyyy-MM-dd" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-description-error").textContent).toContain(
        LOC_DESC_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
    ).toBe("US English");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("sets the label only after success and leaves language, description, status, and format", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({ ...sampleDetail, label: "US English" });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
        "English",
      );
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-label-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: " US English " },
    });
    expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
      "English",
    );
    fireEvent.click(screen.getByTestId("developer-loc-set-label-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
      "English",
    );

    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: " US English " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { label: "US English" });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("format");
    expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("US English");
    expect(screen.getByTestId("developer-loc-set-label-notice").textContent).toBe(
      LOC_LABEL_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("does not write a blank label and keeps the previous label on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-label-error").textContent).toBe(
        LOC_LABEL_MSG.BLANK,
      );
    });
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
      "English",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-label-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
        "English",
      );
      expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    }
  });

  it("does not show a label when the update changes the description or format", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "US English",
      description: "changed",
      format: { ...sampleDetail.format, datePattern: "yyyy-MM-dd" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "US English" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-label-error").textContent).toContain(
        LOC_LABEL_MSG.ERROR,
      );
    });
    expect(screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label")).toBe(
      "English",
    );
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("sets the date pattern only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, datePattern: "yyyy-MM-dd" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-date-pattern-text")
          .getAttribute("data-loc-date-pattern"),
      ).toBe("MM/dd/yyyy");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-date-pattern-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-pattern-input"), {
      target: { value: " yyyy-MM-dd " },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-date-pattern-text")
        .getAttribute("data-loc-date-pattern"),
    ).toBe("MM/dd/yyyy");
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen
        .getByTestId("developer-loc-set-date-pattern-text")
        .getAttribute("data-loc-date-pattern"),
    ).toBe("MM/dd/yyyy");

    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-pattern-input"), {
      target: { value: " yyyy-MM-dd " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { datePattern: "yyyy-MM-dd" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen
        .getByTestId("developer-loc-set-date-pattern-text")
        .getAttribute("data-loc-date-pattern"),
    ).toBe("yyyy-MM-dd");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "yyyy-MM-dd",
    );
    expect(screen.getByTestId("developer-loc-set-date-pattern-notice").textContent).toBe(
      LOC_DATE_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("clears a blank date pattern and keeps the previous pattern on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, datePattern: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-pattern-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-pattern-notice").textContent).toBe(
        LOC_DATE_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { datePattern: "" } });
    expect(
      screen
        .getByTestId("developer-loc-set-date-pattern-text")
        .getAttribute("data-loc-date-pattern"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-date-pattern-input"), {
        target: { value: "dd/MM/yyyy" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-date-pattern-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen
          .getByTestId("developer-loc-set-date-pattern-text")
          .getAttribute("data-loc-date-pattern"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-cancel"));
    }
  });

  it("does not show a date pattern when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: { ...sampleDetail.format, datePattern: "yyyy-MM-dd", timePattern: "hh:mm a" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-pattern-input"), {
      target: { value: "yyyy-MM-dd" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-date-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-pattern-error").textContent).toContain(
        LOC_DATE_MSG.ERROR,
      );
    });
    expect(
      screen
        .getByTestId("developer-loc-set-date-pattern-text")
        .getAttribute("data-loc-date-pattern"),
    ).toBe("MM/dd/yyyy");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("sets the time pattern only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, timePattern: "hh:mm a" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-time-pattern-text")
          .getAttribute("data-loc-time-pattern"),
      ).toBe("HH:mm:ss");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-time-pattern-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-time-pattern-input"), {
      target: { value: " hh:mm a " },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-time-pattern-text")
        .getAttribute("data-loc-time-pattern"),
    ).toBe("HH:mm:ss");
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen
        .getByTestId("developer-loc-set-time-pattern-text")
        .getAttribute("data-loc-time-pattern"),
    ).toBe("HH:mm:ss");

    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-time-pattern-input"), {
      target: { value: " hh:mm a " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { timePattern: "hh:mm a" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen
        .getByTestId("developer-loc-set-time-pattern-text")
        .getAttribute("data-loc-time-pattern"),
    ).toBe("hh:mm a");
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "hh:mm a",
    );
    expect(screen.getByTestId("developer-loc-set-time-pattern-notice").textContent).toBe(
      LOC_TIME_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("clears a blank time pattern and keeps the previous pattern on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, timePattern: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-time-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-time-pattern-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-time-pattern-notice").textContent).toBe(
        LOC_TIME_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { timePattern: "" } });
    expect(
      screen
        .getByTestId("developer-loc-set-time-pattern-text")
        .getAttribute("data-loc-time-pattern"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-time-pattern-input"), {
        target: { value: "hh:mm a" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-time-pattern-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen
          .getByTestId("developer-loc-set-time-pattern-text")
          .getAttribute("data-loc-time-pattern"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-cancel"));
    }
  });

  it("does not show a time pattern when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: { ...sampleDetail.format, timePattern: "hh:mm a", datePattern: "yyyy-MM-dd" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-time-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-time-pattern-input"), {
      target: { value: "hh:mm a" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-time-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-time-pattern-error").textContent).toContain(
        LOC_TIME_MSG.ERROR,
      );
    });
    expect(
      screen
        .getByTestId("developer-loc-set-time-pattern-text")
        .getAttribute("data-loc-time-pattern"),
    ).toBe("HH:mm:ss");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("sets the date-time pattern only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, dateTimePattern: "yyyy-MM-dd HH:mm:ss" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-date-time-pattern-text")
          .getAttribute("data-loc-date-time-pattern"),
      ).toBe("MM/dd/yyyy HH:mm:ss");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-date-time-pattern-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-time-pattern-input"), {
      target: { value: " yyyy-MM-dd HH:mm:ss " },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-date-time-pattern-text")
        .getAttribute("data-loc-date-time-pattern"),
    ).toBe("MM/dd/yyyy HH:mm:ss");
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen
        .getByTestId("developer-loc-set-date-time-pattern-text")
        .getAttribute("data-loc-date-time-pattern"),
    ).toBe("MM/dd/yyyy HH:mm:ss");

    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-time-pattern-input"), {
      target: { value: " yyyy-MM-dd HH:mm:ss " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { dateTimePattern: "yyyy-MM-dd HH:mm:ss" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen
        .getByTestId("developer-loc-set-date-time-pattern-text")
        .getAttribute("data-loc-date-time-pattern"),
    ).toBe("yyyy-MM-dd HH:mm:ss");
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "yyyy-MM-dd HH:mm:ss",
    );
    expect(screen.getByTestId("developer-loc-set-date-time-pattern-notice").textContent).toBe(
      LOC_DATETIME_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("clears a blank date-time pattern and keeps the previous pattern on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, dateTimePattern: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-time-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-time-pattern-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-time-pattern-notice").textContent).toBe(
        LOC_DATETIME_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { dateTimePattern: "" } });
    expect(
      screen
        .getByTestId("developer-loc-set-date-time-pattern-text")
        .getAttribute("data-loc-date-time-pattern"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-date-time-pattern-input"), {
        target: { value: "yyyy-MM-dd HH:mm:ss" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-save"));
      await waitFor(() => {
        expect(
          screen.getByTestId("developer-loc-set-date-time-pattern-error").textContent,
        ).toContain(`forced ${status}`);
      });
      expect(
        screen
          .getByTestId("developer-loc-set-date-time-pattern-text")
          .getAttribute("data-loc-date-time-pattern"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
        "",
      );
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe(
        "en-us",
      );
      fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-cancel"));
    }
  });

  it("does not show a date-time pattern when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        dateTimePattern: "yyyy-MM-dd HH:mm:ss",
        datePattern: "yyyy-MM-dd",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-date-time-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-date-time-pattern-input"), {
      target: { value: "yyyy-MM-dd HH:mm:ss" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-date-time-pattern-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-date-time-pattern-error").textContent,
      ).toContain(LOC_DATETIME_MSG.ERROR);
    });
    expect(
      screen
        .getByTestId("developer-loc-set-date-time-pattern-text")
        .getAttribute("data-loc-date-time-pattern"),
    ).toBe("MM/dd/yyyy HH:mm:ss");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
  });

  it("sets the decimal separator only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, decimalSep: "," },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
      ).toBe(".");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-decimal-sep-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-decimal-sep-input"), {
      target: { value: " , " },
    });
    expect(
      screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
    ).toBe(".");
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
    ).toBe(".");

    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-decimal-sep-input"), {
      target: { value: " , " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { decimalSep: "," },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
    ).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(",");
    expect(screen.getByTestId("developer-loc-set-decimal-sep-notice").textContent).toBe(
      LOC_DECIMAL_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("clears a blank decimal separator and keeps the previous separator on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, decimalSep: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-decimal-sep-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-decimal-sep-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-decimal-sep-notice").textContent).toBe(
        LOC_DECIMAL_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { decimalSep: "" } });
    expect(
      screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-decimal-sep-input"), {
        target: { value: "," },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-decimal-sep-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-cancel"));
    }
  });

  it("does not show a decimal separator when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        decimalSep: ",",
        groupingSep: " ",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-decimal-sep-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-decimal-sep-input"), {
      target: { value: "," },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-decimal-sep-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-decimal-sep-error").textContent).toContain(
        LOC_DECIMAL_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-decimal-sep-text").getAttribute("data-loc-decimal-sep"),
    ).toBe(".");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
  });

  it("sets the grouping separator only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, groupingSep: "." },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
      ).toBe(",");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-grouping-sep-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-grouping-sep-input"), {
      target: { value: " . " },
    });
    expect(
      screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
    ).toBe(",");
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
    ).toBe(",");

    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-grouping-sep-input"), {
      target: { value: " . " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { groupingSep: "." },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
    ).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(".");
    expect(screen.getByTestId("developer-loc-set-grouping-sep-notice").textContent).toBe(
      LOC_GROUPING_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("clears a blank grouping separator and keeps the previous separator on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, groupingSep: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-grouping-sep-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-grouping-sep-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-grouping-sep-notice").textContent).toBe(
        LOC_GROUPING_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { groupingSep: "" } });
    expect(
      screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-grouping-sep-input"), {
        target: { value: "." },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-grouping-sep-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-cancel"));
    }
  });

  it("does not show a grouping separator when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        groupingSep: ".",
        decimalSep: ",",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-grouping-sep-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-grouping-sep-input"), {
      target: { value: "." },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-grouping-sep-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-grouping-sep-error").textContent).toContain(
        LOC_GROUPING_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-grouping-sep-text").getAttribute("data-loc-grouping-sep"),
    ).toBe(",");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
  });

  it("sets the currency code only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, currencyCode: "EUR" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
      ).toBe("USD");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-currency-code-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-code-input"), {
      target: { value: " EUR " },
    });
    expect(
      screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
    ).toBe("USD");
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
    ).toBe("USD");

    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-code-input"), {
      target: { value: " EUR " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { currencyCode: "EUR" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
    ).toBe("EUR");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "EUR",
    );
    expect(screen.getByTestId("developer-loc-set-currency-code-notice").textContent).toBe(
      LOC_CURRENCY_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank currency code and keeps the previous code on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, currencyCode: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-code-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-code-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-code-notice").textContent).toBe(
        LOC_CURRENCY_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { currencyCode: "" } });
    expect(
      screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-currency-code-input"), {
        target: { value: "EUR" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-currency-code-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
        "",
      );
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-cancel"));
    }
  });

  it("does not show a currency code when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        currencyCode: "EUR",
        groupingSep: " ",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-code-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-code-input"), {
      target: { value: "EUR" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-code-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-code-error").textContent).toContain(
        LOC_CURRENCY_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-currency-code-text").getAttribute("data-loc-currency-code"),
    ).toBe("USD");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
  });

  it("sets the currency pattern only after success and leaves language, label, description, status, and other format fields", async () => {
    const withPattern = {
      ...sampleDetail,
      format: { ...sampleDetail.format, currencyPattern: "¤#,##0.00" },
    };
    getLocaleDetail.mockResolvedValue(withPattern);
    updateLocale.mockResolvedValue({
      ...withPattern,
      format: { ...withPattern.format, currencyPattern: "#,##0.00¤" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-currency-pattern-text")
          .getAttribute("data-loc-currency-pattern"),
      ).toBe("¤#,##0.00");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-currency-pattern-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-pattern-input"), {
      target: { value: " #,##0.00¤ " },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-currency-pattern-text")
        .getAttribute("data-loc-currency-pattern"),
    ).toBe("¤#,##0.00");
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen
        .getByTestId("developer-loc-set-currency-pattern-text")
        .getAttribute("data-loc-currency-pattern"),
    ).toBe("¤#,##0.00");

    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-pattern-input"), {
      target: { value: " #,##0.00¤ " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { currencyPattern: "#,##0.00¤" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen
        .getByTestId("developer-loc-set-currency-pattern-text")
        .getAttribute("data-loc-currency-pattern"),
    ).toBe("#,##0.00¤");
    expect((screen.getByTestId("developer-loc-fmt-currency-pattern") as HTMLInputElement).value).toBe(
      "#,##0.00¤",
    );
    expect(screen.getByTestId("developer-loc-set-currency-pattern-notice").textContent).toBe(
      LOC_CUR_PAT_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank currency pattern and keeps the previous pattern on 400, 403, and 409", async () => {
    const withPattern = {
      ...sampleDetail,
      format: { ...sampleDetail.format, currencyPattern: "¤#,##0.00" },
    };
    getLocaleDetail.mockResolvedValue(withPattern);
    updateLocale.mockResolvedValue({
      ...withPattern,
      format: { ...withPattern.format, currencyPattern: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-pattern-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-pattern-notice").textContent).toBe(
        LOC_CUR_PAT_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { currencyPattern: "" } });
    expect(
      screen
        .getByTestId("developer-loc-set-currency-pattern-text")
        .getAttribute("data-loc-currency-pattern"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-currency-pattern") as HTMLInputElement).value).toBe(
      "",
    );
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-currency-pattern-input"), {
        target: { value: "#,##0.00¤" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-currency-pattern-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen
          .getByTestId("developer-loc-set-currency-pattern-text")
          .getAttribute("data-loc-currency-pattern"),
      ).toBe("");
      expect(
        (screen.getByTestId("developer-loc-fmt-currency-pattern") as HTMLInputElement).value,
      ).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-cancel"));
    }
  });

  it("does not show a currency pattern when the update changes the label or other format fields", async () => {
    const withPattern = {
      ...sampleDetail,
      format: { ...sampleDetail.format, currencyPattern: "¤#,##0.00" },
    };
    getLocaleDetail.mockResolvedValue(withPattern);
    updateLocale.mockResolvedValue({
      ...withPattern,
      label: "Renamed",
      format: {
        ...withPattern.format,
        currencyPattern: "#,##0.00¤",
        currencyCode: "EUR",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-pattern-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-currency-pattern-input"), {
      target: { value: "#,##0.00¤" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-currency-pattern-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-currency-pattern-error").textContent).toContain(
        LOC_CUR_PAT_MSG.ERROR,
      );
    });
    expect(
      screen
        .getByTestId("developer-loc-set-currency-pattern-text")
        .getAttribute("data-loc-currency-pattern"),
    ).toBe("¤#,##0.00");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-currency-pattern") as HTMLInputElement).value).toBe(
      "¤#,##0.00",
    );
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("sets the text direction only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, textDir: "rtl" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
      ).toBe("ltr");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-text-dir-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-text-dir-input"), {
      target: { value: "rtl" },
    });
    expect(
      screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
    ).toBe("ltr");
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
    ).toBe("ltr");

    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-text-dir-input"), {
      target: { value: "rtl" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { textDir: "rtl" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
    ).toBe("rtl");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("rtl");
    expect(screen.getByTestId("developer-loc-set-text-dir-notice").textContent).toBe(
      LOC_TEXT_DIR_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-time") as HTMLInputElement).value).toBe(
      "HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-datetime") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy HH:mm:ss",
    );
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("clears a blank text direction and keeps the previous direction on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, textDir: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-text-dir-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-text-dir-input"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-text-dir-notice").textContent).toBe(
        LOC_TEXT_DIR_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { textDir: "" } });
    expect(
      screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-text-dir-input"), {
        target: { value: "rtl" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-text-dir-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("");
      expect(screen.queryByTestId("developer-loc-set-text-dir-notice")).toBeNull();
      fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-cancel"));
    }
  });

  it("does not show a text direction when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        textDir: "rtl",
        decimalSep: ",",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-text-dir-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-text-dir-input"), {
      target: { value: "rtl" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-text-dir-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-text-dir-error").textContent).toContain(
        LOC_TEXT_DIR_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-text-dir-text").getAttribute("data-loc-text-dir"),
    ).toBe("ltr");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
    expect((screen.getByTestId("developer-loc-fmt-decimal") as HTMLInputElement).value).toBe(".");
  });

  it("sets the first day of week only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, firstDayOfWeek: 2 },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
      ).toBe("1");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-first-day-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-first-day-input"), {
      target: { value: "2" },
    });
    expect(
      screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
    ).toBe("1");
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
    ).toBe("1");

    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-first-day-input"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { firstDayOfWeek: 2 },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
    ).toBe("2");
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("2");
    expect(screen.getByTestId("developer-loc-set-first-day-notice").textContent).toBe(
      LOC_FIRST_DAY_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank first day of week, rejects out-of-range values, and keeps the previous value on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, firstDayOfWeek: null },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-first-day-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-first-day-input"), {
      target: { value: "8" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-first-day-error").textContent).toBe(
      LOC_FIRST_DAY_MSG.INVALID,
    );
    expect(
      screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
    ).toBe("1");

    fireEvent.change(screen.getByTestId("developer-loc-set-first-day-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-first-day-notice").textContent).toBe(
        LOC_FIRST_DAY_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { firstDayOfWeek: null } });
    expect(
      screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-first-day-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-first-day-input"), {
        target: { value: "2" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-first-day-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-first-day-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-first-day-cancel"));
    }
  });

  it("does not show a first day of week when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        firstDayOfWeek: 2,
        currencyCode: "EUR",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-first-day-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-first-day-input"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-first-day-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-first-day-error").textContent).toContain(
        LOC_FIRST_DAY_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-first-day-text").getAttribute("data-loc-first-day"),
    ).toBe("1");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("1");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("sets the measurement system only after success and leaves language, label, description, status, and other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, measurementSystem: "metric" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-measurement-text")
          .getAttribute("data-loc-measurement"),
      ).toBe("us");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-measurement-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-measurement-input"), {
      target: { value: "metric" },
    });
    expect(
      screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
    ).toBe("us");
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
    ).toBe("us");

    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-measurement-input"), {
      target: { value: "metric" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { measurementSystem: "metric" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
    ).toBe("metric");
    expect((screen.getByTestId("developer-loc-fmt-measure") as HTMLSelectElement).value).toBe(
      "metric",
    );
    expect(screen.getByTestId("developer-loc-set-measurement-notice").textContent).toBe(
      LOC_MEASURE_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("1");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank measurement system, rejects unknown values, and keeps the previous value on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      format: { ...sampleDetail.format, measurementSystem: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-measurement-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-measurement-input"), {
      target: { value: "imperial" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-measurement-error").textContent).toBe(
      LOC_MEASURE_MSG.INVALID,
    );
    expect(
      screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
    ).toBe("us");

    fireEvent.change(screen.getByTestId("developer-loc-set-measurement-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-measurement-notice").textContent).toBe(
        LOC_MEASURE_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { format: { measurementSystem: "" } });
    expect(
      screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
    ).toBe("");
    expect((screen.getByTestId("developer-loc-fmt-measure") as HTMLSelectElement).value).toBe("");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("1");

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-measurement-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-measurement-input"), {
        target: { value: "metric" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-measurement-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-measurement-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
      ).toBe("");
      expect((screen.getByTestId("developer-loc-fmt-measure") as HTMLSelectElement).value).toBe("");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-measurement-cancel"));
    }
  });

  it("does not show a measurement system when the update changes the label or other format fields", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        measurementSystem: "metric",
        currencyCode: "EUR",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-measurement-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-measurement-input"), {
      target: { value: "metric" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-measurement-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-measurement-error").textContent).toContain(
        LOC_MEASURE_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-measurement-text").getAttribute("data-loc-measurement"),
    ).toBe("us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-measure") as HTMLSelectElement).value).toBe("us");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("sets enabled status only after success and leaves language, label, description, and format", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      status: "inactive",
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-loc-set-enabled-status-text").getAttribute("data-loc-enabled-status"),
      ).toBe("active");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-enabled-status-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-enabled-status-input"), {
      target: { value: "inactive" },
    });
    expect(
      screen.getByTestId("developer-loc-set-enabled-status-text").getAttribute("data-loc-enabled-status"),
    ).toBe("active");
    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-enabled-status-text").getAttribute("data-loc-enabled-status"),
    ).toBe("active");

    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-enabled-status-input"), {
      target: { value: "inactive" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", { status: "inactive" });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("format");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-enabled-status-text").getAttribute("data-loc-enabled-status"),
    ).toBe("inactive");
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("inactive");
    expect(screen.getByTestId("developer-loc-set-enabled-status-notice").textContent).toBe(
      LOC_STATUS_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
  });

  it("keeps the previous enabled status on 400, 403, and 409", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-enabled-status-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-enabled-status-input"), {
        target: { value: "inactive" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-enabled-status-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-enabled-status-text").getAttribute("data-loc-enabled-status"),
      ).toBe("active");
      expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
      expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
      fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-cancel"));
    }
  });

  it("does not show a new enabled status when the update changes the label or format", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    updateLocale.mockResolvedValue({
      ...sampleDetail,
      status: "inactive",
      label: "Renamed",
      format: {
        ...sampleDetail.format,
        groupingSep: " ",
      },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-enabled-status-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-enabled-status-input"), {
      target: { value: "inactive" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-enabled-status-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-enabled-status-error").textContent).toContain(
        LOC_STATUS_MSG.ERROR,
      );
    });
    expect(
      screen.getByTestId("developer-loc-set-enabled-status-text").getAttribute("data-loc-enabled-status"),
    ).toBe("active");
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-fmt-grouping") as HTMLInputElement).value).toBe(",");
  });
  it("sets the default timezone only after success and leaves language, label, description, status, and other format fields", async () => {
    const detail = {
      ...sampleDetail,
      format: { ...sampleDetail.format, defaultTz: "America/New_York" },
    };
    getLocaleDetail.mockResolvedValue(detail);
    updateLocale.mockResolvedValue({
      ...detail,
      format: { ...detail.format, defaultTz: "Europe/London" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-default-tz-text")
          .getAttribute("data-loc-default-tz"),
      ).toBe("America/New_York");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-default-tz-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-default-tz-input"), {
      target: { value: "Europe/London" },
    });
    expect(
      screen.getByTestId("developer-loc-set-default-tz-text").getAttribute("data-loc-default-tz"),
    ).toBe("America/New_York");
    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-default-tz-text").getAttribute("data-loc-default-tz"),
    ).toBe("America/New_York");

    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-default-tz-input"), {
      target: { value: "Europe/London" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { defaultTz: "Europe/London" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen.getByTestId("developer-loc-set-default-tz-text").getAttribute("data-loc-default-tz"),
    ).toBe("Europe/London");
    expect(screen.getByTestId("developer-loc-set-default-tz-notice").textContent).toBe(
      LOC_DEFAULT_TZ_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("1");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank default timezone, refuses an overlong one, and keeps the previous value on 400, 403, and 409", async () => {
    const detail = {
      ...sampleDetail,
      format: { ...sampleDetail.format, defaultTz: "America/New_York" },
    };
    getLocaleDetail.mockResolvedValue(detail);
    updateLocale.mockResolvedValue({
      ...detail,
      format: { ...detail.format, defaultTz: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-default-tz-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));

    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-default-tz-input"), {
      target: { value: "z".repeat(65) },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-default-tz-error").textContent).toBe(
      LOC_DEFAULT_TZ_MSG.INVALID,
    );
    expect(
      screen.getByTestId("developer-loc-set-default-tz-text").getAttribute("data-loc-default-tz"),
    ).toBe("America/New_York");

    fireEvent.change(screen.getByTestId("developer-loc-set-default-tz-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-default-tz-notice").textContent).toBe(
        LOC_DEFAULT_TZ_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { defaultTz: "" },
    });
    expect(
      screen.getByTestId("developer-loc-set-default-tz-text").getAttribute("data-loc-default-tz"),
    ).toBe("");

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-default-tz-input"), {
        target: { value: "Europe/London" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-loc-set-default-tz-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(
        screen.getByTestId("developer-loc-set-default-tz-text").getAttribute("data-loc-default-tz"),
      ).toBe("");
      fireEvent.click(screen.getByTestId("developer-loc-set-default-tz-cancel"));
    }
  });

  it("sets the numbering system only after success and leaves language, label, description, status, and other format fields", async () => {
    const detail = {
      ...sampleDetail,
      format: { ...sampleDetail.format, numberingSystem: "latn" },
    };
    getLocaleDetail.mockResolvedValue(detail);
    updateLocale.mockResolvedValue({
      ...detail,
      format: { ...detail.format, numberingSystem: "arab" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-numbering-system-text")
          .getAttribute("data-loc-numbering-system"),
      ).toBe("latn");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-numbering-system-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-numbering-system-input"), {
      target: { value: "arab" },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-numbering-system-text")
        .getAttribute("data-loc-numbering-system"),
    ).toBe("latn");
    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen
        .getByTestId("developer-loc-set-numbering-system-text")
        .getAttribute("data-loc-numbering-system"),
    ).toBe("latn");

    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-numbering-system-input"), {
      target: { value: "arab" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { numberingSystem: "arab" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen
        .getByTestId("developer-loc-set-numbering-system-text")
        .getAttribute("data-loc-numbering-system"),
    ).toBe("arab");
    expect(screen.getByTestId("developer-loc-set-numbering-system-notice").textContent).toBe(
      LOC_NUMBERING_SYSTEM_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("1");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank numbering system, refuses an overlong one, and keeps the previous value on 400, 403, and 409", async () => {
    const detail = {
      ...sampleDetail,
      format: { ...sampleDetail.format, numberingSystem: "latn" },
    };
    getLocaleDetail.mockResolvedValue(detail);
    updateLocale.mockResolvedValue({
      ...detail,
      format: { ...detail.format, numberingSystem: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-numbering-system-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));

    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-numbering-system-input"), {
      target: { value: "z".repeat(17) },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-numbering-system-error").textContent).toBe(
      LOC_NUMBERING_SYSTEM_MSG.INVALID,
    );
    expect(
      screen
        .getByTestId("developer-loc-set-numbering-system-text")
        .getAttribute("data-loc-numbering-system"),
    ).toBe("latn");

    fireEvent.change(screen.getByTestId("developer-loc-set-numbering-system-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-numbering-system-notice").textContent).toBe(
        LOC_NUMBERING_SYSTEM_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { numberingSystem: "" },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-numbering-system-text")
        .getAttribute("data-loc-numbering-system"),
    ).toBe("");

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-numbering-system-input"), {
        target: { value: "arab" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-save"));
      await waitFor(() => {
        expect(
          screen.getByTestId("developer-loc-set-numbering-system-error").textContent,
        ).toContain(`forced ${status}`);
      });
      expect(
        screen
          .getByTestId("developer-loc-set-numbering-system-text")
          .getAttribute("data-loc-numbering-system"),
      ).toBe("");
      fireEvent.click(screen.getByTestId("developer-loc-set-numbering-system-cancel"));
    }
  });

  it("sets the calendar only after success and leaves language, label, description, status, and other format fields", async () => {
    const detail = {
      ...sampleDetail,
      format: { ...sampleDetail.format, calendar: "gregory" },
    };
    getLocaleDetail.mockResolvedValue(detail);
    updateLocale.mockResolvedValue({
      ...detail,
      format: { ...detail.format, calendar: "islamic" },
    });
    const onSaved = vi.fn();
    render(
      <LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-loc-set-calendar-text")
          .getAttribute("data-loc-calendar"),
      ).toBe("gregory");
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-edit"));
    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-calendar-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-calendar-input"), {
      target: { value: "islamic" },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-calendar-text")
        .getAttribute("data-loc-calendar"),
    ).toBe("gregory");
    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen
        .getByTestId("developer-loc-set-calendar-text")
        .getAttribute("data-loc-calendar"),
    ).toBe("gregory");

    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-calendar-input"), {
      target: { value: "islamic" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { calendar: "islamic" },
    });
    const sent = updateLocale.mock.calls.at(-1)?.[1] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("languageString");
    expect(sent).not.toHaveProperty("label");
    expect(sent).not.toHaveProperty("description");
    expect(sent).not.toHaveProperty("status");
    expect(sent).not.toHaveProperty("hasFormatProfile");
    expect(
      screen
        .getByTestId("developer-loc-set-calendar-text")
        .getAttribute("data-loc-calendar"),
    ).toBe("islamic");
    expect(screen.getByTestId("developer-loc-set-calendar-notice").textContent).toBe(
      LOC_CALENDAR_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-loc-language") as HTMLInputElement).value).toBe("en-us");
    expect((screen.getByTestId("developer-loc-label") as HTMLInputElement).value).toBe("English");
    expect((screen.getByTestId("developer-loc-description") as HTMLInputElement).value).toBe(
      "US English",
    );
    expect((screen.getByTestId("developer-loc-status") as HTMLSelectElement).value).toBe("active");
    expect((screen.getByTestId("developer-loc-fmt-date") as HTMLInputElement).value).toBe(
      "MM/dd/yyyy",
    );
    expect((screen.getByTestId("developer-loc-fmt-currency-code") as HTMLInputElement).value).toBe(
      "USD",
    );
    expect((screen.getByTestId("developer-loc-fmt-first-day") as HTMLInputElement).value).toBe("1");
    expect((screen.getByTestId("developer-loc-fmt-dir") as HTMLSelectElement).value).toBe("ltr");
  });

  it("clears a blank calendar, refuses an overlong one, and keeps the previous value on 400, 403, and 409", async () => {
    const detail = {
      ...sampleDetail,
      format: { ...sampleDetail.format, calendar: "gregory" },
    };
    getLocaleDetail.mockResolvedValue(detail);
    updateLocale.mockResolvedValue({
      ...detail,
      format: { ...detail.format, calendar: "" },
    });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-calendar-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));

    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-calendar-input"), {
      target: { value: "z".repeat(33) },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-save"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-calendar-error").textContent).toBe(
      LOC_CALENDAR_MSG.INVALID,
    );
    expect(
      screen
        .getByTestId("developer-loc-set-calendar-text")
        .getAttribute("data-loc-calendar"),
    ).toBe("gregory");

    fireEvent.change(screen.getByTestId("developer-loc-set-calendar-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-calendar-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-set-calendar-notice").textContent).toBe(
        LOC_CALENDAR_MSG.CLEARED,
      );
    });
    expect(updateLocale).toHaveBeenCalledWith("en-us", {
      format: { calendar: "" },
    });
    expect(
      screen
        .getByTestId("developer-loc-set-calendar-text")
        .getAttribute("data-loc-calendar"),
    ).toBe("");

    for (const status of [400, 403, 409]) {
      updateLocale.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-calendar-edit"));
      fireEvent.change(screen.getByTestId("developer-loc-set-calendar-input"), {
        target: { value: "islamic" },
      });
      fireEvent.click(screen.getByTestId("developer-loc-set-calendar-save"));
      await waitFor(() => {
        expect(
          screen.getByTestId("developer-loc-set-calendar-error").textContent,
        ).toContain(`forced ${status}`);
      });
      expect(
        screen
          .getByTestId("developer-loc-set-calendar-text")
          .getAttribute("data-loc-calendar"),
      ).toBe("");
      fireEvent.click(screen.getByTestId("developer-loc-set-calendar-cancel"));
    }
  });

  async function openLocalePanel() {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
  }

  it("focuses the label input when the editor opens (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    expect(screen.getByTestId("developer-loc-set-label-input")).toHaveFocus();
  });

  it("Escape cancels the label edit without calling save (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-loc-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-loc-set-label-editor")).toBeNull();
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-label-text").getAttribute("data-loc-label"),
    ).toBe("English");
  });

  it("returns focus to the label edit button after Escape (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-loc-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-loc-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-loc-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after Cancel (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-loc-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after Save (#6747)", async () => {
    await openLocalePanel();
    updateLocale.mockResolvedValue({ ...sampleDetail, label: "Renamed" });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-label-input"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-label-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-loc-set-label-editor")).toBeNull();
    });
    expect(updateLocale).toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-label-edit")).toHaveFocus();
    expect(screen.getByTestId("developer-loc-set-label-notice")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("focuses the description input when the editor opens (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    expect(screen.getByTestId("developer-loc-set-description-input")).toHaveFocus();
  });

  it("Escape cancels the description edit without calling save (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-loc-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-loc-set-description-editor")).toBeNull();
    expect(updateLocale).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("developer-loc-set-description-text").getAttribute("data-loc-description"),
    ).toBe("US English");
  });

  it("returns focus to the description edit button after Escape (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-loc-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-loc-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-loc-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after Cancel (#6747)", async () => {
    await openLocalePanel();
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-description-cancel"));
    expect(updateLocale).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-loc-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-loc-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after Save (#6747)", async () => {
    await openLocalePanel();
    updateLocale.mockResolvedValue({ ...sampleDetail, description: "note" });
    fireEvent.click(screen.getByTestId("developer-loc-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-loc-set-description-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-set-description-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-loc-set-description-editor")).toBeNull();
    });
    expect(updateLocale).toHaveBeenCalled();
    expect(screen.getByTestId("developer-loc-set-description-edit")).toHaveFocus();
    expect(screen.getByTestId("developer-loc-set-description-notice")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("switches between General, Formatting, and Translations tabs", async () => {
    await openLocalePanel();
    expect(screen.getByTestId("developer-loc-tabpanel-general")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-loc-tabpanel-formatting")).toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-loc-tabpanel-translations")).toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("developer-loc-tab-formatting"));
    expect(screen.getByTestId("developer-loc-tabpanel-general")).toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-loc-tabpanel-formatting")).not.toHaveAttribute("hidden");

    fireEvent.click(screen.getByTestId("developer-loc-tab-translations"));
    expect(screen.getByTestId("developer-loc-tabpanel-translations")).not.toHaveAttribute("hidden");
    expect(screen.getByTestId("developer-loc-tabpanel-formatting")).toHaveAttribute("hidden");
  });

  it("releases lock and offers Retry on 409 conflict and normalizes status dirty check", async () => {
    getLocaleDetail.mockResolvedValue({ ...sampleDetail, status: "ACTIVE" });
    updateLocale.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: "Locked without owner" });
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-edit"));
    // Non-lowercase backend status ("ACTIVE") should not spuriously mark dirty
    expect((screen.getByTestId("developer-loc-lock-save") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByTestId("developer-loc-description"), {
      target: { value: "Edited desc" },
    });
    fireEvent.click(screen.getByTestId("developer-loc-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-lock-retry")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-loc-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-loc-lock-retry"));
    expect(screen.queryByTestId("developer-loc-lock-retry")).toBeNull();
    expect((screen.getByTestId("developer-loc-lock-cancel") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("mounts ObjectAclSection with locale kind and detail guid", async () => {
    getLocaleDetail.mockResolvedValue(sampleDetail);
    render(<LocaleDetailPanel idOrLang="en-us" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-loc-acl-stub")).toBeTruthy();
    });
    const acl = screen.getByTestId("developer-loc-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("locale");
    expect(acl.getAttribute("data-object-guid")).toBe("0-100-1");
  });
});
