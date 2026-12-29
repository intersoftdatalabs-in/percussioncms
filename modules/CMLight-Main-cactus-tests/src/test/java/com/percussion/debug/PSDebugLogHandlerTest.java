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

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mockStatic;

import com.percussion.design.objectstore.PSApplication;
import com.percussion.design.objectstore.PSLogger;
import com.percussion.design.objectstore.PSTraceInfo;
import com.percussion.log.PSLogHandler;
import com.percussion.server.PSServer;
import com.percussion.utils.io.PathUtils;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;
import org.w3c.dom.Document;

/**
 * Unit tests for the PSDebugLogHandler class.
 *
 * <p>Adjudicated under #9373 (parent #4530, batch 4). The original test loaded {@code
 * ObjectStore/sys_ActionPage.xml} relative to the legacy E2 working directory and relied on an
 * initialized server log handler. The fixture is now loaded from the test classpath, the Rx root
 * is confined to a {@link TempDir}, and the static server log handler is stubbed so the test is
 * hermetic.
 */
public class PSDebugLogHandlerTest {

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
  public void testHandler() throws Exception {
    /*
     * initialize DebugLogHandler with trace enabled,
     * and option basic request enabled
     */
    PSLogger logger = new PSLogger();

    // create an app to use from the classpath fixture
    PSApplication app;
    try (InputStream in =
        getClass().getResourceAsStream("/com/percussion/debug/sys_ActionPage.xml")) {
      assertNotNull(in, "sys_ActionPage.xml fixture must be on the test classpath");
      Document doc = PSXmlDocumentBuilder.createXmlDocument(in, false);
      app = new PSApplication(doc);
    }

    PSTraceInfo traceInfo = app.getTraceInfo();

    PSDebugLogHandler dh = new PSDebugLogHandler(logger, traceInfo, app);

    try (MockedStatic<PSServer> server = mockStatic(PSServer.class, CALLS_REAL_METHODS)) {
      server
          .when(PSServer::getLogHandler)
          .thenReturn(new PSLogHandler(new PSLogger()));

      /* add logHandler as listener to PSTraceInfo to be notified
       * of trace start/stop
       */
      traceInfo.addTraceStateListener(dh);

      traceInfo.setTraceEnabled(true);
      traceInfo.setTraceEnabled(PSTraceMessageFactory.BASIC_REQUEST_INFO_FLAG, true);

      // check that we get back what we gave it
      assertTrue(traceInfo == dh.getTraceInfo());
      assertTrue(
          traceInfo.isTraceEnabled(PSTraceMessageFactory.BASIC_REQUEST_INFO_FLAG)
              && dh.isTraceEnabled(PSTraceMessageFactory.BASIC_REQUEST_INFO_FLAG));

      // make sure the listener is firing when trace disabled or enabled
      boolean enabled = dh.isTraceEnabled(PSTraceMessageFactory.BASIC_REQUEST_INFO_FLAG);
      assertTrue(enabled);
      // this should cause the handler to set its internal enabled to false.
      traceInfo.setTraceEnabled(false);
      // this should come back false even though the option is enabled
      enabled = dh.isTraceEnabled(PSTraceMessageFactory.BASIC_REQUEST_INFO_FLAG);
      assertTrue(!enabled);

      // this should cause the handler to set its internal enabled to true.
      traceInfo.setTraceEnabled(true);
      // this should come back true now since the option is enabled
      assertTrue(dh.isTraceEnabled(PSTraceMessageFactory.BASIC_REQUEST_INFO_FLAG));

      // release the trace writer
      traceInfo.setTraceEnabled(false);
    }
  }
}
