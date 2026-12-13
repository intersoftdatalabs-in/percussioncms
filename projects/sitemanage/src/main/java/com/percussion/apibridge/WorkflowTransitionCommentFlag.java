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

import com.percussion.services.workflow.data.PSState;
import com.percussion.services.workflow.data.PSTransition;
import com.percussion.services.workflow.data.PSTransition.PSWorkflowCommentEnum;
import java.util.List;

/**
 * Sets {@link PSTransition#setRequiresComment} on one existing transition. Does not create or
 * delete transitions. Aging transitions have no comment-required flag.
 */
public final class WorkflowTransitionCommentFlag {

  private WorkflowTransitionCommentFlag() {}

  public static void apply(
      List<PSState> states, String fromStep, String label, String toStep, boolean commentRequired) {
    WorkflowTransitionLocator.Located located =
        WorkflowTransitionLocator.locate(states, fromStep, label, toStep);
    PSTransition transition = located.transition();
    transition.setRequiresComment(
        commentRequired ? PSWorkflowCommentEnum.REQUIRED : PSWorkflowCommentEnum.OPTIONAL);
    // PSState caches PSTransition copies. setTransitions copies them back onto the Hibernate rows.
    located.state().setTransitions(located.regularTransitions());
  }
}
