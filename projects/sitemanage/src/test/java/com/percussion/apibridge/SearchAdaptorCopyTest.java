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

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSKey;
import com.percussion.cms.objectstore.PSSearch;
import com.percussion.cms.objectstore.PSSearchMultiProperty;
import com.percussion.cms.objectstore.PSSearchField;
import com.percussion.cms.objectstore.PSSFields;
import com.percussion.rest.searches.SearchDef;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Search copy (#8548, parent #1690): clones type, label, description, display format, custom URL,
 * FTS/folder-scope options, and field criteria into a new unique search; packaged/system searches
 * can be cloned into editable user copies; the source is not locked or modified.
 */
@Tag("UnitTest")
class SearchAdaptorCopyTest {

  private IPSUiDesignWs designWs;
  private SearchAdaptor adaptor;
  private IPSGuid guid;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSUiDesignWs.class);
    adaptor =
        new SearchAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> true);
    guid = mock(IPSGuid.class);
    when(guid.toString()).thenReturn("0-301-42");
    when(guid.toStringUntyped()).thenReturn("42");
    when(guid.getHostId()).thenReturn(0L);
    when(guid.longValue()).thenReturn(42L);
    when(guid.getType()).thenReturn((short) 301);
    when(guid.getUUID()).thenReturn(42);
    when(designWs.findSearches(any(), isNull())).thenReturn(List.of());
    when(designWs.findAllSearches()).thenReturn(List.of());
    when(designWs.findViews(any(), isNull())).thenReturn(List.of());
    when(designWs.findAllViews()).thenReturn(List.of());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void copy_clonesFieldsOptionsAndPackagedSourceIntoUserCopy() throws Exception {
    PSSearch source = stubSearch("Default_Search", PSSearch.TYPE_STANDARDSEARCH);
    when(source.getLabel()).thenReturn("Default CX New Search");
    when(source.getDescription()).thenReturn("Content Explorer Search");
    when(source.getDisplayFormatId()).thenReturn("3");
    when(source.isCaseSensitive()).thenReturn(true);
    when(source.getMaximumResultSize()).thenReturn(77);
    when(source.getParentCategory()).thenReturn(3);
    when(source.isUserCustomizable()).thenReturn(true);
    when(source.getProperty(PSSearch.PROP_SEARCH_MODE)).thenReturn("advanced");
    when(source.getProperty(PSSearch.PROP_FOLDER_PATH)).thenReturn("//Sites/Default");
    PSSearchField field = new PSSearchField("sys_title", "Title", "", PSSearchField.TYPE_TEXT, "");
    field.setFieldValue(PSSearchField.OP_LIKE, "hello");
    field.setPosition(0);
    PSSearchField multi = new PSSearchField("sys_contentid", "Content IDs", "", PSSearchField.TYPE_NUMBER, "");
    multi.setFieldValues(PSSearchField.OP_IN, List.of("1", "2", "3"));
    multi.setPosition(1);
    PSSearchField ext =
        new PSSearchField("sys_workflow", "External", "", PSSearchField.TYPE_TEXT, "external desc");
    ext.setMnemonic("W");
    ext.setExternalFieldValues("extContains", List.of("alpha", "beta"));
    ext.setPosition(2);
    PSSFields sourceFields = mock(PSSFields.class);
    when(sourceFields.size()).thenReturn(3);
    when(sourceFields.get(0)).thenReturn(field);
    when(sourceFields.get(1)).thenReturn(multi);
    when(sourceFields.get(2)).thenReturn(ext);
    when(source.getFieldContainer()).thenReturn(sourceFields);
    PSSearchMultiProperty customProp = new PSSearchMultiProperty("customEngineFlag");
    customProp.add("alpha");
    customProp.add("beta");
    PSSearchMultiProperty communityProp = new PSSearchMultiProperty(PSSearch.PROP_COMMUNITY);
    communityProp.add("55");
    when(source.getProperties()).thenReturn(List.of(customProp, communityProp).iterator());

    PSSearch created = persistedSearch("CopyDefault");
    when(designWs.findAllSearches())
        .thenReturn(List.of(source))
        .thenReturn(List.of())
        .thenReturn(List.of(created));
    when(designWs.createSearches(
            eq(List.of("CopyDefault")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(created));

    SearchDef out = adaptor.copySearch("Default_Search", "CopyDefault");

    assertEquals("CopyDefault", out.getName());
    assertEquals("Default CX New Search", out.getLabel());
    assertEquals("Content Explorer Search", out.getDescription());
    assertEquals("3", out.getDisplayFormatId());
    assertEquals("advanced", out.getSearchMode());
    assertEquals("//Sites/Default", out.getFolderPath());
    assertTrue(out.isCaseSensitive());
    assertEquals(77, out.getMaximumResultSize());
    assertEquals(3, out.getParentCategory());
    assertTrue(out.isUserCustomizable());
    assertEquals(3, out.getFields().size());
    assertEquals("sys_title", out.getFields().get(0).getFieldName());
    assertEquals("hello", out.getFields().get(0).getFieldValue());
    PSSearchField copiedMulti = (PSSearchField) created.getFieldContainer().get(1);
    assertEquals(PSSearchField.OP_IN, copiedMulti.getOperator());
    assertEquals(List.of("1", "2", "3"), copiedMulti.getFieldValues());
    PSSearchField copiedExt = (PSSearchField) created.getFieldContainer().get(2);
    assertEquals("extContains", copiedExt.getExternalOperator());
    assertEquals(List.of("alpha", "beta"), copiedExt.getFieldValues());
    assertEquals("external desc", copiedExt.getFieldDescription());
    assertEquals("W", copiedExt.getMnemonic());
    assertArrayEquals(
        new String[] {"alpha", "beta"}, created.getPropertyValues("customEngineFlag"));
    assertFalse(created.doesPropertyHaveValue(PSSearch.PROP_COMMUNITY, "55"));
    verify(designWs).saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));
    verify(designWs, never()).loadSearches(anyList(), anyBoolean(), anyBoolean(), any(), any());
    // Source was not mutated, and packaged copying does not reject the packaged source.
    assertEquals("Default_Search", source.getName());
  }

  @Test
  void copy_customUrlSearch_clonesUrlAndCustomFlag() throws Exception {
    PSSearch source = stubSearch("CustomSrc", PSSearch.TYPE_CUSTOMSEARCH);
    when(source.getUrl()).thenReturn("/Rhythmyx/site/foo");
    PSSearch created = persistedSearch("CustomCopy");
    when(designWs.findAllSearches())
        .thenReturn(List.of(source))
        .thenReturn(List.of())
        .thenReturn(List.of(created));
    when(designWs.createSearches(
            eq(List.of("CustomCopy")),
            eq(List.of(PSSearch.TYPE_CUSTOMSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(created));

    SearchDef out = adaptor.copySearch("CustomSrc", "CustomCopy");

    assertEquals("CustomCopy", out.getName());
    assertEquals("/Rhythmyx/site/foo", out.getUrl());
    assertTrue(out.isCustomSearch());
    assertEquals("/Rhythmyx/site/foo", created.getUrl());
    assertTrue(created.isCustomSearch());
    verify(designWs).saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void copy_viewSource_is400WithoutCreate() throws Exception {
    PSSearch view = stubSearch("View_All", PSSearch.TYPE_VIEW);
    when(view.isView()).thenReturn(true);
    IPSCatalogSummary sum = mock(IPSCatalogSummary.class);
    when(sum.getGUID()).thenReturn(guid);
    when(sum.getName()).thenReturn("View_All");
    when(designWs.findSearches(isNull(), isNull())).thenReturn(List.of());
    when(designWs.findViews(isNull(), isNull())).thenReturn(List.of(sum));
    when(designWs.loadViews(anyList(), eq(false), eq(false), any(), any()))
        .thenReturn(List.of(view));

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.copySearch("View_All", "CopyView"));
    assertTrue(ex.getMessage().toLowerCase().contains("view"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void copy_duplicateTargetName_is409BeforeCreate() throws Exception {
    PSSearch source = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubSourceFound(source);
    IPSCatalogSummary taken = mock(IPSCatalogSummary.class);
    when(taken.getName()).thenReturn("Taken");
    when(designWs.findSearches(eq("Taken"), isNull())).thenReturn(List.of(taken));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copySearch("MySearch", "Taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void copy_packagedTargetName_is409BeforeCreate() throws Exception {
    PSSearch source = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubSourceFound(source);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copySearch("MySearch", "Default_Search"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void copy_invalidName_is400BeforeLookup() {
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.copySearch("MySearch", "has space"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.copySearch("MySearch", "  "));
    assertThrows(IllegalArgumentException.class, () -> adaptor.copySearch("MySearch", "x*y"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void copy_missingSource_returnsNull() {
    assertNull(adaptor.copySearch("missing", "CopyMe"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void copy_persistTimeDuplicate_is409() throws Exception {
    PSSearch source = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubSourceFound(source);
    when(designWs.createSearches(
            eq(List.of("CopyMe")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenThrow(
            new IllegalArgumentException(
                "The name 'CopyMe' for type 'SEARCH_DEF' already exists."));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copySearch("MySearch", "CopyMe"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void copy_lockError_is409() throws Exception {
    PSSearch source = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubSourceFound(source);
    when(designWs.createSearches(
            eq(List.of("CopyMe")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenThrow(new PSLockErrorException(0, "lock failed", "stack"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copySearch("MySearch", "CopyMe"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void copy_saveError_is500() throws Exception {
    PSSearch source = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    PSSearch created = persistedSearch("CopyMe");
    when(designWs.findAllSearches()).thenReturn(List.of(source)).thenReturn(List.of());
    when(designWs.createSearches(
            eq(List.of("CopyMe")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(created));
    org.mockito.Mockito.doThrow(new PSErrorException("boom"))
        .when(designWs)
        .saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> adaptor.copySearch("MySearch", "CopyMe"));
    assertTrue(ex.getMessage().contains("Failed to copy search"), ex.getMessage());
  }

  @Test
  void copy_nonAdmin_is403() {
    adaptor =
        new SearchAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copySearch("MySearch", "CopyMe"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void copy_missingSession_is403() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copySearch("MySearch", "CopyMe"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void rename_lockConflict_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubSourceFound(existing);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(new PSErrorResultsException());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameSearch("MySearch", "Renamed"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  private void stubSourceFound(PSSearch source) throws Exception {
    when(designWs.findAllSearches()).thenReturn(List.of(source));
  }

  private static PSSearch persistedSearch(String name) throws Exception {
    PSSearch search = new PSSearch(name);
    PSKey key = PSSearch.createKey(new String[] {"43"});
    key.setPersisted(true);
    search.setLocator(key);
    return search;
  }

  private PSSearch stubSearch(String name, String type) {
    PSSearch s = mock(PSSearch.class);
    when(s.getName()).thenReturn(name);
    when(s.getLabel()).thenReturn(name);
    when(s.getDescription()).thenReturn("");
    when(s.getType()).thenReturn(type);
    when(s.getDisplayFormatId()).thenReturn("1");
    when(s.getUrl()).thenReturn(null);
    when(s.getParentCategory()).thenReturn(1);
    when(s.getMaximumResultSize()).thenReturn(100);
    when(s.isUserSearch()).thenReturn(PSSearch.TYPE_USERSEARCH.equals(type));
    when(s.isCustomSearch()).thenReturn(PSSearch.TYPE_CUSTOMSEARCH.equals(type));
    when(s.isCustomView()).thenReturn(false);
    when(s.isView()).thenReturn(PSSearch.TYPE_VIEW.equals(type));
    when(s.isStandardSearch()).thenReturn(PSSearch.TYPE_STANDARDSEARCH.equals(type));
    when(s.isUserCustomizable()).thenReturn(false);
    when(s.isCaseSensitive()).thenReturn(false);
    when(s.getFieldContainer()).thenReturn(null);
    when(s.getGUID()).thenReturn(guid);
    when(s.getId()).thenReturn(42);
    return s;
  }
}
