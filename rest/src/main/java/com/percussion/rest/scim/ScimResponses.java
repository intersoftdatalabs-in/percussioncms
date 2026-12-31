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

package com.percussion.rest.scim;

import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/** Shared SCIM response mapping: {@link ScimException} to error schema, failures to 500. */
final class ScimResponses {

  static final String SCIM_JSON = "application/scim+json";

  /**
   * Media type actually written on responses. The CXF Jackson provider has no writer for {@code
   * application/scim+json} (write fails with a 400 mapper error in the QA cell), so resources
   * negotiate {@code application/scim+json} via {@code @Produces} but serialize as {@code
   * application/json}, which every SCIM client accepts.
   */
  static final String WIRE_JSON = MediaType.APPLICATION_JSON;

  private static final Logger log = LogManager.getLogger(ScimResponses.class);

  private ScimResponses() {}

  static Response error(ScimException e) {
    Response.ResponseBuilder builder =
        Response.status(e.getHttpStatus())
            .type(WIRE_JSON)
            .entity(e.toError());
    if (e.getHttpStatus() == 401) {
      builder.header("WWW-Authenticate", "Bearer");
    }
    if (e.getHttpStatus() == 429 && e.getRetryAfterSeconds() > 0) {
      builder.header("Retry-After", Long.toString(e.getRetryAfterSeconds()));
    }
    return builder.build();
  }

  static Response serverError(RuntimeException e) {
    log.error("SCIM provisioning failure", e);
    return Response.status(500)
        .type(WIRE_JSON)
        .entity(new ScimError(500, null, "Internal provisioning error"))
        .build();
  }

  /** {@code 304 Not Modified} with the current ETag and no body (#9486, RFC 9110 section 15.4.5). */
  static Response notModified(String etag) {
    Response.ResponseBuilder builder = Response.notModified();
    if (etag != null) {
      builder.header("ETag", etag);
    }
    return builder.build();
  }
}
