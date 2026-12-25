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

package com.percussion.rest.scim;

import static org.junit.jupiter.api.Assertions.assertEquals;

import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.MultivaluedHashMap;
import jakarta.ws.rs.core.MultivaluedMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/**
 * {@code application/scim+json} bodies are rewritten to {@code application/json} pre-matching so
 * the stock Jackson provider/consumes matching accept SCIM client payloads (#9124); other media
 * types are untouched.
 */
@Tag("UnitTest")
public class ScimContentTypeFilterTest {

  private final ScimContentTypeFilter filter = new ScimContentTypeFilter();

  private ContainerRequestContext contextFor(MediaType mediaType, MultivaluedMap<String, String> headers) {
    ContainerRequestContext ctx = Mockito.mock(ContainerRequestContext.class);
    Mockito.when(ctx.getMediaType()).thenReturn(mediaType);
    Mockito.when(ctx.getHeaders()).thenReturn(headers);
    return ctx;
  }

  @Test
  public void rewritesScimJsonToApplicationJson() throws Exception {
    MultivaluedMap<String, String> headers = new MultivaluedHashMap<>();
    headers.putSingle(HttpHeaders.CONTENT_TYPE, "application/scim+json");

    filter.filter(contextFor(new MediaType("application", "scim+json"), headers));

    assertEquals(MediaType.APPLICATION_JSON, headers.getFirst(HttpHeaders.CONTENT_TYPE));
  }

  @Test
  public void leavesOtherMediaTypesUntouched() throws Exception {
    MultivaluedMap<String, String> headers = new MultivaluedHashMap<>();
    headers.putSingle(HttpHeaders.CONTENT_TYPE, "application/json");

    filter.filter(contextFor(MediaType.APPLICATION_JSON_TYPE, headers));
    assertEquals("application/json", headers.getFirst(HttpHeaders.CONTENT_TYPE));

    filter.filter(contextFor(null, headers));
    assertEquals("application/json", headers.getFirst(HttpHeaders.CONTENT_TYPE));
  }
}
