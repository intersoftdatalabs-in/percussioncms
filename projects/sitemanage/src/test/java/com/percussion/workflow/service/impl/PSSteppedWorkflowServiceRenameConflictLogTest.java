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

package com.percussion.workflow.service.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.foldermanagement.service.IPSFolderService;
import com.percussion.maintenance.service.IPSMaintenanceManager;
import com.percussion.metadata.service.IPSMetadataService;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.user.service.IPSUserService;
import com.percussion.workflow.data.PSUiWorkflow;
import com.percussion.workflow.service.IPSSteppedWorkflowService.PSWorkflowEditorServiceException;
import java.util.ArrayList;
import java.util.List;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavioral coverage for workflow rename validation logging (#8798): an expected duplicate-name
 * rejection (REST 409) must log at WARN, not ERROR, so the negative-path Playwright assertion does
 * not emit a server.log ERROR.
 */
@Tag("UnitTest")
class PSSteppedWorkflowServiceRenameConflictLogTest {

  private static final String SOURCE = "Nightly QA";
  private static final String DUPLICATE = "Nightly Occ";

  private IPSWorkflowService workflowService;
  private PSSteppedWorkflowService service;
  private CapturingAppender logAppender;
  private Logger logger;
  private Level previousLevel;

  @BeforeEach
  void setUp() {
    workflowService = mock(IPSWorkflowService.class);
    logAppender = new CapturingAppender("PSSteppedWorkflowServiceRenameConflictLogTest");
    logAppender.start();
    logger = (Logger) LogManager.getLogger(PSSteppedWorkflowService.class);
    previousLevel = logger.getLevel();
    logger.addAppender(logAppender);
    logger.setLevel(Level.WARN);

    try (MockedStatic<PSCmsObjectMgrLocator> locator =
        mockStatic(PSCmsObjectMgrLocator.class)) {
      locator
          .when(PSCmsObjectMgrLocator::getObjectManager)
          .thenReturn(mock(IPSCmsObjectMgr.class));
      service =
          new PSSteppedWorkflowService(
              workflowService,
              mock(IPSUserService.class),
              mock(IPSFolderService.class),
              mock(IPSMaintenanceManager.class),
              mock(IPSMetadataService.class));
    }
  }

  @AfterEach
  void tearDown() {
    if (logger != null) {
      logger.removeAppender(logAppender);
      logger.setLevel(previousLevel);
    }
    if (logAppender != null) {
      logAppender.stop();
    }
  }

  private static PSObjectSummary summary(String label, long id) {
    PSObjectSummary summary = mock(PSObjectSummary.class);
    when(summary.getLabel()).thenReturn(label);
    when(summary.getGUID()).thenReturn(new PSGuid(PSTypeEnum.WORKFLOW, id));
    return summary;
  }

  private List<LogEvent> renameToDuplicate() {
    List<PSObjectSummary> stored = new ArrayList<>();
    stored.add(summary(SOURCE, 1L));
    stored.add(summary(DUPLICATE, 2L));
    when(workflowService.findWorkflowSummariesByName("")).thenReturn(stored);
    PSUiWorkflow payload = new PSUiWorkflow();
    payload.setWorkflowName(DUPLICATE);
    payload.setPreviousWorkflowName(SOURCE);

    PSWorkflowEditorServiceException ex =
        assertThrows(
            PSWorkflowEditorServiceException.class,
            () -> service.updateWorkflow(SOURCE, payload));
    assertTrue(
        ex.getMessage().contains("Cannot rename workflow"),
        "unexpected validation message: "
            + ex.getMessage()
            + " cause="
            + ex.getCause());
    return logAppender.getEvents();
  }

  @Test
  void duplicateRenameValidationLogsWarnNotError() {
    List<LogEvent> events = renameToDuplicate();

    assertTrue(
        events.stream()
            .anyMatch(
                e ->
                    e.getLevel() == Level.WARN
                        && e.getMessage().getFormattedMessage().contains("Cannot rename workflow")),
        "expected a WARN log for the duplicate-name validation rejection");
    assertFalse(
        events.stream().anyMatch(e -> e.getLevel() == Level.ERROR),
        "expected no ERROR log for an expected duplicate-name client conflict");
  }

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
  }
}
