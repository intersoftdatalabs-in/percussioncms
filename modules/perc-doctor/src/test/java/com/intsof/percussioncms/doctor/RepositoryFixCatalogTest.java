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
package com.intsof.percussioncms.doctor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

class RepositoryFixCatalogTest {

  @Test
  void catalogIsNonEmptyWithUniqueOperations() {
    List<RepositoryFixCatalog.FixEntry> entries = RepositoryFixCatalog.entries();
    assertTrue(entries.size() >= 20, "expected the PSRxFix fix list, got " + entries.size());
    Set<String> operations = new HashSet<>();
    Set<String> classes = new HashSet<>();
    for (RepositoryFixCatalog.FixEntry entry : entries) {
      assertTrue(!entry.getOperation().isBlank());
      assertTrue(entry.getFixClass().startsWith("com.percussion.rxfix.dbfixes."));
      assertTrue(!entry.getDescription().isBlank());
      assertTrue(operations.add(entry.getOperation()), "duplicate operation: " + entry.getOperation());
      assertTrue(classes.add(entry.getFixClass()), "duplicate class: " + entry.getFixClass());
    }
  }

  @Test
  void findMatchesExactOperationAfterTrim() {
    RepositoryFixCatalog.FixEntry entry = RepositoryFixCatalog.find("  Fix the next number ");
    assertNotNull(entry);
    assertEquals(
        "com.percussion.rxfix.dbfixes.PSFixNextNumberTable", entry.getFixClass());
  }

  @Test
  void findUnknownReturnsNull() {
    assertNull(RepositoryFixCatalog.find("No such fix"));
    assertNull(RepositoryFixCatalog.find(null));
  }

  @Test
  void classesForResolvesSelectionOrderAndDedupes() {
    List<String> classes =
        RepositoryFixCatalog.classesFor(
            List.of("Fix the next number", "Fix ACLs", "Fix the next number", "  "));
    assertEquals(
        List.of(
            "com.percussion.rxfix.dbfixes.PSFixNextNumberTable",
            "com.percussion.rxfix.dbfixes.PSFixAcls"),
        classes);
  }

  @Test
  void classesForRejectsUnknownAndEmpty() {
    assertThrows(
        IllegalArgumentException.class,
        () -> RepositoryFixCatalog.classesFor(List.of("Fix the next number", "Bogus fix")));
    assertThrows(IllegalArgumentException.class, () -> RepositoryFixCatalog.classesFor(List.of()));
    assertThrows(
        IllegalArgumentException.class, () -> RepositoryFixCatalog.classesFor(List.of("  ")));
    assertThrows(IllegalArgumentException.class, () -> RepositoryFixCatalog.classesFor(null));
  }
}
