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
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.itemmanagement.data.PSItemDates;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.services.linkmanagement.IPSManagedLinkDao;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.useritems.IPSUserItemsDao;
import com.percussion.services.workflow.data.PSAssignmentTypeEnum;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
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
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/** get/set item schedule dates: missing/invalid ids stay quiet, writes map errors. */
@ExtendWith(MockitoExtension.class)
class PSItemServiceScheduleDatesTest {

  private static final String ITEM = "16777215-101-42";
  private static final String UNKNOWN_ITEM = "4886";
  private static final String INVALID_ITEM = "nope";

  @Mock private IPSIdMapper idMapper;
  @Mock private IPSSystemService systemService;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSWidgetAssetRelationshipService waRelService;
  @Mock private IPSItemWorkflowService itemWfService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSContentItemDao contentItemDao;
  @Mock private IPSAssetDao assetDao;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSUserItemsDao userItemDao;
  @Mock private IPSNotificationService notificationService;
  @Mock private IPSPublisherService pubService;
  @Mock private IPSManagedLinkDao linkService;
  @Mock private IPSGuid guid;
  @Mock private PSComponentSummary summary;

  private PSItemService service;
  private CapturingAppender logAppender;
  private LoggerConfig loggerConfig;
  private Configuration loggerConfiguration;

  @BeforeEach
  void setUp() {
    service =
        new PSItemService(
            idMapper,
            systemService,
            workflowHelper,
            contentWs,
            waRelService,
            itemWfService,
            folderHelper,
            contentItemDao,
            assetDao,
            templateService,
            userItemDao,
            notificationService,
            pubService,
            linkService);

    LoggerContext context = (LoggerContext) LogManager.getContext(false);
    loggerConfiguration = context.getConfiguration();
    loggerConfig = loggerConfiguration.getLoggerConfig(LogManager.ROOT_LOGGER_NAME);
    logAppender = new CapturingAppender("PSItemServiceScheduleDatesTest-list");
    logAppender.start();
    loggerConfiguration.addAppender(logAppender);
    loggerConfig.addAppender(logAppender, Level.ERROR, null);
    context.updateLoggers();
  }

  @AfterEach
  void tearDown() {
    if (loggerConfig != null && logAppender != null) {
      loggerConfig.removeAppender(logAppender.getName());
      if (loggerConfiguration != null) {
        loggerConfiguration.getRootLogger().removeAppender(logAppender.getName());
      }
      LoggerContext context = (LoggerContext) LogManager.getContext(false);
      context.updateLoggers();
      logAppender.stop();
      logAppender.clear();
    }
  }

  private boolean itemServiceErrorLogged() {
    return logAppender.getEvents().stream()
        .anyMatch(
            event ->
                (event.getLevel() == Level.ERROR || event.getLevel() == Level.FATAL)
                    && (event.getLoggerName().contains("PSItemService")
                        || event.getLoggerName().contains("PSItemSummaryService")));
  }

  @Test
  void getItemDatesUnknownItemIsNotFoundWithoutErrorLog() throws Exception {
    when(idMapper.getGuid(UNKNOWN_ITEM)).thenReturn(guid);
    when(contentItemDao.find(UNKNOWN_ITEM, true)).thenReturn(null);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.getItemDates(UNKNOWN_ITEM));

    assertEquals(404, ex.getResponse().getStatus());
    assertFalse(itemServiceErrorLogged(), "unknown item must not log an ERROR");
  }

  @Test
  void getItemDatesInvalidIdIsBadRequestWithoutErrorLog() throws Exception {
    when(idMapper.getGuid(INVALID_ITEM))
        .thenThrow(new NumberFormatException("For input string: \"" + INVALID_ITEM + "\""));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.getItemDates(INVALID_ITEM));

    assertEquals(400, ex.getResponse().getStatus());
    verify(contentItemDao, never()).find(anyString(), anyBoolean());
    assertFalse(itemServiceErrorLogged(), "invalid id must not log an ERROR");
  }

  @Test
  void getItemDatesBlankIdIsBadRequestWithoutErrorLog() throws Exception {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.getItemDates("  "));

    assertEquals(400, ex.getResponse().getStatus());
    verify(idMapper, never()).getGuid(anyString());
    verify(contentItemDao, never()).find(anyString(), anyBoolean());
    assertFalse(itemServiceErrorLogged(), "blank id must not log an ERROR");
  }

  @Test
  void getItemDatesExistingItemReturnsScheduleDates() throws Exception {
    when(idMapper.getGuid(ITEM)).thenReturn(guid);
    PSContentItem item = new PSContentItem();
    item.setFields(new LinkedHashMap<>());
    when(contentItemDao.find(ITEM, true)).thenReturn(item);

    PSItemDates dates = service.getItemDates(ITEM);

    assertEquals(ITEM, dates.getItemId());
    assertEquals("", dates.getStartDate());
    assertEquals("", dates.getEndDate());
    assertFalse(itemServiceErrorLogged(), "valid lookup must stay error-free");
  }

  @Test
  void blankIdIsBadRequest() throws Exception {
    PSItemDates req = new PSItemDates();
    req.setItemId("  ");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.setItemDates(req));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void pastPublishDateIsBadRequest() throws Exception {
    PSItemDates req = new PSItemDates();
    req.setItemId(ITEM);
    req.setStartDate("01/01/2000 09:00 am");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.setItemDates(req));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(String.valueOf(ex.getMessage()).contains("precedes"));
    verify(contentItemDao, never()).save(org.mockito.ArgumentMatchers.any());
  }

  @Test
  void unparseableDateIsBadRequest() throws Exception {
    PSItemDates req = new PSItemDates();
    req.setItemId(ITEM);
    req.setStartDate("not-a-date");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.setItemDates(req));
    assertEquals(400, ex.getResponse().getStatus());
    assertTrue(String.valueOf(ex.getMessage()).contains("Invalid schedule dates"));
    verify(contentItemDao, never()).save(org.mockito.ArgumentMatchers.any());
  }

  @Test
  void readerIsForbidden() throws Exception {
    when(idMapper.getGuid(ITEM)).thenReturn(guid);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.READER));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.setItemDates(emptyDates()));
    assertEquals(403, ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(org.mockito.ArgumentMatchers.any());
  }

  @Test
  void checkoutByOtherUserIsConflict() throws Exception {
    when(idMapper.getGuid(ITEM)).thenReturn(guid);
    when(systemService.getContentAssignmentTypes(anyList()))
        .thenReturn(List.of(PSAssignmentTypeEnum.ASSIGNEE));
    when(workflowHelper.getComponentSummary(ITEM)).thenReturn(summary);
    when(summary.getCheckoutUserName()).thenReturn("other");
    when(workflowHelper.isCheckedOutToCurrentUser(ITEM)).thenReturn(false);
    when(workflowHelper.isPage(ITEM)).thenReturn(true);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.setItemDates(emptyDates()));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(String.valueOf(ex.getMessage()).contains("other"));
    verify(contentItemDao, never()).save(org.mockito.ArgumentMatchers.any());
  }

  private static PSItemDates emptyDates() {
    PSItemDates req = new PSItemDates();
    req.setItemId(ITEM);
    req.setStartDate("");
    req.setEndDate("");
    return req;
  }

  /** Minimal log4j2 appender capturing events in memory (same pattern as peer tests). */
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
