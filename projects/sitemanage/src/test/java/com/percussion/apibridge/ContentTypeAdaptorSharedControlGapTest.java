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
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSItemDefinition;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.design.objectstore.PSContentEditor;
import com.percussion.design.objectstore.PSContentEditorMapper;
import com.percussion.design.objectstore.PSContentEditorPipe;
import com.percussion.design.objectstore.PSContentEditorSharedDef;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSField;
import com.percussion.design.objectstore.PSFieldSet;
import com.percussion.design.objectstore.PSControlRef;
import com.percussion.design.objectstore.PSSharedFieldGroup;
import com.percussion.design.objectstore.PSUIDefinition;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.util.PSCollection;
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.contenttypes.ContentTypeField;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * GET content-type detail resolves shared/system field controls from their owning definitions
 * (#7873).
 *
 * <p>The parent display mapper often carries shared/system rows with an access-key-only {@code
 * PSUISet} (FastForward {@code body}/{@code callout} carry no control or label there; the {@code
 * sys_default_richtext_editor} control and {@code Callout:} label live in the shared-group
 * mapper). Without the gap-fill, GET detail reports a null control and a raw field-name label, so
 * the React editor classifies rich-text shared fields as plain single-line text.
 */
@Tag("UnitTest")
class ContentTypeAdaptorSharedControlGapTest {

  private IPSContentDesignWs designWs;
  private IPSSystemDesignWs systemDesign;
  private PSItemDefManager itemDefManager;
  private ContentTypeAdaptor adaptor;

  @BeforeEach
  void setUp() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_JSESSIONID, "test-session");
    PSRequestInfoBase.setRequestInfo(PSRequestInfoBase.KEY_USER, "Admin");
    designWs = mock(IPSContentDesignWs.class);
    systemDesign = mock(IPSSystemDesignWs.class);
    itemDefManager = mock(PSItemDefManager.class);
    adaptor = new ContentTypeAdaptor(designWs, itemDefManager, systemDesign, () -> true);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void detail_fillsSharedRichTextControlAndLabelFromSharedGroup() throws Exception {
    // Parent mapper entry mirrors psx_cerffGeneric: access-key-only UI set, no control/label.
    PSFieldSet parent = new PSFieldSet("rffGeneric");
    parent.add(new PSField(PSField.TYPE_SHARED, "callout", null));
    PSDisplayMapper parentMapper = new PSDisplayMapper("rffGeneric");
    parentMapper.add(new PSDisplayMapping("callout", new PSUISet()));

    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getName()).thenReturn("rffGeneric");
    when(def.getLabel()).thenReturn("Generic");
    when(def.getDescription()).thenReturn("Generic page");
    when(def.isEnabled()).thenReturn(true);
    when(def.isHidden()).thenReturn(false);
    when(def.getAppName()).thenReturn("rx_cerffGeneric");
    when(def.getEditorUrl()).thenReturn("/Rhythmyx/rx_cerffGeneric/rffGeneric.html");
    when(def.getTypeId()).thenReturn(515);
    when(def.getFieldSet()).thenReturn(parent);
    when(def.getComplexChildren()).thenReturn(List.of());
    when(def.getDisplayMapper("rffGeneric")).thenReturn(parentMapper);
    PSContentEditor rffEditor = editorWithMapper(parentMapper, List.of("shared"));
    when(def.getContentEditor()).thenReturn(rffEditor);
    when(itemDefManager.getItemDef(eq("rffGeneric"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(def);
    when(designWs.loadContentEditorSharedDef(anyBoolean(), anyBoolean(), anyString(), anyString()))
        .thenReturn(sharedDefWithCallout());

    ContentTypeDetail detail = adaptor.getContentType(null, "rffGeneric");

    assertNotNull(detail);
    ContentTypeField callout = byName(detail.getFields(), "callout");
    assertNotNull(callout, "shared callout row must be listed");
    assertEquals("sys_default_richtext_editor", callout.getControl());
    assertEquals("Callout:", callout.getLabel());
  }

  @Test
  void detail_prefersIncludedGroupWhenExcludedGroupDefinesSameField() throws Exception {
    PSFieldSet parent = new PSFieldSet("rffGeneric");
    parent.add(new PSField(PSField.TYPE_SHARED, "callout", null));
    PSDisplayMapper parentMapper = new PSDisplayMapper("rffGeneric");
    parentMapper.add(new PSDisplayMapping("callout", new PSUISet()));

    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getName()).thenReturn("rffGeneric");
    when(def.getLabel()).thenReturn("Generic");
    when(def.getDescription()).thenReturn("Generic page");
    when(def.isEnabled()).thenReturn(true);
    when(def.isHidden()).thenReturn(false);
    when(def.getAppName()).thenReturn("rx_cerffGeneric");
    when(def.getEditorUrl()).thenReturn("/Rhythmyx/rx_cerffGeneric/rffGeneric.html");
    when(def.getTypeId()).thenReturn(515);
    when(def.getFieldSet()).thenReturn(parent);
    when(def.getComplexChildren()).thenReturn(List.of());
    when(def.getDisplayMapper("rffGeneric")).thenReturn(parentMapper);
    PSContentEditor rffEditor = editorWithMapper(parentMapper, List.of("shared"));
    when(def.getContentEditor()).thenReturn(rffEditor);
    when(itemDefManager.getItemDef(eq("rffGeneric"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(def);
    // "other" sorts first and defines the same field, but the type only
    // includes "shared": the excluded group's textarea must never win.
    PSSharedFieldGroup other = calloutGroup("other", "sys_TextArea", "Callout other:");
    PSSharedFieldGroup shared = calloutGroup("shared", "sys_default_richtext_editor", "Callout:");
    when(designWs.loadContentEditorSharedDef(anyBoolean(), anyBoolean(), anyString(), anyString()))
        .thenReturn(sharedDefWithGroups(other, shared));

    ContentTypeDetail detail = adaptor.getContentType(null, "rffGeneric");

    assertNotNull(detail);
    ContentTypeField callout = byName(detail.getFields(), "callout");
    assertNotNull(callout, "shared callout row must be listed");
    assertEquals("sys_default_richtext_editor", callout.getControl());
    assertEquals("Callout:", callout.getLabel());
  }

  @Test
  void detail_leavesLocalRowsUntouchedWithoutLoadingSharedDef() throws Exception {
    PSFieldSet parent = new PSFieldSet("percPage");
    parent.add(new PSField(PSField.TYPE_LOCAL, "displaytitle", null));
    PSDisplayMapper parentMapper = new PSDisplayMapper("percPage");
    PSUISet ui = new PSUISet();
    ui.setLabel(new PSDisplayText("Title:"));
    ui.setControl(new PSControlRef("sys_EditBox"));
    parentMapper.add(new PSDisplayMapping("displaytitle", ui));

    PSItemDefinition def = mock(PSItemDefinition.class);
    when(def.getName()).thenReturn("percPage");
    when(def.getLabel()).thenReturn("Page");
    when(def.getDescription()).thenReturn("");
    when(def.isEnabled()).thenReturn(true);
    when(def.isHidden()).thenReturn(false);
    when(def.getAppName()).thenReturn("rx_cePage");
    when(def.getEditorUrl()).thenReturn("/Rhythmyx/rx_cePage/percPage.html");
    when(def.getTypeId()).thenReturn(311);
    when(def.getFieldSet()).thenReturn(parent);
    when(def.getComplexChildren()).thenReturn(List.of());
    when(def.getDisplayMapper("percPage")).thenReturn(parentMapper);
    PSContentEditor pageEditor = editorWithMapper(parentMapper, List.of());
    when(def.getContentEditor()).thenReturn(pageEditor);
    when(itemDefManager.getItemDef(eq("percPage"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(def);

    ContentTypeDetail detail = adaptor.getContentType(null, "percPage");

    assertNotNull(detail);
    ContentTypeField title = byName(detail.getFields(), "displaytitle");
    assertNotNull(title);
    assertEquals("sys_EditBox", title.getControl());
    assertEquals("Title:", title.getLabel());
    verify(designWs, never())
        .loadContentEditorSharedDef(anyBoolean(), anyBoolean(), anyString(), anyString());
    verify(designWs, never())
        .loadContentEditorSystemDef(anyBoolean(), anyBoolean(), anyString(), anyString());
  }

  private static PSContentEditorSharedDef sharedDefWithCallout() {
    return sharedDefWithGroups(calloutGroup("shared", "sys_default_richtext_editor", "Callout:"));
  }

  private static PSSharedFieldGroup calloutGroup(String groupName, String control, String label) {
    PSUISet ui = new PSUISet();
    ui.setLabel(new PSDisplayText(label));
    ui.setControl(new PSControlRef(control));
    PSDisplayMapper mapper = new PSDisplayMapper(groupName);
    mapper.add(new PSDisplayMapping("callout", ui));
    PSFieldSet groupSet = new PSFieldSet(groupName);
    groupSet.add(new PSField(PSField.TYPE_SHARED, "callout", null));
    PSSharedFieldGroup group = new PSSharedFieldGroup(groupName, groupName + ".xml");
    group.setFieldSet(groupSet);
    group.setUIDefinition(new PSUIDefinition(mapper));
    return group;
  }

  private static PSContentEditorSharedDef sharedDefWithGroups(PSSharedFieldGroup... groups) {
    PSCollection<PSSharedFieldGroup> coll = new PSCollection<>(PSSharedFieldGroup.class);
    for (PSSharedFieldGroup group : groups) {
      coll.add(group);
    }
    return new PSContentEditorSharedDef(coll);
  }

  private static ContentTypeField byName(List<ContentTypeField> fields, String name) {
    return fields.stream().filter(f -> f != null && name.equals(f.getName())).findFirst()
        .orElse(null);
  }

  /** Pipe whose mapper serves the parent display mapper, mirroring a loaded content editor. */
  @SuppressWarnings({"unchecked", "rawtypes"})
  private static PSContentEditor editorWithMapper(
      PSDisplayMapper parentMapper, List<String> sharedIncludes) {
    PSContentEditorMapper mapper = mock(PSContentEditorMapper.class);
    when(mapper.getUIDefinition()).thenReturn(new PSUIDefinition(parentMapper));
    when(mapper.getSharedFieldIncludes()).thenReturn(((List) sharedIncludes).iterator());
    PSContentEditorPipe pipe = mock(PSContentEditorPipe.class);
    when(pipe.getMapper()).thenReturn(mapper);
    PSContentEditor editor = mock(PSContentEditor.class);
    when(editor.getPipe()).thenReturn(pipe);
    return editor;
  }
}
