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

package com.percussion.services.pipeline;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Nested JSON document paths for Developer Pipelines (issue #8405, PDT-02/03, MAP-02/03; parent
 * #1690).
 *
 * <p>A mapper <em>document field</em> may address a nested location in the JSON document instead
 * of a flat top-level key. Accepted spellings (all equivalent after normalization):
 *
 * <ul>
 *   <li>slash path: {@code a/b/c}
 *   <li>JSONPath-style: {@code $.a.b.c} (also {@code $a/b} tolerance is intentionally absent)
 *   <li>dotted path: {@code a.b.c}
 * </ul>
 *
 * <p>Segments are trimmed, a leading {@code $} root marker and per-segment {@code @} attribute
 * markers (classic XML {@code link/@url} fields) are stripped, and empty segments are dropped.
 * Each remaining segment must be a safe identifier ({@code [A-Za-z_][A-Za-z0-9_]*}) or a
 * non-negative array index; any other shape makes the whole field <em>not</em> a nested path and
 * callers fall back to their legacy flat-key behavior (backward compatibility).
 *
 * <p>A path qualifies for <em>nested projection</em> ({@link #isNestedJsonPath(String)}) when it
 * parses to at least two segments and carries no {@code @} segment: classic XML attribute paths
 * such as {@code Properties/@Type} keep their legacy leaf-key behavior on query results so
 * existing flat documents are unchanged. Extraction on UPDATE input rows ({@link #findNested})
 * accepts every parseable path, {@code @} included, because it only reads a nested body when one
 * is actually present and otherwise falls back to flat keys.
 */
public final class PSPipelineNestedJson {

  private static final Pattern SAFE_SEGMENT = Pattern.compile("^[A-Za-z_][A-Za-z0-9_]*$");
  private static final Pattern ARRAY_INDEX = Pattern.compile("^[0-9]+$");

  /**
   * Upper bound for array-index segments. {@code putNested} pads lists up to the addressed index,
   * so an unbounded index ({@code items/999999999/sku}) would allocate until OOM; larger indexes
   * make the field unparseable (legacy flat handling) instead.
   */
  static final int MAX_ARRAY_INDEX = 999;

  /** Sentinel returned by {@link #findNested} when the path is absent (distinct from a null leaf). */
  public static final Object ABSENT = new Object();

  private PSPipelineNestedJson() {}

  /**
   * Parse a document field / backend reference into normalized path segments.
   *
   * @return immutable segment list, or an empty list when the field is blank or any segment is not
   *     a safe identifier / array index (callers then use legacy flat handling)
   */
  public static List<String> parsePath(String field) {
    if (field == null || field.isBlank()) {
      return List.of();
    }
    String s = field.trim();
    if (s.startsWith("$.")) {
      s = s.substring(2);
    } else if (s.equals("$")) {
      return List.of();
    }
    List<String> out = new ArrayList<>();
    for (String raw : s.split("[/.]", -1)) {
      String segment = raw.trim();
      if (segment.startsWith("@")) {
        segment = segment.substring(1).trim();
      }
      if (segment.isEmpty()) {
        continue;
      }
      boolean safeIdent = SAFE_SEGMENT.matcher(segment).matches();
      int indexValue = parseIndex(segment);
      boolean boundedIndex =
          ARRAY_INDEX.matcher(segment).matches()
              && indexValue >= 0
              && indexValue <= MAX_ARRAY_INDEX;
      if (!safeIdent && !boundedIndex) {
        return List.of();
      }
      out.add(segment);
    }
    return List.copyOf(out);
  }

  /** True when the raw field carried an {@code @} attribute segment (classic XML spelling). */
  public static boolean hasAttributeSegment(String field) {
    if (field == null) {
      return false;
    }
    for (String raw : field.split("[/.]", -1)) {
      if (raw.trim().startsWith("@")) {
        return true;
      }
    }
    return false;
  }

  /**
   * True when {@code field} is a nested JSON path eligible for nested document projection: at
   * least two segments and no {@code @} attribute segment.
   */
  public static boolean isNestedJsonPath(String field) {
    return !hasAttributeSegment(field) && parsePath(field).size() >= 2;
  }

  /** True when {@code field} parses to at least two segments (any spelling, {@code @} included). */
  public static boolean isMultiSegmentPath(String field) {
    return parsePath(field).size() >= 2;
  }

  /** Last segment of a parseable path, or {@code null} when the field does not parse. */
  public static String leafSegment(String field) {
    List<String> path = parsePath(field);
    return path.isEmpty() ? null : path.get(path.size() - 1);
  }

  /** Dot-joined form of a field's parsed path ({@code a.b.c}), or {@code null} when unparseable. */
  public static String dotJoinedPath(String field) {
    List<String> path = parsePath(field);
    return path.isEmpty() ? null : String.join(".", path);
  }

  /**
   * Write {@code value} into {@code root} at {@code path}, creating intermediate {@link Map}
   * nodes (or {@link List} nodes when the next segment is an array index). An existing scalar or
   * mismatched node on the way is replaced — last write wins, matching flat-key overwrite
   * semantics when two mappings share a prefix.
   */
  @SuppressWarnings("unchecked")
  public static void putNested(Map<String, Object> root, List<String> path, Object value) {
    if (root == null || path == null || path.isEmpty()) {
      return;
    }
    Object node = root;
    for (int i = 0; i < path.size() - 1; i++) {
      String segment = path.get(i);
      boolean nextIsIndex = ARRAY_INDEX.matcher(path.get(i + 1)).matches();
      Object child = childContainer(node, segment, nextIsIndex);
      if (child == null) {
        return;
      }
      node = child;
    }
    String last = path.get(path.size() - 1);
    if (node instanceof Map<?, ?>) {
      ((Map<String, Object>) node).put(last, value);
    } else if (node instanceof List<?> list) {
      int index = parseIndex(last);
      if (index < 0 || index > MAX_ARRAY_INDEX) {
        return;
      }
      List<Object> mutable = (List<Object>) list;
      while (mutable.size() <= index) {
        mutable.add(null);
      }
      mutable.set(index, value);
    }
  }

  /**
   * The child container for one intermediate hop: existing {@code Map}/{@code List} when its shape
   * matches {@code nextIsIndex}, a fresh container otherwise (installed into the parent).
   *
   * @return the child node, or {@code null} when the hop cannot proceed (scalar parent or bad index)
   */
  @SuppressWarnings("unchecked")
  private static Object childContainer(Object node, String segment, boolean nextIsIndex) {
    if (node instanceof Map<?, ?> map) {
      Map<String, Object> mutable = (Map<String, Object>) map;
      Object child = mutable.get(segment);
      if (isContainerShape(child, nextIsIndex)) {
        return child;
      }
      child = nextIsIndex ? new ArrayList<>() : new LinkedHashMap<>();
      mutable.put(segment, child);
      return child;
    }
    if (node instanceof List<?> list) {
      int index = parseIndex(segment);
      if (index < 0 || index > MAX_ARRAY_INDEX) {
        return null;
      }
      List<Object> mutable = (List<Object>) list;
      while (mutable.size() <= index) {
        mutable.add(null);
      }
      Object child = mutable.get(index);
      if (isContainerShape(child, nextIsIndex)) {
        return child;
      }
      child = nextIsIndex ? new ArrayList<>() : new LinkedHashMap<>();
      mutable.set(index, child);
      return child;
    }
    return null;
  }

  private static boolean isContainerShape(Object child, boolean nextIsIndex) {
    return nextIsIndex ? child instanceof List<?> : child instanceof Map<?, ?>;
  }

  /** Convenience: parse {@code field} and {@link #putNested(Map, List, Object)} when parseable. */
  public static boolean putNestedField(Map<String, Object> root, String field, Object value) {
    List<String> path = parsePath(field);
    if (path.isEmpty()) {
      return false;
    }
    putNested(root, path, value);
    return true;
  }

  /**
   * Read the value at {@code path} inside a nested {@code Map}/{@code List} document.
   *
   * @return the value (possibly {@code null} when the leaf is present-but-null), or {@link #ABSENT}
   *     when any hop is missing or has the wrong container shape; map keys match case-insensitively
   *     as a fallback hop so JDBC-style labels and JSON bodies resolve alike
   */
  public static Object findNested(Object document, List<String> path) {
    if (document == null || path == null || path.isEmpty()) {
      return ABSENT;
    }
    Object node = document;
    for (String segment : path) {
      if (node instanceof Map<?, ?> map) {
        if (map.containsKey(segment)) {
          node = map.get(segment);
          continue;
        }
        String matchedKey = null;
        for (Object key : map.keySet()) {
          if (key instanceof String s && s.equalsIgnoreCase(segment)) {
            matchedKey = s;
            break;
          }
        }
        if (matchedKey == null) {
          return ABSENT;
        }
        node = map.get(matchedKey);
      } else if (node instanceof List<?> list) {
        int index = parseIndex(segment);
        if (index < 0 || index >= list.size()) {
          return ABSENT;
        }
        node = list.get(index);
      } else {
        return ABSENT;
      }
    }
    return node;
  }

  /** {@link #findNested(Object, List)} with a field string parsed via {@link #parsePath}. */
  public static Object findNestedField(Object document, String field) {
    return findNested(document, parsePath(field));
  }

  private static int parseIndex(String segment) {
    try {
      return Integer.parseInt(segment);
    } catch (NumberFormatException e) {
      return -1;
    }
  }
}
