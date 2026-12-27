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

import static com.percussion.utils.io.PathUtils.DEPLOY_DIR_PROP;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.container.config.model.impl.BaseContainerUtils;
import com.percussion.utils.io.PathUtils;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

public class PSContainerUtilsFactoryTest {
  @TempDir Path tempDir;

  private String rxdeploydir;

  @BeforeEach
  public void setup() {
    rxdeploydir = System.getProperty("rxdeploydir");
    System.setProperty("rxdeploydir", tempDir.toAbsolutePath().toString());
    PathUtils.clearRxDir();
  }

  @AfterEach
  public void teardown() {
    // Restore the deploy dir property to its pre-test state (clear when it was unset)
    if (rxdeploydir != null) {
      System.setProperty("rxdeploydir", rxdeploydir);
    } else {
      System.clearProperty("rxdeploydir");
    }
    PathUtils.clearRxDir();
  }

  @Test
  public void getInstance() throws IOException {
    Path root = tempDir;
    Path etcDir = root.resolve("jetty").resolve("base").resolve("etc");
    Files.createDirectories(etcDir);

    try (InputStream srcInstallProps = openResource("installation.properties");
        InputStream srcLoginConf = openResource("login.conf");
        InputStream srcPercDsXML = openResource("perc-ds.xml");
        InputStream srcPercDsProperties = openResource("perc-ds-derby.properties")) {
      Files.copy(srcInstallProps, etcDir.resolve("installation.properties"));
      Files.copy(srcLoginConf, etcDir.resolve("login.conf"));
      Files.copy(srcPercDsXML, etcDir.resolve("perc-ds.xml"));
      Files.copy(srcPercDsProperties, etcDir.resolve("perc-ds.properties"));
    }

    System.setProperty(DEPLOY_DIR_PROP, root.toAbsolutePath().toString());
    PathUtils.clearRxDir();
    BaseContainerUtils instance = PSContainerUtilsFactory.getInstance();

    assertNotNull(instance, "container configuration instance should be returned");

    DefaultConfigurationContextImpl config =
        PSContainerUtilsFactory.getConfigurationContextInstance();
    config.load();
    assertNotNull(config.getConfig(), "loaded configuration context must expose its config");

    DefaultConfigurationContextImpl config2 =
        PSContainerUtilsFactory.getConfigurationContextInstance(root.toAbsolutePath());

    config2.copyFrom(config);
    config2.save();

    assertNotNull(config2.getConfig());
    assertTrue(
        Files.exists(etcDir.resolve("installation.properties")),
        "saving the configuration context must preserve the copied installation properties");
  }

  private static InputStream openResource(String fileName) {
    InputStream in =
        PSContainerUtilsFactoryTest.class.getResourceAsStream(
            "/com/percussion/utils/container/jetty/base/etc/" + fileName);
    assertNotNull(in, "missing test resource: " + fileName);
    return in;
  }
}
