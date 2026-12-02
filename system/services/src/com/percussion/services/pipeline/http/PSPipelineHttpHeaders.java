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
 */

package com.percussion.services.pipeline.http;

import com.percussion.services.pipeline.PSPipelineIrException;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Persist- and execute-time rules for REST datasource request headers, query parameters, and the
 * response-path selector (Slice C part 2, parent #1690).
 *
 * <p>Fail-closed: blank maps are empty, blank response paths keep the whole-document heuristic;
 * everything else must satisfy the allow-lists below. Credential-bearing and hop-by-hop headers
 * are never sent (loopback-only slice — no secrets on the wire). Throws {@link
 * PSPipelineIrException}; the REST layer maps these to 400.
 */
public final class PSPipelineHttpHeaders {

  /** Cap on operator-configured HTTP headers / query parameters per REST backend tank. */
  public static final int MAX_ENTRIES = 32;

  /** Cap on a single HTTP header / query-parameter name. */
  public static final int MAX_NAME_CHARS = 64;

  /** Cap on a single HTTP header value / query-parameter value. */
  public static final int MAX_VALUE_CHARS = 1024;

  /** Allow-list for header names: RFC 9110 token characters with letters/digits. */
  public static final Pattern HEADER_NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9-]*");

  /** Allow-list for query-parameter names (scalar, URL-encoded at execute time). */
  public static final Pattern PARAM_NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]*");
  /**
   * Header names never sent on a REST backend tank: credential/user-state headers plus hop-by-hop
   * and framing headers the runtime must control.
   */
  public static final Set<String> BLOCKED_HEADERS =
      Set.of(
          "authorization",
          "proxy-authenticate",
          "proxy-authorization",
          "cookie",
          "cookie2",
          "set-cookie",
          "set-cookie2",
          "host",
          "content-length",
          "transfer-encoding",
          "connection",
          "keep-alive",
          "upgrade",
          "te",
          "trailer",
          "expect");

  private PSPipelineHttpHeaders() {}

  /**
   * Normalize request headers fail-closed. Order is preserved; stored names and values are
   * trimmed.
   */
  public static Map<String, String> normalizeHeaders(Map<String, String> headers)
      throws PSPipelineIrException {
    if (headers == null || headers.isEmpty()) {
      return new LinkedHashMap<>();
    }
    if (headers.size() > MAX_ENTRIES) {
      throw new PSPipelineIrException(
          "HTTP backend tank allows at most " + MAX_ENTRIES + " headers");
    }
    Map<String, String> ordered = new LinkedHashMap<>();
    for (Map.Entry<String, String> entry : headers.entrySet()) {
      String name = entry != null && entry.getKey() != null ? entry.getKey().trim() : "";
      String value = entry != null && entry.getValue() != null ? entry.getValue().trim() : "";
      if (name.isEmpty()) {
        throw new PSPipelineIrException("HTTP backend tank header name is blank");
      }
      if (name.length() > MAX_NAME_CHARS || !HEADER_NAME.matcher(name).matches()) {
        throw new PSPipelineIrException(
            "HTTP backend tank header name is not allowed: " + name);
      }
      if (BLOCKED_HEADERS.contains(name.toLowerCase(Locale.ROOT))) {
        throw new PSPipelineIrException("HTTP backend tank header is not allowed: " + name);
      }
      requireHeaderValue(name, value);
      ordered.put(name, value);
    }
    return ordered;
  }

  /**
   * Normalize query parameters fail-closed. Values stay literal strings (URL-encoded at execute
   * time). Order is preserved; stored names and values are trimmed.
   */
  public static Map<String, String> normalizeParams(Map<String, String> params)
      throws PSPipelineIrException {
    if (params == null || params.isEmpty()) {
      return new LinkedHashMap<>();
    }
    if (params.size() > MAX_ENTRIES) {
      throw new PSPipelineIrException(
          "HTTP backend tank allows at most " + MAX_ENTRIES + " query parameters");
    }
    Map<String, String> ordered = new LinkedHashMap<>();
    for (Map.Entry<String, String> entry : params.entrySet()) {
      String name = entry != null && entry.getKey() != null ? entry.getKey().trim() : "";
      String value = entry != null && entry.getValue() != null ? entry.getValue().trim() : "";
      if (name.isEmpty()) {
        throw new PSPipelineIrException("HTTP backend tank query parameter name is blank");
      }
      if (name.length() > MAX_NAME_CHARS || !PARAM_NAME.matcher(name).matches()) {
        throw new PSPipelineIrException(
            "HTTP backend tank query parameter name is not allowed: " + name);
      }
      if (value.length() > MAX_VALUE_CHARS || value.indexOf(0) >= 0) {
        throw new PSPipelineIrException(
            "HTTP backend tank query parameter value is not allowed: " + name);
      }
      ordered.put(name, value);
    }
    return ordered;
  }

  /**
   * Normalize the response path fail-closed: blank keeps the whole-document heuristic ({@code
   * null}); anything else must satisfy the dotted-JSON allow-list.
   */
  public static String normalizeResponsePath(String responsePath) throws PSPipelineIrException {
    if (responsePath == null || responsePath.isBlank()) {
      return null;
    }
    String path = responsePath.trim();
    if (!PSPipelineHttpResponsePath.isAllowed(path)) {
      throw new PSPipelineIrException(
          "HTTP backend tank responsePath must be a dotted JSON path like $.data.items");
    }
    return path;
  }

  private static void requireHeaderValue(String name, String value) throws PSPipelineIrException {
    if (value.isEmpty()) {
      throw new PSPipelineIrException("HTTP backend tank header value is blank: " + name);
    }
    if (value.length() > MAX_VALUE_CHARS || !isAsciiHeaderValue(value)) {
      throw new PSPipelineIrException("HTTP backend tank header value is not allowed: " + name);
    }
  }

  /**
   * Single definition of wire-safe header names (RFC 9110 token, ASCII only). The HTTP adapter
   * applies the same predicate at execute time; persist and execute agree by construction.
   */
  public static boolean isAsciiHeaderName(String name) {
    if (name == null || name.isEmpty()) {
      return false;
    }
    for (int i = 0; i < name.length(); i++) {
      char c = name.charAt(i);
      if (c < '!' || c > '~' || c == ':') {
        return false;
      }
    }
    return true;
  }

  /**
   * Single definition of wire-safe header values: HT, 0x20–0x7E, and 0x80–0xFF only. Java 21
   * {@code HttpRequest.Builder.header()} rejects other CTLs, DEL, NUL, and anything above
   * U+00FF on the wire, so persist rejects them first — a saved tank is always executable.
   * The HTTP adapter applies the same predicate at execute time.
   */
  public static boolean isAsciiHeaderValue(String value) {
    if (value == null || value.isEmpty()) {
      return false;
    }
    for (int i = 0; i < value.length(); i++) {
      char c = value.charAt(i);
      if ((c < ' ' && c != '\t') || c == 127 || c > 255) {
        return false;
      }
    }
    return true;
  }
}
