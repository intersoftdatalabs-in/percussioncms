/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

// REFACTORED: CP-JAVA11

package com.percussion.rest.folders;

import com.percussion.rest.errors.BackendException;
import java.net.URI;

/** Adaptor interface for Folder operations. Sunny Sal: "Adaptor pattern FTW, boss!" */
public interface IFolderAdaptor {

  /** Gets a folder by site, path, and folder name. */
  Folder getFolder(URI baseURI, String site, String path, String folderName)
      throws BackendException;

  /** Updates or creates a folder. */
  Folder updateFolder(URI baseURI, Folder folder) throws BackendException;

  /** Deletes a folder. */
  void deleteFolder(
      URI baseURI, String siteName, String path, String folderName, boolean includeSubFolders)
      throws BackendException;

  /** Gets a folder by id. */
  Folder getFolder(URI baseURI, String id) throws BackendException;

  /** Moves a folder item. */
  void moveFolderItem(URI baseURI, String itemPath, String targetFolderPath)
      throws BackendException;

  /** Moves a folder. */
  void moveFolder(URI baseURI, String folderPath, String targetFolderPath) throws BackendException;

  /** Renames a folder. */
  Folder renameFolder(URI baseURI, String site, String path, String folderName, String newName)
      throws BackendException;

  /**
   * Creates a folder under {@code parentPath} with {@code name} (#4637).
   *
   * <p>Implementations map missing parent to {@link
   * com.percussion.rest.errors.FolderNotFoundException} (HTTP 404), non-admin callers to {@link
   * com.percussion.rest.errors.NotAuthorizedException} (HTTP 403), and name-in-use / invalid
   * destination to HTTP 409.
   */
  Folder createFolder(URI baseURI, String parentPath, String name) throws BackendException;

  /** Copies a folder item. */
  void copyFolderItem(URI baseURI, String itemPath, String targetFolderPath) throws Exception;

  /**
   * Copies a folder.
   *
   * @return the created folder name. When the destination already holds that
   *     name the server keeps a uniquified copy ({@code getUniqueFolderName}),
   *     so callers must use the returned name — not the source name — when
   *     naming the created copy (#6255).
   */
  String copyFolder(URI baseURI, String folderPath, String targetFolderPath)
      throws Exception;

  /**
   * Links an existing item into another folder without cloning it (#8205, parent #4530).
   *
   * <p>The item keeps its existing folder memberships and gains the target folder as an
   * additional parent ({@code IPSContentWs.addFolderChildren}). Implementations map a missing
   * item or target folder to {@link com.percussion.rest.errors.FolderNotFoundException} (HTTP
   * 404), non-admin callers to {@link com.percussion.rest.errors.NotAuthorizedException} (HTTP
   * 403), and an already-linked item to HTTP 409.
   */
  void linkFolderItem(URI baseURI, String itemPath, String targetFolderPath)
      throws BackendException;

  /**
   * Removes an item from one of its folders without recycling it (#8205, parent #4530).
   *
   * <p>The content item itself is preserved ({@code IPSContentWs.removeFolderChildren} with
   * {@code purgeItems=false}). Unlinking the item's last remaining folder is HTTP 409.
   * Implementations map a missing item or folder to {@link
   * com.percussion.rest.errors.FolderNotFoundException} (HTTP 404) and non-admin callers to
   * {@link com.percussion.rest.errors.NotAuthorizedException} (HTTP 403).
   */
  void unlinkFolderItem(URI baseURI, String itemPath, String folderPath)
      throws BackendException;

  /** Deletes a folder item. */
  void deleteFolderItem(URI baseURI, String itemPath) throws BackendException;

  /**
   * Restores a recycled folder or item by GUID to its original parent (#4700).
   *
   * <p>Implementations map missing recycled items to {@link
   * com.percussion.rest.errors.FolderNotFoundException} (HTTP 404), non-admin callers to {@link
   * com.percussion.rest.errors.NotAuthorizedException} (HTTP 403), and destination name-in-use to
   * HTTP 409.
   */
  void restoreRecycledItem(URI baseURI, String guid) throws BackendException;

  /**
   * Restores a recycled folder or item by GUID, optionally to an alternate destination folder
   * (#9919).
   *
   * <p>A {@code null}/blank {@code targetFolderPath} restores to the original parent folder, exactly
   * like {@link #restoreRecycledItem(URI, String)}. A non-blank target must be an existing live
   * folder: a missing target maps to {@link
   * com.percussion.rest.errors.FolderNotFoundException} (HTTP 404), a destination name-in-use to
   * HTTP 409, and the recycled item stays in the bin when either rejection fires.
   *
   * @param baseURI the REST base URI
   * @param guid the GUID of the recycled item
   * @param targetFolderPath live destination folder path, or {@code null}/blank for the original parent
   * @throws BackendException on backend failure
   */
  default void restoreRecycledItem(URI baseURI, String guid, String targetFolderPath)
      throws BackendException {
    restoreRecycledItem(baseURI, guid);
  }

  /**
   * Permanently empties the Recycling bin (#4762).
   *
   * <p>Implementations map a missing Recycling root to {@link
   * com.percussion.rest.errors.FolderNotFoundException} (HTTP 404), non-admin callers to {@link
   * com.percussion.rest.errors.NotAuthorizedException} (HTTP 403), and a partial purge (items left
   * behind) to HTTP 409. A fully emptied or already-empty bin completes without error.
   */
  void emptyRecycleBin(URI baseURI) throws BackendException;

  /**
   * Permanently purges one recycled folder or item by GUID (#4763). Does not empty the bin.
   *
   * <p>Implementations map missing recycled items to {@link
   * com.percussion.rest.errors.FolderNotFoundException} (HTTP 404), non-admin callers to {@link
   * com.percussion.rest.errors.NotAuthorizedException} (HTTP 403), and in-use or locked items to
   * HTTP 409.
   */
  void purgeRecycledItem(URI baseURI, String guid) throws BackendException;

  /**
   * Renames a non-folder item (page, file, or asset). Folder rename stays on {@link
   * #renameFolder}.
   */
  void renameFolderItem(URI baseURI, String itemPath, String newName) throws BackendException;

  /**
   * Loads listing name, display title, and full metadata for a non-folder item (#4701, #8113).
   *
   * <p>Missing items map to {@link com.percussion.rest.errors.FolderNotFoundException} (HTTP 404),
   * non-admin callers to {@link com.percussion.rest.errors.NotAuthorizedException} (HTTP 403).
   * Unavailable optional metadata degrades to {@code null}.
   */
  ItemProperties getItemProperties(URI baseURI, String itemPath) throws BackendException;

  /**
   * Persists listing name and optional display title for a non-folder item (#4701).
   *
   * <p>Blank {@code name} is HTTP 400. Missing items map to 404; non-admin callers to 403; folder
   * selected, name in use, or locked to HTTP 409.
   */
  ItemProperties saveItemProperties(URI baseURI, String itemPath, String name, String displayTitle)
      throws BackendException;
}
