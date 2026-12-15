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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import com.percussion.services.workflow.data.PSState;
import java.util.ArrayList;
import java.util.List;
import org.apache.commons.lang3.StringUtils;

/**
 * Sets or clears the workflow action ({@code TRANSITIONACTIONS}) on one existing regular or aging
 * transition. Does not create or delete transitions, and does not change label, destination, flags,
 * or role restriction. Callers validate the action FQN against registered {@code
 * IPSWorkflowAction} extensions before calling {@link #apply}.
 */
public final class WorkflowTransitionActionWriter {

  private WorkflowTransitionActionWriter() {}

  /**
   * Assigns or clears the action on one transition.
   *
   * @param states workflow states, may be {@code null}
   * @param fromStep source step name
   * @param label transition label or trigger
   * @param toStep destination step; required when the label is not unique on the source step
   * @param transitionAction action FQN, or blank/null to clear
   */
  public static void apply(
      List<PSState> states,
      String fromStep,
      String label,
      String toStep,
      String transitionAction) {
    WorkflowTransitionLocator.LocatedAny located =
        WorkflowTransitionLocator.locateAny(states, fromStep, label, toStep);
    located.transition().setTransitionAction(StringUtils.trimToNull(transitionAction));
    if (located.aging()) {
      located.state().setAgingTransitions(new ArrayList<>(located.agingTransitions()));
    } else {
      located.state().setTransitions(located.regularTransitions());
    }
  }
}
