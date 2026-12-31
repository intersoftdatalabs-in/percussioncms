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

/**
 * SCIM provisioning failure carrying the HTTP status, {@code scimType}, and detail that the
 * resources serialize as a {@link ScimError} body (RFC 7644 section 3.12). Adaptors throw this for
 * every expected client-visible failure (401 invalid bearer, 404 unknown id, 409 duplicate user,
 * 400 invalid filter/value/path, 412 stale If-Match); unexpected failures surface as 500.
 */
public class ScimException extends RuntimeException {

  private final int httpStatus;
  private final String scimType;
  private final long retryAfterSeconds;

  public ScimException(int httpStatus, String scimType, String detail) {
    this(httpStatus, scimType, detail, 0L);
  }

  /**
   * @param retryAfterSeconds when positive, emitted as the {@code Retry-After} response header
   *     (used for HTTP 429 throttling responses)
   */
  public ScimException(
      int httpStatus, String scimType, String detail, long retryAfterSeconds) {
    super(detail);
    this.httpStatus = httpStatus;
    this.scimType = scimType;
    this.retryAfterSeconds = Math.max(0L, retryAfterSeconds);
  }

  public static ScimException unauthenticated() {
    return new ScimException(401, null, "Bearer token missing, invalid, or SCIM provisioning disabled");
  }

  /**
   * 429 Too Many Requests: SCIM request or failed-authentication rate limit exceeded (#9708). The
   * {@code retryAfterSeconds} value is emitted as the {@code Retry-After} header.
   */
  public static ScimException rateLimited(long retryAfterSeconds, String detail) {
    return new ScimException(429, null, detail, retryAfterSeconds);
  }

  /**
   * 403 Forbidden: the bearer token is valid and unexpired but lacks the scope required by the
   * endpoint (#9366).
   */
  public static ScimException forbiddenScope(String requiredScope) {
    return new ScimException(403, null, "Bearer token lacks required scope: " + requiredScope);
  }

  public static ScimException notFound(String detail) {
    return new ScimException(404, null, detail);
  }

  public static ScimException invalidValue(String detail) {
    return new ScimException(400, "invalidValue", detail);
  }

  public static ScimException invalidFilter(String detail) {
    return new ScimException(400, "invalidFilter", detail);
  }

  public static ScimException invalidPath(String detail) {
    return new ScimException(400, "invalidPath", detail);
  }

  public static ScimException uniqueness(String detail) {
    return new ScimException(409, "uniqueness", detail);
  }

  /** 412 Precondition Failed: an {@code If-Match} header did not match the current ETag. */
  public static ScimException preconditionFailed(String detail) {
    return new ScimException(412, null, detail);
  }

  public int getHttpStatus() {
    return httpStatus;
  }

  public String getScimType() {
    return scimType;
  }

  /** Seconds a throttled client should wait before retrying; {@code 0} when not applicable. */
  public long getRetryAfterSeconds() {
    return retryAfterSeconds;
  }

  public ScimError toError() {
    return new ScimError(httpStatus, scimType, getMessage());
  }
}
