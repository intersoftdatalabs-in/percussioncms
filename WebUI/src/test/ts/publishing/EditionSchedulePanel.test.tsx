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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateEdition } from "@/api/publishing/designApi";
import type { EditionSummary } from "@/api/publishing/designApi";
import { EXPLORER_MSG } from "@/contentExplorer/messages";
import { message } from "@/i18n/message";
import { editionScheduleInputDefaults } from "@/publishing/editionSchedule";
import { EditionSchedulePanel } from "@/publishing/design/EditionSchedulePanel";

vi.mock("@/api/publishing/designApi", () => ({
  updateEdition: vi.fn(),
}));

const updateMock = vi.mocked(updateEdition);

const edition: EditionSummary = {
  editionId: "12",
  name: "NightEd",
  siteId: "1",
  comment: "keep-me",
  priority: 1,
  startDate: "11/09/2026 08:00 am",
  endDate: "11/10/2026 05:00 pm",
};

function renderPanel(value: EditionSummary = edition) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <EditionSchedulePanel
      edition={value}
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

describe("EditionSchedulePanel", () => {
  beforeEach(() => {
    updateMock.mockReset();
  });

  it("renders read-only metadata and prefilled schedule inputs", () => {
    renderPanel();
    const defaults = editionScheduleInputDefaults(edition);
    expect(screen.getByText("Edition schedule")).toBeTruthy();
    expect(screen.getByTestId("edition-schedule-name")).toHaveTextContent(
      "NightEd",
    );
    expect(screen.getByTestId("edition-schedule-priority")).toHaveTextContent(
      "1",
    );
    expect(screen.getByTestId("edition-schedule-comment")).toHaveTextContent(
      "keep-me",
    );
    expect(
      (screen.getByTestId("edition-schedule-start-input") as HTMLInputElement)
        .value,
    ).toBe(defaults.startLocal);
    expect(
      (screen.getByTestId("edition-schedule-end-input") as HTMLInputElement)
        .value,
    ).toBe(defaults.endLocal);
  });

  it("renders blank priority and schedule when the edition has none", () => {
    renderPanel({
      editionId: "13",
      name: "BareEd",
      priority: undefined,
      comment: undefined,
      startDate: null,
      endDate: null,
    });
    expect(screen.getByTestId("edition-schedule-priority")).toHaveTextContent("");
    expect(
      (screen.getByTestId("edition-schedule-start-input") as HTMLInputElement)
        .value,
    ).toBe("");
    expect(
      (screen.getByTestId("edition-schedule-end-input") as HTMLInputElement)
        .value,
    ).toBe("");
  });

  it("saves both schedule dates and reports them", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.change(screen.getByTestId("edition-schedule-start-input"), {
      target: { value: "2026-11-11T08:00" },
    });
    fireEvent.change(screen.getByTestId("edition-schedule-end-input"), {
      target: { value: "2026-11-12T17:00" },
    });
    fireEvent.click(screen.getByTestId("edition-schedule-save"));
    const expected = {
      startDate: "11/11/2026 08:00 am",
      endDate: "11/12/2026 05:00 pm",
    };
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("12", expected);
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expected));
    const body = updateMock.mock.calls[0][1];
    expect(body).not.toHaveProperty("name");
    expect(body).not.toHaveProperty("priority");
    expect(body).not.toHaveProperty("comment");
    expect(body).not.toHaveProperty("siteId");
  });

  it("clears the stored schedule when both fields are blank", async () => {
    updateMock.mockResolvedValue({});
    const { onSaved } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-schedule-clear"));
    expect(screen.getByTestId("edition-schedule-start-input")).toHaveValue("");
    expect(screen.getByTestId("edition-schedule-end-input")).toHaveValue("");
    fireEvent.click(screen.getByTestId("edition-schedule-save"));
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith("12", {
        startDate: "",
        endDate: "",
      });
    });
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith({ startDate: "", endDate: "" }),
    );
  });

  it("rejects an expiry before the embargo without calling the server", async () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("edition-schedule-start-input"), {
      target: { value: "2026-11-12T08:00" },
    });
    fireEvent.change(screen.getByTestId("edition-schedule-end-input"), {
      target: { value: "2026-11-11T08:00" },
    });
    fireEvent.click(screen.getByTestId("edition-schedule-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      message(EXPLORER_MSG.SCHEDULE_DATE_RANGE),
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("rejects equal embargo and expiry dates without calling the server", async () => {
    renderPanel();
    fireEvent.change(screen.getByTestId("edition-schedule-start-input"), {
      target: { value: "2026-11-11T08:00" },
    });
    fireEvent.change(screen.getByTestId("edition-schedule-end-input"), {
      target: { value: "2026-11-11T08:00" },
    });
    fireEvent.click(screen.getByTestId("edition-schedule-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      message(EXPLORER_MSG.SCHEDULE_DATES_SAME),
    );
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("does not call the server when the edition has no id", () => {
    renderPanel({ ...edition, editionId: undefined });
    fireEvent.click(screen.getByTestId("edition-schedule-save"));
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("calls onCancel without saving", () => {
    const { onCancel } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-schedule-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it.each([
    [403, "Publish Forbidden", /Forbidden|403/i],
    [409, "Edition name already exists", /Edition name already exists/i],
    [400, "Invalid schedule date", /Invalid schedule date/i],
    [500, "", /Error|500/i],
  ])("shows the HTTP %s alert and keeps the form", async (status, bodyMessage, pattern) => {
    updateMock.mockRejectedValue({
      status,
      statusText: String(status),
      body: bodyMessage ? { message: bodyMessage } : {},
    });
    const { onSaved } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-schedule-save"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pattern);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByTestId("edition-schedule-form")).toBeTruthy();
    expect(screen.getByTestId("edition-schedule-save")).not.toBeDisabled();
    expect(updateMock).toHaveBeenCalledTimes(1);
  });

  it("disables clear/save/cancel while saving and ignores a repeat click", async () => {
    let resolveSave!: (value: unknown) => void;
    updateMock.mockReturnValue(
      new Promise<unknown>((resolve) => {
        resolveSave = resolve;
      }) as never,
    );
    const { onSaved } = renderPanel();
    fireEvent.click(screen.getByTestId("edition-schedule-save"));

    const clear = screen.getByTestId("edition-schedule-clear");
    const save = screen.getByTestId("edition-schedule-save");
    const cancel = screen.getByTestId("edition-schedule-cancel");
    expect(clear).toBeDisabled();
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();
    fireEvent.click(save);
    expect(updateMock).toHaveBeenCalledTimes(1);

    resolveSave({});
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    await waitFor(() => expect(save).not.toBeDisabled());
    expect(clear).not.toBeDisabled();
    expect(cancel).not.toBeDisabled();
  });
});
