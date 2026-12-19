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
package com.percussion.deployer.server.dependencies;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** Unit tests for transition action ref parsing (#8549). */
class PSTransitionDefDependencyHandlerTest {

  @Test
  void parseActionRefs_splitsCommaSeparatedTransitionActions() {
    Set<String> refs =
        PSTransitionDefDependencyHandler.parseActionRefs(
            "Java/global/percussion/extensions/general/perc_LockLocalContent,"
                + " Java/global/percussion/extensions/general/sys_DirectoryIndexTouchWorkflowAction ");
    assertEquals(
        List.of(
            "Java/global/percussion/extensions/general/perc_LockLocalContent",
            "Java/global/percussion/extensions/general/sys_DirectoryIndexTouchWorkflowAction"),
        List.copyOf(refs));
  }

  @Test
  void parseActionRefs_handlesSingleBlankAndDuplicateEntries() {
    assertEquals(
        Set.of("Java/global/percussion/extensions/general/sys_TouchParentItems"),
        PSTransitionDefDependencyHandler.parseActionRefs(
            "Java/global/percussion/extensions/general/sys_TouchParentItems"));
    assertTrue(PSTransitionDefDependencyHandler.parseActionRefs(null).isEmpty());
    assertTrue(PSTransitionDefDependencyHandler.parseActionRefs("  ").isEmpty());
    assertTrue(PSTransitionDefDependencyHandler.parseActionRefs(" , , ").isEmpty());
    assertEquals(
        Set.of("Java/a/ref", "Java/b/ref"),
        PSTransitionDefDependencyHandler.parseActionRefs("Java/a/ref,Java/b/ref,Java/a/ref"));
  }
}
