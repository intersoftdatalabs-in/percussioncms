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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { AutosaveStorage } from "../../../main/ts/editor/editorAutosave";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";

/**
 * Explicit backstop for the drawer's live-wait assertions (#9820, PR #9781
 * pattern): the suite setup pins RTL's asyncUtilTimeout to 15s (#7338), and
 * this constant keeps that budget visible on every element-arrival wait so a
 * future setup-default change cannot silently reintroduce a short cliff on a
 * loaded host.
 */
const REVIEW_DRAWER_WAIT_TIMEOUT = 15_000;

function waitForLive<T>(
  callback: () => T,
  options?: Parameters<typeof waitFor>[1],
): Promise<T> {
  return waitFor(callback, {
    timeout: REVIEW_DRAWER_WAIT_TIMEOUT,
    ...options,
  });
}

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [
    { name: "displaytitle", value: "Welcome" },
    { name: "summary", value: "Old summary" },
  ],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
  { name: "summary", label: "Summary", control: "sys_EditBox" },
];

function fakeStorage(): AutosaveStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function baseProps(
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  return {
    fetchPreview: vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    }),
    loadTemplates: vi.fn().mockResolvedValue([
      {
        name: "rffPgGeneric",
        label: "Generic Page",
        url: "../assembler/render?sys_template=7",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [],
    }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    ...overrides,
  };
}

function renderHost(
  props: React.ComponentProps<typeof AssemblyHost>,
): { unmount: () => void } {
  return render(
    <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

/**
 * Let the host's first overlay paint (and baseline snapshot) run before the
 * spec edits a field-bar input (#9820). The host snapshots the field baseline
 * in a passive paint effect tied to the field load; under full-suite load
 * that effect can land after the first change, capturing the edit as baseline
 * so the session never goes dirty and `assembly-review-open` never renders.
 * Draining macrotask rounds inside act (the pageOverrides flushAsync idiom)
 * runs the pending paint tasks; the caller then re-queries the live node.
 */
async function flushFirstPaint(): Promise<void> {
  await act(async () => {
    for (let round = 0; round < 3; round += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  });
}

async function awaitField(name: string): Promise<HTMLInputElement> {
  await waitForLive(() => {
    expect(screen.getByTestId(`assembly-overlay-field-${name}`)).toBeTruthy();
  });
  await flushFirstPaint();
  return screen.getByTestId(
    `assembly-overlay-field-${name}`,
  ) as HTMLInputElement;
}

async function dirtyTitleAndSummary(): Promise<void> {
  const title = await awaitField("displaytitle");
  const summary = await awaitField("summary");
  fireEvent.change(title, { target: { value: "Edited title" } });
  fireEvent.change(summary, { target: { value: "Edited summary" } });
  await waitForLive(() => {
    expect(screen.getByTestId("assembly-review-open")).toBeTruthy();
  });
}

describe("AssemblyHost unsaved-changes review drawer (#9404)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("is hidden while the session is clean", async () => {
    renderHost(baseProps());
    await awaitField("displaytitle");
    expect(screen.queryByTestId("assembly-review-open")).toBeNull();
    expect(screen.queryByTestId("assembly-review-drawer")).toBeNull();
    expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
  });

  it("lists changed fields old→new and omits unchanged fields", async () => {
    renderHost(baseProps());
    const title = await awaitField("displaytitle");
    fireEvent.change(title, { target: { value: "Edited title" } });
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-drawer")).toBeTruthy();
    });
    expect(screen.getByTestId("assembly-review-row-42-displaytitle")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-review-old-42-displaytitle").textContent,
    ).toBe("Welcome");
    expect(
      screen.getByTestId("assembly-review-new-42-displaytitle").textContent,
    ).toBe("Edited title");
    expect(screen.queryByTestId("assembly-review-row-42-summary")).toBeNull();
    expect(screen.getByTestId("assembly-review-notice").textContent).toContain(
      "1",
    );
  });

  it("refreshes the open drawer row on a value-only edit to an already-dirty field (#9474)", async () => {
    renderHost(baseProps());
    const title = await awaitField("displaytitle");
    fireEvent.change(title, { target: { value: "Edited title" } });
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-row-42-displaytitle")).toBeTruthy();
    });
    expect(
      screen.getByTestId("assembly-review-new-42-displaytitle").textContent,
    ).toBe("Edited title");

    // Value-only edit: the dirty-name set is still just {displaytitle},
    // so dirtyFieldNames identity is preserved by syncSessionDraft. The
    // open drawer must still re-derive the row's new value.
    fireEvent.change(screen.getByTestId("assembly-overlay-field-displaytitle"), {
      target: { value: "Edited title again" },
    });
    await waitForLive(() => {
      expect(
        screen.getByTestId("assembly-review-new-42-displaytitle").textContent,
      ).toBe("Edited title again");
    });
    expect(
      screen.getByTestId("assembly-review-old-42-displaytitle").textContent,
    ).toBe("Welcome");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(screen.queryByTestId("assembly-review-row-42-summary")).toBeNull();
  });

  it("per-field revert restores one painted field, updates the autosave draft, and keeps reviewing", async () => {
    const storage = fakeStorage();
    renderHost(baseProps({ autosaveStorage: storage }));
    await dirtyTitleAndSummary();
    await waitForLive(() => {
      const stored = JSON.parse(
        storage.map.get("perc-assembly-autosave-42") ?? "{}",
      );
      expect(stored.draft?.["42\ndisplaytitle"]).toBe("Edited title");
    });

    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(
        screen.getByTestId("assembly-review-revert-42-displaytitle"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-revert-42-displaytitle"));

    // Painted field-bar value returns to the baseline; sibling edit stays.
    await waitForLive(() => {
      expect(
        (screen.getByTestId(
          "assembly-overlay-field-displaytitle",
        ) as HTMLInputElement).value,
      ).toBe("Welcome");
    });
    expect(
      (screen.getByTestId("assembly-overlay-field-summary") as HTMLInputElement)
        .value,
    ).toBe("Edited summary");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(screen.getByTestId("assembly-review-drawer")).toBeTruthy();
    expect(screen.queryByTestId("assembly-review-row-42-displaytitle")).toBeNull();
    expect(screen.getByTestId("assembly-review-row-42-summary")).toBeTruthy();

    // Autosave draft mirrors the reverted value (no longer the edit)
    // and keeps the still-dirty sibling edit.
    await waitForLive(() => {
      const stored = JSON.parse(
        storage.map.get("perc-assembly-autosave-42") ?? "{}",
      );
      expect(stored.draft?.["42\ndisplaytitle"]).toBe("Welcome");
      expect(stored.draft?.["42\nsummary"]).toBe("Edited summary");
    });

    // Focus moved to the next remaining revert button.
    await waitForLive(() => {
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "assembly-review-revert-42-summary",
      );
    });
  });

  it("bulk revert restores all Content fields and clears the session and draft", async () => {
    const storage = fakeStorage();
    renderHost(baseProps({ autosaveStorage: storage }));
    await dirtyTitleAndSummary();
    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-revert-all")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-revert-all"));

    await waitForLive(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Welcome");
    expect(
      (screen.getByTestId("assembly-overlay-field-summary") as HTMLInputElement)
        .value,
    ).toBe("Old summary");
    expect(screen.getByTestId("assembly-review-empty")).toBeTruthy();
    expect(screen.getByTestId("assembly-review-notice").textContent).toContain(
      "All changes reverted",
    );
    await waitForLive(() => {
      expect(storage.map.has("perc-assembly-autosave-42")).toBe(false);
    });
  });

  it("bulk revert does not touch a same-named snippet field (#9474)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<h1 data-perc-field="displaytitle">Welcome</h1>` +
      `<span data-perc-field="displaytitle" data-assembly-content-id="77">Snippet title</span>`;
    renderHost(baseProps({ getPreviewDocument: () => previewDoc }));
    // Wait for the overlay paint (page node + same-named snippet node
    // stamped, baseline snapshot taken). After paint the page field is
    // inline-editable in the preview, so the edit happens there — the
    // field bar swaps its input for an inline chip at paint time.
    await waitForLive(() => {
      expect(
        previewDoc
          .querySelector('[data-assembly-content-id="77"]')
          ?.getAttribute("data-assembly-field"),
      ).toBe("displaytitle");
    });
    const pageNode = previewDoc.querySelector(
      '[data-assembly-field="displaytitle"]:not([data-assembly-content-id="77"])',
    );
    expect(pageNode?.textContent).toBe("Welcome");
    pageNode!.textContent = "Edited title";
    // Native dispatch (fireEvent cannot use a window-less preview
    // document): the host's preview input listener re-syncs the session.
    const inputEvent = previewDoc.createEvent("Event");
    inputEvent.initEvent("input", true, false);
    pageNode!.dispatchEvent(inputEvent);
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-revert-all")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-revert-all"));

    await waitForLive(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    // The page field returns to its stored value...
    expect(pageNode?.textContent).toBe("Welcome");
    // ...but the same-named snippet field keeps its own value: bulk
    // revert must not paint the page value into it (and the baseline
    // re-snapshot must not adopt such a value as clean).
    expect(
      previewDoc.querySelector('[data-assembly-content-id="77"]')?.textContent,
    ).toBe("Snippet title");
  });

  it("refuses per-field revert of a non-owner row with no baseline snapshot, with an announced reason (#9473)", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML = `<h1 data-perc-field="displaytitle">Welcome</h1>`;
    renderHost(baseProps({ getPreviewDocument: () => previewDoc }));
    // Wait for the overlay paint (page node stamped, baseline snapshot
    // taken). The snippet node below appears only AFTER that snapshot,
    // simulating the paint/snapshot race: its row has no baseline entry.
    await waitForLive(() => {
      expect(
        previewDoc.querySelector('[data-assembly-field="displaytitle"]'),
      ).toBeTruthy();
    });
    const snippetNode = previewDoc.createElement("span");
    snippetNode.setAttribute("data-assembly-field", "displaytitle");
    snippetNode.setAttribute("data-assembly-content-id", "77");
    snippetNode.textContent = "Snippet edit";
    previewDoc.body.appendChild(snippetNode);
    // Native dispatch (fireEvent cannot use a window-less preview
    // document): the host's preview input listener re-syncs the session.
    const inputEvent = previewDoc.createEvent("Event");
    inputEvent.initEvent("input", true, false);
    snippetNode.dispatchEvent(inputEvent);
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(
        screen.getByTestId("assembly-review-revert-77-displaytitle"),
      ).toBeTruthy();
    });
    // The non-owner row lists the change with no known old value...
    expect(
      screen.getByTestId("assembly-review-old-77-displaytitle").textContent,
    ).toBe("");
    expect(
      screen.getByTestId("assembly-review-new-77-displaytitle").textContent,
    ).toBe("Snippet edit");

    fireEvent.click(
      screen.getByTestId("assembly-review-revert-77-displaytitle"),
    );

    // ...and reverting it refuses with an announced reason instead of
    // silently doing nothing: the always-mounted status notice names
    // the field and says the change was left unchanged.
    await waitForLive(() => {
      expect(
        screen.getByTestId("assembly-review-notice").textContent,
      ).toContain("Could not revert Title");
      expect(
        screen.getByTestId("assembly-review-notice").textContent,
      ).toContain("left unchanged");
    });
    // The painted snippet value is untouched (never the page owner's
    // same-named stored "Welcome"), the row stays listed, and the
    // session stays dirty.
    expect(snippetNode.textContent).toBe("Snippet edit");
    expect(screen.getByTestId("assembly-review-row-77-displaytitle")).toBeTruthy();
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    // Focus returns to the refused row's revert button.
    await waitForLive(() => {
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "assembly-review-revert-77-displaytitle",
      );
    });
  });

  it("Escape closes the drawer, changes nothing, and restores focus to the opener", async () => {
    renderHost(baseProps());
    const title = await awaitField("displaytitle");
    fireEvent.change(title, { target: { value: "Edited title" } });
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-review-open"));
    await waitForLive(() => {
      expect(screen.getByTestId("assembly-review-drawer")).toBeTruthy();
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitForLive(() => {
      expect(screen.queryByTestId("assembly-review-drawer")).toBeNull();
    });
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Edited title");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "assembly-review-open",
    );
  });
});
