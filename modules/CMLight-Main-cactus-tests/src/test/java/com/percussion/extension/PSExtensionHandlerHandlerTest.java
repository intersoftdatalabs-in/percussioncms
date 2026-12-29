/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package com.percussion.extension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.io.TempDir;

/**
 * Unit tests for the PSExtensionHandlerHandler class.
 *
 * <p>Adjudicated under #9373 (parent #4530, batch 4). The original test copied the current working
 * directory into {@code temp/JUnitTest/...} and asserted only that something was copied. It now
 * builds a small source tree under a {@link TempDir} and verifies copy/no-overwrite/overwrite
 * counts and file contents hermetically.
 */
@Tag("UnitTest")
public class PSExtensionHandlerHandlerTest {

  public PSExtensionHandlerHandlerTest() {}

  @Test
  public void testRecursiveCopy(@TempDir Path tempDir) throws Exception {
    Path source = Files.createDirectories(tempDir.resolve("source"));
    Path nested = Files.createDirectories(source.resolve("nested"));
    Files.writeString(source.resolve("a.txt"), "alpha");
    Files.writeString(source.resolve("b.txt"), "beta");
    Files.writeString(nested.resolve("c.txt"), "gamma");

    Path dest = Files.createDirectories(tempDir.resolve("dest"));

    int numCopied = PSExtensionHandlerHandler.recursiveCopy(source.toFile(), dest.toFile(), false);
    assertEquals(3, numCopied);
    assertTrue(numCopied > 0);
    assertTrue(Files.isRegularFile(dest.resolve("nested").resolve("c.txt")));
    assertEquals("alpha", Files.readString(dest.resolve("a.txt")));

    int numCopied2 = PSExtensionHandlerHandler.recursiveCopy(source.toFile(), dest.toFile(), false);
    assertEquals(numCopied2, 0);

    // Change one source file, then verify overwrite recopies everything with new content.
    Files.writeString(source.resolve("a.txt"), "updated");
    int numCopied3 = PSExtensionHandlerHandler.recursiveCopy(source.toFile(), dest.toFile(), true);
    assertEquals(numCopied, numCopied3);
    assertEquals("updated", Files.readString(dest.resolve("a.txt")));
  }
}
