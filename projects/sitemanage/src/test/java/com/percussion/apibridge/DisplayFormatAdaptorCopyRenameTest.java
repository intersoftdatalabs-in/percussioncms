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
import static org.junit.jupiter.api.Assertions.assertNotNull;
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

import com.percussion.cms.objectstore.PSDbComponent;
import com.percussion.cms.objectstore.PSDisplayColumn;
import com.percussion.cms.objectstore.PSDisplayFormat;
import com.percussion.cms.objectstore.PSKey;
import com.percussion.rest.displayformat.DisplayFormat;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Method;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Display format copy and rename (#8548, parent #1690): copy clones label, description, columns,
 * default sort, communities, and usage flags into a new unique format without touching the source;
 * rename locks, renames, and saves with packaged/system protection.
 */
@Tag("UnitTest")
class DisplayFormatAdaptorCopyRenameTest {

  private IPSUiDesignWs designWs;
  private DisplayFormatAdaptor adaptor;
  private IPSGuid guid;
  private IPSGuid communityGuid;
  private Map<IPSGuid, String> communityCatalog;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSUiDesignWs.class);
    guid = new PSGuid(PSTypeEnum.DISPLAY_FORMAT, 42L);
    communityGuid = new PSGuid(PSTypeEnum.COMMUNITY_DEF, 1001L);
    communityCatalog = Map.of(communityGuid, "Default");
    adaptor =
        new DisplayFormatAdaptor(
            designWs, () -> true, (df, id, session, user) -> {}, () -> communityCatalog);
    when(designWs.findDisplayFormats(any(), nullable(String.class)))
        .thenReturn(Collections.emptyList());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void copy_clonesLabelDescriptionColumnsSortCommunitiesAndFlags() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    source.setDisplayName("Source Label");
    source.setDescription("source desc");
    addNativeColumn(source, "sys_contentid", 1, false);
    source.addCommunity(String.valueOf(communityGuid.longValue()));
    source.setProperty(PSDisplayFormat.PROP_SORT_COLUMN, "sys_title");
    source.setProperty(PSDisplayFormat.PROP_SORT_DIRECTION, PSDisplayFormat.SORT_DESCENDING);
    source.setValidForFolder(false);
    source.setValidForViewsAndSearches(true);
    source.setValidForRelatedContent(false);
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);

    PSDisplayFormat created = nativeDisplayFormat(99, "CopyFmt");
    when(designWs.createDisplayFormats(eq(List.of("CopyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));

    DisplayFormat out = adaptor.copyDisplayFormat("SrcFmt", "CopyFmt");

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals("CopyFmt", persisted.getName());
    assertEquals("Source Label", persisted.getDisplayName());
    assertEquals("source desc", persisted.getDescription());
    assertEquals(2, persisted.getColumnContainer().size());
    PSDisplayColumn copiedColumn = (PSDisplayColumn) persisted.getColumnContainer().get(1);
    assertEquals("sys_contentid", copiedColumn.getSource());
    assertEquals(false, copiedColumn.isAscendingSort());
    assertEquals("sys_title", persisted.getSortedColumnName());
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_SORT_DIRECTION, PSDisplayFormat.SORT_DESCENDING));
    assertTrue(
        persisted.doesPropertyHaveValue(
            PSDisplayFormat.PROP_COMMUNITY, String.valueOf(communityGuid.longValue())));
    assertFalse(persisted.isValidForFolder());
    assertTrue(persisted.isValidForViewsAndSearches());
    assertFalse(persisted.isValidForRelatedContent());
    // Source stays untouched.
    assertEquals("SrcFmt", source.getName());
    assertEquals("Source Label", source.getDisplayName());
    assertEquals("CopyFmt", out.getName());
    assertEquals("Source Label", out.getLabel());
  }

  /**
   * Round-2 erlang-fix (#9458): copy is a preservation path. A stored legacy property with an
   * empty value is valid in the native API, so copying its format must succeed and carry the
   * row verbatim instead of failing with the strict edited-row blank-value 400 that
   * create/update apply.
   */
  @Test
  void copy_formatWithLegacyEmptyValuedProperty_succeedsAndPreservesProperties() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    source.setProperty("legacyKey", "");
    source.setProperty("normalKey", "normalValue");
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);

    PSDisplayFormat created = nativeDisplayFormat(99, "CopyFmt");
    when(designWs.createDisplayFormats(eq(List.of("CopyFmt")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));

    DisplayFormat out = adaptor.copyDisplayFormat("SrcFmt", "CopyFmt");

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertTrue(persisted.hasProperty("legacyKey"));
    assertEquals("", persisted.getPropertyValue("legacyKey"));
    assertEquals("normalValue", persisted.getPropertyValue("normalKey"));

    assertNotNull(out);
    assertNotNull(out.getProperties());
    boolean sawLegacy = false;
    for (var prop : out.getProperties()) {
      if ("legacyKey".equals(prop.getPropertyName())) {
        sawLegacy = true;
        assertEquals("", prop.getPropertyValue());
      }
    }
    assertTrue(sawLegacy);

    // Source stays untouched.
    assertEquals("", source.getPropertyValue("legacyKey"));
    assertEquals("normalValue", source.getPropertyValue("normalKey"));
  }

  @Test
  void copy_packagedSystemFormatIntoUserCopy_usesTargetNameWhenLabelMatchesSource()
      throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(0, "Default");
    source.setDisplayName("Default");
    when(designWs.findDisplayFormat(eq("Default"))).thenReturn(source);
    PSDisplayFormat created = nativeDisplayFormat(100, "Default_Copy");
    when(designWs.createDisplayFormats(eq(List.of("Default_Copy")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));

    DisplayFormat out = adaptor.copyDisplayFormat("Default", "Default_Copy");

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    assertEquals("Default_Copy", saved.getValue().get(0).getDisplayName());
    assertEquals("Default_Copy", out.getName());
    assertEquals("Default_Copy", out.getLabel());
    assertTrue(DisplayFormatAdaptor.isPackagedDisplayFormat("Default"));
    assertTrue(DisplayFormatAdaptor.isPackagedDisplayFormat("By_Author"));
    assertFalse(DisplayFormatAdaptor.isPackagedDisplayFormat("Default_Copy"));
  }


  @Test
  void copy_catalogSummaryOnlySource_is409WithoutCreate() throws Exception {
    IPSGuid summaryGuid = new PSGuid(PSTypeEnum.DISPLAY_FORMAT, 88L);
    IPSCatalogSummary summary = mock(IPSCatalogSummary.class);
    when(summary.getName()).thenReturn("CatalogOnly");
    when(summary.getLabel()).thenReturn("Catalog Only");
    when(summary.getGUID()).thenReturn(summaryGuid);
    when(designWs.findDisplayFormat(eq("CatalogOnly"))).thenReturn(null);
    when(designWs.findDisplayFormat(eq(summaryGuid))).thenReturn(null);
    when(designWs.findDisplayFormats(eq("CatalogOnly"), nullable(String.class)))
        .thenReturn(List.of(summary));
    when(designWs.findDisplayFormats(nullable(String.class), nullable(String.class)))
        .thenReturn(List.of(summary));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.copyDisplayFormat("CatalogOnly", "CopyFmt"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void copy_duplicateTarget_is409BeforeCreate() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);
    IPSCatalogSummary taken = mock(IPSCatalogSummary.class);
    when(taken.getName()).thenReturn("Taken");
    when(designWs.findDisplayFormats(eq("Taken"), nullable(String.class)))
        .thenReturn(List.of(taken));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "Taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void copy_packagedTargetName_is409BeforeCreate() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "By_Author"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void copy_invalidName_is400BeforeCreate() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);

    assertThrows(
        IllegalArgumentException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "has space"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "  "));
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void copy_missingSource_returnsNull() {
    assertNull(adaptor.copyDisplayFormat("missing", "CopyFmt"));
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void copy_persistTimeDuplicate_is409() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);
    when(designWs.createDisplayFormats(eq(List.of("CopyFmt")), eq("test-session"), eq("Admin")))
        .thenThrow(
            new IllegalArgumentException(
                "The name 'CopyFmt' for type 'DISPLAY_FORMAT' already exists."));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "CopyFmt"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void copy_designWsFailure_is500() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "SrcFmt");
    when(designWs.findDisplayFormat(eq("SrcFmt"))).thenReturn(source);
    when(designWs.createDisplayFormats(eq(List.of("CopyFmt")), eq("test-session"), eq("Admin")))
        .thenThrow(new PSErrorException("boom"));

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "CopyFmt"));
    assertTrue(ex.getMessage().contains("Failed to copy display format"), ex.getMessage());
  }

  @Test
  void copy_nonAdmin_is403() {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "CopyFmt"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).createDisplayFormats(anyList(), any(), any());
  }

  @Test
  void copy_missingSession_is403() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyDisplayFormat("SrcFmt", "CopyFmt"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void rename_updatesInternalNameAndSavesWithLock_leavingLabelAndColumns() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    source.setDisplayName("My Label");
    source.setDescription("keep desc");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);
    PSDisplayFormat locked = nativeDisplayFormat(42, "MyFmt");
    locked.setDisplayName("My Label");
    locked.setDescription("keep desc");
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(locked));

    DisplayFormat out = adaptor.renameDisplayFormat("MyFmt", "Renamed");

    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSDisplayFormat>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs)
        .saveDisplayFormats(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    PSDisplayFormat persisted = saved.getValue().get(0);
    assertEquals("Renamed", persisted.getName());
    assertEquals("My Label", persisted.getDisplayName());
    assertEquals("keep desc", persisted.getDescription());
    assertEquals("Renamed", out.getName());
    assertEquals("My Label", out.getLabel());
  }

  @Test
  void rename_sameName_returnsCurrentWithoutSave() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);

    DisplayFormat out = adaptor.renameDisplayFormat("MyFmt", "MyFmt");

    assertEquals("MyFmt", out.getName());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
    verify(designWs, never()).loadDisplayFormats(anyList(), anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void rename_caseOnly_skipsUniquenessAndSavesNewCasing() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);
    PSDisplayFormat locked = nativeDisplayFormat(42, "MyFmt");
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(locked));

    DisplayFormat out = adaptor.renameDisplayFormat("MyFmt", "myfmt");

    assertEquals("myfmt", out.getName());
    verify(designWs, never()).findDisplayFormats(eq("myfmt"), nullable(String.class));
    verify(designWs).saveDisplayFormats(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void rename_packagedSource_is403WithoutLoadOrSave() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(0, "Default");
    when(designWs.findDisplayFormat(eq("Default"))).thenReturn(source);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameDisplayFormat("Default", "Renamed"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).loadDisplayFormats(anyList(), anyBoolean(), anyBoolean(), any(), any());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_packagedTarget_is403WithoutLoadOrSave() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameDisplayFormat("MyFmt", "By_Author"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_duplicate_is409WithoutSave() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);
    IPSCatalogSummary taken = mock(IPSCatalogSummary.class);
    when(taken.getName()).thenReturn("Taken");
    when(designWs.findDisplayFormats(eq("Taken"), nullable(String.class)))
        .thenReturn(List.of(taken));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameDisplayFormat("MyFmt", "Taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_loadedIdentityMismatch_is409WithoutSave() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);
    PSDisplayFormat replayed = nativeDisplayFormat(5, "By_Author");
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(replayed));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameDisplayFormat("MyFmt", "Renamed"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_lockConflict_is409WithoutSave() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);
    PSErrorResultsException lock = new PSErrorResultsException();
    lock.addError(guid, new PSErrorException("Object is locked by another user"));
    when(designWs.loadDisplayFormats(anyList(), eq(true), eq(false), any(), any()))
        .thenThrow(lock);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameDisplayFormat("MyFmt", "Renamed"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_invalidName_is400WithoutLoad() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "MyFmt");
    when(designWs.findDisplayFormat(eq("MyFmt"))).thenReturn(source);

    assertThrows(
        IllegalArgumentException.class, () -> adaptor.renameDisplayFormat("MyFmt", "has space"));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.renameDisplayFormat("MyFmt", "  "));
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_missingSource_returnsNull() {
    assertNull(adaptor.renameDisplayFormat("missing", "Renamed"));
    verify(designWs, never()).saveDisplayFormats(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void rename_nonAdmin_is403() {
    adaptor = new DisplayFormatAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameDisplayFormat("MyFmt", "Renamed"));
    assertEquals(403, ex.getResponse().getStatus());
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
}
