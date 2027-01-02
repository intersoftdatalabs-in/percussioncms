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

package com.percussion.pathmanagement.service;

import com.percussion.share.data.PSNoContent;

/** Service for restoring folders from recycle bin. */
public interface IPSPathRecycleService {

  /**
   * Restores a folder by its GUID.
   *
   * @param guid the GUID of the folder to restore, not {@code null}
   * @return a {@link PSNoContent} response
   * @throws IPSPathService.PSPathServiceException if the folder cannot be restored
   */
  PSNoContent restoreFolder(String guid) throws IPSPathService.PSPathServiceException;

  /**
   * Restores a folder by its GUID to an alternate destination folder (#9919).
   *
   * <p>A {@code null}/blank {@code targetFolderPath} restores to the original parent folder, exactly
   * like {@link #restoreFolder(String)}. A non-blank target must be an existing live folder; a
   * missing target or a destination name-in-use is rejected with {@link
   * IPSPathService.PSPathServiceException} and the folder stays in the recycle bin.
   *
   * @param guid the GUID of the folder to restore, not {@code null}
   * @param targetFolderPath live destination folder path, or {@code null}/blank for the original parent
   * @return a {@link PSNoContent} response
   * @throws IPSPathService.PSPathServiceException if the folder cannot be restored
   */
  default PSNoContent restoreFolder(String guid, String targetFolderPath)
      throws IPSPathService.PSPathServiceException {
    return restoreFolder(guid);
  }
}
