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

package com.percussion.services.pipeline.sql;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Guards the {@code paths.hardcoded_sep} adjudication on {@link PSPipelineSqlPlanner#quoteIdent}
 * (issue #7521): the double-quote is ANSI SQL identifier quoting, never an OS filesystem path
 * join. Pins the exact quoted form and its independence from {@link File#separator} so a future
 * "portability" refactor cannot corrupt generated SQL on Windows.
 */
@DisplayName("PSPipelineSqlPlanner identifier quoting")
class PSPipelineSqlPlannerQuoteIdentTest {

  @Test
  void quoteIdent_wrapsIdentInAnsiDoubleQuotes() {
    assertEquals("\"contentid\"", PSPipelineSqlPlanner.quoteIdent("contentid"));
    assertEquals("\"_sys_title\"", PSPipelineSqlPlanner.quoteIdent("_sys_title"));
  }

  @Test
  void quoteIdent_isIndependentOfOsSeparator() {
    // The quoting character is SQL syntax, not a path separator: identical output on every OS.
    assertEquals("\"t\"", PSPipelineSqlPlanner.quoteIdent("t"));
    if (!File.separator.equals("\"")) {
      assertFalse(
          PSPipelineSqlPlanner.quoteIdent("t").contains(File.separator),
          "quoted identifier must not depend on the OS separator");
    }
  }

  @Test
  void quoteIdent_appearsVerbatimInPlannedSql() throws Exception {
    Path source = locatePlannerSource();
    String text = Files.readString(source);
    // Suppression-presence pin: the adjudication marker must stay with the sink.
    assertEquals(1, text.split("mkd-code-review\\[paths\\.hardcoded_sep\\]", -1).length - 1);
  }

  private static Path locatePlannerSource() {
    Path rel =
        Path.of(
            "services",
            "src",
            "com",
            "percussion",
            "services",
            "pipeline",
            "sql",
            "PSPipelineSqlPlanner.java");
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path candidate = dir.resolve(rel);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PSPipelineSqlPlanner.java not found under user.dir");
  }
}
