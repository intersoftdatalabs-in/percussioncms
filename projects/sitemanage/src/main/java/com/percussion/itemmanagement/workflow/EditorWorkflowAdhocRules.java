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
package com.percussion.itemmanagement.workflow;

import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSWorkflow;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Ad-hoc assignee rules for an editor workflow transition (#5163 / parent #4532).
 *
 * <p>A trigger requires assignees when its destination state has ad-hoc assignment enabled
 * ({@link PSState#isAdhocEnabled()}). The comma-separated {@code adhocAssignees} query value is
 * the same list {@code WorkflowActionsPanel} already sends. Blank tokens are dropped. An empty
 * list is not a server error — callers that must not fire an empty required transition stop
 * before the request.
 */
public final class EditorWorkflowAdhocRules {

  private EditorWorkflowAdhocRules() {}

  /**
   * @param raw comma-separated user names; {@code null} or blank is an empty list. Blank tokens
   *     are dropped.
   * @return trimmed unique names in first-seen order, never {@code null}
   */
  public static List<String> parseAdhocAssignees(String raw) {
    if (raw == null || raw.isBlank()) {
      return new ArrayList<>();
    }
    List<String> parts = new ArrayList<>();
    for (String part : raw.split(",", -1)) {
      parts.add(part);
    }
    return normalizeAssigneeNames(parts);
  }

  /**
   * Trimmed unique names in first-seen order. Blank entries are dropped. An empty input normalizes
   * to an empty list (delegation clear).
   *
   * @param raw candidate names, may be {@code null}
   * @return normalized names, never {@code null}
   */
  public static List<String> normalizeAssigneeNames(java.util.Collection<String> raw) {    List<String> out = new ArrayList<>();
    if (raw == null) {
      return out;
    }
    Set<String> seen = new LinkedHashSet<>();
    for (String part : raw) {
      if (part == null) {
        continue;
      }
      String name = part.trim();
      if (name.isEmpty() || !seen.add(name)) {
        continue;
      }
      out.add(name);
    }
    return out;
  }

  /** Destination state of {@code transition}, or {@code null} when the workflow has no such state. */
  public static PSState destinationState(PSWorkflow workflow, PSTransition transition) {
    if (workflow == null || transition == null || workflow.getStates() == null) {
      return null;
    }
    long toState = transition.getToState();
    for (PSState state : workflow.getStates()) {
      if (state != null && state.getStateId() == toState) {
        return state;
      }
    }
    return null;
  }

  /**
   * True when the destination state's roles enable ad-hoc assignment for an assignee or admin.
   * A missing state, a reader-only role, or ad-hoc disabled does not require assignees.
   */
  public static boolean triggerRequiresAssignees(PSWorkflow workflow, PSTransition transition) {
    if (transition == null) {
      return false;
    }
    String trigger = transition.getTrigger();
    if (trigger == null || trigger.isBlank()) {
      return false;
    }
    PSState toState = destinationState(workflow, transition);
    if (toState == null || toState.getAssignedRoles() == null) {
      return false;
    }
    return toState.isAdhocEnabled();
  }

  /**
   * One ad-hoc-capable role that can receive delegated users (#7811).
   *
   * @param roleId workflow role id (CONTENTADHOCUSERS.ROLEID)
   * @param name workflow role name, used for membership checks
   * @param adhocType the role's own ad-hoc type value (enabled or anonymous)
   */
  public record DelegationRole(int roleId, String name, int adhocType) {}

  /** One persisted delegation row assignment. */
  public record DelegationPlacement(String user, int roleId, int adhocType) {}

  /** Classified delegation request: rows to write plus names with no eligible role. */
  public record DelegationClassification(
      List<DelegationPlacement> placements, List<String> unplaced) {}

  /** Ad-hoc-enabled roles of the item's current state, plus that state's id. */
  public record DelegationTargets(
      List<DelegationRole> normalRoles, List<DelegationRole> anonymousRoles, long stateId) {
    /** True when at least one role can receive delegated users. */
    public boolean hasTargets() {
      return !normalRoles.isEmpty() || !anonymousRoles.isEmpty();
    }
  }

  /**
   * Classify requested assignees onto ad-hoc-enabled roles, mirroring the legacy transition write
   * ({@code PSWorkflowRoleInfoStatic.classifyAdhocUsers}): a name lands on every normal
   * (non-anonymous) role it is a member of; otherwise on every anonymous role; otherwise it is
   * unplaced and the caller must reject it. Membership matches case-insensitively against the
   * lower-cased member names.
   *
   * @param names normalized requested names, never {@code null}
   * @param targets ad-hoc-enabled roles of the item's current state, never {@code null}
   * @return placements plus unplaced names, never {@code null}
   */
  public static DelegationClassification classifyDelegationAssignees(
      List<String> names,
      DelegationTargets targets,
      Map<String, Set<String>> rolesByUser) {
    names = distinctNames(names);
    List<DelegationRole> normalRoles = normalRolesOf(targets);
    List<DelegationRole> anonymousRoles = anonymousRolesOf(targets);
    Map<String, Set<String>> memberships = rolesByUser == null ? Map.of() : rolesByUser;
    List<DelegationPlacement> placements = new ArrayList<>();
    List<String> unplaced = new ArrayList<>();
    for (String name : names == null ? List.<String>of() : names) {
      if (name == null || name.isBlank()) {
        continue;
      }
      List<DelegationPlacement> mine =
          placementsForName(name, normalRoles, memberships, anonymousRoles);
      if (mine.isEmpty()) {
        unplaced.add(name);
      } else {
        placements.addAll(mine);
      }
    }
    return new DelegationClassification(placements, unplaced);
  }

  /**
   * First-seen names, compared case-insensitively: "Alice" and "alice" denote the same
   * delegate, and persisting both would duplicate (or collide) the stored row.
   */
  private static List<String> distinctNames(List<String> names) {
    List<String> distinct = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (String name : names == null ? List.<String>of() : names) {
      if (name != null && seen.add(name.toLowerCase(java.util.Locale.ROOT))) {
        distinct.add(name);
      }
    }
    return distinct;
  }

  private static List<DelegationPlacement> placementsForName(
      String name,
      List<DelegationRole> normalRoles,
      Map<String, Set<String>> rolesByUser,
      List<DelegationRole> anonymousRoles) {
    Set<String> userRoles =
        rolesByUser.getOrDefault(name.toLowerCase(java.util.Locale.ROOT), Set.of());
    List<DelegationPlacement> mine = new ArrayList<>();
    for (DelegationRole role : normalRoles) {
      if (role == null || role.name() == null) {
        continue;
      }
      if (userRoles.contains(role.name().toLowerCase(java.util.Locale.ROOT))) {
        mine.add(new DelegationPlacement(name, role.roleId(), role.adhocType()));
      }
    }
    if (mine.isEmpty()) {
      for (DelegationRole role : anonymousRoles) {
        if (role != null) {
          mine.add(new DelegationPlacement(name, role.roleId(), role.adhocType()));
        }
      }
    }
    return mine;
  }

  private static List<DelegationRole> normalRolesOf(DelegationTargets targets) {
    return targets == null || targets.normalRoles() == null
        ? List.of()
        : targets.normalRoles();
  }

  private static List<DelegationRole> anonymousRolesOf(DelegationTargets targets) {
    return targets == null || targets.anonymousRoles() == null
        ? List.of()
        : targets.anonymousRoles();
  }

}
