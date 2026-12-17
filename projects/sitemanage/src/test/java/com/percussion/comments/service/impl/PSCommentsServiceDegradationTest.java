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
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.comments.data.PSComment;
import com.percussion.comments.data.PSCommentsSummary;
import com.percussion.delivery.client.PSDeliveryClient;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.delivery.service.IPSDeliveryInfoService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.proxyconfig.service.PSProxyConfigServiceLocator;
import com.percussion.pubserver.IPSPubServerService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.sitemanage.dao.IPSiteDao;
import java.io.IOException;
import java.lang.reflect.Field;
import java.net.ServerSocket;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.MockitoAnnotations;

/**
 * CMS-only degradation for comment-count enrichment (#8449): when the comments delivery
 * server is configured but unreachable (no DTS running), the read paths must return empty
 * results and {@link PSDeliveryClient} must not log {@code ERROR} transport failures
 * (quiet mode; the service itself WARNs). The proxy-config locator is stubbed to {@code
 * null} so the request actually reaches the closed loopback port instead of dying on an
 * absent Spring application context.
 */
class PSCommentsServiceDegradationTest {

  /** In-memory appender capturing formatted messages per level for log-gating assertions. */
  static final class CapturingAppender extends AbstractAppender {
    final List<String> warnings = new CopyOnWriteArrayList<>();
    final List<String> errors = new CopyOnWriteArrayList<>();

    CapturingAppender() {
      super(
          "PSCommentsServiceDegradationTestCapture",
          null,
          PatternLayout.createDefaultLayout(),
          true);
    }

    @Override
    public void append(LogEvent event) {
      String formatted = event.getMessage().getFormattedMessage();
      if (event.getLevel() == Level.WARN) {
        warnings.add(formatted);
      } else if (event.getLevel() == Level.ERROR) {
        errors.add(formatted);
      }
    }
  }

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

  private PSDeliveryInfo stubUnreachableCommentsServer() throws Exception {
    String url = unreachableUrl();
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    when(pubServerService.getDefaultAdminURL("Site")).thenReturn(url);
    when(deliveryService.findByService(eq(PSDeliveryInfo.SERVICE_COMMENTS), eq(null), eq(url)))
        .thenReturn(info);
    return info;
  }

  private interface ThrowingRunnable {
    void run() throws Exception;
  }

  /** Captures {@link PSDeliveryClient} log events while stubbing the proxy locator to null. */
  private CapturingAppender captureDeliveryClientLogs(ThrowingRunnable body) throws Exception {
    Logger logger = (Logger) LogManager.getLogger(PSDeliveryClient.class);
    CapturingAppender appender = new CapturingAppender();
    appender.start();
    Level previous = logger.getLevel();
    logger.addAppender(appender);
    logger.setLevel(Level.DEBUG);
    try (MockedStatic<PSProxyConfigServiceLocator> locator =
        mockStatic(PSProxyConfigServiceLocator.class)) {
      locator.when(PSProxyConfigServiceLocator::getProxyConfigService).thenReturn(null);
      try {
        body.run();
      } finally {
        logger.setLevel(previous);
        logger.removeAppender(appender);
        appender.stop();
      }
    }
    return appender;
  }

  @Test
  void getCommentCountsForSite_unreachableCommentsServerReturnsEmptyWithoutClientErrors()
      throws Exception {
    stubUnreachableCommentsServer();
    AtomicReference<List<PSCommentsSummary>> resultHolder = new AtomicReference<>();

    CapturingAppender captured =
        captureDeliveryClientLogs(
            () -> resultHolder.set(service.getCommentCountsForSite("Site")));

    assertNotNull(resultHolder.get());
    assertTrue(
        resultHolder.get().isEmpty(), "unreachable comments server must degrade to empty counts");
    assertTrue(
        captured.errors.isEmpty(),
        "quiet transport failures must not log ERRORs, got: " + captured.errors);
    assertTrue(
        captured.warnings.stream().anyMatch(m -> m.contains("Fatal transport error")),
        "expected WARN transport failure, got warnings=" + captured.warnings);
  }

  @Test
  void getCommentsOnPage_unreachableCommentsServerReturnsEmptyWithoutClientErrors()
      throws Exception {
    stubUnreachableCommentsServer();
    AtomicReference<List<PSComment>> resultHolder = new AtomicReference<>();

    CapturingAppender captured =
        captureDeliveryClientLogs(
            () -> resultHolder.set(service.getCommentsOnPage("Site", "post.html", null, null)));

    assertNotNull(resultHolder.get());
    assertTrue(
        resultHolder.get().isEmpty(), "unreachable comments server must degrade to empty list");
    assertTrue(
        captured.errors.isEmpty(),
        "quiet transport failures must not log ERRORs, got: " + captured.errors);
    assertTrue(
        captured.warnings.stream().anyMatch(m -> m.contains("Fatal transport error")),
        "expected WARN transport failure, got warnings=" + captured.warnings);
  }
}
