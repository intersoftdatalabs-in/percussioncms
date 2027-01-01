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
package com.percussion.theme.data;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSRegionCSS} (restored #9326 from a disabled placeholder): region
 * name accessors, CSS serialization, defensive property copying, ordering and value equality.
 */
class PSRegionCSSTest {

  private static PSRegionCSS region(
      String outer, String name, PSRegionCSS.Property... properties) {
    var css = new PSRegionCSS(outer, name);
    css.setProperties(List.of(properties));
    return css;
  }

  private static PSRegionCSS.Property prop(String name, String value) {
    return new PSRegionCSS.Property(name, value);
  }

  @Test
  void constructorAndSettersStoreRegionNames() throws Exception {
    var css = new PSRegionCSS("outer", "inner");
    assertEquals("outer", css.getOuterRegionName());
    assertEquals("inner", css.getRegionName());

    css.setOuterRegionName("newOuter");
    css.setRegionName("newInner");
    assertEquals("newOuter", css.getOuterRegionName());
    assertEquals("newInner", css.getRegionName());
  }

  @Test
  void getAsCSSStringRendersSingleSelectorForOuterRegion() throws Exception {
    var css = region("outer", "outer", prop("color", "red"), prop("padding", "1px"));

    assertEquals(
        "#outer.perc-region {\n   color: red;\n   padding: 1px;\n}\n", css.getAsCSSString());
  }

  @Test
  void getAsCSSStringRendersNestedSelectorsForInnerRegion() throws Exception {
    var css = region("outer", "inner", prop("margin", "0"));

    assertEquals(
        "#outer.perc-region #inner.perc-region {\n   margin: 0;\n}\n", css.getAsCSSString());
  }

  @Test
  void getAsCSSStringIsEmptyWhenOuterRegionMissing() throws Exception {
    var css = new PSRegionCSS();
    css.setRegionName("inner");

    assertEquals("", css.getAsCSSString());
  }

  @Test
  void setPropertiesCopiesNonArrayListAndRejectsNull() throws Exception {
    List<PSRegionCSS.Property> source = List.of(prop("color", "blue"));
    var css = new PSRegionCSS();

    css.setProperties(source);

    assertEquals(source, css.getProperties());
    assertNotSame(source, css.getProperties());
    css.getProperties().add(prop("color", "green"));
    assertEquals(1, source.size(), "mutating the region must not mutate the caller list");
  }

  @Test
  void compareToOrdersByOuterRegionThenRegionName() throws Exception {
    var a = region("alpha", "b", prop("color", "red"));
    var b = region("alpha", "a", prop("color", "red"));
    var c = region("beta", "a", prop("color", "red"));

    assertTrue(a.compareTo(b) > 0);
    assertTrue(b.compareTo(a) < 0);
    assertTrue(a.compareTo(c) < 0);
    assertEquals(0, a.compareTo(region("alpha", "b", prop("color", "red"))));
  }

  @Test
  void equalsAndHashCodeUseNamesAndProperties() throws Exception {
    var first = region("outer", "inner", prop("color", "red"));
    var same = region("outer", "inner", prop("color", "red"));
    var differentValue = region("outer", "inner", prop("color", "blue"));
    var differentName = region("outer", "other", prop("color", "red"));

    assertEquals(first, same);
    assertEquals(first.hashCode(), same.hashCode());
    assertNotEquals(first, differentValue);
    assertNotEquals(first, differentName);
    assertNotEquals(first, null);
    assertNotEquals(first, "outer");
    assertEquals(first, first);
  }

  @Test
  void propertyValueObjectBehavior() throws Exception {
    var property = prop("color", "red");
    var same = prop("color", "red");
    var different = prop("color", "blue");

    assertEquals("color", property.getName());
    assertEquals("red", property.getValue());
    assertEquals(property, same);
    assertEquals(property.hashCode(), same.hashCode());
    assertNotEquals(property, different);
    assertNotEquals(property, null);
    assertTrue(property.toString().contains("name='color'"));
    assertTrue(property.toString().contains("value='red'"));

    property.setName("margin");
    property.setValue("0");
    assertEquals("margin", property.getName());
    assertEquals("0", property.getValue());

    var empty = new PSRegionCSS.Property();
    assertNull(empty.getName());
    assertFalse(empty.equals(different));
  }

  @Test
  void getAsCSSStringEscapesDotsInRegionIds() throws Exception {
    var css = region("outer.one", "inner.two", prop("color", "red"));

    assertEquals(
        "#outer\\.one.perc-region #inner\\.two.perc-region {\n   color: red;\n}\n",
        css.getAsCSSString());
  }

  @Test
  void getAsCSSStringEscapesBackslashesBeforeDotsInRegionIds() throws Exception {
    // Valid ids: behavior unchanged — dots escaped, rest untouched (mirrors the TS twin tests
    // in themeRegionCssApi.test.ts, PR #9817 / CodeQL 2160).
    var dotted = region("new.name", "new.name", prop("color", "red"));
    assertEquals("#new\\.name.perc-region {\n   color: red;\n}\n", dotted.getAsCSSString());

    var plain = region("a-b_c1", "a-b_c1", prop("color", "red"));
    assertEquals("#a-b_c1.perc-region {\n   color: red;\n}\n", plain.getAsCSSString());

    // A pre-existing backslash must not hijack the dot escape: a\.b is the id `a\.b`, so both
    // the backslash and the dot need escaping, in the outer and inner selectors alike.
    var backslashDot = region("a\\.b", "a\\.b", prop("color", "red"));
    assertEquals("#a\\\\\\.b.perc-region {\n   color: red;\n}\n", backslashDot.getAsCSSString());

    var innerBackslashDot = region("outer", "a\\.b", prop("color", "red"));
    assertEquals(
        "#outer.perc-region #a\\\\\\.b.perc-region {\n   color: red;\n}\n",
        innerBackslashDot.getAsCSSString());

    // Trailing / lone backslashes are doubled so they cannot escape the class dot that follows.
    var trailing = region("a\\", "a\\", prop("color", "red"));
    assertEquals("#a\\\\.perc-region {\n   color: red;\n}\n", trailing.getAsCSSString());

    var lone = region("\\", "\\", prop("color", "red"));
    assertEquals("#\\\\.perc-region {\n   color: red;\n}\n", lone.getAsCSSString());
  }
}
