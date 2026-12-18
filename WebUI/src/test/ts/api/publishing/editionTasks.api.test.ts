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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "@/api/client";
import {
  createEditionTask,
  listEditionPublishServers,
  listEditionTaskExtensionNames,
  listEditionTasks,
  reorderEditionTask,
} from "@/api/publishing/designApi";

vi.mock("@/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/client")>();
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  };
});

vi.mock("@/api/publishing/serversApi", () => ({
  listServers: vi.fn().mockResolvedValue([
    { serverId: 77, serverName: "Prod FTP" },
    { serverId: "78", name: "Staging S3" },
  ]),
}));

vi.mock("@/api/developer/extensionsApi", async () => {
  const actual = await vi.importActual<
    typeof import("@/api/developer/extensionsApi")
  >("@/api/developer/extensionsApi");
  return {
    ...actual,
    listExtensions: vi.fn().mockResolvedValue([
      {
        extensionName: "Java/global/percussion/task/perc_AntEditionTask",
        supportedInterfaces: ["com.percussion.rx.publisher.IPSEditionTask"],
      },
      {
        extensionName: "Java/global/percussion/content/perc_SomeGenerator",
        supportedInterfaces: ["com.percussion.services.publisher.IPSContentListGenerator"],
      },
    ]),
  };
});

const getMock = vi.mocked(client.get);
const postMock = vi.mocked(client.post);
const putMock = vi.mocked(client.put);

describe("edition tasks designApi", () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    putMock.mockReset();
  });

  it("lists tasks and unwraps params from the editionTask root", async () => {
    getMock.mockResolvedValue({
      editionTask: [
        {
          taskId: "501",
          editionId: "7",
          extensionName: "Java/global/percussion/task/perc_AntEditionTask",
          continueOnFailure: true,
          sequence: -1,
          phase: "pre",
          params: { ant_file: "copy.xml" },
        },
      ],
    });
    const tasks = await listEditionTasks("7");
    expect(getMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/publishingdesign\/editions\/7\/tasks$/),
    );
    expect(tasks).toEqual([
      {
        taskId: "501",
        editionId: "7",
        extensionName: "Java/global/percussion/task/perc_AntEditionTask",
        continueOnFailure: true,
        sequence: -1,
        phase: "pre",
        params: { ant_file: "copy.xml" },
      },
    ]);
  });

  it("posts the editionTask root on create", async () => {
    postMock.mockResolvedValue({
      editionTask: { taskId: "501", extensionName: "someExtension", phase: "pre" },
    });
    const created = await createEditionTask("7", {
      extensionName: "someExtension",
      continueOnFailure: true,
      phase: "pre",
      params: { ant_file: "copy.xml" },
    });
    expect(postMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/publishingdesign\/editions\/7\/tasks$/),
      {
        editionTask: {
          extensionName: "someExtension",
          continueOnFailure: true,
          phase: "pre",
          // JAXB map entry form: a plain object does not bind into the Map live (#8399).
          params: { entry: [{ key: "ant_file", value: "copy.xml" }] },
        },
      },
    );
    expect(created.taskId).toBe("501");
  });

  it("puts the adjacent target position on reorder", async () => {
    putMock.mockResolvedValue({});
    await reorderEditionTask("7", "501", 1);
    expect(putMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/editions\/7\/tasks\/501\/sequence$/),
      { editionTask: { taskId: "501", sequence: 1 } },
    );
  });

  it("delegates the publish-server selector to listServers", async () => {
    const servers = await listEditionPublishServers("42");
    expect(servers).toHaveLength(2);
    expect(servers[0]).toMatchObject({ serverName: "Prod FTP" });
  });

  it("offers only edition-task extensions when the catalog declares them", async () => {
    await expect(listEditionTaskExtensionNames()).resolves.toEqual([
      "Java/global/percussion/task/perc_AntEditionTask",
    ]);
  });
});
