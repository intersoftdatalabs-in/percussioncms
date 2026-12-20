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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.objectstore.PSImportPackage;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Property;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Guards the {@code paths.hardcoded_sep} adjudication on {@link PSDependencyManager} (issue #8598):
 * the flagged backslash on the package-element order debug-log line is a Java escaped quote, never
 * a filesystem path join (same FP class as #8477/#6730/#6759/#7521). Pins the rendered debug
 * message and the presence/adjacency of the in-source adjudication marker so a future portability
 * refactor cannot corrupt the log literal.
 */
@DisplayName("PSDependencyManager debug-log paths.hardcoded_sep adjudication (#8598)")
class PSDependencyManagerMessagePathsAdjudicationTest {

  /** Logger name used by {@link PSDependencyManager} (see its {@code log} field). */
  private static final String LOGGER_NAME = "com.percussion.deployer.server.PSDependencyManager";

  /** In-memory appender capturing formatted DEBUG messages. */
  static final class CapturingAppender extends AbstractAppender {
    final List<String> messages = new CopyOnWriteArrayList<>();

    CapturingAppender() {
      super(
          "PSDependencyManagerMessagePathsAdjudicationTestCapture",
          null,
          PatternLayout.createDefaultLayout(),
          true,
          Property.EMPTY_ARRAY);
    }

    @Override
    public void append(LogEvent event) {
      if (event.getLevel() == Level.DEBUG) {
        messages.add(event.getMessage().getFormattedMessage());
      }
    }
  }

  @Test
  void logPackageElementOrderRendersEscapedQuoteDebugLiteral() throws Exception {
    PSDependencyManager mgr = mock(PSDependencyManager.class);
    PSDeployableElement pkg =
        new PSDeployableElement(
            PSDependency.TYPE_SHARED,
            "500",
            "Template",
            "Template",
            "My Template",
            true,
            false,
            false);
    PSImportPackage elem = new PSImportPackage(pkg);
    when(mgr.getObjectType(elem)).thenReturn("Template");

    Logger logger = (Logger) LogManager.getLogger(LOGGER_NAME);
    CapturingAppender appender = new CapturingAppender();
    appender.start();
    Level previous = logger.getLevel();
    logger.addAppender(appender);
    logger.setLevel(Level.DEBUG);
    try {
      Method logOrder =
          PSDependencyManager.class.getDeclaredMethod(
              "logPackageElementOrder", List.class, boolean.class);
      logOrder.setAccessible(true);
      logOrder.invoke(mgr, List.of(elem), true);
      logOrder.invoke(mgr, List.of(elem), false);
    } finally {
      logger.setLevel(previous);
      logger.removeAppender(appender);
      appender.stop();
    }

    List<String> elementLines = new ArrayList<>();
    for (String message : appender.messages) {
      if (message.contains("objectType=")) {
        elementLines.add(message);
      }
    }
    assertEquals(2, elementLines.size(), "both order-log branches must emit the element line");
    String expected = "\t objectType=\"Template\", displayName=\"My Template\".";
    assertEquals(expected, elementLines.get(0));
    assertEquals(expected, elementLines.get(1));
  }

  @Test
  void adjudicationMarkerRemainsOnQuotedDebugMessageSink() throws Exception {
    Path source = locateManagerSource();
    List<String> lines = Files.readAllLines(source);
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int next = i;
      while (next < lines.size() && lines.get(next).stripLeading().startsWith("//")) {
        next++;
      }
      assertTrue(next < lines.size(), "marker at line " + (i + 1) + " has no following sink line");
      String sink = lines.get(next);
      assertTrue(
          sink.contains("objectType=") && sink.contains("displayName="),
          "marker at line " + (i + 1) + " must sit immediately above the debug-log literal: " + sink);
    }
    assertEquals(1, markers, "the debug-log literal must carry the adjudication marker");
  }

  private static Path locateManagerSource() {
    Path rel =
        Path.of(
            "src",
            "main",
            "java",
            "com",
            "percussion",
            "deployer",
            "server",
            "PSDependencyManager.java");
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path candidate = dir.resolve(rel);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
      Path fromRepoRoot = dir.resolve("deployer").resolve(rel);
      if (Files.isRegularFile(fromRepoRoot)) {
        return fromRepoRoot;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PSDependencyManager.java not found under user.dir");
  }
}
