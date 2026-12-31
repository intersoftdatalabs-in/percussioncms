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
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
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

    assertTrue(reopened.clearDeactivated("ALICE"));
    assertFalse(reopened.isDeactivated("alice"));
    assertTrue(reopened.isDeactivated("bob"));
    assertEquals(Set.of("bob"), store().deactivatedUserNames());

    // Clearing a missing/blank name reports false and leaves the registry untouched (#9660).
    assertFalse(reopened.clearDeactivated("alice"));
    assertFalse(reopened.clearDeactivated("   "));
    assertFalse(reopened.clearDeactivated(null));
    assertEquals(Set.of("bob"), store().deactivatedUserNames());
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

  /**
   * Two independent store instances on the same registry file — the provisioning adaptor
   * ({@code markDeactivated}) and the admin adaptor ({@code clearDeactivated}), each of which
   * builds its own store via {@code production()} — must exclude each other for the whole
   * read-modify-write cycle. With an instance-local lock they race: a mark read-modify-write
   * interleaved with a clear can silently lose the deactivation, or resurrect a cleared entry
   * after the admin clear returned. Mark and clear sets are disjoint, so the final registry is
   * deterministic regardless of interleave and any lost update is visible.
   */
  @Test
  void concurrentMarkAndClearAcrossInstancesLoseNoUpdate() throws Exception {
    ScimDeactivationStore provisioningWriter = store();
    ScimDeactivationStore adminWriter = store();

    provisioningWriter.markDeactivated("seed");
    int markThreads = 4;
    int clearThreads = 4;
    int perThread = 25;
    Set<String> expected = new HashSet<>();
    expected.add("seed");
    for (int t = 0; t < clearThreads; t++) {
      for (int i = 0; i < perThread; i++) {
        String name = "clear-" + t + "-" + i;
        provisioningWriter.markDeactivated(name);
      }
    }
    for (int t = 0; t < markThreads; t++) {
      for (int i = 0; i < perThread; i++) {
        expected.add("mark-" + t + "-" + i);
      }
    }

    int workers = markThreads + clearThreads;
    ExecutorService pool = Executors.newFixedThreadPool(workers);
    CountDownLatch ready = new CountDownLatch(workers);
    CountDownLatch start = new CountDownLatch(1);
    List<Future<?>> futures = new ArrayList<>();
    try {
      for (int t = 0; t < markThreads; t++) {
        int thread = t;
        futures.add(
            pool.submit(
                () -> {
                  ready.countDown();
                  start.await();
                  for (int i = 0; i < perThread; i++) {
                    provisioningWriter.markDeactivated("mark-" + thread + "-" + i);
                  }
                  return null;
                }));
      }
      for (int t = 0; t < clearThreads; t++) {
        int thread = t;
        futures.add(
            pool.submit(
                () -> {
                  ready.countDown();
                  start.await();
                  for (int i = 0; i < perThread; i++) {
                    assertTrue(
                        adminWriter.clearDeactivated("clear-" + thread + "-" + i),
                        "clear must remove its seeded entry exactly once");
                  }
                  return null;
                }));
      }
      assertTrue(ready.await(30, TimeUnit.SECONDS), "workers ready");
      start.countDown();
      for (Future<?> future : futures) {
        future.get(60, TimeUnit.SECONDS);
      }
    } finally {
      pool.shutdownNow();
    }

    // A fresh instance reads the persisted result: every mark survived, no clear resurrected.
    assertEquals(expected, store().deactivatedUserNames());
  }

  @Test
  void normalizeNameTrimsLowercasesAndRejectsBlank() {
    assertEquals("alice", ScimDeactivationStore.normalizeName("  Alice "));
    assertNull(ScimDeactivationStore.normalizeName(null));
    assertNull(ScimDeactivationStore.normalizeName("   "));
  }
}
