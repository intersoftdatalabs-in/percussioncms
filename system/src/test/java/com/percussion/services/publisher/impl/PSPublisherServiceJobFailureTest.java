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
package com.percussion.services.publisher.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.publisher.IPSEditionTaskLog;
import com.percussion.services.publisher.data.PSEditionTaskLog;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Job-level failure reason persistence in the existing edition task log store (#8310). */
class PSPublisherServiceJobFailureTest {

  private static final class CapturePublisher extends PSPublisherService {
    int creates;
    IPSEditionTaskLog saved;
    List<IPSEditionTaskLog> entries = List.of();

    @Override
    public IPSEditionTaskLog createEditionTaskLog() {
      creates++;
      PSEditionTaskLog entry = new PSEditionTaskLog();
      entry.setReferenceId(9000L + creates);
      return entry;
    }

    @Override
    public void saveEditionTaskLog(IPSEditionTaskLog log) {
      saved = log;
      entries = List.of(log);
    }

    @Override
    public List<IPSEditionTaskLog> findEditionTaskLogEntriesByJobId(Long jobId) {
      return entries;
    }
  }

  @Test
  void recordsFailureReasonWithReservedJobLevelTaskIdAndReadsItBack() {
    CapturePublisher publisher = new CapturePublisher();

    publisher.recordPublishingFailureMessage(42L, "HQL UnknownPathException: owner_id");

    assertEquals(1, publisher.creates);
    assertEquals(42L, publisher.saved.getJobId());
    assertEquals(0L, publisher.saved.getTaskId().getUUID());
    assertFalse(publisher.saved.getStatus());
    assertEquals("HQL UnknownPathException: owner_id", publisher.saved.getMessage());
    assertEquals("HQL UnknownPathException: owner_id", publisher.findPublishingFailureMessage(42L));
  }

  @Test
  void blankReasonIsNotRecorded() {
    CapturePublisher publisher = new CapturePublisher();

    publisher.recordPublishingFailureMessage(42L, "   ");

    assertEquals(0, publisher.creates);
    assertNull(publisher.findPublishingFailureMessage(42L));
  }

  @Test
  void recordsLongReasonTruncatedToColumnSafeLength() {
    CapturePublisher publisher = new CapturePublisher();
    String longMessage = "x".repeat(5000);

    publisher.recordPublishingFailureMessage(7L, longMessage);

    assertEquals(PSPublisherService.MAX_JOB_FAILURE_MESSAGE_LENGTH, publisher.saved.getMessage().length());
  }

  @Test
  void selectIgnoresNormalTaskLogRowsAndReturnsLatestJobFailure() {
    IPSEditionTaskLog normalTask = mock(IPSEditionTaskLog.class);
    when(normalTask.getStatus()).thenReturn(false);
    when(normalTask.getTaskId())
        .thenReturn(new PSGuid(PSTypeEnum.EDITION_TASK_DEF, 15L));
    when(normalTask.getMessage()).thenReturn("normal task failed");

    IPSEditionTaskLog olderFailure = jobFailure("first failure");
    IPSEditionTaskLog latestFailure = jobFailure("latest failure");
    IPSEditionTaskLog successful = mock(IPSEditionTaskLog.class);
    when(successful.getStatus()).thenReturn(true);
    when(successful.getTaskId())
        .thenReturn(new PSGuid(0L, PSTypeEnum.EDITION_TASK_DEF, 0L));
    when(successful.getMessage()).thenReturn("ignored");

    String selected =
        PSPublisherService.selectPublishingFailureMessage(
            List.of(normalTask, olderFailure, latestFailure, successful));

    assertEquals("latest failure", selected);
    assertNull(PSPublisherService.selectPublishingFailureMessage(List.of(normalTask)));
    assertNull(PSPublisherService.selectPublishingFailureMessage(List.of()));
  }

  private static IPSEditionTaskLog jobFailure(String message) {
    PSEditionTaskLog entry = new PSEditionTaskLog();
    entry.setJobId(42L);
    entry.setTaskId(new PSGuid(0L, PSTypeEnum.EDITION_TASK_DEF, 0L));
    entry.setStatus(false);
    entry.setMessage(message);
    assertEquals(0L, entry.getTaskId().getUUID());
    return entry;
  }
}
