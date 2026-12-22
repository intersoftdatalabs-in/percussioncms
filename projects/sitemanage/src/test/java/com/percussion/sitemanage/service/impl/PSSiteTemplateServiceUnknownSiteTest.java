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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.service.IPSSiteSectionMetaDataService;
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

/**
 * Unknown-site template lookup must stay quiet (#8857): {@code
 * GET /sitemanage/sitetemplates/templates/{site}} documents that the site id need not be a valid
 * existing site, so a missing site returns an empty list without an ERROR log line. Genuine load
 * failures keep the ERROR.
 */
class PSSiteTemplateServiceUnknownSiteTest {

  private IPSiteDao siteDao;
  private PSSiteTemplateService service;
  private CapturingAppender logAppender;
  private LoggerConfig loggerConfig;
  private Configuration loggerConfiguration;

  @BeforeEach
  void setUp() {
    siteDao = mock(IPSiteDao.class);
    service =
        new PSSiteTemplateService(
            siteDao,
            mock(IPSSiteSectionMetaDataService.class),
            mock(IPSTemplateService.class),
            mock(IPSAsyncJobService.class),
            mock(IPSPageService.class),
            mock(IPSAssetService.class),
            mock(IPSItemWorkflowService.class),
            mock(IPSWidgetAssetRelationshipService.class),
            mock(IPSPageTemplateService.class),
            mock(IPSSiteManager.class),
            mock(IPSFolderHelper.class));

    LoggerContext context = (LoggerContext) LogManager.getContext(false);
    loggerConfiguration = context.getConfiguration();
    loggerConfig = loggerConfiguration.getLoggerConfig(LogManager.ROOT_LOGGER_NAME);
    logAppender = new CapturingAppender("PSSiteTemplateServiceUnknownSiteTest-list");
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
  void unknownSiteDaoReturnsNullYieldsEmptyWithoutErrorLog() throws Exception {
    // Production shape (#8864): the not-found path no longer poisons the transaction, so
    // PSSiteDao.find resolves the missing site to null instead of throwing.
    when(siteDao.find("Help")).thenReturn(null);

    var result = service.findTemplatesBySite("Help");

    assertNotNull(result);
    assertTrue(result.isEmpty(), "unknown site must yield an empty template list");
    assertFalse(
        logAppender.getEvents().stream()
            .anyMatch(
                event ->
                    event.getLevel() == Level.ERROR
                        && event
                            .getMessage()
                            .getFormattedMessage()
                            .contains("Failed to load site")),
        "unknown site must not log 'Failed to load site' at ERROR");
  }

  @Test
  void unknownSiteNotFoundExceptionYieldsEmptyWithoutErrorLog() throws Exception {
    when(siteDao.find("Help")).thenThrow(new PSNotFoundException("Help", PSTypeEnum.SITE));

    var result = service.findTemplatesBySite("Help");

    assertNotNull(result);
    assertTrue(result.isEmpty(), "unknown site must yield an empty template list");
    assertFalse(
        logAppender.getEvents().stream()
            .anyMatch(
                event ->
                    event.getLevel() == Level.ERROR
                        && event
                            .getMessage()
                            .getFormattedMessage()
                            .contains("Failed to load site")),
        "unknown site must not log 'Failed to load site' at ERROR");
  }

  @Test
  void genuineLoadFailureStillLogsError() throws Exception {
    when(siteDao.find("Help")).thenThrow(new RuntimeException("database unavailable"));

    var result = service.findTemplatesBySite("Help");

    assertNotNull(result);
    assertTrue(result.isEmpty(), "load failure still yields an empty template list");
    assertTrue(
        logAppender.getEvents().stream()
            .anyMatch(
                event ->
                    event.getLevel() == Level.ERROR
                        && event
                            .getMessage()
                            .getFormattedMessage()
                            .contains("Failed to load site")),
        "genuine load failures must keep the ERROR log");
  }

  /**
   * Minimal log4j2 appender capturing events in memory (sitemanage has no log4j-core-test
   * dependency; same pattern as PSCategoryLockInfoLocationTest).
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
