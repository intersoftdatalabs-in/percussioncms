/*
 * Copyright 1999-2026 Percussion Software, Inc.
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

package com.percussion.rest.actions;

import com.percussion.webservices.PSErrorResultsException;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

@Component
@Lazy
public class ActionsTestAdaptor implements IActionMenuAdaptor {
  @Override
  public List<ActionMenu> findMenus(
      String name, String label, Boolean item, Boolean dynamic, Boolean cascading)
      throws PSErrorResultsException {
    return null;
  }

  @Override
  public List<ActionMenu> findAllowedTransitions(
      Integer[] contentIds, Integer[] assignmentTypeIds) {
    return null;
  }

  @Override
  public List<ActionMenu> findAllowedContentTypes(Integer[] contentIds) {
    return null;
  }

  @Override
  public List<ActionMenu> findAllowedTemplates(Integer contentId, boolean isAA) {
    return null;
  }

  @Override
  public List<ActionMenu> loadActions(java.util.List<com.percussion.rest.Guid> guids) {
    return null;
  }

  @Override
  public ActionMenu findMenuByKey(String idOrName) {
    return null;
  }

  @Override
  public ActionMenu createActionMenu(ActionMenu body) {
    return body;
  }

  @Override
  public ActionMenu copyActionMenu(String idOrName, String targetName) {
    ActionMenu copied = new ActionMenu();
    copied.setName(targetName);
    return copied;
  }

  @Override
  public ActionMenu saveActionMenu(String idOrName, ActionMenu body) {
    return body;
  }

  @Override
  public ActionMenu saveActionMenuChildren(String idOrName, ActionMenuList children) {
    ActionMenu parent = new ActionMenu();
    parent.setName(idOrName);
    parent.setChildren(children);
    return parent;
  }

  @Override
  public boolean deleteActionMenu(String idOrName) {
    return false;
  }
}
