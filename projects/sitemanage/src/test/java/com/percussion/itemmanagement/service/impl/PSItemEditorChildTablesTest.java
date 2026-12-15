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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.IPSFieldValue;
import com.percussion.cms.objectstore.IPSVisitor;
import com.percussion.cms.objectstore.PSBinaryValue;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSItemChild;
import com.percussion.cms.objectstore.PSItemChildEntry;
import com.percussion.cms.objectstore.PSItemField;
import com.percussion.cms.objectstore.PSItemFieldMeta;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.itemmanagement.data.PSItemChildRow;
import com.percussion.itemmanagement.data.PSItemChildTable;
import com.percussion.itemmanagement.data.PSItemEditorField;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Repeatable complex-child tables for the React content editor (#8202,
 * parent #4530): read rows from {@code PSCoreItem} children, validate cells,
 * and apply add/update/delete/reorder onto loaded entries.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSItemEditorChildTablesTest {

  @Mock private PSCoreItem core;
  @Mock private PSItemChild child;
  @Mock private PSItemChildEntry entry;
  @Mock private PSItemField cellField;
  @Mock private IPSFieldValue cellValue;

  private static <T> Iterator<T> iter(List<T> list) {
    return list.iterator();
  }

  @Test
  void nullItemReadsNoTables() {
    assertTrue(PSItemEditorFieldsMapper.childTablesFromCoreItem(null).isEmpty());
  }

  @Test
  void readsTablesRowsAndCellsInOrder() throws Exception {
    PSItemChildEntry second = org.mockito.Mockito.mock(PSItemChildEntry.class);
    PSItemField secondField = org.mockito.Mockito.mock(PSItemField.class);
    IPSFieldValue secondValue = org.mockito.Mockito.mock(IPSFieldValue.class);
    when(core.getAllChildren()).thenReturn(iter(List.of(child)));
    when(child.getName()).thenReturn("speakers");
    when(child.getDisplayName()).thenReturn("Speakers");
    when(child.getAllEntries()).thenReturn(iter(List.of(entry, second)));
    when(entry.getChildRowId()).thenReturn(7);
    when(entry.getAllFields()).thenReturn(iter(List.of(cellField)));
    when(cellField.getName()).thenReturn("speaker_name");
    when(cellField.getValue()).thenReturn(cellValue);
    when(cellValue.getValueAsString()).thenReturn("Ada");
    when(second.getChildRowId()).thenReturn(9);
    when(second.getAllFields()).thenReturn(iter(List.of(secondField)));
    when(secondField.getName()).thenReturn("speaker_name");
    when(secondField.getValue()).thenReturn(secondValue);
    when(secondValue.getValueAsString()).thenReturn("Grace");

    List<PSItemChildTable> tables = PSItemEditorFieldsMapper.childTablesFromCoreItem(core);

    assertEquals(1, tables.size());
    assertEquals("speakers", tables.get(0).getName());
    assertEquals("Speakers", tables.get(0).getDisplayName());
    assertEquals(2, tables.get(0).getRows().size());
    assertEquals(7, tables.get(0).getRows().get(0).getRowId());
    assertEquals("Ada", tables.get(0).getRows().get(0).getFields().get(0).getValue());
    assertEquals(9, tables.get(0).getRows().get(1).getRowId());
    assertEquals("Grace", tables.get(0).getRows().get(1).getFields().get(0).getValue());
  }

  @Test
  void omitsUnreadableBinaryCells() throws Exception {
    when(core.getAllChildren()).thenReturn(iter(List.of(child)));
    when(child.getName()).thenReturn("speakers");
    when(child.getDisplayName()).thenReturn(null);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(entry.getChildRowId()).thenReturn(3);
    when(entry.getAllFields()).thenReturn(iter(List.of(cellField)));
    when(cellField.getName()).thenReturn("photo");
    when(cellField.getValue()).thenReturn(cellValue);
    when(cellValue.getValueAsString()).thenThrow(new RuntimeException("binary"));

    List<PSItemChildTable> tables = PSItemEditorFieldsMapper.childTablesFromCoreItem(core);

    assertEquals(1, tables.size());
    assertTrue(tables.get(0).getRows().get(0).getFields().isEmpty());
  }

  @Test
  void omitsBinaryMetaCells() throws Exception {
    // A binary column never reaches the text grid: the meta guard omits it
    // before the value is even read, mirroring the PUT-side guard (#8202).
    PSItemFieldMeta binaryMeta = org.mockito.Mockito.mock(PSItemFieldMeta.class);
    when(binaryMeta.isBinary()).thenReturn(true);
    when(core.getAllChildren()).thenReturn(iter(List.of(child)));
    when(child.getName()).thenReturn("speakers");
    when(child.getDisplayName()).thenReturn(null);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(entry.getChildRowId()).thenReturn(3);
    when(entry.getAllFields()).thenReturn(iter(List.of(cellField)));
    when(cellField.getName()).thenReturn("photo");
    when(cellField.getItemFieldMeta()).thenReturn(binaryMeta);

    List<PSItemChildTable> tables = PSItemEditorFieldsMapper.childTablesFromCoreItem(core);

    assertEquals(1, tables.size());
    assertTrue(tables.get(0).getRows().get(0).getFields().isEmpty());
    verify(cellField, never()).getValue();
  }

  @Test
  void omitsBinaryValueCells() throws Exception {
    // PSBinaryValue.getValueAsString() returns Base64 instead of throwing,
    // so the value-type guard (not the throwing-stub path) omits it (#8202).
    PSBinaryValue binaryValue = org.mockito.Mockito.mock(PSBinaryValue.class);
    when(core.getAllChildren()).thenReturn(iter(List.of(child)));
    when(child.getName()).thenReturn("speakers");
    when(child.getDisplayName()).thenReturn(null);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(entry.getChildRowId()).thenReturn(3);
    when(entry.getAllFields()).thenReturn(iter(List.of(cellField)));
    when(cellField.getName()).thenReturn("photo");
    when(cellField.getValue()).thenReturn(binaryValue);

    List<PSItemChildTable> tables = PSItemEditorFieldsMapper.childTablesFromCoreItem(core);

    assertEquals(1, tables.size());
    assertTrue(tables.get(0).getRows().get(0).getFields().isEmpty());
  }

  @Test
  void nulCellNamesTableRowAndField() {
    PSItemChildTable table =
        new PSItemChildTable(
            "speakers",
            "Speakers",
            List.of(
                new PSItemChildRow(1, List.of(new PSItemEditorField("speaker_name", "ok"))),
                new PSItemChildRow(
                    0, List.of(new PSItemEditorField("speaker_name", "bad\0cell")))));

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSItemEditorFieldsMapper.rejectEmbeddedNulInChildTables(List.of(table)));

    assertTrue(ex.getMessage().contains("speakers"));
    assertTrue(ex.getMessage().contains("row 2"));
    assertTrue(ex.getMessage().contains("speaker_name"));
  }

  @Test
  void applyUpdatesExistingRowInPlace() {
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(child.isSequenced()).thenReturn(false);
    when(entry.getChildRowId()).thenReturn(7);
    when(entry.getFieldByName("speaker_name")).thenReturn(cellField);
    when(cellField.createFieldValue("Ada")).thenReturn(cellValue);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "speakers",
                "Speakers",
                List.of(
                    new PSItemChildRow(
                        7, List.of(new PSItemEditorField("speaker_name", "Ada")))))));

    verify(entry).setAction(PSItemChildEntry.CHILD_ACTION_UPDATE);
    verify(cellField).clearValues();
    verify(cellField).addValue(cellValue);
    verify(child, never()).moveToPosition(entry, 0);
  }

  @Test
  void applyInsertsNewRowsDeletesMissingAndKeepsPayloadOrder() {
    PSItemChildEntry kept = org.mockito.Mockito.mock(PSItemChildEntry.class);
    PSItemField keptField = org.mockito.Mockito.mock(PSItemField.class);
    PSItemChildEntry added = org.mockito.Mockito.mock(PSItemChildEntry.class);
    PSItemField addedField = org.mockito.Mockito.mock(PSItemField.class);
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry, kept)));
    when(child.isSequenced()).thenReturn(true);
    when(entry.getChildRowId()).thenReturn(7);
    when(kept.getChildRowId()).thenReturn(8);
    when(child.createAndAddChildEntry()).thenReturn(added);
    when(kept.getFieldByName("speaker_name")).thenReturn(keptField);
    when(added.getFieldByName("speaker_name")).thenReturn(addedField);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "speakers",
                "Speakers",
                List.of(
                    new PSItemChildRow(
                        0, List.of(new PSItemEditorField("speaker_name", "New"))),
                    new PSItemChildRow(
                        8, List.of(new PSItemEditorField("speaker_name", "Kept")))))));

    // New row inserts; the kept row updates; the dropped row deletes.
    verify(added).setAction(PSItemChildEntry.CHILD_ACTION_INSERT);
    verify(kept).setAction(PSItemChildEntry.CHILD_ACTION_UPDATE);
    verify(entry).setAction(PSItemChildEntry.CHILD_ACTION_DELETE);
    // Payload order wins on a sequenced child; the delete trails. Moves run
    // from the last position down so identical new rows cannot alias each
    // other through equals-based lookup in moveToPosition.
    InOrder order = inOrder(child);
    order.verify(child).moveToPosition(entry, 2);
    order.verify(child).moveToPosition(kept, 1);
    order.verify(child).moveToPosition(added, 0);
  }

  @Test
  void applySkipsUnknownChildSetsAndColumns() {
    when(core.getChildByName("nope")).thenReturn(null);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "nope",
                null,
                List.of(
                    new PSItemChildRow(0, List.of(new PSItemEditorField("x", "y")))))));

    verify(child, never()).getAllEntries();
  }

  @Test
  void applyBlankCellClearsTheField() {
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(child.isSequenced()).thenReturn(false);
    when(entry.getChildRowId()).thenReturn(7);
    when(entry.getFieldByName("speaker_name")).thenReturn(cellField);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "speakers",
                null,
                List.of(
                    new PSItemChildRow(7, List.of(new PSItemEditorField("speaker_name", "")))))));

    verify(cellField).clearValues();
    verify(cellField, never()).addValue(org.mockito.Mockito.any());
  }

  @Test
  void applyPreservesBinaryChildFields() {
    // The GET side omits binary cells and the save payload carries "" for
    // the omitted column; the stored binary must survive the save (#8202).
    PSItemFieldMeta binaryMeta = org.mockito.Mockito.mock(PSItemFieldMeta.class);
    when(binaryMeta.isBinary()).thenReturn(true);
    PSItemField binaryField = org.mockito.Mockito.mock(PSItemField.class);
    when(binaryField.getItemFieldMeta()).thenReturn(binaryMeta);
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(child.isSequenced()).thenReturn(false);
    when(entry.getChildRowId()).thenReturn(7);
    when(entry.getFieldByName("photo")).thenReturn(binaryField);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "speakers",
                null,
                List.of(
                    new PSItemChildRow(7, List.of(new PSItemEditorField("photo", "")))))));

    verify(entry).setAction(PSItemChildEntry.CHILD_ACTION_UPDATE);
    verify(binaryField, never()).clearValues();
    verify(binaryField, never()).addValue(org.mockito.Mockito.any());
  }

  @Test
  void duplicateRowIdInsertsInsteadOfAliasing() {
    PSItemChildEntry added = org.mockito.Mockito.mock(PSItemChildEntry.class);
    PSItemField addedField = org.mockito.Mockito.mock(PSItemField.class);
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(iter(List.of(entry)));
    when(child.isSequenced()).thenReturn(true);
    when(entry.getChildRowId()).thenReturn(7);
    when(entry.getFieldByName("speaker_name")).thenReturn(cellField);
    when(child.createAndAddChildEntry()).thenReturn(added);
    when(added.getFieldByName("speaker_name")).thenReturn(addedField);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "speakers",
                null,
                List.of(
                    new PSItemChildRow(7, List.of(new PSItemEditorField("speaker_name", "A"))),
                    new PSItemChildRow(
                        7, List.of(new PSItemEditorField("speaker_name", "B")))))));

    // The second row with a repeated id inserts instead of overwriting the
    // first row's cells on the same entry.
    verify(entry).setAction(PSItemChildEntry.CHILD_ACTION_UPDATE);
    verify(added).setAction(PSItemChildEntry.CHILD_ACTION_INSERT);
    verify(cellField).addValue(org.mockito.Mockito.any());
    verify(addedField).addValue(org.mockito.Mockito.any());
  }

  @Test
  void sequencedReorderKeepsIdenticalNewRowsInPayloadOrder() throws Exception {
    // A Mockito PSItemChild cannot reproduce the equals-based aliasing
    // inside moveToPosition (List.indexOf): two newly inserted rows with
    // identical cells are equal, so forward iteration corrupted
    // [newX, B, newX] into [B, newX, newX] (#8202). This drives a real
    // PSItemChild end to end.
    PSFieldSet fieldSet = new PSFieldSet("speakers");
    fieldSet.setType(PSFieldSet.TYPE_COMPLEX_CHILD);
    fieldSet.setSequencingSupported(true);
    PSDisplayMapping mapping = new PSDisplayMapping("speakers", new PSUISet());
    mapping.setDisplayMapper(new PSDisplayMapper("speakers"));
    PSItemChild realChild = new PSItemChild(fieldSet, mapping);

    PSField columnDef = new PSField("speaker_name", null);
    columnDef.setDataType(PSField.DT_TEXT);
    PSItemField templateField = new PSItemField(columnDef, new PSUISet(), false);
    // Seed the template entry so created entries carry the column.
    PSItemChildEntry template = realChild.createChildEntry();
    template.accept((IPSVisitor) () -> templateField);

    // Stored row B (rowId 7).
    PSItemChildEntry stored = realChild.createChildEntry();
    stored.accept((IPSVisitor) () -> 7);
    PSItemField storedCell = stored.getFieldByName("speaker_name");
    storedCell.addValue(storedCell.createFieldValue("B"));
    realChild.addEntry(stored);

    when(core.getChildByName("speakers")).thenReturn(realChild);

    PSItemEditorFieldsMapper.applyChildTables(
        core,
        List.of(
            new PSItemChildTable(
                "speakers",
                "Speakers",
                List.of(
                    new PSItemChildRow(
                        0, List.of(new PSItemEditorField("speaker_name", "X"))),
                    new PSItemChildRow(
                        7, List.of(new PSItemEditorField("speaker_name", "B"))),
                    new PSItemChildRow(
                        0, List.of(new PSItemEditorField("speaker_name", "X")))))));

    List<String> order = new ArrayList<>();
    Iterator<PSItemChildEntry> entries = realChild.getAllEntries();
    while (entries.hasNext()) {
      order.add(
          entries.next().getFieldByName("speaker_name").getValue().getValueAsString());
    }
    assertEquals(List.of("X", "B", "X"), order);
  }

  @Test
  void flattenChildCellsCollectsEveryCell() {
    List<PSItemChildTable> tables =
        List.of(
            new PSItemChildTable(
                "a", null, List.of(new PSItemChildRow(1, List.of(new PSItemEditorField("x", "1"))))),
            new PSItemChildTable("b", null, List.of()));

    List<PSItemEditorField> flat = PSItemEditorFieldsMapper.flattenChildCells(tables);

    assertEquals(1, flat.size());
    assertEquals("x", flat.get(0).getName());
    assertTrue(PSItemEditorFieldsMapper.flattenChildCells(null).isEmpty());
  }
}
