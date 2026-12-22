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
package com.percussion.delivery.client;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.delivery.client.IPSDeliveryClient.HttpMethodType;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryActionOptions;
import com.percussion.delivery.data.PSDeliveryInfo;
import com.percussion.proxyconfig.data.PSProxyConfig;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.apache.logging.log4j.Level;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.core.LogEvent;
import org.apache.logging.log4j.core.Logger;
import org.apache.logging.log4j.core.appender.AbstractAppender;
import org.apache.logging.log4j.core.layout.PatternLayout;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for request-body propagation through {@code prepare} (#8876):
 * {@code prepare} accepted a request message body argument but never saved it, so
 * every POST/PUT through {@link PSDeliveryClient} dropped its body and logged
 * "Executing Post/Put Method with null body". These tests run against a loopback
 * stub server and assert the serialized body actually arrives for the
 * body-carrying entry points (and that GET/no-body behavior is unchanged).
 */
public class PSDeliveryClientRequestBodyTest {

  private record CapturedRequest(String method, String body, String query, String contentType) {}

  /** Loopback stub server recording each request and replying with a fixed body. */
  private static final class RecordingServer implements AutoCloseable {
    private final HttpServer server;
    final List<CapturedRequest> requests = new CopyOnWriteArrayList<>();

    RecordingServer(String responseBody) throws IOException {
      server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      server.createContext(
          "/",
          exchange -> {
            String body =
                new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            requests.add(
                new CapturedRequest(
                    exchange.getRequestMethod(),
                    body,
                    exchange.getRequestURI().getRawQuery(),
                    exchange.getRequestHeaders().getFirst("Content-Type")));
            byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
              out.write(bytes);
            }
            exchange.close();
          });
      server.start();
    }

    String url() {
      return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    CapturedRequest onlyRequest() {
      assertEquals(1, requests.size(), "expected exactly one request, got: " + requests);
      return requests.get(0);
    }

    @Override
    public void close() {
      server.stop(0);
    }
  }

  /** In-memory appender capturing WARN messages for null-body assertions. */
  private static final class WarningCaptureAppender extends AbstractAppender {
    final List<String> warnings = new CopyOnWriteArrayList<>();

    WarningCaptureAppender() {
      super("PSDeliveryClientRequestBodyTestCapture", null, PatternLayout.createDefaultLayout(), true);
    }

    @Override
    public void append(LogEvent event) {
      if (event.getLevel() == Level.WARN) {
        warnings.add(event.getMessage().getFormattedMessage());
      }
    }
  }

  private interface ThrowingRunnable {
    void run() throws Exception;
  }

  private static List<String> captureWarnings(ThrowingRunnable body) throws Exception {
    Logger logger = (Logger) LogManager.getLogger(PSDeliveryClient.class);
    WarningCaptureAppender appender = new WarningCaptureAppender();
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
    return appender.warnings;
  }

  private static PSDeliveryClient client() {
    PSDeliveryClient client = new PSDeliveryClient(0, 2000, 2000);
    // Bypass the Spring proxy-config locator (no application context in unit tests).
    client.setProxyConfig(new PSProxyConfig());
    return client;
  }

  private static PSDeliveryActionOptions options(String baseUrl, String path, HttpMethodType method) {
    PSDeliveryInfo info = new PSDeliveryInfo(baseUrl);
    info.setAdminUrl(baseUrl);
    return new PSDeliveryActionOptions(info, path, method, false);
  }

  @Test
  public void postViaGetJsonObjectSendsBodyAndDoesNotWarnNullBody() throws Exception {
    try (RecordingServer server = new RecordingServer("{}")) {
      String payload = "{\"site\":\"Site\",\"pageId\":42}";
      PSDeliveryClient client = client();
      PSDeliveryActionOptions actionOptions =
          options(server.url(), "/perc-comments-services/comment/pageswithcomments", HttpMethodType.POST);

      List<String> warnings =
          captureWarnings(() -> client.getJsonObject(actionOptions, payload));

      CapturedRequest captured = server.onlyRequest();
      assertEquals("POST", captured.method());
      assertEquals(payload, captured.body());
      assertTrue(
          captured.contentType() != null && captured.contentType().contains("application/json"),
          "expected JSON content type, got: " + captured.contentType());
      assertFalse(
          warnings.stream().anyMatch(m -> m.contains("null body")),
          "body-carrying POST must not warn about a null body, got: " + warnings);
    }
  }

  @Test
  public void putViaPushSendsBodyAndDoesNotWarnNullBody() throws Exception {
    try (RecordingServer server = new RecordingServer("{}")) {
      String payload = "<membership><user>alice</user></membership>";
      PSDeliveryClient client = client();
      PSDeliveryActionOptions actionOptions =
          options(server.url(), "/membership/users/alice", HttpMethodType.PUT);

      List<String> warnings =
          captureWarnings(
              () -> client.push(actionOptions, "application/json", payload));

      CapturedRequest captured = server.onlyRequest();
      assertEquals("PUT", captured.method());
      assertEquals(payload, captured.body());
      assertFalse(
          warnings.stream().anyMatch(m -> m.contains("null body")),
          "body-carrying PUT must not warn about a null body, got: " + warnings);
    }
  }

  @Test
  public void postViaGetJsonArraySendsBody() throws Exception {
    try (RecordingServer server = new RecordingServer("[]")) {
      String payload = "{\"filter\":\"active\"}";
      PSDeliveryClient client = client();
      PSDeliveryActionOptions actionOptions =
          options(server.url(), "/feeds/list", HttpMethodType.POST);

      Object result = client.getJsonArray(actionOptions, payload);

      assertTrue(result instanceof List, "expected JSON array result, got: " + result);
      CapturedRequest captured = server.onlyRequest();
      assertEquals("POST", captured.method());
      assertEquals(payload, captured.body());
    }
  }

  @Test
  public void deleteWithMapBodyAppendsQueryParams() throws Exception {
    try (RecordingServer server = new RecordingServer("{}")) {
      PSDeliveryClient client = client();
      PSDeliveryActionOptions actionOptions =
          options(server.url(), "/cookie-consent/records", HttpMethodType.DELETE);

      client.getJsonObject(actionOptions, Map.of("id", "42", "mode", "erase"));

      CapturedRequest captured = server.onlyRequest();
      assertEquals("DELETE", captured.method());
      assertTrue(
          captured.query() != null && captured.query().contains("id=42"),
          "expected id query param from the Map body, got query: " + captured.query());
      assertTrue(
          captured.query().contains("mode=erase"),
          "expected mode query param from the Map body, got query: " + captured.query());
    }
  }

  @Test
  public void postWithNullBodyStillWarnsAndSendsEmptyBody() throws Exception {
    try (RecordingServer server = new RecordingServer("{}")) {
      PSDeliveryClient client = client();
      PSDeliveryActionOptions actionOptions =
          options(server.url(), "/comments", HttpMethodType.POST);

      List<String> warnings = captureWarnings(() -> client.push(actionOptions, null, null));

      CapturedRequest captured = server.onlyRequest();
      assertEquals("POST", captured.method());
      assertEquals("", captured.body());
      assertTrue(
          warnings.stream().anyMatch(m -> m.contains("Executing Post Method with null body")),
          "no-body POST must keep the null-body WARN, got: " + warnings);
    }
  }

  @Test
  public void reusedClientClearsBodyOnNoBodyGetCall() throws Exception {
    try (RecordingServer server = new RecordingServer("{}")) {
      PSDeliveryClient client = client();

      client.push(
          options(server.url(), "/comments", HttpMethodType.POST),
          "application/json",
          "{\"first\":true}");
      assertEquals(
          "{}",
          client.getString(options(server.url(), "/comments", HttpMethodType.GET)));

      assertEquals(2, server.requests.size(), "expected two requests, got: " + server.requests);
      assertEquals("{\"first\":true}", server.requests.get(0).body());
      assertEquals("GET", server.requests.get(1).method());
      assertEquals(
          "",
          server.requests.get(1).body(),
          "no-body GET on a reused client must not resend the previous POST body");
    }
  }
}
