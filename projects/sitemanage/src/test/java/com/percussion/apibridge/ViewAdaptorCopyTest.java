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
import com.percussion.rest.views.ViewDef;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.ui.IPSUiDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

/**
 * View copy (#8548, parent #1690): clones type, label, description, display format, custom URL,
 * FTS/folder-scope options, and field criteria into a new unique view; packaged standard views
 * (View_All) can be cloned into editable user copies while protected Inbox-family views cannot.
 */
@Tag("UnitTest")
class ViewAdaptorCopyTest {

  private IPSUiDesignWs designWs;
  private ViewAdaptor adaptor;
  private IPSGuid guid;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSUiDesignWs.class);
    adaptor =
        new ViewAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> true);
    guid = mock(IPSGuid.class);
    when(guid.toString()).thenReturn("0-18-42");
    when(guid.toStringUntyped()).thenReturn("42");
    when(guid.getHostId()).thenReturn(0L);
    when(guid.longValue()).thenReturn(42L);
    when(guid.getType()).thenReturn((short) 18);
    when(guid.getUUID()).thenReturn(42);
    when(designWs.findViews(any(), isNull())).thenReturn(List.of());
    when(designWs.findSearches(any(), isNull())).thenReturn(List.of());
    when(designWs.findAllViews()).thenReturn(List.of());
    when(designWs.findAllSearches()).thenReturn(List.of());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
  }

  @Test
  void copy_clonesStandardViewFieldsOptionsAndCriteria() throws Exception {
    PSSearch source = stubView("MyView", false);
    when(source.getLabel()).thenReturn("My View Label");
    when(source.getDescription()).thenReturn("view desc");
    when(source.getDisplayFormatId()).thenReturn("3");
    when(source.isCaseSensitive()).thenReturn(true);
    when(source.getMaximumResultSize()).thenReturn(77);
    when(source.getParentCategory()).thenReturn(4);
    when(source.isUserCustomizable()).thenReturn(true);
    when(source.getProperty(PSSearch.PROP_SEARCH_MODE)).thenReturn("advanced");
    when(source.getProperty(PSSearch.PROP_FOLDER_PATH)).thenReturn("//Sites/Default");
    PSSearchField field = new PSSearchField("sys_title", "Title", null, PSSearchField.TYPE_TEXT, null);
    field.setFieldValue(PSSearchField.OP_LIKE, "hello");
    field.setPosition(0);
    PSSearchField multi = new PSSearchField("sys_contentid", "Content IDs", null, PSSearchField.TYPE_NUMBER, "");
    multi.setFieldValues(PSSearchField.OP_IN, List.of("1", "2", "3"));
    multi.setPosition(1);
    PSSearchField ext =
        new PSSearchField("sys_workflow", "External", null, PSSearchField.TYPE_TEXT, "external desc");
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

    PSSearch created = persistedSearch("CopyView");
    when(designWs.findAllViews())
        .thenReturn(List.of(source))
        .thenReturn(List.of());
    when(designWs.createViews(eq(List.of("CopyView")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));

    ViewDef out = adaptor.copyView("MyView", "CopyView");

    assertEquals("CopyView", out.getName());
    assertEquals("My View Label", out.getLabel());
    assertEquals("view desc", out.getDescription());
    assertEquals("3", out.getDisplayFormatId());
    assertEquals("advanced", out.getSearchMode());
    assertEquals("//Sites/Default", out.getFolderPath());
    assertTrue(out.isCaseSensitive());
    assertEquals(77, out.getMaximumResultSize());
    assertEquals(4, out.getParentCategory());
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
    verify(designWs).saveViews(anyList(), eq(true), eq("test-session"), eq("Admin"));
    // Source is never locked or mutated.
    verify(designWs, never()).loadViews(anyList(), anyBoolean(), anyBoolean(), any(), any());
    assertEquals("MyView", source.getName());
  }

  @Test
  void copy_packagedStandardView_allowedIntoEditableCopy() throws Exception {
    PSSearch source = stubView("View_All", false);
    when(source.getLabel()).thenReturn("All");
    PSSearch created = persistedSearch("View_All_Copy");
    when(designWs.findAllViews()).thenReturn(List.of(source)).thenReturn(List.of());
    when(designWs.createViews(eq(List.of("View_All_Copy")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));

    ViewDef out = adaptor.copyView("View_All", "View_All_Copy");

    assertEquals("View_All_Copy", out.getName());
    assertEquals("All", out.getLabel());
    verify(designWs).saveViews(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void copy_userCustomUrlView_clonesUrl() throws Exception {
    PSSearch source = stubView("MyCustom", true);
    when(source.getUrl()).thenReturn("../sys_cxViews/myapp.xml");
    PSSearch created = persistedSearch("CopyCustom");
    when(designWs.findAllViews()).thenReturn(List.of(source)).thenReturn(List.of());
    when(designWs.createViews(eq(List.of("CopyCustom")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));

    ViewDef out = adaptor.copyView("MyCustom", "CopyCustom");

    assertEquals("CopyCustom", out.getName());
    assertEquals("../sys_cxViews/myapp.xml", out.getUrl());
    assertTrue(out.isCustomView());
    assertEquals("../sys_cxViews/myapp.xml", created.getUrl());
    verify(designWs).saveViews(anyList(), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void copy_packagedInboxSource_is409WithoutCreate() throws Exception {
    PSSearch source = stubView("Inbox", true);
    when(designWs.findAllViews()).thenReturn(List.of(source));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyView("Inbox", "MyInboxCopy"));
    assertEquals(409, ex.getResponse().getStatus());
    assertTrue(ex.getMessage().toLowerCase().contains("copied"), ex.getMessage());
    verify(designWs, never()).createViews(anyList(), any(), any());
    verify(designWs, never()).saveViews(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void copy_packagedUrlSource_is409WithoutCreate() throws Exception {
    PSSearch source = stubView("MyCustom", true);
    when(source.getUrl()).thenReturn("../sys_cxViews/outbox.xml");
    when(designWs.findAllViews()).thenReturn(List.of(source));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyView("MyCustom", "MyOutboxCopy"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createViews(anyList(), any(), any());
  }

  @Test
  void copy_packagedTargetName_is409WithoutCreate() throws Exception {
    PSSearch source = stubView("MyView", false);
    when(designWs.findAllViews()).thenReturn(List.of(source));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copyView("MyView", "Inbox"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createViews(anyList(), any(), any());
  }

  @Test
  void copy_duplicateTargetName_is409BeforeCreate() throws Exception {
    PSSearch source = stubView("MyView", false);
    when(designWs.findAllViews()).thenReturn(List.of(source));
    IPSCatalogSummary taken = mock(IPSCatalogSummary.class);
    when(taken.getName()).thenReturn("Taken");
    when(designWs.findViews(eq("Taken"), isNull())).thenReturn(List.of(taken));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copyView("MyView", "Taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createViews(anyList(), any(), any());
  }

  @Test
  void copy_invalidName_is400BeforeLookup() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.copyView("MyView", "has space"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.copyView("MyView", "  "));
    assertThrows(IllegalArgumentException.class, () -> adaptor.copyView("MyView", "x*y"));
    verify(designWs, never()).createViews(anyList(), any(), any());
  }

  @Test
  void copy_missingSource_returnsNull() {
    assertNull(adaptor.copyView("missing", "CopyMe"));
    verify(designWs, never()).createViews(anyList(), any(), any());
  }

  @Test
  void copy_persistTimeDuplicate_is409() throws Exception {
    PSSearch source = stubView("MyView", false);
    when(designWs.findAllViews()).thenReturn(List.of(source));
    when(designWs.createViews(eq(List.of("CopyMe")), eq("test-session"), eq("Admin")))
        .thenThrow(
            new IllegalArgumentException(
                "The name 'CopyMe' for type 'VIEW_DEF' already exists."));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copyView("MyView", "CopyMe"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveViews(anyList(), anyBoolean(), any(), any());
  }

  @Test
  void copy_lockError_is409() throws Exception {
    PSSearch source = stubView("MyView", false);
    when(designWs.findAllViews()).thenReturn(List.of(source));
    when(designWs.createViews(eq(List.of("CopyMe")), eq("test-session"), eq("Admin")))
        .thenThrow(new PSLockErrorException(0, "lock failed", "stack"));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copyView("MyView", "CopyMe"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void copy_saveError_is500ViaIllegalState() throws Exception {
    PSSearch source = stubView("MyView", false);
    PSSearch created = persistedSearch("CopyMe");
    when(designWs.findAllViews()).thenReturn(List.of(source)).thenReturn(List.of());
    when(designWs.createViews(eq(List.of("CopyMe")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(created));
    Mockito.doThrow(new PSErrorException("boom"))
        .when(designWs)
        .saveViews(anyList(), eq(true), eq("test-session"), eq("Admin"));

    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> adaptor.copyView("MyView", "CopyMe"));
    assertTrue(ex.getMessage().contains("Failed to copy view"), ex.getMessage());
  }

  @Test
  void copy_nonAdmin_is403() {
    adaptor =
        new ViewAdaptor(
            designWs, mock(IPSFolderHelper.class), mock(IPSIdMapper.class), () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copyView("MyView", "CopyMe"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).createViews(anyList(), any(), any());
  }

  @Test
  void copy_missingSession_is403() {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.copyView("MyView", "CopyMe"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  private static PSSearch persistedSearch(String name) throws Exception {
    PSSearch search = new PSSearch(name);
    PSKey key = PSSearch.createKey(new String[] {"43"});
    key.setPersisted(true);
    search.setLocator(key);
    return search;
  }

  private PSSearch stubView(String name, boolean customUrl) {
    PSSearch s = mock(PSSearch.class);
    when(s.getName()).thenReturn(name);
    when(s.getLabel()).thenReturn(name);
    when(s.getDescription()).thenReturn("");
    when(s.getType()).thenReturn(PSSearch.TYPE_VIEW);
    when(s.getDisplayFormatId()).thenReturn("1");
    when(s.getUrl()).thenReturn(customUrl ? "../sys_cxViews/myapp.xml" : null);
    when(s.getParentCategory()).thenReturn(1);
    when(s.getMaximumResultSize()).thenReturn(100);
    when(s.isUserSearch()).thenReturn(false);
    when(s.isCustomSearch()).thenReturn(false);
    when(s.isCustomView()).thenReturn(customUrl);
    when(s.isView()).thenReturn(true);
    when(s.isStandardView()).thenReturn(!customUrl);
    when(s.isUserCustomizable()).thenReturn(false);
    when(s.isCaseSensitive()).thenReturn(false);
    when(s.getFieldContainer()).thenReturn(null);
    when(s.getGUID()).thenReturn(guid);
    when(s.getId()).thenReturn(42);
    return s;
  }
}
