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

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Loads an app-file-referenced pipeline JSON Schema contract ({@code jsonSchemaRef}, issue #8405;
 * parent #1690) from inside the pipeline IR store.
 *
 * <p>Shared by the execute-time runtime ({@code PSPipelineRuntimeService}) and the save-time
 * sitemanage adaptor MAP-08 document-field validation (issue #8529) so both enforce identical
 * guards: the reference must resolve lexically under the store base, a symlink inside the store
 * must not escape it (real-path containment), the file must be a regular file, and its size is
 * capped at {@link #MAX_JSON_SCHEMA_FILE_BYTES}. Every failure is fail-closed via {@link
 * PSPipelineIrException}.
 */
public final class PSPipelineJsonSchemaRefLoader {

  /** Size cap for app-file-referenced JSON Schema contracts (#8405). */
  public static final int MAX_JSON_SCHEMA_FILE_BYTES = 256 * 1024;

  private PSPipelineJsonSchemaRefLoader() {}

  /**
   * Resolve {@code ref} under {@code base} and read it as UTF-8 schema text.
   *
   * @param base pipeline IR store base dir, or {@code null} when no file store is configured
   * @param ref store-relative schema reference (already shape-validated by callers at save time;
   *     still traversal-guarded here so execute-time reads stay fail-closed)
   * @return the referenced schema text
   * @throws PSPipelineIrException when the reference cannot be resolved safely
   */
  public static String load(Path base, String ref) throws PSPipelineIrException {
    if (base == null) {
      throw new PSPipelineIrException(
          "JSON Schema contract file "
              + ref
              + " cannot be resolved: no pipeline IR store is configured");
    }
    Path baseNormalized = base.toAbsolutePath().normalize();
    Path target;
    try {
      target = baseNormalized.resolve(ref.trim()).normalize();
    } catch (RuntimeException e) {
      // InvalidPathException (platform-specific characters) and friends: fail closed cleanly.
      throw new PSPipelineIrException(
          "JSON Schema contract file reference is not a valid path: " + ref, e);
    }
    if (!target.startsWith(baseNormalized)) {
      throw new PSPipelineIrException("JSON Schema contract file escapes the pipeline store: " + ref);
    }
    if (!Files.isRegularFile(target)) {
      throw new PSPipelineIrException("JSON Schema contract file not found: " + ref);
    }
    try {
      // Lexical containment is not enough: a symlink inside the store must not escape it.
      if (!target.toRealPath().startsWith(baseNormalized.toRealPath())) {
        throw new PSPipelineIrException(
            "JSON Schema contract file escapes the pipeline store: " + ref);
      }
    } catch (IOException e) {
      throw new PSPipelineIrException("Failed to resolve JSON Schema contract file: " + ref, e);
    }
    try {
      if (Files.size(target) > MAX_JSON_SCHEMA_FILE_BYTES) {
        throw new PSPipelineIrException(
            "JSON Schema contract file exceeds " + MAX_JSON_SCHEMA_FILE_BYTES + " bytes: " + ref);
      }
      return Files.readString(target, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new PSPipelineIrException("Failed to read JSON Schema contract file: " + ref, e);
    }
  }
}
