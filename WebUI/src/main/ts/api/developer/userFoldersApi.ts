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

import { del, get, post, put } from "../client";
import { PATHS } from "../paths";
import { asJacksonArray } from "./slotLists";
import type { UserFolderDomain, UserFolderNode } from "./types";

const NODE_ROOT = "UserFolderNode";

function unwrapNode(raw: unknown): UserFolderNode | null {
  if (raw == null || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const inner = obj[NODE_ROOT];
  if (inner && typeof inner === "object" && !Array.isArray(inner)) {
    return inner as UserFolderNode;
  }
  return obj as UserFolderNode;
}

export async function listUserFolders(domain: UserFolderDomain): Promise<UserFolderNode[]> {
  const raw = await get<unknown>(PATHS.userFoldersList(domain));
  return asJacksonArray<UserFolderNode>(raw, ["UserFolderNodeList", "UserFolderNode"]);
}

export async function createUserFolder(
  domain: UserFolderDomain,
  name: string,
  parentGuid?: string | null,
): Promise<UserFolderNode> {
  const raw = await post<unknown>(PATHS.userFoldersCreate(domain), {
    CreateUserFolderRequest: {
      name,
      ...(parentGuid ? { parentGuid } : {}),
    },
  });
  const node = unwrapNode(raw);
  if (!node) {
    throw new Error("Empty response from createUserFolder");
  }
  return node;
}

export async function renameUserFolder(
  domain: UserFolderDomain,
  folderGuid: string,
  name: string,
): Promise<UserFolderNode> {
  const raw = await put<unknown>(PATHS.userFoldersFolder(domain, folderGuid), {
    RenameUserFolderRequest: { name },
  });
  const node = unwrapNode(raw);
  if (!node) {
    throw new Error("Empty response from renameUserFolder");
  }
  return node;
}

export async function deleteUserFolder(
  domain: UserFolderDomain,
  folderGuid: string,
): Promise<void> {
  await del<unknown>(PATHS.userFoldersFolder(domain, folderGuid));
}

export async function moveItemToUserFolder(
  domain: UserFolderDomain,
  params: {
    objectKey: string;
    objectGuid?: string | null;
    objectName?: string | null;
    targetFolderGuid?: string | null;
  },
): Promise<UserFolderNode | null> {
  const raw = await post<unknown>(PATHS.userFoldersMoveItem(domain), {
    AssignUserFolderItemRequest: {
      objectKey: params.objectKey,
      ...(params.objectGuid ? { objectGuid: params.objectGuid } : {}),
      ...(params.objectName ? { objectName: params.objectName } : {}),
      ...(params.targetFolderGuid ? { targetFolderGuid: params.targetFolderGuid } : {}),
    },
  });
  return unwrapNode(raw);
}
