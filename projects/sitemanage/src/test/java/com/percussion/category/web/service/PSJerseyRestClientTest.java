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
package com.percussion.category.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.category.web.service.PSJerseyRestClient.HTTPBasicAuthFilter;
import jakarta.ws.rs.client.ClientRequestContext;
import jakarta.ws.rs.core.MultivaluedHashMap;
import jakarta.ws.rs.core.MultivaluedMap;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): restored hermetic coverage for the test-side {@link PSJerseyRestClient}
 * helper (previously a disabled placeholder). Verifies path assembly and the basic-auth request
 * filter without contacting a live CMS.
 */
class PSJerseyRestClientTest {

  @Test
  void concatPath_joinsBaseUrlAndSlashNormalizedSegments() {
    var client = new PSJerseyRestClient();

    assertEquals(
        "http://localhost:9992/Rhythmyx/services/categorymanagement/category/all/site1",
        client.concatPath("/services/categorymanagement/category", "all", "/site1"));
    assertEquals(
        "http://localhost:9992/Rhythmyx/services/categorymanagement/category/all/site1",
        client.concatPath("/services/categorymanagement/category/", "/all/", "/site1"));
  }

  @Test
  void concatPath_rejectsBlankStartAndEmptyEndPaths() {
    var client = new PSJerseyRestClient();

    assertThrows(IllegalArgumentException.class, () -> client.concatPath("  ", "all"));
    assertThrows(IllegalArgumentException.class, () -> client.concatPath("/services"));
  }

  @Test
  void basicAuthFilter_addsBasicAuthorizationHeader() throws Exception {
    ClientRequestContext context = mock(ClientRequestContext.class);
    MultivaluedMap<String, Object> headers = new MultivaluedHashMap<>();
    when(context.getHeaders()).thenReturn(headers);
    var filter = new HTTPBasicAuthFilter("Admin", "demo");

    filter.filter(context);

    String expected =
        "BASIC "
            + Base64.getEncoder()
                .encodeToString("Admin:demo".getBytes(StandardCharsets.UTF_8));
    assertEquals(expected, headers.getFirst("Authorization"));
  }

}
