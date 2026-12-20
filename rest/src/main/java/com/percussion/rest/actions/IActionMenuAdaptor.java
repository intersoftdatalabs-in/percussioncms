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

package com.percussion.rest.actions;

import com.percussion.rest.Guid;
import com.percussion.webservices.PSErrorResultsException;
import java.util.List;

/** Adaptor interface for Action Menu operations. */
public interface IActionMenuAdaptor {

  /** Finds menus matching the given criteria. */
  List<ActionMenu> findMenus(
      String name, String label, Boolean item, Boolean dynamic, Boolean cascading)
      throws PSErrorResultsException;

  /**
   * Finds the workflow transitions the current user may take on the given content items.
   *
   * <p>Returns one synthesized {@link ActionMenu} {@code MENUITEM} per allowed transition
   * (trigger) that is allowed for <em>every</em> requested item, in the order the workflow
   * service reports them for the first item. Synthesized items are not persisted catalog
   * menus ({@code id} {@code -1}, no GUID).
   *
   * <p>{@code assignmentTypeIds} is a legacy compatibility input: it is validated but never
   * trusted to widen the result — allowed transitions are computed server-side from the
   * authenticated user and roles. {@code null}/empty content ids and non-positive ids are
   * rejected with {@link IllegalArgumentException}.
   *
   * @param contentIds content item ids to evaluate; required, each {@code > 0}
   * @param assignmentTypeIds optional legacy assignment type ids, each {@code 0}–{@code 4}
   * @return allowed transition items, never {@code null}
   */
  List<ActionMenu> findAllowedTransitions(Integer[] contentIds, Integer[] assignmentTypeIds);

  /**
   * Finds the content-type creation menus allowed for the given folder/item scope.
   *
   * <p>Percussion has no per-folder content-type restriction list: creatable types are the
   * content types visible to a community. When {@code contentIds} is {@code null}/empty
   * (or carries no positive id) the menus are unscoped — the caller's session-community
   * list, as before. When folder/item ids are supplied, each id is resolved to its
   * community and only types visible to those communities are returned (union across ids;
   * an all-community item imposes no constraint; structured grouping menus are pruned to
   * surviving leaves). Ids supplied but none resolvable — unknown, or outside the caller's
   * communities — fail closed with an empty list.
   *
   * @param contentIds folder/item ids defining the creation scope; {@code null} allowed
   * @return allowed content-type menus, never {@code null}
   */
  List<ActionMenu> findAllowedContentTypes(Integer[] contentIds);

  /** Finds allowed templates for the given content ID. */
  List<ActionMenu> findAllowedTemplates(Integer contentId, boolean isAA);

  /**
   * Loads action menus by GUID in one unlocked design load ({@code IPSUiDesignWs.loadActions}).
   *
   * <p>{@code null}/empty input returns an empty list without a design call. Each entry must be
   * an action GUID: {@code stringValue} in typed ({@code 0-107-{id}}), untyped, or numeric-id
   * form, or a blank {@code stringValue} with {@code uuid > 0} and type {@code 0}/{@code 107}.
   * Null entries, wrong-type, and unparsable GUIDs are rejected with {@link
   * IllegalArgumentException}. Duplicates are de-duplicated (first-seen order); results are
   * returned in request order. Any GUID that cannot be loaded is a generic not-found (404);
   * design lock failures are 409 (never stealing a lock, {@code overrideLock=false}); a blank
   * current user is 403. Loaded menus are unlocked reads — no lock is taken.
   *
   * @param guids action menu GUIDs to load; {@code null}/empty allowed
   * @return the loaded menus in request order, never {@code null}
   */
  List<ActionMenu> loadActions(List<Guid> guids);

  /** Resolve one menu by name or numeric id string. Returns null if missing/unsafe. */
  ActionMenu findMenuByKey(String idOrName);

  /**
   * Admin. Create and persist a user action menu ({@code createActions} then {@code saveActions}).
   *
   * @param body required; {@code name} is the unique catalog key
   * @return the persisted menu
   */
  ActionMenu createActionMenu(ActionMenu body);

  /**
   * Admin. Copy a system or user action menu/entry into a new editable user copy.
   *
   * @param idOrName source catalog key (same rules as {@link #findMenuByKey})
   * @param targetName new unique catalog name (validated like create)
   * @return the persisted user copy, or {@code null} when the source is missing/unsafe
   */
  ActionMenu copyActionMenu(String idOrName, String targetName);

  /**
   * Admin. Update and persist a user action menu by name or GUID ({@code loadActions} lock, {@code
   * saveActions} release). Does not steal another user's lock. System menus are not mutated.
   *
   * @param idOrName catalog key (same rules as {@link #findMenuByKey})
   * @param body required writable fields (label, description, menuType, url, handler,
   *     parameters, command/usage properties, visibilityContexts, and uiContexts as exposed
   *     on GET).
   * @return the persisted menu, or {@code null} when missing/unsafe
   */
  ActionMenu saveActionMenu(String idOrName, ActionMenu body);

  /**
   * Admin. Replace ordered child associations on a user cascading {@code MENU} ({@code loadActions}
   * lock, {@code saveActions} release). Does not steal another user's lock. System parents are not
   * mutated. Child identity is {@code name}, numeric {@code id}, or GUID string (same rules as
   * {@link #findMenuByKey}); array order is the persisted order. Unknown, duplicate, or cyclic
   * children are rejected without persisting a partial graph.
   *
   * @param idOrName parent catalog key
   * @param children ordered children; {@code null} or empty clears associations
   * @return the persisted parent with children, or {@code null} when the parent is missing/unsafe
   */
  ActionMenu saveActionMenuChildren(String idOrName, ActionMenuList children);

  /**
   * Admin. Delete a user action menu by name or GUID ({@code deleteActions}, {@code
   * ignoreDependencies=false}). Does not steal another user's lock. System menus return conflict
   * (not deleted).
   *
   * @param idOrName catalog key (same rules as {@link #findMenuByKey})
   * @return {@code true} when deleted, {@code false} when missing/unsafe
   */
  boolean deleteActionMenu(String idOrName);
}
