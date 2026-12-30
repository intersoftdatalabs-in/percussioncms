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

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;

/**
 * JUnit 5 fixture for {@link PSJunitRequestHandlerPlatformTest}. Intentionally contains one
 * passing test, one failing test, and one skipped test so the handler's XML result mapping can be
 * asserted. Named without a {@code Test} suffix so Surefire does not execute the intentional
 * failure directly; the handler discovers it by class name.
 */
public class HandlerSampleJupiterFixture {

  @Test
  public void shouldPass() {
    // pass
  }

  @Test
  public void shouldFail() {
    throw new AssertionError("expected failure");
  }

  /**
   * Skipped fixture via a false conditional so the handler reports one skipped test alongside the
   * passing and failing tests (kept free of {@code @Disabled} bulk-disable markers).
   */
  @Test
  @EnabledIfSystemProperty(named = "perc.handler.sample.skip", matches = "true")
  public void shouldSkip() {
    // skipped
  }
}
