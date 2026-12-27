/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
package test.percussion.pso.imageedit.services.jexl;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.percussion.pso.imageedit.data.ImageSizeDefinition;
import com.percussion.pso.imageedit.services.ImageSizeDefinitionManager;
import com.percussion.pso.imageedit.services.jexl.ImageEditorTools;
import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.Property;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Mockito rewrite of the former JMock placeholder. Exercises the sized-node lookup and the
 * delegation to {@link ImageSizeDefinitionManager} through the package-visible test setter {@code
 * setIsdm}, so no service locator is involved.
 */
@ExtendWith(MockitoExtension.class)
public class ImageEditorToolsTest {

  @Mock private ImageSizeDefinitionManager isdm;

  private ImageEditorTools tools;

  @BeforeEach
  public void setUp() {
    tools = new ImageEditorTools();
    tools.setIsdm(isdm);
  }

  @Test
  public void testGetImageSizeDefinitionDelegatesToManager() {
    ImageSizeDefinition definition = mock(ImageSizeDefinition.class);
    when(isdm.getImageSize("large")).thenReturn(definition);

    assertSame(definition, tools.getImageSizeDefinition("large"));
    verify(isdm).getImageSize("large");
  }

  @Test
  public void testGetFailureImageURLPrefixesWebAppPath() {
    when(isdm.getFailureImagePath()).thenReturn("images/noimage.jpg");

    assertEquals("/Rhythmyx/images/noimage.jpg", tools.getFailureImageURL());
  }

  @Test
  public void testGetSizedNodeReturnsMatchingChild() throws Exception {
    Node child = sizedChildNode("large");
    Node itemNode = itemNodeWithChild(child);

    assertSame(child, tools.getSizedNode(itemNode, "large"));
  }

  @Test
  public void testGetSizedNodeReturnsNullWhenSizeDoesNotMatch() throws Exception {
    Node child = sizedChildNode("small");
    Node itemNode = itemNodeWithChild(child);

    assertNull(tools.getSizedNode(itemNode, "large"));
    assertFalse(tools.hasSizedNode(itemNodeWithChild(child), "large"));
  }

  @Test
  public void testHasSizedNodeReturnsTrueWhenSizeMatches() throws Exception {
    Node child = sizedChildNode("large");

    assertTrue(tools.hasSizedNode(itemNodeWithChild(child), "large"));
  }

  @Test
  public void testGetSizedNodeRejectsBlankSizeCode() throws Exception {
    Node itemNode = mock(Node.class);

    assertThrows(
        IllegalArgumentException.class, () -> tools.getSizedNode(itemNode, "  "));
  }

  private Node sizedChildNode(String sizeCode) throws Exception {
    when(isdm.getSizedImageNodeName()).thenReturn("sizedImages");
    when(isdm.getSizedImagePropertyName()).thenReturn("sizeCode");
    Node child = mock(Node.class);
    Property sizeProperty = mock(Property.class);
    when(child.getProperty("sizeCode")).thenReturn(sizeProperty);
    when(sizeProperty.getString()).thenReturn(sizeCode);
    return child;
  }

  private Node itemNodeWithChild(Node child) throws Exception {
    Node itemNode = mock(Node.class);
    NodeIterator children = mock(NodeIterator.class);
    when(itemNode.getNodes("sizedImages")).thenReturn(children);
    when(children.hasNext()).thenReturn(true, false);
    when(children.nextNode()).thenReturn(child);
    return itemNode;
  }
}
