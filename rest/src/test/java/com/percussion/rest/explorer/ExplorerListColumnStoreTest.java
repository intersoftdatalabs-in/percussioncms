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
package com.percussion.rest.explorer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Durable per-user persistence for {@link ExplorerListColumnStore} (#9712): the file-backed store
 * must survive re-instantiation (the restart seam), keep users isolated, and support
 * reset-to-default removal.
 */
class ExplorerListColumnStoreTest {

  @TempDir Path tempDir;

  private Path registryFile() {
    return tempDir.resolve("ExplorerListColumns").resolve("explorer-list-columns.json");
  }

  @Test
  void columnsSurviveStoreReinstantiation() {
    Path file = registryFile();
    new ExplorerListColumnStore(file).put("Admin", "//Sites/Demo", List.of("sys_title", "sys_workflow"));

    // A fresh instance over the same file is the restart seam: no shared memory.
    ExplorerListColumnStore restarted = new ExplorerListColumnStore(file);
    assertEquals(List.of("sys_title", "sys_workflow"), restarted.get("Admin", "//Sites/Demo"));
    assertTrue(restarted.get("Admin", "//Sites/Other").isEmpty());
  }

  @Test
  void perUserIsolationSurvivesRestart() {
    Path file = registryFile();
    ExplorerListColumnStore store = new ExplorerListColumnStore(file);
    store.put("Admin", "//Sites/Demo", List.of("sys_title", "sys_workflow"));
    store.put("Editor", "//Sites/Demo", List.of("sys_title", "sys_statename"));

    ExplorerListColumnStore restarted = new ExplorerListColumnStore(file);
    assertEquals(List.of("sys_title", "sys_workflow"), restarted.get("Admin", "//Sites/Demo"));
    assertEquals(List.of("sys_title", "sys_statename"), restarted.get("Editor", "//Sites/Demo"));
    // User names stay case-insensitively normalized across the restart seam (original key() rule).
    assertEquals(List.of("sys_title", "sys_workflow"), restarted.get("ADMIN", "//Sites/Demo"));
  }

  @Test
  void removeClearsOverlayAcrossRestartAndLeavesOtherUsers() {
    Path file = registryFile();
    ExplorerListColumnStore store = new ExplorerListColumnStore(file);
    store.put("Admin", "//Sites/Demo", List.of("sys_title", "sys_workflow"));
    store.put("Editor", "//Sites/Demo", List.of("sys_title", "sys_statename"));

    store.remove("Admin", "//Sites/Demo");

    ExplorerListColumnStore restarted = new ExplorerListColumnStore(file);
    assertTrue(restarted.get("Admin", "//Sites/Demo").isEmpty());
    assertEquals(List.of("sys_title", "sys_statename"), restarted.get("Editor", "//Sites/Demo"));
  }

  @Test
  void removeAbsentOverlayIsNoOp() {
    ExplorerListColumnStore store = new ExplorerListColumnStore(registryFile());
    store.remove("Admin", "//Sites/Demo");
    assertTrue(store.get("Admin", "//Sites/Demo").isEmpty());
  }

  @Test
  void overwriteReplacesSavedColumnsAcrossRestart() {
    Path file = registryFile();
    ExplorerListColumnStore store = new ExplorerListColumnStore(file);
    store.put("Admin", "//Sites/Demo", List.of("sys_title"));
    store.put("Admin", "//Sites/Demo", List.of("sys_title", "sys_postdate"));

    assertEquals(
        List.of("sys_title", "sys_postdate"), new ExplorerListColumnStore(file).get("Admin", "//Sites/Demo"));
  }

  @Test
  void corruptRegistryReadsAsEmptyAndRecoversOnPut() throws Exception {
    Path file = registryFile();
    Files.createDirectories(file.getParent());
    Files.writeString(file, "not json {{{", StandardCharsets.UTF_8);

    ExplorerListColumnStore store = new ExplorerListColumnStore(file);
    assertTrue(store.get("Admin", "//Sites/Demo").isEmpty());

    store.put("Admin", "//Sites/Demo", List.of("sys_title"));
    assertEquals(List.of("sys_title"), new ExplorerListColumnStore(file).get("Admin", "//Sites/Demo"));
  }

  @Test
  void inMemorySeamStillWorksWithoutAFile() {
    ExplorerListColumnStore store = new ExplorerListColumnStore();
    store.put("Admin", "//Sites/Demo", List.of("sys_title", "sys_workflow"));
    assertEquals(List.of("sys_title", "sys_workflow"), store.get("Admin", "//Sites/Demo"));
    store.remove("Admin", "//Sites/Demo");
    assertTrue(store.get("Admin", "//Sites/Demo").isEmpty());
    // The in-memory seam is per-instance by design (original behavior).
    assertTrue(new ExplorerListColumnStore().get("Admin", "//Sites/Demo").isEmpty());
  }
}
