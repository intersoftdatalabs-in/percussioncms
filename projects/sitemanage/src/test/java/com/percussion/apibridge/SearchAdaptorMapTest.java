/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSSFields;
import com.percussion.cms.objectstore.PSSearch;
import com.percussion.cms.objectstore.PSSearchField;
import com.percussion.rest.searches.SearchDef;
import com.percussion.utils.guid.IPSGuid;
import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
@Tag("UnitTest")
class SearchAdaptorMapTest {

  @Test
  void toDef_mapsMetaAndFields() throws Exception {
    PSSearchField field = mock(PSSearchField.class);
    when(field.getFieldName()).thenReturn("sys_title");
    when(field.getDisplayName()).thenReturn("Title");
    when(field.getOperator()).thenReturn("=");
    when(field.getFieldValue()).thenReturn("x");
    when(field.getFieldType()).thenReturn("Text");
    when(field.getPosition()).thenReturn(0);

    PSSFields fields = mock(PSSFields.class);
    when(fields.size()).thenReturn(1);
    when(fields.get(0)).thenReturn(field);

    IPSGuid guid = mock(IPSGuid.class);
    when(guid.getHostId()).thenReturn(0L);
    when(guid.longValue()).thenReturn(123L);
    when(guid.toString()).thenReturn("0-301-123");
    when(guid.getType()).thenReturn((short) 301);
    when(guid.getUUID()).thenReturn(123);
    when(guid.toStringUntyped()).thenReturn("123");

    PSSearch s = mock(PSSearch.class);
    when(s.getGUID()).thenReturn(guid);
    when(s.getId()).thenReturn(10);
    when(s.getName()).thenReturn("All Content");
    when(s.getLabel()).thenReturn("All Content");
    when(s.getDescription()).thenReturn("desc");
    when(s.getType()).thenReturn("Search");
    when(s.getDisplayFormatId()).thenReturn("0-1-1");
    when(s.getUrl()).thenReturn("/Rhythmyx/search");
    when(s.getParentCategory()).thenReturn(1);
    when(s.getMaximumResultSize()).thenReturn(100);
    when(s.isUserSearch()).thenReturn(false);
    when(s.isCustomSearch()).thenReturn(false);
    when(s.isStandardSearch()).thenReturn(true);
    when(s.isUserCustomizable()).thenReturn(false);
    when(s.isCaseSensitive()).thenReturn(false);
    when(s.getFieldContainer()).thenReturn(fields);

    SearchDef d = SearchAdaptor.toDef(s);
    assertEquals("All Content", d.getName());
    assertTrue(d.isStandardSearch());
    assertFalse(d.isUserSearch());
    assertEquals(1, d.getFields().size());
    assertEquals("sys_title", d.getFields().get(0).getFieldName());
    assertFalse(d.getDesignGaps().isEmpty());
    assertTrue(
        d.getDesignGaps().stream()
            .noneMatch(g -> g.getMessage().toLowerCase().contains("create / update / delete not supported")));
    assertTrue(
        d.getDesignGaps().stream().noneMatch(g -> g.getMessage().toLowerCase().contains("field criterion")));
    assertTrue(
        d.getDesignGaps().stream()
            .noneMatch(g -> g.getMessage().toLowerCase().contains("rename")),
        "rename is supported since #8125; stale DESIGN_GAPS must be gone");
  }

  @Test
  void toDef_mapsFtsAndFolderScope() {
    PSSearch s = mock(PSSearch.class);
    when(s.getFieldContainer()).thenReturn(null);
    when(s.getProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE))
        .thenReturn(PSSearch.SEARCH_ENGINE_TYPE_EXTERNAL);
    when(s.useExternalSearch()).thenReturn(true);
    when(s.getProperty(PSSearch.PROP_SEARCH_MODE)).thenReturn(PSSearch.SEARCH_MODE_SIMPLE);
    when(s.getProperty(PSSearch.PROP_FULLTEXTQUERY)).thenReturn("foo bar");
    when(s.getProperty(PSSearch.PROP_QUERYTYPE)).thenReturn(PSSearch.QT_CONCEPT);
    when(s.getProperty(PSSearch.PROP_EXPANSIONLEVEL)).thenReturn("2");
    when(s.getProperty(PSSearch.PROP_BODYFILTER)).thenReturn("body only");
    when(s.getProperty(PSSearch.PROP_FOLDER_PATH)).thenReturn("//Sites/Default");
    when(s.getProperty(PSSearch.PROP_FOLDER_PATH_RECURSE)).thenReturn("false");

    SearchDef d = SearchAdaptor.toDef(s);

    assertEquals(PSSearch.SEARCH_ENGINE_TYPE_EXTERNAL, d.getSearchEngineType());
    assertTrue(d.isUseExternalSearch());
    assertEquals(PSSearch.SEARCH_MODE_SIMPLE, d.getSearchMode());
    assertEquals("foo bar", d.getFullTextQuery());
    assertEquals(PSSearch.QT_CONCEPT, d.getQueryType());
    assertEquals("2", d.getExpansionLevel());
    assertEquals("body only", d.getBodyFilter());
    assertEquals("//Sites/Default", d.getFolderPath());
    assertFalse(d.getIncludeSubFolders(), "explicit false must map to Boolean.FALSE");
  }

  @Test
  void toDef_absentFolderRecurseIsNull() {
    PSSearch s = mock(PSSearch.class);
    when(s.getFieldContainer()).thenReturn(null);

    assertNull(SearchAdaptor.toDef(s).getIncludeSubFolders());
  }

  @Test
  void applySearchOptions_writesProvidedValues() {
    PSSearch domain = mock(PSSearch.class);
    SearchDef body = new SearchDef();
    body.setSearchEngineType(PSSearch.SEARCH_ENGINE_TYPE_EXTERNAL);
    body.setSearchMode(PSSearch.SEARCH_MODE_ADVANCED);
    body.setFullTextQuery("q");
    body.setQueryType(PSSearch.QT_BOOLEAN);
    body.setExpansionLevel("1");
    body.setBodyFilter("filter");
    body.setFolderPath("//Sites/Default");
    body.setIncludeSubFolders(true);

    SearchAdaptor.applySearchOptions(domain, body);

    verify(domain).setProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE, PSSearch.SEARCH_ENGINE_TYPE_EXTERNAL);
    verify(domain).setProperty(PSSearch.PROP_SEARCH_MODE, PSSearch.SEARCH_MODE_ADVANCED);
    verify(domain).setProperty(PSSearch.PROP_FULLTEXTQUERY, "q");
    verify(domain).setProperty(PSSearch.PROP_QUERYTYPE, PSSearch.QT_BOOLEAN);
    verify(domain).setProperty(PSSearch.PROP_EXPANSIONLEVEL, "1");
    verify(domain).setProperty(PSSearch.PROP_BODYFILTER, "filter");
    verify(domain).setProperty(PSSearch.PROP_FOLDER_PATH, "//Sites/Default");
    verify(domain).setProperty(PSSearch.PROP_FOLDER_PATH_RECURSE, "true");
  }

  @Test
  void applySearchOptions_externalFlagWithoutEngineType() {
    PSSearch domain = mock(PSSearch.class);
    SearchDef body = new SearchDef();
    body.setUseExternalSearch(true);

    SearchAdaptor.applySearchOptions(domain, body);

    verify(domain).setProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE, PSSearch.SEARCH_ENGINE_TYPE_EXTERNAL);
  }

  @Test
  void applySearchOptions_blankEngineWithExternalFlagClears() {
    PSSearch domain = mock(PSSearch.class);
    SearchDef body = new SearchDef();
    body.setSearchEngineType("  ");
    body.setUseExternalSearch(true);

    SearchAdaptor.applySearchOptions(domain, body);

    verify(domain).removeProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE, null);
    verify(domain, never()).setProperty(eq(PSSearch.PROP_SEARCH_ENGINE_TYPE), any());
  }

  @Test
  void applyWritableFields_packagedSearchRejectsOptions409() {
    PSSearch domain = mock(PSSearch.class);
    when(domain.getName()).thenReturn("Default_Search");
    SearchDef body = new SearchDef();
    body.setFolderPath("//Sites/Default");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> SearchAdaptor.applyWritableFields(domain, body));

    assertEquals(409, ex.getResponse().getStatus());
    verify(domain, never()).setProperty(eq(PSSearch.PROP_FOLDER_PATH), any());
  }

  @Test
  void applySearchOptions_blankClearsAndNullLeavesUnchanged() {
    PSSearch domain = mock(PSSearch.class);
    SearchDef body = new SearchDef();
    body.setFolderPath("  ");
    body.setFullTextQuery("");

    SearchAdaptor.applySearchOptions(domain, body);

    verify(domain).removeProperty(PSSearch.PROP_FOLDER_PATH, null);
    verify(domain).removeProperty(PSSearch.PROP_FULLTEXTQUERY, null);
    verify(domain, never()).setProperty(eq(PSSearch.PROP_SEARCH_MODE), any());
  }

  @Test
  void mapFields_nullYieldsEmpty() {
    assertTrue(SearchAdaptor.mapFields(null).isEmpty());
  }
}
