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

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

function itemFields(contentType: string): ItemEditorFields {
  return {
    contentId: "77",
    contentType,
    name: "Item",
    checkoutUser: "admin",
    revision: 1,
    fields: [{ name: "sys_title", value: "Generic Rhythmyx item" }],
  };
}

function renderHost(
  contentType: string,
  props: React.ComponentProps<typeof EditorHost> = {},
): void {
  render(
    <MemoryRouter initialEntries={["/editor?contentId=77&mode=edit"]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={vi.fn().mockResolvedValue(undefined)}
              loadFields={vi.fn().mockResolvedValue(itemFields(contentType))}
              loadType={async () => ({
                fields: [
                  { name: "sys_title", label: "Title", readOnly: false },
                ],
              })}
              {...props}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function awaitField(): Promise<HTMLElement> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
  });
  return screen.getByTestId("editor-field-sys_title");
}

describe("EditorHost non-page Rhythmyx item routing (spec 998 FR-011 / T021)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens a generic custom-type item in the form host with no page-only chrome", async () => {
    renderHost("acmeJobPosting");
    await awaitField();

    const host = screen.getByTestId("editor-host");
    expect(host.getAttribute("data-item-class")).toBe("generic");
    expect(host.getAttribute("data-item-host")).toBe("editor");
    // Page-only surfaces never render for a non-page item.
    expect(screen.queryByTestId("editor-site-impact-toggle")).toBeNull();
    expect(screen.queryByTestId("editor-page-template")).toBeNull();
    // Generic Rhythmyx items still publish through the page/render endpoint
    // affinity, so Publish now stays available.
    expect(screen.getByTestId("editor-publish-now")).toBeTruthy();
  });

  it("keeps shared-asset chrome on an asset item and page chrome on a page", async () => {
    renderHost("percImage");
    await awaitField();
    expect(
      screen.getByTestId("editor-host").getAttribute("data-item-class"),
    ).toBe("asset");
    expect(screen.queryByTestId("editor-site-impact-toggle")).toBeNull();
    cleanup();

    renderHost("percPage");
    await awaitField();
    expect(
      screen.getByTestId("editor-host").getAttribute("data-item-class"),
    ).toBe("page");
    expect(screen.getByTestId("editor-site-impact-toggle")).toBeTruthy();
  });

  it("never offers publish or preview for a template content type", async () => {
    const preview = vi.fn().mockResolvedValue(undefined);
    renderHost("sys_template", { previewItem: preview });
    await awaitField();
    expect(screen.queryByTestId("editor-publish-now")).toBeNull();
    expect(screen.queryByTestId("editor-preview")).toBeNull();
  });

  it("uses the generic-item class for an unknown blank content type without crashing", async () => {
    renderHost("");
    await awaitField();
    expect(
      screen.getByTestId("editor-host").getAttribute("data-item-class"),
    ).toBe("unknown");
    expect(screen.getByTestId("editor-overlay").textContent).toContain(
      EDITOR_MSG.TITLE.replace("perc.ui.editor@", ""),
    );
  });
});
