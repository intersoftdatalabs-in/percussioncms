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

package com.percussion.services.auth.sso;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Derived SAML 2.0 Service Provider endpoints for one configured provider (#8980).
 *
 * @param entityId SP entityID
 * @param metadataUrl SP metadata URL
 * @param acsUrl Assertion Consumer Service URL (HTTP-POST)
 * @param sloUrl Single Logout Service URL
 */
public record PSSsoSamlSpEndpoints(
    String entityId, String metadataUrl, String acsUrl, String sloUrl) {

  private static final Pattern PROVIDER_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]{0,63}");

  /**
   * Build endpoints from the external base URL and provider id. The base URL must be an absolute
   * http(s) URL with a host, without userinfo, query, or fragment.
   */
  public static PSSsoSamlSpEndpoints forProvider(String baseUrl, String providerId) {
    String base = normalizeBaseUrl(baseUrl);
    String id = providerId == null ? "" : providerId.trim();
    if (!PROVIDER_ID.matcher(id).matches()) {
      throw new IllegalArgumentException("Invalid SAML provider id");
    }
    String entityId = base + "/auth/saml/" + id;
    return new PSSsoSamlSpEndpoints(
        entityId, entityId + "/metadata", entityId + "/acs", entityId + "/slo");
  }

  /** Normalize and validate an external base URL (trailing slash stripped). */
  public static String normalizeBaseUrl(String rawBaseUrl) {
    if (rawBaseUrl == null || rawBaseUrl.isBlank()) {
      throw new IllegalArgumentException("Base URL is required");
    }
    String trimmed = rawBaseUrl.trim();
    while (trimmed.endsWith("/")) {
      trimmed = trimmed.substring(0, trimmed.length() - 1);
    }
    try {
      URI uri = new URI(trimmed);
      String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
      if (!("http".equals(scheme) || "https".equals(scheme))
          || uri.getHost() == null
          || uri.getHost().isBlank()
          || uri.getUserInfo() != null
          || uri.getRawQuery() != null
          || uri.getRawFragment() != null) {
        throw new IllegalArgumentException("Base URL must be an absolute http(s) URL");
      }
      return trimmed;
    } catch (URISyntaxException e) {
      throw new IllegalArgumentException("Base URL must be an absolute http(s) URL", e);
    }
  }
}
