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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSItemDefinition;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.design.objectstore.PSBackEndTable;
import com.percussion.design.objectstore.PSContentEditor;
import com.percussion.design.objectstore.PSContentEditorMapper;
import com.percussion.design.objectstore.PSContentEditorPipe;
import com.percussion.design.objectstore.PSControlRef;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSUIDefinition;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.contenttypes.ContentTypeField;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.catalog.data.PSObjectSummary;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * CD-05 full Workbench field properties round-trip through {@link ContentTypeAdaptor#getContentType}
 * and {@link ContentTypeAdaptor#updateContentType}.
 */
@Tag("UnitTest")
class ContentTypeAdaptorFieldPropertiesTest {

  private IPSContentDesignWs designWs;
  private IPSSystemDesignWs systemDesign;
  private PSItemDefManager itemDefManager;
  private ContentTypeAdaptor adaptor;
  private IPSGuid guid;

  @BeforeEach
  void setUp() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "Admin");
    designWs = mock(IPSContentDesignWs.class);
    systemDesign = mock(IPSSystemDesignWs.class);
    itemDefManager = mock(PSItemDefManager.class);
    adaptor = new ContentTypeAdaptor(designWs, itemDefManager, systemDesign, () -> true);
    guid = new PSGuid(PSTypeEnum.NODEDEF, 311L);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfoBase.resetRequestInfo();
  }

  private PSItemDefinition buildDefWithLocalField(String fieldName) throws Exception {
    PSFieldSet fs = new PSFieldSet("CT_PAGE");
    PSBackEndTable table = new PSBackEndTable("CT_PAGE");
    PSField field = new PSField(fieldName, new com.percussion.design.objectstore.PSBackEndColumn(table, fieldName));
    field.setType(PSField.TYPE_LOCAL);
    field.setDataType(PSField.DT_TEXT);
    fs.add(field);

    PSDisplayMapper mapper = new PSDisplayMapper("CT_PAGE");
    PSDisplayMapping mapping = new PSDisplayMapping(fieldName, new PSUISet());
    mapping.getUISet().setLabel(new PSDisplayText(fieldName + ":"));
    mapping.getUISet().setControl(new PSControlRef("sys_EditBox"));
    mapper.add(mapping);

    PSUIDefinition uiDef = new PSUIDefinition(mapper);
    PSContentEditorMapper ceMapper = mock(PSContentEditorMapper.class);
    when(ceMapper.getUIDefinition()).thenReturn(uiDef);
    when(ceMapper.getFieldSet()).thenReturn(fs);
    PSContentEditorPipe pipe = mock(PSContentEditorPipe.class);
    when(pipe.getMapper()).thenReturn(ceMapper);
    PSContentEditor editor = mock(PSContentEditor.class);
    when(editor.getPipe()).thenReturn(pipe);
    when(editor.getWorkflowId()).thenReturn(-1);

    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getTypeId()).thenReturn(311);
    when(def.getName()).thenReturn("percPage");
    when(def.getLabel()).thenReturn("Page");
    when(def.getFieldSet()).thenReturn(fs);
    when(def.getComplexChildren()).thenReturn(List.of());
    when(def.getContentEditor()).thenReturn(editor);
    return def;
  }

  @Test
  void cd05FieldProperties_roundTripUpdateAndGet() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    ((PSField) def.getFieldSet().get("summary")).setDataFormat("255");
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq("percPage"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);

    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setStorageSize("255");
    patch.setDefaultValue("Default summary");
    patch.setMimeTypeMode("fromSelection");
    patch.setMimeTypeValue("text/plain");
    patch.setMnemonic("M");
    patch.setErrorLabel("Summary must not be empty");
    patch.setShowInSummary(true);
    patch.setShowInPreview(false);
    patch.setShowClearBinary(true);
    patch.setIncludeInMultiFieldQuery(true);

    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    ContentTypeDetail updated = adaptor.updateContentType(null, "311", body);

    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
    ContentTypeField out =
        updated.getFields().stream()
            .filter(f -> "summary".equals(f.getName()))
            .findFirst()
            .orElseThrow();
    assertEquals("255", out.getStorageSize());
    assertEquals("Default summary", out.getDefaultValue());
    assertEquals("fromSelection", out.getMimeTypeMode());
    assertEquals("text/plain", out.getMimeTypeValue());
    assertEquals("M", out.getMnemonic());
    assertEquals("Summary must not be empty", out.getErrorLabel());
    assertTrue(out.getShowInSummary());
    assertFalse(out.getShowInPreview());
    assertTrue(out.getShowClearBinary());
    assertTrue(out.getIncludeInMultiFieldQuery());
  }

  @Test
  void cd05FtsFlags_roundTripUpdateAndGet() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq("percPage"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);

    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setEnableTransformation(true);
    patch.setTokenizeSearchContent(true);
    patch.setUserCustomizable(false);
    // Explicit visible flag applies after enable-transformation (whose setter also marks the
    // field visible), so the stored value is false here.
    patch.setVisibleToGlobalQuery(false);
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    ContentTypeDetail updated = adaptor.updateContentType(null, "311", body);

    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
    ContentTypeField out =
        updated.getFields().stream()
            .filter(f -> "summary".equals(f.getName()))
            .findFirst()
            .orElseThrow();
    assertTrue(out.getEnableTransformation());
    assertTrue(out.getTokenizeSearchContent());
    assertFalse(out.getUserCustomizable());
    assertFalse(out.getVisibleToGlobalQuery());
    assertFalse(out.getIncludeInMultiFieldQuery());
  }

  @Test
  void cd05FtsFlags_omittedFlagsPreserveStoredValues() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    PSField field = (PSField) def.getFieldSet().get("summary");
    // PSField.getSearchProperties() returns a clone; set it back to persist the presets.
    com.percussion.design.objectstore.PSSearchProperties preset = field.getSearchProperties();
    preset.setEnableTransformation(true);
    preset.setTokenizeSearchContent(true);
    preset.setUserCustomizable(false);
    preset.setVisibleToGlobalQuery(false);
    field.setSearchProperties(preset);
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);

    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setTokenizeSearchContent(false);
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    ContentTypeDetail updated = adaptor.updateContentType(null, "311", body);
    ContentTypeField out = updated.getFields().get(0);
    assertTrue(out.getEnableTransformation());
    assertFalse(out.getTokenizeSearchContent());
    assertFalse(out.getUserCustomizable());
    assertFalse(out.getVisibleToGlobalQuery());
  }

  @Test
  void cd05FtsFlags_enableTransformationLocked_throws400() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    PSField field = (PSField) def.getFieldSet().get("summary");
    // The lock setter is package-private in the objectstore package and setSearchProperties
    // preserves the field's existing lock state, so lock the field's own props reflectively
    // (the binary-column fixup path would do the same in production).
    var propsField = PSField.class.getDeclaredField("m_searchProps");
    propsField.setAccessible(true);
    Object ownProps = propsField.get(field);
    var lockSetter =
        ownProps.getClass().getDeclaredMethod("setEnableTransformationLocked", boolean.class);
    lockSetter.setAccessible(true);
    lockSetter.invoke(ownProps, true);
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);

    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setEnableTransformation(true);
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> adaptor.updateContentType(null, "311", body));
    assertTrue(ex.getMessage().contains("enableTransformation is locked"));
    verify(designWs, never()).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
  }

  @Test
  void cd05FtsFlags_localFieldCreate_appliesBodyFlags() {
    PSBackEndTable table = new PSBackEndTable("CT_PAGE");
    ContentTypeField body = new ContentTypeField();
    body.setEnableTransformation(true);
    body.setTokenizeSearchContent(true);
    body.setUserCustomizable(false);
    // Explicit visible flag applies after enable-transformation (same ordering as PUT detail).
    body.setVisibleToGlobalQuery(false);

    PSField field = ContentTypeAdaptor.newPersistableLocalField(table, "summary", body);

    com.percussion.design.objectstore.PSSearchProperties props = field.getSearchProperties();
    assertTrue(props.isEnableTransformation());
    assertTrue(props.isTokenizeSearchContent());
    assertFalse(props.isUserCustomizable());
    assertFalse(props.isVisibleToGlobalQuery());
  }

  @Test
  void cd05FtsFlags_localFieldCreate_omittedFlagsKeepDefaults() {
    PSBackEndTable table = new PSBackEndTable("CT_PAGE");

    PSField field = ContentTypeAdaptor.newPersistableLocalField(table, "summary", null);

    com.percussion.design.objectstore.PSSearchProperties props = field.getSearchProperties();
    assertTrue(props.isUserSearchable());
    assertTrue(props.isVisibleToGlobalQuery());
    assertFalse(props.isEnableTransformation());
    assertFalse(props.isTokenizeSearchContent());
    assertTrue(props.isUserCustomizable());
  }

  @Test
  void cd05FieldProperties_mnemonicOverOneChar_throws400() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setMnemonic("AB");
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    assertThrows(IllegalArgumentException.class, () -> adaptor.updateContentType(null, "311", body));
  }

  @Test
  void cd05FieldProperties_mimeTypeModeDefaultClearsValue() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    PSField field = (PSField) def.getFieldSet().get("summary");
    field.setMimeType(PSField.PSMimeTypeModeEnum.FROM_SELECTION, "text/html");

    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setMimeTypeMode("default");
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    ContentTypeDetail updated = adaptor.updateContentType(null, "311", body);
    ContentTypeField out = updated.getFields().get(0);
    assertEquals("default", out.getMimeTypeMode());
    assertNull(out.getMimeTypeValue());
  }

  @Test
  void cd05FieldProperties_storageSizeChangeRejected() throws Exception {
    PSItemDefinition def = buildDefWithLocalField("summary");
    ((PSField) def.getFieldSet().get("summary")).setDataFormat("255");
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY))).thenReturn(def);
    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(def));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setStorageSize("512");
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    assertThrows(IllegalArgumentException.class, () -> adaptor.updateContentType(null, "311", body));
  }

  @Test
  void cd05FieldProperties_includeInMultiFieldQueryOnRuntimeSystemField_materializesAndSaves()
      throws Exception {
    PSItemDefinition lockedDef = buildDefWithLocalField("summary");
    PSItemDefinition cachedDef = buildDefWithLocalField("summary");
    PSField sysTitle =
        new PSField(
            "sys_title",
            new com.percussion.design.objectstore.PSBackEndColumn(
                new PSBackEndTable("CONTENTSTATUS"), "TITLE"));
    sysTitle.setType(PSField.TYPE_SYSTEM);
    sysTitle.setDataType(PSField.DT_TEXT);
    cachedDef.getFieldSet().add(sysTitle);

    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(cachedDef);
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(cachedDef);
    when(itemDefManager.getItemDef(eq("percPage"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(cachedDef);

    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(cachedDef));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(lockedDef));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("sys_title");
    patch.setIncludeInMultiFieldQuery(true);
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    ContentTypeDetail updated = adaptor.updateContentType(null, "311", body);

    verify(designWs).saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
    PSField materialized = ContentTypeAdaptor.findField(lockedDef, "sys_title");
    assertEquals(PSField.TYPE_SYSTEM, materialized.getType());
    assertTrue(materialized.getSearchProperties().isVisibleToGlobalQuery());
    ContentTypeField out =
        updated.getFields().stream()
            .filter(f -> "sys_title".equals(f.getName()))
            .findFirst()
            .orElseThrow();
    assertTrue(out.getIncludeInMultiFieldQuery());
  }

  @Test
  void cd05FieldProperties_localOnlyPropertyOnRuntimeSystemField_throws400() throws Exception {
    PSItemDefinition lockedDef = buildDefWithLocalField("summary");
    PSItemDefinition cachedDef = buildDefWithLocalField("summary");
    PSField sysTitle =
        new PSField(
            "sys_title",
            new com.percussion.design.objectstore.PSBackEndColumn(
                new PSBackEndTable("CONTENTSTATUS"), "TITLE"));
    sysTitle.setType(PSField.TYPE_SYSTEM);
    sysTitle.setDataType(PSField.DT_TEXT);
    cachedDef.getFieldSet().add(sysTitle);

    when(itemDefManager.getItemDef(eq("311"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(cachedDef);
    when(itemDefManager.getItemDef(eq(311L), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(cachedDef);
    when(itemDefManager.getItemDef(eq("percPage"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(cachedDef);

    PSObjectSummary lockedBySelf = new PSObjectSummary(guid, "percPage");
    lockedBySelf.setLockedInfo("test-session", "Admin", 30);
    when(systemDesign.isLocked(anyList(), eq("Admin"))).thenReturn(List.of(lockedBySelf));
    when(designWs.loadContentTypes(anyList(), eq(false), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(cachedDef));
    when(designWs.loadContentTypes(anyList(), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(lockedDef));

    ContentTypeField patch = new ContentTypeField();
    patch.setName("sys_title");
    patch.setShowInSummary(true);
    ContentTypeDetail body = new ContentTypeDetail();
    body.setFields(List.of(patch));

    assertThrows(IllegalArgumentException.class, () -> adaptor.updateContentType(null, "311", body));
    verify(designWs, never())
        .saveContentTypes(anyList(), eq(false), eq("test-session"), eq("Admin"));
  }

  // Characterization tests for the #8566 extraction of applyLocalFieldWorkbenchProperties:
  // pin the pre-refactor ordering (no-edit no-op, local-only guard, storage-size guard before
  // any value is applied) and the value setters.

  @Test
  void applyLocalFieldWorkbenchProperties_noLocalEdit_noOpForNonLocalField() {
    PSField field = fieldOfType(PSField.TYPE_SYSTEM, "sys_title");
    field.setShowInSummary(true);
    ContentTypeField patch = new ContentTypeField();
    patch.setName("sys_title");

    ContentTypeAdaptor.applyLocalFieldWorkbenchProperties(
        mock(PSItemDefinition.class), field, patch);

    assertTrue(field.isShowInSummary());
  }

  @Test
  void applyLocalFieldWorkbenchProperties_localOnlyFlagOnNonLocalField_throwsAndDoesNotApply() {
    PSField field = fieldOfType(PSField.TYPE_SYSTEM, "sys_title");
    ContentTypeField patch = new ContentTypeField();
    patch.setName("sys_title");
    patch.setShowClearBinary(true);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ContentTypeAdaptor.applyLocalFieldWorkbenchProperties(
                    mock(PSItemDefinition.class), field, patch));

    assertTrue(ex.getMessage().contains("writable only for local fields"), ex.getMessage());
    assertNull(field.getClearBinaryParam());
  }

  @Test
  void applyLocalFieldWorkbenchProperties_storageSizeChange_throwsBeforeApplyingOtherValues() {
    PSField field = fieldOfType(PSField.TYPE_LOCAL, "summary");
    field.setDataFormat("255");
    field.setShowInSummary(false);
    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setStorageSize("512");
    patch.setDefaultValue("must not be applied");
    patch.setShowInSummary(true);

    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () ->
                ContentTypeAdaptor.applyLocalFieldWorkbenchProperties(
                    mock(PSItemDefinition.class), field, patch));

    assertTrue(ex.getMessage().contains("storageSize cannot be modified"), ex.getMessage());
    assertNull(field.getDefault());
    assertFalse(field.isShowInSummary());
  }

  @Test
  void applyLocalFieldWorkbenchProperties_matchingStorageSizeAppliesValuesAndEmptyDefaultClears() {
    PSField field = fieldOfType(PSField.TYPE_LOCAL, "summary");
    field.setDataFormat("255");
    field.setDefault(
        new com.percussion.design.objectstore.PSTextLiteral("previous default"));
    ContentTypeField patch = new ContentTypeField();
    patch.setName("summary");
    patch.setStorageSize(" 255 ");
    patch.setDefaultValue("");
    patch.setShowInSummary(true);
    patch.setShowInPreview(true);
    patch.setShowClearBinary(true);

    ContentTypeAdaptor.applyLocalFieldWorkbenchProperties(
        mock(PSItemDefinition.class), field, patch);

    assertNull(field.getDefault());
    assertTrue(field.isShowInSummary());
    assertTrue(field.isShowInPreview());
    assertNotNull(field.getClearBinaryParam());
  }

  private PSField fieldOfType(int type, String name) {
    PSBackEndTable table = new PSBackEndTable("CT_PAGE");
    PSField field =
        new PSField(
            type,
            name,
            new com.percussion.design.objectstore.PSBackEndColumn(table, name));
    field.setDataType(PSField.DT_TEXT);
    return field;
  }
}
