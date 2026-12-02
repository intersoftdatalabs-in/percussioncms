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

import com.percussion.services.pipeline.PSPipelineIrException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Dotted JSON response-path selector for the REST datasource adapter (Slice C part 2, parent
 * #1690): picks the records node out of a remote document, e.g. {@code $.data.items} or {@code
 * $.rows[0].items}.
 *
 * <p>Fail-closed: blank means "whole document" (handled by the adapter's whole-document
 * heuristic); malformed paths, missing nodes, and non-container selections are {@link
 * PSPipelineIrException}. Only plain object member steps and non-negative array indexes are
 * supported — no wildcards, filters, or recursive descent.
 */
public final class PSPipelineHttpResponsePath {

  /**
   * Persist-time allow-list for response paths: {@code $} followed by one or more {@code
   * .member} steps, each optionally followed by non-negative {@code [index]} selectors.
   */
  static final Pattern PATH_PATTERN =
      Pattern.compile("\\$(\\.[A-Za-z_][A-Za-z0-9_]*((\\[\\d+\\])*))+");

  private static final int MAX_SEGMENTS = 16;
  private static final int MAX_PATH_CHARS = 256;

  private PSPipelineHttpResponsePath() {}

  /**
   * True when the path text satisfies the persist-time allow-list (fail-closed validation).
   * Delegates to the execution parser so persist and execute agree by construction: anything
   * accepted here selects on a document.
   */
  public static boolean isAllowed(String responsePath) {
    if (responsePath == null || responsePath.isBlank()) {
      return false;
    }
    String path = responsePath.trim();
    if (path.length() > MAX_PATH_CHARS) {
      return false;
    }
    if (!PATH_PATTERN.matcher(path).matches()) {
      return false;
    }
    try {
      parse(path);
    } catch (PSPipelineIrException e) {
      return false;
    }
    return true;
  }

  /**
   * Select the records node addressed by {@code responsePath} inside {@code root}.
   *
   * @param root parsed JSON document ({@link JSONObject} or {@link JSONArray}), never {@code
   *     null}
   * @param responsePath dotted path such as {@code $.data.items}; blank returns {@code root}
   * @return the selected node (may be {@link JSONObject}, {@link JSONArray}, or a scalar)
   */
  public static Object select(Object root, String responsePath) throws PSPipelineIrException {
    if (root == null) {
      throw new PSPipelineIrException("HTTP datasource JSON document is empty");
    }
    if (responsePath == null || responsePath.isBlank()) {
      return root;
    }
    String path = responsePath.trim();
    if (!isAllowed(path)) {
      throw new PSPipelineIrException(
          "HTTP datasource responsePath is not an allowed dotted JSON path: " + path);
    }
    List<Step> steps = parse(path);
    Object current = root;
    StringBuilder trail = new StringBuilder("$");
    for (Step step : steps) {
      trail.append('.').append(step.member);
      if (!(current instanceof JSONObject obj)) {
        throw new PSPipelineIrException(
            "HTTP datasource responsePath does not match the document at '" + trail + "'");
      }
      if (!obj.has(step.member)) {
        throw new PSPipelineIrException(
            "HTTP datasource responsePath member not found at '" + trail + "'");
      }
      current = readMember(obj, step.member, trail.toString());
      for (int index : step.indexes) {
        trail.append('[').append(index).append(']');
        if (!(current instanceof JSONArray array)) {
          throw new PSPipelineIrException(
              "HTTP datasource responsePath is not an array at '" + trail + "'");
        }
        if (index < 0 || index >= array.length()) {
          throw new PSPipelineIrException(
              "HTTP datasource responsePath index out of range at '" + trail + "'");
        }
        try {
          current = array.get(index);
        } catch (JSONException e) {
          throw new PSPipelineIrException(
              "HTTP datasource responsePath cannot be read at '" + trail + "'", e);
        }
      }
    }
    return current;
  }

  private static Object readMember(JSONObject obj, String member, String trail)
      throws PSPipelineIrException {
    try {
      return obj.get(member);
    } catch (JSONException e) {
      throw new PSPipelineIrException(
          "HTTP datasource responsePath cannot be read at '" + trail + "'", e);
    }
  }

  private static List<Step> parse(String path) throws PSPipelineIrException {
    // Strip the leading "$."; each remaining dot-segment is a member with optional [n] suffixes.
    String rest = path.substring(2);
    String[] raw = rest.split("\\.", -1);
    if (raw.length == 0 || raw.length > MAX_SEGMENTS) {
      throw new PSPipelineIrException("HTTP datasource responsePath has too many segments");
    }
    List<Step> steps = new ArrayList<>();
    for (String segment : raw) {
      steps.add(parseSegment(segment));
    }
    return steps;
  }

  private static Step parseSegment(String segment) throws PSPipelineIrException {
    int bracket = segment.indexOf('[');
    String member = bracket < 0 ? segment : segment.substring(0, bracket);
    if (member.isEmpty() || !member.matches("[A-Za-z_][A-Za-z0-9_]*")) {
      throw new PSPipelineIrException(
          "HTTP datasource responsePath has an invalid member: " + segment);
    }
    List<Integer> indexes = new ArrayList<>();
    int cursor = bracket < 0 ? segment.length() : bracket;
    while (cursor < segment.length()) {
      if (segment.charAt(cursor) != '[') {
        throw new PSPipelineIrException(
            "HTTP datasource responsePath has an invalid index: " + segment);
      }
      int close = segment.indexOf(']', cursor);
      if (close < 0) {
        throw new PSPipelineIrException(
            "HTTP datasource responsePath has an unterminated index: " + segment);
      }
      String digits = segment.substring(cursor + 1, close);
      if (digits.isEmpty() || !digits.matches("\\d+")) {
        throw new PSPipelineIrException(
            "HTTP datasource responsePath index is not a non-negative integer: " + segment);
      }
      try {
        indexes.add(Integer.parseInt(digits));
      } catch (NumberFormatException e) {
        throw new PSPipelineIrException(
            "HTTP datasource responsePath index is out of range: " + segment, e);
      }
      cursor = close + 1;
    }
    return new Step(member, indexes);
  }

  private record Step(String member, List<Integer> indexes) {}
}
