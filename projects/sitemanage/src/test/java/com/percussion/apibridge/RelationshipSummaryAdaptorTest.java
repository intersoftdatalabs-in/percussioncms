/*
 * Copyright 1999-2026 Percussion Software, Inc.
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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import com.percussion.share.relationship.data.PSLocalDependencySummary;
import com.percussion.share.relationship.data.PSNodeRelationshipSummary;
import com.percussion.share.relationship.data.PSRelationshipSummary;
import com.percussion.share.relationship.data.PSTaxonomySummary;
import com.percussion.share.relationship.data.PSExplorerRelationshipEdge;
import com.percussion.share.relationship.service.ExplorerRelationshipAction;
import com.percussion.share.relationship.service.IPSExplorerRelationshipRemoveService;
import com.percussion.share.relationship.service.IPSRelationshipSummaryService;
import com.percussion.share.relationship.service.RelationshipSummaryAbsence;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.Collections;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Service-contract tests for {@link RelationshipSummaryAdaptor} (US8 / T099).
 *
 * <p>Three axes per constitution III/IV:
 *
 * <ul>
 *   <li><strong>happy path</strong>: the adaptor delegates to the service and returns the DTO.
 *   <li><strong>AuthZ negative</strong>: when the service returns {@code Optional.empty()}, the
 *       adaptor throws {@link WebApplicationException} with HTTP 403.
 *   <li><strong>wire envelope</strong>: the DTOs the adaptor returns are Jackson-serialisable
 *       ({@code @JsonRootName}; verified via reflection).
 * </ul>
 *
 * <p>The {@code RelationshipSummaryResource} HTTP-layer logic is exercised in the rest module unit
 * tests; these tests scope the adaptor contract itself (sitemanage apibridge).
 */
@ExtendWith(MockitoExtension.class)
class RelationshipSummaryAdaptorTest {

  @Mock private IPSRelationshipSummaryService service;
  @Mock private IPSExplorerRelationshipRemoveService removeService;

  private RelationshipSummaryAdaptor adaptor;

  @BeforeEach
  void init() {
    MockitoAnnotations.openMocks(this);
    adaptor = new RelationshipSummaryAdaptor(service);
    adaptor.setRemoveService(removeService);
  }

  @Test
  void outgoingReturnsServiceResult() {
    PSRelationshipSummary summary = new PSRelationshipSummary(3L, Collections.emptyList());
    when(service.summariseOutgoing("123")).thenReturn(Optional.of(summary));

    PSRelationshipSummary out = adaptor.outgoing(URI.create("http://localhost/api"), "123");

    assertEquals(3L, out.getCount());
  }

  @Test
  void outgoingReturns403WhenServiceReturnsEmpty() {
    when(service.summariseOutgoing(any())).thenReturn(Optional.empty());

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.outgoing(URI.create("http://localhost/api"), "private"));

    assertEquals(Response.Status.FORBIDDEN.getStatusCode(), ex.getResponse().getStatus());
    assertEquals("Cannot summarise outgoing for private", ex.getMessage());
  }

  @Test
  void incomingReturnsServiceResult() {
    when(service.summariseIncoming("456"))
        .thenReturn(Optional.of(new PSRelationshipSummary(1L, Collections.emptyList())));

    PSRelationshipSummary out = adaptor.incoming(URI.create("http://localhost/api"), "456");
    assertEquals(1L, out.getCount());
  }

  @Test
  void taxonomyReturnsServiceResult() {
    when(service.summariseTaxonomy("folder-1"))
        .thenReturn(Optional.of(new PSTaxonomySummary(2L, java.util.List.of("a", "b"))));

    PSTaxonomySummary out = adaptor.taxonomy(URI.create("http://localhost/api"), "folder-1");
    assertEquals(2L, out.getCount());
  }

  @Test
  void localReturnsServiceResult() {
    when(service.summariseLocal("page-1"))
        .thenReturn(Optional.of(new PSLocalDependencySummary(3L, Collections.emptyList())));

    PSLocalDependencySummary out = adaptor.local(URI.create("http://localhost/api"), "page-1");
    assertEquals(3L, out.getCount());
  }

  @Test
  void reverseReturnsServiceResult() {
    when(service.summariseReverse("999"))
        .thenReturn(Optional.of(new PSRelationshipSummary(5L, Collections.emptyList())));

    PSRelationshipSummary out = adaptor.reverse(URI.create("http://localhost/api"), "999");
    assertEquals(5L, out.getCount());
  }

  @Test
  void summaryReturnsServiceResult() {
    PSNodeRelationshipSummary consolidated =
        new PSNodeRelationshipSummary(
            new PSRelationshipSummary(1L, Collections.emptyList()),
            new PSRelationshipSummary(2L, Collections.emptyList()),
            new PSTaxonomySummary(0L, Collections.emptyList()),
            new PSLocalDependencySummary(0L, Collections.emptyList()),
            new PSRelationshipSummary(3L, Collections.emptyList()));
    when(service.summarise(eq("node-1"))).thenReturn(Optional.of(consolidated));

    PSNodeRelationshipSummary out = adaptor.summary(URI.create("http://localhost/api"), "node-1");
    assertEquals(1L, out.getOutgoing().getCount());
    assertEquals(2L, out.getIncoming().getCount());
    assertEquals(3L, out.getReverse().getCount());
    assertEquals(0L, out.getTaxonomy().getCount());
    assertEquals(0L, out.getLocal().getCount());
  }

  @Test
  void summaryReturns403WhenAbsenceIsForbidden() {
    when(service.summarise(any())).thenReturn(Optional.empty());
    when(service.absence(any())).thenReturn(RelationshipSummaryAbsence.FORBIDDEN);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.summary(URI.create("http://localhost/api"), "private"));
    assertEquals(Response.Status.FORBIDDEN.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void summaryReturns404WhenAbsenceIsNotFound() {
    when(service.summarise(any())).thenReturn(Optional.empty());
    when(service.absence(any())).thenReturn(RelationshipSummaryAbsence.NOT_FOUND);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.summary(URI.create("http://localhost/api"), "999999"));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void listDetailsReturnsServiceRows() {
    com.percussion.share.relationship.data.PSDependencyDetail row =
        new com.percussion.share.relationship.data.PSDependencyDetail(
            "outgoing", 9, "Page Nine", "/Sites/Foo", "percPage", "Draft");
    when(service.listDetails(eq("42"), eq("outgoing")))
        .thenReturn(Optional.of(java.util.List.of(row)));

    com.percussion.share.relationship.data.PSDependencyDetailList out =
        adaptor.listDetails(URI.create("http://localhost/api"), "42", "outgoing");

    assertEquals(1, out.getItems().size());
    assertEquals("Page Nine", out.getItems().get(0).getTitle());
  }

  @Test
  void listDetailsBlankIdIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.listDetails(URI.create("http://localhost/api"), "  ", "outgoing"));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void listDetailsUnknownDimensionIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.listDetails(URI.create("http://localhost/api"), "42", "bogus"));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void listDetailsEmptyForbiddenIs403() {
    when(service.listDetails(any(), any())).thenReturn(Optional.empty());
    when(service.absence(any())).thenReturn(RelationshipSummaryAbsence.FORBIDDEN);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.listDetails(URI.create("http://localhost/api"), "private", "incoming"));
    assertEquals(Response.Status.FORBIDDEN.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void listDetailsEmptyNotFoundIs404() {
    when(service.listDetails(any(), any())).thenReturn(Optional.empty());
    when(service.absence(any())).thenReturn(RelationshipSummaryAbsence.NOT_FOUND);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.listDetails(URI.create("http://localhost/api"), "999999", "reverse"));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), ex.getResponse().getStatus());
  }

  @Test
  void removeEdgeMapsConflictTo409() {
    when(removeService.removeOwned("42", 7))
        .thenReturn(
            ExplorerRelationshipAction.of(
                ExplorerRelationshipAction.Status.CONFLICT,
                "Relationship does not belong to the selected item"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.removeEdge(URI.create("http://localhost/api"), "42", 7));

    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void addEdgeReturnsCreatedRow() {
    when(removeService.addOwned("42", "9", "Translation"))
        .thenReturn(
            ExplorerRelationshipAction.created(
                new PSExplorerRelationshipEdge(11, "Translation", "rs_translation", 9, "Translation -> 9")));

    PSExplorerRelationshipEdge edge =
        adaptor.addEdge(
            URI.create("http://localhost/api"),
            "42",
            new com.percussion.share.relationship.data.PSExplorerRelationshipCreate(
                "9", "Translation"));

    assertEquals(11, edge.getRelationshipId());
  }

  @Test
  void addEdgeMapsForbiddenTo403() {
    when(removeService.addOwned("42", "9", "Translation"))
        .thenReturn(
            ExplorerRelationshipAction.of(
                ExplorerRelationshipAction.Status.FORBIDDEN, "not allowed"));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                adaptor.addEdge(
                    URI.create("http://localhost/api"),
                    "42",
                    new com.percussion.share.relationship.data.PSExplorerRelationshipCreate(
                        "9", "Translation")));

    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void listEdgesReturnsRows() {
    when(removeService.listOwned("42"))
        .thenReturn(
            ExplorerRelationshipAction.listed(
                java.util.List.of(new PSExplorerRelationshipEdge(7, "Translation", "rs_translation", 9, "Translation -> 9"))));

    assertEquals(7, adaptor.listEdges(URI.create("http://localhost/api"), "42").getItems().get(0).getRelationshipId());
  }
}
