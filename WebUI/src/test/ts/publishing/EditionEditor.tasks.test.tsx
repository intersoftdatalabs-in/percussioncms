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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EditionEditor } from "@/publishing/design/EditionEditor";

const createEditionTask = vi.fn();
const updateEditionTask = vi.fn();
const deleteEditionTask = vi.fn();
const reorderEditionTask = vi.fn();
const listEditionTasks = vi.fn();
const listEditionPublishServers = vi.fn();
const listEditionTaskExtensionNames = vi.fn();
const listEditionContentLists = vi.fn();
const listContentLists = vi.fn();
const listContexts = vi.fn();
const associateContentList = vi.fn();
const updateEdition = vi.fn();

vi.mock("@/api/publishing/designApi", () => ({
  createEdition: vi.fn(),
  updateEdition: (...args: unknown[]) => updateEdition(...args),
  deleteEdition: vi.fn(),
  copyEdition: vi.fn(),
  createEditionTask: (...args: unknown[]) => createEditionTask(...args),
  updateEditionTask: (...args: unknown[]) => updateEditionTask(...args),
  deleteEditionTask: (...args: unknown[]) => deleteEditionTask(...args),
  reorderEditionTask: (...args: unknown[]) => reorderEditionTask(...args),
  listEditionTasks: (...args: unknown[]) => listEditionTasks(...args),
  listEditionPublishServers: (...args: unknown[]) =>
    listEditionPublishServers(...args),
  listEditionTaskExtensionNames: (...args: unknown[]) =>
    listEditionTaskExtensionNames(...args),
  listEditionContentLists: (...args: unknown[]) => listEditionContentLists(...args),
  listContentLists: (...args: unknown[]) => listContentLists(...args),
  listContexts: (...args: unknown[]) => listContexts(...args),
  associateContentList: (...args: unknown[]) => associateContentList(...args),
  disassociateContentList: vi.fn(),
  reorderEditionContentList: vi.fn(),
}));

const ANT_TASK = "Java/global/percussion/task/perc_AntEditionTask";
const SITEMAP_TASK = "Java/global/percussion/task/perc_SitemapGeneratorTask";

const preTask = {
  taskId: "501",
  editionId: "7",
  extensionName: ANT_TASK,
  continueOnFailure: true,
  sequence: -1,
  phase: "pre",
  params: { ant_file: "copy.xml" },
};
const postTask = {
  taskId: "502",
  editionId: "7",
  extensionName: SITEMAP_TASK,
  continueOnFailure: false,
  sequence: 0,
  phase: "post",
  params: {},
};

function renderOpen() {
  return render(
    <EditionEditor
      siteId="42"
      edition={{
        editionId: "7",
        name: "NightEd",
        comment: "",
        priority: 3,
        editionType: "NORMAL",
        pubServerId: "77",
      }}
      sites={[{ name: "S", id: "42" }]}
      onSaved={() => undefined}
      onCancel={() => undefined}
    />,
  );
}

describe("EditionEditor edition type, publish server, and tasks (#8399)", () => {
  beforeEach(() => {
    createEditionTask.mockReset();
    updateEditionTask.mockReset();
    deleteEditionTask.mockReset();
    reorderEditionTask.mockReset();
    listEditionTasks.mockReset();
    listEditionPublishServers.mockReset();
    listEditionTaskExtensionNames.mockReset();
    listEditionContentLists.mockReset();
    listContentLists.mockReset();
    listContexts.mockReset();
    associateContentList.mockReset();
    updateEdition.mockReset();
    listEditionTasks.mockResolvedValue([preTask, postTask]);
    listEditionPublishServers.mockResolvedValue([
      { serverId: "77", serverName: "Prod FTP" },
      { serverId: "78", serverName: "Staging S3" },
    ]);
    listEditionTaskExtensionNames.mockResolvedValue([ANT_TASK, SITEMAP_TASK]);
    listEditionContentLists.mockResolvedValue([]);
    listContentLists.mockResolvedValue([
      { contentListId: "5", name: "Home Pages", listType: "modern" },
    ]);
    listContexts.mockResolvedValue([
      { contextId: "9", name: "Publish" },
      { contextId: "10", name: "AssemblyCtx" },
    ]);
  });

  it("shows stored type, publish server, and pre/post tasks with params", async () => {
    renderOpen();
    expect(await screen.findByTestId("edition-type")).toHaveValue("NORMAL");
    expect(screen.getByTestId("edition-pub-server")).toHaveValue("77");
    expect(await screen.findByTestId("edition-task-row-501")).toHaveTextContent(
      ANT_TASK,
    );
    expect(screen.getByTestId("edition-task-params-501")).toHaveTextContent(
      "ant_file=copy.xml",
    );
    expect(screen.getByTestId("edition-task-row-502")).toHaveTextContent(
      SITEMAP_TASK,
    );
    expect(screen.getByTestId("edition-tasks-pre-list")).toContainElement(
      screen.getByTestId("edition-task-row-501"),
    );
    expect(screen.getByTestId("edition-tasks-post-list")).toContainElement(
      screen.getByTestId("edition-task-row-502"),
    );
  });

  it("adds a pre task with params and continue-on-failure, then reloads", async () => {
    const createdRow = {
      ...preTask,
      taskId: "503",
      extensionName: "nightExtension",
      params: { mode: "fast" },
    };
    listEditionTasks
      .mockResolvedValueOnce([])
      .mockResolvedValue([createdRow]);
    createEditionTask.mockResolvedValue(createdRow);
    renderOpen();
    await screen.findByTestId("edition-tasks-pre-empty");
    fireEvent.change(screen.getByTestId("edition-task-extension"), {
      target: { value: "nightExtension" },
    });
    fireEvent.change(screen.getByTestId("edition-task-param-key-0"), {
      target: { value: "mode" },
    });
    fireEvent.change(screen.getByTestId("edition-task-param-value-0"), {
      target: { value: "fast" },
    });
    fireEvent.click(screen.getByTestId("edition-task-continue"));
    fireEvent.click(screen.getByTestId("edition-task-save"));
    await waitFor(() =>
      expect(createEditionTask).toHaveBeenCalledWith("7", {
        extensionName: "nightExtension",
        continueOnFailure: true,
        phase: "pre",
        params: { mode: "fast" },
      }),
    );
    expect(await screen.findByTestId("edition-task-row-503")).toHaveTextContent(
      "nightExtension",
    );
  });

  it("refuses a task without an extension name", async () => {
    renderOpen();
    await screen.findByTestId("edition-task-row-501");
    fireEvent.click(screen.getByTestId("edition-task-save"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Extension name is required",
    );
    expect(createEditionTask).not.toHaveBeenCalled();
    expect(updateEditionTask).not.toHaveBeenCalled();
  });

  it("edits a task through the shared form", async () => {
    updateEditionTask.mockResolvedValue({ ...postTask, continueOnFailure: true });
    renderOpen();
    fireEvent.click(await screen.findByTestId("edition-task-edit-502"));
    expect(screen.getByTestId("edition-task-extension")).toHaveValue(SITEMAP_TASK);
    expect(screen.getByTestId("edition-task-phase")).toHaveValue("post");
    fireEvent.click(screen.getByTestId("edition-task-continue"));
    fireEvent.click(screen.getByTestId("edition-task-save"));
    await waitFor(() =>
      expect(updateEditionTask).toHaveBeenCalledWith("7", "502", {
        extensionName: SITEMAP_TASK,
        continueOnFailure: true,
        phase: "post",
        params: {},
      }),
    );
  });

  it("reorders a task within its phase", async () => {
    reorderEditionTask.mockResolvedValue(undefined);
    listEditionTasks.mockResolvedValue([
      preTask,
      postTask,
      { ...postTask, taskId: "503", sequence: 1 },
    ]);
    renderOpen();
    fireEvent.click(await screen.findByTestId("edition-task-move-down-502"));
    await waitFor(() =>
      expect(reorderEditionTask).toHaveBeenCalledWith("7", "502", 1),
    );
  });

  it("sends type and publish server on a full save", async () => {
    updateEdition.mockResolvedValue({ editionId: "7", name: "NightEd" });
    renderOpen();
    await screen.findByTestId("edition-task-row-501");
    fireEvent.change(screen.getByTestId("edition-type"), {
      target: { value: "AUTOMATIC" },
    });
    fireEvent.change(screen.getByTestId("edition-pub-server"), {
      target: { value: "78" },
    });
    fireEvent.click(screen.getByTestId("edition-save"));
    await waitFor(() =>
      expect(updateEdition).toHaveBeenCalledWith(
        "7",
        expect.objectContaining({
          editionType: "AUTOMATIC",
          pubServerId: "78",
        }),
      ),
    );
  });

  it("clears an armed task edit when the edition changes", async () => {
    const { rerender } = renderOpen();
    fireEvent.click(await screen.findByTestId("edition-task-edit-502"));
    expect(screen.getByTestId("edition-task-extension")).toHaveValue(SITEMAP_TASK);
    rerender(
      <EditionEditor
        siteId="42"
        edition={{ editionId: "8", name: "OtherEd" }}
        sites={[{ name: "S", id: "42" }]}
        onSaved={() => undefined}
        onCancel={() => undefined}
      />,
    );
    expect(screen.getByTestId("edition-task-extension")).toHaveValue("");
    expect(screen.getByTestId("edition-task-save")).toHaveTextContent("Add task");
  });

  it("associates with an assembly context and shows it on the row", async () => {
    associateContentList.mockResolvedValue({
      contentListId: "5",
      name: "Home Pages",
      listType: "modern",
      deliveryContextId: "9",
      assemblyContextId: "10",
    });
    renderOpen();
    await screen.findByTestId("edition-assoc-empty");
    fireEvent.change(screen.getByTestId("edition-assoc-content-list"), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByTestId("edition-assoc-context"), {
      target: { value: "9" },
    });
    fireEvent.change(screen.getByTestId("edition-assoc-assembly-context"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByTestId("edition-associate"));
    await waitFor(() =>
      expect(associateContentList).toHaveBeenCalledWith("7", {
        contentListId: "5",
        deliveryContextId: "9",
        assemblyContextId: "10",
      }),
    );
    expect(
      await screen.findByTestId("edition-assoc-assembly-5"),
    ).toHaveTextContent("AssemblyCtx");
  });

  it("does not delete a task when the in-app confirm is cancelled (#8767)", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    renderOpen();
    fireEvent.click(await screen.findByTestId("edition-task-remove-501"));
    const dialog = await screen.findByTestId("publish-edition-confirm");
    expect(dialog).toHaveAttribute("role", "dialog");
    fireEvent.click(screen.getByTestId("publish-edition-confirm-cancel"));
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(deleteEditionTask).not.toHaveBeenCalled();
    expect(screen.getByTestId("edition-task-row-501")).toBeInTheDocument();
  });

  it("deletes a task only after the in-app confirm is accepted (#8767)", async () => {
    let deleted = false;
    deleteEditionTask.mockImplementation(async () => {
      deleted = true;
    });
    listEditionTasks.mockImplementation(async () =>
      deleted ? [postTask] : [preTask, postTask],
    );
    renderOpen();
    fireEvent.click(await screen.findByTestId("edition-task-remove-501"));
    fireEvent.click(await screen.findByTestId("publish-edition-confirm-ok"));
    await waitFor(() =>
      expect(deleteEditionTask).toHaveBeenCalledWith("7", "501"),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("edition-task-row-501")).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId("edition-task-row-502")).toBeInTheDocument();
  });
});
