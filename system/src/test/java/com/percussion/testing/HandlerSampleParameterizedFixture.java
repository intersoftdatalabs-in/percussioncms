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
package com.percussion.testing;

import static org.junit.jupiter.api.Assertions.fail;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Parameterized JUnit 5 fixture for {@link PSJunitRequestHandlerPlatformTest}. Intentionally fails
 * for value 2 so the handler's display-name/failure mapping can be asserted. Named without a
 * {@code Test} suffix so Surefire does not execute the intentional failure directly.
 */
public class HandlerSampleParameterizedFixture {

  @ParameterizedTest(name = "value={0}")
  @ValueSource(ints = {1, 2})
  void paramTest(int value) {
    if (value == 2) {
      fail("failing param");
    }
  }
}
