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

package com.percussion.utils.io;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

public class PathUtilsTests {

  @TempDir public Path temporaryFolder;
  private String rxdeploydir;
  private String userDir;
  private String userHome;

  @BeforeEach
  public void setup() throws IOException {
    rxdeploydir = System.getProperty("rxdeploydir");
    userDir = System.getProperty("user.dir");
    userHome = System.getProperty("user.home");
  }

  @AfterEach
  public void teardown() {
    restoreProperty("rxdeploydir", rxdeploydir);
    restoreProperty("user.dir", userDir);
    restoreProperty("user.home", userHome);
    PathUtils.clearRxDir();
  }

  public PathUtilsTests() {}

  @Test
  public void testAutodetect() throws IOException {
    Path tempRoot = temporaryFolder.toAbsolutePath().normalize();
    Path fakeHome = tempRoot.resolve("home");
    Path userConfig = fakeHome.resolve(PathUtils.USER_FOLDER_CHECK_ITEM);
    Files.createDirectories(userConfig);
    Path rxconfig = tempRoot.resolve(PathUtils.ROOT_FOLDER_CHECK_ITEM);
    Files.createDirectories(rxconfig);
    Path dtsBase = tempRoot.resolve("Deployment").resolve("Server");
    Files.createDirectories(dtsBase);
    Path jettyBase = tempRoot.resolve("jetty").resolve("base");
    Files.createDirectories(jettyBase);

    // 1. Auto-detect .perc_config under the user home directory
    System.setProperty("rxdeploydir", "");
    System.setProperty("user.home", fakeHome.toString());
    System.setProperty("user.dir", fakeHome.toString());
    PathUtils.clearRxDir();

    assertEquals(
        userConfig.toAbsolutePath().normalize().toString(),
        PathUtils.getRxDir(null).getAbsolutePath());

    // 2. Explicit rxconfig start directory resolves to its parent (the install root)
    PathUtils.clearRxDir();
    assertEquals(
        tempRoot.toString(),
        Paths.get(PathUtils.getRxDir(rxconfig.toString()).getAbsolutePath())
            .toAbsolutePath()
            .normalize()
            .toString());

    // 3. DTS layout: Deployment/Server nested under the install root containing rxconfig
    System.setProperty("rxdeploydir", "");
    System.setProperty("user.dir", dtsBase.toString());
    PathUtils.clearRxDir();

    assertEquals(
        tempRoot.toString(),
        Paths.get(PathUtils.getRxDir(dtsBase.toString()).getAbsolutePath())
            .toAbsolutePath()
            .normalize()
            .toString());

    // 4. Jetty layout: jetty/base nested under the install root containing rxconfig
    System.setProperty("user.dir", jettyBase.toString());
    PathUtils.clearRxDir();

    assertEquals(
        tempRoot.toString(),
        Paths.get(PathUtils.getRxDir(jettyBase.toString()).getAbsolutePath())
            .toAbsolutePath()
            .normalize()
            .toString());
  }

  private static void restoreProperty(String key, String value) {
    if (value != null) {
      System.setProperty(key, value);
    } else {
      System.clearProperty(key);
    }
  }
}
