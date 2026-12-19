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

package com.percussion.services.pipeline.http;

import com.percussion.security.validation.URLGlobMatcher;
import com.percussion.security.validation.URLValidation;
import com.percussion.security.validation.URLValidationConfig;
import com.percussion.services.pipeline.PSPipelineIrException;
import java.net.MalformedURLException;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;

/**
 * SSRF fail-closed URL guard for pipeline HTTP datasources: http(s) only, no userinfo, no
 * cloud/metadata hosts, no open redirects. Loopback always passes; non-loopback hosts pass only
 * when allow-listed in {@code server.properties} ({@link PSPipelineHttpHostAllowList#PROP_ALLOWED_HOSTS},
 * parent #1690 §5.2) — unconfigured means loopback only.
 *
 * <p>The bundled local fixture URL {@link #BUNDLED_FIXTURE_URL} is a portable loopback token
 * resolved from the classpath (no live internet).
 */
public final class PSPipelineHttpUrl {

  /** Portable local fixture URL (no port). Resolved from classpath, not fetched from the wire. */
  public static final String BUNDLED_FIXTURE_URL = "http://127.0.0.1/pipeline-http-fixture";

  /** Path of {@link #BUNDLED_FIXTURE_URL}. */
  public static final String BUNDLED_FIXTURE_PATH = "/pipeline-http-fixture";

  /**
   * Portable webhook fixture URL (no port). Resolved from classpath, not fetched from the wire.
   */
  public static final String BUNDLED_WEBHOOK_FIXTURE_URL =
      "http://127.0.0.1/pipeline-webhook-fixture";

  /** Path of {@link #BUNDLED_WEBHOOK_FIXTURE_URL}. */
  public static final String BUNDLED_WEBHOOK_FIXTURE_PATH = "/pipeline-webhook-fixture";

  static final Set<String> LOOPBACK_HOSTS = Set.of("localhost", "127.0.0.1", "::1", "[::1]");

  private PSPipelineHttpUrl() {}

  /**
   * Validate operator-configured HTTP datasource URL.
   *
   * @return validated URL, never {@code null}
   */
  public static URL requireSafe(String urlString) throws PSPipelineIrException {
    return requireSafe(urlString, "HTTP datasource URL");
  }

  /**
   * Validate operator-configured loopback HTTP URL (datasource or webhook).
   *
   * @param label human-readable noun used in fail-closed messages (never null)
   * @return validated URL, never {@code null}
   */
  public static URL requireSafe(String urlString, String label) throws PSPipelineIrException {
    String noun = StringUtils.isBlank(label) ? "HTTP URL" : label.trim();
    String raw = requireRawUrl(urlString, noun);
    URI parsed = parseUri(raw, noun);
    requireHttpScheme(parsed, noun);
    requireNoUserInfo(parsed, noun);
    URL validated = toUrl(raw, noun);
    PSPipelineHttpHostAllowList.Evaluation evaluation = requireAllowedHost(validated, noun);
    validateWithGlobalUrlGuard(validated, evaluation, noun);
    return validated;
  }

  private static String requireRawUrl(String urlString, String noun) throws PSPipelineIrException {
    if (StringUtils.isBlank(urlString)) {
      throw new PSPipelineIrException(noun + " is required");
    }
    String raw = urlString.trim();
    if (raw.indexOf('\0') >= 0) {
      throw new PSPipelineIrException(noun + " must not contain NUL");
    }
    return raw;
  }

  private static URI parseUri(String raw, String noun) throws PSPipelineIrException {
    try {
      return new URI(raw);
    } catch (URISyntaxException e) {
      throw new PSPipelineIrException(noun + " is not a valid URL", e);
    }
  }

  private static void requireHttpScheme(URI parsed, String noun) throws PSPipelineIrException {
    String protocol = parsed.getScheme();
    if (protocol == null
        || (!"http".equalsIgnoreCase(protocol) && !"https".equalsIgnoreCase(protocol))) {
      throw new PSPipelineIrException(
          noun + " must be http or https (loopback or allow-listed host only)");
    }
  }

  private static void requireNoUserInfo(URI parsed, String noun) throws PSPipelineIrException {
    if (parsed.getUserInfo() != null && !parsed.getUserInfo().isBlank()) {
      throw new PSPipelineIrException(
          noun + " must not contain userinfo (no credentials in the URL)");
    }
  }

  private static URL toUrl(String raw, String noun) throws PSPipelineIrException {
    try {
      return new URL(raw);
    } catch (MalformedURLException e) {
      throw new PSPipelineIrException(noun + " is not a valid URL", e);
    }
  }

  /**
   * Host gate (parent #1690 §5.2): loopback always; otherwise the operator allow-list in
   * server.properties (pipeline.http.allowedHosts) must match host + scheme. Unconfigured fails
   * closed to loopback. URLValidation later still hard-blocks metadata hosts and the
   * blockedUrls.properties block-list.
   */
  private static PSPipelineHttpHostAllowList.Evaluation requireAllowedHost(
      URL validated, String noun) throws PSPipelineIrException {
    PSPipelineHttpHostAllowList allowList = PSPipelineHttpHostAllowList.resolve();
    PSPipelineHttpHostAllowList.Evaluation evaluation =
        allowList.evaluate(validated.getProtocol(), validated.getHost());
    if (!evaluation.allowed()) {
      throw new PSPipelineIrException(
          noun
              + " must be loopback or an allow-listed host (server.properties: "
              + PSPipelineHttpHostAllowList.PROP_ALLOWED_HOSTS
              + "). Rejected host: "
              + validated.getHost()
              + " ("
              + evaluation.reason()
              + ")");
    }
    return evaluation;
  }

  private static void validateWithGlobalUrlGuard(
      URL validated, PSPipelineHttpHostAllowList.Evaluation evaluation, String noun)
      throws PSPipelineIrException {
    try {
      URLValidation.validateURL(validated);
    } catch (SecurityException e) {
      // URLValidation's baseline rejects private/nonstandard-port targets unless the legacy
      // allowedUrls.properties globs match. An explicit pipeline.http.allowedHosts entry is
      // the operator's intentional allow for exactly those targets (#8550) — accept it unless
      // the block-list (or the hard metadata deny inside URLValidation, also re-checked by
      // the allow-list evaluation above) says otherwise.
      if (PSPipelineHttpHostAllowList.isHardBlockedHost(validated.getHost())
          || URLValidationConfig.getDefault()
              .matchesBlock(URLGlobMatcher.normalize(validated))) {
        throw new PSPipelineIrException(
            noun + " rejected (SSRF fail-closed): " + e.getMessage(), e);
      }
      if (!evaluation.reason().startsWith("allow-listed by")) {
        throw new PSPipelineIrException(
            noun + " rejected (SSRF fail-closed): " + e.getMessage(), e);
      }
    } catch (IllegalArgumentException e) {
      throw new PSPipelineIrException(
          noun + " rejected (SSRF fail-closed): " + e.getMessage(), e);
    }
  }

  /** True when the URL is the bundled classpath fixture (any loopback host, no port required). */
  public static boolean isBundledFixture(URL url) {
    return isBundledPath(url, BUNDLED_FIXTURE_PATH);
  }

  /** True when the URL is the bundled webhook classpath fixture. */
  public static boolean isBundledWebhookFixture(URL url) {
    return isBundledPath(url, BUNDLED_WEBHOOK_FIXTURE_PATH);
  }

  static boolean isBundledPath(URL url, String expectedPath) {
    if (url == null || expectedPath == null) {
      return false;
    }
    if (!isLiteralLoopback(url.getHost())) {
      return false;
    }
    String path = url.getPath();
    if (path == null) {
      return false;
    }
    String normalized =
        path.endsWith("/") && path.length() > 1 ? path.substring(0, path.length() - 1) : path;
    return expectedPath.equals(normalized);
  }

  static boolean isLiteralLoopback(String host) {
    if (host == null || host.isBlank()) {
      return false;
    }
    String normalized = host.trim().toLowerCase(Locale.ROOT).replace("[", "").replace("]", "");
    return LOOPBACK_HOSTS.contains(normalized)
        || LOOPBACK_HOSTS.contains(host.trim().toLowerCase(Locale.ROOT));
  }

  public static URI toRequestUri(URL validated) throws PSPipelineIrException {
    return toRequestUri(validated, null);
  }

  /**
   * Rebuild a validated URL as a request URI, appending operator-configured query parameters
   * (URL-encoded, blank names skipped). Existing query text on the URL is preserved and new
   * parameters are appended.
   */
  public static URI toRequestUri(URL validated, java.util.Map<String, String> params)
      throws PSPipelineIrException {
    if (validated == null) {
      throw new PSPipelineIrException("HTTP datasource URL is required");
    }
    String protocol = "https".equalsIgnoreCase(validated.getProtocol()) ? "https" : "http";
    String path = validated.getPath();
    if (path == null || path.isBlank()) {
      path = "/";
    }
    StringBuilder query = new StringBuilder();
    if (validated.getQuery() != null && !validated.getQuery().isBlank()) {
      query.append(validated.getQuery());
    }
    if (params != null) {
      for (java.util.Map.Entry<String, String> param : params.entrySet()) {
        if (param == null || param.getKey() == null || param.getValue() == null) {
          continue;
        }
        String name = param.getKey().trim();
        String value = param.getValue().trim();
        if (name.isEmpty()) {
          continue;
        }
        if (query.length() > 0) {
          query.append('&');
        }
        try {
          query
              .append(java.net.URLEncoder.encode(name, StandardCharsets.UTF_8))
              .append('=')
              .append(java.net.URLEncoder.encode(value, StandardCharsets.UTF_8));
        } catch (IllegalArgumentException e) {
          throw new PSPipelineIrException(
              "HTTP datasource query parameter cannot be encoded: " + name, e);
        }
      }
    }
    String queryText = query.length() == 0 ? null : query.toString();
    // Assemble as a string and parse strictly: every part is already encoded (operator query
    // text preserved verbatim, params URLEncoder-encoded above), so the multi-arg URI
    // constructor — which re-escapes '%' — must not be used (double-encoding, Codex P2).
    StringBuilder absolute = new StringBuilder();
    absolute.append(protocol).append("://").append(validated.getHost());
    if (validated.getPort() >= 0) {
      absolute.append(':').append(validated.getPort());
    }
    absolute.append(path);
    if (queryText != null) {
      absolute.append('?').append(queryText);
    }
    try {
      return new URI(absolute.toString());
    } catch (URISyntaxException e) {
      throw new PSPipelineIrException("HTTP datasource URL could not be rebuilt as a request URI", e);
    }
  }

  public static String redact(URL url) {
    if (url == null) {
      return "";
    }
    try {
      return toRequestUri(url).toString();
    } catch (PSPipelineIrException e) {
      return url.getProtocol() + "://" + url.getHost();
    }
  }
}
