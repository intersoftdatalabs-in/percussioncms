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

package com.percussion.sitemanage.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.sitemanage.data.PSSitePublishJob;
import com.percussion.sitemanage.data.PSSitePublishPurgeRequest;
import com.percussion.sitemanage.service.impl.PSSitePublishStatusService;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): the public surface of
 * {@link PSSitePublishStatusService} — {@code isSitePublished} null-guard/delegation, {@code
 * purgeLog} iteration (including empty/null job lists as no-ops), dummy current-jobs fixtures for
 * both the all-sites and by-site endpoints, and the date-format/dummy accessors. State wording
 * and job assembly are pinned by the same-package and JobDetail peers.
 */
@Tag("UnitTest")
class PSSitePublishStatusServiceTest {

  private IPSPublisherService pubSvc;
  private PSSitePublishStatusService service;

  @BeforeEach
  void setUp() {
    pubSvc = mock(IPSPublisherService.class);
    service =
        new PSSitePublishStatusService(
            mock(IPSRxPublisherServiceInternal.class),
            pubSvc,
            mock(IPSSiteManager.class),
            mock(IPSGuidManager.class),
            mock(IPSPubServerDao.class));
  }

  @Test
  void isSitePublishedRejectsNullGuidBeforeDelegating() throws Exception {
    assertThrows(IllegalArgumentException.class, () -> service.isSitePublished(null));
    verify(pubSvc, never()).isSitePublished(org.mockito.ArgumentMatchers.any());
  }

  @Test
  void isSitePublishedDelegatesBothAnswers() throws Exception {
    IPSGuid guid = mock(IPSGuid.class);
    when(pubSvc.isSitePublished(guid)).thenReturn(true).thenReturn(false);
    assertTrue(service.isSitePublished(guid));
    assertFalse(service.isSitePublished(guid));
  }

  @Test
  void purgeLogPurgesEveryRequestedJobInOrder() throws Exception {
    PSSitePublishPurgeRequest request = new PSSitePublishPurgeRequest();
    request.setJobids(List.of(11L, 22L, 33L));
    service.purgeLog(request);
    verify(pubSvc).purgeJobLog(11L);
    verify(pubSvc).purgeJobLog(22L);
    verify(pubSvc).purgeJobLog(33L);
  }

  @Test
  void purgeLogWithNoJobIdsIsNoOp() throws Exception {
    service.purgeLog(new PSSitePublishPurgeRequest());
    PSSitePublishPurgeRequest nullIds = new PSSitePublishPurgeRequest();
    nullIds.setJobids(null);
    service.purgeLog(nullIds);
    verify(pubSvc, never()).purgeJobLog(anyLong());
  }

  @Test
  void dummyCurrentJobsReturnThreeFixtureRows() throws Exception {
    service.setDummyData(true);
    assertTrue(service.isDummyData());

    List<PSSitePublishJob> jobs = service.getCurrentJobs();
    assertEquals(3, jobs.size());
    assertEquals("Site1", jobs.get(0).getSiteName());
    assertEquals("Site2", jobs.get(1).getSiteName());
    assertEquals("Site3", jobs.get(2).getSiteName());
    assertEquals(107L, jobs.get(0).getTotalItems());
    assertEquals(43L, jobs.get(0).getCompletedItems());

    List<PSSitePublishJob> bySite = service.getCurrentJobsBySite("1");
    assertEquals(3, bySite.size());
    assertEquals(1L, bySite.get(0).getJobId());
  }

  @Test
  void dateFormatAccessorsRoundTripAndDummyDefaultsOff() {
    assertFalse(service.isDummyData());
    service.setDateFormat("MM/dd/yyyy");
    assertEquals("MM/dd/yyyy", service.getDateFormat());
  }
}
