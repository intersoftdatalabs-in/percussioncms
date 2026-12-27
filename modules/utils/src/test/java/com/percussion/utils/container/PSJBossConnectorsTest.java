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

package com.percussion.utils.container;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

public class PSJBossConnectorsTest {

  @TempDir public Path tempFolder;

  File root;

  @BeforeEach
  public void setup() throws IOException {
    root = tempFolder.toFile();
    Path deployDir = tempFolder.resolve("AppServer/server/rx/deploy/jboss-web.deployer");
    if (!Files.exists(deployDir)) {
      Files.createDirectories(deployDir);

      try (InputStream serverXml =
          getClass()
              .getResourceAsStream(
                  "/com/percussion/utils/container/AppServer/server/rx/deploy/jboss-web.deployer/server.xml")) {
        assertNotNull(serverXml, "missing server.xml test resource");
        Files.copy(serverXml, deployDir.resolve("server.xml"));
      }
    }
  }

  @Test
  public void load() throws IOException {

    PSJBossConnectors c = new PSJBossConnectors(root);
    c.load();
    assertNotNull(c.getConnectors());
  }

  @Test
  public void save() throws IOException {

    PSJBossConnectors c = new PSJBossConnectors(root);
    c.load();
    int loadedCount = c.getConnectors().size();
    assertTrue(loadedCount > 0, "expected connectors loaded from server.xml");

    c.save();

    Path serverXml =
        tempFolder.resolve("AppServer/server/rx/deploy/jboss-web.deployer/server.xml");
    assertTrue(Files.exists(serverXml), "save() must write server.xml");
    assertTrue(Files.size(serverXml) > 0, "saved server.xml must not be empty");

    // reload the saved file to prove the round-trip is valid XML with connectors intact
    PSJBossConnectors reloaded = new PSJBossConnectors(root);
    reloaded.load();
    assertEquals(loadedCount, reloaded.getConnectors().size());
  }
}
