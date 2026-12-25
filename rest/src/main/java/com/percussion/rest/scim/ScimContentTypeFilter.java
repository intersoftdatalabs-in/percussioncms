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

import jakarta.annotation.Priority;
import jakarta.ws.rs.Priorities;
import jakarta.ws.rs.container.ContainerRequestContext;
import jakarta.ws.rs.container.ContainerRequestFilter;
import jakarta.ws.rs.container.PreMatching;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.ext.Provider;
import java.io.IOException;

/**
 * Rewrites SCIM {@code application/scim+json} request bodies to {@code application/json} before
 * resource matching (#9124). The stock CXF Jackson provider supports only {@code
 * application/json}, so identity-provider POST/PATCH bodies typed {@code application/scim+json}
 * otherwise fail with HTTP 415; SCIM JSON is identical to plain JSON here. Runs pre-matching at
 * high priority so both {@code @Consumes} matching and reader selection see {@code
 * application/json}. Responses are likewise written as {@code application/json} (see {@link
 * ScimResponses}).
 */
@Provider
@PreMatching
@Priority(Priorities.USER + 100)
public class ScimContentTypeFilter implements ContainerRequestFilter {

  @Override
  public void filter(ContainerRequestContext requestContext) throws IOException {
    MediaType contentType = requestContext.getMediaType();
    if (contentType != null
        && "application".equalsIgnoreCase(contentType.getType())
        && "scim+json".equalsIgnoreCase(contentType.getSubtype())) {
      requestContext
          .getHeaders()
          .putSingle(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON);
    }
  }
}
