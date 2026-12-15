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
package com.percussion.itemmanagement.service.impl;

import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.data.PSItemEditorFields;
import com.percussion.share.dao.impl.PSContentItem;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.apache.commons.lang3.StringUtils;

/**
 * Maps {@link PSContentItem} field maps to the React editor payload. Binary / object values are
 * omitted. System fields except {@code sys_title} are omitted from both read and write.
 */
public final class PSItemEditorFieldsMapper {

  private PSItemEditorFieldsMapper() {}

  public static final String COMMUNITY_FIELD = "sys_communityid";

  /**
   * Wire separator for multi-value fields. {@code PSItemEditorField.value} is a single string, so
   * multi-value {@code Collection} fields join/split on newline: valid in both JSON and XML
   * payloads, human-readable, and identical to the multi-choice textarea fallback the React
   * editor shows when a field has no choice catalog.
   */
  public static final String MULTI_VALUE_SEPARATOR = "\n";

  public static boolean isEditableFieldName(String name) {
    if (StringUtils.isBlank(name)) {
      return false;
    }
    if ("sys_title".equals(name) || COMMUNITY_FIELD.equals(name)) {
      return true;
    }
    return !name.startsWith("sys_");
  }

  /**
   * True when the editor PUT includes {@code sys_communityid} with a blank value. That is the
   * empty community option (clear), not a community id change.
   */
  public static boolean isCommunityClear(List<PSItemEditorField> updates) {
    if (updates == null || updates.isEmpty()) {
      return false;
    }
    boolean seen = false;
    String value = null;
    for (PSItemEditorField update : updates) {
      if (update == null || !COMMUNITY_FIELD.equals(update.getName())) {
        continue;
      }
      seen = true;
      value = update.getValue();
    }
    return seen && StringUtils.isBlank(value);
  }

  /**
   * Add {@code sys_communityid} as an empty string when the payload omitted it. A present value,
   * including blank, is left alone. Used after a clear so reload shows the empty option.
   */
  public static void presentEmptyCommunity(PSItemEditorFields out) {
    if (out == null) {
      return;
    }
    List<PSItemEditorField> fields = out.getFields();
    if (fields == null) {
      fields = new ArrayList<>();
      out.setFields(fields);
    }
    for (PSItemEditorField field : fields) {
      if (field != null && COMMUNITY_FIELD.equals(field.getName())) {
        return;
      }
    }
    fields.add(new PSItemEditorField(COMMUNITY_FIELD, ""));
  }

  /**
   * Copy the content-status community onto the editor payload when the item field map omitted
   * {@code sys_communityid}. A present value, including blank, is left alone so an explicit clear
   * is not replaced by the previous id. {@code communityId} &lt;= 0 is ignored.
   */
  public static void fillCommunityWhenAbsent(PSItemEditorFields out, int communityId) {
    if (out == null || communityId <= 0) {
      return;
    }
    List<PSItemEditorField> fields = out.getFields();
    if (fields == null) {
      fields = new ArrayList<>();
      out.setFields(fields);
    }
    for (PSItemEditorField field : fields) {
      if (field != null && COMMUNITY_FIELD.equals(field.getName())) {
        return;
      }
    }
    fields.add(new PSItemEditorField(COMMUNITY_FIELD, Integer.toString(communityId)));
  }

  public static String stringifyFieldValue(Object raw) {
    if (raw == null) {
      return "";
    }
    if (raw instanceof byte[]) {
      return null;
    }
    if (raw instanceof Collection<?> col) {
      if (col.isEmpty()) {
        return "";
      }
      // Preserve every element (#8170). Single-element collections stringify
      // to the bare element so scalar-shaped rows never gain a separator.
      // Null elements are skipped; binary elements stringify to null below.
      List<String> parts = new ArrayList<>();
      for (Object element : col) {
        if (element == null) {
          continue;
        }
        String text = stringifyFieldValue(element);
        if (text != null) {
          parts.add(text);
        }
      }
      return String.join(MULTI_VALUE_SEPARATOR, parts);
    }
    if (raw instanceof Date date) {
      return Instant.ofEpochMilli(date.getTime()).toString();
    }
    if (raw instanceof Number || raw instanceof Boolean || raw instanceof CharSequence) {
      return String.valueOf(raw);
    }
    return null;
  }

  /**
   * Split a wire value back into multi-value elements. The inverse of the collection branch of
   * {@link #stringifyFieldValue}. A blank value is no selection; otherwise the value splits on
   * {@link #MULTI_VALUE_SEPARATOR} keeping empty segments so element counts round-trip.
   *
   * @param value wire value from the editor PUT; may be {@code null}
   */
  public static List<String> splitMultiValue(String value) {
    if (value == null || value.isEmpty()) {
      return new ArrayList<>();
    }
    return new ArrayList<>(List.of(value.split(MULTI_VALUE_SEPARATOR, -1)));
  }

  public static PSItemEditorFields fromContentItem(PSContentItem item, String checkoutUser) {
    PSItemEditorFields out = new PSItemEditorFields();
    if (item == null) {
      return out;
    }
    out.setContentId(item.getId());
    out.setContentType(item.getType());
    out.setName(item.getName());
    out.setCheckoutUser(checkoutUser);
    Map<String, Object> fields = item.getFields();
    if (fields == null || fields.isEmpty()) {
      return out;
    }
    List<PSItemEditorField> rows = new ArrayList<>();
    for (Map.Entry<String, Object> entry : new TreeMap<>(fields).entrySet()) {
      String name = entry.getKey();
      if (!isEditableFieldName(name)) {
        continue;
      }
      String value = stringifyFieldValue(entry.getValue());
      if (value == null) {
        continue;
      }
      rows.add(new PSItemEditorField(name, value));
    }
    out.setFields(rows);
    return out;
  }

  /**
   * NUL cannot be stored in item field text. Callers map this to HTTP 400 before writing.
   *
   * @param updates field values from the editor PUT; may be {@code null}
   */
  public static void rejectEmbeddedNul(List<PSItemEditorField> updates) {
    if (updates == null || updates.isEmpty()) {
      return;
    }
    for (PSItemEditorField update : updates) {
      if (update == null || update.getValue() == null) {
        continue;
      }
      if (update.getValue().indexOf('\0') >= 0) {
        String name = update.getName() == null ? "" : update.getName();
        throw new IllegalArgumentException(
            "Field \"" + name + "\" contains a character that cannot be saved.");
      }
    }
  }

  /**
   * Numeric catalog types must be a number inside any inclusive bounds. Callers map this to HTTP
   * 400 before writing.
   */
  public static void rejectInvalidNumeric(List<PSItemEditorField> updates) {
    if (updates == null || updates.isEmpty()) {
      return;
    }
    for (PSItemEditorField update : updates) {
      if (update == null) {
        continue;
      }
      String message =
          PSItemEditorNumeric.rejectionMessage(
              update.getName(),
              update.getValue(),
              update.getDataType(),
              update.getMinimum(),
              update.getMaximum());
      if (message != null) {
        throw new IllegalArgumentException(message);
      }
    }
  }

  /**
   * Yes-no catalog types must be empty, {@code yes}, or {@code no}. Callers map this to HTTP 400
   * before writing. Required-blank stays on the client gate.
   */
  public static void rejectInvalidYesNo(List<PSItemEditorField> updates) {
    if (updates == null || updates.isEmpty()) {
      return;
    }
    for (PSItemEditorField update : updates) {
      if (update == null) {
        continue;
      }
      String message =
          PSItemEditorYesNo.rejectionMessage(
              update.getName(), update.getValue(), update.getDataType());
      if (message != null) {
        throw new IllegalArgumentException(message);
      }
    }
  }

  public static void applyUpdates(PSContentItem item, List<PSItemEditorField> updates) {
    if (item == null || updates == null || updates.isEmpty()) {
      return;
    }
    Map<String, Object> fields = item.getFields();
    for (PSItemEditorField update : updates) {
      if (update == null || !isEditableFieldName(update.getName())) {
        continue;
      }
      String stored = update.getValue() == null ? "" : update.getValue();
      if (PSItemEditorYesNo.isYesNoDataType(update.getDataType())) {
        String canonical = PSItemEditorYesNo.canonicalValue(stored);
        stored = canonical == null ? stored : canonical;
      }
      // Multi-value round-trip (#8170): mirror the stored shape. A field the
      // item already holds as a Collection keeps a List<String> (split from
      // the wire value). Every other shape — including multi-line scalars
      // and HTML — keeps the historical String store untouched: inferring
      // multi intent from a separator would corrupt single-value fields on
      // save (PSItemField.addValue clears single-value slots per element).
      Object current = fields.get(update.getName());
      if (current instanceof Collection<?>) {
        fields.put(update.getName(), splitMultiValue(stored));
      } else {
        fields.put(update.getName(), stored);
      }
    }
    item.setFields(fields);
  }
}
