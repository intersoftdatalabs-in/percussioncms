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
package com.percussion.server;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Covers {@link PSServer#installSandboxSecurityManager(boolean)}.
 *
 * <p>On JDK 24+ the Security Manager was removed (JEP 486): {@code System.setSecurityManager}
 * unconditionally throws {@code UnsupportedOperationException}, so a naive install-on-startup would
 * crash server boot whenever the (default-on) sandbox flag is set. The helper must absorb that
 * signal, warn, and let startup continue — on every JDK.
 */
@DisplayName("PSServer - sandbox SecurityManager install never crashes startup (JEP 486, #7745)")
class PSServerSandboxSecurityTest {

  @Test
  @DisplayName("enabling sandbox security never throws, even where no SecurityManager exists")
  void enableSandboxSecurityNeverThrows() {
    assertDoesNotThrow(() -> PSServer.installSandboxSecurityManager(true));
  }

  @Test
  @DisplayName("disabling sandbox security never throws, even where no SecurityManager exists")
  void disableSandboxSecurityNeverThrows() {
    assertDoesNotThrow(() -> PSServer.installSandboxSecurityManager(false));
  }
}
