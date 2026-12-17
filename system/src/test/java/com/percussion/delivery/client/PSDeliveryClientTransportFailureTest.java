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
package com.percussion.delivery.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.delivery.client.IPSDeliveryClient.HttpMethodType;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryActionOptions;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryClientException;
import com.percussion.delivery.data.PSDeliveryInfo;
import java.io.IOException;
import java.net.ServerSocket;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.Test;

/**
 * Transport-failure behavior for {@link PSDeliveryClient} (#8449): an unreachable delivery
 * server (CMS-only cell, no DTS) must surface the transport exception itself from the
 * entity-enclosing (POST/PUT) path — not a second, misleading "Error in trying to set the
 * request body" wrapper with the cause discarded. Callers doing optional enrichment set
 * {@link PSDeliveryClient#setQuietTransportFailures(boolean)} so the client logs at WARN
 * and the caller reports the degradation once; the default stays ERROR.
 */
public class PSDeliveryClientTransportFailureTest {

  /** In-memory appender capturing formatted messages per level for log-gating assertions. */
  static final class CapturingAppender extends AbstractAppender {
    final List<String> warnings = new CopyOnWriteArrayList<>();
    final List<String> errors = new CopyOnWriteArrayList<>();

    CapturingAppender() {
      super(
          "PSDeliveryClientTransportFailureTestCapture",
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

  private static CapturingAppender captureClientLogs(ThrowingRunnable body) throws Exception {
    Logger logger = (Logger) LogManager.getLogger(PSDeliveryClient.class);
    CapturingAppender appender = new CapturingAppender();
    appender.start();
    Level previous = logger.getLevel();
    logger.addAppender(appender);
    logger.setLevel(Level.DEBUG);
    try {
      body.run();
    } finally {
      logger.setLevel(previous);
      logger.removeAppender(appender);
      appender.stop();
    }
    return appender;
  }

  private static int closedLoopbackPort() throws IOException {
    try (ServerSocket socket = new ServerSocket(0)) {
      return socket.getLocalPort();
    }
  }

  private static PSDeliveryInfo unreachableInfo() throws IOException {
    String url = "http://127.0.0.1:" + closedLoopbackPort();
    PSDeliveryInfo info = new PSDeliveryInfo(url);
    info.setAdminUrl(url);
    return info;
  }

  private static PSDeliveryClient client(boolean quiet) {
    PSDeliveryClient client = new PSDeliveryClient(0, 2000, 2000);
    client.setQuietTransportFailures(quiet);
    // Bypass the Spring proxy-config locator (no application context in unit tests);
    // an empty config means "no proxy", the production default shape.
    client.setProxyConfig(new com.percussion.proxyconfig.data.PSProxyConfig());
    return client;
  }

  private static PSDeliveryActionOptions postOptions() throws IOException {
    return new PSDeliveryActionOptions(
        unreachableInfo(),
        "/perc-comments-services/comment/pageswithcomments/Site",
        HttpMethodType.POST,
        true);
  }

  @Test
  public void quietTransportFailuresDefaultsToFalseAndRoundTrips() {
    PSDeliveryClient client = new PSDeliveryClient();
    assertFalse(client.isQuietTransportFailures());
    client.setQuietTransportFailures(true);
    assertTrue(client.isQuietTransportFailures());
    client.setQuietTransportFailures(false);
    assertFalse(client.isQuietTransportFailures());
  }

  @Test
  public void postToUnreachableServerSurfacesTransportExceptionNotBodyWrapper()
      throws Exception {
    PSDeliveryClient client = client(true);
    PSDeliveryActionOptions options = postOptions();

    PSDeliveryClientException ex =
        assertThrows(
            PSDeliveryClientException.class, () -> client.getJsonObject(options, "{}"));

    // Pre-fix the POST wrapper caught this exception, logged a second ERROR
    // ("Error in trying to set the request body...") and threw a new exception
    // with only that message, discarding the transport cause (#8449).
    assertTrue(
        ex.getMessage().contains("Unable to connect to delivery server"),
        "expected transport failure, got: " + ex.getMessage());
    assertFalse(
        ex.getMessage().contains("Error in trying to set the request body"),
        "transport failure must not be re-wrapped as a request-body error: " + ex.getMessage());
  }

  @Test
  public void quietModeLogsTransportFailureAtWarnWithNoErrors() throws Exception {
    PSDeliveryClient client = client(true);
    PSDeliveryActionOptions options = postOptions();

    CapturingAppender captured =
        captureClientLogs(
            () ->
                assertThrows(
                    PSDeliveryClientException.class,
                    () -> client.getJsonObject(options, "{}")));

    assertTrue(
        captured.warnings.stream().anyMatch(m -> m.contains("Fatal transport error")),
        "quiet mode must log the transport failure at WARN, got warnings=" + captured.warnings);
    assertTrue(
        captured.errors.isEmpty(),
        "quiet mode must not log ERRORs for a caller-handled transport failure, got: "
            + captured.errors);
  }

  @Test
  public void persistentTransportFailuresMarkOfflineAndSuppressFurtherLogs() throws Exception {
    PSDeliveryClient client = client(true);
    client.setFailureCount(30);
    PSDeliveryActionOptions options =
        new PSDeliveryActionOptions(
            unreachableInfo(),
            "/perc-comments-services/comment/pageswithcomments/Site",
            HttpMethodType.GET,
            true);

    CapturingAppender captured = captureClientLogs(() -> assertEquals("", client.getString(options)));

    assertTrue(client.isOffline(), "failureCount > MAX_FAILURES must mark client offline");
    assertEquals(31, client.getFailureCount());
    assertTrue(
        captured.warnings.isEmpty(),
        "offline client must suppress further transport WARNs, got: " + captured.warnings);
    assertTrue(
        captured.errors.isEmpty(),
        "offline client must suppress further transport ERRORs, got: " + captured.errors);
  }

  @Test
  public void loudModeLogsTransportFailureAtError() throws Exception {
    PSDeliveryClient client = client(false);
    PSDeliveryActionOptions options = postOptions();

    CapturingAppender captured =
        captureClientLogs(
            () ->
                assertThrows(
                    PSDeliveryClientException.class,
                    () -> client.getJsonObject(options, "{}")));

    assertTrue(
        captured.errors.stream().anyMatch(m -> m.contains("Fatal transport error")),
        "default mode must keep the loud ERROR, got errors=" + captured.errors);
  }

}
