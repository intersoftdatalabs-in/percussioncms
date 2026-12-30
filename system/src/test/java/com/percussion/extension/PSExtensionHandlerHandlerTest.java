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
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Unit tests for the PSExtensionHandlerHandler class. */
@Tag("UnitTest")
public class PSExtensionHandlerHandlerTest {
  @TempDir Path temp;

  public PSExtensionHandlerHandlerTest() {}

  @Test
  public void testRecursiveCopy() throws Exception {
    Path source = temp.resolve("source");
    Path nested = source.resolve("nested");
    Path emptyDir = source.resolve("empty");
    Files.createDirectories(nested);
    Files.createDirectories(emptyDir);
    Files.writeString(source.resolve("a.txt"), "alpha");
    Files.writeString(nested.resolve("b.txt"), "beta");

    Path dest = temp.resolve("dest");
    Files.createDirectories(dest);

    int numCopied =
        PSExtensionHandlerHandler.recursiveCopy(source.toFile(), dest.toFile(), false);
    assertEquals(2, numCopied, "first copy should copy both files");
    assertEquals("alpha", Files.readString(dest.resolve("a.txt")));
    assertEquals("beta", Files.readString(dest.resolve("nested").resolve("b.txt")));
    assertTrue(Files.isDirectory(dest.resolve("empty")), "empty source dir should be created");

    int numCopied2 =
        PSExtensionHandlerHandler.recursiveCopy(source.toFile(), dest.toFile(), false);
    assertEquals(0, numCopied2, "second non-overwrite copy should copy nothing");

    Files.writeString(source.resolve("a.txt"), "changed");
    int numCopied3 =
        PSExtensionHandlerHandler.recursiveCopy(source.toFile(), dest.toFile(), true);
    assertEquals(2, numCopied3, "overwrite copy should recopy both files");
    assertEquals("changed", Files.readString(dest.resolve("a.txt")));
  }
}
