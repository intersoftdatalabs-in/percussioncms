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
package com.percussion.share.dao;

import static com.percussion.share.dao.PSFolderPathUtils.concatPath;
import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Pins the CMS repository logical-path join semantics that {@code FolderAdaptor} relies on
 * (issue #8153): CMS paths always join with {@code "/"} regardless of OS, and duplicate
 * separators at the joint are collapsed.
 */
@Tag("UnitTest")
class PSFolderPathUtilsTest {

  @Test
  void concatPathJoinsLogicalSegmentsWithSingleSlash() {
    assertEquals("//Sites/site/path/leaf", concatPath("//Sites/site/path", "leaf"));
  }

  @Test
  void concatPathCollapsesDuplicateSeparatorAtJoint() {
    assertEquals("//Sites/site/path/leaf", concatPath("//Sites/site/path/", "leaf"));
    assertEquals("//Sites/site/path/leaf", concatPath("//Sites/site/path", "/leaf"));
  }

  @Test
  void concatPathPreservesFinderRootPrefix() {
    assertEquals("//Sites/site/leaf", concatPath("//Sites/site", "leaf"));
  }
}
