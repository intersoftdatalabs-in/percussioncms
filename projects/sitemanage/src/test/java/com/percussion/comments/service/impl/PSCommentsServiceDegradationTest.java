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
package com.percussion.comments.service.impl;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import com.percussion.comments.data.PSCommentsSummary;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.delivery.service.IPSDeliveryInfoService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pubserver.IPSPubServerService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.sitemanage.dao.IPSiteDao;
import java.io.IOException;
import java.lang.reflect.Field;
import java.net.ServerSocket;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * CMS-only degradation for comment-count enrichment (#8449): when the comments delivery
 * server is configured but unreachable (no DTS running), {@code getCommentCountsForSite}
 * must return an empty list instead of propagating the transport failure, so the
 * blog-posts listing can render zero counts.
 */
class PSCommentsServiceDegradationTest {

  @Mock private IPSDeliveryInfoService deliveryService;
  @Mock private IPSPageService pageService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSiteDao siteDao;
  @Mock private IPSPubServerService pubServerService;

  private PSCommentsService service;

  @BeforeEach
  void setUp() throws Exception {
    MockitoAnnotations.openMocks(this);
    service = new PSCommentsService(deliveryService, pageService, folderHelper, siteDao);
    Field pubServerField = PSCommentsService.class.getDeclaredField("pubServerService");
    pubServerField.setAccessible(true);
    pubServerField.set(service, pubServerService);
  }

  private static String unreachableUrl() throws IOException {
    int port;
    try (ServerSocket socket = new ServerSocket(0)) {
      port = socket.getLocalPort();
    }
    return "http://127.0.0.1:" + port;
  }

  @Test
  void getCommentCountsForSite_unreachableCommentsServerReturnsEmpty() throws Exception {
    String url = unreachableUrl();
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    when(pubServerService.getDefaultAdminURL("Site")).thenReturn(url);
    when(deliveryService.findByService(eq(PSDeliveryInfo.SERVICE_COMMENTS), eq(null), eq(url)))
        .thenReturn(info);

    List<PSCommentsSummary> result = service.getCommentCountsForSite("Site");

    assertNotNull(result);
    assertTrue(result.isEmpty(), "unreachable comments server must degrade to empty counts");
  }
}
