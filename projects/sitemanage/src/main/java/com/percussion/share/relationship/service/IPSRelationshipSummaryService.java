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
package com.percussion.share.relationship.service;

import com.percussion.share.relationship.data.PSDependencyDetail;
import com.percussion.share.relationship.data.PSLocalDependencySummary;
import com.percussion.share.relationship.data.PSNodeRelationshipSummary;
import com.percussion.share.relationship.data.PSRelationshipSummary;
import com.percussion.share.relationship.data.PSTaxonomySummary;

/**
 * Produces the per-node relationship summary served as endpoints 1, 2, 4, 5, 6, and 7 of the modern
 * Content Explorer's REST API.
 *
 * <p>Backed by:
 *
 * <ul>
 *   <li>{@code IPSSystemWs#findOwners(...)} / {@code findDependents(...)} — translation / linkback
 *       ownership chain;
 *   <li>{@code PSJcrNodeFinder#find(...)} — taxonomy / site edges;
 *   <li>{@code IPSWidgetAssetRelationshipService#getLocalAssets(...)} + {@code getLinkedPages(...)}
 *       + {@code getLinkedAssets(...)} — local page-assembly edges.
 * </ul>
 *
 * <p>AuthZ is enforced server-side per the existing {@code PSObjectAcl} model; calls over the REST
 * façade that cannot resolve the caller's identity or whose {@code accessLevel} is below {@code
 * READ} on the supplied item are answered with {@link java.util.Optional#empty()} so the JAX-RS
 * resource can translate to a 403 (per {@code docs/ai-generated/release/security-review-992.md}
 * §"US8 amendment").
 *
 * <p>The interface is read-only on purpose: the 8.2 surface uses it solely for the dependency
 * viewer; if a later spec needs write operations (e.g. reassign taxonomy nodes), it would land in a
 * sibling interface rather than grow this one.
 *
 * <p>Thread-safety: callers may share a single instance across threads; the impl holds no mutable
 * state of its own.
 *
 * @author Kilo (US8 / T092–T104)
 */
public interface IPSRelationshipSummaryService {

  /**
   * Dependency dimensions the item-level drill-down ({@link #listDetails}) serves. The six
   * DependencyViewer rows; {@code aa} lists the items linked from the supplied item through
   * owned Active Assembly relationships.
   */
  java.util.Set<String> DETAIL_DIMENSIONS =
      java.util.Set.of("outgoing", "incoming", "aa", "taxonomy", "local", "reverse");

  /** Maximum rows returned per dimension by {@link #listDetails}. */
  int MAX_DETAIL_ROWS = 100;

  /**
   * Counts the outgoing relationships for the supplied item, optionally restricted to a single
   * relationship config name.
   *
   * @param itemId the content id or guid-string of the item, never blank.
   * @return a non-null summary (count &ge; 0); {@code Optional.empty()} if the supplied id cannot
   *     be resolved to a guid the caller has read access to.
   */
  java.util.Optional<PSRelationshipSummary> summariseOutgoing(String itemId);

  /**
   * Counts the incoming relationships for the supplied item.
   *
   * @param itemId the content id or guid-string of the item, never blank.
   * @return non-null summary or {@code Optional.empty()} on AuthZ denial.
   */
  java.util.Optional<PSRelationshipSummary> summariseIncoming(String itemId);

  /**
   * Counts the taxonomy / site edges incident on the supplied item.
   *
   * @param itemId the content id or guid-string of the item, never blank.
   * @return non-null summary or {@code Optional.empty()} on AuthZ denial.
   */
  java.util.Optional<PSTaxonomySummary> summariseTaxonomy(String itemId);

  /**
   * Counts the local (page-assembly) assets incident on the supplied item.
   *
   * @param itemId the content id or guid-string of the page / template, never blank.
   * @return non-null summary or {@code Optional.empty()} on AuthZ denial.
   */
  java.util.Optional<PSLocalDependencySummary> summariseLocal(String itemId);

  /**
   * Counts the reverse (parents + inline-link parents) for the supplied item.
   *
   * @param itemId the content id or guid-string of the item, never blank.
   * @return non-null summary or {@code Optional.empty()} on AuthZ denial.
   */
  java.util.Optional<PSRelationshipSummary> summariseReverse(String itemId);

  /**
   * The consolidated summary that the JAX-RS resource serves as endpoint #7.
   *
   * @param itemId the content id or guid-string of the item, never blank.
   * @return non-null consolidated summary or {@code Optional.empty()} on AuthZ denial.
   */
  java.util.Optional<PSNodeRelationshipSummary> summarise(String itemId);

  /**
   * Item-level rows for one dependency dimension — the DependencyViewer drill-down (#8114).
   *
   * @param itemId the content id or guid-string of the item, never blank.
   * @param dimension one of {@link #DETAIL_DIMENSIONS}, never blank.
   * @return non-null detail rows (possibly empty — an empty graph is not an error);
   *     {@code Optional.empty()} on AuthZ denial / id-resolution failure.
   * @throws IllegalArgumentException on a blank item id or an unknown dimension so the REST
   *     façade can translate to HTTP 400.
   */
  java.util.Optional<java.util.List<PSDependencyDetail>> listDetails(
      String itemId, String dimension);

  /**
   * Classifies an absent consolidated summary so the REST façade can map HTTP 404 vs 403 (#4751).
   *
   * <p>Blank ids and guid-resolution failures that are not access denials are {@link
   * RelationshipSummaryAbsence#NOT_FOUND}. Access-denied resolution failures, and ids that resolve
   * but still yield {@link java.util.Optional#empty()} from {@link #summarise(String)}, are {@link
   * RelationshipSummaryAbsence#FORBIDDEN}.
   *
   * @param itemId content id or guid string; may be blank
   * @return never {@code null}
   */
  RelationshipSummaryAbsence absence(String itemId);
}
