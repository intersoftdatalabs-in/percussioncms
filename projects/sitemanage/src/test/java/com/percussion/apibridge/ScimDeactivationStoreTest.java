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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** JSON-registry persistence for SCIM deactivation state (#9147). */
@Tag("UnitTest")
class ScimDeactivationStoreTest {

  @TempDir Path tempDir;

  private ScimDeactivationStore store() {
    return new ScimDeactivationStore(() -> tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME));
  }

  @Test
  void markAndClearPersistNormalizedUserNames() throws Exception {
    ScimDeactivationStore store = store();

    store.markDeactivated("Alice");
    store.markDeactivated("BOB");

    Path file = tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME);
    assertTrue(Files.isRegularFile(file));
    String json = Files.readString(file, StandardCharsets.UTF_8);
    assertTrue(json.contains("\"alice\""), json);
    assertTrue(json.contains("\"bob\""), json);

    ScimDeactivationStore reopened = store();
    assertTrue(reopened.isDeactivated("alice"));
    assertTrue(reopened.isDeactivated("ALICE"));
    assertEquals(Set.of("alice", "bob"), reopened.deactivatedUserNames());

    reopened.clearDeactivated("ALICE");
    assertFalse(reopened.isDeactivated("alice"));
    assertTrue(reopened.isDeactivated("bob"));
    assertEquals(Set.of("bob"), store().deactivatedUserNames());
  }

  @Test
  void clearDeactivatedReportsWhetherAnEntryWasRemoved() {
    ScimDeactivationStore store = store();

    assertFalse(store.clearDeactivated("alice"), "missing registry has nothing to clear");
    assertFalse(store.clearDeactivated("   "), "blank name removes nothing");

    store.markDeactivated("Alice");
    assertTrue(store.clearDeactivated("alice"));
    assertFalse(store.clearDeactivated("alice"), "second clear finds no entry");
    assertEquals(Set.of(), store.deactivatedUserNames());
  }

  @Test
  void missingRegistryReadsAsNoDeactivations() {
    ScimDeactivationStore store = store();

    assertFalse(store.isDeactivated("alice"));
    assertEquals(Set.of(), store.deactivatedUserNames());
  }

  @Test
  void corruptRegistryReadsEmptyButRefusesMutation() throws Exception {
    Path file = tempDir.resolve(ScimDeactivationStore.REGISTRY_FILE_NAME);
    Files.writeString(file, "{not json", StandardCharsets.UTF_8);

    ScimDeactivationStore store = store();
    assertFalse(store.isDeactivated("alice"));
    assertEquals(Set.of(), store.deactivatedUserNames());
    assertThrows(IllegalStateException.class, () -> store.markDeactivated("alice"));
    assertThrows(IllegalStateException.class, () -> store.clearDeactivated("alice"));
    assertEquals("{not json", Files.readString(file, StandardCharsets.UTF_8));
  }

  @Test
  void normalizeNameTrimsLowercasesAndRejectsBlank() {
    assertEquals("alice", ScimDeactivationStore.normalizeName("  Alice "));
    assertNull(ScimDeactivationStore.normalizeName(null));
    assertNull(ScimDeactivationStore.normalizeName("   "));
  }

  @Test
  void concurrentMutationsAcrossStoreInstancesShareThePathLock() throws Exception {
    // The admin adaptor and provisioning adaptor each own a store instance for the same registry
    // file; without a path-shared monitor their read-modify-write cycles lose entries (#9660).
    ScimDeactivationStore admin = store();
    ScimDeactivationStore provisioning = store();
    int perSide = 40;
    CountDownLatch start = new CountDownLatch(1);
    ExecutorService pool = Executors.newFixedThreadPool(2);
    try {
      Future<?> adminMarks =
          pool.submit(
              () -> {
                start.await();
                for (int i = 0; i < perSide; i++) {
                  admin.markDeactivated("admin-" + i);
                }
                return null;
              });
      Future<?> provisioningMarks =
          pool.submit(
              () -> {
                start.await();
                for (int i = 0; i < perSide; i++) {
                  provisioning.markDeactivated("idp-" + i);
                }
                return null;
              });
      start.countDown();
      adminMarks.get(30, TimeUnit.SECONDS);
      provisioningMarks.get(30, TimeUnit.SECONDS);
    } finally {
      pool.shutdownNow();
    }

    Set<String> names = store().deactivatedUserNames();
    assertEquals(perSide * 2, names.size(), "concurrent stores must not lose deactivations");
    for (int i = 0; i < perSide; i++) {
      assertTrue(names.contains("admin-" + i), "missing admin-" + i);
      assertTrue(names.contains("idp-" + i), "missing idp-" + i);
    }
  }
}
