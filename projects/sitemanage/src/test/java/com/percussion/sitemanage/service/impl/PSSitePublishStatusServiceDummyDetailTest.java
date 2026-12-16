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
package com.percussion.sitemanage.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;

import com.percussion.rx.publisher.IPSRxPublisherServiceInternal;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.sitemanage.data.PSSitePublishItem;
import com.percussion.sitemanage.data.PSSitePublishLogDetailsRequest;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Dummy publish-detail fixture keeps its published URL location verbatim (#8329). */
class PSSitePublishStatusServiceDummyDetailTest {

  @Test
  void dummyJobDetailsKeepsPublishedUrlLocation() throws Exception {
    var service =
        new PSSitePublishStatusService(
            mock(IPSRxPublisherServiceInternal.class),
            mock(IPSPublisherService.class),
            mock(IPSSiteManager.class),
            mock(IPSGuidManager.class),
            mock(IPSPubServerDao.class));
    service.setDummyData(true);
    var request = new PSSitePublishLogDetailsRequest();
    request.setJobid(1L);

    List<PSSitePublishItem> details = service.getJobDetails(request);

    assertEquals(1, details.size());
    PSSitePublishItem item = details.get(0);
    assertEquals(1234L, item.getContentid());
    assertEquals("index.html", item.getFileName());
    assertEquals("/home/section/index.html", item.getFileLocation());
  }
}
