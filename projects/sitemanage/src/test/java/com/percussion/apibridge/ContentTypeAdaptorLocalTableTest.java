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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSItemDefinition;
import com.percussion.design.objectstore.PSBackEndColumn;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Direct coverage for the decomposed local-table lookup (issue #7890).
 *
 * <p>{@code tableForLocalFields} was the worst remaining cognitive-complexity hotspot in {@code
 * ContentTypeAdaptor} (cognitive 20): the typed-table scan and the local-field column scan are now
 * single-purpose helpers ({@code firstAliasedTypeTable} + the pre-existing {@code
 * firstLocalFieldTable}). These tests lock the exact resolution order — typed tables, then local
 * field locators, then the name-derived fallback — so the pure refactor cannot drift.
 */
@Tag("UnitTest")
class ContentTypeAdaptorLocalTableTest {

  @Test
  void nullDefinitionRejected() {
    assertThrows(
        IllegalArgumentException.class, () -> ContentTypeAdaptor.tableForLocalFields(null));
  }

  @Test
  void prefersFirstAliasedTypeTable() {
    PSBackEndTable blank = mock(PSBackEndTable.class);
    when(blank.getAlias()).thenReturn(" ");
    PSBackEndTable aliased = new PSBackEndTable("PERCPAGE");
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenReturn(Arrays.asList(blank, aliased));

    assertSame(aliased, ContentTypeAdaptor.tableForLocalFields(def));
  }

  @Test
  void fallsBackToLocalColumnTable() {
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenReturn(List.of());
    PSFieldSet parent = new PSFieldSet("percPage");
    parent.add(
        new PSField(
            PSField.TYPE_LOCAL,
            "title",
            new PSBackEndColumn(new PSBackEndTable("RXFIELD"), "TITLE")));
    when(def.getFieldSet()).thenReturn(parent);

    PSBackEndTable table = ContentTypeAdaptor.tableForLocalFields(def);

    assertEquals("RXFIELD", table.getAlias());
  }

  @Test
  void typeTableLookupFailureFallsBackToFieldScan() {
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenThrow(new RuntimeException("not implemented on stub"));
    PSFieldSet parent = new PSFieldSet("percPage");
    parent.add(
        new PSField(
            PSField.TYPE_LOCAL,
            "title",
            new PSBackEndColumn(new PSBackEndTable("RXFIELD"), "TITLE")));
    when(def.getFieldSet()).thenReturn(parent);

    PSBackEndTable table = ContentTypeAdaptor.tableForLocalFields(def);

    assertEquals("RXFIELD", table.getAlias());
  }

  @Test
  void fallsBackToNameDerivedTable() {
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenReturn(List.of());
    when(def.getFieldSet()).thenReturn(null);
    when(def.getName()).thenReturn("myPage");

    PSBackEndTable table = ContentTypeAdaptor.tableForLocalFields(def);

    assertEquals("MYPAGE", table.getAlias());
  }

  @Test
  void blankNameFallsBackToContenttype() {
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenReturn(List.of());
    when(def.getFieldSet()).thenReturn(null);
    when(def.getName()).thenReturn(null);

    PSBackEndTable table = ContentTypeAdaptor.tableForLocalFields(def);

    assertEquals("CONTENTTYPE", table.getAlias());
  }

  @Test
  void firstAliasedTypeTableReturnsNullWhenNone() {
    PSBackEndTable blank = mock(PSBackEndTable.class);
    when(blank.getAlias()).thenReturn(null);
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenReturn(List.of(blank));

    assertNull(ContentTypeAdaptor.firstAliasedTypeTable(def));
  }

  @Test
  void firstAliasedTypeTableToleratesLookupFailure() {
    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeTables()).thenThrow(new RuntimeException("not implemented on stub"));

    assertNull(ContentTypeAdaptor.firstAliasedTypeTable(def));
  }
}
