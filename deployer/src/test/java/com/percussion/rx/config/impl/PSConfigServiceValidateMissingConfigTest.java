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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.rx.config.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rx.config.PSConfigValidation;
import com.percussion.utils.io.PathUtils;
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
 * Regression tests for #8470: validating a package that ships no configuration files (the common
 * case — e.g. {@code perc.Baseline} on a fresh install has no {@code DefaultConfigs} directory at
 * all) must be a quiet no-op. Previously {@link PSConfigService#validateConfig(String)} opened the
 * default/local files before its existence check, so the missing-file {@code IOException} was
 * logged at ERROR on every Admin Package Manager Verify interaction, failing the clean-server-log
 * gate even though validation correctly returned no errors.
 */
@DisplayName("PSConfigService.validateConfiguartion with missing config files (#8470)")
class PSConfigServiceValidateMissingConfigTest {

  @TempDir Path tmp;

  /** Logger name used by {@link PSConfigService} (see its {@code ms_logger} field). */
  private static final String LOGGER_NAME = "PSConfigService";

  @AfterEach
  void clearThreadRxDir() {
    PathUtils.unsetThreadOnlyRxDir(tmp.toFile());
  }

  /** In-memory appender capturing formatted messages per level for log-gating assertions. */
  static final class CapturingAppender extends AbstractAppender {
    final List<String> errors = new CopyOnWriteArrayList<>();

    CapturingAppender() {
      super(
          "PSConfigServiceValidateMissingConfigTestCapture",
          null,
          PatternLayout.createDefaultLayout(),
          true,
          Property.EMPTY_ARRAY);
    }

    @Override
    public void append(LogEvent event) {
      if (event.getLevel() == Level.ERROR) {
        errors.add(event.getMessage().getFormattedMessage());
      }
    }
  }

  private interface ThrowingRunnable {
    void run() throws Exception;
  }

  private static CapturingAppender captureConfigServiceLogs(ThrowingRunnable body) throws Exception {
    Logger logger = (Logger) LogManager.getLogger(LOGGER_NAME);
    CapturingAppender appender = new CapturingAppender();
    appender.start();
    Level previous = logger.getLevel();
    logger.addAppender(appender);
    logger.setLevel(Level.DEBUG);
    try {
      body.run();
    } finally {
      logger.setLevel(previous);
      logger.removeAppender(appender);
      appender.stop();
    }
    return appender;
  }

  private Path configFile(String subDir, String fileName) {
    return tmp.resolve("rxconfig").resolve("Packages").resolve(subDir).resolve(fileName);
  }

  @Test
  void validateWithNoConfigFilesAtAllReturnsEmptyAndLogsNoError() throws Exception {
    PathUtils.setThreadOnlyRxDir(tmp.toFile());
    PSConfigService svc = new PSConfigService();

    List<List<PSConfigValidation>> results = new CopyOnWriteArrayList<>();
    CapturingAppender appender =
        captureConfigServiceLogs(() -> results.add(svc.validateConfiguartion("perc.Baseline")));

    assertEquals(1, results.size());
    assertTrue(results.get(0).isEmpty(), "missing config files must validate as no errors");
    assertTrue(
        appender.errors.isEmpty(),
        "validating a package with no config files must not log ERROR, got: " + appender.errors);
  }

  @Test
  void validateWithOnlyLocalConfigReturnsEmptyAndLogsNoError() throws Exception {
    PathUtils.setThreadOnlyRxDir(tmp.toFile());
    Path local = configFile("LocalConfigs", "perc.Baseline_localConfig.xml");
    Files.createDirectories(local.getParent());
    Files.writeString(local, "<SolutionConfig name=\"perc.Baseline\"/>");
    PSConfigService svc = new PSConfigService();

    List<List<PSConfigValidation>> results = new CopyOnWriteArrayList<>();
    CapturingAppender appender =
        captureConfigServiceLogs(() -> results.add(svc.validateConfiguartion("perc.Baseline")));

    assertEquals(1, results.size());
    assertTrue(results.get(0).isEmpty(), "missing default/config-def files must validate as no errors");
    assertTrue(
        appender.errors.isEmpty(),
        "validating with only a local config must not log ERROR, got: " + appender.errors);
  }

  @Test
  void validateWithOnlyDefaultConfigReturnsEmptyAndLogsNoError() throws Exception {
    PathUtils.setThreadOnlyRxDir(tmp.toFile());
    Path defaults = configFile("DefaultConfigs", "perc.Baseline_defaultConfig.xml");
    Files.createDirectories(defaults.getParent());
    Files.writeString(defaults, "<SolutionConfig name=\"perc.Baseline\"/>");
    PSConfigService svc = new PSConfigService();

    List<List<PSConfigValidation>> results = new CopyOnWriteArrayList<>();
    CapturingAppender appender =
        captureConfigServiceLogs(() -> results.add(svc.validateConfiguartion("perc.Baseline")));

    assertEquals(1, results.size());
    assertTrue(results.get(0).isEmpty(), "missing local/config-def files must validate as no errors");
    assertTrue(
        appender.errors.isEmpty(),
        "validating with only a default config must not log ERROR, got: " + appender.errors);
  }
}
