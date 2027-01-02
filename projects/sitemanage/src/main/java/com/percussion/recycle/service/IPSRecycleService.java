// REFACTORED: CP-JAVA11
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

package com.percussion.recycle.service;

import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSDataService;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;

/** Service for managing recycling and restoration of items and folders. */
public interface IPSRecycleService {

  /**
   * Recycles an item by its dependent ID.
   *
   * @param dependentId the dependent item ID
   */
  void recycleItem(int dependentId);

  /**
   * Recycles a folder by its GUID.
   *
   * @param guid the folder GUID
   */
  void recycleFolder(IPSGuid guid);

  /**
   * Restores an item by its GUID.
   *
   * @param guid the item GUID
   */
  void restoreItem(String guid);

  /**
   * Restores a folder by its GUID.
   *
   * @param guid the folder GUID
   */
  void restoreFolder(String guid);

  /**
   * Restores an item by its GUID to an alternate destination folder (#9919).
   *
   * <p>A {@code null}/blank {@code targetFolderPath} restores to the original parent folder, exactly
   * like {@link #restoreItem(String)}. A non-blank target is a live (non-recycled) folder path: the
   * recycled relationship is re-owned by the target folder before it is converted back to a folder
   * relationship. Implementations reject a missing target, a target that is the item itself or (for
   * folders) inside the item, and a name already in use at the target, without mutating the recycled
   * item, so it stays in the bin for a later restore.
   *
   * @param guid the item GUID
   * @param targetFolderPath live destination folder path, or {@code null}/blank for the original parent
   * @throws IllegalArgumentException if the target folder does not exist or is not a valid destination
   * @throws IllegalStateException if the destination already contains an item with the same name
   */
  default void restoreItem(String guid, String targetFolderPath) {
    restoreItem(guid);
  }

  /**
   * Restores a folder by its GUID to an alternate destination folder (#9919). Child items keep
   * restoring under the folder itself; only the folder's own parent relationship is re-owned by the
   * target. See {@link #restoreItem(String, String)} for the validation contract.
   *
   * @param guid the folder GUID
   * @param targetFolderPath live destination folder path, or {@code null}/blank for the original parent
   * @throws IllegalArgumentException if the target folder does not exist or is not a valid destination
   * @throws IllegalStateException if the destination already contains an item with the same name
   */
  default void restoreFolder(String guid, String targetFolderPath) {
    restoreFolder(guid);
  }

  /**
   * Finds children under the given path in the recycling bin.
   *
   * @param path the path to search
   * @return list of item summaries
   */
  List<IPSItemSummary> findChildren(String path);

  /**
   * Finds a recycled item by its path.
   *
   * @param path the item path
   * @return the item summary
   * @throws IPSDataService.DataServiceLoadException if loading fails
   */
  IPSItemSummary findItem(String path) throws IPSDataService.DataServiceLoadException;

  /**
   * Checks if the specified GUID is in the recycler.
   *
   * @param guid a valid GUID to search for, never null
   * @return true if GUID is in the recycler, false otherwise
   */
  boolean isInRecycler(String guid);

  /**
   * Checks if the specified navigation GUID is in the recycler.
   *
   * @param guid a valid GUID to search for, never null
   * @return true if GUID is in the recycler, false otherwise
   */
  boolean isNavInRecycler(String guid);

  /**
   * Checks if the specified GUID is in the recycler.
   *
   * @param guid a valid GUID to search for, never null
   * @return true if GUID is in the recycler, false otherwise
   */
  boolean isInRecycler(IPSGuid guid);
}
