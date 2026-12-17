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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.design.objectstore.PSChoiceFilter;
import com.percussion.design.objectstore.PSChoiceTableInfo;
import com.percussion.design.objectstore.PSChoices;
import com.percussion.design.objectstore.PSDefaultSelected;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSEntry;
import com.percussion.design.objectstore.PSParam;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUrlRequest;
import com.percussion.rest.contenttypes.ContentTypeChoiceCatalog;
import com.percussion.rest.contenttypes.ContentTypeChoiceDefaultSelected;
import com.percussion.rest.contenttypes.ContentTypeChoiceEntry;
import com.percussion.rest.contenttypes.ContentTypeChoiceFilter;
import com.percussion.rest.contenttypes.ContentTypeChoiceFilterField;
import com.percussion.rest.contenttypes.ContentTypeChoiceLookupParam;
import com.percussion.rest.contenttypes.ContentTypeChoiceNullEntry;
import com.percussion.rest.contenttypes.ContentTypeChoiceTable;
import com.percussion.util.PSCollection;
import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Direct coverage for the decomposed choice-catalog mappers (issue #7890).
 *
 * <p>{@code toChoiceCatalog} and {@code fromChoiceCatalog} were the two worst
 * cognitive-complexity hotspots in {@code ContentTypeAdaptor}; the per-type
 * branches were extracted into single-purpose helpers. These tests lock the
 * exact mapping behavior across every choice type plus the shared options
 * (sort order, null entry, default selected, filter) so the pure refactor
 * cannot drift.
 */
@Tag("UnitTest")
class ContentTypeAdaptorChoiceCatalogTest {

  @Test
  void nullCatalogRoundTripsToNull() {
    assertNull(ContentTypeAdaptor.toChoiceCatalog(null));
    assertNull(ContentTypeAdaptor.fromChoiceCatalog(null));
  }

  @Test
  void fromChoiceCatalog_blankAndUnknownTypes() {
    ContentTypeChoiceCatalog blank = new ContentTypeChoiceCatalog();
    assertNull(ContentTypeAdaptor.fromChoiceCatalog(blank));

    ContentTypeChoiceCatalog whitespace = new ContentTypeChoiceCatalog();
    whitespace.setType("   ");
    assertNull(ContentTypeAdaptor.fromChoiceCatalog(whitespace));

    ContentTypeChoiceCatalog bogus = new ContentTypeChoiceCatalog();
    bogus.setType("bogus");
    assertThrows(IllegalArgumentException.class, () -> ContentTypeAdaptor.fromChoiceCatalog(bogus));
  }

  @Test
  void toChoiceCatalog_lookupAndInternalLookup() {
    PSChoices lookup =
        new PSChoices(
            new PSUrlRequest("lookups", "../sys_lookup/foo.xml", new PSCollection<>(PSParam.class)),
            PSChoices.TYPE_LOOKUP);
    ContentTypeChoiceCatalog lookupCat = ContentTypeAdaptor.toChoiceCatalog(lookup);
    assertEquals("lookup", lookupCat.getType());
    assertEquals("../sys_lookup/foo.xml", lookupCat.getLookupHref());
    assertEquals("lookups", lookupCat.getLookupName());

    PSChoices internal =
        new PSChoices(
            new PSUrlRequest(null, "../sys_lookup/bar.xml", new PSCollection<>(PSParam.class)),
            PSChoices.TYPE_INTERNAL_LOOKUP);
    ContentTypeChoiceCatalog internalCat = ContentTypeAdaptor.toChoiceCatalog(internal);
    assertEquals("internalLookup", internalCat.getType());
    assertEquals("../sys_lookup/bar.xml", internalCat.getLookupHref());
  }

  @Test
  void toChoiceCatalog_tableInfo() {
    PSChoices choices = new PSChoices(new PSChoiceTableInfo("rxdefault", "RXLOOKUP", "LABEL", "VALUE"));
    ContentTypeChoiceCatalog cat = ContentTypeAdaptor.toChoiceCatalog(choices);
    assertEquals("tableinfo", cat.getType());
    assertEquals("rxdefault", cat.getTable().getDataSource());
    assertEquals("RXLOOKUP", cat.getTable().getTableName());
    assertEquals("LABEL", cat.getTable().getLabelColumn());
    assertEquals("VALUE", cat.getTable().getValueColumn());
  }

  @Test
  void fromChoiceCatalog_globalAndInternalLookup() {
    ContentTypeChoiceCatalog global = new ContentTypeChoiceCatalog();
    global.setType("global");
    global.setGlobalId(7);
    PSChoices globalChoices = ContentTypeAdaptor.fromChoiceCatalog(global);
    assertEquals(PSChoices.TYPE_GLOBAL, globalChoices.getType());
    assertEquals(7, globalChoices.getGlobal());

    ContentTypeChoiceCatalog internal = new ContentTypeChoiceCatalog();
    internal.setType("internalLookup");
    internal.setLookupHref("../sys_lookup/bar.xml");
    internal.setLookupName("  bar  ");
    PSChoices internalChoices = ContentTypeAdaptor.fromChoiceCatalog(internal);
    assertEquals(PSChoices.TYPE_INTERNAL_LOOKUP, internalChoices.getType());
    assertEquals("../sys_lookup/bar.xml", internalChoices.getLookup().getHref());
    assertEquals("bar", internalChoices.getLookup().getName());
  }

  @Test
  void fromChoiceCatalog_appliesSharedOptions() {
    ContentTypeChoiceCatalog body = new ContentTypeChoiceCatalog();
    body.setType("local");
    body.setEntries(List.of(new ContentTypeChoiceEntry("open", "Open")));
    body.setSortOrder("descending");

    ContentTypeChoiceNullEntry nullEntry = new ContentTypeChoiceNullEntry();
    nullEntry.setValue("none");
    nullEntry.setLabel("None");
    body.setNullEntry(nullEntry);

    ContentTypeChoiceDefaultSelected selected = new ContentTypeChoiceDefaultSelected();
    selected.setType("sequence");
    selected.setSequence(2);
    body.setDefaultSelected(List.of(selected));

    ContentTypeChoiceFilter filter = new ContentTypeChoiceFilter();
    filter.setDependentFields(
        List.of(new ContentTypeChoiceFilterField("category", "optional")));
    filter.setLookupHref("../sys_lookup/filter.xml");
    body.setFilter(filter);

    PSChoices choices = ContentTypeAdaptor.fromChoiceCatalog(body);
    assertEquals(PSChoices.TYPE_LOCAL, choices.getType());
    assertEquals(PSChoices.SORT_ORDER_DESCENDING, choices.getSortOrder());
    assertEquals("none", choices.getNullEntry().getValue());

    Iterator<?> it = choices.getDefaultSelected();
    assertTrue(it.hasNext());
    PSDefaultSelected first = (PSDefaultSelected) it.next();
    assertEquals(PSDefaultSelected.TYPE_SEQUENCE, first.getType());
    assertEquals(2, first.getSequence());

    assertEquals("../sys_lookup/filter.xml", choices.getChoiceFilter().getLookup().getHref());
    assertEquals(1, choices.getChoiceFilter().getDependentFields().size());
  }

  @Test
  void fromChoiceCatalog_localEntryValidation() {
    ContentTypeChoiceCatalog body = new ContentTypeChoiceCatalog();
    body.setType("local");
    body.setEntries(List.of(new ContentTypeChoiceEntry(null, "No value")));
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> ContentTypeAdaptor.fromChoiceCatalog(body));
    assertTrue(ex.getMessage().contains("choices.entries[0]"));

    ContentTypeChoiceCatalog empty = new ContentTypeChoiceCatalog();
    empty.setType("local");
    assertThrows(IllegalArgumentException.class, () -> ContentTypeAdaptor.fromChoiceCatalog(empty));
  }

  @Test
  void fromChoiceCatalog_tableInfoRequiresColumns() {
    ContentTypeChoiceCatalog body = new ContentTypeChoiceCatalog();
    body.setType("tableinfo");
    ContentTypeChoiceTable table = new ContentTypeChoiceTable();
    table.setTableName("RXLOOKUP");
    body.setTable(table);
    assertThrows(IllegalArgumentException.class, () -> ContentTypeAdaptor.fromChoiceCatalog(body));
  }

  @Test
  void lookupParams_roundTripThroughCatalog() {
    PSCollection<PSParam> params = new PSCollection<>(PSParam.class);
    params.add(new PSParam("q", new PSTextLiteral("abc")));
    params.add(new PSParam("empty", new PSTextLiteral("")));
    PSChoices lookup =
        new PSChoices(new PSUrlRequest("lookups", "../sys_lookup/foo.xml", params), PSChoices.TYPE_LOOKUP);

    ContentTypeChoiceCatalog cat = ContentTypeAdaptor.toChoiceCatalog(lookup);
    assertEquals(2, cat.getLookupParams().size());
    assertEquals("q", cat.getLookupParams().get(0).getName());
    assertEquals("abc", cat.getLookupParams().get(0).getValue());
    assertEquals("empty", cat.getLookupParams().get(1).getName());
    assertEquals("", cat.getLookupParams().get(1).getValue());

    PSChoices back = ContentTypeAdaptor.fromChoiceCatalog(cat);
    PSParam first = (PSParam) back.getLookup().getQueryParameters().next();
    assertEquals("q", first.getName());
    assertEquals("abc", first.getValue().getValueText());
  }

  @Test
  void lookupParams_emptyOnGet_isOmitted() {
    PSChoices lookup =
        new PSChoices(
            new PSUrlRequest(null, "../sys_lookup/bar.xml", new PSCollection<>(PSParam.class)),
            PSChoices.TYPE_INTERNAL_LOOKUP);
    ContentTypeChoiceCatalog cat = ContentTypeAdaptor.toChoiceCatalog(lookup);
    assertNull(cat.getLookupParams());
  }

  @Test
  void lookupParams_blankName_is400() {
    ContentTypeChoiceCatalog body = new ContentTypeChoiceCatalog();
    body.setType("lookup");
    body.setLookupHref("../sys_lookup/foo.xml");
    body.setLookupParams(List.of(new ContentTypeChoiceLookupParam("  ", "x")));
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> ContentTypeAdaptor.fromChoiceCatalog(body));
    assertTrue(ex.getMessage().contains("choices.lookupParams[0]"));
  }

  @Test
  void filterLookupParams_roundTripThroughCatalog() {
    PSCollection<PSChoiceFilter.DependentField> deps =
        new PSCollection<>(PSChoiceFilter.DependentField.class);
    deps.add(new PSChoiceFilter.DependentField("category", PSChoiceFilter.DependentField.TYPE_OPTIONAL));
    PSCollection<PSParam> params = new PSCollection<>(PSParam.class);
    params.add(new PSParam("site", new PSTextLiteral("main")));
    PSChoiceFilter filter =
        new PSChoiceFilter(deps, new PSUrlRequest("flt", "../sys_lookup/filter.xml", params));
    PSChoices choices =
        new PSChoices(
            new PSUrlRequest(null, "../sys_lookup/main.xml", new PSCollection<>(PSParam.class)),
            PSChoices.TYPE_LOOKUP);
    choices.setChoiceFilter(filter);

    ContentTypeChoiceCatalog cat = ContentTypeAdaptor.toChoiceCatalog(choices);
    assertEquals(1, cat.getFilter().getLookupParams().size());
    assertEquals("site", cat.getFilter().getLookupParams().get(0).getName());
    assertEquals("main", cat.getFilter().getLookupParams().get(0).getValue());

    PSChoices back = ContentTypeAdaptor.fromChoiceCatalog(cat);
    PSParam first =
        (PSParam) back.getChoiceFilter().getLookup().getQueryParameters().next();
    assertEquals("site", first.getName());
    assertEquals("main", first.getValue().getValueText());
  }

  @Test
  void filterLookupParams_blankName_is400() {
    ContentTypeChoiceCatalog body = new ContentTypeChoiceCatalog();
    body.setType("local");
    body.setEntries(List.of(new ContentTypeChoiceEntry("open", "Open")));
    ContentTypeChoiceFilter filter = new ContentTypeChoiceFilter();
    filter.setDependentFields(List.of(new ContentTypeChoiceFilterField("category", "optional")));
    filter.setLookupHref("../sys_lookup/filter.xml");
    filter.setLookupParams(List.of(new ContentTypeChoiceLookupParam(null, "x")));
    body.setFilter(filter);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> ContentTypeAdaptor.fromChoiceCatalog(body));
    assertTrue(ex.getMessage().contains("choices.filter.lookupParams[0]"));
  }

  @Test
  void localRoundTripPreservesSortOrderAndLabels() {
    PSCollection<PSEntry> local = new PSCollection<>(PSEntry.class);
    local.add(new PSEntry("open", new PSDisplayText("Open")));
    PSChoices choices = new PSChoices(local);
    choices.setSortOrder(PSChoices.SORT_ORDER_USER);

    ContentTypeChoiceCatalog cat = ContentTypeAdaptor.toChoiceCatalog(choices);
    assertEquals("local", cat.getType());
    assertEquals("user", cat.getSortOrder());
    assertEquals("Open", cat.getEntries().get(0).getLabel());

    PSChoices back = ContentTypeAdaptor.fromChoiceCatalog(cat);
    assertEquals(PSChoices.TYPE_LOCAL, back.getType());
    assertEquals(PSChoices.SORT_ORDER_USER, back.getSortOrder());
    PSEntry first = (PSEntry) back.getLocal().next();
    assertEquals("open", first.getValue());
  }
}
