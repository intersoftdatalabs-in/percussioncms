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
package com.percussion.services.assembly.impl.nav;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.IPSProxyNode;
import com.percussion.services.assembly.impl.nav.PSNavHelper.PSSectionTypeEnum;
import com.percussion.services.contentmgr.IPSNode;
import com.percussion.utils.jsr170.PSPropertyIterator;
import java.util.HashMap;
import java.util.Map;
import javax.jcr.Node;
import javax.jcr.Property;
import org.apache.commons.collections4.MultiValuedMap;
import org.apache.commons.collections4.multimap.ArrayListValuedHashMap;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for the {@code invoke} / {@code getNavProperty} extraction
 * (#8471): every nav-property branch, unknown-property fall-through, the
 * {@code getProperties} nav injection, {@code getRoot} dispatch, contained-node
 * delegation, and {@link java.lang.reflect.InvocationTargetException} unwrapping
 * — all through the public {@link PSNavonNodeInvocationHandler#invoke} entry point.
 */
class PSNavonNodeInvocationHandlerNavPropertyTest {

  private static final java.lang.reflect.Method GET_PROPERTY;
  private static final java.lang.reflect.Method GET_PROPERTIES;
  private static final java.lang.reflect.Method GET_NAME;
  private static final java.lang.reflect.Method GET_ROOT;

  /** {@code getRoot} is not a JCR {@link Node} method; the handler dispatches on name only. */
  private interface RootedNode {
    Node getRoot();
  }

  static {
    try {
      GET_PROPERTY = Node.class.getMethod("getProperty", String.class);
      GET_PROPERTIES = Node.class.getMethod("getProperties");
      GET_NAME = Node.class.getMethod("getName");
      GET_ROOT = RootedNode.class.getMethod("getRoot");
    } catch (NoSuchMethodException e) {
      throw new ExceptionInInitializerError(e);
    }
  }

  private final PSNavHelper helper = mock(PSNavHelper.class);
  private final IPSNode contained = mock(IPSNode.class);
  private final Node proxy = mock(Node.class);
  private final PSNavonNodeInvocationHandler handler =
      new PSNavonNodeInvocationHandler(
          helper, contained, PSNavAxisEnum.PARENT, PSSectionTypeEnum.section);

  private Property navProperty(String name) throws Throwable {
    return (Property) handler.invoke(proxy, GET_PROPERTY, new Object[] {name});
  }

  private void stubNoChildren() throws Exception {
    when(helper.findNavChildren(any(PSNavAxisEnum.class), any(IPSNode.class)))
        .thenReturn(new ArrayListValuedHashMap<>());
  }

  @Test
  void axisPropertyIsCachedAndNamed() throws Throwable {
    Property first = navProperty("nav:axis");
    assertEquals("PARENT", first.getString());
    assertSame(first, navProperty("nav:axis"));
  }

  @Test
  void landingPagePropertyDelegatesToHelper() throws Throwable {
    Property landing = mock(Property.class);
    when(helper.findLandingPage(contained)).thenReturn(landing);

    assertSame(landing, navProperty("nav:landingPage"));
  }

  @Test
  void externalLinkUrlComesFromExternalUrlField() throws Throwable {
    Property type = mock(Property.class);
    when(type.getString()).thenReturn("externallink");
    Property external = mock(Property.class);
    when(external.getString()).thenReturn("https://example.com/offsite");
    when(contained.getProperty("rx:no_type")).thenReturn(type);
    when(contained.getProperty("rx:no_externalUrl")).thenReturn(external);

    assertEquals("https://example.com/offsite", navProperty("nav:url").getString());
  }

  @Test
  void leafIsTrueWhenNoNavChildren() throws Throwable {
    stubNoChildren();

    assertTrue(navProperty("nav:leaf").getBoolean());
  }

  @Test
  void leafIsFalseWhenNavChildrenExist() throws Throwable {
    MultiValuedMap<String, Node> children = new ArrayListValuedHashMap<>();
    children.put("child", mock(Node.class));
    when(helper.findNavChildren(any(PSNavAxisEnum.class), any(IPSNode.class)))
        .thenReturn(children);

    assertFalse(navProperty("nav:leaf").getBoolean());
  }

  @Test
  void selectedImagePropertyWrapsHelperResult() throws Throwable {
    stubNoChildren();
    Node image = mock(Node.class);
    when(helper.findSelectedImage(proxy)).thenReturn(image);

    assertSame(image, navProperty("nav:selectedImage").getNode());
  }

  @Test
  void proxiedNodePropertyWrapsContainedNode() throws Throwable {
    assertSame(contained, navProperty("nav:proxiedNode").getNode());
  }

  @Test
  void unknownNavPropertyReturnsNull() throws Throwable {
    assertNull(navProperty("nav:notARealProperty"));
  }

  @Test
  void getPropertiesInjectsNavPropertiesIntoDelegateIterator() throws Throwable {
    stubNoChildren();
    when(helper.findLandingPage(contained)).thenReturn(null);
    Property type = mock(Property.class);
    when(type.getString()).thenReturn("section");
    when(contained.getProperty("rx:no_type")).thenReturn(type);
    when(helper.findSelectedImage(proxy)).thenReturn(null);
    PSPropertyIterator delegate = new PSPropertyIterator(new HashMap<>(), null);
    when(contained.getProperties()).thenReturn(delegate);

    Object result = handler.invoke(proxy, GET_PROPERTIES, null);

    assertSame(delegate, result);
    Map<?, ?> map = delegate.getMap();
    for (String name :
        new String[] {
          "nav:url", "nav:landingPage", "nav:axis", "nav:leaf", "nav:selectedImage",
          "nav:proxiedNode"
        }) {
      assertTrue(map.containsKey(name), "expected nav property in map: " + name);
    }
    assertEquals("PARENT", ((Property) map.get("nav:axis")).getString());
  }

  @Test
  void getRootDispatchesToHelperWithProxyNode() throws Throwable {
    Node root = mock(Node.class);
    when(helper.getRoot(any(Node.class))).thenReturn(root);
    handler.setProxyNode(mock(IPSProxyNode.class));

    assertSame(root, handler.invoke(proxy, GET_ROOT, null));
  }

  @Test
  void unmatchedMethodDelegatesToContainedNode() throws Throwable {
    when(contained.getName()).thenReturn("contained-name");

    assertEquals("contained-name", handler.invoke(proxy, GET_NAME, null));
  }

  @Test
  void delegateTargetExceptionIsUnwrapped() throws Throwable {
    when(contained.getName()).thenThrow(new IllegalStateException("boom"));

    IllegalStateException ex =
        assertThrows(
            IllegalStateException.class, () -> handler.invoke(proxy, GET_NAME, null));
    assertEquals("boom", ex.getMessage());
  }
}
