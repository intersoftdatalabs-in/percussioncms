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
package com.percussion.server;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mockStatic;

import com.percussion.services.notification.PSNotificationEvent;
import com.percussion.services.notification.PSNotificationEvent.EventType;
import java.io.File;
import java.io.IOException;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.MockedStatic;

/**
 * Adjudicated under #9372 (parent #4530, batch 3). The original TestFileLoadAndSave copied a
 * classpath-relative fixture into the live Rhythmyx root ({@code PSServer.getRxDir()}) and read a
 * relative {@code /com/percussion/server} path, which fails in a standalone Surefire run. The
 * restored test creates the properties file under a JUnit {@code @TempDir}, stubs {@code
 * PSServer.getRxDir()} to that directory, and verifies the load/run/save round trip.
 */
public class PSStartupProcessManagerTest {
  private static final String YES = "yes";
  private static final String NO = "no";
  private static final String TEST_PROP = "tested";

  @Test
  public void testProcess() {
    PSStartupProcessManager mgr = new PSStartupProcessManager();
    Properties props = new Properties();
    props.setProperty(TEST_PROP, NO);
    mgr.setStartupProperties(props);

    mgr.addStartupProcess(
        new IPSStartupProcess() {
          public void doStartupWork(Properties startupProps) throws Exception {
            if (NO.equals(startupProps.getProperty(TEST_PROP))) {
              startupProps.setProperty(TEST_PROP, YES);
            }
          }

          public void setStartupProcessManager(IPSStartupProcessManager mgr) {
            // noop
          }
        });

    mgr.runStartupProcesses(props);
    assertEquals(YES, props.getProperty(TEST_PROP));
  }

  @Test
  public void testFileLoadAndSave(@TempDir Path tempDir) throws Exception {
    Path propFile = tempDir.resolve("test.properties");
    Files.writeString(propFile, TEST_PROP + "=" + NO + "\n", StandardCharsets.UTF_8);

    try (MockedStatic<PSServer> server = mockStatic(PSServer.class)) {
      server.when(PSServer::getRxDir).thenReturn(tempDir.toFile());

      PSStartupProcessManager mgr = new PSStartupProcessManager();
      mgr.setPropFilePath("test.properties");
      mgr.addStartupProcess(
          new IPSStartupProcess() {
            public void doStartupWork(Properties startupProps) throws Exception {
              if (NO.equals(startupProps.getProperty(TEST_PROP))) {
                startupProps.setProperty(TEST_PROP, YES);
              }
            }

            public void setStartupProcessManager(IPSStartupProcessManager mgr) {
              // noop
            }
          });

      mgr.notifyEvent(new PSNotificationEvent(EventType.CORE_SERVER_INITIALIZED, null));

      validateProperty(propFile.toFile(), TEST_PROP, YES);
    }
  }

  protected void validateProperty(File tmpFile, String name, String value) throws IOException {
    Properties props = new Properties();
    try (Reader reader = Files.newBufferedReader(tmpFile.toPath(), StandardCharsets.UTF_8)) {
      props.load(reader);
    }
    assertTrue(tmpFile.exists(), "tmpFile does not exist");
    assertEquals(value, props.getProperty(name));
  }
}
