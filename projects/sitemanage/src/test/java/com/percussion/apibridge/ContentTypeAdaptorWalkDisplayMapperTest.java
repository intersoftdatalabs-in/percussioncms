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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.design.objectstore.PSControlRef;
import com.percussion.design.objectstore.PSDisplayMapper;
import com.percussion.design.objectstore.PSDisplayMapping;
import com.percussion.design.objectstore.PSDisplayText;
import com.percussion.design.objectstore.PSParam;
import com.percussion.design.objectstore.PSTextLiteral;
import com.percussion.design.objectstore.PSUISet;
import com.percussion.rest.contenttypes.ContentTypeControlProperty;
import com.percussion.util.PSCollection;
import com.percussion.utils.request.PSRequestInfoBase;
import com.percussion.webservices.content.IPSContentDesignWs;
import com.percussion.webservices.system.IPSSystemDesignWs;
import java.lang.reflect.Method;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Direct coverage for the decomposed {@code walkDisplayMapper} helpers (issue #7885).
 *
 * <p>The walker feeds GET content-type detail with control names, labels, and control parameters
 * keyed by field ref; the decomposition must preserve its exact mapping behavior, including
 * recursion into nested mappers for rows with a blank field ref.
 */
@Tag("UnitTest")
class ContentTypeAdaptorWalkDisplayMapperTest {

  private ContentTypeAdaptor adaptor;

  @BeforeEach
  void setUp() {
    PSRequestInfoBase.initRequestInfo(new HashMap<>());
    adaptor =
        new ContentTypeAdaptor(
            mock(IPSContentDesignWs.class),
            mock(PSItemDefManager.class),
            mock(IPSSystemDesignWs.class),
            () -> true);
  }

  @AfterEach
  void tearDown() {
    PSRequestInfoBase.resetRequestInfo();
  }

  @Test
  void walk_mapsLabelAndControlForSimpleRow() throws Exception {
    PSUISet ui = new PSUISet();
    ui.setLabel(new PSDisplayText("Title:"));
    ui.setControl(new PSControlRef("sys_EditBox"));
    PSDisplayMapper mapper = new PSDisplayMapper("percPage");
    mapper.add(new PSDisplayMapping("displaytitle", ui));

    Map<String, String> map = new HashMap<>();
    Map<String, List<ContentTypeControlProperty>> props = new HashMap<>();
    walk(mapper, map, props);

    assertEquals("sys_EditBox", map.get("displaytitle"));
    assertEquals("Title:", map.get("displaytitle:label"));
    assertTrue(props.isEmpty(), "control without parameters records no properties");
  }

  @Test
  void walk_recursesIntoNestedMapper() throws Exception {
    PSUISet nestedUi = new PSUISet();
    nestedUi.setLabel(new PSDisplayText("Body:"));
    nestedUi.setControl(new PSControlRef("sys_default_richtext_editor"));
    PSDisplayMapper nested = new PSDisplayMapper("sharedGroup");
    nested.add(new PSDisplayMapping("body", nestedUi));

    PSUISet parentUi = new PSUISet();
    parentUi.setLabel(new PSDisplayText("Section:"));
    parentUi.setControl(new PSControlRef("sys_EditBox"));
    PSDisplayMapping parentRow = new PSDisplayMapping("section", parentUi);
    parentRow.setDisplayMapper(nested);
    PSDisplayMapper mapper = new PSDisplayMapper("rffGeneric");
    mapper.add(parentRow);

    Map<String, String> map = new HashMap<>();
    Map<String, List<ContentTypeControlProperty>> props = new HashMap<>();
    walk(mapper, map, props);

    assertEquals("sys_EditBox", map.get("section"));
    assertEquals("Section:", map.get("section:label"));
    assertEquals("sys_default_richtext_editor", map.get("body"));
    assertEquals("Body:", map.get("body:label"));
  }

  @Test
  void walk_skipsRowsWithoutControlOrLabel() throws Exception {
    PSDisplayMapper mapper = new PSDisplayMapper("rffGeneric");
    // Access-key-only UI set: no label, no control (e.g. shared rows in the parent mapper).
    mapper.add(new PSDisplayMapping("accessKeyOnly", new PSUISet()));
    PSUISet labelOnly = new PSUISet();
    labelOnly.setLabel(new PSDisplayText("Label only:"));
    mapper.add(new PSDisplayMapping("labelOnly", labelOnly));

    Map<String, String> map = new HashMap<>();
    Map<String, List<ContentTypeControlProperty>> props = new HashMap<>();
    walk(mapper, map, props);

    assertEquals(1, map.size());
    assertEquals("Label only:", map.get("labelOnly:label"));
    assertTrue(props.isEmpty());
  }

  @Test
  void walk_recordsControlParametersByField() throws Exception {
    PSControlRef control = new PSControlRef("sys_DropDownSingle");
    PSCollection params = new PSCollection(PSParam.class);
    params.add(new PSParam("height", new PSTextLiteral("200")));
    control.setParameters(params);
    PSUISet ui = new PSUISet();
    ui.setControl(control);
    PSDisplayMapper mapper = new PSDisplayMapper("percPage");
    mapper.add(new PSDisplayMapping("category", ui));

    Map<String, String> map = new HashMap<>();
    Map<String, List<ContentTypeControlProperty>> props = new HashMap<>();
    walk(mapper, map, props);

    assertEquals("sys_DropDownSingle", map.get("category"));
    assertEquals(1, props.get("category").size());
    assertEquals("height", props.get("category").get(0).getName());
    assertEquals("200", props.get("category").get(0).getValue());
  }

  @Test
  void walk_nullMapperIsNoOp() throws Exception {
    Map<String, String> map = new HashMap<>();
    Map<String, List<ContentTypeControlProperty>> props = new HashMap<>();
    walk(null, map, props);

    assertTrue(map.isEmpty());
    assertTrue(props.isEmpty());
  }

  private void walk(
      PSDisplayMapper mapper,
      Map<String, String> map,
      Map<String, List<ContentTypeControlProperty>> props)
      throws Exception {
    Method m =
        ContentTypeAdaptor.class.getDeclaredMethod(
            "walkDisplayMapper", PSDisplayMapper.class, Map.class, Map.class);
    m.setAccessible(true);
    m.invoke(adaptor, mapper, map, props);
  }
}
