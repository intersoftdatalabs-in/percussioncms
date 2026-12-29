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
package com.percussion.testing.hermetic;

import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;

/**
 * Base class for hermetic H2/Spring integration tests in the {@code system} module (#9507 pilot).
 *
 * <p>Subclasses run against {@link PSHermeticH2SpringTestConfig}: a private seeded H2 database,
 * a real Hibernate/JPA entity manager, Spring transactions, and transactional service beans wired
 * with deterministic fakes. Use {@link #bean(Class)} to look up a harness bean (for example
 * {@code bean(IPSSystemService.class)}) instead of the static {@code *Locator} classes, which
 * require a live server Spring context.
 */
@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes = PSHermeticH2SpringTestConfig.class)
public abstract class PSHermeticH2SpringTestSupport {

  @Autowired protected ApplicationContext applicationContext;

  /**
   * Looks up a bean from the hermetic Spring context.
   *
   * @param type bean type, never {@code null}
   * @param <T> bean type
   * @return the bean instance, never {@code null}
   */
  protected <T> T bean(Class<T> type) {
    return applicationContext.getBean(type);
  }
}
