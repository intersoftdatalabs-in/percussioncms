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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.delivery.client.IPSDeliveryClient.HttpMethodType;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryActionOptions;
import com.percussion.delivery.client.IPSDeliveryClient.PSDeliveryClientException;
import com.percussion.delivery.data.PSDeliveryInfo;
import java.io.IOException;
import java.net.ServerSocket;
import org.junit.jupiter.api.Test;

/**
 * Transport-failure behavior for {@link PSDeliveryClient} (#8449): an unreachable delivery
 * server (CMS-only cell, no DTS) must surface the transport exception itself from the
 * entity-enclosing (POST/PUT) path — not a second, misleading "Error in trying to set the
 * request body" wrapper with the cause discarded. Callers doing optional enrichment set
 * {@link PSDeliveryClient#setQuietTransportFailures(boolean)} so the client logs at WARN
 * and the caller reports the degradation once.
 */
public class PSDeliveryClientTransportFailureTest {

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
      throws IOException {
    PSDeliveryClient client = new PSDeliveryClient(0, 2000, 2000);
    client.setQuietTransportFailures(true);
    // Bypass the Spring proxy-config locator (no application context in unit tests);
    // an empty config means "no proxy", the production default shape.
    client.setProxyConfig(new com.percussion.proxyconfig.data.PSProxyConfig());
    PSDeliveryActionOptions options =
        new PSDeliveryActionOptions(
            unreachableInfo(),
            "/perc-comments-services/comment/pageswithcomments/Site",
            HttpMethodType.POST,
            true);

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
}
