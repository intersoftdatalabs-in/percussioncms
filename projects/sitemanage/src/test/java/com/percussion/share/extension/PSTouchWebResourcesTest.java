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
package com.percussion.share.extension;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.percussion.server.IPSStartupProcessManager;
import com.percussion.utils.io.PathUtils;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Behavioral tests for the web-resources touch startup process (restored #9326 from a disabled
 * placeholder; the disabled test previously pointed at the removed {@code PSTouchWebResources}
 * name, the live production class is {@link PSTouchFiles}): property gating, recursive touch,
 * missing-directory tolerance and startup manager registration using a thread-scoped temp rx dir.
 */
class PSTouchWebResourcesTest {

  @TempDir Path tempDir;

  private File rxDir;

  @BeforeEach
  void setUp() throws Exception {
    rxDir = tempDir.resolve("rx").toFile();
    Files.createDirectories(rxDir.toPath());
    PathUtils.setThreadOnlyRxDir(rxDir);
  }

  @AfterEach
  void tearDown() throws Exception {
    PathUtils.unsetThreadOnlyRxDir(rxDir);
  }

  private static Properties flag(String value) {
    var props = new Properties();
    props.setProperty(PSTouchFiles.getPropName(), value);
    return props;
  }

  private Path writeOldFile(Path path, long timestamp) throws Exception {
    Files.createDirectories(path.getParent());
    Files.writeString(path, "content");
    File file = path.toFile();
    file.setLastModified(timestamp);
    return path;
  }

  @Test
  void getPropNameUsesSimpleClassName() throws Exception {
    assertEquals("PSTouchFiles", PSTouchFiles.getPropName());
  }

  @Test
  void doStartupWorkTouchesConfiguredDirectoriesAndResetsFlag() throws Exception {
    long old = System.currentTimeMillis() - 120_000L;
    Path first =
        writeOldFile(rxDir.toPath().resolve("web_resources").resolve("sub0").resolve("a.txt"), old);
    Path second =
        writeOldFile(rxDir.toPath().resolve("web_resources").resolve("sub1").resolve("b.txt"), old);
    long firstBefore = first.toFile().lastModified();
    long secondBefore = second.toFile().lastModified();

    var touch = new PSTouchFiles();
    touch.setRootDir("web_resources");
    touch.setDirNames("sub0,sub1");
    Properties props = flag("true");

    touch.doStartupWork(props);

    assertEquals("false", props.getProperty(PSTouchFiles.getPropName()));
    assertTrue(first.toFile().lastModified() > firstBefore);
    assertTrue(second.toFile().lastModified() > secondBefore);
  }

  @Test
  void doStartupWorkDoesNothingWhenDisabled() throws Exception {
    long old = System.currentTimeMillis() - 120_000L;
    Path file =
        writeOldFile(
            rxDir.toPath().resolve("web_resources").resolve("sub0").resolve("a.txt"), old);
    long before = file.toFile().lastModified();

    var touch = new PSTouchFiles();
    touch.setRootDir("web_resources");
    touch.setDirNames("sub0");
    Properties props = flag("false");

    touch.doStartupWork(props);

    assertEquals("false", props.getProperty(PSTouchFiles.getPropName()));
    assertEquals(before, file.toFile().lastModified());
  }

  @Test
  void doStartupWorkWithEmptyDirNamesResetsFlag() throws Exception {
    var touch = new PSTouchFiles();
    Properties props = flag("true");

    touch.doStartupWork(props);

    assertEquals("false", props.getProperty(PSTouchFiles.getPropName()));
  }

  @Test
  void doStartupWorkWithMissingDirectoryIsToleratedAndResetsFlag() throws Exception {
    var touch = new PSTouchFiles();
    touch.setRootDir("web_resources");
    touch.setDirNames("does-not-exist");
    Properties props = flag("true");

    touch.doStartupWork(props);

    assertEquals("false", props.getProperty(PSTouchFiles.getPropName()));
  }

  @Test
  void setStartupProcessManagerRegistersThisProcess() throws Exception {
    var touch = new PSTouchFiles();
    IPSStartupProcessManager manager = mock(IPSStartupProcessManager.class);

    touch.setStartupProcessManager(manager);

    verify(manager).addStartupProcess(touch);
  }
}
