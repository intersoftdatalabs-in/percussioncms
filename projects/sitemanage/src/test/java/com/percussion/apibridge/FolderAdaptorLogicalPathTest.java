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

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Pins the CMS repository logical-path join semantics used by {@code FolderAdaptor} (issue #8153):
 * segments always join with {@code "/"} regardless of OS, duplicate separators at the joint
 * collapse, and a blank parent (top-level site folders carry an empty path) yields the child
 * instead of throwing.
 */
@Tag("UnitTest")
class FolderAdaptorLogicalPathTest {

  @Test
  void joinLogicalPathShapes() {
    assertEquals(
        "//Sites/site/path/leaf", FolderAdaptor.joinLogicalPath("//Sites/site/path", "leaf"));
    assertEquals(
        "//Sites/site/path/leaf", FolderAdaptor.joinLogicalPath("//Sites/site/path/", "leaf"));
    assertEquals(
        "//Folders/$System$/Assets/dst/item",
        FolderAdaptor.joinLogicalPath("//Folders/$System$/Assets/dst", "item"));
    // Blank parent (top-level folder): child as-is, no throw, no leading slash.
    assertEquals("sectionA", FolderAdaptor.joinLogicalPath("", "sectionA"));
    assertEquals("sectionA", FolderAdaptor.joinLogicalPath(null, "sectionA"));
    // Blank child: parent untouched.
    assertEquals("//Sites/site", FolderAdaptor.joinLogicalPath("//Sites/site", ""));
  }
}
