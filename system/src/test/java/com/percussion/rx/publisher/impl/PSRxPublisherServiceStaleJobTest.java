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
package com.percussion.rx.publisher.impl;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.rx.publisher.IPSPublisherJobStatus.State;
import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.services.jms.IPSQueueSender;
import java.lang.reflect.Field;
import java.util.Date;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Stale job reaping and duplicate-start blocking for stuck publish jobs (#8310). */
class PSRxPublisherServiceStaleJobTest {

  @BeforeEach
  void clearJobs() {
    PSRxPublisherService.m_jobs.clear();
  }

  @AfterEach
  void clearJobsAfter() {
    PSRxPublisherService.m_jobs.clear();
  }

  @Test
  void onlyLiveNonTerminalThreadBlocksStart() {
    assertTrue(PSRxPublisherService.blocksStart(false, true));
    assertFalse(PSRxPublisherService.blocksStart(false, false));
    assertFalse(PSRxPublisherService.blocksStart(true, true));
    assertFalse(PSRxPublisherService.blocksStart(true, false));
  }

  @Test
  void stalePredicateCoversDeadThreadsAndTerminalRetention() {
    long now = 10_000_000L;
    Date recent = new Date(now - 1000L);
    Date old = new Date(now - PSRxPublisherService.JOB_THREAD_START_GRACE_MS - 1000L);
    Date oldEnd = new Date(now - IPSRxPublisherServiceInternal.REAP_TIME - 1000L);
    Date recentEnd = new Date(now - 1000L);
    Date wayOld = new Date(now - IPSRxPublisherServiceInternal.REAP_TIME - 1000L);

    assertFalse(PSRxPublisherService.isStaleJob(false, true, recent, null, now));
    assertFalse(PSRxPublisherService.isStaleJob(false, false, recent, null, now));
    assertTrue(PSRxPublisherService.isStaleJob(false, false, old, null, now));
    assertTrue(PSRxPublisherService.isStaleJob(true, false, wayOld, null, now));
    assertFalse(PSRxPublisherService.isStaleJob(true, false, recent, null, now));
    assertTrue(PSRxPublisherService.isStaleJob(true, false, old, oldEnd, now));
    assertFalse(PSRxPublisherService.isStaleJob(true, false, old, recentEnd, now));
  }

  @Test
  void getActiveJobIdsReapsDeadThreadJobPastGrace() throws Exception {
    PSPublishingJob job = newJob(701L);
    setField(job, "m_startTime", new Date(System.currentTimeMillis() - 60_000L));
    PSRxPublisherService.m_jobs.put(701L, job);
    PSRxPublisherService service = new PSRxPublisherService();

    assertFalse(service.getActiveJobIds().contains(701L));
    assertFalse(PSRxPublisherService.m_jobs.containsKey(701L));
  }

  @Test
  void getActiveJobIdsKeepsRecentJobWithinThreadGrace() {
    PSPublishingJob job = newJob(702L);
    PSRxPublisherService.m_jobs.put(702L, job);
    PSRxPublisherService service = new PSRxPublisherService();

    assertTrue(service.getActiveJobIds().contains(702L));
    assertTrue(PSRxPublisherService.m_jobs.containsKey(702L));
  }

  @Test
  void getActiveJobIdsReapsTerminalJobWithNoEndTimeAfterRetention() throws Exception {
    PSPublishingJob job = newJob(703L);
    setField(job, "m_jobState", State.ABORTED);
    setField(
        job,
        "m_startTime",
        new Date(System.currentTimeMillis() - IPSRxPublisherServiceInternal.REAP_TIME - 5000L));
    PSRxPublisherService.m_jobs.put(703L, job);
    PSRxPublisherService service = new PSRxPublisherService();

    assertFalse(service.getActiveJobIds().contains(703L));
    assertFalse(PSRxPublisherService.m_jobs.containsKey(703L));
  }

  private static PSPublishingJob newJob(long jobId) {
    return new PSPublishingJob(
        jobId, mock(IPSQueueSender.class), mock(IPSRxPublisherServiceInternal.class), null);
  }

  private static void setField(Object target, String name, Object value) throws Exception {
    Field field = target.getClass().getDeclaredField(name);
    field.setAccessible(true);
    field.set(target, value);
  }
}
