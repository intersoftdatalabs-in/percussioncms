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
  void enterpriseValuesPersistTrimmedAndTouchPreservesThem() throws Exception {
    ScimResourceMetadataStore store = store();
    Instant first = Instant.parse("2026-06-01T12:00:00Z");
    Instant touched = Instant.parse("2026-06-02T12:00:00Z");
    ScimResourceMetadataStore.Enterprise enterprise =
        new ScimResourceMetadataStore.Enterprise(
            " E-100 ", "CC-9", "Acme", "  ", "Engineering", "bob", "https://x/bob", "Bob Boss");

    store.recordUser("Alice", "ext-1", first, enterprise);
    store.recordUser("Carol", null, first, new ScimResourceMetadataStore.Enterprise(
        null, null, null, null, null, null, null, null));

    String json =
        Files.readString(
            tempDir.resolve(ScimResourceMetadataStore.REGISTRY_FILE_NAME), StandardCharsets.UTF_8);
    assertTrue(json.contains("\"enterpriseUser\""), json);
    assertTrue(json.contains("\"employeeNumber\":\"E-100\""), json);
    assertTrue(json.contains("\"$ref\":\"https://x/bob\""), json);

    ScimResourceMetadataStore.Snapshot snapshot = store().snapshot();
    ScimResourceMetadataStore.Enterprise read = snapshot.user("alice").enterprise();
    assertNotNull(read);
    assertEquals("E-100", read.employeeNumber());
    assertEquals("CC-9", read.costCenter());
    assertNull(read.division(), "blank values normalize to null");
    assertEquals("Engineering", read.department());
    assertEquals("bob", read.managerValue());
    assertEquals("https://x/bob", read.managerRef());
    assertEquals("Bob Boss", read.managerDisplayName());
    assertNull(snapshot.user("carol").enterprise(), "all-blank enterprise reads as absent");

    store.touchUsers(List.of("alice"), touched);
    ScimResourceMetadataStore.Enterprise afterTouch = store().snapshot().user("alice").enterprise();
    assertNotNull(afterTouch);
    assertEquals("Engineering", afterTouch.department());
    assertEquals("ext-1", store().snapshot().user("alice").externalId());

    // Recording without enterprise values clears a previously stored extension (PUT semantics).
    store.recordUser("alice", "ext-2", touched);
    assertNull(store().snapshot().user("alice").enterprise());
  }

  @Test
  void parseReadsLegacyEntriesWithoutEnterpriseAndToleratesMalformedEnterprise() {
    // Pre-#9365 registry shape: no enterpriseUser key at all.
    ScimResourceMetadataStore.Snapshot legacy =
        ScimResourceMetadataStore.parse(
            "{\"users\":{\"alice\":{\"externalId\":\"ext-1\",\"lastModified\":\"2026-01-01T00:00:00Z\"}}}");
    assertNotNull(legacy.user("alice"));
    assertNull(legacy.user("alice").enterprise());

    // Malformed enterprise payloads degrade field-by-field, never discarding the entry.
    ScimResourceMetadataStore.Snapshot malformed =
        ScimResourceMetadataStore.parse(
            "{\"users\":{"
                + "\"alice\":{\"externalId\":\"ext-1\",\"enterpriseUser\":"
                + "{\"employeeNumber\":42,\"department\":\"Engineering\",\"manager\":\"bob\"}},"
                + "\"bob\":{\"externalId\":\"ext-2\",\"enterpriseUser\":\"nope\"}}}");
    assertNotNull(malformed.user("alice"));
    assertNull(malformed.user("alice").enterprise().employeeNumber());
    assertEquals("Engineering", malformed.user("alice").enterprise().department());
    assertEquals("bob", malformed.user("alice").enterprise().managerValue());
    assertNotNull(malformed.user("bob"));
    assertNull(malformed.user("bob").enterprise());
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
