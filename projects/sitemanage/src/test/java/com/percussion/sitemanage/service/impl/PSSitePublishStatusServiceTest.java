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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.rx.publisher.IPSPublisherJobStatus;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSPubStatus.EndingState;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.IPSSiteItem;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.sitemgr.IPSSiteManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): the pure state-mapping
 * surface of {@link PSSitePublishStatusService} (protected, same-package). Pins publisher-state
 * wording, persisted ending-state wording, per-item status wording, failure classification, and
 * active/listed predicates the Status/Log panels rely on. Public delegation is pinned by the
 * {@code web.service} peer; job assembly is pinned by the {@code JobDetail} peer.
 */
@Tag("UnitTest")
class PSSitePublishStatusServiceTest {

  private PSSitePublishStatusService service;

  @BeforeEach
  void setUp() {
    service =
        new PSSitePublishStatusService(
            mock(IPSRxPublisherServiceInternal.class),
            mock(IPSPublisherService.class),
            mock(IPSSiteManager.class),
            mock(IPSGuidManager.class),
            mock(IPSPubServerDao.class));
  }

  @Test
  void publisherStateDescriptionsCoverEveryBucket() {
    assertEquals(PSSitePublishStatusService.STATE_PENDING, service.getStateDescription(IPSPublisherJobStatus.State.INITIAL));
    assertEquals(PSSitePublishStatusService.STATE_PENDING, service.getStateDescription(IPSPublisherJobStatus.State.QUEUEING));
    assertEquals(PSSitePublishStatusService.STATE_CANCELLED, service.getStateDescription(IPSPublisherJobStatus.State.CANCELLED));
    assertEquals(PSSitePublishStatusService.STATE_RUNNING, service.getStateDescription(IPSPublisherJobStatus.State.PRETASKS));
    assertEquals(PSSitePublishStatusService.STATE_RUNNING, service.getStateDescription(IPSPublisherJobStatus.State.POSTTASKS));
    assertEquals(PSSitePublishStatusService.STATE_RUNNING, service.getStateDescription(IPSPublisherJobStatus.State.WORKING));
    assertEquals(PSSitePublishStatusService.STATE_RUNNING, service.getStateDescription(IPSPublisherJobStatus.State.COMMITTING));
    assertEquals(PSSitePublishStatusService.STATE_COMPLETE, service.getStateDescription(IPSPublisherJobStatus.State.COMPLETED));
    assertEquals(PSSitePublishStatusService.STATE_COMPLETE, service.getStateDescription(IPSPublisherJobStatus.State.INACTIVE));
    assertEquals(PSSitePublishStatusService.STATE_COMPLETE_W_FAILURES, service.getStateDescription(IPSPublisherJobStatus.State.COMPLETED_W_FAILURE));
    assertEquals(PSSitePublishStatusService.STATE_FAILED, service.getStateDescription(IPSPublisherJobStatus.State.ABORTED));
    assertEquals(PSSitePublishStatusService.STATE_FAILED, service.getStateDescription(IPSPublisherJobStatus.State.PUBSERVERNEWDBCONFIG));
    // Unmapped states (e.g. BADCONFIG) intentionally render empty, not a guessed label.
    assertEquals("", service.getStateDescription(IPSPublisherJobStatus.State.BADCONFIG));
    assertEquals("", service.getStateDescription((IPSPublisherJobStatus.State) null));
  }

  @Test
  void endingStateDescriptionsCoverEveryBucket() {
    assertEquals(PSSitePublishStatusService.STATE_FAILED, service.getStateDescription(EndingState.ABORTED));
    assertEquals(PSSitePublishStatusService.STATE_FAILED, service.getStateDescription(EndingState.RESTARTNEEDED));
    assertEquals(PSSitePublishStatusService.STATE_CANCELLED, service.getStateDescription(EndingState.CANCELED_BY_USER));
    assertEquals(PSSitePublishStatusService.STATE_COMPLETE, service.getStateDescription(EndingState.COMPLETED));
    assertEquals(PSSitePublishStatusService.STATE_COMPLETE_W_FAILURES, service.getStateDescription(EndingState.COMPLETED_W_FAILURE));
    assertEquals(PSSitePublishStatusService.STATE_RUNNING, service.getStateDescription(EndingState.STARTED));
  }

  @Test
  void siteItemStatusDescriptionsCoverEveryBucket() {
    assertEquals(PSSitePublishStatusService.STATE_FAILED, service.getStateDescription(IPSSiteItem.Status.FAILURE));
    assertEquals(PSSitePublishStatusService.STATE_COMPLETE, service.getStateDescription(IPSSiteItem.Status.SUCCESS));
    assertEquals(PSSitePublishStatusService.STATE_CANCELLED, service.getStateDescription(IPSSiteItem.Status.CANCELLED));
    assertEquals("", service.getStateDescription(IPSSiteItem.Status.UNDEFINED));
  }

  @Test
  void failureClassificationMatchesEndingAndItemStates() {
    assertTrue(service.isFailure(EndingState.ABORTED));
    assertTrue(service.isFailure(EndingState.CANCELED_BY_USER));
    assertTrue(service.isFailure(EndingState.COMPLETED_W_FAILURE));
    assertTrue(service.isFailure(EndingState.RESTARTNEEDED));
    assertFalse(service.isFailure(EndingState.STARTED));
    assertFalse(service.isFailure(EndingState.COMPLETED));
    assertFalse(service.isFailure(null));

    assertTrue(service.isDetailFailure(IPSSiteItem.Status.FAILURE));
    assertTrue(service.isDetailFailure(IPSSiteItem.Status.CANCELLED));
    assertFalse(service.isDetailFailure(IPSSiteItem.Status.SUCCESS));
    assertFalse(service.isDetailFailure(IPSSiteItem.Status.UNDEFINED));
    assertFalse(service.isDetailFailure(null));
  }

  @Test
  void stillListedPredicatesKeepFailedWorkVisible() {
    // Persisted rows: started/aborted/completed-with-failures/restart-needed stay listed;
    // clean completion and user-cancelled history stay in Logs only.
    assertTrue(service.isFailedEndingStateStillListed(EndingState.STARTED));
    assertTrue(service.isFailedEndingStateStillListed(EndingState.ABORTED));
    assertTrue(service.isFailedEndingStateStillListed(EndingState.COMPLETED_W_FAILURE));
    assertTrue(service.isFailedEndingStateStillListed(EndingState.RESTARTNEEDED));
    assertFalse(service.isFailedEndingStateStillListed(EndingState.COMPLETED));
    assertFalse(service.isFailedEndingStateStillListed(EndingState.CANCELED_BY_USER));

    // Live publisher jobs: failed-ish states stay listed; null stays unlisted.
    assertFalse(service.isFailedJobStillListed(null));
    assertTrue(service.isFailedJobStillListed(jobInState(IPSPublisherJobStatus.State.ABORTED)));
    assertTrue(service.isFailedJobStillListed(jobInState(IPSPublisherJobStatus.State.COMPLETED_W_FAILURE)));
    assertTrue(service.isFailedJobStillListed(jobInState(IPSPublisherJobStatus.State.PUBSERVERNEWDBCONFIG)));
    assertFalse(service.isFailedJobStillListed(jobInState(IPSPublisherJobStatus.State.WORKING)));
    assertFalse(service.isFailedJobStillListed(jobInState(IPSPublisherJobStatus.State.CANCELLED)));
  }

  @Test
  void jobActiveRejectsTerminalAndNullStates() {
    assertFalse(service.isJobActive(null));
    assertFalse(service.isJobActive(jobInState(null)));
    assertFalse(service.isJobActive(jobInState(IPSPublisherJobStatus.State.INACTIVE)));
    assertFalse(service.isJobActive(jobInState(IPSPublisherJobStatus.State.COMPLETED)));
    assertFalse(service.isJobActive(jobInState(IPSPublisherJobStatus.State.COMPLETED_W_FAILURE)));
    assertFalse(service.isJobActive(jobInState(IPSPublisherJobStatus.State.ABORTED)));
    assertFalse(service.isJobActive(jobInState(IPSPublisherJobStatus.State.PUBSERVERNEWDBCONFIG)));
    assertFalse(service.isJobActive(jobInState(IPSPublisherJobStatus.State.CANCELLED)));
    assertTrue(service.isJobActive(jobInState(IPSPublisherJobStatus.State.INITIAL)));
    assertTrue(service.isJobActive(jobInState(IPSPublisherJobStatus.State.QUEUEING)));
    assertTrue(service.isJobActive(jobInState(IPSPublisherJobStatus.State.WORKING)));
    assertTrue(service.isJobActive(jobInState(IPSPublisherJobStatus.State.COMMITTING)));
  }

  private static IPSPublisherJobStatus jobInState(IPSPublisherJobStatus.State state) {
    IPSPublisherJobStatus job = mock(IPSPublisherJobStatus.class);
    when(job.getState()).thenReturn(state);
    return job;
  }
}
