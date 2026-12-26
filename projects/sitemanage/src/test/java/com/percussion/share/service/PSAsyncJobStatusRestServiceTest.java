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
package com.percussion.share.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

import com.percussion.foldermanagement.service.IPSFolderService;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.async.PSAsyncJobStatus;
import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Behavioral tests for {@link PSAsyncJobStatusRestService} (issue #9129): status lookup delegates
 * to the async job service and falls back to an empty status object, and the test-job endpoint
 * translates job creation results and workflow lookup failures.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSAsyncJobStatusRestServiceTest {

  @Mock private IPSAsyncJobService asyncJobService;

  private PSAsyncJobStatusRestService restService;

  @BeforeEach
  void setUp() {
    restService = new PSAsyncJobStatusRestService(asyncJobService);
  }

  @Test
  void getStatusReturnsServiceStatus() {
    PSAsyncJobStatus status = new PSAsyncJobStatus(7L, 2, "running");
    when(asyncJobService.getJobStatus(7L)).thenReturn(status);

    assertSame(status, restService.getStatus(7L));
  }

  @Test
  void getStatusReturnsEmptyStatusWhenJobUnknown() {
    when(asyncJobService.getJobStatus(99L)).thenReturn(null);

    PSAsyncJobStatus status = restService.getStatus(99L);

    assertNotNull(status);
    assertNull(status.getJobId());
    assertNull(status.getStatus());
  }

  @Test
  void startTestJobReturnsCreatedJobId() throws Exception {
    when(asyncJobService.startJob("asyncJobTest", 1)).thenReturn(42L);

    assertEquals(42L, restService.startTestJob());
  }

  @Test
  void startTestJobWrapsWorkflowNotFoundFailure() throws Exception {
    when(asyncJobService.startJob("asyncJobTest", 1))
        .thenThrow(new IPSFolderService.PSWorkflowNotFoundException("missing workflow"));

    assertThrows(WebApplicationException.class, () -> restService.startTestJob());
  }
}
