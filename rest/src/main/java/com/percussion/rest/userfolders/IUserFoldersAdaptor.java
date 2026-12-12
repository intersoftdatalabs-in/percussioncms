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

package com.percussion.rest.userfolders;

import java.util.List;

/**
 * Adaptor contract for Workbench user folders ({@code USER_FILE} / {@code PSHierarchyNode}) across
 * Content Types, Templates, and Slots (CD-02).
 */
public interface IUserFoldersAdaptor {

  /**
   * Lists all folder and item placeholder nodes under the given design domain ({@code
   * content-types}, {@code templates}, or {@code slots}).
   */
  List<UserFolderNode> listNodes(String domain);

  /** Creates a new user folder under the domain root or an existing parent folder. */
  UserFolderNode createFolder(String domain, CreateUserFolderRequest request);

  /** Renames an existing user folder within the given domain. */
  UserFolderNode renameFolder(String domain, String folderGuid, RenameUserFolderRequest request);

  /** Deletes an existing user folder and its child placeholders/subfolders. */
  void deleteFolder(String domain, String folderGuid);

  /**
   * Assigns or moves a design object into {@code targetFolderGuid}, or removes its folder
   * assignment when {@code targetFolderGuid} is null/blank (returning {@code null}).
   */
  UserFolderNode assignItem(String domain, AssignUserFolderItemRequest request);
}
