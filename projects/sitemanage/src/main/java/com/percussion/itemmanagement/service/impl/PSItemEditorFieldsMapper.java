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

import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSItemChild;
import com.percussion.cms.objectstore.PSItemChildEntry;
import com.percussion.cms.objectstore.PSItemField;
import com.percussion.cms.objectstore.IPSFieldValue;
import com.percussion.cms.objectstore.PSBinaryValue;
import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.data.PSItemEditorFields;
import com.percussion.itemmanagement.data.PSItemChildRow;
import com.percussion.itemmanagement.data.PSItemChildTable;
import com.percussion.share.dao.impl.PSContentItem;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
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

  /**
   * Reads the editable scalar fields of one item. Field order is the item map's
   * order (insertion-ordered for a JCR-backed {@link PSContentItem}, #8204) so
   * the React editor can apply the content-type sequence without an
   * alphabetical reshuffle here; unsequenced rows fall back to name order on
   * the client.
   */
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
    for (Map.Entry<String, Object> entry : fields.entrySet()) {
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

  /**
   * Reads the repeatable complex-child tables ({@code PSItemChild} field
   * sets) of a loaded {@code PSCoreItem} into editor payloads, in display
   * order (#8202). Binary or otherwise unreadable cells are omitted; a
   * {@code null} item yields no tables. Never throws for a readable item.
   */
  public static List<PSItemChildTable> childTablesFromCoreItem(PSCoreItem item) {
    List<PSItemChildTable> tables = new ArrayList<>();
    if (item == null) {
      return tables;
    }
    Iterator<PSItemChild> children;
    try {
      children = item.getAllChildren();
    } catch (RuntimeException e) {
      return tables;
    }
    if (children == null) {
      return tables;
    }
    while (children.hasNext()) {
      PSItemChild child = children.next();
      if (child == null || StringUtils.isBlank(child.getName())) {
        continue;
      }
      List<PSItemChildRow> rows = new ArrayList<>();
      Iterator<PSItemChildEntry> entries = child.getAllEntries();
      if (entries != null) {
        while (entries.hasNext()) {
          PSItemChildEntry entry = entries.next();
          if (entry == null) {
            continue;
          }
          rows.add(new PSItemChildRow(entry.getChildRowId(), childCells(entry)));
        }
      }
      tables.add(new PSItemChildTable(child.getName(), child.getDisplayName(), rows));
    }
    return tables;
  }

  /**
   * Reads one child row's cells. An unreadable (binary) cell is omitted so a
   * binary child column never corrupts the text grid.
   */
  static List<PSItemEditorField> childCells(PSItemChildEntry entry) {
    List<PSItemEditorField> cells = new ArrayList<>();
    Iterator<PSItemField> fields = entry.getAllFields();
    if (fields == null) {
      return cells;
    }
    while (fields.hasNext()) {
      PSItemField field = fields.next();
      if (field == null || StringUtils.isBlank(field.getName())) {
        continue;
      }
      String value = childCellString(field);
      if (value == null) {
        continue;
      }
      cells.add(new PSItemEditorField(field.getName(), value));
    }
    return cells;
  }

  /**
   * Stringifies one child cell. {@code null} means binary or otherwise
   * unreadable — the caller omits the cell.
   */
  static String childCellString(PSItemField field) {
    if (field.getItemFieldMeta() != null && field.getItemFieldMeta().isBinary()) {
      return null;
    }
    IPSFieldValue value;
    try {
      value = field.getValue();
    } catch (RuntimeException e) {
      return null;
    }
    if (value == null) {
      return "";
    }
    if (value instanceof PSBinaryValue) {
      return null;
    }
    try {
      String text = value.getValueAsString();
      return text == null ? "" : text;
    } catch (Exception e) {
      return null;
    }
  }

  /**
   * Flattens child-table cells into scalar-shaped fields so the existing
   * scalar gates ({@code rejectEmbeddedNul}, {@code rejectInvalidNumeric},
   * {@code rejectInvalidYesNo}) validate child cells with the same messages.
   * A blank {@code dataType} never rejects (#8202).
   */
  public static List<PSItemEditorField> flattenChildCells(List<PSItemChildTable> tables) {
    List<PSItemEditorField> flat = new ArrayList<>();
    if (tables == null || tables.isEmpty()) {
      return flat;
    }
    for (PSItemChildTable table : tables) {
      if (table == null || table.getRows() == null) {
        continue;
      }
      for (PSItemChildRow row : table.getRows()) {
        if (row == null || row.getFields() == null) {
          continue;
        }
        flat.addAll(row.getFields());
      }
    }
    return flat;
  }

  /**
   * NUL cannot be stored in child-table cell text. Callers map this to HTTP
   * 400 before writing; the row number names the offending grid row.
   *
   * @param tables child tables from the editor PUT; may be {@code null}
   */
  public static void rejectEmbeddedNulInChildTables(List<PSItemChildTable> tables) {
    if (tables == null || tables.isEmpty()) {
      return;
    }
    for (PSItemChildTable table : tables) {
      if (table == null || table.getRows() == null) {
        continue;
      }
      String tableName = table.getName() == null ? "" : table.getName();
      List<PSItemChildRow> rows = table.getRows();
      for (int i = 0; i < rows.size(); i++) {
        PSItemChildRow row = rows.get(i);
        if (row == null || row.getFields() == null) {
          continue;
        }
        for (PSItemEditorField cell : row.getFields()) {
          if (cell == null || cell.getValue() == null) {
            continue;
          }
          if (cell.getValue().indexOf('\0') >= 0) {
            throw new IllegalArgumentException(
                "Child table \""
                    + tableName
                    + "\" row "
                    + (i + 1)
                    + " field \""
                    + cell.getName()
                    + "\" contains a character that cannot be saved.");
          }
        }
      }
    }
  }

  /**
   * Applies editor child-table rows onto a loaded {@code PSCoreItem}'s
   * complex children (#8202). Rows arrive in display order: a positive
   * {@code rowId} matching a loaded entry updates it in place, any other
   * row inserts. Loaded entries absent from the payload are marked delete.
   * Sequenced child sets keep the payload order. Unknown child sets and
   * unknown columns are skipped so a stale schema never corrupts stored
   * rows. Scalar fields are untouched.
   */
  public static void applyChildTables(PSCoreItem item, List<PSItemChildTable> tables) {
    if (item == null || tables == null || tables.isEmpty()) {
      return;
    }
    for (PSItemChildTable table : tables) {
      if (table == null || StringUtils.isBlank(table.getName())) {
        continue;
      }
      PSItemChild child;
      try {
        child = item.getChildByName(table.getName());
      } catch (RuntimeException e) {
        continue;
      }
      if (child == null) {
        continue;
      }
      applyChildTable(child, table.getRows());
    }
  }

  private static void applyChildTable(PSItemChild child, List<PSItemChildRow> rows) {
    Map<Integer, PSItemChildEntry> byRowId = new HashMap<>();
    List<PSItemChildEntry> existing = new ArrayList<>();
    Iterator<PSItemChildEntry> entries = child.getAllEntries();
    if (entries != null) {
      while (entries.hasNext()) {
        PSItemChildEntry entry = entries.next();
        if (entry == null) {
          continue;
        }
        existing.add(entry);
        byRowId.put(entry.getChildRowId(), entry);
      }
    }
    // Identity: PSItemChildEntry.equals compares field content, so two
    // identical rows would collapse in a value set.
    Set<PSItemChildEntry> matched =
        Collections.newSetFromMap(new IdentityHashMap<PSItemChildEntry, Boolean>());
    List<PSItemChildEntry> ordered = new ArrayList<>();
    if (rows != null) {
      for (PSItemChildRow row : rows) {
        if (row == null) {
          continue;
        }
        // A row id matches at most one entry: a repeated id is a new
        // insert, never an alias that overwrites the first row's cells
        // and breaks sequenced reordering (#8202).
        PSItemChildEntry entry =
            row.getRowId() > 0 ? byRowId.remove(row.getRowId()) : null;
        if (entry == null) {
          entry = child.createAndAddChildEntry();
          entry.setAction(PSItemChildEntry.CHILD_ACTION_INSERT);
        } else {
          entry.setAction(PSItemChildEntry.CHILD_ACTION_UPDATE);
        }
        setEntryCells(entry, row.getFields());
        ordered.add(entry);
        matched.add(entry);
      }
    }
    List<PSItemChildEntry> deleted = new ArrayList<>();
    for (PSItemChildEntry entry : existing) {
      if (!matched.contains(entry)) {
        entry.setAction(PSItemChildEntry.CHILD_ACTION_DELETE);
        deleted.add(entry);
      }
    }
    if (child.isSequenced()) {
      // Resequence from the last position down: PSItemChildEntry.equals
      // compares rowId, action, and cell values, so two newly inserted rows
      // with identical cells are equal and List.indexOf inside
      // moveToPosition can grab the wrong twin (forward iteration corrupts
      // e.g. [newX, B, newX] into [B, newX, newX]). Placing each row from
      // the tail settles the final content order exactly.
      List<PSItemChildEntry> desired = new ArrayList<>(ordered);
      desired.addAll(deleted);
      for (int i = desired.size() - 1; i >= 0; i--) {
        child.moveToPosition(desired.get(i), i);
      }
    }
  }

  /**
   * Writes one row's cells onto an entry created by (or loaded with) its
   * owning child. Unknown columns are skipped; a blank cell clears the
   * field so an emptied grid cell really empties. Binary columns are never
   * touched: the GET side omits them (they fall back to text) and the save
   * payload carries "" for the omitted column, so clearing or
   * Base64-decoding arbitrary text would wipe or corrupt the stored binary
   * (#8202; cf PSContentItemDao binary preservation).
   */
  static void setEntryCells(PSItemChildEntry entry, List<PSItemEditorField> cells) {
    if (cells == null || cells.isEmpty()) {
      return;
    }
    for (PSItemEditorField cell : cells) {
      if (cell == null || StringUtils.isBlank(cell.getName())) {
        continue;
      }
      PSItemField field = entry.getFieldByName(cell.getName());
      if (field == null) {
        continue;
      }
      if (field.getItemFieldMeta() != null && field.getItemFieldMeta().isBinary()) {
        continue;
      }
      field.clearValues();
      String stored = cell.getValue() == null ? "" : cell.getValue();
      if (PSItemEditorYesNo.isYesNoDataType(cell.getDataType())) {
        String canonical = PSItemEditorYesNo.canonicalValue(stored);
        stored = canonical == null ? stored : canonical;
      }
      if (!stored.isEmpty()) {
        field.addValue(field.createFieldValue(stored));
      }
    }
  }
}
