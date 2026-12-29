/*
 * Copyright (c) 2025 Intersoft Data Labs, Inc.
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

package com.percussion.delivery.feeds;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.error.PSExceptionUtils;
import com.rometools.rome.io.FeedException;
import jakarta.ws.rs.client.Client;
import jakarta.ws.rs.client.ClientBuilder;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

/**
 * Manual performance probe for a live DTS feeds service (#9329).
 *
 * <p>The original class-level disabled annotation held 100 copy-pasted test methods that each
 * fired one request at a hard-coded {@code localhost:9980} server, and its URL construction was a
 * single quoted literal ({@code "this.URL + ..."}) rather than concatenation, so it could never
 * reach a server. It is restored as one environment-gated test: it only runs when {@code
 * PERC_FEEDS_PERF_URL} (base URL, e.g. {@code http://localhost:9980/}) points at a running feeds
 * service, and is skipped — not disabled — in ordinary CI builds where no service exists. Site,
 * feed, and host names may be overridden with {@code PERC_FEEDS_PERF_SITE}, {@code
 * PERC_FEEDS_PERF_FEED}, and {@code PERC_FEEDS_PERF_HOST}.
 */
@EnabledIfEnvironmentVariable(named = "PERC_FEEDS_PERF_URL", matches = ".+")
public class PSFeedServicePerformanceTest {
  private static final Logger log = LogManager.getLogger(PSFeedServicePerformanceTest.class);

  private static final int REQUEST_COUNT = 100;
  private static final long THRESHOLD_MS = 2000;

  @Test
  public void testFeedServicePerformance() throws Throwable {
    String baseUrl = requiredEnv("PERC_FEEDS_PERF_URL");
    String siteName = envOrDefault("PERC_FEEDS_PERF_SITE", "Site1");
    String feedName = envOrDefault("PERC_FEEDS_PERF_FEED", "feeds1");
    String hostName = envOrDefault("PERC_FEEDS_PERF_HOST", "localhost");
    // Match PSFeedService.getFeed: /feeds/rss/{sitename}/{feedname}/{hostname} producing text/xml
    // (the legacy probe path omitted the hostname segment). URL path segments always use '/'.
    String targetUrl = baseUrl + "feeds/rss/" + siteName + "/" + feedName + "/" + hostName;

    long sumMs = 0;
    try (Client client = ClientBuilder.newClient()) {
      for (int i = 0; i < REQUEST_COUNT; i++) {
        long startMs = System.currentTimeMillis();
        try (Response response = client.target(targetUrl).request(MediaType.TEXT_XML).get()) {
          assertEquals(
              200,
              response.getStatus(),
              "feeds service must answer 200 for " + targetUrl + " (request " + (i + 1) + ")");
          // Drain the body and only then stop the clock, so the measured time includes
          // complete-response transfer, not just headers.
          response.readEntity(String.class);
          sumMs += System.currentTimeMillis() - startMs;
        }
      }
    } catch (Exception e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new FeedException(e.getLocalizedMessage(), e);
    }

    long averageMs = sumMs / REQUEST_COUNT;
    log.info("Average: {} ms over {} requests to {}", averageMs, REQUEST_COUNT, targetUrl);
    assertTrue(averageMs < THRESHOLD_MS, "average response time " + averageMs + "ms >= " + THRESHOLD_MS + "ms");
  }

  private static String requiredEnv(String name) {
    String value = System.getenv(name);
    if (value == null || value.isBlank()) {
      throw new IllegalStateException("Environment variable " + name + " is required");
    }
    return value.endsWith("/") ? value : value + "/";
  }

  private static String envOrDefault(String name, String defaultValue) {
    String value = System.getenv(name);
    return value == null || value.isBlank() ? defaultValue : value;
  }
}
