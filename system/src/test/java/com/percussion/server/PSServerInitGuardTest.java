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
package com.percussion.server;

import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Behavioral guard tests for {@link PSServer#init} boot dispatch (issue #7752).
 *
 * <p>Full boot cannot run in a unit test (it requires a deployed server root, database pool, and
 * request handlers), so these tests pin the contracts that hold before any server state is
 * touched.
 */
class PSServerInitGuardTest {

  @Test
  @DisplayName("init rejects null args before touching server state")
  void initRejectsNullArgs() {
    assertThrows(IllegalArgumentException.class, () -> PSServer.init(null, null, 0));
  }

  @Test
  @DisplayName("init rejects null args regardless of boot flags")
  void initRejectsNullArgsWithAllFlags() {
    assertThrows(IllegalArgumentException.class, () -> PSServer.init(null, null, ~0));
  }
}
