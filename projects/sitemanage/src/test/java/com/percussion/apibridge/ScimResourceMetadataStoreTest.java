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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** JSON-registry persistence for SCIM externalId and meta.lastModified (#9195). */
@Tag("UnitTest")
class ScimResourceMetadataStoreTest {

  @TempDir Path tempDir;

  private ScimResourceMetadataStore store() {
    return new ScimResourceMetadataStore(
        () -> tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME));
  }

  @Test
  void recordAndRemovePersistNormalizedKeysAcrossInstances() throws Exception {
    ScimResourceMetadataStore store = store();
    Instant first = Instant.parse("2026-06-01T12:00:00Z");
    Instant second = Instant.parse("2026-06-02T12:00:00Z");

    store.recordUser("Alice", " ext-1 ", first);
    store.recordGroup("EDITORS", "grp-1", second);
    store.recordGroup("Team Beta", "   ", second);

    Path file = tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME);
    assertTrue(Files.isRegularFile(file));
    String json = Files.readString(file, StandardCharsets.UTF_8);
    assertTrue(json.contains("\"alice\""), json);
    assertTrue(json.contains("\"ext-1\""), json);
    assertTrue(json.contains("\"editors\""), json);
    assertTrue(json.contains("\"2026-06-01T12:00:00Z\""), json);

    ScimResourceMetadataStore.Snapshot snapshot = store().snapshot();
    ScimResourceMetadataStore.Entry user = snapshot.user("ALICE");
    assertNotNull(user);
    assertEquals("ext-1", user.externalId());
    assertEquals(first, user.lastModified());
    ScimResourceMetadataStore.Entry group = snapshot.group("Editors");
    assertNotNull(group);
    assertEquals("grp-1", group.externalId());
    assertEquals(second, group.lastModified());
    ScimResourceMetadataStore.Entry blankExternalId = snapshot.group("team beta");
    assertNotNull(blankExternalId);
    assertNull(blankExternalId.externalId());

    store.removeUser("ALICE");
    assertNull(store().snapshot().user("alice"));
    assertNotNull(store().snapshot().group("Editors"));

    store.removeGroup("EDITORS");
    assertNull(store().snapshot().group("editors"));
  }

  @Test
  void touchRefreshesTimestampsAndPreservesExternalIds() {
    ScimResourceMetadataStore store = store();
    Instant original = Instant.parse("2026-01-01T00:00:00Z");
    Instant touched = Instant.parse("2026-02-01T00:00:00Z");
    store.recordUser("alice", "ext-1", original);
    store.recordGroup("Editors", "grp-1", original);

    store.touchUsers(List.of("ALICE", "bob", "  "), touched);
    store.touchGroups(List.of("editors", "NewTeam"), touched);
    store.touchUsers(List.of("  "), original);

    ScimResourceMetadataStore.Snapshot snapshot = store().snapshot();
    assertEquals("ext-1", snapshot.user("alice").externalId());
    assertEquals(touched, snapshot.user("alice").lastModified());
    assertNull(snapshot.user("bob").externalId());
    assertEquals(touched, snapshot.user("bob").lastModified());
    assertEquals("grp-1", snapshot.group("Editors").externalId());
    assertEquals(touched, snapshot.group("Editors").lastModified());
    assertNull(snapshot.group("NewTeam").externalId());
    assertEquals(touched, snapshot.group("NewTeam").lastModified());
  }

  @Test
  void missingRegistryReadsAsEmpty() {
    ScimResourceMetadataStore.Snapshot snapshot = store().snapshot();

    assertNull(snapshot.user("alice"));
    assertNull(snapshot.group("Editors"));
  }

  @Test
  void corruptRegistryReadsEmptyButRefusesMutation() throws Exception {
    Path file = tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME);
    Files.writeString(file, "{not json", StandardCharsets.UTF_8);

    ScimResourceMetadataStore store = store();
    assertNull(store.snapshot().user("alice"));
    assertThrows(
        IllegalStateException.class,
        () -> store.recordUser("alice", "ext-1", Instant.parse("2026-06-01T12:00:00Z")));
    assertThrows(IllegalStateException.class, () -> store.removeUser("alice"));
    assertEquals("{not json", Files.readString(file, StandardCharsets.UTF_8));
  }

  @Test
  void parseIgnoresMalformedSectionsAndEntries() {
    ScimResourceMetadataStore.Snapshot snapshot =
        ScimResourceMetadataStore.parse(
            "{\"users\":{\"alice\":{\"externalId\":\"ext-1\",\"lastModified\":\"bad-date\"},"
                + "\"bob\":\"not-an-object\"},\"groups\":[]}");

    assertNotNull(snapshot.user("alice"));
    assertEquals("ext-1", snapshot.user("alice").externalId());
    assertNull(snapshot.user("alice").lastModified());
    assertNull(snapshot.user("bob"));
    assertNull(snapshot.group("editors"));
    assertNull(ScimResourceMetadataStore.parse(" ").user("any"));
    assertNull(ScimResourceMetadataStore.parse("[]").user("any"));
  }

  @Test
  void normalizeNameTrimsLowercasesAndRejectsBlank() {
    assertEquals("alice", ScimResourceMetadataStore.normalizeName("  Alice "));
    assertNull(ScimResourceMetadataStore.normalizeName(null));
    assertNull(ScimResourceMetadataStore.normalizeName("   "));
  }

  @Test
  void blankKeysAreNoOps() {
    ScimResourceMetadataStore store = store();

    store.recordUser("   ", "ext", Instant.now());
    store.removeGroup(null);

    assertFalse(Files.exists(tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME)));
  }
}
