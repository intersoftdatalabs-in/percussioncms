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

package com.percussion.debug;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSLogger;
import com.percussion.design.objectstore.PSTraceInfo;
import com.percussion.utils.io.PathUtils;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;

/**
 * Unit tests for the PSDebugManager class.
 *
 * <p>Adjudicated under #9373 (parent #4530, batch 4). The original test loaded {@code
 * ObjectStore/sys_ActionPage.xml} relative to the legacy E2 working directory and wrote trace
 * files under the installed CMS root. The fixture is now loaded from the test classpath and the
 * Rx root is confined to a {@link TempDir}, so the test is hermetic.
 */
public class PSDebugManagerTest {

  @TempDir static Path tempDir;

  @BeforeAll
  public static void setupRxRoot() throws Exception {
    Files.createDirectories(tempDir);
    System.setProperty(PathUtils.DEPLOY_DIR_PROP, tempDir.toAbsolutePath().toString());
    PathUtils.clearRxDir();
  }

  @AfterAll
  public static void clearRxRoot() {
    System.clearProperty(PathUtils.DEPLOY_DIR_PROP);
    PathUtils.clearRxDir();
  }

  @Test
  public void testManager() throws Exception {
    // create an app to use from the classpath fixture
    PSApplication app;
    try (InputStream in =
        getClass().getResourceAsStream("/com/percussion/debug/sys_ActionPage.xml")) {
      assertNotNull(in, "sys_ActionPage.xml fixture must be on the test classpath");
      Document doc = PSXmlDocumentBuilder.createXmlDocument(in, false);
      app = new PSApplication(doc);
    }
    String appName = app.getName();

    // get instance of manager
    PSDebugManager mgr = PSDebugManager.getDebugManager();

    // get another instance and check that they are equal
    PSDebugManager otherMgr = PSDebugManager.getDebugManager();
    assertEquals(mgr, otherMgr);

    // create and register a debugloghandler
    PSLogger logger = new PSLogger();
    PSTraceInfo traceInfo = new PSTraceInfo();
    PSDebugLogHandler dh = new PSDebugLogHandler(logger, traceInfo, app);
    mgr.registerLogHandler(dh, appName);
    try {
      // get some stuff from it and verify it's correct
      PSDebugLogHandler otherDh = mgr.getLogHandler(appName);
      assertEquals(dh, otherDh);

      PSTraceFlag flag = new PSTraceFlag();
      mgr.setTraceOptionsFlag(appName, flag);
      PSTraceFlag otherFlag = mgr.getTraceOptionsFlag(appName);
      assertTrue(flag == otherFlag);

      // now test the trace file under the temp Rx root
      PSTraceWriter writer = mgr.getTraceWriter(app);
      writer.write(appName);
      writer.flush();
      writer.close();

      // get it again
      writer = mgr.getTraceWriter(app);
      writer.close();

      Path traceFile =
          tempDir.resolve(app.getRequestRoot()).resolve(PSDebugManager.getTraceFileName(appName));
      assertTrue(Files.isRegularFile(traceFile), "trace file should exist under the temp Rx root");
    } finally {
      mgr.unregisterLogHandler(appName);
    }
  }
}
