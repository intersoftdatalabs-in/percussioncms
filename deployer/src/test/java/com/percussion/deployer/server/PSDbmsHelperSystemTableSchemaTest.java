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

package com.percussion.deployer.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.percussion.server.PSServer;
import java.io.File;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral coverage for portable system table schema path resolution in {@link
 * PSDbmsHelper#getSystemTableSchemaFile(File)} (issue #8039).
 */
class PSDbmsHelperSystemTableSchemaTest {

  @Test
  void resolvesSystemTableSchemaFileUnderRxDir(@TempDir Path tempDir) {
    File resolved = PSDbmsHelper.getSystemTableSchemaFile(tempDir.toFile());
    Path expected = tempDir.resolve(PSServer.SERVER_DIR).resolve("sys_cmsTableDef.xml");

    assertEquals(expected.normalize().toAbsolutePath(), resolved.toPath().normalize().toAbsolutePath());
  }

  @Test
  void rejectsNullRxDir() {
    assertThrows(IllegalArgumentException.class, () -> PSDbmsHelper.getSystemTableSchemaFile(null));
  }
}
