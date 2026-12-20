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
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.design.objectstore.PSApplicationFlow;
import com.percussion.design.objectstore.PSChoices;
import com.percussion.design.objectstore.PSCommandHandlerStylesheets;
import com.percussion.design.objectstore.PSContentEditorSystemDef;
import com.percussion.design.objectstore.PSConditional;
import com.percussion.design.objectstore.PSConditionalRequest;
import com.percussion.design.objectstore.PSConditionalStylesheet;
import com.percussion.design.objectstore.PSExtensionCall;
import com.percussion.design.objectstore.PSExtensionParamValue;
import com.percussion.extension.PSExtensionRef;
import com.percussion.design.objectstore.PSControlRef;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSEntry;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSParam;
import com.percussion.design.objectstore.PSRule;
import com.percussion.design.objectstore.PSSingleHtmlParameter;
import com.percussion.design.objectstore.PSStylesheet;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUIDefinition;
import com.percussion.design.objectstore.PSUrlRequest;
import com.percussion.rest.contenttypes.ContentTypeChoiceCatalog;
import com.percussion.rest.contenttypes.ContentTypeChoiceEntry;
import com.percussion.rest.contenttypes.ContentTypeControlProperty;
import com.percussion.rest.contenttypes.ContentTypeFieldConditional;
import com.percussion.rest.contenttypes.ContentTypeFieldRule;
import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import com.percussion.rest.contenttypes.ContentTypeItemExit;
import com.percussion.rest.contenttypes.ContentTypeItemExitParam;
import com.percussion.rest.systemdef.SystemDefApplicationFlow;
import com.percussion.rest.systemdef.SystemDefCommandHandlerRedirect;
import com.percussion.rest.systemdef.SystemDefCommandHandlerStylesheet;
import com.percussion.rest.systemdef.SystemDefCondition;
import com.percussion.rest.systemdef.SystemDefConditionalRedirect;
import com.percussion.rest.systemdef.SystemDefConditionalStylesheet;
import com.percussion.rest.systemdef.SystemDefControlProperties;
import com.percussion.rest.systemdef.SystemDefDesignLockException;
import com.percussion.rest.systemdef.SystemDefDetail;
import com.percussion.rest.systemdef.SystemDefFieldNotFoundException;
import com.percussion.rest.systemdef.SystemDefFieldSummary;
import com.percussion.rest.systemdef.SystemDefStylesheets;
import com.percussion.util.PSCollection;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSLockErrorException;
import com.percussion.webservices.content.IPSContentDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class SystemDefAdaptorTest {

  @BeforeEach
  void setRequestInfo() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "Admin");
  }

  @AfterEach
  void clearRequestInfo() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void toDetail_mapsFieldsAndMeta() {
    PSField field = mock(PSField.class);
    when(field.getSubmitName()).thenReturn("sys_title");
    when(field.getDataType()).thenReturn("text");
    when(field.isUserSearchable()).thenReturn(true);
    when(field.isReadOnly()).thenReturn(false);
    when(field.getOccurrenceDimension(null)).thenReturn(PSField.OCCURRENCE_DIMENSION_REQUIRED);

    PSFieldSet set = mock(PSFieldSet.class);
    when(set.getAllFields()).thenReturn(new PSField[] {field});

    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(def.getCacheTimeout()).thenReturn(30);

    SystemDefDetail detail = SystemDefAdaptor.toDetail(def);
    assertEquals(30, detail.getCacheTimeoutMinutes());
    assertEquals(1, detail.getFieldCount());
    assertEquals(1, detail.getFields().size());
    assertEquals("sys_title", detail.getFields().get(0).getName());
    assertEquals(Boolean.TRUE, detail.getFields().get(0).getRequired());
    assertEquals("required", detail.getFields().get(0).getOccurrence());
    assertNotNull(detail.getDesignGaps());
    assertFalse(detail.getDesignGaps().isEmpty());
    assertEquals("SYS_SHARED_FIELDS_SEPARATE", detail.getDesignGaps().get(0).getCode());
  }

  @Test
  void toDetail_nullDefYieldsEmptyCatalog() {
    SystemDefDetail detail = SystemDefAdaptor.toDetail(null);
    assertEquals(0, detail.getFieldCount());
    assertTrue(detail.getFields().isEmpty());
    assertFalse(detail.getDesignGaps().isEmpty());
  }

  @Test
  void mapOccurrence_mapsKnownDimensions() {
    assertEquals("optional", SystemDefAdaptor.mapOccurrence(PSField.OCCURRENCE_DIMENSION_OPTIONAL));
    assertEquals("required", SystemDefAdaptor.mapOccurrence(PSField.OCCURRENCE_DIMENSION_REQUIRED));
    assertEquals(
        "oneOrMore", SystemDefAdaptor.mapOccurrence(PSField.OCCURRENCE_DIMENSION_ONE_OR_MORE));
    assertEquals(
        "zeroOrMore", SystemDefAdaptor.mapOccurrence(PSField.OCCURRENCE_DIMENSION_ZERO_OR_MORE));
    assertEquals("count", SystemDefAdaptor.mapOccurrence(PSField.OCCURRENCE_DIMENSION_COUNT));
    assertEquals("unknown", SystemDefAdaptor.mapOccurrence(-1));
  }

  @Test
  void loadSystemDefFromDesignWs_returnsDesignWsResult() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(designWs.loadContentEditorSystemDef(false, false, "sid", "admin")).thenReturn(def);

    assertSame(def, SystemDefAdaptor.loadSystemDefFromDesignWs(designWs, "sid", "admin"));
    verify(designWs).loadContentEditorSystemDef(false, false, "sid", "admin");
  }

  @Test
  void loadSystemDefFromDesignWs_wrapsPsErrorException() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSErrorException cause = new PSErrorException("ws failed");
    when(designWs.loadContentEditorSystemDef(false, false, "sid", "admin")).thenThrow(cause);

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class,
            () -> SystemDefAdaptor.loadSystemDefFromDesignWs(designWs, "sid", "admin"));
    assertEquals("Failed to load system def", ex.getMessage());
    assertSame(cause, ex.getCause());
  }

  @Test
  void loadSystemDefFromDesignWs_preservesGenuineNpe() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    NullPointerException npe = new NullPointerException("design ws bug");
    when(designWs.loadContentEditorSystemDef(false, false, "sid", "admin")).thenThrow(npe);

    NullPointerException thrown =
        assertThrows(
            NullPointerException.class,
            () -> SystemDefAdaptor.loadSystemDefFromDesignWs(designWs, "sid", "admin"));
    assertSame(npe, thrown);
  }

  @Test
  void loadSystemDefFromDesignWs_retriesMissingColumnNpe() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(designWs.loadContentEditorSystemDef(false, false, "sid", "admin"))
        .thenThrow(new NullPointerException("no such column QA4030PROBE"))
        .thenReturn(def);

    assertSame(def, SystemDefAdaptor.loadSystemDefFromDesignWs(designWs, "sid", "admin"));
  }

  @Test
  void loadSystemDefFromDesignWs_passesNullSessionAndUserWhenRequestInfoAbsent() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(designWs.loadContentEditorSystemDef(eq(false), eq(false), isNull(), isNull()))
        .thenReturn(def);

    assertSame(def, SystemDefAdaptor.loadSystemDefFromDesignWs(designWs, null, null));
    verify(designWs).loadContentEditorSystemDef(false, false, null, null);
  }

  @Test
  void getSystemDef_usesInjectedLoaderFromDefaultConstructorShape() {
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(null);
    when(def.getCacheTimeout()).thenReturn(0);

    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);
    SystemDefDetail detail = adaptor.getSystemDef(null);
    assertNotNull(detail);
    assertEquals(0, detail.getFieldCount());
  }

  @Test
  void getSystemDef_forbiddenWhenNotAdmin() {
    AtomicInteger loads = new AtomicInteger();
    SystemDefAdaptor denied =
        new SystemDefAdaptor(
            () -> {
              loads.incrementAndGet();
              return mock(PSContentEditorSystemDef.class);
            },
            () -> false);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.getSystemDef(null));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals(SystemDefAdaptor.ADMIN_REQUIRED, ex.getMessage());
    assertEquals(0, loads.get());
  }

  @Test
  void updateSystemDef_patchesSearchableAndSavesWithLockRelease() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSField field = mock(PSField.class);
    when(field.getSubmitName()).thenReturn("sys_title");
    when(field.getDataType()).thenReturn("text");
    when(field.isUserSearchable()).thenReturn(true);
    when(field.isReadOnly()).thenReturn(false);
    when(field.getOccurrenceDimension(null)).thenReturn(PSField.OCCURRENCE_DIMENSION_OPTIONAL);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.getAllFields()).thenReturn(new PSField[] {field});
    when(set.findFieldByName("sys_title", false)).thenReturn(field);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(def.getCacheTimeout()).thenReturn(15);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    patch.setSearchable(true);
    SystemDefDetail body = new SystemDefDetail();
    body.setFields(List.of(patch));

    SystemDefDetail out = adaptor.updateSystemDef(null, body);
    assertEquals(1, out.getFieldCount());
    verify(field).setUserSearchable(true);
    verify(designWs).saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void updateSystemDef_unknownFieldIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.findFieldByName("missing", false)).thenReturn(null);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("missing");
    SystemDefDetail body = new SystemDefDetail();
    body.setFields(List.of(patch));

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateSystemDef(null, body));
    assertTrue(ex.getMessage().contains("Unknown field"));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void updateSystemDef_nullBodyIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateSystemDef(null, null));
    assertTrue(ex.getMessage().contains("body is required"));
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void updateSystemDef_forbiddenWhenNotAdmin() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor denied = new SystemDefAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.updateSystemDef(null, new SystemDefDetail()));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void updateSystemDef_lockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSLockErrorException lockErr = new PSLockErrorException(1, "locked", "stack", "other", 1000L);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(lockErr);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    SystemDefDetail body = new SystemDefDetail();
    body.setFields(List.of(patch));
    SystemDefDesignLockException ex =
        assertThrows(
            SystemDefDesignLockException.class, () -> adaptor.updateSystemDef(null, body));
    assertTrue(ex.getMessage().contains("locked by other"));
  }

  @Test
  void updateSystemDef_saveLockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSField field = mock(PSField.class);
    when(field.getSubmitName()).thenReturn("sys_title");
    when(field.getDataType()).thenReturn("text");
    when(field.isUserSearchable()).thenReturn(true);
    when(field.isReadOnly()).thenReturn(false);
    when(field.getOccurrenceDimension(null)).thenReturn(PSField.OCCURRENCE_DIMENSION_OPTIONAL);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.getAllFields()).thenReturn(new PSField[] {field});
    when(set.findFieldByName("sys_title", false)).thenReturn(field);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(def.getCacheTimeout()).thenReturn(15);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    doThrow(new PSLockErrorException(1, "not locked", "stack"))
        .when(designWs)
        .saveContentEditorSystemDef(any(), eq(true), eq("test-session"), eq("Admin"));
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    patch.setSearchable(true);
    SystemDefDetail body = new SystemDefDetail();
    body.setFields(List.of(patch));
    SystemDefDesignLockException ex =
        assertThrows(
            SystemDefDesignLockException.class, () -> adaptor.updateSystemDef(null, body));
    assertTrue(ex.getMessage().contains("design lock required"));
  }

  @Test
  void applyFieldPatches_occurrenceWinsWhenRequiredAgrees() throws Exception {
    PSField field = mock(PSField.class);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.findFieldByName("sys_title", false)).thenReturn(field);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    patch.setOccurrence("oneOrMore");
    patch.setRequired(true);

    SystemDefAdaptor.applyFieldPatches(set, List.of(patch));
    verify(field).setOccurrenceDimension(eq(PSField.OCCURRENCE_DIMENSION_ONE_OR_MORE), isNull());
  }

  @Test
  void applyFieldPatches_occurrenceAndRequiredConflictIs400() {
    PSField field = mock(PSField.class);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.findFieldByName("sys_title", false)).thenReturn(field);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    patch.setOccurrence("optional");
    patch.setRequired(true);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> SystemDefAdaptor.applyFieldPatches(set, List.of(patch)));
    assertTrue(ex.getMessage().contains("conflict"));
  }

  @Test
  void applyFieldPatches_requiredOnlyWhenOccurrenceOmitted() throws Exception {
    PSField field = mock(PSField.class);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.findFieldByName("sys_title", false)).thenReturn(field);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    patch.setRequired(true);

    SystemDefAdaptor.applyFieldPatches(set, List.of(patch));
    verify(field).setOccurrenceDimension(eq(PSField.OCCURRENCE_DIMENSION_REQUIRED), isNull());
  }

  @Test
  void mapLockConflict_includesLocker() {
    PSLockErrorException err = new PSLockErrorException(1, "locked", "stack", "alice", 10L);
    SystemDefDesignLockException mapped = SystemDefAdaptor.mapLockConflict(err);
    assertEquals("Could not save system definition; locked by alice", mapped.getMessage());
  }

  @Test
  void addField_addsPersistableFieldAndSaves() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    body.setSearchable(true);
    SystemDefDetail out = adaptor.addField(null, body);

    assertEquals(1, out.getFieldCount());
    assertEquals("sys_custom", out.getFields().get(0).getName());
    assertEquals("text", out.getFields().get(0).getDataType());
    assertEquals(Boolean.TRUE, out.getFields().get(0).getSearchable());
    verify(designWs).saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertNotNull(def.getFieldSet().getFieldByName("sys_custom"));
    assertNotNull(def.getUIDefinition().getMapping("sys_custom"));
  }

  @Test
  void addField_duplicateIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.addField(null, body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void addField_forbiddenWhenNotAdmin() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor denied = new SystemDefAdaptor(designWs, () -> false);
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.addField(null, body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void addField_lockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSLockErrorException lockErr = new PSLockErrorException(1, "locked", "stack", "other", 1000L);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(lockErr);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    SystemDefDesignLockException ex =
        assertThrows(SystemDefDesignLockException.class, () -> adaptor.addField(null, body));
    assertTrue(ex.getMessage().contains("locked by other"));
  }

  @Test
  void addField_invalidNameIs400() {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("has space");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.addField(null, body));
    assertTrue(ex.getMessage().contains("spaces"));
  }

  @Test
  void addField_nullBodyIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.addField(null, null));
    assertTrue(ex.getMessage().contains("body is required"));
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void addField_invalidDataTypeIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    body.setDataType("not-a-type");
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.addField(null, body));
    assertTrue(ex.getMessage().contains("dataType"));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void deleteField_removesAndSaves() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    adaptor.deleteField(null, "sys_custom");

    verify(designWs).saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertNull(def.getFieldSet().getFieldByName("sys_custom"));
    assertNull(def.getUIDefinition().getMapping("sys_custom"));
  }

  @Test
  void deleteField_unknownFieldIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.deleteField(null, "missing"));
    assertTrue(ex.getMessage().contains("Unknown field"));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void deleteField_systemMandatoryIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSField field = mock(PSField.class);
    when(field.getSubmitName()).thenReturn("sys_title");
    when(field.isSystemMandatory()).thenReturn(true);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.getFieldByName("sys_title")).thenReturn(field);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.deleteField(null, "sys_title"));
    assertTrue(ex.getMessage().contains("mandatory"));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void deleteField_systemInternalIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSField field = mock(PSField.class);
    when(field.getSubmitName()).thenReturn("sys_internal");
    when(field.isSystemMandatory()).thenReturn(false);
    when(field.isSystemInternal()).thenReturn(true);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.getFieldByName("sys_internal")).thenReturn(field);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.deleteField(null, "sys_internal"));
    assertTrue(ex.getMessage().contains("internal"));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void deleteField_forbiddenWhenNotAdmin() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor denied = new SystemDefAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.deleteField(null, "sys_custom"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void deleteField_saveLockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    doThrow(new PSLockErrorException(1, "not locked", "stack"))
        .when(designWs)
        .saveContentEditorSystemDef(any(), eq(true), eq("test-session"), eq("Admin"));
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefDesignLockException ex =
        assertThrows(
            SystemDefDesignLockException.class, () -> adaptor.deleteField(null, "sys_custom"));
    assertTrue(ex.getMessage().contains("design lock required"));
  }

  @Test
  void addPersistableField_isPersistableXml() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, body);
    org.w3c.dom.Document doc = com.percussion.xml.PSXmlDocumentBuilder.createXmlDocument();
    org.w3c.dom.Element xml = def.getFieldSet().toXml(doc);
    String serialized = com.percussion.xml.PSXmlDocumentBuilder.toString(xml);
    assertTrue(serialized.contains("sys_custom"));
    assertTrue(serialized.contains("SYS_CUSTOM") || serialized.contains("sys_custom"));
    assertNotNull(def.getUIDefinition().getMapping("sys_custom"));
  }

  @Test
  void hasFieldPatches_emptyIsNoOp() {
    assertFalse(SystemDefAdaptor.hasFieldPatches(null));
    assertFalse(SystemDefAdaptor.hasFieldPatches(List.of()));
    SystemDefFieldSummary blank = new SystemDefFieldSummary();
    blank.setName("  ");
    assertFalse(SystemDefAdaptor.hasFieldPatches(List.of(blank)));
    SystemDefFieldSummary named = new SystemDefFieldSummary();
    named.setName("sys_title");
    assertTrue(SystemDefAdaptor.hasFieldPatches(List.of(named)));
  }

  @Test
  void isMissingColumnFailure_recognizesH2Messages() {
    assertTrue(
        SystemDefAdaptor.isMissingColumnFailure(new RuntimeException("no such column QA4030PROBE")));
    assertTrue(
        SystemDefAdaptor.isMissingColumnFailure(
            new RuntimeException("Column \"QA4030PROBE\" not found")));
    assertTrue(
        SystemDefAdaptor.isMissingColumnFailure(
            new IllegalStateException("wrap", new SQLException("invalid column name"))));
    assertTrue(SystemDefAdaptor.isMissingColumnFailure(new SQLException("x", "42122")));
    assertTrue(SystemDefAdaptor.isMissingColumnFailure(new SQLException("x", "42S22")));
    assertTrue(
        SystemDefAdaptor.isMissingColumnFailure(
            new IllegalStateException("wrap", new SQLException("x", "42703"))));
    assertTrue(SystemDefAdaptor.isMissingColumnFailure(new SQLException("ORA-00904", "42000", 904)));
    assertTrue(SystemDefAdaptor.isMissingColumnFailure(new SQLException("invalid column", "S0001", 207)));
    assertFalse(SystemDefAdaptor.isMissingColumnFailure(new NullPointerException()));
    assertFalse(SystemDefAdaptor.isMissingColumnFailure(new RuntimeException("unrelated")));
    assertFalse(
        SystemDefAdaptor.isMissingColumnFailure(new RuntimeException("column mapping not found")));
    assertFalse(
        SystemDefAdaptor.isMissingColumnFailure(
            new RuntimeException("field column not found in schema")));
  }

  @Test
  void updateSystemDef_emptyFieldsDoesNotSave() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(null);
    when(def.getCacheTimeout()).thenReturn(15);
    when(designWs.loadContentEditorSystemDef(false, false, "test-session", "Admin"))
        .thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefDetail first = adaptor.updateSystemDef(null, new SystemDefDetail());
    SystemDefDetail second = adaptor.updateSystemDef(null, new SystemDefDetail());

    assertEquals(0, first.getFieldCount());
    assertEquals(0, second.getFieldCount());
    verify(designWs, never()).loadContentEditorSystemDef(eq(true), anyBoolean(), any(), any());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void updateSystemDef_secondPutAfterFirstSaveDoesNotNpe() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSField field = mock(PSField.class);
    when(field.getSubmitName()).thenReturn("sys_title");
    when(field.getDataType()).thenReturn("text");
    when(field.isUserSearchable()).thenReturn(true);
    when(field.isReadOnly()).thenReturn(false);
    when(field.getOccurrenceDimension(null)).thenReturn(PSField.OCCURRENCE_DIMENSION_OPTIONAL);
    PSFieldSet set = mock(PSFieldSet.class);
    when(set.getAllFields()).thenReturn(new PSField[] {field});
    when(set.findFieldByName("sys_title", false)).thenReturn(field);
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(set);
    when(def.getCacheTimeout()).thenReturn(15);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    when(designWs.loadContentEditorSystemDef(false, false, "test-session", "Admin"))
        .thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_title");
    patch.setSearchable(true);
    SystemDefDetail body = new SystemDefDetail();
    body.setFields(List.of(patch));
    adaptor.updateSystemDef(null, body);
    SystemDefDetail after = adaptor.updateSystemDef(null, new SystemDefDetail());

    assertEquals(1, after.getFieldCount());
    verify(designWs).saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void addField_ensuresContentStatusColumn() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefColumnSchema columns = mock(SystemDefColumnSchema.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true, columns);

    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    adaptor.addField(null, body);

    verify(columns).ensureColumn(eq("CONTENTSTATUS"), eq("SYS_CUSTOM"), eq("text"), eq("50"));
  }

  @Test
  void addField_duplicateAfterMissingColumnLoadIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_title");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(new RuntimeException("no such column QA4030PROBE"))
        .thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_title");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.addField(null, body));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void deleteField_missingColumnStillRemovesAndSkipsDrop() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefColumnSchema columns = mock(SystemDefColumnSchema.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("qa4030probe");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(new RuntimeException("no such column QA4030PROBE"))
        .thenReturn(def);
    doThrow(new IllegalStateException("no such column QA4030PROBE"))
        .when(columns)
        .dropColumnIfPresent("CONTENTSTATUS", "QA4030PROBE");
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true, columns);

    adaptor.deleteField(null, "qa4030probe");

    verify(designWs).saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertNull(def.getFieldSet().getFieldByName("qa4030probe"));
    verify(columns).dropColumnIfPresent("CONTENTSTATUS", "QA4030PROBE");
  }

  @Test
  void deleteField_dropsContentStatusColumn() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefColumnSchema columns = mock(SystemDefColumnSchema.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true, columns);

    adaptor.deleteField(null, "sys_custom");

    verify(columns).dropColumnIfPresent("CONTENTSTATUS", "SYS_CUSTOM");
  }

  @Test
  void deleteField_genuineDropFailureDoesNotSave() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefColumnSchema columns = mock(SystemDefColumnSchema.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    doThrow(new IllegalStateException("permissions denied"))
        .when(columns)
        .dropColumnIfPresent("CONTENTSTATUS", "SYS_CUSTOM");
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true, columns);

    IllegalStateException ex =
        assertThrows(IllegalStateException.class, () -> adaptor.deleteField(null, "sys_custom"));
    assertTrue(ex.getMessage().contains("Failed to drop backend column"));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void validateFieldName_rejectsInvalid() {
    assertEquals("sys_custom", SystemDefAdaptor.validateFieldName("sys_custom"));
    assertThrows(IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName(" "));
    assertThrows(
        IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("has space"));
    assertThrows(IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("a/b"));
    assertThrows(IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("a\\b"));
    assertThrows(IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("a..b"));
    assertThrows(
        IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("a\0b"));
    assertThrows(IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("1start"));
    assertThrows(
        IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("SELECT"));
    assertThrows(IllegalArgumentException.class, () -> SystemDefAdaptor.validateFieldName("user"));
  }

  @Test
  void getFieldControlProperties_returnsValuesAndChoices() {
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);

    SystemDefControlProperties out = adaptor.getFieldControlProperties(null, "sys_title");
    assertEquals("sys_title", out.getFieldName());
    assertEquals("sys_EditBox", out.getControl());
    assertEquals(1, out.getProperties().size());
    assertEquals("height", out.getProperties().get(0).getName());
    assertEquals("200", out.getProperties().get(0).getValue());
    assertEquals("local", out.getChoices().getType());
    assertEquals("open", out.getChoices().getEntries().get(0).getValue());
    assertTrue(out.getDesignGaps().isEmpty());
  }

  @Test
  void getFieldControlProperties_unknownFieldIs404() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_title");
    SystemDefAdaptor.addPersistableField(def, existing);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.getFieldControlProperties(null, "nope"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void getFieldControlProperties_unsafeNameIs404() {
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> newSystemDefWithEmptyFields());
    WebApplicationException slash =
        assertThrows(
            WebApplicationException.class, () -> adaptor.getFieldControlProperties(null, "a/b"));
    assertEquals(404, slash.getResponse().getStatus());
    WebApplicationException dots =
        assertThrows(
            WebApplicationException.class, () -> adaptor.getFieldControlProperties(null, ".."));
    assertEquals(404, dots.getResponse().getStatus());
  }

  @Test
  void getFieldControlProperties_forbiddenWhenNotAdmin() {
    AtomicInteger loads = new AtomicInteger();
    SystemDefAdaptor denied =
        new SystemDefAdaptor(
            () -> {
              loads.incrementAndGet();
              return mock(PSContentEditorSystemDef.class);
            },
            () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.getFieldControlProperties(null, "sys_title"));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals(0, loads.get());
  }

  @Test
  void replaceFieldControlProperties_persistsValuesAndReleasesLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of(new ContentTypeControlProperty("width", "640")));
    ContentTypeChoiceCatalog choices = new ContentTypeChoiceCatalog();
    choices.setType("local");
    choices.setEntries(List.of(new ContentTypeChoiceEntry("closed", "Closed")));
    body.setChoices(choices);

    SystemDefControlProperties out =
        adaptor.replaceFieldControlProperties(null, "sys_title", body);

    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertEquals("640", out.getProperties().get(0).getValue());
    assertTrue(
        out.getDesignGaps().stream().noneMatch(g -> "SYS_APP_FLOW".equals(g.getCode())),
        () -> String.valueOf(out.getDesignGaps()));
    assertTrue(
        out.getDesignGaps().stream().noneMatch(g -> "SYS_STYLESHEET".equals(g.getCode())),
        () -> String.valueOf(out.getDesignGaps()));
    assertEquals("closed", out.getChoices().getEntries().get(0).getValue());
    PSControlRef control = def.getUIDefinition().getMapping("sys_title").getUISet().getControl();
    PSParam first = (PSParam) control.getParameters().next();
    assertEquals("width", first.getName());
    assertEquals("640", first.getValue().getValueText());
  }

  @Test
  void replaceFieldControlProperties_emptyPropertiesClears() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    SystemDefControlProperties out =
        adaptor.replaceFieldControlProperties(null, "sys_title", body);

    assertTrue(out.getProperties().isEmpty());
    PSControlRef control = def.getUIDefinition().getMapping("sys_title").getUISet().getControl();
    assertTrue(!control.getParameters().hasNext(), "expected empty control parameters");
  }

  @Test
  void replaceFieldControlProperties_omittedChoicesLeaveCatalog() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of(new ContentTypeControlProperty("height", "12")));
    SystemDefControlProperties out =
        adaptor.replaceFieldControlProperties(null, "sys_title", body);

    assertEquals("local", out.getChoices().getType());
    assertEquals("open", out.getChoices().getEntries().get(0).getValue());
  }

  @Test
  void replaceFieldControlProperties_unknownFieldIs404() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_title");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    assertThrows(
        SystemDefFieldNotFoundException.class,
        () -> adaptor.replaceFieldControlProperties(null, "nope", body));
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void replaceFieldControlProperties_forbiddenWhenNotAdmin() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor denied = new SystemDefAdaptor(designWs, () -> false);
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.replaceFieldControlProperties(null, "sys_title", body));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void replaceFieldControlProperties_lockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSLockErrorException lockErr =
        new PSLockErrorException(1, "locked", "stack", "other", 1000L);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(lockErr);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    SystemDefDesignLockException ex =
        assertThrows(
            SystemDefDesignLockException.class,
            () -> adaptor.replaceFieldControlProperties(null, "sys_title", body));
    assertTrue(ex.getMessage().contains("locked by other"));
  }

  @Test
  void replaceFieldControlProperties_missingPropertiesIs400() {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefControlProperties body = new SystemDefControlProperties();
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.replaceFieldControlProperties(null, "sys_title", body));
    assertTrue(ex.getMessage().contains("properties"));
  }

  @Test
  void replaceFieldControlProperties_blankFieldNameIs400() {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of(new ContentTypeControlProperty("width", "640")));
    IllegalArgumentException blank =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.replaceFieldControlProperties(null, "  ", body));
    assertTrue(blank.getMessage().contains("name is required"));
  }

  @Test
  void getFieldRuleExpressions_mapsRulesAndReadOnly() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    when(designWs.loadContentEditorSystemDef(false, false, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    adaptor.replaceFieldRuleExpressions(null, "sys_title", fullRuleBody("sys_title"));

    ContentTypeFieldRuleExpressions out = adaptor.getFieldRuleExpressions(null, "sys_title");
    assertEquals("sys_title", out.getFieldName());
    assertEquals(1, out.getValidation().size());
    assertEquals("sys_title", out.getValidation().get(0).getConditionals().get(0).getVariable());
    assertEquals(1, out.getVisibility().size());
    assertEquals(1, out.getInputTranslation().size());
    assertEquals(1, out.getOutputTranslation().size());
    assertEquals(1, out.getApplyWhen().size());
    assertEquals(Boolean.TRUE, out.getApplyWhenIfFieldEmpty());
    assertEquals(1, out.getReadOnlyRules().size());
    assertEquals(
        "sys_workflowid", out.getReadOnlyRules().get(0).getConditionals().get(0).getVariable());
    assertTrue(out.getValidationExpression().contains("sys_title"));
    assertTrue(out.getReadOnlyRulesExpression().contains("sys_workflowid"));
  }

  @Test
  void replaceFieldRuleExpressions_persistsAndReleasesLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    ContentTypeFieldRuleExpressions out =
        adaptor.replaceFieldRuleExpressions(null, "sys_title", fullRuleBody("sys_title"));

    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertEquals("sys_title", out.getFieldName());
    assertEquals(1, out.getValidation().size());
    assertEquals(1, out.getReadOnlyRules().size());
    PSField saved = def.getFieldSet().findFieldByName("sys_title", false);
    assertNotNull(saved.getValidationRules());
    assertNotNull(saved.getVisibilityRules());
    assertNotNull(saved.getInputTranslation());
    assertNotNull(saved.getOutputTranslation());
    java.util.Iterator<?> readOnly =
        def.getUIDefinition().getMapping("sys_title").getUISet().getReadOnlyRules();
    assertTrue(readOnly.hasNext(), "read-only rules should be persisted on the PSUISet");
  }

  @Test
  void replaceFieldRuleExpressions_emptyListsClearAndOmittedPreserve() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    adaptor.replaceFieldRuleExpressions(null, "sys_title", fullRuleBody("sys_title"));

    ContentTypeFieldRuleExpressions empty = emptyRuleBody("sys_title");
    ContentTypeFieldRuleExpressions afterClear =
        adaptor.replaceFieldRuleExpressions(null, "sys_title", empty);
    assertTrue(afterClear.getValidation().isEmpty());
    assertTrue(afterClear.getVisibility().isEmpty());
    assertTrue(afterClear.getInputTranslation().isEmpty());
    assertTrue(afterClear.getOutputTranslation().isEmpty());
    assertEquals(1, afterClear.getReadOnlyRules().size(), "omitted readOnlyRules preserved");
    assertEquals(1, afterClear.getApplyWhen().size(), "omitted applyWhen preserved");

    empty.setReadOnlyRules(List.of());
    ContentTypeFieldRuleExpressions afterReadOnlyClear =
        adaptor.replaceFieldRuleExpressions(null, "sys_title", empty);
    assertTrue(afterReadOnlyClear.getReadOnlyRules().isEmpty());
  }

  @Test
  void replaceFieldRuleExpressions_invalidReadOnlyReferenceIs400WithoutPartialMutation()
      throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithControlAndChoices("sys_title");
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    ContentTypeFieldRuleExpressions body = emptyRuleBody("sys_title");
    body.setValidation(List.of(conditionalRule("sys_title", "<>", "")));
    ContentTypeFieldRule ref = new ContentTypeFieldRule();
    ref.setType(ContentTypeFieldRule.TYPE_REFERENCE);
    ref.setReference("sharedRequired");
    body.setReadOnlyRules(List.of(ref));

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> adaptor.replaceFieldRuleExpressions(null, "sys_title", body));
    assertTrue(ex.getMessage().contains("reference"), ex.getMessage());
    PSField field = def.getFieldSet().findFieldByName("sys_title", false);
    assertNull(field.getValidationRules(), "validation must not be partially persisted");
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void replaceFieldRuleExpressions_unknownFieldIs404() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_title");
    SystemDefAdaptor.addPersistableField(def, existing);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    assertThrows(
        SystemDefFieldNotFoundException.class,
        () -> adaptor.replaceFieldRuleExpressions(null, "nope", emptyRuleBody("nope")));
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void getFieldRuleExpressions_unknownOrUnsafeFieldIs404() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName("sys_title");
    SystemDefAdaptor.addPersistableField(def, existing);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);

    WebApplicationException missing =
        assertThrows(
            WebApplicationException.class, () -> adaptor.getFieldRuleExpressions(null, "nope"));
    assertEquals(404, missing.getResponse().getStatus());
    WebApplicationException unsafe =
        assertThrows(
            WebApplicationException.class, () -> adaptor.getFieldRuleExpressions(null, ".."));
    assertEquals(404, unsafe.getResponse().getStatus());
  }

  @Test
  void getFieldRuleExpressions_forbiddenWhenNotAdmin() {
    AtomicInteger loads = new AtomicInteger();
    SystemDefAdaptor denied =
        new SystemDefAdaptor(
            () -> {
              loads.incrementAndGet();
              return mock(PSContentEditorSystemDef.class);
            },
            () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.getFieldRuleExpressions(null, "sys_title"));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals(0, loads.get());
  }

  @Test
  void replaceFieldRuleExpressions_lockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSLockErrorException lockErr =
        new PSLockErrorException(1, "locked", "stack", "other", 1000L);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(lockErr);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefDesignLockException ex =
        assertThrows(
            SystemDefDesignLockException.class,
            () ->
                adaptor.replaceFieldRuleExpressions(
                    null, "sys_title", emptyRuleBody("sys_title")));
    assertTrue(ex.getMessage().contains("locked by other"));
  }

  @Test
  void replaceFieldRuleExpressions_missingListsOrBlankNameAre400() {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.replaceFieldRuleExpressions(
                    null, "sys_title", new ContentTypeFieldRuleExpressions()));
    assertTrue(missing.getMessage().contains("validation"), missing.getMessage());

    IllegalArgumentException blank =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                adaptor.replaceFieldRuleExpressions(
                    null, "  ", emptyRuleBody("sys_title")));
    assertTrue(blank.getMessage().contains("name is required"));
  }

  @Test
  void replaceFieldRuleExpressions_forbiddenWhenNotAdmin() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    SystemDefAdaptor denied = new SystemDefAdaptor(designWs, () -> false);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                denied.replaceFieldRuleExpressions(
                    null, "sys_title", emptyRuleBody("sys_title")));
    assertEquals(403, ex.getResponse().getStatus());
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  private static ContentTypeFieldRuleExpressions emptyRuleBody(String fieldName) {
    ContentTypeFieldRuleExpressions body = new ContentTypeFieldRuleExpressions();
    body.setFieldName(fieldName);
    body.setValidation(List.of());
    body.setVisibility(List.of());
    body.setInputTranslation(List.of());
    body.setOutputTranslation(List.of());
    return body;
  }

  private static ContentTypeFieldRuleExpressions fullRuleBody(String fieldName) {
    ContentTypeFieldRuleExpressions body = emptyRuleBody(fieldName);
    body.setValidation(List.of(conditionalRule(fieldName, "<>", "")));
    body.setVisibility(List.of(conditionalRule("sys_workflowid", "=", "5")));
    ContentTypeItemExit input = new ContentTypeItemExit();
    input.setExtension("Java/global/percussion/generic/sys_ToUpperCase");
    input.setParameters(List.of(new ContentTypeItemExitParam(null, fieldName)));
    body.setInputTranslation(List.of(input));
    ContentTypeItemExit output = new ContentTypeItemExit();
    output.setExtension("Java/global/percussion/generic/sys_ToLowerCase");
    body.setOutputTranslation(List.of(output));
    body.setApplyWhen(List.of(conditionalRule("sys_workflowid", "=", "2")));
    body.setApplyWhenIfFieldEmpty(true);
    body.setReadOnlyRules(List.of(conditionalRule("sys_workflowid", "=", "5")));
    return body;
  }

  private static ContentTypeFieldRule conditionalRule(String variable, String op, String value) {
    ContentTypeFieldRule rule = new ContentTypeFieldRule();
    rule.setType(ContentTypeFieldRule.TYPE_CONDITIONAL);
    rule.setConditionals(List.of(new ContentTypeFieldConditional(variable, op, value)));
    return rule;
  }

  @Test
  void getStylesheets_mapsDefaultHref() {
    PSContentEditorSystemDef def = defWithStylesheets();
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);
    SystemDefStylesheets out = adaptor.getStylesheets(null);
    assertEquals(1, out.getHandlers().size());
    assertEquals("preview", out.getHandlers().get(0).getCommandHandler());
    assertEquals(
        "file:../sys_resources/stylesheets/activeEdit.xsl",
        out.getHandlers().get(0).getHref());
    assertTrue(out.getDesignGaps().isEmpty());
  }

  @Test
  void getStylesheets_mapsConditionalHrefAndConditions() {
    PSContentEditorSystemDef def = defWithConditionalStylesheets();
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);
    SystemDefStylesheets out = adaptor.getStylesheets(null);
    assertEquals(1, out.getHandlers().size());
    SystemDefCommandHandlerStylesheet preview = out.getHandlers().get(0);
    assertEquals("preview", preview.getCommandHandler());
    assertEquals(
        "file:../sys_resources/stylesheets/activeEdit.xsl", preview.getHref());
    assertNotNull(preview.getConditionals());
    assertEquals(2, preview.getConditionals().size());
    SystemDefConditionalStylesheet first = preview.getConditionals().get(0);
    assertEquals("file:../sys_resources/stylesheets/revisionEdit.xsl", first.getHref());
    assertEquals(2, first.getConditions().size());
    assertEquals("sys_view", first.getConditions().get(0).getVariable());
    assertEquals("=", first.getConditions().get(0).getOperator());
    assertEquals("sys_All", first.getConditions().get(0).getValue());
    assertEquals("OR", first.getConditions().get(0).getBooleanOperator());
    assertEquals("sys_view", first.getConditions().get(1).getVariable());
    assertEquals("sys_ItemMeta", first.getConditions().get(1).getValue());
    assertEquals("AND", first.getConditions().get(1).getBooleanOperator());
    SystemDefConditionalStylesheet second = preview.getConditionals().get(1);
    assertEquals("file:../sys_resources/stylesheets/auditTrail.xsl", second.getHref());
    assertEquals("sys_userview", second.getConditions().get(0).getVariable());
    assertEquals("sys_Revisions", second.getConditions().get(0).getValue());
  }

  @Test
  void replaceStylesheets_persistsAddEditReorderRemoveConditionals() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets body = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = handler(
        "preview", "file:../sys_resources/stylesheets/activeEdit.xsl");
    SystemDefConditionalStylesheet newFirst = new SystemDefConditionalStylesheet();
    newFirst.setHref("file:../rx_resources/stylesheets/qaFirst.xsl");
    newFirst.setConditions(
        List.of(
            condition("sys_userview", "=", "sys_Reviews", "OR"),
            condition("sys_view", "LIKE", "sys_%", "AND")));
    SystemDefConditionalStylesheet edited = new SystemDefConditionalStylesheet();
    edited.setHref("file:../sys_resources/stylesheets/revisionEdit.xsl");
    edited.setConditions(List.of(condition("sys_view", "=", "sys_Edited", "AND")));
    row.setConditionals(List.of(newFirst, edited));
    body.setHandlers(List.of(row));

    adaptor.replaceStylesheets(null, body);
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));

    SystemDefCommandHandlerStylesheet saved =
        SystemDefAdaptor.toHandlerRow(def.getStyleSheetSet(), "preview");
    assertEquals(2, saved.getConditionals().size());
    assertEquals("file:../rx_resources/stylesheets/qaFirst.xsl", saved.getConditionals().get(0).getHref());
    assertEquals("sys_userview", saved.getConditionals().get(0).getConditions().get(0).getVariable());
    assertEquals("sys_Reviews", saved.getConditionals().get(0).getConditions().get(0).getValue());
    assertEquals("OR", saved.getConditionals().get(0).getConditions().get(0).getBooleanOperator());
    assertEquals("sys_view", saved.getConditionals().get(0).getConditions().get(1).getVariable());
    assertEquals("LIKE", saved.getConditionals().get(0).getConditions().get(1).getOperator());
    assertEquals("file:../sys_resources/stylesheets/revisionEdit.xsl", saved.getConditionals().get(1).getHref());
    assertEquals("sys_Edited", saved.getConditionals().get(1).getConditions().get(0).getValue());

    List<PSStylesheet> all = SystemDefAdaptor.stylesheetList(def.getStyleSheetSet(), "preview");
    assertEquals(3, all.size());
    PSConditionalStylesheet storedNew = (PSConditionalStylesheet) all.get(0);
    PSRule rule = (PSRule) storedNew.getConditions().next();
    PSConditional clause = (PSConditional) rule.getConditionalRules().next();
    assertInstanceOf(PSSingleHtmlParameter.class, clause.getVariable());
    assertInstanceOf(PSTextLiteral.class, clause.getValue());

    SystemDefStylesheets clearBody = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet cleared = handler(
        "preview", "file:../sys_resources/stylesheets/activeEdit.xsl");
    cleared.setConditionals(List.of());
    clearBody.setHandlers(List.of(cleared));
    adaptor.replaceStylesheets(null, clearBody);
    SystemDefCommandHandlerStylesheet afterClear =
        SystemDefAdaptor.toHandlerRow(def.getStyleSheetSet(), "preview");
    assertNull(afterClear.getConditionals());
    assertEquals(
        "file:../sys_resources/stylesheets/activeEdit.xsl", afterClear.getHref());
  }

  @Test
  void replaceStylesheets_omittedConditionalsPreservesStoredAndUneditedHandlers()
      throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    List<PSStylesheet> before =
        SystemDefAdaptor.stylesheetList(def.getStyleSheetSet(), "preview");
    PSStylesheet firstBefore = before.get(0);
    PSStylesheet secondBefore = before.get(1);

    SystemDefStylesheets body = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet preview = handler(
        "preview", "file:../sys_resources/stylesheets/contentEdit.xsl");
    SystemDefCommandHandlerStylesheet added =
        handler("qaPreserve", "file:../rx_resources/stylesheets/qaPreserve.xsl");
    body.setHandlers(List.of(preview, added));
    adaptor.replaceStylesheets(null, body);

    SystemDefCommandHandlerStylesheet saved =
        SystemDefAdaptor.toHandlerRow(def.getStyleSheetSet(), "preview");
    assertEquals(
        "file:../sys_resources/stylesheets/contentEdit.xsl", saved.getHref());
    assertEquals(2, saved.getConditionals().size());
    assertEquals("sys_All", saved.getConditionals().get(0).getConditions().get(0).getValue());
    List<PSStylesheet> after =
        SystemDefAdaptor.stylesheetList(def.getStyleSheetSet(), "preview");
    assertSame(firstBefore, after.get(0));
    assertSame(secondBefore, after.get(1));
    assertNotNull(def.getStyleSheetSet().getDefaultStylesheet("qaPreserve"));
  }

  @Test
  void replaceStylesheets_invalidConditionRejectedBeforeLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets missing = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = handler(
        "preview", "file:../sys_resources/stylesheets/activeEdit.xsl");
    SystemDefConditionalStylesheet emptyCond = new SystemDefConditionalStylesheet();
    emptyCond.setHref("file:../sys_resources/stylesheets/revisionEdit.xsl");
    emptyCond.setConditions(List.of());
    row.setConditionals(List.of(emptyCond));
    missing.setHandlers(List.of(row));
    assertThrows(IllegalArgumentException.class, () -> adaptor.replaceStylesheets(null, missing));

    SystemDefStylesheets badVar = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet rowBad = handler(
        "preview", "file:../sys_resources/stylesheets/activeEdit.xsl");
    SystemDefConditionalStylesheet badCond = new SystemDefConditionalStylesheet();
    badCond.setHref("file:../sys_resources/stylesheets/revisionEdit.xsl");
    badCond.setConditions(List.of(condition("  ", "=", "x", "AND")));
    rowBad.setConditionals(List.of(badCond));
    badVar.setHandlers(List.of(rowBad));
    assertThrows(IllegalArgumentException.class, () -> adaptor.replaceStylesheets(null, badVar));

    SystemDefStylesheets badOp = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet rowBadOp = handler(
        "preview", "file:../sys_resources/stylesheets/activeEdit.xsl");
    SystemDefConditionalStylesheet badOpCond = new SystemDefConditionalStylesheet();
    badOpCond.setHref("file:../sys_resources/stylesheets/revisionEdit.xsl");
    badOpCond.setConditions(List.of(condition("sys_view", "BOGUS", "x", "AND")));
    rowBadOp.setConditionals(List.of(badOpCond));
    badOp.setHandlers(List.of(rowBadOp));
    assertThrows(IllegalArgumentException.class, () -> adaptor.replaceStylesheets(null, badOp));

    SystemDefStylesheets badCondHref = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet rowBadHref = handler(
        "preview", "file:../sys_resources/stylesheets/activeEdit.xsl");
    SystemDefConditionalStylesheet badHrefCond = new SystemDefConditionalStylesheet();
    badHrefCond.setHref("https://evil.example/x.xsl");
    badHrefCond.setConditions(List.of(condition("sys_view", "=", "x", "AND")));
    rowBadHref.setConditionals(List.of(badHrefCond));
    badCondHref.setHandlers(List.of(rowBadHref));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.replaceStylesheets(null, badCondHref));

    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void getStylesheets_forbiddenWhenNotAdmin() {
    AtomicInteger loads = new AtomicInteger();
    SystemDefAdaptor denied =
        new SystemDefAdaptor(
            () -> {
              loads.incrementAndGet();
              return mock(PSContentEditorSystemDef.class);
            },
            () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.getStylesheets(null));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals(0, loads.get());
  }

  @Test
  void replaceStylesheets_persistsHrefAndReleasesLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets body = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = new SystemDefCommandHandlerStylesheet();
    row.setCommandHandler("preview");
    row.setHref("file:../sys_resources/stylesheets/contentEdit.xsl");
    body.setHandlers(List.of(row));

    SystemDefStylesheets out = adaptor.replaceStylesheets(null, body);
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertEquals("file:../sys_resources/stylesheets/contentEdit.xsl", out.getHandlers().get(0).getHref());
    assertEquals(
        "file:../sys_resources/stylesheets/contentEdit.xsl",
        def.getStyleSheetSet().getDefaultStylesheet("preview").getRequest().getHref());
  }

  @Test
  void replaceStylesheets_addsAndRemovesHandler() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets addBody = new SystemDefStylesheets();
    addBody.setHandlers(
        List.of(
            handler("preview", "file:../sys_resources/stylesheets/activeEdit.xsl"),
            handler("qa4452", "file:../rx_resources/stylesheets/qa4452.xsl")));
    SystemDefStylesheets added = adaptor.replaceStylesheets(null, addBody);
    assertEquals(2, added.getHandlers().size());
    assertTrue(
        added.getHandlers().stream().anyMatch(h -> "qa4452".equals(h.getCommandHandler())));

    SystemDefStylesheets removeBody = new SystemDefStylesheets();
    removeBody.setHandlers(
        List.of(handler("preview", "file:../sys_resources/stylesheets/activeEdit.xsl")));
    SystemDefStylesheets removed = adaptor.replaceStylesheets(null, removeBody);
    assertEquals(1, removed.getHandlers().size());
    assertEquals("preview", removed.getHandlers().get(0).getCommandHandler());
    assertNull(def.getStyleSheetSet().getDefaultStylesheet("qa4452"));
  }

  @Test
  void replaceStylesheets_blankHrefRemovesHandler() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithStylesheets();
    def.getStyleSheetSet()
        .setDefaultStylesheet(
            "qa4452",
            new PSStylesheet(
                new PSUrlRequest(
                    null,
                    "file:../sys_resources/stylesheets/singleFieldEdit.xsl",
                    new PSCollection(PSParam.class))));
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(
        List.of(
            handler("preview", "file:../sys_resources/stylesheets/activeEdit.xsl"),
            handler("qa4452", "")));
    SystemDefStylesheets out = adaptor.replaceStylesheets(null, body);
    assertEquals(1, out.getHandlers().size());
    assertEquals("preview", out.getHandlers().get(0).getCommandHandler());
  }

  @Test
  void replaceStylesheets_emptyKeepIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(List.of());
    IllegalArgumentException empty =
        assertThrows(IllegalArgumentException.class, () -> adaptor.replaceStylesheets(null, body));
    assertTrue(empty.getMessage().contains("At least one"));
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void replaceStylesheets_invalidHrefIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithStylesheets();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(List.of(handler("preview", "https://evil.example/x.xsl")));
    assertThrows(IllegalArgumentException.class, () -> adaptor.replaceStylesheets(null, body));
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void replaceStylesheets_forbiddenWhenNotAdmin() {
    SystemDefAdaptor denied = new SystemDefAdaptor(() -> defWithStylesheets(), () -> false);
    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(List.of(handler("preview", "file:../sys_resources/stylesheets/activeEdit.xsl")));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.replaceStylesheets(null, body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void requireSafeStylesheetHref_acceptsWorkbenchDefaults() {
    assertEquals(
        "file:../sys_resources/stylesheets/activeEdit.xsl",
        SystemDefAdaptor.requireSafeStylesheetHref(
            "file:../sys_resources/stylesheets/activeEdit.xsl"));
    assertEquals(
        "file:../rx_resources/stylesheets/custom.xsl",
        SystemDefAdaptor.requireSafeStylesheetHref("file:../rx_resources/stylesheets/custom.xsl"));
  }

  @Test
  void requireSafeStylesheetHref_rejectsTraversalAndSchemes() {
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeStylesheetHref("file:../sys_resources/stylesheets/../x.xsl"));
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeStylesheetHref("file:/C:/temp/x.xsl"));
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeStylesheetHref("http://example/x.xsl"));
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeStylesheetHref("file:../sys_resources/stylesheets/x.xslt"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            SystemDefAdaptor.requireSafeStylesheetHref(
                "file:../sys_resources/stylesheets/x\\y.xsl"));
  }

  @Test
  void isSafeFieldName_rejectsPathInjection() {
    assertTrue(SystemDefAdaptor.isSafeFieldName("sys_title"));
    assertFalse(SystemDefAdaptor.isSafeFieldName("a/b"));
    assertFalse(SystemDefAdaptor.isSafeFieldName("a\\b"));
    assertFalse(SystemDefAdaptor.isSafeFieldName(".."));
    assertFalse(SystemDefAdaptor.isSafeFieldName("a\0b"));
    assertFalse(SystemDefAdaptor.isSafeFieldName(" "));
  }

  /**
   * Mocked system def with a real empty field set and display mapper so persist/remove can run
   * without loading ContentEditorSystemDef XML.
   */
  @Test
  void addPersistableField_appliesSuppliedFieldPropertiesAndMapsDetail() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    body.setLabel("QA Label");
    body.setControl("sys_TextArea");
    body.setStorageSize("255");
    body.setDefaultValue("hello");
    body.setMimeTypeMode("fromSelection");
    body.setMimeTypeValue("text/html");
    body.setMnemonic("N");
    body.setErrorLabel("QA Error");
    body.setShowInPreview(true);
    body.setShowClearBinary(true);
    body.setIncludeInMultiFieldQuery(true);
    body.setEnableTransformation(true);
    body.setTokenizeSearchContent(true);

    SystemDefAdaptor.addPersistableField(def, body);
    SystemDefFieldSummary row = SystemDefAdaptor.toDetail(def).getFields().get(0);
    assertEquals("QA Label:", row.getLabel());
    assertEquals("sys_TextArea", row.getControl());
    assertEquals("255", row.getStorageSize());
    assertEquals("hello", row.getDefaultValue());
    assertEquals("fromSelection", row.getMimeTypeMode());
    assertEquals("text/html", row.getMimeTypeValue());
    assertEquals("N", row.getMnemonic());
    assertEquals("QA Error", row.getErrorLabel());
    assertEquals(Boolean.TRUE, row.getShowInPreview());
    assertEquals(Boolean.TRUE, row.getShowClearBinary());
    assertEquals(Boolean.TRUE, row.getIncludeInMultiFieldQuery());
    assertEquals(Boolean.TRUE, row.getVisibleToGlobalQuery());
    assertEquals(Boolean.TRUE, row.getEnableTransformation());
    assertEquals(Boolean.TRUE, row.getTokenizeSearchContent());
  }

  @Test
  void addPersistableField_omittedPropertiesFallBackToSensibleDefaults() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, body);
    SystemDefFieldSummary row = SystemDefAdaptor.toDetail(def).getFields().get(0);
    assertEquals("sys_custom:", row.getLabel());
    assertEquals("sys_EditBox", row.getControl());
    assertEquals("50", row.getStorageSize());
    assertEquals("sys_custom:", row.getErrorLabel());
    assertEquals("default", row.getMimeTypeMode());
    assertEquals(Boolean.TRUE, row.getShowInPreview());
    assertEquals(Boolean.FALSE, row.getShowClearBinary());
  }

  @Test
  void applyFieldPatches_updatesAllFieldPropertiesAndPreservesOmitted() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, body);

    SystemDefFieldSummary patch = new SystemDefFieldSummary();
    patch.setName("sys_custom");
    patch.setLabel("Edited Label");
    patch.setControl("sys_TextArea");
    patch.setStorageSize("50");
    patch.setDefaultValue("fallback");
    patch.setMimeTypeMode("fromExtField");
    patch.setMimeTypeValue("sys_title");
    patch.setMnemonic("T");
    patch.setErrorLabel("Edit error");
    patch.setShowInPreview(true);
    patch.setShowClearBinary(true);
    patch.setIncludeInMultiFieldQuery(false);
    patch.setEnableTransformation(false);
    patch.setTokenizeSearchContent(true);
    SystemDefAdaptor.applyFieldPatches(def, List.of(patch));

    SystemDefFieldSummary row = SystemDefAdaptor.toDetail(def).getFields().get(0);
    assertEquals("Edited Label:", row.getLabel());
    assertEquals("sys_TextArea", row.getControl());
    assertEquals("fallback", row.getDefaultValue());
    assertEquals("fromExtField", row.getMimeTypeMode());
    assertEquals("sys_title", row.getMimeTypeValue());
    assertEquals("T", row.getMnemonic());
    assertEquals("Edit error", row.getErrorLabel());
    assertEquals(Boolean.TRUE, row.getShowInPreview());
    assertEquals(Boolean.TRUE, row.getShowClearBinary());
    assertEquals(Boolean.FALSE, row.getIncludeInMultiFieldQuery());
    assertEquals(Boolean.FALSE, row.getVisibleToGlobalQuery());
    assertEquals(Boolean.TRUE, row.getTokenizeSearchContent());

    SystemDefFieldSummary labelOnly = new SystemDefFieldSummary();
    labelOnly.setName("sys_custom");
    labelOnly.setLabel("Second");
    SystemDefAdaptor.applyFieldPatches(def, List.of(labelOnly));
    SystemDefFieldSummary again = SystemDefAdaptor.toDetail(def).getFields().get(0);
    assertEquals("Second:", again.getLabel());
    assertEquals("sys_TextArea", again.getControl());
    assertEquals("fallback", again.getDefaultValue());
    assertEquals("Edit error", again.getErrorLabel());
    assertEquals(Boolean.TRUE, again.getShowInPreview());
  }

  @Test
  void applyFieldPatches_rejectsStorageSizeChangeMnemonicTooLongAndBlankLabel() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    SystemDefAdaptor.addPersistableField(def, body);

    SystemDefFieldSummary storage = new SystemDefFieldSummary();
    storage.setName("sys_custom");
    storage.setStorageSize("255");
    IllegalArgumentException storageEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> SystemDefAdaptor.applyFieldPatches(def, List.of(storage)));
    assertTrue(storageEx.getMessage().contains("storageSize"));

    SystemDefFieldSummary mnemonic = new SystemDefFieldSummary();
    mnemonic.setName("sys_custom");
    mnemonic.setMnemonic("AB");
    IllegalArgumentException mnemonicEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> SystemDefAdaptor.applyFieldPatches(def, List.of(mnemonic)));
    assertTrue(mnemonicEx.getMessage().contains("Mnemonic"));

    SystemDefFieldSummary label = new SystemDefFieldSummary();
    label.setName("sys_custom");
    label.setLabel(" ");
    IllegalArgumentException labelEx =
        assertThrows(
            IllegalArgumentException.class,
            () -> SystemDefAdaptor.applyFieldPatches(def, List.of(label)));
    assertTrue(labelEx.getMessage().contains("label"));
  }

  private static PSContentEditorSystemDef newSystemDefWithEmptyFields() {
    PSFieldSet fieldSet = new PSFieldSet("systemFieldset");
    PSUIDefinition ui = new PSUIDefinition(new PSDisplayMapper("systemFieldset"));
    PSContentEditorSystemDef def = mock(PSContentEditorSystemDef.class);
    when(def.getFieldSet()).thenReturn(fieldSet);
    when(def.getUIDefinition()).thenReturn(ui);
    when(def.getContainerLocator()).thenReturn(null);
    when(def.getCacheTimeout()).thenReturn(15);
    return def;
  }

  private static PSContentEditorSystemDef defWithStylesheets() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    PSUrlRequest request =
        new PSUrlRequest(
            null,
            "file:../sys_resources/stylesheets/activeEdit.xsl",
            new PSCollection(PSParam.class));
    PSCommandHandlerStylesheets sheets =
        new PSCommandHandlerStylesheets("preview", new PSStylesheet(request));
    when(def.getStyleSheetSet()).thenReturn(sheets);
    return def;
  }

  @Test
  void getApplicationFlow_mapsDefaultHref() {
    PSContentEditorSystemDef def = defWithApplicationFlow();
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);
    SystemDefApplicationFlow out = adaptor.getApplicationFlow(null);
    assertEquals(1, out.getHandlers().size());
    assertEquals("relate", out.getHandlers().get(0).getCommandHandler());
    assertEquals("../sys_cx/mainpage.html", out.getHandlers().get(0).getHref());
    assertTrue(out.getDesignGaps().isEmpty());
  }

  @Test
  void getApplicationFlow_mapsMakeAbsLinkFirstTextParam() {
    PSContentEditorSystemDef def = defWithMakeAbsLinkFlow();
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);
    SystemDefApplicationFlow out = adaptor.getApplicationFlow(null);
    assertEquals("../sys_action/checkoutedit.xml", out.getHandlers().get(0).getHref());
  }

  @Test
  void getApplicationFlow_mapsConditionalRedirectsWithConditions() {
    PSContentEditorSystemDef def = defWithConditionalApplicationFlow();
    SystemDefAdaptor adaptor = new SystemDefAdaptor(() -> def);
    SystemDefApplicationFlow out = adaptor.getApplicationFlow(null);
    assertEquals(1, out.getHandlers().size());
    SystemDefCommandHandlerRedirect relate = out.getHandlers().get(0);
    assertEquals("relate", relate.getCommandHandler());
    assertEquals("../sys_cx/mainpage.html", relate.getHref());
    assertNotNull(relate.getConditionals());
    assertEquals(2, relate.getConditionals().size());
    SystemDefConditionalRedirect first = relate.getConditionals().get(0);
    assertEquals("../sys_action/checkoutedit.xml", first.getHref());
    assertEquals(2, first.getConditions().size());
    assertEquals("sys_relationshiptype", first.getConditions().get(0).getVariable());
    assertEquals("NewCopy", first.getConditions().get(0).getValue());
    assertEquals("OR", first.getConditions().get(0).getBooleanOperator());
    assertEquals("PromotableVersion", first.getConditions().get(1).getValue());
    assertEquals("AND", first.getConditions().get(1).getBooleanOperator());
    SystemDefConditionalRedirect second = relate.getConditionals().get(1);
    assertEquals("../sys_action/checkoutedit.xml", second.getHref());
    assertEquals("sys_view", second.getConditions().get(0).getVariable());
    assertEquals("sys_All", second.getConditions().get(0).getValue());
  }

  @Test
  void replaceApplicationFlow_persistsAddEditReorderRemoveConditionals() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = flowHandler("relate", "../sys_cx/mainpage.html");
    SystemDefConditionalRedirect newFirst = new SystemDefConditionalRedirect();
    newFirst.setHref("../sys_action/checkoutedit.xml");
    newFirst.setConditions(
        List.of(
            condition("sys_userview", "=", "sys_Revisions", "OR"),
            condition("sys_view", "LIKE", "sys_Hidden%", "AND")));
    SystemDefConditionalRedirect edited = new SystemDefConditionalRedirect();
    edited.setHref("../sys_action/checkoutedit.xml");
    edited.setConditions(List.of(condition("sys_view", "=", "sys_Edited", "AND")));
    row.setConditionals(List.of(newFirst, edited));
    body.setHandlers(List.of(row));

    adaptor.replaceApplicationFlow(null, body);
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));

    SystemDefCommandHandlerRedirect saved =
        SystemDefAdaptor.toApplicationFlowRow(def.getApplicationFlow(), "relate");
    assertEquals(2, saved.getConditionals().size());
    assertEquals(
        "sys_userview", saved.getConditionals().get(0).getConditions().get(0).getVariable());
    assertEquals(
        "sys_Revisions", saved.getConditionals().get(0).getConditions().get(0).getValue());
    assertEquals("OR", saved.getConditionals().get(0).getConditions().get(0).getBooleanOperator());
    assertEquals("sys_view", saved.getConditionals().get(0).getConditions().get(1).getVariable());
    assertEquals(
        "sys_Hidden%", saved.getConditionals().get(0).getConditions().get(1).getValue());
    assertEquals("sys_Edited", saved.getConditionals().get(1).getConditions().get(0).getValue());

    List<PSUrlRequest> all =
        SystemDefAdaptor.applicationFlowRedirectList(def.getApplicationFlow(), "relate");
    assertEquals(3, all.size());
    PSConditionalRequest storedCond = (PSConditionalRequest) all.get(0);
    PSRule rule = (PSRule) storedCond.getConditions().next();
    PSConditional clause = (PSConditional) rule.getConditionalRules().next();
    assertInstanceOf(PSSingleHtmlParameter.class, clause.getVariable());

    SystemDefApplicationFlow clearBody = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect cleared = flowHandler("relate", "../sys_cx/mainpage.html");
    cleared.setConditionals(List.of());
    clearBody.setHandlers(List.of(cleared));
    adaptor.replaceApplicationFlow(null, clearBody);
    SystemDefCommandHandlerRedirect afterClear =
        SystemDefAdaptor.toApplicationFlowRow(def.getApplicationFlow(), "relate");
    assertNull(afterClear.getConditionals());
    assertEquals("../sys_cx/mainpage.html", afterClear.getHref());
  }

  @Test
  void replaceApplicationFlow_omittedConditionalsPreservesStored() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    List<PSUrlRequest> before =
        SystemDefAdaptor.applicationFlowRedirectList(def.getApplicationFlow(), "relate");
    PSUrlRequest firstBefore = before.get(0);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect relate = flowHandler("relate", "../sys_cx/other.html");
    SystemDefCommandHandlerRedirect added =
        flowHandler("qaFlow", "../sys_action/checkoutedit.xml");
    body.setHandlers(List.of(relate, added));
    adaptor.replaceApplicationFlow(null, body);

    SystemDefCommandHandlerRedirect saved =
        SystemDefAdaptor.toApplicationFlowRow(def.getApplicationFlow(), "relate");
    assertEquals("../sys_cx/other.html", saved.getHref());
    assertEquals(2, saved.getConditionals().size());
    assertEquals(
        "sys_relationshiptype",
        saved.getConditionals().get(0).getConditions().get(0).getVariable());
    List<PSUrlRequest> after =
        SystemDefAdaptor.applicationFlowRedirectList(def.getApplicationFlow(), "relate");
    assertSame(firstBefore, after.get(0));
    assertNotNull(def.getApplicationFlow().getDefaultRedirect("qaFlow"));
  }

  @Test
  void replaceApplicationFlow_conditionalNonTextConverterDoesNotThrowAfterLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    PSApplicationFlow flow =
        new PSApplicationFlow(
            "relate",
            new PSUrlRequest(
                null, "../sys_cx/mainpage.html", new PSCollection(PSParam.class)));
    PSExtensionCall call =
        new PSExtensionCall(
            new PSExtensionRef("Java/global/percussion/generic/sys_MakeAbsLink"),
            new PSExtensionParamValue[] {
              new PSExtensionParamValue(new PSSingleHtmlParameter("sys_view"))
            });
    PSUrlRequest converterRequest = new PSUrlRequest(null, call);
    PSCollection<PSConditionalRequest> conditionals =
        new PSCollection<>(PSConditionalRequest.class);
    conditionals.add(
        new PSConditionalRequest(
            converterRequest, psRules(psClause("sys_view", "=", "sys_All", "AND"))));
    flow.addConditionalRedirects("relate", conditionals);
    when(def.getApplicationFlow()).thenReturn(flow);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = flowHandler("relate", "../sys_cx/mainpage.html");
    SystemDefConditionalRedirect edited = new SystemDefConditionalRedirect();
    edited.setHref("");
    edited.setConditions(List.of(condition("sys_view", "=", "sys_Edited", "AND")));
    row.setConditionals(List.of(edited));
    body.setHandlers(List.of(row));

    SystemDefApplicationFlow out = adaptor.replaceApplicationFlow(null, body);
    assertEquals(1, out.getHandlers().get(0).getConditionals().size());
    assertEquals("", out.getHandlers().get(0).getConditionals().get(0).getHref());
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    List<PSUrlRequest> savedConds =
        SystemDefAdaptor.applicationFlowRedirectList(def.getApplicationFlow(), "relate");
    assertEquals(2, savedConds.size());
    PSConditionalRequest savedCond = (PSConditionalRequest) savedConds.get(0);
    assertNull(savedCond.getConverter());
  }

  @Test
  void replaceApplicationFlow_nullaryOperatorClearsValue() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = flowHandler("relate", "../sys_cx/mainpage.html");
    SystemDefConditionalRedirect cond = new SystemDefConditionalRedirect();
    cond.setHref("../sys_action/checkoutedit.xml");
    cond.setConditions(List.of(condition("sys_searchpage", "IS NOT NULL", "ignored", "AND")));
    row.setConditionals(List.of(cond));
    body.setHandlers(List.of(row));
    SystemDefApplicationFlow out = adaptor.replaceApplicationFlow(null, body);
    assertNull(out.getHandlers().get(0).getConditionals().get(0).getConditions().get(0).getValue());
  }

  @Test
  void replaceApplicationFlow_invalidConditionRejectedBeforeLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithConditionalApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow missing = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = flowHandler("relate", "../sys_cx/mainpage.html");
    SystemDefConditionalRedirect empty = new SystemDefConditionalRedirect();
    empty.setHref("../sys_action/checkoutedit.xml");
    empty.setConditions(List.of());
    row.setConditionals(List.of(empty));
    missing.setHandlers(List.of(row));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.replaceApplicationFlow(null, missing));

    SystemDefApplicationFlow badHref = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect rowBadHref = flowHandler("relate", "../sys_cx/mainpage.html");
    SystemDefConditionalRedirect badCond = new SystemDefConditionalRedirect();
    badCond.setHref("https://evil.example/x.html");
    badCond.setConditions(List.of(condition("sys_view", "=", "sys_All", "AND")));
    rowBadHref.setConditionals(List.of(badCond));
    badHref.setHandlers(List.of(rowBadHref));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.replaceApplicationFlow(null, badHref));

    SystemDefApplicationFlow badBool = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect rowBadBool = flowHandler("relate", "../sys_cx/mainpage.html");
    SystemDefConditionalRedirect badBoolCond = new SystemDefConditionalRedirect();
    badBoolCond.setHref("../sys_action/checkoutedit.xml");
    badBoolCond.setConditions(List.of(condition("sys_view", "=", "sys_All", "XOR")));
    rowBadBool.setConditionals(List.of(badBoolCond));
    badBool.setHandlers(List.of(rowBadBool));
    assertThrows(
        IllegalArgumentException.class, () -> adaptor.replaceApplicationFlow(null, badBool));

    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void getApplicationFlow_forbiddenWhenNotAdmin() {
    AtomicInteger loads = new AtomicInteger();
    SystemDefAdaptor denied =
        new SystemDefAdaptor(
            () -> {
              loads.incrementAndGet();
              return mock(PSContentEditorSystemDef.class);
            },
            () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.getApplicationFlow(null));
    assertEquals(403, ex.getResponse().getStatus());
    assertEquals(0, loads.get());
  }

  @Test
  void replaceApplicationFlow_persistsHrefAndReleasesLock() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of(flowHandler("relate", "../sys_action/checkoutedit.xml")));

    SystemDefApplicationFlow out = adaptor.replaceApplicationFlow(null, body);
    verify(designWs)
        .saveContentEditorSystemDef(eq(def), eq(true), eq("test-session"), eq("Admin"));
    assertEquals("../sys_action/checkoutedit.xml", out.getHandlers().get(0).getHref());
    assertEquals(
        "../sys_action/checkoutedit.xml",
        def.getApplicationFlow().getDefaultRedirect("relate").getHref());
  }

  @Test
  void replaceApplicationFlow_updatesMakeAbsLinkTextAndPreservesConverter() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithMakeAbsLinkFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of(flowHandler("relate", "../sys_cx/mainpage.html")));
    adaptor.replaceApplicationFlow(null, body);

    PSUrlRequest saved = def.getApplicationFlow().getDefaultRedirect("relate");
    assertNotNull(saved.getConverter());
    PSTextLiteral text = (PSTextLiteral) saved.getConverter().getParamValues()[0].getValue();
    assertEquals("../sys_cx/mainpage.html", text.getText());
  }

  @Test
  void replaceApplicationFlow_addsAndRemovesHandler() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow addBody = new SystemDefApplicationFlow();
    addBody.setHandlers(
        List.of(
            flowHandler("relate", "../sys_cx/mainpage.html"),
            flowHandler("qa4453", "../sys_action/checkoutedit.xml")));
    SystemDefApplicationFlow added = adaptor.replaceApplicationFlow(null, addBody);
    assertEquals(2, added.getHandlers().size());
    assertTrue(
        added.getHandlers().stream().anyMatch(h -> "qa4453".equals(h.getCommandHandler())));

    SystemDefApplicationFlow removeBody = new SystemDefApplicationFlow();
    removeBody.setHandlers(List.of(flowHandler("relate", "../sys_cx/mainpage.html")));
    SystemDefApplicationFlow removed = adaptor.replaceApplicationFlow(null, removeBody);
    assertEquals(1, removed.getHandlers().size());
    assertEquals("relate", removed.getHandlers().get(0).getCommandHandler());
    assertNull(def.getApplicationFlow().getDefaultRedirect("qa4453"));
  }

  @Test
  void replaceApplicationFlow_emptyKeepIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of());
    IllegalArgumentException empty =
        assertThrows(
            IllegalArgumentException.class, () -> adaptor.replaceApplicationFlow(null, body));
    assertTrue(empty.getMessage().contains("At least one"));
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
    verify(designWs, never()).saveContentEditorSystemDef(any(), anyBoolean(), any(), any());
  }

  @Test
  void replaceApplicationFlow_invalidHrefIs400() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSContentEditorSystemDef def = defWithApplicationFlow();
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin")).thenReturn(def);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);

    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of(flowHandler("relate", "https://evil.example/x.html")));
    assertThrows(IllegalArgumentException.class, () -> adaptor.replaceApplicationFlow(null, body));
    verify(designWs, never()).loadContentEditorSystemDef(anyBoolean(), anyBoolean(), any(), any());
  }

  @Test
  void replaceApplicationFlow_forbiddenWhenNotAdmin() {
    SystemDefAdaptor denied = new SystemDefAdaptor(() -> defWithApplicationFlow(), () -> false);
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of(flowHandler("relate", "../sys_cx/mainpage.html")));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> denied.replaceApplicationFlow(null, body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void replaceApplicationFlow_lockConflictIs409() throws Exception {
    IPSContentDesignWs designWs = mock(IPSContentDesignWs.class);
    PSLockErrorException lockErr =
        new PSLockErrorException(1, "locked", "stack", "other", 1000L);
    when(designWs.loadContentEditorSystemDef(true, true, "test-session", "Admin"))
        .thenThrow(lockErr);
    SystemDefAdaptor adaptor = new SystemDefAdaptor(designWs, () -> true);
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of(flowHandler("relate", "../sys_cx/mainpage.html")));
    SystemDefDesignLockException ex =
        assertThrows(
            SystemDefDesignLockException.class,
            () -> adaptor.replaceApplicationFlow(null, body));
    assertTrue(ex.getMessage().contains("locked by other"));
  }

  @Test
  void requireSafeApplicationFlowHref_acceptsWorkbenchDefaults() {
    assertEquals(
        "../sys_cx/mainpage.html",
        SystemDefAdaptor.requireSafeApplicationFlowHref("../sys_cx/mainpage.html"));
    assertEquals(
        "../sys_action/checkoutedit.xml",
        SystemDefAdaptor.requireSafeApplicationFlowHref("../sys_action/checkoutedit.xml"));
    assertEquals("", SystemDefAdaptor.requireSafeApplicationFlowHref("  "));
  }

  @Test
  void requireSafeApplicationFlowHref_rejectsTraversalAndSchemes() {
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeApplicationFlowHref("../sys_cx/../secret.html"));
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeApplicationFlowHref("http://example/x.html"));
    assertThrows(
        IllegalArgumentException.class,
        () ->
            SystemDefAdaptor.requireSafeApplicationFlowHref(
                "file:../sys_resources/stylesheets/activeEdit.xsl"));
    assertThrows(
        IllegalArgumentException.class,
        () -> SystemDefAdaptor.requireSafeApplicationFlowHref("../sys_cx\\mainpage.html"));
  }

  private static SystemDefCondition condition(
      String variable, String operator, String value, String bool) {
    SystemDefCondition clause = new SystemDefCondition();
    clause.setVariable(variable);
    clause.setOperator(operator);
    clause.setValue(value);
    clause.setBooleanOperator(bool);
    return clause;
  }

  private static PSConditional psClause(
      String variable, String operator, String value, String bool) {
    return new PSConditional(
        new PSSingleHtmlParameter(variable),
        operator,
        value != null ? new PSTextLiteral(value) : null,
        bool);
  }

  private static PSCollection<PSRule> psRules(PSConditional... clauses) {
    PSCollection<PSConditional> conds = new PSCollection<>(PSConditional.class);
    for (PSConditional clause : clauses) {
      conds.add(clause);
    }
    PSCollection<PSRule> rules = new PSCollection<>(PSRule.class);
    rules.add(new PSRule(conds));
    return rules;
  }

  private static PSConditionalStylesheet conditionalStylesheet(
      String href, PSConditional... clauses) {
    return new PSConditionalStylesheet(
        new PSUrlRequest(null, href, new PSCollection(PSParam.class)), psRules(clauses));
  }

  private static PSConditionalRequest conditionalRedirect(
      String href, PSConditional... clauses) {
    return new PSConditionalRequest(
        new PSUrlRequest(null, href, new PSCollection(PSParam.class)), psRules(clauses));
  }

  private static PSContentEditorSystemDef defWithConditionalStylesheets() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    PSUrlRequest request =
        new PSUrlRequest(
            null,
            "file:../sys_resources/stylesheets/activeEdit.xsl",
            new PSCollection(PSParam.class));
    PSCommandHandlerStylesheets sheets =
        new PSCommandHandlerStylesheets("preview", new PSStylesheet(request));
    PSCollection<PSConditionalStylesheet> conditionals =
        new PSCollection<>(PSConditionalStylesheet.class);
    conditionals.add(
        conditionalStylesheet(
            "file:../sys_resources/stylesheets/revisionEdit.xsl",
            psClause("sys_view", "=", "sys_All", "OR"),
            psClause("sys_view", "=", "sys_ItemMeta", "AND")));
    conditionals.add(
        conditionalStylesheet(
            "file:../sys_resources/stylesheets/auditTrail.xsl",
            psClause("sys_userview", "=", "sys_Revisions", "AND")));
    sheets.addConditionalStylesheets("preview", conditionals);
    when(def.getStyleSheetSet()).thenReturn(sheets);
    return def;
  }

  private static PSContentEditorSystemDef defWithConditionalApplicationFlow() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    PSApplicationFlow flow =
        new PSApplicationFlow(
            "relate",
            new PSUrlRequest(
                null, "../sys_cx/mainpage.html", new PSCollection(PSParam.class)));
    PSCollection<PSConditionalRequest> conditionals =
        new PSCollection<>(PSConditionalRequest.class);
    conditionals.add(
        conditionalRedirect(
            "../sys_action/checkoutedit.xml",
            psClause("sys_relationshiptype", "=", "NewCopy", "OR"),
            psClause("sys_relationshiptype", "=", "PromotableVersion", "AND")));
    conditionals.add(
        conditionalRedirect(
            "../sys_action/checkoutedit.xml",
            psClause("sys_view", "=", "sys_All", "AND")));
    flow.addConditionalRedirects("relate", conditionals);
    when(def.getApplicationFlow()).thenReturn(flow);
    return def;
  }

  private static SystemDefCommandHandlerStylesheet handler(String name, String href) {
    SystemDefCommandHandlerStylesheet row = new SystemDefCommandHandlerStylesheet();
    row.setCommandHandler(name);
    row.setHref(href);
    return row;
  }

  private static SystemDefCommandHandlerRedirect flowHandler(String name, String href) {
    SystemDefCommandHandlerRedirect row = new SystemDefCommandHandlerRedirect();
    row.setCommandHandler(name);
    row.setHref(href);
    return row;
  }

  private static PSContentEditorSystemDef defWithApplicationFlow() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    PSUrlRequest request =
        new PSUrlRequest(null, "../sys_cx/mainpage.html", new PSCollection(PSParam.class));
    when(def.getApplicationFlow()).thenReturn(new PSApplicationFlow("relate", request));
    return def;
  }

  private static PSContentEditorSystemDef defWithMakeAbsLinkFlow() {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    PSExtensionCall call =
        new PSExtensionCall(
            new PSExtensionRef("Java/global/percussion/generic/sys_MakeAbsLink"),
            new PSExtensionParamValue[] {
              new PSExtensionParamValue(new PSTextLiteral("../sys_action/checkoutedit.xml"))
            });
    PSUrlRequest request = new PSUrlRequest(null, call);
    when(def.getApplicationFlow()).thenReturn(new PSApplicationFlow("relate", request));
    return def;
  }

  private static PSContentEditorSystemDef defWithControlAndChoices(String fieldName) {
    PSContentEditorSystemDef def = newSystemDefWithEmptyFields();
    SystemDefFieldSummary existing = new SystemDefFieldSummary();
    existing.setName(fieldName);
    SystemDefAdaptor.addPersistableField(def, existing);
    PSDisplayMapping mapping = def.getUIDefinition().getMapping(fieldName);
    PSCollection params = new PSCollection(PSParam.class);
    params.add(new PSParam("height", new PSTextLiteral("200")));
    mapping.getUISet().getControl().setParameters(params);
    PSCollection local = new PSCollection(PSEntry.class);
    local.add(new PSEntry("open", new PSDisplayText("Open")));
    mapping.getUISet().setChoices(new PSChoices(local));
    return def;
  }
}
