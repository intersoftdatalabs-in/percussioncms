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

import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for the Action Page adaptor so the shared rest test context can instantiate
 * {@link ActionPageResource} (same pattern as {@code ActionsTestAdaptor}).
 */
@Component
@Lazy
public class ActionPageTestAdaptor implements IActionPageAdaptor {

  @Override
  public ActionPageInfo getItemInfo(int contentId, Long siteId, Integer folderId) {
    return null;
  }
}
