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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Store-relative {@code jsonSchemaRef} loading (#8529 extraction of the runtime ref loader):
 * traversal-guarded lexical containment, symlink real-path containment, and the size cap — shared
 * by execute-time validation and save-time MAP-08 in the sitemanage adaptor.
 */
class PSPipelineJsonSchemaRefLoaderTest {

  private static final String SCHEMA = "{\"type\":\"object\",\"properties\":{\"name\":{}}}";

  @Test
  void load_readsSchemaUnderStoreBase(@TempDir Path store) throws Exception {
    Path schemas = Files.createDirectories(store.resolve("schemas"));
    Files.writeString(schemas.resolve("item.json"), SCHEMA);

    assertEquals(SCHEMA, PSPipelineJsonSchemaRefLoader.load(store, "schemas/item.json"));
  }

  @Test
  void load_rejectsTraversalOutsideStore(@TempDir Path store) throws Exception {
    String escapeName = "escape-" + store.getFileName() + ".json";
    Path outside = store.getParent().resolve(escapeName);
    Files.writeString(outside, SCHEMA);
    try {
      PSPipelineIrException ex =
          assertThrows(
              PSPipelineIrException.class,
              () -> PSPipelineJsonSchemaRefLoader.load(store, "../" + escapeName));
      assertTrue(ex.getMessage().contains("escapes"), ex.getMessage());
    } finally {
      Files.deleteIfExists(outside);
    }
  }

  @Test
  void load_rejectsMissingFile(@TempDir Path store) {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaRefLoader.load(store, "schemas/missing.json"));
    assertTrue(ex.getMessage().contains("not found"), ex.getMessage());
  }

  @Test
  void load_rejectsOversizeFile(@TempDir Path store) throws Exception {
    Path schemas = Files.createDirectories(store.resolve("schemas"));
    Files.writeString(
        schemas.resolve("big.json"),
        " ".repeat(PSPipelineJsonSchemaRefLoader.MAX_JSON_SCHEMA_FILE_BYTES + 1));

    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaRefLoader.load(store, "schemas/big.json"));
    assertTrue(ex.getMessage().contains("exceeds"), ex.getMessage());
  }

  @Test
  void load_rejectsNullStoreBase() {
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineJsonSchemaRefLoader.load(null, "schemas/item.json"));
    assertTrue(ex.getMessage().contains("no pipeline IR store"), ex.getMessage());
  }

  @Test
  void load_rejectsSymlinkEscapingStore(@TempDir Path store) throws Exception {
    Path schemas = Files.createDirectories(store.resolve("schemas"));
    Path outsideDir =
        Files.createDirectories(
            store.getParent().resolve("outside-" + store.getFileName()));
    Path outside = outsideDir.resolve("evil.json");
    Files.writeString(outside, SCHEMA);
    boolean symlinkCreated = true;
    try {
      Files.createSymbolicLink(schemas.resolve("link.json"), outside);
    } catch (Exception e) {
      symlinkCreated = false;
    }
    try {
      if (symlinkCreated) {
        PSPipelineIrException ex =
            assertThrows(
                PSPipelineIrException.class,
                () -> PSPipelineJsonSchemaRefLoader.load(store, "schemas/link.json"));
        assertTrue(ex.getMessage().contains("escapes"), ex.getMessage());
      }
    } finally {
      Files.deleteIfExists(outside);
      Files.deleteIfExists(outsideDir);
    }
  }
}
