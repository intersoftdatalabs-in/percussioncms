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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import {
  defaultReducedActionHandlers,
  ReducedActions,
} from "../../../main/ts/contentExplorer/ReducedActions";
import type { ReducedActionHandlers } from "../../../main/ts/contentExplorer/ReducedActions";
import { mockFetch } from "./setup";
import { renderA11yGate } from "./a11y";

/**
 * Single wall-clock budget for every polling gate in this file (#7207).
 * Each round trip here is purely microtask-driven (mocked promises
 * resolve, then setState, then render) with no real timers involved,
 * so the gates are deterministic in outcome; the budget is strictly a
 * backstop for loaded-worker scheduling lag. Every {@code findBy} and
 * {@code waitFor} uses it explicitly: the 1s/5s testing-library
 * defaults are the most-tripped cliffs when hundreds of suite files
 * share the worker host (same rationale as {@code RETRY_ROUND_TRIP_TIMEOUT}
 * in #7122 and the #7147 bin-lifecycle slice).
 */
const REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7207, same load-contention rationale as
 * the #7147 slice). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const REDUCED_ACTIONS_TEST_TIMEOUT = 30_000;

const FOLDER: PSPathItem = {
  id: "f-1",
  path: "/Sites/Foo",
  name: "Foo",
  type: "folder",
  accessLevel: "ADMIN",
};

const READ_ONLY: PSPathItem = {
  id: "r-1",
  path: "/Sites/Foo/RO",
  name: "RO",
  type: "page",
  accessLevel: "READ",
};

function makeHandlers(): {
  handlers: ReducedActionHandlers;
  calls: Record<keyof ReducedActionHandlers, unknown[]>;
} {
  const calls: Record<string, unknown[]> = {
    onOpen: [],
    onPreview: [],
    onCreateFolder: [],
    onRename: [],
    onMove: [],
    onCopy: [],
    onDelete: [],
    onRestore: [],
    onPurge: [],
    onEmptyRecycle: [],
  };
  const handlers: ReducedActionHandlers = {
    onOpen: (item) => calls.onOpen.push(item),
    onPreview: (item) => calls.onPreview.push(item),
    onCreateFolder: async (parent, name) =>
      calls.onCreateFolder.push({ parent, name }),
    onRename: async (item, newName) => calls.onRename.push({ item, newName }),
    onMove: async (item, targetPath) =>
      calls.onMove.push({ item, targetPath }),
    onCopy: async (item, targetPath) =>
      calls.onCopy.push({ item, targetPath }),
    onDelete: async (item) => calls.onDelete.push(item),
    onRestore: async (item) => calls.onRestore.push(item),
    onPurge: async (item) => calls.onPurge.push(item),
    onEmptyRecycle: async () => calls.onEmptyRecycle.push(true),
    prompt: () => null,
    confirm: () => false,
  };
  return { handlers, calls: calls as Record<keyof ReducedActionHandlers, unknown[]> };
}

describe("ReducedActions", () => {
  it("disables item-scoped actions when no item is selected", () => {
    const { handlers } = makeHandlers();
    render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-open")).toBeDisabled();
    expect(screen.getByTestId("action-rename")).toBeDisabled();
    expect(screen.getByTestId("action-delete")).toBeDisabled();
    expect(screen.getByTestId("action-create-folder")).toBeEnabled();
  });

  it("disables the Preview button when no preview handler is supplied", () => {
    const { handlers } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={FOLDER}
        handlers={handlers}
        hasPreviewHandler={false}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-preview")).toBeDisabled();
  });

  it("keeps Open enabled for folders so browse does not use the editor (#3638)", () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={FOLDER}
        handlers={handlers}
        hasPreviewHandler={true}
        onError={() => undefined}
      />,
    );
    const open = screen.getByTestId("action-open");
    expect(open).toBeEnabled();
    fireEvent.click(open);
    expect(calls.onOpen).toHaveLength(1);
    expect(calls.onOpen[0]).toMatchObject({ type: "folder" });
  });

  it("disables Preview for folders even when a handler is present (#2733)", () => {
    const { handlers } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={FOLDER}
        handlers={handlers}
        hasPreviewHandler={true}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-preview")).toBeDisabled();
  });

  it("enables Preview for listed percPage rows (#3456)", () => {
    const { handlers, calls } = makeHandlers();
    const listed: PSPathItem = {
      id: "16777215-101-9",
      name: "About",
      path: "/Sites/Corporate_Investments/Pages/About",
      type: "percPage",
      leaf: false,
      accessLevel: "READ",
    };
    render(
      <ReducedActions
        item={listed}
        folder={FOLDER}
        handlers={handlers}
        hasPreviewHandler={true}
        onError={() => undefined}
      />,
    );
    const btn = screen.getByTestId("action-preview");
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(calls.onPreview).toHaveLength(1);
    expect(calls.onPreview[0]).toMatchObject({ type: "percPage" });
  });

  it("enables the Preview button for previewable pages when a handler is supplied (#2733)", () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={READ_ONLY}
        folder={FOLDER}
        handlers={handlers}
        hasPreviewHandler={true}
        onError={() => undefined}
      />,
    );
    const btn = screen.getByTestId("action-preview");
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(calls.onPreview).toHaveLength(1);
  });

  it("enables delete on writable folders and items, not view-only (#4602)", () => {
    const { handlers } = makeHandlers();
    const { rerender } = render(
      <ReducedActions
        item={READ_ONLY}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-delete")).toBeDisabled();
    rerender(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-delete")).toBeEnabled();
    expect(screen.getByTestId("action-restore")).toBeDisabled();
    expect(screen.queryByTestId("action-purge")).not.toBeInTheDocument();
    const asset: PSPathItem = {
      id: "a-4602",
      path: "/Assets/qa4602",
      name: "qa4602",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    rerender(
      <ReducedActions
        item={asset}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-delete")).toBeEnabled();
  });

  it("enables Restore only for writable recycle-bin selections (#4700)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const recycled: PSPathItem = {
      id: "1-101-9",
      path: "/Recycling/Assets/qa4700",
      name: "qa4700",
      type: "percSimpleTextAsset",
      accessLevel: "WRITE",
      leaf: true,
    };
    render(
      <ReducedActions
        item={recycled}
        folder={{
          id: "bin",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
          accessLevel: "ADMIN",
        }}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    const restore = screen.getByTestId("action-restore");
    expect(restore).toBeEnabled();
    fireEvent.click(restore);
    // Single-item restore confirms naming the recycled row (#6470).
    const dialog = await screen.findByTestId("explorer-restore-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(dialog).toHaveTextContent(/qa4700/);
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    await waitFor(() => expect(calls.onRestore).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onRestore[0]).toMatchObject({ id: "1-101-9" });
    expect(screen.getByTestId("action-purge")).toBeEnabled();
  });

  it("does not restore when the single-item confirm is cancelled (#6470)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={{
          id: "1-101-9",
          path: "/Recycling/Assets/qa4700",
          name: "qa4700",
          type: "percSimpleTextAsset",
          accessLevel: "WRITE",
          leaf: true,
        }}
        folder={{
          id: "bin",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
          accessLevel: "ADMIN",
        }}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-restore"));
    await screen.findByTestId("explorer-restore-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-restore-cancel"));
    expect(calls.onRestore).toHaveLength(0);
  });

  it("purges one recycled item only after confirm (#4763)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.confirm = () => true;
    const recycled: PSPathItem = {
      id: "1-101-9",
      path: "/Recycling/Assets/qa4763",
      name: "qa4763",
      type: "percSimpleTextAsset",
      accessLevel: "WRITE",
      leaf: true,
    };
    render(
      <ReducedActions
        item={recycled}
        folder={{
          id: "bin",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
          accessLevel: "ADMIN",
        }}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-purge"));
    await waitFor(() => expect(calls.onPurge).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onPurge[0]).toMatchObject({ id: "1-101-9" });
  });

  it("does not purge when confirm is cancelled (#4763)", () => {
    const { handlers, calls } = makeHandlers();
    handlers.confirm = () => false;
    render(
      <ReducedActions
        item={{
          id: "1-101-9",
          path: "/Recycling/Assets/qa4763",
          name: "qa4763",
          type: "folder",
          accessLevel: "WRITE",
        }}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-purge"));
    expect(calls.onPurge).toHaveLength(0);
  });

  it("renames a selected folder only after confirm (#5038)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={{ ...FOLDER, path: "/Assets/Foo" }}
        folder={{ ...FOLDER, path: "/Assets" }}
        handlers={handlers}
        siblingFolderNames={["Foo", "Taken"]}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("folder-rename-cancel"));
    expect(calls.onRename).toHaveLength(0);
    expect(screen.queryByTestId("explorer-folder-rename")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("action-rename"));
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(calls.onRename).toHaveLength(0);
    expect(screen.getByTestId("folder-rename-error")).toBeInTheDocument();

    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "taken" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(calls.onRename).toHaveLength(0);

    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    await waitFor(() => expect(calls.onRename).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onRename[0]).toMatchObject({
      item: { path: "/Assets/Foo", name: "Foo" },
      newName: "Renamed",
    });
  });

  it("does not rename a site root with folder rename (#5038)", () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    const site: PSPathItem = {
      id: "s-1",
      path: "/Sites/Demo",
      name: "Demo",
      type: "site",
      accessLevel: "ADMIN",
    };
    render(
      <ReducedActions
        item={site}
        folder={null}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    expect(calls.onRename).toHaveLength(0);
    expect(screen.queryByTestId("explorer-folder-rename")).not.toBeInTheDocument();
    expect(errors.join(" ")).toMatch(/Rename Site/i);
  });

  it("keeps the folder rename dialog open on HTTP 409 (#5038)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const folder = { ...FOLDER, path: "/Assets/Foo" };
    handlers.onRename = async () => {
      calls.onRename.push({ item: folder, newName: "Clash" });
      throw { status: 409, statusText: "Conflict", body: null };
    };
    render(
      <ReducedActions
        item={folder}
        folder={folder}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "Clash" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("folder-rename-error")).toBeInTheDocument(),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();
    expect(calls.onRename).toHaveLength(1);
  });

  it("does not rename a folder when the new name contains a NUL (#5478)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const { container } = render(
      <ReducedActions
        item={{ ...FOLDER, path: "/Assets/Foo" }}
        folder={{ ...FOLDER, path: "/Assets" }}
        handlers={handlers}
        siblingFolderNames={["Foo", "Taken"]}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "New\u0000Name" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(calls.onRename).toHaveLength(0);
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();
    expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
      /cannot be stored/i,
    );
    await renderA11yGate(container);
  });

  it("keeps the folder rename dialog open on HTTP 400 and 403 (#5478)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    let status = 400;
    const folder = { ...FOLDER, path: "/Assets/Foo" };
    handlers.onRename = async () => {
      calls.onRename.push({ item: folder, newName: "Next" });
      throw { status, statusText: "no", body: null };
    };
    render(
      <ReducedActions
        item={folder}
        folder={folder}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "Next" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
        /not valid/i,
      ),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();

    status = 403;
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "Next2" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
        /permission/i,
      ),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();
    expect(calls.onRename).toHaveLength(2);
  });

  it("fires onCreateFolder when the user enters a name via the prompt helper", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = () => "My Folder";
    render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-create-folder"));
    await waitFor(() => expect(calls.onCreateFolder).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onCreateFolder[0]).toMatchObject({
      parent: FOLDER,
      name: "My Folder",
    });
  });

  it("does not create when the folder name contains a path separator", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = () => "a/b";
    const errors: string[] = [];
    render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    fireEvent.click(screen.getByTestId("action-create-folder"));
    await waitFor(() => expect(errors.length).toBeGreaterThan(0), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onCreateFolder).toHaveLength(0);
  });

  it("renames a selected item when the prompt returns a new name (#5480)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = () => "Home2";
    const asset: PSPathItem = {
      id: "a-5480",
      path: "/Assets/Home",
      name: "Home",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    render(
      <ReducedActions
        item={asset}
        folder={{ ...FOLDER, path: "/Assets", name: "Assets" }}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    await waitFor(() => expect(calls.onRename).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onRename[0]).toMatchObject({
      item: { path: "/Assets/Home", name: "Home" },
      newName: "Home2",
    });
    expect(screen.queryByTestId("explorer-folder-rename")).not.toBeInTheDocument();
  });

  it("does not rename an item when the new name contains a NUL (#5480)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = () => "Home\u00002";
    const errors: string[] = [];
    const asset: PSPathItem = {
      id: "a-5480",
      path: "/Assets/Home",
      name: "Home",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    const { container } = render(
      <ReducedActions
        item={asset}
        folder={{ ...FOLDER, path: "/Assets", name: "Assets" }}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    expect(calls.onRename).toHaveLength(0);
    expect(screen.queryByTestId("explorer-folder-rename")).not.toBeInTheDocument();
    expect(errors.join(" ")).toMatch(/cannot be stored/i);
    await renderA11yGate(container);
  });

  it("does not rename when the item prompt is empty, cancelled, or unchanged (#5480)", () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    const asset: PSPathItem = {
      id: "a-5480",
      path: "/Assets/Home",
      name: "Home",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    render(
      <ReducedActions
        item={asset}
        folder={{ ...FOLDER, path: "/Assets", name: "Assets" }}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    handlers.prompt = () => "";
    fireEvent.click(screen.getByTestId("action-rename"));
    handlers.prompt = () => null;
    fireEvent.click(screen.getByTestId("action-rename"));
    handlers.prompt = () => "Home";
    fireEvent.click(screen.getByTestId("action-rename"));
    expect(calls.onRename).toHaveLength(0);
    expect(errors).toEqual([]);
    expect(screen.queryByTestId("explorer-folder-rename")).not.toBeInTheDocument();
  });

  it("does not claim success when item-rename HTTP 400, 403, or 409 (#5480)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    let status = 400;
    const asset: PSPathItem = {
      id: "a-5480",
      path: "/Assets/Home",
      name: "Home",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    handlers.prompt = () => "Home2";
    handlers.onRename = async (item, newName) => {
      calls.onRename.push({ item, newName });
      throw { status, statusText: "no", body: null };
    };
    render(
      <ReducedActions
        item={asset}
        folder={{ ...FOLDER, path: "/Assets", name: "Assets" }}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    for (const code of [400, 403, 409]) {
      status = code;
      fireEvent.click(screen.getByTestId("action-rename"));
      await waitFor(() => expect(errors.length).toBeGreaterThan(0), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
      errors.length = 0;
    }
    expect(calls.onRename).toHaveLength(3);
    expect(screen.queryByTestId("explorer-folder-rename")).not.toBeInTheDocument();
  });

  it("does not create when the folder name contains a NUL (#5479)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = () => "New\u0000Folder";
    const errors: string[] = [];
    const { container } = render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    fireEvent.click(screen.getByTestId("action-create-folder"));
    expect(calls.onCreateFolder).toHaveLength(0);
    expect(errors.join(" ")).toMatch(/cannot be stored/i);
    await renderA11yGate(container);
  });

  it("does not create when the new-folder prompt is empty or cancelled (#5479)", () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    handlers.prompt = () => "";
    fireEvent.click(screen.getByTestId("action-create-folder"));
    handlers.prompt = () => null;
    fireEvent.click(screen.getByTestId("action-create-folder"));
    expect(calls.onCreateFolder).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  it("does not claim success when create-folder HTTP 400, 403, or 409 (#5479)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    let status = 400;
    handlers.prompt = () => "qa5479";
    handlers.onCreateFolder = async (parent, name) => {
      calls.onCreateFolder.push({ parent, name });
      throw { status, statusText: "no", body: null };
    };
    render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    for (const code of [400, 403, 409]) {
      status = code;
      fireEvent.click(screen.getByTestId("action-create-folder"));
      await waitFor(() => expect(errors.length).toBeGreaterThan(0), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
      errors.length = 0;
    }
    expect(calls.onCreateFolder).toHaveLength(3);
  });

  it("does not invoke any server call when the user cancels the confirm dialog", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.confirm = () => false;
    mockFetch(async () => new Response("", { status: 200 }));
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-delete"));
    await waitFor(() => expect(calls.onDelete).toHaveLength(0), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
  });

  it("invokes onDelete when the user confirms", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.confirm = () => true;
    mockFetch(async () => new Response("", { status: 200 }));
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-delete"));
    await waitFor(() => expect(calls.onDelete).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onDelete[0]).toBe(FOLDER);
  });

  it("surfaces server errors via onError", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers } = makeHandlers();
    handlers.confirm = () => true;
    // Handler must reject for runItemAction to surface onError (mockFetch alone
    // is unused when custom handlers do not call pathApi).
    handlers.onDelete = async () => {
      throw new Error("denied");
    };
    const onError = vi.fn();
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={onError}
      />,
    );
    fireEvent.click(screen.getByTestId("action-delete"));
    await waitFor(() => expect(onError).toHaveBeenCalled(), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(String(onError.mock.calls[0]?.[0])).toMatch(/500|denied/);
  });

  it("default onRename POSTs to /folders/rename/item for assets (#4636)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    const asset: PSPathItem = {
      id: "a-4636",
      path: "/Assets/qa4636_src",
      name: "qa4636_src",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(JSON.stringify({ message: "Renamed OK" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onRename(asset, "qa4636_new");
    expect(url).toContain("/rest/folders/rename/item");
    expect(url).not.toContain("/pathmanagement/path/renameFolder");
    expect(posted).toEqual({
      RenameFolderItemRequest: {
        itemPath: "/Assets/qa4636_src",
        newName: "qa4636_new",
      },
    });
  });

  it("default onMove POSTs to /folders/move/folder for folders (#4601)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(JSON.stringify({ message: "Moved OK" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onMove(FOLDER, "/Assets/Dst");
    expect(url).toContain("/rest/folders/move/folder");
    expect(url).not.toContain("/rest/folders/move/item");
    expect(url).not.toContain("/pathmanagement/path/moveItem");
    expect(url).not.toContain("/content-explorer/folders");
    expect(posted).toEqual({
      MoveFolderItem: {
        itemPath: "/Sites/Foo",
        targetFolderPath: "/Assets/Dst",
      },
    });
    expect(posted).not.toHaveProperty("sourcePath");
  });

  it("default onDelete DELETEs /folders/item for assets (#4602)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    const asset: PSPathItem = {
      id: "a-4602",
      path: "/Assets/qa4602_src",
      name: "qa4602_src",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    let url = "";
    let method = "";
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      method = String((init as RequestInit)?.method ?? "GET");
      return new Response(JSON.stringify({ message: "Ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onDelete(asset);
    expect(method.toUpperCase()).toBe("DELETE");
    expect(url).toContain("/rest/folders/item/Assets/qa4602_src");
    expect(url).not.toContain("/path/deleteFolder");
    expect(url).not.toContain("/content-explorer/folders");
  });

  it("default onMove POSTs to /folders/move/item for assets (#4601)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    const asset: PSPathItem = {
      id: "a-4601",
      path: "/Assets/qa4601_src",
      name: "qa4601_src",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    let url = "";
    let posted: unknown;
    mockFetch(async (input, init) => {
      url = typeof input === "string" ? input : (input as Request).url;
      posted = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(JSON.stringify({ message: "Moved OK" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onMove(asset, "/Assets/Dst");
    expect(url).toContain("/rest/folders/move/item");
    expect(url).not.toContain("/rest/folders/move/folder");
    expect(url).not.toContain("/pathmanagement/path/moveItem");
    expect(posted).toEqual({
      MoveFolderItem: {
        itemPath: "/Assets/qa4601_src",
        targetFolderPath: "/Assets/Dst",
      },
    });
  });

  it("Move opens destination picker then POSTs on confirm (#4601)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-move"));
    expect(screen.getByTestId("explorer-move-dest-picker")).toBeInTheDocument();
    const input = screen.getByTestId("explorer-move-dest-input");
    fireEvent.change(input, { target: { value: "/Assets/Dst" } });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    await waitFor(() => expect(calls.onMove).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onMove[0]).toEqual({ item: FOLDER, targetPath: "/Assets/Dst" });
  });

  it("Move picker cancel does not move", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-move"));
    fireEvent.click(screen.getByTestId("explorer-move-dest-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("explorer-move-dest-picker")).toBeNull(),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(calls.onMove).toHaveLength(0);
  });

  it("does not move when the destination contains a NUL (#5552)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const { container } = render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-move"));
    fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
      target: { value: "/Assets/Dst\u0000" },
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    expect(calls.onMove).toHaveLength(0);
    expect(screen.getByTestId("explorer-move-dest-picker")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-move-dest-error")).toHaveTextContent(
      /cannot be stored/i,
    );
    await renderA11yGate(container);
  });

  it("does not move when the destination is blank or whitespace (#5574)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const { container } = render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-move"));
    fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    expect(calls.onMove).toHaveLength(0);
    expect(screen.getByTestId("explorer-move-dest-picker")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-move-dest-error")).toHaveTextContent(
      /enter a destination folder path/i,
    );
    fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
      target: { value: "  " },
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    expect(calls.onMove).toHaveLength(0);
    expect(screen.getByTestId("explorer-move-dest-picker")).toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("does not claim success when move HTTP 400, 403, or 409 (#5552)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    let status = 400;
    handlers.onMove = async (item, targetPath) => {
      calls.onMove.push({ item, targetPath });
      throw { status, statusText: "no", body: null };
    };
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    for (const code of [400, 403, 409]) {
      status = code;
      fireEvent.click(screen.getByTestId("action-move"));
      fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
        target: { value: "/Assets/Dst" },
      });
      fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
      await waitFor(() => expect(errors.length).toBeGreaterThan(0), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
      errors.length = 0;
    }
    expect(calls.onMove).toHaveLength(3);
  });

  it("Copy opens destination picker then POSTs on confirm (#4600)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-copy"));
    expect(screen.getByTestId("explorer-copy-dest-picker")).toBeInTheDocument();
    const input = screen.getByTestId("explorer-copy-dest-input");
    fireEvent.change(input, { target: { value: "/Assets/Dst" } });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    await waitFor(() => expect(calls.onCopy).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onCopy[0]).toEqual({ item: FOLDER, targetPath: "/Assets/Dst" });
  });

  it("Copy picker cancel does not copy", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-copy"));
    fireEvent.click(screen.getByTestId("explorer-copy-dest-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("explorer-copy-dest-picker")).toBeNull(),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(calls.onCopy).toHaveLength(0);
  });

  it("does not copy when the destination contains a NUL (#5551)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const { container } = render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-copy"));
    fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
      target: { value: "/Assets/Dst\u0000" },
    });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    expect(calls.onCopy).toHaveLength(0);
    expect(screen.getByTestId("explorer-copy-dest-picker")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-copy-dest-error")).toHaveTextContent(
      /cannot be stored/i,
    );
    await renderA11yGate(container);
  });

  it("does not copy when the destination is blank or whitespace (#5553)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const { container } = render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-copy"));
    fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    expect(calls.onCopy).toHaveLength(0);
    expect(screen.getByTestId("explorer-copy-dest-picker")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-copy-dest-error")).toHaveTextContent(
      /enter a destination folder path/i,
    );
    fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
      target: { value: "  " },
    });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    expect(calls.onCopy).toHaveLength(0);
    expect(screen.getByTestId("explorer-copy-dest-picker")).toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("does not claim success when copy HTTP 400, 403, or 409 (#5551)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    const errors: string[] = [];
    let status = 400;
    handlers.onCopy = async (item, targetPath) => {
      calls.onCopy.push({ item, targetPath });
      throw { status, statusText: "no", body: null };
    };
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={(m) => errors.push(m)}
      />,
    );
    for (const code of [400, 403, 409]) {
      status = code;
      fireEvent.click(screen.getByTestId("action-copy"));
      fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
        target: { value: "/Assets/Dst" },
      });
      fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
      await waitFor(() => expect(errors.length).toBeGreaterThan(0), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
      errors.length = 0;
    }
    expect(calls.onCopy).toHaveLength(3);
  });

  it("default onCopy POSTs copy/folder for folders and copy/item for assets (#3656)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    const urls: string[] = [];
    mockFetch(async (input, init) => {
      urls.push(typeof input === "string" ? input : (input as Request).url);
      JSON.parse(String((init as RequestInit)?.body ?? "{}"));
      return new Response(JSON.stringify({ message: "Copied OK" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onCopy(FOLDER, "/Assets/Dst");
    expect(urls.at(-1)).toContain("/folders/copy/folder");
    expect(urls.at(-1)).not.toContain("/folders/copy/item");

    const asset: PSPathItem = {
      id: "a-3656",
      path: "/Assets/qa3656_src",
      name: "qa3656_src",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    await handlers.onCopy(asset, "/Assets/Dst");
    expect(urls.at(-1)).toContain("/folders/copy/item");
    expect(urls.at(-1)).not.toContain("/folders/copy/folder");
  });

  it("default onRestore PUTs public REST recycle restore (#4700)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    const urls: string[] = [];
    mockFetch(async (input) => {
      urls.push(typeof input === "string" ? input : (input as Request).url);
      return new Response(JSON.stringify({ Status: { statusCode: 200, message: "Ok" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onRestore({
      id: "1-101-9",
      path: "/Recycling/Assets/qa4700",
      name: "qa4700",
      type: "percSimpleTextAsset",
    });
    expect(urls.at(-1)).toContain("/rest/folders/recycle/restore/1-101-9");
  });

  it("enables Empty recycle bin on a Recycling folder and confirms (#6470)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={null}
        folder={{
          id: "recycle-root",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
          accessLevel: "WRITE",
        }}
        handlers={handlers}
        loadRecycleBin={async () => [
          {
            id: "1-101-9",
            path: "/Recycling/qa6470",
            name: "qa6470",
            type: "percSimpleTextAsset",
          },
        ]}
      />,
    );
    const btn = screen.getByTestId("action-empty-recycle");
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    // The confirm dialog lists the bin contents (#6470).
    const list = await screen.findByTestId("explorer-empty-recycle-list", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(list).toHaveTextContent(/qa6470/);
    fireEvent.click(screen.getByTestId("explorer-empty-recycle-ok"));
    await waitFor(() => expect(calls.onEmptyRecycle).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    await screen.findByTestId("explorer-empty-recycle-report", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
  });

  it("does not empty the bin when confirm is cancelled (#6470)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    render(
      <ReducedActions
        item={null}
        folder={{
          id: "recycle-root",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
        }}
        handlers={handlers}
        loadRecycleBin={async () => [
          {
            id: "1-101-9",
            path: "/Recycling/qa6470",
            name: "qa6470",
            type: "percSimpleTextAsset",
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByTestId("action-empty-recycle"));
    await screen.findByTestId("explorer-empty-recycle-list", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-empty-recycle-cancel"));
    expect(calls.onEmptyRecycle).toHaveLength(0);
  });

  it("default onEmptyRecycle POSTs public REST recycle empty (#4762)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    const urls: string[] = [];
    mockFetch(async (input) => {
      urls.push(typeof input === "string" ? input : (input as Request).url);
      return new Response(JSON.stringify({ Status: { statusCode: 200, message: "Ok" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await handlers.onEmptyRecycle();
    expect(urls.at(-1)).toContain("/rest/folders/recycle/empty");
  });

  it("names the empty-bin 409 on the dialog report and does not swallow it (#6470)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const handlers = defaultReducedActionHandlers();
    mockFetch(async () =>
      new Response("conflict", { status: 409, statusText: "Conflict" }),
    );
    render(
      <ReducedActions
        item={null}
        folder={{
          id: "recycle-root",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
        }}
        handlers={handlers}
        loadRecycleBin={async () => [
          {
            id: "1-101-9",
            path: "/Recycling/qa6470",
            name: "qa6470",
            type: "percSimpleTextAsset",
          },
        ]}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-empty-recycle"));
    await screen.findByTestId("explorer-empty-recycle-list", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-empty-recycle-ok"));
    const report = await screen.findByTestId("explorer-empty-recycle-report", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(report.textContent?.toLowerCase()).toContain("could not empty");
  });

  it("creates a folder via the in-app prompt when no host prompt is supplied (#8764)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = undefined;
    handlers.confirm = undefined;
    const confirmSpy = vi.spyOn(window, "confirm");
    const promptSpy = vi.spyOn(window, "prompt");
    const { container } = render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-create-folder"));
    const input = await screen.findByTestId(
      "explorer-create-folder-prompt-input",
      undefined,
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(input).toHaveValue("New Folder");
    fireEvent.change(input, { target: { value: "QA Folder" } });
    fireEvent.click(screen.getByTestId("explorer-create-folder-prompt-ok"));
    await waitFor(() => expect(calls.onCreateFolder).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onCreateFolder[0]).toMatchObject({
      parent: FOLDER,
      name: "QA Folder",
    });
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(promptSpy).not.toHaveBeenCalled();
    await renderA11yGate(container);
  });

  it("cancels create-folder from the in-app prompt via Cancel and Escape (#8764)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = undefined;
    handlers.confirm = undefined;
    render(
      <ReducedActions
        item={null}
        folder={FOLDER}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-create-folder"));
    await screen.findByTestId("explorer-create-folder-prompt", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-create-folder-prompt-cancel"));
    expect(calls.onCreateFolder).toHaveLength(0);
    expect(screen.queryByTestId("explorer-create-folder-prompt")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("action-create-folder"));
    await screen.findByTestId("explorer-create-folder-prompt", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByTestId("explorer-create-folder-prompt")).not.toBeInTheDocument(),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(calls.onCreateFolder).toHaveLength(0);
  });

  it("renames a non-folder item via the in-app prompt (#8764)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = undefined;
    handlers.confirm = undefined;
    const asset: PSPathItem = {
      id: "a-8764",
      path: "/Assets/Home",
      name: "Home",
      type: "percSimpleTextAsset",
      category: "ASSET",
      accessLevel: "WRITE",
      leaf: true,
    };
    render(
      <ReducedActions
        item={asset}
        folder={{ ...FOLDER, path: "/Assets", name: "Assets" }}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-rename"));
    const input = await screen.findByTestId(
      "explorer-rename-item-prompt-input",
      undefined,
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(input).toHaveValue("Home");
    // Unchanged submit is a no-op, mirroring the native prompt contract.
    fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-ok"));
    expect(calls.onRename).toHaveLength(0);

    fireEvent.click(screen.getByTestId("action-rename"));
    const again = await screen.findByTestId(
      "explorer-rename-item-prompt-input",
      undefined,
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.change(again, { target: { value: "Home2" } });
    fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-ok"));
    await waitFor(() => expect(calls.onRename).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(calls.onRename[0]).toMatchObject({ newName: "Home2" });
  });

  it("confirms delete via the in-app dialog when no host confirm is supplied (#8764)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = undefined;
    handlers.confirm = undefined;
    const confirmSpy = vi.spyOn(window, "confirm");
    render(
      <ReducedActions
        item={FOLDER}
        folder={null}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-delete"));
    const dialog = await screen.findByTestId("explorer-delete-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(dialog).toHaveTextContent(/delete this item/i);
    // Cancel (and Escape) never delete.
    fireEvent.click(screen.getByTestId("explorer-delete-confirm-cancel"));
    expect(calls.onDelete).toHaveLength(0);

    fireEvent.click(screen.getByTestId("action-delete"));
    await screen.findByTestId("explorer-delete-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByTestId("explorer-delete-confirm")).not.toBeInTheDocument(),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(calls.onDelete).toHaveLength(0);

    fireEvent.click(screen.getByTestId("action-delete"));
    await screen.findByTestId("explorer-delete-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-delete-confirm-ok"));
    await waitFor(() => expect(calls.onDelete).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it("confirms single-item purge via the in-app dialog (#8764)", { timeout: REDUCED_ACTIONS_TEST_TIMEOUT }, async () => {
    const { handlers, calls } = makeHandlers();
    handlers.prompt = undefined;
    handlers.confirm = undefined;
    const recycled: PSPathItem = {
      id: "1-101-9",
      path: "/Recycling/Assets/qa8764",
      name: "qa8764",
      type: "percSimpleTextAsset",
      accessLevel: "WRITE",
      leaf: true,
    };
    render(
      <ReducedActions
        item={recycled}
        folder={{
          id: "bin",
          path: "/Recycling",
          name: "Recycling",
          type: "folder",
          accessLevel: "ADMIN",
        }}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("action-purge"));
    await screen.findByTestId("explorer-reduced-purge-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-reduced-purge-confirm-cancel"));
    expect(calls.onPurge).toHaveLength(0);

    fireEvent.click(screen.getByTestId("action-purge"));
    await screen.findByTestId("explorer-reduced-purge-confirm", undefined, { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
    fireEvent.click(screen.getByTestId("explorer-reduced-purge-confirm-ok"));
    await waitFor(() => expect(calls.onPurge).toHaveLength(1), { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT });
  });

  it("passes the zero serious/critical axe-core gate (admin item)", () => {
    const handlers = makeHandlers();
    const { container } = render(
      <ReducedActions item={FOLDER} handlers={handlers} />,
    );
    return renderA11yGate(container);
  });

  it("passes the zero serious/critical axe-core gate (read-only item)", () => {
    const handlers = makeHandlers();
    const { container } = render(
      <ReducedActions item={READ_ONLY} handlers={handlers} />,
    );
    return renderA11yGate(container);
  });

  it("opens the multi-file upload dialog from the toolbar and refreshes after upload (#9918)", async () => {
    const { handlers } = makeHandlers();
    const onUploaded = vi.fn();
    const uploadOne = vi.fn(async (f: File) => ({
      fileName: f.name,
      ok: true,
      assetName: f.name,
    }));
    render(
      <ReducedActions
        item={FOLDER}
        folder={FOLDER}
        handlers={handlers}
        onError={() => undefined}
        uploadOne={uploadOne}
        onUploaded={onUploaded}
      />,
    );
    fireEvent.click(screen.getByTestId("action-upload-files"));
    expect(screen.getByTestId("explorer-upload-dialog")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-upload-folder")).toHaveTextContent(
      "/Sites/Foo",
    );
    fireEvent.change(screen.getByTestId("explorer-upload-file-input"), {
      target: {
        files: [new File(["x"], "up.txt", { type: "text/plain" })],
      },
    });
    fireEvent.click(screen.getByTestId("explorer-upload-start"));
    await waitFor(
      () => expect(onUploaded).toHaveBeenCalledWith(1),
      { timeout: REDUCED_ACTIONS_ROUND_TRIP_TIMEOUT },
    );
    expect(uploadOne).toHaveBeenCalledTimes(1);
  });

  it("disables the upload button when no writable folder is in context", () => {
    const { handlers } = makeHandlers();
    render(
      <ReducedActions
        item={READ_ONLY}
        folder={READ_ONLY}
        handlers={handlers}
        onError={() => undefined}
      />,
    );
    expect(screen.getByTestId("action-upload-files")).toBeDisabled();
  });
});