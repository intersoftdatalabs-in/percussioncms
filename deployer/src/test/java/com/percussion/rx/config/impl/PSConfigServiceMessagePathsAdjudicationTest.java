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
package com.percussion.rx.config.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rx.config.IPSConfigService.ConfigTypes;
import com.percussion.utils.io.PathUtils;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Property;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Guards the {@code paths.hardcoded_sep} adjudication on {@link PSConfigService} (issue #8477):
 * the flagged backslashes on the validation-message and read-failure log-message lines are Java
 * escaped quotes, never filesystem path joins (same FP class as #6730/#6759/#7521). Pins the
 * rendered warning message and the presence of both in-source adjudication markers so a future
 * "portability" refactor cannot corrupt the messages.
 */
@DisplayName("PSConfigService quoted-message paths.hardcoded_sep adjudication (#8477)")
class PSConfigServiceMessagePathsAdjudicationTest {

  @TempDir Path tmp;

  /** Logger name used by {@link PSConfigService} (see its {@code ms_logger} field). */
  private static final String LOGGER_NAME = "PSConfigService";

  @AfterEach
  void clearThreadRxDir() {
    PathUtils.unsetThreadOnlyRxDir(tmp.toFile());
  }

  /** In-memory appender capturing formatted WARN messages. */
  static final class CapturingAppender extends AbstractAppender {
    final List<String> warnings = new CopyOnWriteArrayList<>();

    CapturingAppender() {
      super(
          "PSConfigServiceMessagePathsAdjudicationTestCapture",
          null,
          PatternLayout.createDefaultLayout(),
          true,
          Property.EMPTY_ARRAY);
    }

    @Override
    public void append(LogEvent event) {
      if (event.getLevel() == Level.WARN) {
        warnings.add(event.getMessage().getFormattedMessage());
      }
    }
  }

  @Test
  void readFailureWarningUsesQuotedLogLiteralNotPathSeparator() throws Exception {
    PathUtils.setThreadOnlyRxDir(tmp.toFile());
    // A directory where the config file is expected exists() true but cannot be read as a file,
    // exercising the IOException warning branch.
    Path dirAsConfig =
        tmp.resolve("rxconfig")
            .resolve("Packages")
            .resolve("LocalConfigs")
            .resolve("Pkg_localConfig.xml");
    Files.createDirectories(dirAsConfig);
    PSConfigService svc = new PSConfigService();

    Logger logger = (Logger) LogManager.getLogger(LOGGER_NAME);
    CapturingAppender appender = new CapturingAppender();
    appender.start();
    Level previous = logger.getLevel();
    logger.addAppender(appender);
    logger.setLevel(Level.DEBUG);
    String content;
    try {
      Method getConfigContent =
          PSConfigService.class.getDeclaredMethod(
              "getConfigContent", ConfigTypes.class, String.class);
      getConfigContent.setAccessible(true);
      content = (String) getConfigContent.invoke(svc, ConfigTypes.LOCAL_CONFIG, "Pkg");
    } finally {
      logger.setLevel(previous);
      logger.removeAppender(appender);
      appender.stop();
    }

    assertEquals("", content, "unreadable config must return empty content");
    assertEquals(1, appender.warnings.size(), "expected one read-failure warning");
    String warning = appender.warnings.get(0);
    assertTrue(
        warning.startsWith("Failed to read the configuration file \""),
        "warning must keep the quoted filename literal, got: " + warning);
    assertTrue(
        warning.endsWith("\" for package (Pkg)"),
        "warning must keep the quoted log literal suffix, got: " + warning);
  }

  @Test
  void adjudicationMarkersRemainOnBothQuotedMessageSinks() throws Exception {
    Path source = locateServiceSource();
    List<String> lines = Files.readAllLines(source);
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int end = Math.min(i + 3, lines.size());
      String window = String.join("\n", lines.subList(i, end));
      boolean guardsQuotedMessage =
          window.contains("validation failed.") || window.contains("\" for package ({0})");
      assertTrue(
          guardsQuotedMessage,
          "marker at line " + (i + 1) + " is not adjacent to a quoted-message sink: " + window);
    }
    assertEquals(2, markers, "both quoted-message sinks must carry the adjudication marker");
  }

  private static Path locateServiceSource() {
    Path rel =
        Path.of(
            "src",
            "main",
            "java",
            "com",
            "percussion",
            "rx",
            "config",
            "impl",
            "PSConfigService.java");
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path candidate = dir.resolve(rel);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PSConfigService.java not found under user.dir");
  }
}
