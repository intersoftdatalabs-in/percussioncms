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
package com.percussion.share.relationship.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.design.objectstore.PSRelationshipConfig;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.IPSRelationshipCataloger;
import com.percussion.share.dao.PSJcrNodeFinder;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.relationship.data.PSDependencyDetail;
import com.percussion.share.relationship.data.PSNodeRelationshipSummary;
import com.percussion.share.relationship.service.IPSRelationshipSummaryService;
import com.percussion.share.relationship.service.RelationshipSummaryAbsence;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.system.IPSSystemWs;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Pure unit tests for {@link PSRelationshipSummaryService} (US8 / T097).
 *
 * <p>Mocks the six collaborators and asserts the summary shape per dimension plus the consolidated
 * {@code /summary} endpoint. AuthZ denial is exercised by failing the guid resolution and asserting
 * {@link Optional#empty()}.
 */
class PSRelationshipSummaryServiceTest {

  @Mock private IPSIdMapper idMapper;
  @Mock private IPSSystemWs systemWs;
  @Mock private IPSRelationshipCataloger relationshipCataloger;
  @Mock private PSJcrNodeFinder jcrNodeFinder;
  @Mock private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  @Mock private IPSFolderHelper folderHelper;

  private IPSRelationshipSummaryService service;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    // Use the package-private test-friendly ctor so we can mock PSJcrNodeFinder directly without
    // standing up a IPSContentMgr stub for createQuery / executeQuery. Spring uses the
    // @Autowired primary ctor (which builds PSJcrNodeFinder from IPSContentMgr) — see #1419
    // follow-up.
    service =
        new PSRelationshipSummaryService(
            idMapper,
            systemWs,
            relationshipCataloger,
            jcrNodeFinder,
            widgetAssetRelationshipService,
            folderHelper);
  }

  @Test
  void summariseOutgoingReportsTranslationRows() {
    IPSGuid guid = stubGuid("123");
    when(relationshipCataloger.findOwners(
            org.mockito.ArgumentMatchers.eq("123"), anyString(), any(), any()))
        .thenReturn(List.of("a", "b", "c"));

    Optional<com.percussion.share.relationship.data.PSRelationshipSummary> out =
        service.summariseOutgoing("123");

    assertTrue(out.isPresent());
    assertEquals(3L, out.get().getCount());
    assertEquals(1, out.get().getByType().size());
    assertEquals("translation", out.get().getByType().get(0).getType());
  }

  @Test
  void summariseIncomingReportsDependents() {
    // The incoming dimension resolves via systemWs.findDependents (the supplied item is the
    // owner; the dependents are what counts). Stub the systemWs path correctly per the bot
    // review thread on PR #1414. The idMapper mocks are required because the cataloger
    // helper resolves the supplied itemId to a guid + locator before issuing the systemWs call.
    IPSGuid guid = stubGuid("456");
    when(systemWs.findDependents(
            org.mockito.ArgumentMatchers.eq(guid),
            org.mockito.ArgumentMatchers.any(
                com.percussion.cms.objectstore.PSRelationshipFilter.class)))
        .thenReturn(List.of(guid));
    when(idMapper.<String>getString(guid)).thenReturn("only-1");

    Optional<com.percussion.share.relationship.data.PSRelationshipSummary> out =
        service.summariseIncoming("456");

    assertTrue(out.isPresent());
    assertEquals(1L, out.get().getCount());
    // summariseIncoming routes through FILTER_CATEGORY_ACTIVE_ASSEMBLY ("rs_activeassembly"),
    // which normaliseCategoryLabel strips to "activeassembly" before populating the bucket.
    assertEquals("activeassembly", out.get().getByType().get(0).getType());
  }

  @Test
  void summariseOutgoingReturnsEmptyOnIdResolutionFailure() {
    when(idMapper.getGuid("missing")).thenThrow(new RuntimeException("not found"));

    Optional<com.percussion.share.relationship.data.PSRelationshipSummary> out =
        service.summariseOutgoing("missing");

    assertFalse(out.isPresent());
  }

  @Test
  void absenceIsNotFoundWhenGuidCannotBeResolved() {
    when(idMapper.getGuid("missing")).thenThrow(new RuntimeException("not found"));

    assertEquals(RelationshipSummaryAbsence.NOT_FOUND, service.absence("missing"));
    assertEquals(RelationshipSummaryAbsence.NOT_FOUND, service.absence("  "));
  }

  @Test
  void absenceIsForbiddenWhenResolutionIsAccessDenied() {
    when(idMapper.getGuid("private")).thenThrow(new RuntimeException("access denied"));

    assertEquals(RelationshipSummaryAbsence.FORBIDDEN, service.absence("private"));
  }

  @Test
  void absenceIsForbiddenWhenGuidResolves() {
    stubGuid("123");

    assertEquals(RelationshipSummaryAbsence.FORBIDDEN, service.absence("123"));
  }

  @Test
  void summariseReverseCombinesDependentsAndLinkedPages() throws Exception {
    when(relationshipCataloger.findOwners(
            org.mockito.ArgumentMatchers.eq("777"),
            org.mockito.ArgumentMatchers.eq(PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION),
            any(),
            any()))
        .thenReturn(List.of("d1"));
    Set<String> linked = new HashSet<>();
    linked.add("parent-1");
    linked.add("parent-2");
    when(widgetAssetRelationshipService.getLinkedPages("777")).thenReturn(linked);

    Optional<com.percussion.share.relationship.data.PSRelationshipSummary> out =
        service.summariseReverse("777");

    assertTrue(out.isPresent());
    assertEquals(3L, out.get().getCount());
    assertEquals(2, out.get().getByType().size());
    // Sorted descending by count: linkback (2) before translation (1)
    assertEquals("linkback", out.get().getByType().get(0).getType());
    assertEquals("translation", out.get().getByType().get(1).getType());
  }

  @Test
  void summariseLocalAggregatesLocalAndLinked() throws Exception {
    Set<String> local = new HashSet<>();
    local.add("asset-a");
    local.add("asset-b");
    when(widgetAssetRelationshipService.getLocalAssets("page-1")).thenReturn(local);
    Set<String> linked = new HashSet<>();
    linked.add("asset-c");
    when(widgetAssetRelationshipService.getLinkedAssets("page-1")).thenReturn(linked);

    Optional<com.percussion.share.relationship.data.PSLocalDependencySummary> out =
        service.summariseLocal("page-1");

    assertTrue(out.isPresent());
    assertEquals(3L, out.get().getCount());
    assertEquals(3, out.get().getLinks().size());
  }

  @Test
  void summariseTaxonomyReportsChildNodes() {
    com.percussion.services.contentmgr.IPSNode node = stubNode("child-1");
    com.percussion.services.contentmgr.IPSNode node2 = stubNode("child-2");
    Map<String, String> emptyWhere = new HashMap<>();
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenReturn(List.of(node, node2));

    Optional<com.percussion.share.relationship.data.PSTaxonomySummary> out =
        service.summariseTaxonomy("folder-1");

    assertTrue(out.isPresent());
    assertEquals(2L, out.get().getCount());
  }

  @Test
  void summariseCatalogerThrows_propagates() {
    // Per the PR #1414 bot review: RuntimeException thrown by the cataloger path must
    // propagate so the framework emits a 5xx, not a 200-with-empty-data. The taxonomy and
    // local dimensions still trap (their fallback contract is documented separately).
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenThrow(new RuntimeException("cataloger down"));

    assertThrows(RuntimeException.class, () -> service.summarise("ok"));
    assertThrows(RuntimeException.class, () -> service.summariseOutgoing("ok"));
    assertThrows(RuntimeException.class, () -> service.summariseReverse("ok"));
  }

  @Test
  void summariseJcrThrows_returnsEmptyOptional() {
    // Path-style ids still treat JCR failure as AuthZ-equivalent (empty Optional → 403).
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenReturn(Collections.emptyList());
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenThrow(new RuntimeException("jcr down"));

    Optional<PSNodeRelationshipSummary> out = service.summarise("/Sites/Demo");

    assertFalse(
        out.isPresent(),
        "taxonomy failure should propagate to empty-Optional at the consolidated endpoint");
    assertFalse(service.summariseTaxonomy("/Sites/Demo").isPresent());
  }

  @Test
  void summariseTaxonomySkipsFinderForContentIdAndGuid() {
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenThrow(new RuntimeException("must not query JCR for a content id"));

    Optional<com.percussion.share.relationship.data.PSTaxonomySummary> numeric =
        service.summariseTaxonomy("708");
    Optional<com.percussion.share.relationship.data.PSTaxonomySummary> guid =
        service.summariseTaxonomy("1-101-708");

    assertTrue(numeric.isPresent());
    assertEquals(0L, numeric.get().getCount());
    assertTrue(guid.isPresent());
    assertEquals(0L, guid.get().getCount());
    org.mockito.Mockito.verify(jcrNodeFinder, org.mockito.Mockito.never())
        .find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any());
  }

  @Test
  void summariseContentIdDoesNotForbiddenWhenTaxonomyHasNoPath() {
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenReturn(Collections.emptyList());
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenThrow(new RuntimeException("must not query JCR for a content id"));

    Optional<PSNodeRelationshipSummary> out = service.summarise("708");

    assertTrue(out.isPresent(), "Admin asset/page content ids must not 403 the IA summary");
    assertEquals(0L, out.get().getTaxonomy().getCount());
  }

  @Test
  void summariseTaxonomyId_usedAsPathArgument() {
    // The sitemanage service treats the supplied id as the JCR path argument. Path resolution is
    // the rest-facade's responsibility (PR #1415 next pass): the resource resolves the
    // supplied itemId to a JCR path via IPSPathService and calls this method only with a path it
    // has already resolved. For backwards compatibility with the in-process callers we accept
    // the itemId as a path-style string and look it up directly via PSJcrNodeFinder.
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenReturn(Collections.emptyList());

    Optional<com.percussion.share.relationship.data.PSTaxonomySummary> out =
        service.summariseTaxonomy("/foo/bar");

    assertTrue(out.isPresent());
    assertEquals(0L, out.get().getCount());
  }

  @Test
  void summariseLocalRuntimeException_returnsEmpty() throws Exception {
    // The local dimension traps RuntimeException per its documented contract — there's no
    // meaningful AuthZ semantic on the local-assets surface.
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenReturn(Collections.emptyList());
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenReturn(Collections.emptyList());
    when(widgetAssetRelationshipService.getLocalAssets(anyString()))
        .thenThrow(new RuntimeException("local lookup down"));

    Optional<PSNodeRelationshipSummary> out = service.summarise("ok");

    assertTrue(out.isPresent());
    assertEquals(0L, out.get().getLocal().getCount());
  }

  @Test
  void summariseReturnsEmptyWhenIdDoesNotResolve() {
    when(idMapper.getGuid("missing")).thenThrow(new RuntimeException("not found"));

    Optional<PSNodeRelationshipSummary> out = service.summarise("missing");

    assertFalse(out.isPresent());
  }

  @Test
  void rejectBlankedIdStrings() {
    assertFalse(service.summariseOutgoing(null).isPresent());
    assertFalse(service.summariseOutgoing("").isPresent());
    assertFalse(service.summariseOutgoing("   ").isPresent());
  }

  @Test
  void summariseOutgoingReturnsEmptyWhenItemNoLongerExists() {
    // #6130: the guid resolves (PSIdMapper guid construction never touches the store) but the
    // item itself is gone, so the design webservice throws "Failed to get locator ... does not
    // exist" one step downstream of the guid pre-check. That must surface as empty (→ HTTP 403
    // via the adaptor), not a 500 with a server ERROR.
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(idMapper.getGuid("708")).thenReturn(guid);
    when(relationshipCataloger.findOwners(
            org.mockito.ArgumentMatchers.eq("708"), anyString(), any(), any()))
        .thenThrow(locatorFailure());

    assertFalse(service.summariseOutgoing("708").isPresent());
    assertFalse(service.summariseReverse("708").isPresent());
  }

  @Test
  void summariseIncomingReturnsEmptyWhenLocatorLookupFails() {
    // #6130 DEPENDENTS direction: idMapper.getLocator routes through the design webservice
    // getItemGuid, which throws the same locator failure for a gone item.
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(idMapper.getGuid("708")).thenReturn(guid);
    when(idMapper.getLocator(guid)).thenThrow(locatorFailure());

    assertFalse(service.summariseIncoming("708").isPresent());
  }

  @Test
  void summariseConsolidatedReturnsEmptyWhenItemNoLongerExists() {
    // #6130: every cataloger-backed dimension goes empty for the gone item while the
    // content-id taxonomy/local dimensions stay present-empty, so the consolidated
    // /summary answers empty (→ HTTP 403 via absence(), which still resolves the guid).
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(idMapper.getGuid("708")).thenReturn(guid);
    when(idMapper.getLocator(guid)).thenThrow(locatorFailure());
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenThrow(locatorFailure());

    assertFalse(service.summarise("708").isPresent());
    assertEquals(RelationshipSummaryAbsence.FORBIDDEN, service.absence("708"));
  }

  @Test
  void summariseReverseTreatsMissingLinkedPagesAsUnavailable() throws Exception {
    // #6130: when the owners side resolves but the linked-pages lookup reports the item as
    // gone, the reverse dimension degrades to the owners count instead of 500.
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(idMapper.getGuid("777")).thenReturn(guid);
    when(relationshipCataloger.findOwners(
            org.mockito.ArgumentMatchers.eq("777"),
            org.mockito.ArgumentMatchers.eq(PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION),
            any(),
            any()))
        .thenReturn(List.of("d1"));
    when(widgetAssetRelationshipService.getLinkedPages("777")).thenThrow(locatorFailure());

    Optional<com.percussion.share.relationship.data.PSRelationshipSummary> out =
        service.summariseReverse("777");

    assertTrue(out.isPresent());
    assertEquals(1L, out.get().getCount());
  }

  @Test
  void isMissingMatchesLocatorFailureButNotInfraFailure() {
    // The classifier must stay narrow: anything it misses still propagates as a 5xx.
    assertTrue(PSRelationshipSummaryService.isMissing(locatorFailure()));
    assertFalse(
        PSRelationshipSummaryService.isMissing(new RuntimeException("cataloger down")));
    assertFalse(
        PSRelationshipSummaryService.isMissing(new RuntimeException("access denied")));
    assertFalse(PSRelationshipSummaryService.isMissing(new RuntimeException("jcr down")));
  }

  @Test
  void listDetailsOutgoingResolvesRows() throws Exception {
    stubGuid("42");
    when(relationshipCataloger.findOwners(
            org.mockito.ArgumentMatchers.eq("42"),
            org.mockito.ArgumentMatchers.eq(PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION),
            any(),
            any()))
        .thenReturn(List.of("dep-1"));
    when(folderHelper.findItemPropertiesById("dep-1"))
        .thenReturn(itemProps("dep-1", "Page One", "/Sites/Foo", "percPage", "Draft"));
    when(idMapper.getContentId("dep-1")).thenReturn(9);

    Optional<List<PSDependencyDetail>> out = service.listDetails("42", "outgoing");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    PSDependencyDetail row = out.get().get(0);
    assertEquals("outgoing", row.getDimension());
    assertEquals(9, row.getContentId());
    assertEquals("Page One", row.getTitle());
    assertEquals("/Sites/Foo", row.getPath());
    assertEquals("percPage", row.getType());
    assertEquals("Draft", row.getState());
  }

  @Test
  void listDetailsRejectsBlankIdAndUnknownDimension() {
    assertThrows(IllegalArgumentException.class, () -> service.listDetails(null, "outgoing"));
    assertThrows(IllegalArgumentException.class, () -> service.listDetails("  ", "outgoing"));
    assertThrows(IllegalArgumentException.class, () -> service.listDetails("42", "bogus"));
    assertThrows(IllegalArgumentException.class, () -> service.listDetails("42", null));
  }

  @Test
  void listDetailsEmptyOnDenial() {
    when(idMapper.getGuid("private")).thenThrow(new RuntimeException("access denied"));

    assertFalse(service.listDetails("private", "outgoing").isPresent());
  }

  @Test
  void listDetailsSkipsUnresolvableRows() throws Exception {
    stubGuid("42");
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenReturn(List.of("good", "bad"));
    when(folderHelper.findItemPropertiesById("good"))
        .thenReturn(itemProps("good", "Good Page", "/Sites/Good", "percPage", "Live"));
    when(folderHelper.findItemPropertiesById("bad"))
        .thenThrow(new RuntimeException("gone"));
    when(idMapper.getContentId("good")).thenReturn(7);

    Optional<List<PSDependencyDetail>> out = service.listDetails("42", "outgoing");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    assertEquals("Good Page", out.get().get(0).getTitle());
  }

  @Test
  void listDetailsTaxonomyResolvesByPath() throws Exception {
    com.percussion.services.contentmgr.IPSNode node = stubNode("child-1");
    when(jcrNodeFinder.find(anyString(), org.mockito.ArgumentMatchers.<Map<String, String>>any()))
        .thenReturn(List.of(node));
    // Nodes are bare JCR child names; the service joins them against the
    // queried path before resolving properties.
    when(folderHelper.findItemProperties("/Sites/Foo/child-1"))
        .thenReturn(itemProps("1-101-5", "Child One", "/Sites/Foo/child-1", "folder", ""));

    Optional<List<PSDependencyDetail>> out = service.listDetails("/Sites/Foo", "taxonomy");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    assertEquals("taxonomy", out.get().get(0).getDimension());
    assertEquals("Child One", out.get().get(0).getTitle());
    assertEquals("/Sites/Foo/child-1", out.get().get(0).getPath());
  }

  @Test
  void listDetailsDeduplicatesRepeatedDependents() throws Exception {
    stubGuid("42");
    // The same dependent recurs across slots and owner/linked sources; the
    // viewer must render one row per item (duplicate React keys collide).
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenReturn(List.of("dep-1", "dep-1", "dep-1"));
    when(folderHelper.findItemPropertiesById("dep-1"))
        .thenReturn(itemProps("dep-1", "Page One", "/Sites/Foo", "percPage", "Draft"));
    when(idMapper.getContentId("dep-1")).thenReturn(9);

    Optional<List<PSDependencyDetail>> out = service.listDetails("42", "outgoing");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    assertEquals(9, out.get().get(0).getContentId());
  }

  @Test
  void listDetailsIncomingResolvesRows() throws Exception {
    // The incoming drill-down resolves via systemWs.findDependents (the supplied item is the
    // owner; the dependents are what counts) narrowed to the active-assembly category —
    // the same path summariseIncoming takes. Pin row mapping like the outgoing peer.
    IPSGuid guid = stubGuid("456");
    IPSGuid depOne = org.mockito.Mockito.mock(IPSGuid.class);
    IPSGuid depTwo = org.mockito.Mockito.mock(IPSGuid.class);
    when(systemWs.findDependents(
            org.mockito.ArgumentMatchers.eq(guid),
            org.mockito.ArgumentMatchers.any(
                com.percussion.cms.objectstore.PSRelationshipFilter.class)))
        .thenReturn(List.of(depOne, depTwo));
    when(idMapper.<String>getString(depOne)).thenReturn("dep-1");
    when(idMapper.<String>getString(depTwo)).thenReturn("dep-2");
    when(folderHelper.findItemPropertiesById("dep-1"))
        .thenReturn(itemProps("dep-1", "Child One", "/Sites/A", "percPage", "Draft"));
    when(folderHelper.findItemPropertiesById("dep-2"))
        .thenReturn(itemProps("dep-2", "Child Two", "/Sites/B", "percPage", "Live"));
    when(idMapper.getContentId("dep-1")).thenReturn(31);
    when(idMapper.getContentId("dep-2")).thenReturn(32);

    Optional<List<PSDependencyDetail>> out = service.listDetails("456", "incoming");

    assertTrue(out.isPresent());
    assertEquals(2, out.get().size());
    PSDependencyDetail first = out.get().get(0);
    assertEquals("incoming", first.getDimension());
    assertEquals(31, first.getContentId());
    assertEquals("Child One", first.getTitle());
    assertEquals("/Sites/A", first.getPath());
    assertEquals("percPage", first.getType());
    assertEquals("Draft", first.getState());
    assertEquals("incoming", out.get().get(1).getDimension());
    assertEquals(32, out.get().get(1).getContentId());
    org.mockito.ArgumentCaptor<com.percussion.cms.objectstore.PSRelationshipFilter> filterCaptor =
        org.mockito.ArgumentCaptor.forClass(
            com.percussion.cms.objectstore.PSRelationshipFilter.class);
    org.mockito.Mockito.verify(systemWs)
        .findDependents(org.mockito.ArgumentMatchers.eq(guid), filterCaptor.capture());
    assertEquals(
        PSRelationshipFilter.FILTER_CATEGORY_ACTIVE_ASSEMBLY,
        filterCaptor.getValue().getCategory());
  }

  @Test
  void listDetailsIncomingDeduplicatesRepeatedDependents() throws Exception {
    // The same dependent recurs across slots and revisions; the viewer must render one row
    // per item (duplicate React keys collide) — same contract as the outgoing dimension.
    IPSGuid guid = stubGuid("456");
    when(systemWs.findDependents(
            org.mockito.ArgumentMatchers.eq(guid),
            org.mockito.ArgumentMatchers.any(
                com.percussion.cms.objectstore.PSRelationshipFilter.class)))
        .thenReturn(List.of(guid, guid, guid));
    when(folderHelper.findItemPropertiesById("456"))
        .thenReturn(itemProps("456", "Only Child", "/Sites/Only", "percPage", "Draft"));
    when(idMapper.getContentId("456")).thenReturn(9);

    Optional<List<PSDependencyDetail>> out = service.listDetails("456", "incoming");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    assertEquals(9, out.get().get(0).getContentId());
  }

  @Test
  void listDetailsIncomingCapsRowsAtMax() throws Exception {
    IPSGuid guid = stubGuid("456");
    List<IPSGuid> many = new java.util.ArrayList<>();
    for (int i = 0; i < IPSRelationshipSummaryService.MAX_DETAIL_ROWS + 50; i++) {
      IPSGuid dep = org.mockito.Mockito.mock(IPSGuid.class);
      when(idMapper.<String>getString(dep)).thenReturn("dep-" + i);
      many.add(dep);
    }
    when(systemWs.findDependents(
            org.mockito.ArgumentMatchers.eq(guid),
            org.mockito.ArgumentMatchers.any(
                com.percussion.cms.objectstore.PSRelationshipFilter.class)))
        .thenReturn(many);
    when(folderHelper.findItemPropertiesById(anyString()))
        .thenAnswer(
            invocation -> {
              String id = invocation.getArgument(0);
              return itemProps(id, "Bulk " + id, "/Sites/Bulk", "percPage", "Draft");
            });
    java.util.concurrent.atomic.AtomicInteger seq =
        new java.util.concurrent.atomic.AtomicInteger(1);
    when(idMapper.getContentId(anyString())).thenAnswer(invocation -> seq.getAndIncrement());

    Optional<List<PSDependencyDetail>> out = service.listDetails("456", "incoming");

    assertTrue(out.isPresent());
    assertEquals(IPSRelationshipSummaryService.MAX_DETAIL_ROWS, out.get().size());
  }

  @Test
  void listDetailsLocalResolvesLinks() throws Exception {
    stubGuid("page-1");
    Set<String> local = new HashSet<>();
    local.add("a1");
    when(widgetAssetRelationshipService.getLocalAssets("page-1")).thenReturn(local);
    when(widgetAssetRelationshipService.getLinkedAssets("page-1"))
        .thenReturn(Collections.emptySet());
    when(folderHelper.findItemPropertiesById("a1"))
        .thenReturn(itemProps("a1", "Asset One", "/Assets", "percAsset", "Live"));
    when(idMapper.getContentId("a1")).thenReturn(11);

    Optional<List<PSDependencyDetail>> out = service.listDetails("page-1", "local");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    assertEquals("local", out.get().get(0).getDimension());
    assertEquals(11, out.get().get(0).getContentId());
  }

  @Test
  void listDetailsReverseIncludesLinkedPages() throws Exception {
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(idMapper.getGuid("777")).thenReturn(guid);
    when(relationshipCataloger.findOwners(
            org.mockito.ArgumentMatchers.eq("777"),
            org.mockito.ArgumentMatchers.eq(PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION),
            any(),
            any()))
        .thenReturn(List.of("d1"));
    Set<String> linked = new HashSet<>();
    linked.add("p1");
    when(widgetAssetRelationshipService.getLinkedPages("777")).thenReturn(linked);
    when(folderHelper.findItemPropertiesById("d1"))
        .thenReturn(itemProps("d1", "Owner One", "/Sites/A", "percPage", "Draft"));
    when(folderHelper.findItemPropertiesById("p1"))
        .thenReturn(itemProps("p1", "Parent One", "/Sites/B", "percPage", "Live"));
    when(idMapper.getContentId("d1")).thenReturn(21);
    when(idMapper.getContentId("p1")).thenReturn(22);

    Optional<List<PSDependencyDetail>> out = service.listDetails("777", "reverse");

    assertTrue(out.isPresent());
    assertEquals(2, out.get().size());
  }

  @Test
  void listDetailsAaFiltersActiveAssembly() throws Exception {
    stubGuid("42");
    when(idMapper.getContentId("42")).thenReturn(42);
    PSRelationship aaRel = org.mockito.Mockito.mock(PSRelationship.class);
    PSRelationshipConfig aaConfig = org.mockito.Mockito.mock(PSRelationshipConfig.class);
    when(aaConfig.isActiveAssemblyRelationship()).thenReturn(true);
    when(aaRel.getConfig()).thenReturn(aaConfig);
    when(aaRel.getDependent()).thenReturn(new PSLocator(9, 1));
    PSRelationship otherRel = org.mockito.Mockito.mock(PSRelationship.class);
    PSRelationshipConfig otherConfig = org.mockito.Mockito.mock(PSRelationshipConfig.class);
    when(otherConfig.isActiveAssemblyRelationship()).thenReturn(false);
    when(otherRel.getConfig()).thenReturn(otherConfig);
    when(otherRel.getDependent()).thenReturn(new PSLocator(10, 1));
    when(systemWs.loadRelationships(
            org.mockito.ArgumentMatchers.any(
                com.percussion.cms.objectstore.PSRelationshipFilter.class)))
        .thenReturn(List.of(aaRel, otherRel));
    when(idMapper.getString(org.mockito.ArgumentMatchers.any(PSLocator.class)))
        .thenReturn("dep-9");
    when(folderHelper.findItemPropertiesById("dep-9"))
        .thenReturn(itemProps("dep-9", "Slot Item", "/Sites/S", "percPage", "Draft"));
    when(idMapper.getContentId("dep-9")).thenReturn(9);

    Optional<List<PSDependencyDetail>> out = service.listDetails("42", "aa");

    assertTrue(out.isPresent());
    assertEquals(1, out.get().size());
    assertEquals("aa", out.get().get(0).getDimension());
    assertEquals(9, out.get().get(0).getContentId());
  }

  @Test
  void listDetailsCapsRowsAtMax() throws Exception {
    stubGuid("bulk");
    List<String> many = new java.util.ArrayList<>();
    for (int i = 0; i < 150; i++) {
      many.add("dep-" + i);
    }
    when(relationshipCataloger.findOwners(anyString(), anyString(), any(), any()))
        .thenReturn(many);
    java.util.concurrent.atomic.AtomicInteger seq = new java.util.concurrent.atomic.AtomicInteger(1);
    when(folderHelper.findItemPropertiesById(anyString()))
        .thenAnswer(
            invocation -> {
              String id = invocation.getArgument(0);
              return itemProps(id, "Bulk " + id, "/Sites/Bulk", "percPage", "Draft");
            });
    when(idMapper.getContentId(anyString())).thenAnswer(invocation -> seq.getAndIncrement());

    Optional<List<PSDependencyDetail>> out = service.listDetails("bulk", "outgoing");

    assertTrue(out.isPresent());
    assertEquals(
        IPSRelationshipSummaryService.MAX_DETAIL_ROWS, out.get().size());
  }

  /**
   * The live #6130 signal: {@code PSContentDesignWs.getItemGuid} throws {@code "Failed to get
   * locator for item id=..."} wrapping a cause that reports the requested design object {@code
   * "does not exist"}.
   */
  private static RuntimeException locatorFailure() {
    return new RuntimeException(
        "Failed to get locator for item id=708",
        new RuntimeException(
            "The requested design object of type"
                + " 'com.percussion.cms.objectstore.PSComponentSummary' for id '708' does not"
                + " exist."));
  }

  // ---- helpers ----

  private PSItemProperties itemProps(
      String id, String name, String path, String type, String status) {
    PSItemProperties props = new PSItemProperties();
    props.setId(id);
    props.setName(name);
    props.setPath(path);
    props.setType(type);
    props.setStatus(status);
    return props;
  }

  private IPSGuid stubGuid(String id) {
    IPSGuid guid = org.mockito.Mockito.mock(IPSGuid.class);
    when(idMapper.<String>getGuid(id)).thenReturn(guid);
    when(idMapper.getString(guid)).thenReturn(id);
    when(idMapper.getLocator(guid)).thenReturn(new PSLocator(0, 1));
    return guid;
  }

  private com.percussion.services.contentmgr.IPSNode stubNode(String name) {
    com.percussion.services.contentmgr.IPSNode node =
        org.mockito.Mockito.mock(com.percussion.services.contentmgr.IPSNode.class);
    try {
      when(node.getName()).thenReturn(name);
    } catch (javax.jcr.RepositoryException re) {
      throw new RuntimeException(re);
    }
    return node;
  }
}
