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
package com.percussion.cookieconsent.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.delivery.client.PSDeliveryClient;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.delivery.service.IPSDeliveryInfoService;
import com.percussion.proxyconfig.service.PSProxyConfigServiceLocator;
import com.percussion.pubserver.IPSPubServerService;
import jakarta.ws.rs.WebApplicationException;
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
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Unit tests for Home-gadget cookie consent totals: missing DTS indexer must return empty JSON, not
 * HTTP 500, and an unreachable DTS in a CMS-only cell must log WARN only (no client ERRORs, #8874).
 */
@ExtendWith(MockitoExtension.class)
class PSCookieConsentServiceTest {

  /** In-memory appender capturing formatted messages per level for log-gating assertions. */
  static final class CapturingAppender extends AbstractAppender {
    final List<String> warnings = new CopyOnWriteArrayList<>();
    final List<String> errors = new CopyOnWriteArrayList<>();

    CapturingAppender() {
      super(
          "PSCookieConsentServiceTestCapture",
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

  private interface ThrowingRunnable {
    void run() throws Exception;
  }

  @Mock private IPSDeliveryInfoService deliveryService;
  @Mock private IPSPubServerService pubServerService;

  private PSCookieConsentService service;

  @BeforeEach
  void setUp() throws Exception {
    service = new PSCookieConsentService(deliveryService);
    Field pubField = PSCookieConsentService.class.getDeclaredField("pubServerService");
    pubField.setAccessible(true);
    pubField.set(service, pubServerService);
  }

  private static String unreachableUrl() throws IOException {
    try (ServerSocket socket = new ServerSocket(0)) {
      return "http://127.0.0.1:" + socket.getLocalPort();
    }
  }

  private static PSDeliveryInfo unreachableInfo(String url) {
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    return info;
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
  void getAllCookieConsentTotals_nullDeliveryServer_returnsEmptyJson() {
    when(deliveryService.findByService(PSDeliveryInfo.SERVICE_INDEXER)).thenReturn(null);

    String json = service.getAllCookieConsentTotals();

    assertEquals(PSCookieConsentService.EMPTY_TOTALS_JSON, json);
  }

  @Test
  void getAllCookieConsentTotals_unreachableDeliveryServer_returnsEmptyAndLogsClientWarnOnly()
      throws Exception {
    when(deliveryService.findByService(PSDeliveryInfo.SERVICE_INDEXER))
        .thenReturn(unreachableInfo(unreachableUrl()));
    AtomicReference<String> result = new AtomicReference<>();

    CapturingAppender captured =
        captureDeliveryClientLogs(() -> result.set(service.getAllCookieConsentTotals()));

    assertEquals(PSCookieConsentService.EMPTY_TOTALS_JSON, result.get());
    assertTrue(
        captured.errors.isEmpty(),
        "quiet transport failures must not log ERRORs, got: " + captured.errors);
    assertTrue(
        captured.warnings.stream().anyMatch(m -> m.contains("Fatal transport error")),
        "expected WARN transport failure, got warnings=" + captured.warnings);
  }

  @Test
  void getCookieConsentForSite_nullDeliveryServer_returnsEmptyJson() throws Exception {
    when(pubServerService.getDefaultAdminURL("Demo")).thenReturn("https://dts.example/admin");
    when(deliveryService.findByService(eq(PSDeliveryInfo.SERVICE_INDEXER), isNull(), anyString()))
        .thenReturn(null);

    String json = service.getCookieConsentForSite("Demo");

    assertEquals(PSCookieConsentService.EMPTY_TOTALS_JSON, json);
  }

  @Test
  void getCookieConsentForSite_unreachableDeliveryServer_returnsEmptyAndLogsClientWarnOnly()
      throws Exception {
    String url = unreachableUrl();
    when(pubServerService.getDefaultAdminURL("Demo")).thenReturn(url);
    when(deliveryService.findByService(eq(PSDeliveryInfo.SERVICE_INDEXER), isNull(), eq(url)))
        .thenReturn(unreachableInfo(url));
    AtomicReference<String> result = new AtomicReference<>();

    CapturingAppender captured =
        captureDeliveryClientLogs(() -> result.set(service.getCookieConsentForSite("Demo")));

    assertEquals(PSCookieConsentService.EMPTY_TOTALS_JSON, result.get());
    assertTrue(
        captured.errors.isEmpty(),
        "quiet transport failures must not log ERRORs, got: " + captured.errors);
    assertTrue(
        captured.warnings.stream().anyMatch(m -> m.contains("Fatal transport error")),
        "expected WARN transport failure, got warnings=" + captured.warnings);
  }

  @Test
  void getCookieConsentForSite_blankSiteName_throwsWebApplicationException() {
    assertThrows(WebApplicationException.class, () -> service.getCookieConsentForSite(" "));
  }

  @Test
  void getCookieConsentForSite_nullSiteName_throwsWebApplicationException() {
    assertThrows(WebApplicationException.class, () -> service.getCookieConsentForSite(null));
  }

  @Test
  void getCookieConsentForSite_pubServerLookupFailure_throwsWebApplicationException()
      throws Exception {
    when(pubServerService.getDefaultAdminURL(any()))
        .thenThrow(new IPSPubServerService.PSPubServerServiceException("no site"));

    assertThrows(WebApplicationException.class, () -> service.getCookieConsentForSite("Missing"));
  }
}
