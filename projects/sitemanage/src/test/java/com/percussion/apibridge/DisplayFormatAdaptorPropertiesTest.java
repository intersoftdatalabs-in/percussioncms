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
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSDbComponent;
import com.percussion.cms.objectstore.PSDFMultiProperty;
import com.percussion.cms.objectstore.PSDisplayFormat;
import com.percussion.cms.objectstore.PSKey;
import com.percussion.rest.displayformat.DisplayFormat;
import com.percussion.rest.displayformat.DisplayFormatProperty;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.ui.IPSUiDesignWs;
import java.lang.reflect.Method;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Issue #8756: {@code DisplayFormatAdaptor.copyDisplayFormatProps} copies native display-format
 * properties ({@code sortColumn}, multi-valued {@code sys_community}, and any custom property)
 * instead of returning an empty list.
 */
@Tag("UnitTest")
class DisplayFormatAdaptorPropertiesTest {

  private IPSUiDesignWs designWs;
  private DisplayFormatAdaptor adaptor;

  @BeforeEach
  void setUp() throws Exception {
    PSRequestInfo.resetRequestInfo();
    PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_JSESSIONID, "test-session");
    PSRequestInfo.setRequestInfo(PSRequestInfo.KEY_USER, "Admin");
    designWs = mock(IPSUiDesignWs.class);
    adaptor = new DisplayFormatAdaptor(designWs, () -> true, null, () -> Map.of());
  }

  @AfterEach
  void tearDown() {
    PSRequestInfo.resetRequestInfo();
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

  private static DisplayFormatProperty findProperty(DisplayFormat df, String name) {
    for (DisplayFormatProperty prop : df.getProperties()) {
      if (name.equals(prop.getPropertyName())) {
        return prop;
      }
    }
    return null;
  }

  @Test
  void findDisplayFormat_copiesSingleAndMultiValuedProperties() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(42, "FmtWithProps");
    source.setProperty(PSDisplayFormat.PROP_SORT_COLUMN, "sys_title");
    source.setProperty("customMulti", "alpha", true);
    source.setProperty("customMulti", "beta", true);
    var propsIt = source.getProperties();
    while (propsIt.hasNext()) {
      PSDFMultiProperty prop = propsIt.next();
      if ("customMulti".equals(prop.getName())) {
        prop.setDescription("multi description");
      }
    }
    when(designWs.findDisplayFormat("FmtWithProps")).thenReturn(source);

    DisplayFormat out = adaptor.findDisplayFormat("FmtWithProps");

    assertNotNull(out);
    assertNotNull(out.getProperties());
    DisplayFormatProperty single = findProperty(out, PSDisplayFormat.PROP_SORT_COLUMN);
    assertNotNull(single);
    assertEquals("42", single.getPropertyId());
    assertEquals("sys_title", single.getPropertyValue());
    assertNull(single.getPropertyValues());

    DisplayFormatProperty multi = findProperty(out, "customMulti");
    assertNotNull(multi);
    assertEquals("42", multi.getPropertyId());
    assertEquals("multi description", multi.getDescription());
    assertNull(multi.getPropertyValue());
    assertNotNull(multi.getPropertyValues());
    assertEquals(2, multi.getPropertyValues().size());
    assertTrue(multi.getPropertyValues().contains("alpha"));
    assertTrue(multi.getPropertyValues().contains("beta"));
  }

  @Test
  void findDisplayFormat_defaultFormatCopiesCommunityAllProperty() throws Exception {
    PSDisplayFormat source = nativeDisplayFormat(7, "DefaultProps");
    when(designWs.findDisplayFormat("DefaultProps")).thenReturn(source);

    DisplayFormat out = adaptor.findDisplayFormat("DefaultProps");

    assertNotNull(out.getProperties());
    DisplayFormatProperty community =
        findProperty(out, PSDisplayFormat.PROP_COMMUNITY);
    assertNotNull(community);
    assertEquals("7", community.getPropertyId());
    assertEquals(PSDisplayFormat.PROP_COMMUNITY_ALL, community.getPropertyValue());
  }
}
