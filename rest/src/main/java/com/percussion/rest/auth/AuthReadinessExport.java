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
package com.percussion.rest.auth;

/**
 * Rendered, secret-redacted authentication readiness report export (#9566).
 *
 * <p>The adaptor normalizes the requested {@code format} ({@code json} or {@code csv}) and builds
 * the redacted body; {@code AuthReadinessResource} streams that body as an attachment with fixed,
 * safe download headers ({@code Content-Disposition}, {@code Cache-Control: no-store}).
 */
public class AuthReadinessExport {

  /** {@code format=json} — default redacted JSON envelope. */
  public static final String FORMAT_JSON = "json";

  /** {@code format=csv} — RFC 4180 table with spreadsheet-formula neutralization. */
  public static final String FORMAT_CSV = "csv";

  /** Media type for the JSON export body. */
  public static final String MEDIA_TYPE_JSON = "application/json";

  /** Media type for the CSV export body. */
  public static final String MEDIA_TYPE_CSV = "text/csv";

  private String format = FORMAT_JSON;
  private String contentType = MEDIA_TYPE_JSON;
  private String body = "";

  public AuthReadinessExport() {}

  public AuthReadinessExport(String format, String contentType, String body) {
    this.format = format;
    this.contentType = contentType;
    this.body = body == null ? "" : body;
  }

  public String getFormat() {
    return format;
  }

  public void setFormat(String format) {
    this.format = format;
  }

  public String getContentType() {
    return contentType;
  }

  public void setContentType(String contentType) {
    this.contentType = contentType;
  }

  public String getBody() {
    return body;
  }

  public void setBody(String body) {
    this.body = body == null ? "" : body;
  }
}
