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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.taxonomy.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.taxonomy.domain.Attribute;
import com.percussion.taxonomy.domain.Attribute_lang;
import com.percussion.taxonomy.domain.Node;
import com.percussion.taxonomy.domain.Taxonomy;
import com.percussion.taxonomy.domain.Value;
import com.percussion.taxonomy.domain.Visibility;
import com.percussion.taxonomy.repository.AttributeDAO;
import com.percussion.taxonomy.repository.AttributeServiceInf;
import com.percussion.taxonomy.repository.Attribute_langServiceInf;
import com.percussion.taxonomy.repository.NodeServiceInf;
import com.percussion.taxonomy.repository.TaxonomyDAO;
import com.percussion.taxonomy.repository.ValueServiceInf;
import com.percussion.taxonomy.repository.VisibilityServiceInf;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

/**
 * Hermetic unit tests for {@link TaxonomyService} and {@link AttributeService}.
 *
 * <p>Adjudicated under #9371 (parent #4530, batch 2): the original Cactus version of this class
 * extended {@code ServletTestCase}, logged in over the security web service and drove live
 * Spring/Hibernate services ({@code PSBaseServiceLocator}), so none of its eight tests could run
 * without a live CMS and database. The tests are restored here against the real service
 * implementations with mocked DAOs/collaborators — no Spring context, no database, no network.
 * Cascade assertions that previously read back persisted rows are now expressed as mock
 * verification of the exact delegation the service performs.
 */
public class TaxonomyServiceTest {

  private TaxonomyDAO taxonomyDAO;
  private VisibilityServiceInf visibilityService;
  private NodeServiceInf nodeService;
  private AttributeServiceInf attributeServiceInf;
  private AttributeDAO attributeDAO;
  private Attribute_langServiceInf attributeLangService;
  private ValueServiceInf valueService;

  @BeforeEach
  public void setUp() {
    taxonomyDAO = mock(TaxonomyDAO.class);
    visibilityService = mock(VisibilityServiceInf.class);
    nodeService = mock(NodeServiceInf.class);
    attributeServiceInf = mock(AttributeServiceInf.class);
    attributeDAO = mock(AttributeDAO.class);
    attributeLangService = mock(Attribute_langServiceInf.class);
    valueService = mock(ValueServiceInf.class);
  }

  private TaxonomyService taxonomyService() {
    return new TaxonomyService(taxonomyDAO, visibilityService, nodeService, attributeServiceInf);
  }

  private AttributeService attributeService() {
    return new AttributeService(
        attributeDAO, attributeLangService, nodeService, valueService);
  }

  @Test
  public void testDeleteAttribute_withoutNodes() {
    Attribute attribute2 = attributeWithId(2);
    Attribute_lang lang1 = new Attribute_lang();
    Attribute_lang lang2 = new Attribute_lang();
    attribute2.setAttribute_langs(List.of(lang1, lang2));

    when(nodeService.findNodesByAttribute(attribute2)).thenReturn(List.of());

    attributeService().removeAttribute(attribute2);

    // every attribute language is removed, then the attribute itself; no node values exist
    InOrder inOrder = inOrder(attributeLangService, attributeDAO);
    inOrder.verify(attributeLangService).removeAttribute_lang(lang1);
    inOrder.verify(attributeLangService).removeAttribute_lang(lang2);
    inOrder.verify(attributeDAO).removeAttribute(attribute2);
    verifyNoInteractions(valueService);
  }

  @Test
  public void testDeleteAttribute_withNodes() {
    Attribute attribute2 = attributeWithId(2);
    Attribute otherAttribute = attributeWithId(99);
    Attribute_lang lang = new Attribute_lang();
    attribute2.setAttribute_langs(List.of(lang));

    Value valueForAttribute2a = valueFor(attribute2);
    Value valueForOther = valueFor(otherAttribute);
    Value valueForAttribute2b = valueFor(attribute2);

    Node node1 = new Node();
    node1.setValues(List.of(valueForAttribute2a, valueForOther));
    Node node2 = new Node();
    node2.setValues(List.of(valueForAttribute2b));
    when(nodeService.findNodesByAttribute(attribute2)).thenReturn(List.of(node1, node2));

    attributeService().removeAttribute(attribute2);

    // only values belonging to the removed attribute are deleted, from every referencing node
    verify(valueService).removeValue(valueForAttribute2a);
    verify(valueService).removeValue(valueForAttribute2b);
    verify(valueService, never()).removeValue(valueForOther);
    verify(attributeLangService).removeAttribute_lang(lang);
    verify(attributeDAO).removeAttribute(attribute2);
  }

  @Test
  public void testGetNodesInDeletionOrder_emptyList() {
    List<Node> nodes = new ArrayList<Node>();
    Taxonomy fakeTaxonomy = new Taxonomy();
    fakeTaxonomy.setNodes(nodes);

    List<Node> ordered = taxonomyService().getNodesInDeletionOrder(fakeTaxonomy);
    assertNotNull(ordered);
    assertTrue(ordered.isEmpty());
  }

  @Test
  public void testGetNodesInDeletionOrder_oneRoot() {
    List<Node> nodes = TaxonomyTestUtils.buildTaxonomyTreeNodeOneRoot();
    Taxonomy fakeTaxonomy = new Taxonomy();
    fakeTaxonomy.setNodes(nodes);

    List<Node> ordered = taxonomyService().getNodesInDeletionOrder(fakeTaxonomy);
    assertNotNull(ordered);
    assertEquals(nodes.size(), ordered.size());

    // first level: nodes n12111, n12112
    assertTrue(ordered.get(0).getId() == 12111 || ordered.get(1).getId() == 12111);
    assertTrue(ordered.get(0).getId() == 12112 || ordered.get(1).getId() == 12112);

    // second level: node n1211
    assertTrue(ordered.get(2).getId() == 1211);

    // third level: nodes n121, 131
    assertTrue(ordered.get(3).getId() == 121 || ordered.get(4).getId() == 121);
    assertTrue(ordered.get(3).getId() == 131 || ordered.get(4).getId() == 131);

    // fourth level: nodes n11, n12, n13
    assertTrue(
        ordered.get(5).getId() == 11
            || ordered.get(6).getId() == 11
            || ordered.get(7).getId() == 11);
    assertTrue(
        ordered.get(5).getId() == 12
            || ordered.get(6).getId() == 12
            || ordered.get(7).getId() == 12);
    assertTrue(
        ordered.get(5).getId() == 13
            || ordered.get(6).getId() == 13
            || ordered.get(7).getId() == 13);

    // fifth level: node n1
    assertTrue(ordered.get(8).getId() == 1);
  }

  @Test
  public void testGetNodesInDeletionOrder_twoRoots() {
    List<Node> nodes = TaxonomyTestUtils.buildTaxonomyTreeNodeTwoRoots();
    Taxonomy fakeTaxonomy = new Taxonomy();
    fakeTaxonomy.setNodes(nodes);

    List<Node> ordered = taxonomyService().getNodesInDeletionOrder(fakeTaxonomy);
    assertNotNull(ordered);
    assertEquals(nodes.size(), ordered.size());

    // first level: nodes n121, n122
    assertTrue(ordered.get(0).getId() == 121 || ordered.get(1).getId() == 121);
    assertTrue(ordered.get(0).getId() == 122 || ordered.get(1).getId() == 122);

    // second level: nodes n21, n11, n12
    assertTrue(
        ordered.get(2).getId() == 21
            || ordered.get(3).getId() == 21
            || ordered.get(4).getId() == 21);
    assertTrue(
        ordered.get(2).getId() == 11
            || ordered.get(3).getId() == 11
            || ordered.get(4).getId() == 11);
    assertTrue(
        ordered.get(2).getId() == 12
            || ordered.get(3).getId() == 12
            || ordered.get(4).getId() == 12);

    // third level: nodes n1, n2
    assertTrue(ordered.get(5).getId() == 1 || ordered.get(6).getId() == 1);
    assertTrue(ordered.get(5).getId() == 2 || ordered.get(6).getId() == 2);
  }

  @Test
  public void testGetNodesInDeletionOrder_threeRoots() {
    List<Node> nodes = TaxonomyTestUtils.buildTaxonomyTreeNodeThreeRoots();
    Taxonomy fakeTaxonomy = new Taxonomy();
    fakeTaxonomy.setNodes(nodes);

    List<Node> ordered = taxonomyService().getNodesInDeletionOrder(fakeTaxonomy);
    assertNotNull(ordered);
    assertEquals(nodes.size(), ordered.size());

    // first level: nodes n11111, n11112
    assertTrue(ordered.get(0).getId() == 11111 || ordered.get(1).getId() == 11111);
    assertTrue(ordered.get(0).getId() == 11112 || ordered.get(1).getId() == 11112);

    // second level: node n1111, n3111, n3112, n3113
    assertTrue(
        ordered.get(2).getId() == 1111
            || ordered.get(3).getId() == 1111
            || ordered.get(4).getId() == 1111
            || ordered.get(5).getId() == 1111);
    assertTrue(
        ordered.get(2).getId() == 3111
            || ordered.get(3).getId() == 3111
            || ordered.get(4).getId() == 3111
            || ordered.get(5).getId() == 3111);
    assertTrue(
        ordered.get(2).getId() == 3112
            || ordered.get(3).getId() == 3112
            || ordered.get(4).getId() == 3112
            || ordered.get(5).getId() == 3112);
    assertTrue(
        ordered.get(2).getId() == 3113
            || ordered.get(3).getId() == 3113
            || ordered.get(4).getId() == 3113
            || ordered.get(5).getId() == 3113);

    // third level: nodes n111, n211, n212, 311
    assertTrue(
        ordered.get(6).getId() == 111
            || ordered.get(7).getId() == 111
            || ordered.get(8).getId() == 111
            || ordered.get(9).getId() == 111);
    assertTrue(
        ordered.get(6).getId() == 211
            || ordered.get(7).getId() == 211
            || ordered.get(8).getId() == 211
            || ordered.get(9).getId() == 211);
    assertTrue(
        ordered.get(6).getId() == 212
            || ordered.get(7).getId() == 212
            || ordered.get(8).getId() == 212
            || ordered.get(9).getId() == 212);
    assertTrue(
        ordered.get(6).getId() == 311
            || ordered.get(7).getId() == 311
            || ordered.get(8).getId() == 311
            || ordered.get(9).getId() == 311);

    // fourth level: nodes n11, n21, n31
    assertTrue(
        ordered.get(10).getId() == 11
            || ordered.get(11).getId() == 11
            || ordered.get(12).getId() == 11);
    assertTrue(
        ordered.get(10).getId() == 21
            || ordered.get(11).getId() == 21
            || ordered.get(12).getId() == 21);
    assertTrue(
        ordered.get(10).getId() == 31
            || ordered.get(11).getId() == 31
            || ordered.get(12).getId() == 31);

    // fifth level: nodes n1, n2, n3
    assertTrue(
        ordered.get(13).getId() == 1
            || ordered.get(14).getId() == 1
            || ordered.get(15).getId() == 1);
    assertTrue(
        ordered.get(13).getId() == 2
            || ordered.get(14).getId() == 2
            || ordered.get(15).getId() == 2);
    assertTrue(
        ordered.get(13).getId() == 3
            || ordered.get(14).getId() == 3
            || ordered.get(15).getId() == 3);
  }

  @Test
  public void testRemoveTaxonomy() {
    Taxonomy taxonomy = new Taxonomy();
    taxonomy.setId(99);
    taxonomy.setNodes(TaxonomyTestUtils.buildTaxonomyTreeNodeTwoRoots());
    Attribute attribute1 = attributeWithId(101);
    Attribute attribute2 = attributeWithId(102);
    taxonomy.setAttributes(List.of(attribute1, attribute2));
    Visibility visibility = new Visibility();
    taxonomy.setVisibilities(List.of(visibility));

    taxonomyService().removeTaxonomy(taxonomy);

    // nodes are deleted leaf-first (deletion order), then attributes, then visibilities,
    // then the taxonomy row itself
    InOrder inOrder =
        inOrder(nodeService, attributeServiceInf, visibilityService, taxonomyDAO);
    for (int nodeId : List.of(121, 122, 11, 12, 21, 1, 2)) {
      inOrder.verify(nodeService).deleteNodeAndFriends(nodeId, 99);
    }
    inOrder.verify(attributeServiceInf).removeAttribute(attribute1);
    inOrder.verify(attributeServiceInf).removeAttribute(attribute2);
    inOrder.verify(visibilityService).removeVisibilities(taxonomy.getVisibilities());
    inOrder.verify(taxonomyDAO).removeTaxonomy(taxonomy);
  }

  @Test
  public void testTaxonomyExists() {
    when(taxonomyDAO.getTaxonomy("Tags")).thenReturn(List.of(taxonomyNamed("Tags")));
    when(taxonomyDAO.getTaxonomy("Categories"))
        .thenReturn(List.of(taxonomyNamed("Categories")));
    when(taxonomyDAO.getTaxonomy("Unknown")).thenReturn(List.of());
    when(taxonomyDAO.getTaxonomy("tags")).thenReturn(List.of(taxonomyNamed("Tags")));

    TaxonomyService service = taxonomyService();
    assertTrue(service.doesTaxonomyExists("Tags"));
    assertTrue(service.doesTaxonomyExists("Categories"));
    assertTrue(!service.doesTaxonomyExists("Unknown"));
    // name matching is case-insensitive
    assertTrue(service.doesTaxonomyExists("tags"));
  }

  private static Attribute attributeWithId(int id) {
    Attribute attribute = new Attribute();
    attribute.setId(id);
    attribute.setAttribute_langs(new ArrayList<>());
    return attribute;
  }

  private static Value valueFor(Attribute attribute) {
    Value value = new Value();
    value.setAttribute(attribute);
    return value;
  }

  private static Taxonomy taxonomyNamed(String name) {
    Taxonomy taxonomy = new Taxonomy();
    taxonomy.setName(name);
    return taxonomy;
  }
}
