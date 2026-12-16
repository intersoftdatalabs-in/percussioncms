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

package com.percussion.rest.actionpage;

/** Adaptor for the React Action Page: community access, placements, default AA template. */
public interface IActionPageAdaptor {

  /**
   * Resolve the Action Page state for an item.
   *
   * @param contentId content item id
   * @param siteId site context, or {@code null}
   * @param folderId folder context, or {@code null}
   * @return resolved state, or {@code null} when the item does not exist
   */
  ActionPageInfo getItemInfo(int contentId, Long siteId, Integer folderId);
}
