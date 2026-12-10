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
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.contenttypes.ContentTypeField;
import com.percussion.util.PSCollection;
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
 * GET content-type detail must list shared fields nested in non-complex child sets (#7873
 * residual).
 *
 * <p>Real content types (e.g. FastForward {@code rffGeneric}) nest shared fields in a {@code
 * shared} simple-child set ({@code multiPropertySimpleChild}) instead of carrying them as direct
 * parent fields. The detail reader only enumerated direct parent fields plus complex children, so
 * {@code body}/{@code callout} were absent from the detail entirely and the React editor fell back
 * to plain single-line text inputs showing raw XHTML — even after the shared/system control
 * gap-fill landed, because there was no row to fill.
 */
@Tag("UnitTest")
class ContentTypeAdaptorNestedSharedSetTest {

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
  void detail_listsSharedFieldsNestedInSimpleChildSet() throws Exception {
    PSItemDefinition def = nestedSharedDef();
    when(itemDefManager.getItemDef(eq("rffGeneric"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(def);
    when(designWs.loadContentEditorSharedDef(anyBoolean(), anyBoolean(), anyString(), anyString()))
        .thenReturn(sharedDefWithCalloutAndBody());

    ContentTypeDetail detail = adaptor.getContentType(null, "rffGeneric");

    assertNotNull(detail);
    ContentTypeField body = byName(detail.getFields(), "body");
    assertNotNull(body, "shared body row nested in the shared set must be listed");
    assertEquals("sys_default_richtext_editor", body.getControl());
    assertEquals("Body:", body.getLabel());
    assertEquals("shared", body.getFieldSet());
    ContentTypeField callout = byName(detail.getFields(), "callout");
    assertNotNull(callout, "shared callout row nested in the shared set must be listed");
    assertEquals("sys_default_richtext_editor", callout.getControl());
    assertEquals("Callout:", callout.getLabel());
    assertEquals("shared", callout.getFieldSet());
    // Saved display (mapper) order round-trips: callout precedes body even
    // though the field set declares body first.
    assertEquals(
        List.of("displaytitle", "callout", "body"), fieldNamesInOrder(detail.getFields()));
    assertEquals(0, callout.getSequence());
    assertEquals(1, body.getSequence());
    // Direct parent rows keep flowing through untouched.
    ContentTypeField title = byName(detail.getFields(), "displaytitle");
    assertNotNull(title);
    assertEquals("sys_EditBox", title.getControl());
  }

  @Test
  void detail_doesNotDuplicateFieldListedDirectlyAndNested() throws Exception {
    PSItemDefinition def = nestedSharedDef();
    // Defensive: a field present both directly and nested must appear once (parent wins).
    ((PSFieldSet) def.getFieldSet()).add(new PSField(PSField.TYPE_LOCAL, "body", null));
    when(itemDefManager.getItemDef(eq("rffGeneric"), eq(PSItemDefManager.COMMUNITY_ANY)))
        .thenReturn(def);
    when(designWs.loadContentEditorSharedDef(anyBoolean(), anyBoolean(), anyString(), anyString()))
        .thenReturn(sharedDefWithCalloutAndBody());

    ContentTypeDetail detail = adaptor.getContentType(null, "rffGeneric");

    assertNotNull(detail);
    long count =
        detail.getFields().stream().filter(f -> f != null && "body".equals(f.getName())).count();
    assertEquals(1, count, "body must be listed exactly once");
  }

  @Test
  void put_orderForSimpleChildSetGroupReordersParentPlaceholders() {
    PSItemDefinition def = nestedSharedDef();

    assertEquals("shared", ContentTypeAdaptor.orderGroupKey(def, "shared", "body"));
    PSDisplayMapper parentMapper = ContentTypeAdaptor.displayMapperOfStatic(def);
    assertNotNull(parentMapper);
    assertEquals(
        parentMapper, ContentTypeAdaptor.mapperForOrderGroup(def, parentMapper, "shared"));

    ContentTypeField bodyFirst = new ContentTypeField();
    bodyFirst.setName("body");
    bodyFirst.setFieldSet("shared");
    bodyFirst.setSequence(0);
    ContentTypeField calloutSecond = new ContentTypeField();
    calloutSecond.setName("callout");
    calloutSecond.setFieldSet("shared");
    calloutSecond.setSequence(1);
    ContentTypeAdaptor.applyFieldOrder(def, List.of(bodyFirst, calloutSecond));

    assertEquals(
        List.of("displaytitle", "body", "callout"), topLevelFieldRefs(parentMapper));
  }

  @Test
  void put_orderForUnknownSetStillRejected() {
    PSItemDefinition def = nestedSharedDef();

    try {
      ContentTypeAdaptor.orderGroupKey(def, "nope", "body");
      throw new AssertionError("expected IllegalArgumentException for unknown set");
    } catch (IllegalArgumentException expected) {
      // Unknown child sets stay 400; only real nested simple sets fall back.
    }
  }

  private static List<String> topLevelFieldRefs(PSDisplayMapper mapper) {
    List<String> refs = new java.util.ArrayList<>();
    for (int i = 0; i < mapper.size(); i++) {
      Object entry = mapper.get(i);
      if (entry instanceof PSDisplayMapping mapping) {
        refs.add(mapping.getFieldRef());
      }
    }
    return refs;
  }

  /**
   * Mirrors {@code psx_cerffGeneric.xml}: shared fields live in a nested {@code shared}
   * simple-child set; the top-level mapper carries access-key-only placeholders.
   */
  private PSItemDefinition nestedSharedDef() {
    PSFieldSet sharedSet =
        new PSFieldSet(
            "shared",
            PSFieldSet.TYPE_MULTI_PROPERTY_SIMPLE_CHILD,
            new PSField(PSField.TYPE_SHARED, "body", null));
    sharedSet.add(new PSField(PSField.TYPE_SHARED, "callout", null));
    PSFieldSet parent = new PSFieldSet("rffGeneric");
    parent.add(new PSField(PSField.TYPE_LOCAL, "displaytitle", null));
    parent.add(sharedSet);

    PSDisplayMapper parentMapper = new PSDisplayMapper("rffGeneric");
    PSUISet titleUi = new PSUISet();
    titleUi.setLabel(new PSDisplayText("Title:"));
    titleUi.setControl(new PSControlRef("sys_EditBox"));
    parentMapper.add(new PSDisplayMapping("displaytitle", titleUi));
    // Mapper placeholder order (callout before body) differs from field-set
    // declaration order on purpose: GET must follow the mapper (saved display
    // order), not the field set.
    parentMapper.add(new PSDisplayMapping("callout", new PSUISet()));
    parentMapper.add(new PSDisplayMapping("body", new PSUISet()));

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
    PSContentEditor editor = editorWithMapper(parentMapper, List.of("shared"));
    when(def.getContentEditor()).thenReturn(editor);
    return def;
  }

  private static PSContentEditorSharedDef sharedDefWithCalloutAndBody() {
    PSCollection<PSSharedFieldGroup> coll = new PSCollection<>(PSSharedFieldGroup.class);
    coll.add(richTextGroup());
    return new PSContentEditorSharedDef(coll);
  }

  private static PSSharedFieldGroup richTextGroup() {
    PSDisplayMapper mapper = new PSDisplayMapper("shared");
    mapper.add(richTextMapping("body", "Body:"));
    mapper.add(richTextMapping("callout", "Callout:"));
    PSFieldSet groupSet =
        new PSFieldSet(
            "shared",
            PSFieldSet.TYPE_MULTI_PROPERTY_SIMPLE_CHILD,
            new PSField(PSField.TYPE_SHARED, "body", null));
    groupSet.add(new PSField(PSField.TYPE_SHARED, "callout", null));
    PSSharedFieldGroup group = new PSSharedFieldGroup("shared", "shared.xml");
    group.setFieldSet(groupSet);
    group.setUIDefinition(new PSUIDefinition(mapper));
    return group;
  }

  private static PSDisplayMapping richTextMapping(String fieldRef, String label) {
    PSUISet ui = new PSUISet();
    ui.setLabel(new PSDisplayText(label));
    ui.setControl(new PSControlRef("sys_default_richtext_editor"));
    return new PSDisplayMapping(fieldRef, ui);
  }

  private static ContentTypeField byName(List<ContentTypeField> fields, String name) {
    return fields.stream().filter(f -> f != null && name.equals(f.getName())).findFirst()
        .orElse(null);
  }

  private static List<String> fieldNamesInOrder(List<ContentTypeField> fields) {
    List<String> names = new java.util.ArrayList<>();
    for (ContentTypeField field : fields) {
      if (field != null && field.getName() != null) {
        names.add(field.getName());
      }
    }
    return names;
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
