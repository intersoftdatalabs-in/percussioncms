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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assumptions.assumeFalse;

import com.percussion.server.PSServer;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Privileged role-write wrapper (#8979): the SSO callback has no authenticated CMS subject, so
 * role-configuration writes run on the internal request (live-cell proof covers the initialized
 * path; this test covers the uninitialized-server delegation path).
 */
@Tag("UnitTest")
class PsSsoRoleDirectoryTest {

  @Test
  void runPrivilegedExecutesTaskWhenServerNotInitialized() {
    assumeFalse(
        PSServer.isInitialized(), "only the uninitialized-server delegation path is unit-testable");
    AtomicBoolean ran = new AtomicBoolean(false);

    PsSsoRoleDirectory.runPrivileged(() -> ran.set(true));

    assertTrue(ran.get(), "task must run directly when the server is not initialized");
  }

  @Test
  void runPrivilegedPropagatesTaskFailures() {
    assumeFalse(PSServer.isInitialized(), "only the uninitialized-server path is unit-testable");

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () ->
                PsSsoRoleDirectory.runPrivileged(
                    () -> {
                      throw new IllegalStateException("role write failed");
                    }));

    assertEquals("role write failed", ex.getMessage());
  }
}
