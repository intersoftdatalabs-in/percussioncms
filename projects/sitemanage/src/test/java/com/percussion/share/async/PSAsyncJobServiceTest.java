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
package com.percussion.share.async;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.share.async.impl.PSAsyncJobService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSAsyncJobService} (restored #9326 from a disabled placeholder): job
 * registration/start, status and result lookup, cancellation, completion grooming and listener
 * lifecycle using mocked jobs only (no background work).
 */
class PSAsyncJobServiceTest {

  private IPSAsyncJobFactory jobFactory;
  private PSAsyncJobService service;

  @BeforeEach
  void setUp() throws Exception {
    jobFactory = mock(IPSAsyncJobFactory.class);
    service = new PSAsyncJobService();
    service.setAsyncJobFactory(jobFactory);
  }

  @Test
  void startJobRegistersJobStartsItAndIncrementsIds() throws Exception {
    IPSAsyncJob jobOne = mock(IPSAsyncJob.class);
    IPSAsyncJob jobTwo = mock(IPSAsyncJob.class);
    when(jobFactory.getJob("typeA")).thenReturn(jobOne);
    when(jobFactory.getJob("typeB")).thenReturn(jobTwo);

    long idOne = service.startJob("typeA", "config");
    long idTwo = service.startJob("typeB", null);

    assertEquals(1L, idOne);
    assertEquals(2L, idTwo);
    verify(jobOne).setId(1L);
    verify(jobOne).init("config");
    verify(jobOne).addJobListener(service);
    verify(jobOne, timeout(2000)).run();
    verify(jobTwo).setId(2L);
    verify(jobTwo).init(null);
    verify(jobTwo).addJobListener(service);
    verify(jobTwo, timeout(2000)).run();
  }

  @Test
  void startJobPropagatesFactoryFailure() throws Exception {
    when(jobFactory.getJob("bad")).thenThrow(new IllegalStateException("no job"));

    assertThrows(IllegalStateException.class, () -> service.startJob("bad", "config"));
  }

  @Test
  void getJobStatusReturnsRunningJobStateOrCompleteForUnknownId() throws Exception {
    IPSAsyncJob job = mock(IPSAsyncJob.class);
    when(jobFactory.getJob("type")).thenReturn(job);
    when(job.getStatus()).thenReturn(42);
    when(job.getStatusMessage()).thenReturn("working");

    long jobId = service.startJob("type", "config");

    PSAsyncJobStatus status = service.getJobStatus(jobId);
    assertEquals(Long.valueOf(jobId), status.getJobId());
    assertEquals(Integer.valueOf(42), status.getStatus());
    assertEquals("working", status.getMessage());

    PSAsyncJobStatus unknown = service.getJobStatus(999L);
    assertEquals(Long.valueOf(999L), unknown.getJobId());
    assertEquals(Integer.valueOf(IPSAsyncJob.COMPLETE_STATUS), unknown.getStatus());
    assertEquals("", unknown.getMessage());
  }

  @Test
  void getJobResultReturnsJobResultOrNullForUnknownId() throws Exception {
    IPSAsyncJob job = mock(IPSAsyncJob.class);
    when(jobFactory.getJob("type")).thenReturn(job);
    when(job.getResult()).thenReturn("done");

    long jobId = service.startJob("type", "config");

    assertEquals("done", service.getJobResult(jobId));
    assertNull(service.getJobResult(jobId + 100));
  }

  @Test
  void cancelJobCancelsCompletedJobAndRemovesListener() throws Exception {
    IPSAsyncJob job = mock(IPSAsyncJob.class);
    when(jobFactory.getJob("type")).thenReturn(job);
    when(job.isCompleted()).thenReturn(true);

    long jobId = service.startJob("type", "config");
    service.cancelJob(jobId);

    verify(job).cancelJob();
    verify(job).removeJobListener(service);
  }

  @Test
  void cancelJobUnknownIdIsNoOp() throws Exception {
    service.cancelJob(123L);
  }

  @Test
  void jobCompletedRemovesListenerAndGroomsDiscardedJobs() throws Exception {
    IPSAsyncJob jobOne = mock(IPSAsyncJob.class);
    IPSAsyncJob jobTwo = mock(IPSAsyncJob.class);
    when(jobFactory.getJob("one")).thenReturn(jobOne);
    when(jobFactory.getJob("two")).thenReturn(jobTwo);
    when(jobOne.isDiscarded()).thenReturn(true);
    when(jobTwo.isDiscarded()).thenReturn(false);
    when(jobTwo.getResult()).thenReturn("kept");

    long idOne = service.startJob("one", "config");
    long idTwo = service.startJob("two", "config");

    service.jobCompleted(idTwo);

    verify(jobTwo).removeJobListener(service);
    verify(jobOne, never()).removeJobListener(service);
    assertNull(service.getJobResult(idOne), "discarded job must be groomed out of the map");
    assertEquals("kept", service.getJobResult(idTwo));
  }

  @Test
  void jobCompletedUnknownIdIsNoOp() throws Exception {
    service.jobCompleted(555L);
  }
}
