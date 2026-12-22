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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renameSite } from "../../../main/ts/api/developer/sitesApi";
import { SiteRenamePanel } from "../../../main/ts/contentExplorer/SiteRenamePanel";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";

vi.mock("../../../main/ts/api/developer/sitesApi", () => ({
  renameSite: vi.fn(),
}));

const renameSiteMock = vi.mocked(renameSite);

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof SiteRenamePanel>> = {},
) {
  const props: React.ComponentProps<typeof SiteRenamePanel> = {
    siteName: "NightlySite",
    submit: vi.fn().mockResolvedValue({ name: "RenamedSite" }),
    onRenamed: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<SiteRenamePanel {...props} />) };
}

describe("SiteRenamePanel (#4764)", () => {
  afterEach(() => {
    renameSiteMock.mockReset();
  });

  it("renders the region label, seeded input, and buttons from the catalog", () => {
    renderPanel();
    const form = screen.getByTestId("site-rename-form");
    expect(form).toHaveAttribute(
      "aria-label",
      message(EXPLORER_MSG.SITE_RENAME_PANEL_REGION),
    );
    expect(screen.getByTestId("site-rename-name")).toHaveValue("NightlySite");
    expect(screen.getByTestId("site-rename-submit").textContent).toBe(
      message(EXPLORER_MSG.SITE_RENAME_SUBMIT),
    );
    expect(screen.getByTestId("site-rename-cancel").textContent).toBe(
      message(EXPLORER_MSG.SITE_RENAME_CANCEL),
    );
  });

  it("does not submit on Cancel", () => {
    const { props } = renderPanel();
    fireEvent.click(screen.getByTestId("site-rename-cancel"));
    expect(props.submit).not.toHaveBeenCalled();
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it("uses the default REST submit when no submit prop is provided", async () => {
    renameSiteMock.mockResolvedValue({ name: "FromServer" });
    const onRenamed = vi.fn();
    render(
      <SiteRenamePanel
        siteName="NightlySite"
        onRenamed={onRenamed}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByTestId("site-rename-name"), {
      target: { value: "TypedName" },
    });
    fireEvent.click(screen.getByTestId("site-rename-submit"));
    await waitFor(() => {
      expect(renameSiteMock).toHaveBeenCalledWith("NightlySite", "TypedName");
    });
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalledWith("FromServer");
    });
  });

  it("reports the server name, falling back to the trimmed typed name", async () => {
    const submit = vi.fn().mockResolvedValue({ name: "  " });
    const onRenamed = vi.fn();
    render(
      <SiteRenamePanel
        siteName="NightlySite"
        submit={submit}
        onRenamed={onRenamed}
        onCancel={() => undefined}
      />,
    );
    fireEvent.change(screen.getByTestId("site-rename-name"), {
      target: { value: "  TypedName  " },
    });
    fireEvent.click(screen.getByTestId("site-rename-submit"));
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalledWith("TypedName");
    });
  });

  it("disables controls while the request is in flight and re-enables afterwards", async () => {
    let resolveSubmit: (value: { name?: string }) => void = () => undefined;
    const submit = vi.fn(
      () =>
        new Promise<{ name?: string }>((resolve) => {
          resolveSubmit = resolve;
        }),
    );
    const onRenamed = vi.fn();
    render(
      <SiteRenamePanel
        siteName="NightlySite"
        submit={submit}
        onRenamed={onRenamed}
        onCancel={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("site-rename-submit"));
    expect(screen.getByTestId("site-rename-name")).toBeDisabled();
    expect(screen.getByTestId("site-rename-submit")).toBeDisabled();
    expect(screen.getByTestId("site-rename-cancel")).toBeDisabled();
    expect(onRenamed).not.toHaveBeenCalled();

    await act(async () => {
      resolveSubmit({ name: "RenamedSite" });
    });
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalledWith("RenamedSite");
    });
    expect(screen.getByTestId("site-rename-submit")).not.toBeDisabled();
  });

  it.each([
    [400, EXPLORER_MSG.SITE_RENAME_ERROR_400],
    [403, EXPLORER_MSG.SITE_RENAME_ERROR_403],
    [409, EXPLORER_MSG.SITE_RENAME_ERROR_409],
    [500, EXPLORER_MSG.SITE_RENAME_ERROR_GENERIC],
  ])("maps HTTP %s to its named error and does not navigate", async (status, key) => {
    const submit = vi.fn().mockRejectedValue({
      status,
      statusText: "Error",
      body: {},
    });
    const onRenamed = vi.fn();
    render(
      <SiteRenamePanel
        siteName="NightlySite"
        submit={submit}
        onRenamed={onRenamed}
        onCancel={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("site-rename-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("site-rename-error").textContent).toBe(
        message(key),
      );
    });
    expect(onRenamed).not.toHaveBeenCalled();
  });

  it("shows the generic error for a non-API failure", async () => {
    const submit = vi.fn().mockRejectedValue(new Error("network down"));
    const onRenamed = vi.fn();
    render(
      <SiteRenamePanel
        siteName="NightlySite"
        submit={submit}
        onRenamed={onRenamed}
        onCancel={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("site-rename-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("site-rename-error").textContent).toBe(
        message(EXPLORER_MSG.SITE_RENAME_ERROR_GENERIC),
      );
    });
    expect(onRenamed).not.toHaveBeenCalled();
    expect(screen.getByTestId("site-rename-submit")).not.toBeDisabled();
  });
});
