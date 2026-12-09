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
package com.percussion.user.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * {@link PSUser#clone()} must field-copy without {@code super.clone()}: the WAR can load
 * perc-system's {@code PSAbstractDataObject} (no {@code clone()}), so {@code Object.clone()} throws
 * {@code CloneNotSupportedException} after the user is already persisted (issue #7975).
 */
class PSUserCloneTest {

  @Test
  void cloneCopiesFieldsWithoutObjectClone() throws CloneNotSupportedException {
    var user = new PSUser();
    user.setName("NightUser");
    user.setPassword("secret");
    user.setEmail("night@example.com");
    user.setProviderType(PSUserProviderType.INTERNAL);
    user.setCreateUser(true);
    user.setRoles(new ArrayList<>(List.of("Admin")));

    var copy = user.clone();

    assertNotSame(user, copy);
    assertEquals("NightUser", copy.getName());
    assertEquals("secret", copy.getPassword());
    assertEquals("night@example.com", copy.getEmail());
    assertEquals(PSUserProviderType.INTERNAL, copy.getProviderType());
    assertEquals(List.of("Admin"), copy.getRoles());
  }

  @Test
  void cloneDeepCopiesRoles() throws CloneNotSupportedException {
    var user = new PSUser();
    user.setName("NightUser");
    user.setRoles(new ArrayList<>(List.of("Admin")));

    var copy = user.clone();
    user.getRoles().add("Editor");

    assertEquals(List.of("Admin"), copy.getRoles());
  }

  @Test
  void clonePreservesNullRoles() throws CloneNotSupportedException {
    var user = new PSUser();
    user.setName("NightUser");
    user.setRoles(null);

    var copy = user.clone();

    assertNull(copy.getRoles());
  }
}
