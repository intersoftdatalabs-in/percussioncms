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

import com.percussion.services.workflow.data.PSAgingTransition;
import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransitionBase;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.commons.lang3.StringUtils;

/**
 * Locates one regular transition on a workflow tree by source step, label (or trigger), and
 * optional destination step.
 *
 * <p>Shared by the transition flag and notification writes so both resolve the same edge. Aging
 * transitions are located only so the caller can refuse them with a clear message; they are never
 * returned as {@link Located#transition()}.
 */
final class WorkflowTransitionLocator {

  private WorkflowTransitionLocator() {}

  /**
   * Resolve one regular transition.
   *
   * @param states workflow states, may be {@code null}
   * @param fromStep source step name, required
   * @param label transition label or trigger, required
   * @param toStep destination step name; required when the label is not unique on the source step
   * @return the source state, its current regular transition list, and the matched transition.
   *     Callers that mutate the transition must pass {@link Located#regularTransitions()} back to
   *     {@link PSState#setTransitions(List)} so the change reaches the Hibernate rows.
   * @throws WebApplicationException 404 when the step or transition is missing
   * @throws IllegalArgumentException when a required argument is blank, the label is ambiguous, or
   *     the match is an aging transition
   */
  static Located locate(List<PSState> states, String fromStep, String label, String toStep) {
    Lookup hit = lookup(states, fromStep, label, toStep);
    int total = hit.regularHits().size() + hit.agingHits().size();
    if (total > 1) {
      throw new IllegalArgumentException(
          "More than one transition named "
              + hit.wantLabel()
              + " on step "
              + hit.from()
              + "; specify to");
    }
    if (hit.regularHits().isEmpty()) {
      throw new IllegalArgumentException(
          "This transition edit applies only to workflow transitions, not aging transitions");
    }
    return new Located(
        hit.source(), hit.regular(), hit.regular().get(hit.regularHits().get(0)));
  }

  /**
   * Resolve one transition, regular or aging, by source step, label (or trigger), and optional
   * destination step. Used for writes that apply to both transition kinds.
   *
   * @throws WebApplicationException 404 when the step or transition is missing
   * @throws IllegalArgumentException when a required argument is blank or the label is ambiguous
   */
  static LocatedAny locateAny(List<PSState> states, String fromStep, String label, String toStep) {
    Lookup hit = lookup(states, fromStep, label, toStep);
    int total = hit.regularHits().size() + hit.agingHits().size();
    if (total > 1) {
      throw new IllegalArgumentException(
          "More than one transition named "
              + hit.wantLabel()
              + " on step "
              + hit.from()
              + "; specify to");
    }
    if (!hit.regularHits().isEmpty()) {
      return new LocatedAny(
          hit.source(),
          hit.regular(),
          hit.aging(),
          hit.regular().get(hit.regularHits().get(0)),
          false);
    }
    return new LocatedAny(
        hit.source(), hit.regular(), hit.aging(), hit.aging().get(hit.agingHits().get(0)), true);
  }

  private static Lookup lookup(
      List<PSState> states, String fromStep, String label, String toStep) {
    if (StringUtils.isBlank(fromStep)) {
      throw new IllegalArgumentException("from is required");
    }
    if (StringUtils.isBlank(label)) {
      throw new IllegalArgumentException("label is required");
    }
    String from = fromStep.trim();
    String wantLabel = label.trim();
    String wantTo = toStep == null ? "" : toStep.trim();

    Map<Long, String> names = new LinkedHashMap<>();
    PSState source = null;
    if (states != null) {
      for (PSState state : states) {
        if (state == null || StringUtils.isBlank(state.getName())) {
          continue;
        }
        names.put(state.getStateId(), state.getName().trim());
        if (state.getName().trim().equalsIgnoreCase(from)) {
          source = state;
        }
      }
    }
    if (source == null) {
      throw new WebApplicationException("Workflow step not found: " + from, 404);
    }

    List<PSTransition> regular = new ArrayList<>();
    if (source.getTransitions() != null) {
      regular.addAll(source.getTransitions());
    }
    List<PSAgingTransition> aging = safeAging(source);
    List<Integer> regularHits = matching(regular, wantLabel, wantTo, names);
    List<Integer> agingHits = matching(aging, wantLabel, wantTo, names);
    if (regularHits.isEmpty() && agingHits.isEmpty()) {
      throw new WebApplicationException("Workflow transition not found: " + wantLabel, 404);
    }
    return new Lookup(source, regular, aging, regularHits, agingHits, from, wantLabel);
  }

  private record Lookup(
      PSState source,
      List<PSTransition> regular,
      List<PSAgingTransition> aging,
      List<Integer> regularHits,
      List<Integer> agingHits,
      String from,
      String wantLabel) {}

  private static List<PSAgingTransition> safeAging(PSState state) {
    try {
      List<PSAgingTransition> aging = state.getAgingTransitions();
      return aging != null ? new ArrayList<>(aging) : new ArrayList<>();
    } catch (RuntimeException ex) {
      return new ArrayList<>();
    }
  }

  private static List<Integer> matching(
      List<? extends PSTransitionBase> transitions,
      String wantLabel,
      String wantTo,
      Map<Long, String> names) {
    List<Integer> hits = new ArrayList<>();
    for (int i = 0; i < transitions.size(); i++) {
      PSTransitionBase transition = transitions.get(i);
      if (transition == null) {
        continue;
      }
      String transitionLabel = StringUtils.defaultString(transition.getLabel()).trim();
      String trigger = StringUtils.defaultString(transition.getTrigger()).trim();
      if (!wantLabel.equalsIgnoreCase(transitionLabel) && !wantLabel.equalsIgnoreCase(trigger)) {
        continue;
      }
      if (StringUtils.isNotBlank(wantTo)) {
        String dest = names.get(transition.getToState());
        if (dest == null || !dest.equalsIgnoreCase(wantTo)) {
          continue;
        }
      }
      hits.add(i);
    }
    return hits;
  }

  /**
   * One resolved regular transition.
   *
   * @param state source state
   * @param regularTransitions the state's current regular transitions
   * @param transition the matched regular transition
   */
  record Located(
      PSState state, List<PSTransition> regularTransitions, PSTransition transition) {}

  /**
   * One resolved transition of either kind.
   *
   * @param state source state
   * @param regularTransitions the state's current regular transitions
   * @param agingTransitions the state's current aging transitions
   * @param transition the matched regular or aging transition
   * @param aging true when the matched transition is an aging transition
   */
  record LocatedAny(
      PSState state,
      List<PSTransition> regularTransitions,
      List<PSAgingTransition> agingTransitions,
      PSTransitionBase transition,
      boolean aging) {}
}
