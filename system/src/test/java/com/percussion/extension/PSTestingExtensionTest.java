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
package com.percussion.extension;

import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Covers {@link PSTestingExtension#deniedSecurityManagerSecurity()}.
 *
 * <p>On JDK 24+ the Security Manager was removed (JEP 486), so installing one throws {@code
 * UnsupportedOperationException}; the method translates that to the {@code SecurityException} its
 * extension-test-harness contract promises.
 */
@DisplayName("PSTestingExtension - deniedSecurityManagerSecurity keeps its SecurityException contract (#7745)")
class PSTestingExtensionTest {

  @Test
  @DisplayName("deniedSecurityManagerSecurity throws SecurityException on runtimes without a SecurityManager")
  void deniedSecurityManagerSecurityThrowsSecurityException() {
    assertThrows(SecurityException.class, new PSTestingExtension()::deniedSecurityManagerSecurity);
  }
}
