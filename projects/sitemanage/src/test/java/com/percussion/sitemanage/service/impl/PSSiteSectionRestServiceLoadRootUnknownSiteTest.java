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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.share.service.exception.PSParametersValidationException;
import com.percussion.sitemanage.data.PSSiteSection;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import java.util.ArrayList;
import java.util.List;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.LoggerContext;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.config.Configuration;
import org.apache.logging.log4j.core.config.LoggerConfig;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * GET /section/root/{site} unknown-site handling (#8863): a missing site is an expected client
 * outcome, so {@code loadRoot} keeps its existing 400 validation rejection but must not log the
 * not-found outcome at ERROR (the parameters-validation mapper already logs at debug). This
 * mirrors the {@code loadTree} cleanup in #8857 without changing the status contract.
 */
class PSSiteSectionRestServiceLoadRootUnknownSiteTest {

  @Mock private PSSiteSectionService siteSectionService;

  private PSSiteSectionRestService rest;
  private CapturingAppender logAppender;
  private LoggerConfig loggerConfig;
  private Configuration loggerConfiguration;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    rest = new PSSiteSectionRestService(siteSectionService);

    LoggerContext context = (LoggerContext) LogManager.getContext(false);
    loggerConfiguration = context.getConfiguration();
    loggerConfig = loggerConfiguration.getLoggerConfig(LogManager.ROOT_LOGGER_NAME);
    logAppender = new CapturingAppender("PSSiteSectionRestServiceLoadRootUnknownSiteTest-list");
    logAppender.start();
    loggerConfiguration.addAppender(logAppender);
    loggerConfig.addAppender(logAppender, Level.DEBUG, (org.apache.logging.log4j.core.Filter) null);
    context.updateLoggers();
  }

  @AfterEach
  void tearDown() {
    if (loggerConfig != null && logAppender != null) {
      loggerConfig.removeAppender(logAppender.getName());
      LoggerContext context = (LoggerContext) LogManager.getContext(false);
      if (loggerConfiguration != null) {
        loggerConfiguration.getRootLogger().removeAppender(logAppender.getName());
      }
      context.updateLoggers();
      logAppender.stop();
      logAppender.clear();
    }
  }

  @Test
  void unknownSiteKeepsValidationRejectionWithoutErrorLog() throws Exception {
    when(siteSectionService.loadRoot("NoSuchSite"))
        .thenThrow(new PSNotFoundException("NoSuchSite", PSTypeEnum.SITE));

    var ex =
        assertThrows(PSParametersValidationException.class, () -> rest.loadRoot("NoSuchSite"));

    assertNotNull(ex.getValidationErrors(), "unknown site must keep the validation rejection");
    assertTrue(ex.getValidationErrors().hasErrors(), "validation errors must be present");
    // Targeted like PSSiteTemplateServiceUnknownSiteTest: unrelated ERROR noise from other
    // loggers (e.g. TMX bundle init while formatting the exception) is not this fix's concern.
    assertFalse(
        logAppender.getEvents().stream()
            .anyMatch(
                event ->
                    event.getLevel() == Level.ERROR
                        && (event.getLoggerName().endsWith("PSSiteSectionRestService")
                            || event
                                .getMessage()
                                .getFormattedMessage()
                                .contains("does not exist"))),
        "unknown site must not be logged at ERROR by PSSiteSectionRestService (#8863)");
  }

  @Test
  void knownSitePassesThrough() throws Exception {
    PSSiteSection root = mock(PSSiteSection.class);
    when(siteSectionService.loadRoot("Demo")).thenReturn(root);

    assertSame(root, rest.loadRoot("Demo"));
    assertFalse(
        logAppender.getEvents().stream()
            .anyMatch(
                event ->
                    event.getLevel() == Level.ERROR
                        && event.getLoggerName().endsWith("PSSiteSectionRestService")),
        "known site must not log at ERROR from PSSiteSectionRestService");
  }

  @Test
  void unrelatedSectionErrorIsRethrownUnchanged() throws Exception {
    when(siteSectionService.loadRoot("Demo"))
        .thenThrow(new IPSSiteSectionService.PSSiteSectionException("database unavailable"));

    assertThrows(
        IPSSiteSectionService.PSSiteSectionException.class, () -> rest.loadRoot("Demo"));
  }

  /**
   * Minimal log4j2 appender capturing events in memory (sitemanage has no log4j-core-test
   * dependency; same pattern as PSSiteTemplateServiceUnknownSiteTest).
   */
  static final class CapturingAppender extends AbstractAppender {
    private final List<LogEvent> events = new ArrayList<>();

    CapturingAppender(String name) {
      super(name, null, null, true);
    }

    @Override
    public void append(LogEvent event) {
      synchronized (events) {
        events.add(event.toImmutable());
      }
    }

    List<LogEvent> getEvents() {
      synchronized (events) {
        return new ArrayList<>(events);
      }
    }

    void clear() {
      synchronized (events) {
        events.clear();
      }
    }
  }
}
