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

package com.percussion.apibridge;

import com.percussion.rest.workflows.WorkflowGraph;
import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionBase;
import com.percussion.services.workflow.data.PSTransitionRole;
import com.percussion.services.workflow.data.PSWorkflowRole;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/** Projects workflow states and transitions into a read-only {@link WorkflowGraph}. */
public final class WorkflowGraphProjector {

  private WorkflowGraphProjector() {}

  public static WorkflowGraph project(
      String workflowName, boolean packaged, boolean defaultWorkflow, List<PSState> states) {
    return project(workflowName, packaged, defaultWorkflow, states, null);
  }

  public static WorkflowGraph project(
      String workflowName,
      boolean packaged,
      boolean defaultWorkflow,
      List<PSState> states,
      List<PSWorkflowRole> roles) {
    WorkflowGraph graph = new WorkflowGraph();
    graph.setWorkflowName(workflowName);
    graph.setPackaged(packaged);
    graph.setDefaultWorkflow(defaultWorkflow);

    List<PSState> ordered = orderedStates(states);

    Map<Long, String> namesById = new LinkedHashMap<>();
    List<WorkflowGraph.Node> nodes = new ArrayList<>();
    Set<String> seenNames = new LinkedHashSet<>();
    collectNodes(ordered, namesById, nodes, seenNames);

    List<String> roleNames = new ArrayList<>();
    Map<Long, String> roleNamesById = collectRoleNames(roles, roleNames);
    graph.setRoles(roleNames);

    List<WorkflowGraph.Edge> edges = new ArrayList<>();
    collectEdges(ordered, namesById, roleNamesById, nodes, seenNames, edges);
    graph.setNodes(nodes);
    graph.setEdges(edges);
    return graph;
  }

  private static List<PSState> orderedStates(List<PSState> states) {
    List<PSState> ordered = new ArrayList<>();
    if (states != null) {
      for (PSState state : states) {
        if (state != null && StringUtils.isNotBlank(state.getName())) {
          ordered.add(state);
        }
      }
    }
    ordered.sort(Comparator.comparingLong(PSState::getStateId).thenComparing(PSState::getName));
    return ordered;
  }

  private static void collectNodes(
      List<PSState> ordered,
      Map<Long, String> namesById,
      List<WorkflowGraph.Node> nodes,
      Set<String> seenNames) {
    for (PSState state : ordered) {
      String name = state.getName().trim();
      namesById.put(state.getStateId(), name);
      if (seenNames.add(name.toLowerCase(Locale.ROOT))) {
        nodes.add(
            new WorkflowGraph.Node(
                name,
                state.getDescription(),
                state.getContentValidValue(),
                state.getSortOrder()));
      }
    }
  }

  private static Map<Long, String> collectRoleNames(
      List<PSWorkflowRole> roles, List<String> roleNames) {
    Map<Long, String> roleNamesById = new LinkedHashMap<>();
    if (roles == null) {
      return roleNamesById;
    }
    for (PSWorkflowRole role : roles) {
      if (role == null || StringUtils.isBlank(role.getName()) || role.getGUID() == null) {
        continue;
      }
      String roleName = role.getName().trim();
      roleNamesById.putIfAbsent(role.getGUID().longValue(), roleName);
      if (roleNames.stream().noneMatch(existing -> existing.equalsIgnoreCase(roleName))) {
        roleNames.add(roleName);
      }
    }
    return roleNamesById;
  }

  private static void collectEdges(
      List<PSState> ordered,
      Map<Long, String> namesById,
      Map<Long, String> roleNamesById,
      List<WorkflowGraph.Node> nodes,
      Set<String> seenNames,
      List<WorkflowGraph.Edge> edges) {
    Set<String> seenEdges = new LinkedHashSet<>();
    for (PSState state : ordered) {
      collect(
          state.getName(),
          state.getTransitions(),
          namesById,
          roleNamesById,
          nodes,
          seenNames,
          edges,
          seenEdges);
      collect(
          state.getName(),
          safeAging(state),
          namesById,
          roleNamesById,
          nodes,
          seenNames,
          edges,
          seenEdges);
    }
  }

  private static List<String> allowedRoleNames(
      PSTransition transition, Map<Long, String> roleNamesById) {
    List<String> names = new ArrayList<>();
    List<PSTransitionRole> roles = transition.getTransitionRoles();
    if (roles == null) {
      return names;
    }
    for (PSTransitionRole role : roles) {
      if (role == null || roleNamesById == null) {
        continue;
      }
      String name = roleNamesById.get(role.getRoleId());
      if (StringUtils.isNotBlank(name)) {
        names.add(name);
      }
    }
    return names;
  }

  private static List<PSAgingTransition> safeAging(PSState state) {
    try {
      List<PSAgingTransition> aging = state.getAgingTransitions();
      return aging != null ? aging : List.of();
    } catch (RuntimeException ex) {
      return List.of();
    }
  }

  private static void collect(
      String fromName,
      List<? extends PSTransitionBase> transitions,
      Map<Long, String> namesById,
      Map<Long, String> roleNamesById,
      List<WorkflowGraph.Node> nodes,
      Set<String> seenNames,
      List<WorkflowGraph.Edge> edges,
      Set<String> seenEdges) {
    if (transitions == null || StringUtils.isBlank(fromName)) {
      return;
    }
    String from = fromName.trim();
    for (PSTransitionBase transition : transitions) {
      if (transition == null) {
        continue;
      }
      collectTransition(
          from, transition, namesById, roleNamesById, nodes, seenNames, edges, seenEdges);
    }
  }

  private static void collectTransition(
      String from,
      PSTransitionBase transition,
      Map<Long, String> namesById,
      Map<Long, String> roleNamesById,
      List<WorkflowGraph.Node> nodes,
      Set<String> seenNames,
      List<WorkflowGraph.Edge> edges,
      Set<String> seenEdges) {
    String to = resolveTargetName(transition, namesById, nodes, seenNames);
    String label = resolveLabel(transition, to);
    String kind = transition instanceof PSAgingTransition ? "aging" : "transition";
    if (!seenEdges.add(edgeKey(from, kind, label, to))) {
      return;
    }
    WorkflowGraph.Edge edge = new WorkflowGraph.Edge();
    edge.setFrom(from);
    edge.setTo(to);
    edge.setLabel(label);
    applyTransitionAction(edge, transition);
    applyTransitionSpecifics(edge, transition, roleNamesById);
    edges.add(edge);
  }

  private static String resolveTargetName(
      PSTransitionBase transition,
      Map<Long, String> namesById,
      List<WorkflowGraph.Node> nodes,
      Set<String> seenNames) {
    String to = namesById.get(transition.getToState());
    if (to != null) {
      return to;
    }
    String synthetic = "state-" + transition.getToState();
    if (seenNames.add(synthetic.toLowerCase(Locale.ROOT))) {
      nodes.add(new WorkflowGraph.Node(synthetic));
    }
    return synthetic;
  }

  private static String resolveLabel(PSTransitionBase transition, String to) {
    String label = StringUtils.defaultIfBlank(transition.getLabel(), "").trim();
    return label.isEmpty() ? "to " + to : label;
  }

  private static String edgeKey(String from, String kind, String label, String to) {
    return (from + "|" + kind + "|" + label + "|" + to).toLowerCase(Locale.ROOT);
  }

  private static void applyTransitionAction(
      WorkflowGraph.Edge edge, PSTransitionBase transition) {
    String transitionAction = StringUtils.trimToNull(transition.getTransitionAction());
    if (transitionAction != null) {
      edge.setTransitionAction(transitionAction);
    }
  }

  private static void applyTransitionSpecifics(
      WorkflowGraph.Edge edge, PSTransitionBase transition, Map<Long, String> roleNamesById) {
    if (transition instanceof PSAgingTransition aging) {
      applyAging(edge, aging);
    } else if (transition instanceof PSTransition regular) {
      applyRegular(edge, regular, roleNamesById);
    }
  }

  private static void applyAging(WorkflowGraph.Edge edge, PSAgingTransition aging) {
    edge.setAging(true);
    PSAgingTransition.PSAgingTypeEnum agingType = aging.getAgingTypeEnum();
    if (agingType == PSAgingTransition.PSAgingTypeEnum.SYSTEM_FIELD) {
      edge.setAgingType(agingType.name());
      if (StringUtils.isNotBlank(aging.getSystemField())) {
        edge.setSystemField(aging.getSystemField().trim());
      }
    } else {
      edge.setIntervalMinutes(aging.getInterval());
      if (agingType != null) {
        edge.setAgingType(agingType.name());
      }
    }
  }

  private static void applyRegular(
      WorkflowGraph.Edge edge, PSTransition regular, Map<Long, String> roleNamesById) {
    edge.setCommentRequired(
        regular.getRequiresComment() == PSTransition.PSWorkflowCommentEnum.REQUIRED);
    edge.setApprovalsRequired(regular.getApprovals());
    edge.setDefaultTransition(regular.isDefaultTransition());
    edge.setAllowAllRoles(regular.isAllowAllRoles());
    if (!regular.isAllowAllRoles()) {
      edge.setAllowedRoles(allowedRoleNames(regular, roleNamesById));
    }
  }
}
