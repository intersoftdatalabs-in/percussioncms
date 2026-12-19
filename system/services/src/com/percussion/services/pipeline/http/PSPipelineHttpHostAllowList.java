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

import com.percussion.server.PSServer;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * Operator-configured host allow-list for pipeline HTTP datasources and webhook hooks (parent
 * #1690, §5.2 / Scenario P4).
 *
 * <p>Governed by the {@code server.properties} key {@link #PROP_ALLOWED_HOSTS}. When the key is
 * unconfigured (or every entry is invalid) the list fails closed to loopback hosts only — the
 * historical behavior. Configured entries extend loopback (loopback is always allowed); each
 * entry is a hostname ({@code erp.example}), a wildcard suffix ({@code *.corp.example}), an IPv4
 * literal, an IPv4 CIDR ({@code 10.0.0.0/8}), or any of those pinned to a scheme ({@code
 * https://erp.example}, {@code http://10.0.0.5}). A bare (unpinned) entry matches only {@code
 * https} for non-loopback targets (SSRF-safe scheme posture); a scheme-pinned entry matches only
 * that scheme. The catch-all CIDR {@code 0.0.0.0/0} and a bare {@code *} are rejected as invalid.
 * Hard-blocked cloud-metadata hosts are refused even when an entry would match them.
 *
 * <p>Matching is literal-only: hostnames are compared case-insensitively without DNS resolution
 * and CIDRs match only IPv4 literals, so allow checks never trigger network lookups. IPv6
 * literals other than loopback are not matched by CIDR entries.
 */
public final class PSPipelineHttpHostAllowList {

  /** {@code server.properties} key holding the comma/semicolon separated host allow-list. */
  public static final String PROP_ALLOWED_HOSTS = "pipeline.http.allowedHosts";

  private static final Pattern HOSTNAME =
      Pattern.compile("[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+");
  private static final Pattern IPV4 = Pattern.compile("\\d{1,3}(\\.\\d{1,3}){3}");

  private static final java.util.Set<String> HARD_BLOCKED =
      java.util.Set.of("0.0.0.0", "169.254.169.254", "169.254.169.253", "metadata.google.internal");

  /** One validated allow-list entry. {@code scheme} is {@code null} when unpinned. */
  public record Entry(String scheme, String pattern, boolean wildcard, boolean cidr, int prefixBits) {

    /** Canonical display form reported by diagnostics. */
    public String describe() {
      StringBuilder sb = new StringBuilder();
      if (scheme != null) {
        sb.append(scheme).append("://");
      }
      if (wildcard) {
        sb.append("*.");
      }
      sb.append(pattern);
      if (cidr) {
        sb.append('/').append(prefixBits);
      }
      return sb.toString();
    }
  }

  /** Outcome of evaluating one candidate URL/host against the effective allow-list. */
  public record Evaluation(boolean allowed, String host, String scheme, String reason) {}

  private final List<Entry> entries;
  private final List<String> invalidEntries;

  private PSPipelineHttpHostAllowList(List<Entry> entries, List<String> invalidEntries) {
    this.entries = List.copyOf(entries);
    this.invalidEntries = List.copyOf(invalidEntries);
  }

  /** Effective allow-list from {@code server.properties} via {@link PSServer#getProperty}. */
  public static PSPipelineHttpHostAllowList resolve() {
    return resolve(() -> safeServerProperty());
  }

  /** Effective allow-list from the supplied raw property value (tests). */
  public static PSPipelineHttpHostAllowList resolve(Supplier<String> rawSupplier) {
    String raw = rawSupplier != null ? rawSupplier.get() : null;
    return parse(raw);
  }

  /**
   * Parse a raw {@link #PROP_ALLOWED_HOSTS} value. Separators are commas and semicolons. Invalid
   * entries are collected (never matched) so diagnostics can report operator mistakes while the
   * effective list stays fail-closed.
   */
  public static PSPipelineHttpHostAllowList parse(String raw) {
    List<Entry> entries = new ArrayList<>();
    List<String> invalid = new ArrayList<>();
    if (raw != null) {
      for (String token : raw.split("[,;]")) {
        String value = token != null ? token.trim() : "";
        if (value.isEmpty()) {
          continue;
        }
        Entry entry = parseEntry(value);
        if (entry == null) {
          invalid.add(value);
        } else {
          entries.add(entry);
        }
      }
    }
    return new PSPipelineHttpHostAllowList(entries, invalid);
  }

  private static String safeServerProperty() {
    try {
      return PSServer.getProperty(PROP_ALLOWED_HOSTS);
    } catch (RuntimeException e) {
      // Server not initialized (unit tests / early bootstrap): fail closed to loopback.
      return null;
    }
  }

  /** Valid entries in declaration order (never {@code null}). */
  public List<Entry> getEntries() {
    return entries;
  }

  /** Display forms of the valid entries, in declaration order. */
  public List<String> describeEntries() {
    List<String> out = new ArrayList<>(entries.size());
    for (Entry entry : entries) {
      out.add(entry.describe());
    }
    return out;
  }

  /** Raw tokens rejected as invalid (never matched), in declaration order. */
  public List<String> getInvalidEntries() {
    return invalidEntries;
  }

  /** True when at least one valid operator entry is configured. */
  public boolean isConfigured() {
    return !entries.isEmpty();
  }

  /** True when no valid entry is configured (loopback-only fail-closed mode). */
  public boolean isLoopbackOnly() {
    return entries.isEmpty();
  }

  /** True when the host is hard-blocked (cloud metadata / unspecified) regardless of entries. */
  public static boolean isHardBlockedHost(String host) {
    String normalized = normalizeHost(host);
    if (normalized == null) {
      return false;
    }
    if (HARD_BLOCKED.contains(normalized)) {
      return true;
    }
    // Whole link-local range (169.254.0.0/16) hosts cloud metadata endpoints beyond the exact
    // AWS/GCP addresses above; 100.100.100.100 is the Alibaba metadata service. Never fetchable.
    long[] ip = parseIpv4(normalized);
    if (ip == null) {
      return false;
    }
    long firstTwoOctets = ip[0] >>> 16;
    return firstTwoOctets == ((169L << 8) | 254L) || ip[0] == ((100L << 24) | (100L << 16) | (100L << 8) | 100L);
  }

  /**
   * Evaluate a full URL string (scheme + host) for diagnostics. Syntax problems yield {@code
   * allowed=false} with the reason named; this method never throws.
   */
  public Evaluation evaluateUrl(String urlString) {
    if (urlString == null || urlString.isBlank()) {
      return new Evaluation(false, "", "", "URL is required");
    }
    URI parsed;
    try {
      parsed = new URI(urlString.trim());
    } catch (URISyntaxException e) {
      return new Evaluation(false, "", "", "URL is not valid");
    }
    String scheme = parsed.getScheme() != null ? parsed.getScheme().toLowerCase(Locale.ROOT) : "";
    if (!"http".equals(scheme) && !"https".equals(scheme)) {
      return new Evaluation(false, normalizeHost(parsed.getHost()), scheme, "scheme must be http or https");
    }
    if (parsed.getUserInfo() != null && !parsed.getUserInfo().isBlank()) {
      return new Evaluation(false, normalizeHost(parsed.getHost()), scheme, "userinfo is not allowed");
    }
    return evaluate(scheme, parsed.getHost());
  }

  /** Evaluate a bare host (no scheme): non-loopback matches require a scheme-pinned or bare entry. */
  public Evaluation evaluateHost(String host) {
    return evaluate(null, host);
  }

  Evaluation evaluate(String scheme, String rawHost) {
    String host = normalizeHost(rawHost);
    if (host == null || host.isEmpty()) {
      return new Evaluation(false, "", scheme != null ? scheme : "", "host is required");
    }
    if (isHardBlockedHost(host)) {
      return new Evaluation(false, host, scheme != null ? scheme : "", "host is a reserved/metadata address");
    }
    if (PSPipelineHttpUrl.isLiteralLoopback(host)) {
      return new Evaluation(true, host, scheme != null ? scheme : "", "loopback host");
    }
    // Scan every matching entry: a scheme mismatch on one entry must not shadow a later entry
    // that permits this scheme (declaration order must not change the verdict).
    String schemeMismatchReason = null;
    for (Entry entry : entries) {
      if (!matchesHost(entry, host)) {
        continue;
      }
      if (scheme == null) {
        return new Evaluation(
            true, host, "", "allow-listed by " + entry.describe() + " (scheme not checked for a bare host)");
      }
      if (entry.scheme() == null) {
        if ("https".equals(scheme)) {
          return new Evaluation(true, host, scheme, "allow-listed by " + entry.describe());
        }
        if (schemeMismatchReason == null) {
          schemeMismatchReason =
              "non-loopback host "
                  + entry.describe()
                  + " requires https (pin http:// in the allow-list to allow http)";
        }
        continue;
      }
      if (entry.scheme().equals(scheme)) {
        return new Evaluation(true, host, scheme, "allow-listed by " + entry.describe());
      }
      if (schemeMismatchReason == null) {
        schemeMismatchReason =
            "allow-list entry "
                + entry.describe()
                + " pins scheme "
                + entry.scheme()
                + " but URL uses "
                + scheme;
      }
    }
    if (schemeMismatchReason != null) {
      return new Evaluation(false, host, scheme, schemeMismatchReason);
    }
    if (isConfigured()) {
      return new Evaluation(false, host, scheme != null ? scheme : "", "host is not in pipeline.http.allowedHosts");
    }
    return new Evaluation(
        false, host, scheme != null ? scheme : "", "loopback only (pipeline.http.allowedHosts unconfigured)");
  }

  /**
   * True when {@code scheme}/{@code host} may be fetched: loopback always; otherwise a valid
   * entry must match the host and the scheme rule (bare entries require https).
   */
  public boolean isAllowed(String scheme, String host) {
    return evaluate(scheme, host).allowed();
  }

  static boolean matchesHost(Entry entry, String normalizedHost) {
    Objects.requireNonNull(entry, "entry");
    if (entry.cidr()) {
      return cidrMatches(entry.pattern(), entry.prefixBits(), normalizedHost);
    }
    if (entry.wildcard()) {
      String suffix = "." + entry.pattern();
      if (!normalizedHost.endsWith(suffix)) {
        return false;
      }
      String prefix = normalizedHost.substring(0, normalizedHost.length() - suffix.length());
      return !prefix.isEmpty() && !prefix.startsWith(".") && !prefix.endsWith(".");
    }
    return entry.pattern().equals(normalizedHost);
  }

  private static boolean cidrMatches(String network, int prefixBits, String host) {
    long[] wanted = parseIpv4(host);
    long[] base = parseIpv4(network);
    if (wanted == null || base == null) {
      return false;
    }
    if (prefixBits == 0) {
      return false;
    }
    long mask = prefixBits == 32 ? 0xFFFFFFFFL : (0xFFFFFFFFL << (32 - prefixBits)) & 0xFFFFFFFFL;
    return (wanted[0] & mask) == (base[0] & mask);
  }

  private static Entry parseEntry(String token) {
    String value = token;
    String scheme = null;
    int schemeSep = value.indexOf("://");
    if (schemeSep > 0) {
      String candidate = value.substring(0, schemeSep).toLowerCase(Locale.ROOT);
      if (!"http".equals(candidate) && !"https".equals(candidate)) {
        return null;
      }
      scheme = candidate;
      value = value.substring(schemeSep + 3);
    }
    if (value.isEmpty() || value.contains(" ") || value.contains("@") || value.contains("?")
        || value.contains("#") || value.contains("[") || value.contains("]")) {
      return null;
    }
    // A slash is only legal as the CIDR separator; anything else (paths) is invalid.
    if (value.contains("/") && !value.matches("[^/]+/\\d{1,2}")) {
      return null;
    }
    String lower = value.toLowerCase(Locale.ROOT);
    if (lower.contains("/")) {
      String[] parts = lower.split("/", -1);
      if (parts.length != 2) {
        return null;
      }
      long[] ip = parseIpv4(parts[0]);
      if (ip == null) {
        return null;
      }
      int prefix;
      try {
        prefix = Integer.parseInt(parts[1]);
      } catch (NumberFormatException e) {
        return null;
      }
      if (prefix < 1 || prefix > 32) {
        return null;
      }
      return new Entry(scheme, parts[0], false, true, prefix);
    }
    boolean wildcard = lower.startsWith("*.");
    String pattern = wildcard ? lower.substring(2) : lower;
    if (pattern.isEmpty() || pattern.contains("*")) {
      return null;
    }
    if (pattern.endsWith(".")) {
      pattern = pattern.substring(0, pattern.length() - 1);
    }
    if (!HOSTNAME.matcher(pattern).matches() && parseIpv4(pattern) == null
        && !"localhost".equals(pattern)) {
      return null;
    }
    if (wildcard && parseIpv4(pattern) != null) {
      return null;
    }
    return new Entry(scheme, pattern, wildcard, false, -1);
  }

  private static long[] parseIpv4(String value) {
    if (value == null || !IPV4.matcher(value).matches()) {
      return null;
    }
    String[] parts = value.split("\\.");
    long address = 0;
    for (String part : parts) {
      int octet;
      try {
        octet = Integer.parseInt(part);
      } catch (NumberFormatException e) {
        return null;
      }
      if (octet < 0 || octet > 255) {
        return null;
      }
      address = (address << 8) | octet;
    }
    return new long[] {address};
  }

  static String normalizeHost(String host) {
    if (host == null) {
      return null;
    }
    String normalized = host.trim().toLowerCase(Locale.ROOT).replace("[", "").replace("]", "");
    if (normalized.endsWith(".")) {
      normalized = normalized.substring(0, normalized.length() - 1);
    }
    return normalized;
  }

  /** Package-visible for tests that stub the server properties supplier. */
  static Supplier<String> serverPropertySupplier() {
    return PSPipelineHttpHostAllowList::safeServerProperty;
  }
}
