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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSKey;
import com.percussion.cms.objectstore.PSSearch;
import com.percussion.cms.objectstore.PSSearchField;
import com.percussion.rest.searches.SearchDef;
import com.percussion.rest.searches.SearchFieldSummary;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * UI-06 POST create / PUT update / DELETE persist via {@code createSearches}/{@code
 * saveSearches}/{@code deleteSearches}. Admin only; unique name; no lock steal.
 */
@Tag("UnitTest")
class SearchAdaptorWriteTest {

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
  void create_usesCreateThenSaveAndReleasesLock() throws Exception {
    PSSearch search = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(search.getLabel()).thenReturn("My Search");
    when(search.getDescription()).thenReturn("created via REST");
    when(designWs.createSearches(
            eq(List.of("MySearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(search));
    stubCatalogVisibleAfterSave(search, "MySearch");

    SearchDef body = new SearchDef();
    body.setName("MySearch");
    body.setLabel("My Search");
    body.setDescription("created via REST");
    body.setDisplayFormatId("1");

    SearchDef out = adaptor.createSearch(body);

    assertEquals("MySearch", out.getName());
    assertEquals("My Search", out.getLabel());
    assertEquals("created via REST", out.getDescription());
    verify(designWs)
        .createSearches(
            eq(List.of("MySearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSSearch>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveSearches(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    assertEquals(1, saved.getValue().size());
    verify(search).setDisplayName("My Search");
    verify(search).setDescription("created via REST");
    verify(search).setDisplayFormatId("1");
    verify(designWs).findSearches(eq("MySearch"), isNull());
    verify(designWs, org.mockito.Mockito.atLeastOnce()).findAllSearches();
  }

  @Test
  void create_appliesFieldCriteriaBeforeSaveAndEchoesThem() throws Exception {
    PSSearch created = new PSSearch("FieldSearch");
    created.setType(PSSearch.TYPE_STANDARDSEARCH);
    PSKey key = PSSearch.createKey(new String[] {"42"});
    key.setPersisted(false);
    created.setLocator(key);
    when(designWs.createSearches(
            eq(List.of("FieldSearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(created));
    when(designWs.findAllSearches()).thenReturn(List.of()).thenReturn(List.of(created));

    SearchFieldSummary row = new SearchFieldSummary();
    row.setFieldName("sys_title");
    row.setDisplayName("Title");
    row.setOperator("like");
    row.setFieldValue("hello");
    row.setFieldType("Text");
    row.setPosition(0);
    SearchDef body = new SearchDef();
    body.setName("FieldSearch");
    body.setLabel("Field Search");
    body.setFields(List.of(row));

    SearchDef out = adaptor.createSearch(body);

    // The freshly created domain must carry the criteria into saveSearches
    // (#8263: POST dropped them) ...
    verify(designWs)
        .saveSearches(
            argThat(
                list -> {
                  if (list == null || list.size() != 1) {
                    return false;
                  }
                  var container = list.get(0).getFieldContainer();
                  return container.size() == 1
                      && "sys_title".equals(((PSSearchField) container.get(0)).getFieldName());
                }),
            eq(true),
            eq("test-session"),
            eq("Admin"));
    // ... and the reloaded detail echo carries the same rows.
    assertEquals(1, out.getFields().size());
    assertEquals("sys_title", out.getFields().get(0).getFieldName());
  }

  @Test
  void create_failsIfNotVisibleToFindAfterSave() throws Exception {
    PSSearch search = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.createSearches(
            eq(List.of("MySearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(search));
    when(designWs.findSearches(eq("MySearch"), isNull())).thenReturn(List.of());
    when(designWs.findAllSearches()).thenReturn(List.of());
    when(designWs.loadSearches(eq(List.of(guid)), eq(false), eq(false), any(), any()))
        .thenReturn(List.of(search));

    SearchDef body = new SearchDef();
    body.setName("MySearch");
    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> adaptor.createSearch(body));
    assertTrue(ex.getMessage().contains("findSearches"), ex.getMessage());
  }

  @Test
  void create_duplicateName_is409BeforeCreate() throws Exception {
    IPSCatalogSummary existing = mock(IPSCatalogSummary.class);
    when(existing.getName()).thenReturn("MySearch");
    when(designWs.findSearches(eq("MySearch"), isNull())).thenReturn(List.of(existing));

    SearchDef body = new SearchDef();
    body.setName("MySearch");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createSearch(body));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("already exists"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void create_duplicateName_fromFindAllSearches_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.findAllSearches()).thenReturn(List.of(existing));

    SearchDef body = new SearchDef();
    body.setName("MySearch");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createSearch(body));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("already exists"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void create_persistTimeDuplicate_is409() throws Exception {
    when(designWs.createSearches(
            eq(List.of("MySearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenThrow(
            new IllegalArgumentException("The name 'MySearch' for type 'SEARCH_DEF' already exists."));
    SearchDef body = new SearchDef();
    body.setName("MySearch");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createSearch(body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void create_blankName_throwsBeforeDesignWs() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(null));
    SearchDef blank = new SearchDef();
    blank.setName("  ");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(blank));
    assertTrue(ex.getMessage().contains("name is required"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void create_nameWithSpaces_throwsBeforeDesignWs() {
    SearchDef body = new SearchDef();
    body.setName("has space");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(body));
    assertEquals("name cannot contain whitespace", ex.getMessage());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void create_wildcardName_throwsBeforeDesignWs() {
    SearchDef body = new SearchDef();
    body.setName("My*Search");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(body));
    assertEquals("name must not contain wildcards", ex.getMessage());
  }

  @Test
  void create_viewType_is400() {
    SearchDef body = new SearchDef();
    body.setName("MyView");
    body.setType("View");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(body));
    assertTrue(ex.getMessage().toLowerCase().contains("view"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void create_nonAdmin_is403() {
    adaptor =
        new SearchAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> false);
    SearchDef body = new SearchDef();
    body.setName("MySearch");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createSearch(body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
  }

  @Test
  void create_missingSession_is403() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    SearchDef body = new SearchDef();
    body.setName("MySearch");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createSearch(body));
    assertEquals(403, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("session"), ex.getMessage());
  }

  @Test
  void update_loadsWithLockNoStealAndSavesFields() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    PSSearch locked = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(locked));
    stubCatalogVisibleAfterSave(locked, "MySearch");
    // Update lookup uses findAllSearches first; do not consume an empty unique-check stub.
    when(designWs.findAllSearches()).thenReturn(List.of(locked));

    SearchDef body = new SearchDef();
    body.setLabel("Updated");
    body.setDescription("new desc");
    body.setType("StandardSearch");
    body.setDisplayFormatId("2");

    SearchDef out = adaptor.saveSearch("MySearch", body);

    assertEquals("MySearch", out.getName());
    verify(locked).setDisplayName("Updated");
    verify(locked).setDescription("new desc");
    verify(locked).setDisplayFormatId("2");
    verify(designWs).saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs)
        .loadSearches(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin"));
  }

  @Test
  void update_unknown_returnsNull() throws Exception {
    when(designWs.findSearches(isNull(), isNull())).thenReturn(List.of());
    when(designWs.findViews(isNull(), isNull())).thenReturn(List.of());
    SearchDef body = new SearchDef();
    body.setLabel("Updated");
    assertNull(adaptor.saveSearch("missing", body));
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_view_is400() throws Exception {
    PSSearch view = stubSearch("View_All", PSSearch.TYPE_VIEW);
    when(view.isView()).thenReturn(true);
    stubCatalogLoad(view, true);
    SearchDef body = new SearchDef();
    body.setLabel("All");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveSearch("View_All", body));
    assertTrue(ex.getMessage().toLowerCase().contains("view"));
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_lockConflict_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(new PSErrorResultsException());

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.saveSearch("MySearch", new SearchDef()));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_nonAdmin_is403() {
    adaptor =
        new SearchAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.saveSearch("MySearch", new SearchDef()));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void delete_thenFindIsMissing() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(existing));

    assertTrue(adaptor.deleteSearch("MySearch"));
    verify(designWs)
        .deleteSearches(eq(List.of(guid)), eq(false), eq("test-session"), eq("Admin"));
  }

  @Test
  void delete_unknown_returnsFalse() throws Exception {
    when(designWs.findSearches(isNull(), isNull())).thenReturn(List.of());
    when(designWs.findViews(isNull(), isNull())).thenReturn(List.of());
    assertFalse(adaptor.deleteSearch("missing"));
    verify(designWs, never()).deleteSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void delete_lockConflict_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(new PSErrorResultsException());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteSearch("MySearch"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).deleteSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void delete_dependents_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(existing));
    PSErrorsException errors = new PSErrorsException();
    errors.addError(guid, new PSErrorException("Object has dependents"));
    doThrow(errors).when(designWs).deleteSearches(anyList(), eq(false), any(), any());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteSearch("MySearch"));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("depend"), ex.getMessage());
  }

  @Test
  void delete_nonAdmin_is403() {
    adaptor =
        new SearchAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteSearch("MySearch"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).deleteSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_setsNameAndSavesWithLock() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    PSSearch locked = stubSearch("Renamed", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(locked));
    // resolve → existing; uniqueness probe → empty; post-save reload → renamed row.
    when(designWs.findAllSearches())
        .thenReturn(List.of(existing))
        .thenReturn(List.of())
        .thenReturn(List.of(locked));

    SearchDef out = adaptor.renameSearch("MySearch", "Renamed");

    assertEquals("Renamed", out.getName());
    verify(locked).setName("Renamed");
    verify(designWs).saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs, never()).deleteSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_sameName_returnsCurrentWithoutSave() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);

    SearchDef out = adaptor.renameSearch("MySearch", "MySearch");

    assertEquals("MySearch", out.getName());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_caseOnly_savesWithNewCasing() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    PSSearch locked = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(locked));
    // resolve → existing; uniqueness is skipped for case-only; reload matches either casing.
    when(designWs.findAllSearches())
        .thenReturn(List.of(existing))
        .thenReturn(List.of(locked));

    SearchDef out = adaptor.renameSearch("MySearch", "mysearch");

    assertEquals("MySearch", out.getName());
    verify(locked).setName("mysearch");
    verify(designWs).saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void rename_toPackagedName_is403() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.renameSearch("MySearch", "Default_Search"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_unknown_returnsNull() {
    assertNull(adaptor.renameSearch("missing", "Renamed"));
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_packaged_is403() throws Exception {
    PSSearch existing = stubSearch("Default_Search", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameSearch("Default_Search", "Renamed"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_duplicate_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    IPSCatalogSummary taken = mock(IPSCatalogSummary.class);
    when(taken.getName()).thenReturn("Taken");
    when(designWs.findSearches(eq("Taken"), isNull())).thenReturn(List.of(taken));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.renameSearch("MySearch", "Taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_blankName_is400() {
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.renameSearch("MySearch", "  "));
    assertTrue(ex.getMessage().toLowerCase().contains("name"));
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_lockConflict_is409() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(new PSErrorResultsException());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.renameSearch("MySearch", "Renamed"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_view_is400() throws Exception {
    PSSearch view = stubSearch("View_All", PSSearch.TYPE_VIEW);
    when(view.isView()).thenReturn(true);
    stubCatalogLoad(view, true);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.renameSearch("View_All", "Renamed"));
    assertTrue(ex.getMessage().toLowerCase().contains("view"));
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_nonAdmin_is403() {
    adaptor =
        new SearchAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameSearch("MySearch", "Renamed"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void create_appliesExecutionAndPlacementSettings() throws Exception {
    PSSearch search = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.createSearches(
            eq(List.of("MySearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(search));
    stubCatalogVisibleAfterSave(search, "MySearch");

    SearchDef body = new SearchDef();
    body.setName("MySearch");
    body.setParentCategory(2);
    body.setMaximumResultSize(50);
    body.setCaseSensitive(true);
    body.setUserCustomizable(true);
    body.setUseExternalSearch(true);

    adaptor.createSearch(body);

    verify(search).setParentCategory(2);
    verify(search).setMaximumNumber(50);
    verify(search).setCaseSensitive(true);
    verify(search).setUserCustomizable(true);
    verify(search)
        .setProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE, PSSearch.SEARCH_ENGINE_TYPE_EXTERNAL);
  }

  @Test
  void create_omittedSettings_preserveStoredDefaults() throws Exception {
    PSSearch search = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.createSearches(
            eq(List.of("MySearch")),
            eq(List.of(PSSearch.TYPE_STANDARDSEARCH)),
            eq("test-session"),
            eq("Admin")))
        .thenReturn(List.of(search));
    stubCatalogVisibleAfterSave(search, "MySearch");

    SearchDef body = new SearchDef();
    body.setName("MySearch");

    adaptor.createSearch(body);

    verify(search, never()).setParentCategory(anyInt());
    verify(search, never()).setMaximumNumber(anyInt());
    verify(search, never()).setCaseSensitive(anyBoolean());
    verify(search, never()).setUserCustomizable(anyBoolean());
    verify(search, never()).setProperty(eq(PSSearch.PROP_SEARCH_ENGINE_TYPE), any());
  }

  @Test
  void create_invalidParentCategory_is400BeforeCreate() {
    SearchDef body = new SearchDef();
    body.setName("MySearch");
    body.setParentCategory(5);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(body));

    assertTrue(ex.getMessage().contains("parentCategory"), ex.getMessage());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void create_negativeMaximumResultSize_is400BeforeCreate() {
    SearchDef body = new SearchDef();
    body.setName("MySearch");
    body.setMaximumResultSize(-2);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createSearch(body));

    assertTrue(ex.getMessage().contains("maximumResultSize"), ex.getMessage());
    verify(designWs, never()).createSearches(anyList(), anyList(), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_savesExecutionAndPlacementSettings() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);
    PSSearch locked = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    when(designWs.loadSearches(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(locked));
    stubCatalogVisibleAfterSave(locked, "MySearch");
    when(designWs.findAllSearches()).thenReturn(List.of(locked));

    SearchDef body = new SearchDef();
    body.setParentCategory(3);
    body.setMaximumResultSize(-1);
    body.setCaseSensitive(false);
    body.setUserCustomizable(true);
    body.setUseExternalSearch(false);

    adaptor.saveSearch("MySearch", body);

    verify(locked).setParentCategory(3);
    verify(locked).setMaximumNumber(-1);
    verify(locked).setCaseSensitive(false);
    verify(locked).setUserCustomizable(true);
    verify(locked)
        .setProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE, PSSearch.SEARCH_ENGINE_TYPE_INTERNAL);
    verify(designWs).saveSearches(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void update_invalidParentCategory_is400BeforeLockLoad() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);

    SearchDef body = new SearchDef();
    body.setParentCategory(-1);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveSearch("MySearch", body));

    assertTrue(ex.getMessage().contains("parentCategory"), ex.getMessage());
    verify(designWs, never()).loadSearches(anyList(), eq(true), eq(false), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_negativeMaximumResultSize_is400BeforeLockLoad() throws Exception {
    PSSearch existing = stubSearch("MySearch", PSSearch.TYPE_STANDARDSEARCH);
    stubCatalogLoad(existing, false);

    SearchDef body = new SearchDef();
    body.setMaximumResultSize(-5);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.saveSearch("MySearch", body));

    assertTrue(ex.getMessage().contains("maximumResultSize"), ex.getMessage());
    verify(designWs, never()).loadSearches(anyList(), eq(true), eq(false), any(), any());
    verify(designWs, never()).saveSearches(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void applyWritableFields_partialBooleanAndEngineSettings() {
    PSSearch domain = mock(PSSearch.class);
    SearchDef body = new SearchDef();
    body.setCaseSensitive(false);
    body.setUseExternalSearch(false);

    SearchAdaptor.applyWritableFields(domain, body);

    verify(domain).setCaseSensitive(false);
    verify(domain).setProperty(PSSearch.PROP_SEARCH_ENGINE_TYPE, PSSearch.SEARCH_ENGINE_TYPE_INTERNAL);
    verify(domain, never()).setUserCustomizable(anyBoolean());
    verify(domain, never()).setParentCategory(anyInt());
    verify(domain, never()).setMaximumNumber(anyInt());
  }

  @Test
  void applyWritableFields_unlimitedMaximumResultSize() {
    PSSearch domain = mock(PSSearch.class);
    SearchDef body = new SearchDef();
    body.setMaximumResultSize(-1);

    SearchAdaptor.applyWritableFields(domain, body);

    verify(domain).setMaximumNumber(-1);
    verify(domain, never()).setCaseSensitive(anyBoolean());
    verify(domain, never()).setUserCustomizable(anyBoolean());
    verify(domain, never()).setParentCategory(anyInt());
  }

  @Test
  void applyWritableFields_packagedSearchRejectsExecutionSettings409() {
    PSSearch domain = mock(PSSearch.class);
    when(domain.getName()).thenReturn("Default_Search");
    SearchDef body = new SearchDef();
    body.setCaseSensitive(true);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> SearchAdaptor.applyWritableFields(domain, body));

    assertEquals(409, ex.getResponse().getStatus());
    verify(domain, never()).setCaseSensitive(anyBoolean());
  }

  @Test
  void resolveSearchType_defaultsAndAliases() {
    assertEquals(PSSearch.TYPE_STANDARDSEARCH, SearchAdaptor.resolveSearchType(null, true));
    assertNull(SearchAdaptor.resolveSearchType(null, false));
    assertEquals(PSSearch.TYPE_STANDARDSEARCH, SearchAdaptor.resolveSearchType("standard", true));
    assertEquals(PSSearch.TYPE_CUSTOMSEARCH, SearchAdaptor.resolveSearchType("custom", false));
    assertEquals(PSSearch.TYPE_USERSEARCH, SearchAdaptor.resolveSearchType("Search", true));
    assertThrows(IllegalArgumentException.class, () -> SearchAdaptor.resolveSearchType("View", true));
    assertThrows(IllegalArgumentException.class, () -> SearchAdaptor.resolveSearchType("nope", true));
  }

  @Test
  void requireValidName_rejectsSpacesAndWildcards() {
    assertEquals("MySearch", SearchAdaptor.requireValidName("MySearch"));
    assertThrows(IllegalArgumentException.class, () -> SearchAdaptor.requireValidName("  "));
    assertThrows(IllegalArgumentException.class, () -> SearchAdaptor.requireValidName("has space"));
    assertThrows(IllegalArgumentException.class, () -> SearchAdaptor.requireValidName("x*y"));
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

  private void stubCatalogVisibleAfterSave(PSSearch search, String name) throws Exception {
    IPSCatalogSummary sum = mock(IPSCatalogSummary.class);
    when(sum.getName()).thenReturn(name);
    when(sum.getGUID()).thenReturn(guid);
    when(designWs.findSearches(eq(name), isNull()))
        .thenReturn(List.of())
        .thenReturn(List.of(sum));
    when(designWs.findAllSearches()).thenReturn(List.of()).thenReturn(List.of(search));
    when(designWs.loadSearches(
            eq(List.of(guid)), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(search));
  }

  private void stubCatalogLoad(PSSearch search, boolean asView) throws Exception {
    IPSCatalogSummary sum = mock(IPSCatalogSummary.class);
    when(sum.getGUID()).thenReturn(guid);
    if (asView) {
      when(designWs.findSearches(isNull(), isNull())).thenReturn(List.of());
      when(designWs.findViews(isNull(), isNull())).thenReturn(List.of(sum));
      when(designWs.loadViews(anyList(), eq(false), eq(false), any(), any()))
          .thenReturn(List.of(search));
    } else {
      when(designWs.findSearches(isNull(), isNull())).thenReturn(List.of(sum));
      when(designWs.findAllSearches()).thenReturn(List.of(search));
      when(designWs.findViews(isNull(), isNull())).thenReturn(List.of());
      when(designWs.loadSearches(anyList(), eq(false), eq(false), any(), any()))
          .thenReturn(List.of(search));
    }
  }
}
