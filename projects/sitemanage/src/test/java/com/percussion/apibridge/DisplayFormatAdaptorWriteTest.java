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
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.nullable;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.PSCmsException;
import com.percussion.cms.objectstore.IPSDbComponent;
import com.percussion.cms.objectstore.PSDbComponent;
import com.percussion.cms.objectstore.PSDFMultiProperty;
import com.percussion.cms.objectstore.PSDisplayColumn;
import com.percussion.cms.objectstore.PSDisplayFormat;
import com.percussion.cms.objectstore.PSKey;
import com.percussion.rest.Guid;
import com.percussion.rest.ValueList;
import com.percussion.rest.displayformat.DisplayFormat;
import com.percussion.rest.displayformat.DisplayFormatProperty;
import com.percussion.rest.displayformat.DisplayFormatPropertyList;
import com.percussion.rest.displayformat.DisplayFormatCommunity;
import com.percussion.rest.displayformat.DisplayFormatColumn;
import com.percussion.rest.displayformat.DisplayFormatColumnList;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.PSErrorsException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import com.percussion.xml.PSXmlDocumentBuilder;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.w3c.dom.Document;

/**
 * UI-05 POST create / PUT update / DELETE persist via {@code createDisplayFormats}/{@code
 * saveDisplayFormats} and name-keyed {@code deleteDisplayFormats} with a resolved DISPLAYID
 * (JDBC row delete). Admin only; unique name; no lock steal; never an empty id list.
 */
@Tag("UnitTest")
class DisplayFormatAdaptorWriteTest {

  private IPSUiDesignWs designWs;
  private DisplayFormatAdaptor adaptor;
  private IPSGuid guid;
  private List<PSDisplayFormat> xmlDeleted;

  @BeforeEach
  void setUp() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSUiDesignWs.class);
    xmlDeleted = new ArrayList<>();
    adaptor =
        new DisplayFormatAdaptor(
            designWs,
            () -> true,
            (df, id, session, user) -> xmlDeleted.add(df));
    guid = new PSGuid(PSTypeEnum.DISPLAY_FORMAT, 42L);
    when(designWs.findDisplayFormats(any(), nullable(String.class)))
        .thenReturn(Collections.emptyList());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void create_usesCreateThenSaveAndReleasesLock() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(nativeDf));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);

    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    body.setLabel("My Format");
    body.setDescription("created via REST");

    DisplayFormat out = adaptor.createDisplayFormat(body);

    assertEquals("MyFmt", out.getName());
    assertEquals("My Format", out.getLabel());
    assertEquals("created via REST", out.getDescription());
    verify(designWs).createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    assertEquals(1, saved.getValue().size());
    assertEquals("My Format", saved.getValue().get(0).getDisplayName());
    assertEquals("created via REST", saved.getValue().get(0).getDescription());
  }

  @Test
  void create_persistsInitialColumns() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(nativeDf));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);

    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setDisplayName("Title");
    title.setPosition(0);
    DisplayFormatColumn workflow = new DisplayFormatColumn();
    workflow.setSource("sys_workflow");
    workflow.setDisplayName("Workflow");
    workflow.setPosition(1);
    cols.add(title);
    cols.add(workflow);
    body.setColumns(cols);

    adaptor.createDisplayFormat(body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals(2, persisted.getColumnContainer().size());
    assertEquals("sys_title", ((PSDisplayColumn) persisted.getColumnContainer().get(0)).getSource());
    assertEquals(
        "sys_workflow",
        ((PSDisplayColumn) persisted.getColumnContainer().get(1)).getSource());
  }

  @Test
  void create_duplicateName_is409BeforeCreate() throws Exception {
    IPSCatalogSummary existing = mock(IPSCatalogSummary.class);
    when(existing.getName()).thenReturn("MyFmt");
    when(designWs.findDisplayFormats(eq("MyFmt"), nullable(String.class)))
        .thenReturn(List.of(existing));

    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createDisplayFormat(body));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("already exists"));
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void create_persistTimeDuplicate_is409() throws Exception {
    when(designWs.createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin")))
        .thenThrow(
            new IllegalArgumentException(
                "The name 'MyFmt' for type 'DISPLAY_FORMAT' already exists."));
    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createDisplayFormat(body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void create_blankName_throwsBeforeDesignWs() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.createDisplayFormat(null));
    DisplayFormat blank = new DisplayFormat();
    blank.setName("  ");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createDisplayFormat(blank));
    assertTrue(ex.getMessage().contains("name is required"));
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void create_nameWithSpaces_throwsBeforeDesignWs() {
    DisplayFormat body = new DisplayFormat();
    body.setName("has space");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createDisplayFormat(body));
    assertEquals("name cannot contain whitespace", ex.getMessage());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void create_wildcardName_throwsBeforeDesignWs() {
    DisplayFormat body = new DisplayFormat();
    body.setName("My*Fmt");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.createDisplayFormat(body));
    assertEquals("name must not contain wildcards", ex.getMessage());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void create_nonAdmin_is403() {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createDisplayFormat(body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void create_reloadRejectsByAuthorReplay_returnsCreatedName() throws Exception {
    PSDisplayFormat created = nativeDisplayFormat(99, "MyFmt");
    created.setDisplayName("My Format");
    created.setDescription("created via REST");
    PSDisplayFormat byAuthor = nativeDisplayFormat(5, "By_Author");
    byAuthor.setDisplayName("By Author");
    when(designWs.createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(byAuthor);
    when(designWs.findDisplayFormat(eq(created.getGUID()))).thenReturn(byAuthor);

    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    body.setLabel("My Format");
    body.setDescription("created via REST");

    DisplayFormat out = adaptor.createDisplayFormat(body);

    assertEquals("MyFmt", out.getName());
    assertEquals("My Format", out.getLabel());
    assertEquals("created via REST", out.getDescription());
  }

  @Test
  void findByKey_rejectsByAuthorReplay_usesCatalogSummary() throws Exception {
    PSDisplayFormat byAuthor = nativeDisplayFormat(5, "By_Author");
    byAuthor.setDisplayName("By Author");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(byAuthor);
    IPSCatalogSummary summary = mock(IPSCatalogSummary.class);
    when(summary.getName()).thenReturn("MyFmt");
    when(summary.getLabel()).thenReturn("My Format");
    when(summary.getDescription()).thenReturn("from catalog");
    when(summary.getGUID()).thenReturn(guid);
    when(designWs.findDisplayFormats(eq("MyFmt"), nullable(String.class)))
        .thenReturn(List.of(summary));
    when(designWs.findDisplayFormat(eq(guid))).thenReturn(byAuthor);

    DisplayFormat got = adaptor.findDisplayFormatByKey("MyFmt");

    assertEquals("MyFmt", got.getName());
    assertEquals("My Format", got.getLabel());
  }

  @Test
  void identityMatchesKey_requiresNameOrGuid() {
    DisplayFormat df = new DisplayFormat();
    df.setName("MyFmt");
    df.setInternalName("MyFmt");
    df.setGuidString("0-31-99");
    assertTrue(DisplayFormatAdaptor.identityMatchesKey(df, "MyFmt"));
    assertTrue(DisplayFormatAdaptor.identityMatchesKey(df, "0-31-99"));
    assertFalse(DisplayFormatAdaptor.identityMatchesKey(df, "By_Author"));
    assertFalse(DisplayFormatAdaptor.identityMatchesKey(null, "MyFmt"));
    DisplayFormat unnamed = new DisplayFormat();
    unnamed.setGuidString("0-31-301");
    assertFalse(DisplayFormatAdaptor.identityMatchesKey(unnamed, "By_Author"));
    assertTrue(DisplayFormatAdaptor.identityMatchesKey(unnamed, "0-31-301"));
    unnamed.setName("display_format_1");
    assertFalse(DisplayFormatAdaptor.identityMatchesKey(unnamed, "By_Author"));
    assertTrue(DisplayFormatAdaptor.identityMatchesKey(unnamed, "display_format_1"));
  }

  @Test
  void findByGuid_rejectsByAuthorReplay() throws Exception {
    PSDisplayFormat byAuthor = nativeDisplayFormat(5, "By_Author");
    IPSGuid requested = new PSGuid(PSTypeEnum.DISPLAY_FORMAT, 1031L);
    when(designWs.findDisplayFormat(eq(requested))).thenReturn(byAuthor);

    assertNull(adaptor.findDisplayFormat(requested));
    assertNull(adaptor.findDisplayFormatByKey(requested.toString()));
  }

  @Test
  void findByKey_guidUsesCatalogNameWhenLoadReplaysByAuthor() throws Exception {
    IPSGuid requested = new PSGuid(PSTypeEnum.DISPLAY_FORMAT, 1031L);
    PSDisplayFormat replayed = nativeDisplayFormat(1031, "By_Author");
    IPSCatalogSummary summary = mock(IPSCatalogSummary.class);
    when(summary.getName()).thenReturn("MyFmt");
    when(summary.getLabel()).thenReturn("My Format");
    when(summary.getGUID()).thenReturn(requested);
    when(designWs.findDisplayFormats(nullable(String.class), nullable(String.class)))
        .thenReturn(List.of(summary));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(null);
    when(designWs.findDisplayFormat(eq(requested))).thenReturn(replayed);

    DisplayFormat got = adaptor.findDisplayFormatByKey(requested.toString());

    assertEquals("MyFmt", got.getName());
    assertEquals("My Format", got.getLabel());
  }

  @Test
  void create_missingSession_is403() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.createDisplayFormat(body));
    assertEquals(403, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("session"), ex.getMessage());
  }

  @Test
  void create_thenGetByName_returnsFormat() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setDisplayName("My Format");
    nativeDf.setDescription("created via REST");
    when(designWs.createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(nativeDf));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);

    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    body.setLabel("My Format");
    body.setDescription("created via REST");

    adaptor.createDisplayFormat(body);
    DisplayFormat got = adaptor.findDisplayFormatByKey("MyFmt");

    assertEquals("MyFmt", got.getName());
    assertEquals("My Format", got.getLabel());
    assertEquals("created via REST", got.getDescription());
  }

  @Test
  void update_loadsWithLockAndSavesLabelDescription() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    body.setDescription("updated desc");

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    assertEquals("MyFmt", out.getName());
    assertEquals("Updated", out.getLabel());
    assertEquals("updated desc", out.getDescription());
    verify(designWs)
        .loadDisplayFormats(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin"));
    verify(designWs).saveDisplayFormats(anyList(), eq(true), eq("test-session"), eq("Admin"));
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void update_replacesColumnsWhenPresent() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setDisplayName("Title");
    title.setPosition(0);
    DisplayFormatColumn created = new DisplayFormatColumn();
    created.setSource("sys_contentcreatedby");
    created.setDisplayName("Created by");
    created.setPosition(1);
    cols.add(title);
    cols.add(created);
    body.setColumns(cols);

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals(2, persisted.getColumnContainer().size());
    assertEquals("sys_title", ((PSDisplayColumn) persisted.getColumnContainer().get(0)).getSource());
    assertEquals(
        "sys_contentcreatedby",
        ((PSDisplayColumn) persisted.getColumnContainer().get(1)).getSource());
    assertEquals("MyFmt", out.getName());
  }

  @Test
  void update_persistsDefaultSortColumnAndDirection() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setDisplayName("Title");
    title.setPosition(0);
    title.setAscendingSort(true);
    DisplayFormatColumn created = new DisplayFormatColumn();
    created.setSource("sys_contentcreatedby");
    created.setDisplayName("Created by");
    created.setPosition(1);
    created.setAscendingSort(false);
    cols.add(title);
    cols.add(created);
    body.setColumns(cols);
    body.setSortedColumnNames("sys_contentcreatedby");

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals("sys_contentcreatedby", persisted.getSortedColumnName());
    assertTrue(persisted.isDescendingSort());
    assertFalse(persisted.isAscendingSort());
    assertFalse(((PSDisplayColumn) persisted.getColumnContainer().get(1)).isAscendingSort());
    assertTrue(((PSDisplayColumn) persisted.getColumnContainer().get(0)).isAscendingSort());
  }

  @Test
  void update_unknownSortColumn_is400() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    cols.add(title);
    body.setColumns(cols);
    body.setSortedColumnNames("sys_missing");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertTrue(ex.getMessage().contains("unknown sort column"), ex.getMessage());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_invalidColumnSource_is400() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn bad = new DisplayFormatColumn();
    bad.setSource("has space");
    cols.add(bad);
    body.setColumns(cols);

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertTrue(ex.getMessage().contains("whitespace"), ex.getMessage());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_sortedColumnNamesWithoutColumns_appliesAgainstStoredList() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    addNativeColumn(nativeDf, "sys_contentcreatedby", 1, true);
    nativeDf.setProperty(PSDisplayFormat.PROP_SORT_COLUMN, "sys_title");
    nativeDf.setProperty(PSDisplayFormat.PROP_SORT_DIRECTION, PSDisplayFormat.SORT_DESCENDING);
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setSortedColumnNames("sys_contentcreatedby");

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals("sys_contentcreatedby", persisted.getSortedColumnName());
    assertTrue(persisted.isDescendingSort());
    assertFalse(persisted.isAscendingSort());
  }

  @Test
  void update_sortedColumnNamesWithoutColumns_unknown_is400() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setSortedColumnNames("sys_missing");

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertTrue(ex.getMessage().contains("unknown sort column"), ex.getMessage());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_sortColumnCasingNormalizedToLowercase() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setDisplayName("Title");
    title.setPosition(0);
    title.setAscendingSort(true);
    cols.add(title);
    body.setColumns(cols);
    body.setSortedColumnNames("Sys_Title");

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    assertEquals("sys_title", saved.getValue().get(0).getSortedColumnName());
  }

  @Test
  void update_omittedColumns_leavesExisting() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setColumnList(nativeDf.getColumnContainer());
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");

    adaptor.updateDisplayFormat("MyFmt", body);
    verify(designWs).saveDisplayFormats(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void update_allowedCommunities_restrictsToKnownCommunity() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    Map<IPSGuid, String> catalog = new HashMap<>();
    catalog.put(communityGuid, "Default");
    adaptor =
        new DisplayFormatAdaptor(
            designWs, () -> true, (df, id, session, user) -> xmlDeleted.add(df), () -> catalog);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setAllowedCommunities(
        List.of(new DisplayFormatCommunity(communityGuid.toString(), "Default")));

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, String.valueOf(communityGuid.longValue())));
    assertFalse(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));
    assertEquals(1, out.getAllowedCommunities().size());
    assertEquals("Default", out.getAllowedCommunities().get(0).getName());
  }

  @Test
  void update_allCommunitiesSentinelRow_isAllCommunities() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    Map<IPSGuid, String> catalog = new HashMap<>();
    catalog.put(communityGuid, "Default");
    adaptor =
        new DisplayFormatAdaptor(
            designWs, () -> true, (df, id, session, user) -> xmlDeleted.add(df), () -> catalog);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.addCommunity(String.valueOf(communityGuid.longValue()));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setAllowedCommunities(
        List.of(new DisplayFormatCommunity(PSDisplayFormat.PROP_COMMUNITY_ALL, "-1")));

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));
  }

  @Test
  void update_emptyAllowedCommunities_isAllCommunities() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    Map<IPSGuid, String> catalog = new HashMap<>();
    catalog.put(communityGuid, "Default");
    adaptor =
        new DisplayFormatAdaptor(
            designWs, () -> true, (df, id, session, user) -> xmlDeleted.add(df), () -> catalog);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.addCommunity(String.valueOf(communityGuid.longValue()));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setAllowedCommunities(new ArrayList<>());

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));
  }

  @Test
  void update_unknownCommunity_is400() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    Map<IPSGuid, String> catalog = new HashMap<>();
    catalog.put(communityGuid, "Default");
    adaptor =
        new DisplayFormatAdaptor(
            designWs, () -> true, (df, id, session, user) -> xmlDeleted.add(df), () -> catalog);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setAllowedCommunities(List.of(new DisplayFormatCommunity("0-10-99999", "Missing")));

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertTrue(ex.getMessage().contains("unknown community"), ex.getMessage());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_allowedCommunities_nonAdmin_is403() throws Exception {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    DisplayFormat body = new DisplayFormat();
    body.setAllowedCommunities(List.of(new DisplayFormatCommunity("0-10-1001", "Default")));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_omittedAllowedCommunities_leavesExisting() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.addCommunity(String.valueOf(communityGuid.longValue()));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, String.valueOf(communityGuid.longValue())));
  }

  @Test
  void update_descriptionOnly_keepsNameColumnsAndCommunities_blankClears() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setDisplayName("My Format");
    nativeDf.setDescription("old desc");
    addNativeColumn(nativeDf, "sys_contentcreatedby", 1, true);
    nativeDf.addCommunity(String.valueOf(communityGuid.longValue()));
    int columnCount = nativeDf.getColumnContainer().size();
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setDescription("folder list");
    assertNull(body.getColumns());
    assertNull(body.getAllowedCommunities());

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals("MyFmt", persisted.getName());
    assertEquals("My Format", persisted.getDisplayName());
    assertEquals("folder list", persisted.getDescription());
    assertEquals(columnCount, persisted.getColumnContainer().size());
    assertEquals(
        "sys_contentcreatedby",
        ((PSDisplayColumn) persisted.getColumnContainer().get(columnCount - 1)).getSource());
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, String.valueOf(communityGuid.longValue())));
    assertEquals("folder list", out.getDescription());
    assertEquals("MyFmt", out.getName());

    DisplayFormat clear = new DisplayFormat();
    clear.setDescription("");
    DisplayFormat cleared = adaptor.updateDisplayFormat("MyFmt", clear);
    assertEquals("", cleared.getDescription());
    assertEquals("MyFmt", persisted.getName());
    assertEquals(columnCount, persisted.getColumnContainer().size());
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, String.valueOf(communityGuid.longValue())));
  }

  @Test
  void update_labelOnly_keepsNameDescriptionColumns_blankEchoesName() throws Exception {
    IPSGuid communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setDisplayName("My Format");
    nativeDf.setDescription("old desc");
    addNativeColumn(nativeDf, "sys_contentcreatedby", 1, true);
    nativeDf.addCommunity(String.valueOf(communityGuid.longValue()));
    int columnCount = nativeDf.getColumnContainer().size();
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setLabel(" note ");
    assertNull(body.getColumns());
    assertNull(body.getDescription());
    assertNull(body.getAllowedCommunities());

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals("MyFmt", persisted.getName());
    assertEquals("note", persisted.getDisplayName());
    assertEquals("old desc", persisted.getDescription());
    assertEquals(columnCount, persisted.getColumnContainer().size());
    assertEquals(
        "sys_contentcreatedby",
        ((PSDisplayColumn) persisted.getColumnContainer().get(columnCount - 1)).getSource());
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, String.valueOf(communityGuid.longValue())));
    assertEquals("note", out.getLabel());
    assertEquals("MyFmt", out.getName());
    assertEquals("old desc", out.getDescription());

    DisplayFormat clear = new DisplayFormat();
    clear.setLabel("   ");
    DisplayFormat cleared = adaptor.updateDisplayFormat("MyFmt", clear);
    assertEquals("MyFmt", persisted.getName());
    assertEquals("MyFmt", persisted.getDisplayName());
    assertEquals("old desc", persisted.getDescription());
    assertEquals(columnCount, persisted.getColumnContainer().size());
    assertEquals("MyFmt", cleared.getName());
    assertEquals("MyFmt", cleared.getLabel());
    assertEquals("old desc", cleared.getDescription());

    String tooLong = "n".repeat(PSDisplayFormat.DISPLAYNAME_LENGTH + 1);
    DisplayFormat oversized = new DisplayFormat();
    oversized.setLabel(tooLong);
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", oversized));
    assertTrue(ex.getMessage().contains("must not exceed"), ex.getMessage());
    assertEquals("MyFmt", persisted.getName());
    assertEquals("MyFmt", persisted.getDisplayName());
  }

  @Test
  void update_labelOnly_nonAdmin_is403() {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    DisplayFormat body = new DisplayFormat();
    body.setLabel("note");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void isAllCommunitiesSentinel_isGuidOrKeyOnly() {
    assertTrue(DisplayFormatAdaptor.isAllCommunitiesSentinel("-1", "Default"));
    assertTrue(DisplayFormatAdaptor.isAllCommunitiesSentinel("-1", "-1"));
    assertFalse(DisplayFormatAdaptor.isAllCommunitiesSentinel("0-13-10", "-1"));
    assertFalse(DisplayFormatAdaptor.isAllCommunitiesSentinel("", "-1"));
    assertFalse(DisplayFormatAdaptor.isAllCommunitiesSentinel(null, "-1"));
  }

  @Test
  void requireKnownCommunityId_skipsNullCatalogName() {
    IPSGuid named = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    IPSGuid unnamed = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1002L);
    Map<IPSGuid, String> catalog = new HashMap<>();
    catalog.put(named, "Default");
    catalog.put(unnamed, null);
    assertEquals(
        String.valueOf(named.longValue()),
        DisplayFormatAdaptor.requireKnownCommunityId("", "Default", catalog));
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> DisplayFormatAdaptor.requireKnownCommunityId("", "Nope", catalog));
    assertTrue(ex.getMessage().contains("unknown community"), ex.getMessage());
  }

  @Test
  void requireValidColumnSource_rejectsBlankAndPath() {
    IllegalArgumentException blank =
        assertThrows(IllegalArgumentException.class, () -> DisplayFormatAdaptor.requireValidColumnSource("  "));
    assertTrue(blank.getMessage().contains("required"));
    IllegalArgumentException path =
        assertThrows(
            IllegalArgumentException.class,
            () -> DisplayFormatAdaptor.requireValidColumnSource("../sys_title"));
    assertTrue(path.getMessage().contains("invalid"));
    assertEquals("sys_title", DisplayFormatAdaptor.requireValidColumnSource("sys_title"));
  }

  @Test
  void findByName_rejectsByAuthorReplayAndLoadsSummaryGuid() throws Exception {
    PSDisplayFormat replayed = nativeDisplayFormat(5, "By_Author");
    PSDisplayFormat real = nativeDisplayFormat(42, "MyFmt");
    IPSCatalogSummary summary = mock(IPSCatalogSummary.class);
    when(summary.getName()).thenReturn("MyFmt");
    when(summary.getGUID()).thenReturn(guid);
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(replayed);
    when(designWs.findDisplayFormats(eq("MyFmt"), nullable(String.class)))
        .thenReturn(List.of(summary));
    when(designWs.findDisplayFormat(eq(guid))).thenReturn(real);

    DisplayFormat out = adaptor.findDisplayFormatByKey("MyFmt");

    assertEquals("MyFmt", out.getName());
    assertEquals(42, out.getDisplayId());
  }

  @Test
  void update_unknown_returnsNull() {
    when(designWs.findDisplayFormat(eq("missing"))).thenReturn(null);
    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    assertNull(adaptor.updateDisplayFormat("missing", body));
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_emptyLoad_is409() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of());

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("design lock required"), ex.getMessage());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_notFoundError_returnsNull() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    PSErrorResultsException notFound = new PSErrorResultsException();
    notFound.addError(guid, new PSErrorException("Object not found"));
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(notFound);

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    assertNull(adaptor.updateDisplayFormat("MyFmt", body));
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_rejectsByAuthorReplayLoad() throws Exception {
    PSDisplayFormat catalog = nativeDisplayFormat(1031, "MyFmt");
    PSDisplayFormat replayed = nativeDisplayFormat(5, "By_Author");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(catalog);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(replayed));

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_lockConflict_is409() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(lockResultsException());

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void update_nonAdmin_is403() {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated");
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void nativeForDelete_rejectsReplayUnpersistedLoad() throws Exception {
    PSDisplayFormat replayed = new PSDisplayFormat();
    replayed.setName("By_Type");
    replayed.setInternalName("By_Type");
    assertTrue(replayed.getDisplayId() <= 0);
    DisplayFormat existing = new DisplayFormat();
    existing.setName("MyFmt");
    existing.setDisplayId(42);
    PSDisplayFormat out = DisplayFormatAdaptor.nativeForDelete(replayed, existing, "MyFmt");
    assertEquals("MyFmt", out.getName());
    assertEquals(42, out.getDisplayId());
    assertTrue(out.getDisplayId() > 0);
  }

  @Test
  void nativeForDelete_keepsMatchingPersistedLoad() throws Exception {
    PSDisplayFormat loaded = nativeDisplayFormat(42, "MyFmt");
    DisplayFormat existing = new DisplayFormat();
    existing.setName("MyFmt");
    existing.setDisplayId(42);
    PSDisplayFormat out = DisplayFormatAdaptor.nativeForDelete(loaded, existing, "MyFmt");
    assertEquals(42, out.getDisplayId());
    assertEquals("MyFmt", out.getName());
  }

  @Test
  void ensureMarkedForDeletion_setsMarkedStateOnPersistedKey() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    DisplayFormatAdaptor.ensureMarkedForDeletion(nativeDf);
    assertEquals(IPSDbComponent.DBSTATE_MARKEDFORDELETE, nativeDf.getState());
  }

  @Test
  void delete_thenGetByName_isNotFound() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    assertTrue(adaptor.deleteDisplayFormat("MyFmt"));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(null);
    assertNull(adaptor.findDisplayFormatByKey("MyFmt"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> deleted = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .deleteDisplayFormats(deleted.capture(), eq(false), eq("test-session"), eq("Admin"));
    assertEquals(1, deleted.getValue().size());
    assertEquals(42, deleted.getValue().get(0).getUUID());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void delete_nameKeyResolvesNativeDisplayId_neverEmptyIds() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "qa4091fmt");
    when(designWs.findDisplayFormat(eq("qa4091fmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    IPSGuid resolved = adaptor.resolvePersistedGuid("qa4091fmt");
    assertEquals(42, resolved.getUUID());
    assertTrue(adaptor.deleteDisplayFormat("qa4091fmt"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> deleted = ArgumentCaptor.forClass(List.class);
    verify(designWs).deleteDisplayFormats(deleted.capture(), eq(false), any(), any());
    assertFalse(deleted.getValue().isEmpty());
    assertEquals(42, deleted.getValue().get(0).getUUID());
  }

  @Test
  void resolvePersistedGuid_rejectsUnpersisted() throws Exception {
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(null);
    assertNull(adaptor.resolvePersistedGuid("MyFmt"));
    assertFalse(adaptor.deleteDisplayFormat("MyFmt"));
    verify(designWs, never()).deleteDisplayFormats(anyList(), anyBoolean(), any(), any());
    verify(designWs, never()).loadDisplayFormats(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void isEmptyIdsFailure_detectsValidateParametersMessage() {
    assertTrue(
        DisplayFormatAdaptor.isEmptyIdsFailure(
            new IllegalArgumentException("ids cannot be null or empty")));
    assertFalse(
        DisplayFormatAdaptor.isEmptyIdsFailure(new IllegalArgumentException("name is required")));
    assertFalse(DisplayFormatAdaptor.isEmptyIdsFailure(null));
  }

  @Test
  void delete_unknown_returnsFalse() throws Exception {
    when(designWs.findDisplayFormat(eq("missing"))).thenReturn(null);
    assertFalse(adaptor.deleteDisplayFormat("missing"));
    assertTrue(xmlDeleted.isEmpty());
    verify(designWs, never()).deleteDisplayFormats(anyList(), anyBoolean(), any(), any());
    verify(designWs, never()).loadDisplayFormats(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void delete_lockConflict_is409() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(new PSErrorResultsException());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteDisplayFormat("MyFmt"));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(xmlDeleted.isEmpty());
    verify(designWs, never()).deleteDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void delete_inUse_is409() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));
    PSErrorsException deps = new PSErrorsException();
    deps.addError(guid, new PSErrorException("Display format has dependents"));
    org.mockito.Mockito.doThrow(deps)
        .when(designWs)
        .deleteDisplayFormats(anyList(), anyBoolean(), any(), any());

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteDisplayFormat("MyFmt"));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("depend"), ex.getMessage());
  }

  @Test
  void delete_xmlPersistFailure_is500() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));
    PSErrorsException failed = new PSErrorsException();
    failed.addError(guid, new PSErrorException("Xml Document Expected, none supplied"));
    org.mockito.Mockito.doThrow(failed)
        .when(designWs)
        .deleteDisplayFormats(anyList(), anyBoolean(), any(), any());

    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> adaptor.deleteDisplayFormat("MyFmt"));
    assertTrue(ex.getMessage().toLowerCase().contains("delete"), ex.getMessage());
  }

  @Test
  void delete_lockLoadEmptyIds_stillDeletesResolvedId() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(new IllegalArgumentException("ids cannot be null or empty"));

    assertTrue(adaptor.deleteDisplayFormat("MyFmt"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<IPSGuid>> deleted = ArgumentCaptor.forClass(List.class);
    verify(designWs).deleteDisplayFormats(deleted.capture(), eq(false), any(), any());
    assertEquals(42, deleted.getValue().get(0).getUUID());
  }

  @Test
  void delete_emptyIdsFromDesignWs_isNot400IdsMessage() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));
    org.mockito.Mockito.doThrow(new IllegalArgumentException("ids cannot be null or empty"))
        .when(designWs)
        .deleteDisplayFormats(anyList(), anyBoolean(), any(), any());

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.deleteDisplayFormat("MyFmt"));
    assertTrue(ex.getMessage().contains("ids cannot be null or empty"), ex.getMessage());
  }

  @Test
  void delete_nonAdmin_is403() throws Exception {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.deleteDisplayFormat("MyFmt"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).deleteDisplayFormats(anyList(), anyBoolean(), any(), any());
    verify(designWs, never()).loadDisplayFormats(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void isLockError_detectsTypedLockErrorException() {
    PSErrorsException errors = new PSErrorsException();
    errors.addError(guid, new PSLockErrorException(0, "lock failed", "stack"));
    assertTrue(DisplayFormatAdaptor.isLockError(errors));
    PSErrorsException unrelated = new PSErrorsException();
    unrelated.addError(guid, new PSErrorException("unrelated failure"));
    assertFalse(DisplayFormatAdaptor.isLockError(unrelated));
    assertFalse(DisplayFormatAdaptor.isLockError(null));
  }

  @Test
  void toIpsGuid_parsesStringValue() {
    Guid g = restGuid(guid);
    IPSGuid parsed = DisplayFormatAdaptor.toIpsGuid(g);
    assertEquals(guid.toString(), parsed.toString());
    assertNull(DisplayFormatAdaptor.toIpsGuid(null));
  }

  @Test
  void update_persists_usage_flags_and_round_trips() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setValidForFolder(false);
    body.setValidForViewsAndSearches(false);
    body.setValidForRelatedContent(true);

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertFalse(persisted.isValidForFolder());
    assertFalse(persisted.isValidForViewsAndSearches());
    assertTrue(persisted.isValidForRelatedContent());
    assertFalse(out.isValidForFolder());
    assertFalse(out.isValidForViewsAndSearches());
    assertTrue(out.isValidForRelatedContent());
  }

  @Test
  void update_omitted_usage_flags_keep_derived_flags() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Updated label");

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertFalse(persisted.hasProperty(PSDisplayFormat.PROP_FOLDER));
    assertFalse(persisted.hasProperty(PSDisplayFormat.PROP_VIEWSANDSEARCHES));
    assertFalse(persisted.hasProperty(PSDisplayFormat.PROP_RELATEDCONTENT));
    assertTrue(persisted.isValidForFolder());
    assertTrue(persisted.isValidForViewsAndSearches());
    assertFalse(persisted.isValidForRelatedContent());
    assertTrue(out.isValidForFolder());
    assertTrue(out.isValidForViewsAndSearches());
    assertFalse(out.isValidForRelatedContent());
  }

  @Test
  void update_persists_column_properties_and_reads_back() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setDisplayName("Headline");
    title.setRenderType(PSDisplayColumn.DATATYPE_NUMBER);
    title.setWidth(220);
    title.setCategorized(true);
    title.setPosition(0);
    cols.add(title);
    body.setColumns(cols);

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayColumn persistedCol =
        (PSDisplayColumn) saved.getValue().get(0).getColumnContainer().get(0);
    assertEquals("Headline", persistedCol.getDisplayName());
    assertEquals(PSDisplayColumn.DATATYPE_NUMBER, persistedCol.getRenderType());
    assertEquals(220, persistedCol.getWidth());
    assertTrue(persistedCol.isCategorized());
    DisplayFormatColumn readBack = out.getColumns().get(0);
    assertEquals("Headline", readBack.getDisplayName());
    assertEquals(PSDisplayColumn.DATATYPE_NUMBER, readBack.getRenderType());
    assertEquals(220, readBack.getWidth());
    assertTrue(readBack.isCategorized());
    assertEquals(PSDisplayColumn.GROUPING_CATEGORY, readBack.getGroupingType());
    assertTrue(readBack.isNumberType());
  }

  @Test
  void update_treats_grouping_type_as_mirror_not_write_input() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setDisplayName("Headline");
    title.setRenderType(PSDisplayColumn.DATATYPE_DATE);
    title.setGroupingType(PSDisplayColumn.GROUPING_CATEGORY);
    title.setPosition(0);
    cols.add(title);
    body.setColumns(cols);

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    // categorized is authoritative on write; a groupingType-only body does
    // not categorize (the editor always sends both fields in sync).
    PSDisplayColumn persistedCol =
        (PSDisplayColumn) saved.getValue().get(0).getColumnContainer().get(0);
    assertFalse(persistedCol.isCategorized());
    DisplayFormatColumn readBack = out.getColumns().get(0);
    assertEquals(PSDisplayColumn.GROUPING_FLAT, readBack.getGroupingType());
    assertFalse(readBack.isCategorized());
    assertTrue(readBack.isDateType());
    assertFalse(readBack.isTextType());
  }

  @Test
  void apply_columns_rejects_out_of_range_grouping_type() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn title = new DisplayFormatColumn();
    title.setSource("sys_title");
    title.setGroupingType(7);
    cols.add(title);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> DisplayFormatAdaptor.applyColumns(nativeDf, cols));
    assertTrue(ex.getMessage().contains("groupingType"));
  }

  @Test
  void apply_columns_categorized_is_authoritative_over_grouping_mirror() throws Exception {
    // categorized drives the write; groupingType is its read mirror. An
    // omitted groupingType (DTO default 0) on a categorized-only PUT must
    // not clear grouping, and repeating the same PUT stays stable
    // (#9410 codex reviews, rounds 1-2).
    assertTrue(appliedCategorized(true, true, PSDisplayColumn.GROUPING_FLAT));
    assertFalse(appliedCategorized(true, false, PSDisplayColumn.GROUPING_CATEGORY));
    assertFalse(appliedCategorized(false, false, PSDisplayColumn.GROUPING_CATEGORY));
    assertTrue(appliedCategorized(false, true, PSDisplayColumn.GROUPING_FLAT));
    assertTrue(appliedCategorized(true, true, PSDisplayColumn.GROUPING_CATEGORY));
    assertFalse(appliedCategorized(false, false, PSDisplayColumn.GROUPING_FLAT));
  }

  private static boolean appliedCategorized(
      boolean storedCategorized, boolean dtoCategorized, int dtoGroupingType) throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    int displayId = nativeDf.getDisplayId();
    PSKey storedKey = PSDisplayColumn.createKey("sys_title", displayId, false);
    PSDisplayColumn stored = new PSDisplayColumn(storedKey);
    stored.setDisplayName("Title");
    stored.setDescription("");
    stored.setGroupingType(
        storedCategorized
            ? PSDisplayColumn.GROUPING_CATEGORY
            : PSDisplayColumn.GROUPING_FLAT);
    stored.setRenderType(PSDisplayColumn.DATATYPE_TEXT);
    stored.setPosition(0);
    nativeDf.getColumnContainer().add(stored);

    DisplayFormatColumnList cols = new DisplayFormatColumnList();
    DisplayFormatColumn dto = new DisplayFormatColumn();
    dto.setSource("sys_title");
    dto.setCategorized(dtoCategorized);
    dto.setGroupingType(dtoGroupingType);
    cols.add(dto);

    DisplayFormatAdaptor.applyColumns(nativeDf, cols);
    PSDisplayColumn persisted =
        (PSDisplayColumn) nativeDf.getColumnContainer().get(0);
    return persisted.isCategorized();
  }

  @Test
  void update_propertiesPresent_replacesCustomAndPreservesManaged() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setProperty("oldKey", "oldValue");
    nativeDf.setProperty(PSDisplayFormat.PROP_SORT_COLUMN, "sys_title");
    nativeDf.setProperty(PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL, true);
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatPropertyList props = new DisplayFormatPropertyList();
    props.add(dtoProperty("newKey", "newValue", "about newKey"));
    // A GET-echoed managed row must not clobber the structured sort field.
    props.add(dtoProperty(PSDisplayFormat.PROP_SORT_COLUMN, "sys_contentid", null));
    body.setProperties(props);

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertFalse(persisted.hasProperty("oldKey"));
    assertEquals("newValue", persisted.getPropertyValue("newKey"));
    assertEquals("sys_title", persisted.getSortedColumnName());
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, PSDisplayFormat.PROP_COMMUNITY_ALL));
    DisplayFormatProperty custom = customProperty(out, "newKey");
    assertEquals("newValue", custom.getPropertyValue());
    assertEquals("about newKey", custom.getDescription());
    assertNull(customProperty(out, "oldKey"));
  }

  /**
   * Round-2 erlang-fix (#9458): the in-memory save response carries the wrapper description even
   * when it never reaches the persisted child rows, so assert the description after a
   * serialize/parse reload of the saved property wrapper (the child-row path {@code toDbXml}
   * persists and the DB load rebuilds).
   */
  @Test
  void update_propertyDescription_survivesSerializationRoundTrip() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatPropertyList props = new DisplayFormatPropertyList();
    props.add(dtoProperty("describedKey", "describedValue", "about describedKey"));
    DisplayFormatProperty multi = dtoProperty("multiDescribedKey", null, "about multiDescribedKey");
    multi.setPropertyValues(new ValueList(List.of("alpha", "beta")));
    props.add(multi);
    body.setProperties(props);

    adaptor.updateDisplayFormat("MyFmt", body);

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);

    // Serialize/parse the written property wrappers — the child-row path toDbXml persists.
    // (A full-format round-trip is covered in system; this mock's reflection-set persisted key
    // on a NEW-state format is not a legal XML state combination.)
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSDFMultiProperty described =
        new PSDFMultiProperty(
            DisplayFormatAdaptor.findNativeProperty(persisted, "describedKey").toXml(doc));
    assertEquals("about describedKey", described.getDescription());
    assertTrue(described.contains("describedValue"));

    PSDFMultiProperty multiRestored =
        new PSDFMultiProperty(
            DisplayFormatAdaptor.findNativeProperty(persisted, "multiDescribedKey").toXml(doc));
    assertEquals("about multiDescribedKey", multiRestored.getDescription());
    assertTrue(multiRestored.contains("alpha"));
    assertTrue(multiRestored.contains("beta"));
  }

  @Test
  void update_propertiesOmitted_preservesExistingCustomProperties() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setProperty("keepKey", "keepValue");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setLabel("Relabelled");

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    assertEquals("keepValue", customProperty(out, "keepKey").getPropertyValue());
  }

  @Test
  void update_emptyProperties_clearsCustomKeepsManaged() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setProperty("goneKey", "goneValue");
    nativeDf.setProperty(PSDisplayFormat.PROP_SORT_COLUMN, "sys_title");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    body.setProperties(new DisplayFormatPropertyList());

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    assertNull(customProperty(out, "goneKey"));
    assertEquals("sys_title", out.getSortedColumnNames());
  }

  @Test
  void update_multiValuedProperty_roundTrips() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatPropertyList props = new DisplayFormatPropertyList();
    DisplayFormatProperty multi = dtoProperty("multiKey", null, null);
    multi.setPropertyValues(new ValueList(List.of("alpha", "beta")));
    props.add(multi);
    body.setProperties(props);

    DisplayFormat out = adaptor.updateDisplayFormat("MyFmt", body);

    DisplayFormatProperty custom = customProperty(out, "multiKey");
    assertEquals(List.of("alpha", "beta"), List.copyOf(custom.getPropertyValues()));
  }

  @Test
  void update_duplicatePropertyNames_is400AndLeavesStoredUntouched() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    nativeDf.setProperty("storedKey", "storedValue");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat body = new DisplayFormat();
    DisplayFormatPropertyList props = new DisplayFormatPropertyList();
    props.add(dtoProperty("dupKey", "one", null));
    props.add(dtoProperty("DUPKEY", "two", null));
    body.setProperties(props);

    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", body));
    assertEquals("storedValue", nativeDf.getPropertyValue("storedKey"));
    assertFalse(nativeDf.hasProperty("dupKey"));
  }

  @Test
  void update_blankPropertyNameOrValue_is400() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenReturn(List.of(nativeDf));

    DisplayFormat blankName = new DisplayFormat();
    DisplayFormatPropertyList badName = new DisplayFormatPropertyList();
    badName.add(dtoProperty(" ", "value", null));
    blankName.setProperties(badName);
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", blankName));

    DisplayFormat blankValue = new DisplayFormat();
    DisplayFormatPropertyList badValue = new DisplayFormatPropertyList();
    badValue.add(dtoProperty("someKey", " ", null));
    blankValue.setProperties(badValue);
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.updateDisplayFormat("MyFmt", blankValue));
  }

  @Test
  void create_persistsProperties() throws Exception {
    PSDisplayFormat nativeDf = nativeDisplayFormat(42, "MyFmt");
    when(designWs.createDisplayFormats(eq(List.of("MyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(nativeDf));
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(nativeDf);

    DisplayFormat body = new DisplayFormat();
    body.setName("MyFmt");
    DisplayFormatPropertyList props = new DisplayFormatPropertyList();
    props.add(dtoProperty("createdKey", "createdValue", null));
    body.setProperties(props);

    DisplayFormat out = adaptor.createDisplayFormat(body);

    assertEquals("createdValue", customProperty(out, "createdKey").getPropertyValue());
  }

  private static DisplayFormatProperty dtoProperty(String name, String value, String description) {
    DisplayFormatProperty dto = new DisplayFormatProperty();
    dto.setPropertyName(name);
    dto.setPropertyValue(value);
    dto.setDescription(description);
    return dto;
  }

  private static DisplayFormatProperty customProperty(DisplayFormat format, String name) {
    if (format.getProperties() == null) {
      return null;
    }
    for (DisplayFormatProperty dto : format.getProperties()) {
      if (dto != null
          && name.equalsIgnoreCase(dto.getPropertyName())
          && !DisplayFormatAdaptor.isManagedDisplayFormatProperty(dto.getPropertyName())) {
        return dto;
      }
    }
    return null;
  }

  private PSErrorResultsException lockResultsException() {
    PSErrorResultsException e = new PSErrorResultsException();
    e.addError(guid, new PSErrorException("Object is locked by another user"));
    return e;
  }

  private static void addNativeColumn(
      PSDisplayFormat nativeDf, String source, int position, boolean ascending) {
    int displayId = nativeDf.getDisplayId();
    PSKey colKey = PSDisplayColumn.createKey(source, displayId, false);
    PSDisplayColumn col = new PSDisplayColumn(colKey);
    col.setDisplayName(source);
    col.setDescription("");
    col.setGroupingType(PSDisplayColumn.GROUPING_FLAT);
    col.setRenderType(PSDisplayColumn.DATATYPE_TEXT);
    col.setSortOrder(ascending);
    col.setPosition(position);
    nativeDf.getColumnContainer().add(col);
  }

  private static PSDisplayFormat nativeDisplayFormat(int displayId, String name) throws Exception {
    PSDisplayFormat nativeDf = new PSDisplayFormat();
    PSKey key = PSDisplayFormat.createKey(new String[] {String.valueOf(displayId)});
    Method setKey = PSDbComponent.class.getDeclaredMethod("setKey", PSKey.class);
    setKey.setAccessible(true);
    setKey.invoke(nativeDf, key);
    nativeDf.setName(name);
    nativeDf.setInternalName(name);
    return nativeDf;
  }

  private static Guid restGuid(IPSGuid g) {
    Guid out = new Guid();
    out.setStringValue(g.toString());
    return out;
  }
}
