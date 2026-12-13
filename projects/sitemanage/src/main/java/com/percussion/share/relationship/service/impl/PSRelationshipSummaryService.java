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

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSRelationshipFilter;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.IPSRelationshipCataloger;
import com.percussion.share.dao.PSJcrNodeFinder;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.relationship.data.PSDependencyDetail;
import com.percussion.share.relationship.data.PSLocalDependencySummary;
import com.percussion.share.relationship.data.PSLocalDependencySummary.PSLocalDependencyLink;
import com.percussion.share.relationship.data.PSNodeRelationshipSummary;
import com.percussion.share.relationship.data.PSRelationshipSummary;
import com.percussion.share.relationship.data.PSRelationshipSummary.PSRelationshipTypeBucket;
import com.percussion.share.relationship.data.PSTaxonomySummary;
import com.percussion.share.relationship.service.IPSRelationshipSummaryService;
import com.percussion.share.relationship.service.RelationshipSummaryAbsence;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.system.IPSSystemWs;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;

/**
 * Default impl of {@link IPSRelationshipSummaryService}.
 *
 * <p>Backs onto the same plumbing the morning T074 spike pointed at:
 *
 * <ul>
 *   <li><strong>outgoing</strong> — {@link
 *       com.percussion.webservices.system.IPSSystemWs#findOwners} with a {@link
 *       PSRelationshipFilter} narrowed to the translation category.
 *   <li><strong>incoming</strong> — {@link
 *       com.percussion.webservices.system.IPSSystemWs#findDependents} with the same {@link
 *       PSRelationshipFilter}. The dependency view row reads "owners of me" / "incoming" — i.e.
 *       items that own the supplied item, computed via {@code findOwners} on the supplied item's
 *       dependents tree.
 *   <li><strong>reverse</strong> — incoming translation parents plus any inline-link parents from
 *       {@link IPSWidgetAssetRelationshipService#getLinkedPages}. Returned {@link
 *       IPSRelationshipCataloger}-style row ids are kept by relation type so the dependency view
 *       row carries an accurate per-type count.
 *   <li><strong>taxonomy</strong> — {@link PSJcrNodeFinder} on the item's JCR path. Path resolution
 *       is the rest-facade's responsibility (per the PR #1416 review; the resource resolves item-id
 *       to folder-path via {@code IPSPathService} before invoking this service so this dim accepts
 *       the path as input).
 *   <li><strong>local</strong> — {@link IPSWidgetAssetRelationshipService#getLocalAssets} + {@code
 *       getLinkedAssets} for the supplied page / template id.
 * </ul>
 *
 * <p>AuthZ follows the existing {@code PSObjectAcl} model: the supplied id must resolve via {@link
 * IPSIdMapper#getGuid} and the resolved guid must correspond to a content item the caller can read.
 * Failures return {@link Optional#empty()} so the JAX-RS resource can translate to HTTP 403 (per
 * {@code docs/ai-generated/release/security-review-992.md}). A collaborator that throws {@link
 * RuntimeException} for an unrelated reason (e.g. JCR transient outage) propagates the exception so
 * the framework can return 500 — the bot review on PR #1414/1415 confirmed that silently converting
 * infrastructure errors to 200-with-empty-data hides real bugs.
 *
 * <p>Concurrency: the service holds no mutable state of its own beyond the immutable injected
 * collaborators. The injected {@link PSJcrNodeFinder} is itself stateless once constructed; the
 * system-level facades ({@link com.percussion.webservices.system.IPSSystemWs}, {@link
 * IPSRelationshipCataloger}, {@link IPSWidgetAssetRelationshipService}) are documented thread-safe
 * by contract.
 *
 * @author Kilo (US8 / T092–T104)
 */
@PSSiteManageBean("relationshipSummaryService")
public class PSRelationshipSummaryService implements IPSRelationshipSummaryService {

  private static final Logger log = LogManager.getLogger(PSRelationshipSummaryService.class);

  private final IPSIdMapper idMapper;
  private final IPSSystemWs systemWs;
  private final IPSRelationshipCataloger relationshipCataloger;
  private final PSJcrNodeFinder jcrNodeFinder;
  private final IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  private final IPSFolderHelper folderHelper;

  /**
   * Spring primary ctor. All collaborators are required.
   *
   * <p>Constructs the {@link PSJcrNodeFinder} internally because it is not a Spring bean — see
   * issue #1419 follow-up. The pattern matches {@link
   * com.percussion.sitemanage.service.impl.PSSiteSectionService} and {@link
   * com.percussion.pagemanagement.dao.impl.PSPageDao}, both of which take {@link IPSContentMgr} in
   * their ctor and {@code new} up a finder scoped to {@link IPSPageService#PAGE_CONTENT_TYPE} /
   * {@code sys_title}.
   *
   * @param idMapper mapping guid-string &harr; {@link IPSGuid}; required.
   * @param systemWs the system-level web-services facade (used by the findDependents side of the
   *     cataloger path); required.
   * @param relationshipCataloger pre-existing typed wrapper over {@code systemWs.findOwners(...)};
   *     required. The {@code @Qualifier("relationshipCataloger")} is required to disambiguate from
   *     {@code contentItemDao} (which also implements {@link IPSRelationshipCataloger} via {@link
   *     com.percussion.share.dao.IPSContentItemDao}); see issue #1419.
   * @param contentMgr JCR content manager used to construct the {@link PSJcrNodeFinder}; required.
   * @param widgetAssetRelationshipService the AA / widget relationship service for local + linked
   *     assets; required.
   * @param folderHelper resolves dependent ids to operator-facing item properties (title, path,
   *     type, workflow state) for the drill-down; required.
   */
  @Autowired
  public PSRelationshipSummaryService(
      IPSIdMapper idMapper,
      IPSSystemWs systemWs,
      @Qualifier("relationshipCataloger") IPSRelationshipCataloger relationshipCataloger,
      IPSContentMgr contentMgr,
      IPSWidgetAssetRelationshipService widgetAssetRelationshipService,
      IPSFolderHelper folderHelper) {
    this(
        idMapper,
        systemWs,
        relationshipCataloger,
        new PSJcrNodeFinder(contentMgr, IPSPageService.PAGE_CONTENT_TYPE, "sys_title"),
        widgetAssetRelationshipService,
        folderHelper);
  }

  /**
   * Test-friendly ctor. Used by unit tests to inject a pre-built {@link PSJcrNodeFinder} (typically
   * a Mockito mock) directly without standing up a {@link IPSContentMgr} stub for {@code
   * createQuery} / {@code executeQuery}. Spring uses the {@code @Autowired} ctor above.
   *
   * @param idMapper mapping guid-string &harr; {@link IPSGuid}; required.
   * @param systemWs the system-level web-services facade; required.
   * @param relationshipCataloger pre-existing typed wrapper over {@code systemWs.findOwners(...)};
   *     required.
   * @param jcrNodeFinder JCR node finder for the taxonomy / site edges; required.
   * @param widgetAssetRelationshipService the AA / widget relationship service for local + linked
   *     assets; required.
   * @param folderHelper resolves dependent ids to operator-facing item properties; required.
   */
  PSRelationshipSummaryService(
      IPSIdMapper idMapper,
      IPSSystemWs systemWs,
      @Qualifier("relationshipCataloger") IPSRelationshipCataloger relationshipCataloger,
      PSJcrNodeFinder jcrNodeFinder,
      IPSWidgetAssetRelationshipService widgetAssetRelationshipService,
      IPSFolderHelper folderHelper) {
    this.idMapper = idMapper;
    this.systemWs = systemWs;
    this.relationshipCataloger = relationshipCataloger;
    this.jcrNodeFinder = jcrNodeFinder;
    this.widgetAssetRelationshipService = widgetAssetRelationshipService;
    this.folderHelper = folderHelper;
  }

  @Override
  public Optional<PSRelationshipSummary> summariseOutgoing(String itemId) {
    if (!isResolvable(itemId)) return Optional.empty();
    return summariseFromCataloger(
        itemId, PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION, Direction.OWNERS);
  }

  @Override
  public Optional<PSRelationshipSummary> summariseIncoming(String itemId) {
    if (!isResolvable(itemId)) return Optional.empty();
    // Per the typed DTO and the IPSRelationshipSummaryService contract, the incoming dimension
    // counts the items that are the dependents in translation / linkback relationships — that
    // is the owner side of those configurations — so we resolve via systemWs.findDependents
    // with the supplied item treated as the owner. The cataloger helper delegates to the
    // systemWs facade per the direction parameter; the single-argument cataloger path is the
    // OWNERS direction only.
    return summariseFromCataloger(
        itemId, PSRelationshipFilter.FILTER_CATEGORY_ACTIVE_ASSEMBLY, Direction.DEPENDENTS);
  }

  @Override
  public Optional<PSRelationshipSummary> summariseReverse(String itemId) {
    if (!isResolvable(itemId)) return Optional.empty();
    Optional<PSRelationshipSummary> byOwners =
        summariseFromCataloger(
            itemId, PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION, Direction.OWNERS);
    if (byOwners.isEmpty()) return Optional.empty();
    PSRelationshipSummary owners = byOwners.get();
    long extraParents = 0L;
    Map<String, Long> extraTypes = new HashMap<>();
    try {
      Set<String> linked = widgetAssetRelationshipService.getLinkedPages(itemId);
      if (linked != null) {
        extraParents += linked.size();
        extraTypes.merge("linkback", (long) linked.size(), Long::sum);
      }
    } catch (PSValidationException | PSNotFoundException e) {
      log.debug("Linked-pages lookup unavailable for {}: {}", itemId, e.getMessage());
    } catch (RuntimeException e) {
      // A missing-item signal here (e.g. the locator lookup behind getLinkedPages fails for
      // an id whose guid resolved but whose item no longer exists) is AuthZ-equivalent:
      // treat the linked-parents side as unavailable rather than 500. Genuine infra
      // failures still propagate so the framework returns 5xx (#6130).
      if (isAccessDenied(e) || isMissing(e)) {
        log.debug(
            "Linked-pages lookup found no resolvable item for {}: {}",
            itemId,
            e.getMessage());
      } else {
        throw e;
      }
    }
    long total = owners.getCount() + extraParents;
    Map<String, Long> merged = new HashMap<>();
    for (PSRelationshipTypeBucket bucket : owners.getByType()) {
      // Sum-with-existing semantic so a cataloger-sourced `linkback` count is preserved when the
      // linked-pages lookup yields its own `linkback` count. Map.putAll would overwrite; merge
      // (with Long::sum) is the safer operator.
      merged.merge(bucket.getType(), bucket.getCount(), Long::sum);
    }
    extraTypes.forEach((type, count) -> merged.merge(type, count, Long::sum));
    List<PSRelationshipTypeBucket> byType = new ArrayList<>();
    merged.forEach((type, count) -> byType.add(new PSRelationshipTypeBucket(type, count)));
    Collections.sort(byType, (a, b) -> Long.compare(b.getCount(), a.getCount()));
    return Optional.of(new PSRelationshipSummary(total, byType));
  }

  @Override
  public Optional<PSTaxonomySummary> summariseTaxonomy(String itemId) {
    if (!isResolvable(itemId)) return Optional.empty();
    // PSJcrNodeFinder is path-only. Explorer View → IA Relationships sends a
    // numeric content id or host-type-uuid GUID. Treating that string as a
    // JCR path made the finder throw, the consolidated /summary returned
    // empty, and REST translated that to HTTP 403 — Admin saw a permission
    // error on assets (#3811 / parent #2778).
    if (isContentIdOrGuid(itemId)) {
      return Optional.of(new PSTaxonomySummary(0L, Collections.emptyList()));
    }
    // Path-style ids still go through the finder. Path resolution from
    // content id remains a rest-facade follow-up.
    String path = itemId;
    List<com.percussion.services.contentmgr.IPSNode> children;
    try {
      children = jcrNodeFinder.find(path, Collections.emptyMap());
    } catch (RuntimeException e) {
      log.warn("Taxonomy lookup failed for {} at path {}: {}", itemId, path, e.getMessage());
      return Optional.empty();
    }
    List<String> paths = new ArrayList<>();
    if (children != null) {
      for (com.percussion.services.contentmgr.IPSNode n : children) {
        if (n != null) {
          try {
            paths.add(n.getName());
          } catch (javax.jcr.RepositoryException re) {
            log.debug("Node had no name; skipping: {}", re.getMessage());
          }
        }
      }
    }
    return Optional.of(new PSTaxonomySummary(paths.size(), paths));
  }

  @Override
  public Optional<PSLocalDependencySummary> summariseLocal(String itemId) {
    if (!isResolvable(itemId)) return Optional.empty();
    List<PSLocalDependencyLink> links = new ArrayList<>();
    try {
      Set<String> local = widgetAssetRelationshipService.getLocalAssets(itemId);
      if (local != null) {
        for (String assetId : local) {
          links.add(new PSLocalDependencyLink("local", assetId));
        }
      }
      Set<String> linked = widgetAssetRelationshipService.getLinkedAssets(itemId);
      if (linked != null) {
        for (String assetId : linked) {
          links.add(new PSLocalDependencyLink("linked", assetId));
        }
      }
    } catch (PSValidationException
        | IPSWidgetAssetRelationshipService.PSWidgetAssetRelationshipServiceException
        | RuntimeException e) {
      // Catch RuntimeException (covers PSNotFoundException, which extends PSRuntimeException) so a
      // transient infra failure (e.g. JCR outage) does not leak 500s to the JAX-RS layer when the
      // other dimension methods succeed. The local dimension intentionally traps to a 200 with
      // empty
      // links because there is no meaningful AuthZ-failure semantic on this surface.
      log.debug("Local-assets lookup unavailable for {}: {}", itemId, e.getMessage());
    }
    return Optional.of(new PSLocalDependencySummary(links.size(), links));
  }

  @Override
  public Optional<PSNodeRelationshipSummary> summarise(String itemId) {
    Optional<PSRelationshipSummary> out = summariseOutgoing(itemId);
    Optional<PSRelationshipSummary> in = summariseIncoming(itemId);
    Optional<PSTaxonomySummary> tax = summariseTaxonomy(itemId);
    Optional<PSLocalDependencySummary> loc = summariseLocal(itemId);
    Optional<PSRelationshipSummary> rev = summariseReverse(itemId);
    if (out.isEmpty() || in.isEmpty() || tax.isEmpty() || loc.isEmpty() || rev.isEmpty()) {
      return Optional.empty();
    }
    return Optional.of(
        new PSNodeRelationshipSummary(out.get(), in.get(), tax.get(), loc.get(), rev.get()));
  }

  @Override
  public RelationshipSummaryAbsence absence(String itemId) {
    if (itemId == null || itemId.isBlank()) {
      return RelationshipSummaryAbsence.NOT_FOUND;
    }
    try {
      idMapper.getGuid(itemId);
    } catch (RuntimeException e) {
      if (isAccessDenied(e)) {
        return RelationshipSummaryAbsence.FORBIDDEN;
      }
      return RelationshipSummaryAbsence.NOT_FOUND;
    }
    // Guid resolved, but a dimension still returned empty. Keep the historical
    // AuthZ contract (HTTP 403) rather than pretending the item is missing.
    return RelationshipSummaryAbsence.FORBIDDEN;
  }

  /**
   * Access denials are 403. Ordinary resolution failures ("not found", bad id) are not. Do not
   * match the substring {@code access} inside data-layer type names.
   */
  static boolean isAccessDenied(Throwable error) {
    for (Throwable current = error; current != null; current = current.getCause()) {
      String simple = current.getClass().getSimpleName().toLowerCase(Locale.ROOT);
      if (simple.contains("auth")
          || simple.contains("forbidden")
          || simple.contains("permission")
          || simple.contains("accessdenied")) {
        return true;
      }
      String message = current.getMessage();
      if (message != null) {
        String lower = message.toLowerCase(Locale.ROOT);
        if (lower.contains("access denied")
            || lower.contains("not authorized")
            || lower.contains("forbidden")
            || lower.contains("permission denied")) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * True when the error signals that the item itself does not (or no longer) exist, as opposed to
   * a genuine infrastructure failure. The canonical live signal is {@code PSContentDesignWs}
   * throwing {@code "Failed to get locator for item id=..."} whose cause reports that the
   * requested design object {@code "does not exist"} (#6130): the guid resolved, but there is no
   * item behind it. Must stay narrow — anything this misses still propagates as a 5xx, and
   * anything it over-matches downgrades a real outage to 403.
   */
  static boolean isMissing(Throwable error) {
    for (Throwable current = error; current != null; current = current.getCause()) {
      String simple = current.getClass().getSimpleName().toLowerCase(Locale.ROOT);
      if (simple.contains("notfound") || simple.contains("notexist")) {
        return true;
      }
      String message = current.getMessage();
      if (message != null) {
        String lower = message.toLowerCase(Locale.ROOT);
        if (lower.contains("does not exist")
            || lower.contains("does not exists")
            || lower.contains("not found")
            || lower.contains("no such")
            || lower.contains("failed to get locator")) {
          return true;
        }
      }
    }
    return false;
  }

  // ---------------------------------------------------------------------
  // helpers
  // ---------------------------------------------------------------------

  /**
   * Cheap id-resolution pre-check. Catches {@code null} / blank id-strings and unresolvable
   * guid-strings (e.g. random lookups on a private folder's content). Returns {@code false} if the
   * supplied id cannot be resolved to a guid the caller has read access to; the per-dimension
   * methods return {@link Optional#empty()} in that case.
   */
  private boolean isResolvable(String itemId) {
    if (itemId == null || itemId.isBlank()) return false;
    try {
      idMapper.getGuid(itemId);
      return true;
    } catch (RuntimeException e) {
      log.debug("Could not resolve id {}: {}", itemId, e.getMessage());
      return false;
    }
  }

  /**
   * True when {@code itemId} is a bare CMS content id or {@code host-type-uuid}
   * GUID. Those are not JCR paths.
   */
  static boolean isContentIdOrGuid(String itemId) {
    if (itemId == null) {
      return false;
    }
    String trimmed = itemId.trim();
    if (trimmed.isEmpty()) {
      return false;
    }
    if (trimmed.chars().allMatch(Character::isDigit)) {
      return true;
    }
    String[] parts = trimmed.split("-", -1);
    if (parts.length != 3) {
      return false;
    }
    for (String part : parts) {
      if (part.isEmpty() || !part.chars().allMatch(Character::isDigit)) {
        return false;
      }
    }
    return true;
  }

  @Override
  public Optional<List<PSDependencyDetail>> listDetails(String itemId, String dimension) {
    if (itemId == null || itemId.isBlank()) {
      throw new IllegalArgumentException("itemId is required");
    }
    if (dimension == null || !IPSRelationshipSummaryService.DETAIL_DIMENSIONS.contains(dimension)) {
      throw new IllegalArgumentException("Unknown dependency dimension: " + dimension);
    }
    if (!isResolvable(itemId)) return Optional.empty();
    Optional<List<String>> entries = dependencyEntries(itemId, dimension);
    if (entries.isEmpty()) return Optional.empty();
    List<PSDependencyDetail> rows = new ArrayList<>();
    // Dependents recur across slots, revisions, and owner/linked sources; collapse
    // repeats so the viewer renders one row per item (duplicate React keys and
    // Playwright locators otherwise collide on the same content id).
    Set<String> seen = new HashSet<>();
    for (String entry : entries.get()) {
      if (rows.size() >= IPSRelationshipSummaryService.MAX_DETAIL_ROWS) break;
      PSDependencyDetail row = toDetailRow(dimension, entry);
      if (row == null) continue;
      // Unit separator (U+001F) keeps ("ab", "c") distinct from ("a", "bc");
      // the key never leaves memory.
      String identity =
          row.getContentId() > 0
              ? "id:" + row.getContentId()
              : "path:" + row.getPath() + "\u001f" + row.getTitle();
      if (!seen.add(identity)) continue;
      rows.add(row);
    }
    return Optional.of(rows);
  }

  /**
   * Dependent references for one drill-down dimension: guid-strings for the relationship dims
   * (outgoing / incoming / aa / reverse), JCR node paths for taxonomy, asset-id strings for
   * local. Mirrors the AuthZ contract of the per-dimension summary methods: {@code
   * Optional.empty()} on id-resolution failure or read-access denial, genuine infrastructure
   * failures propagate.
   */
  private Optional<List<String>> dependencyEntries(String itemId, String dimension) {
    switch (dimension) {
      case "outgoing":
        return findOwnerIds(itemId, PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION);
      case "incoming":
        return findDependentIds(
            itemId, PSRelationshipFilter.FILTER_CATEGORY_ACTIVE_ASSEMBLY);
      case "reverse": {
        Optional<List<String>> owners =
            findOwnerIds(itemId, PSRelationshipFilter.FILTER_CATEGORY_TRANSLATION);
        if (owners.isEmpty()) return Optional.empty();
        return Optional.of(withLinkedPages(itemId, owners.get()));
      }
      case "aa":
        return findOwnedActiveAssemblyIds(itemId);
      case "taxonomy":
        return taxonomyEntryPaths(itemId);
      case "local":
        return localEntryIds(itemId);
      default:
        throw new IllegalArgumentException("Unknown dependency dimension: " + dimension);
    }
  }

  /**
   * Taxonomy drill-down entries: bare JCR child names resolved against the queried path —
   * taxonomy only serves path-style ids — so the caller receives full CMS paths. Entries that
   * already read as paths pass through untouched.
   */
  private Optional<List<String>> taxonomyEntryPaths(String itemId) {
    Optional<PSTaxonomySummary> tax = summariseTaxonomy(itemId);
    if (tax.isEmpty()) return Optional.empty();
    String base = itemId.endsWith("/") ? itemId.substring(0, itemId.length() - 1) : itemId;
    List<String> paths = new ArrayList<>();
    for (String node : tax.get().getNodes()) {
      if (node == null || node.isBlank()) continue;
      String name = node.trim();
      paths.add(name.startsWith("/") ? name : base + "/" + name);
    }
    return Optional.of(paths);
  }

  /** Local drill-down entries: linked asset ids for the supplied page / template. */
  private Optional<List<String>> localEntryIds(String itemId) {
    Optional<PSLocalDependencySummary> loc = summariseLocal(itemId);
    if (loc.isEmpty()) return Optional.empty();
    List<String> ids = new ArrayList<>();
    for (PSLocalDependencySummary.PSLocalDependencyLink link : loc.get().getLinks()) {
      if (link != null && link.getTargetId() != null && !link.getTargetId().isBlank()) {
        ids.add(link.getTargetId());
      }
    }
    return Optional.of(ids);
  }

  /**
   * Owner ids plus linked-page parents for the drill-down {@code reverse} dimension. Mirrors the
   * {@link #summariseReverse} trap: a missing/unreadable linked-pages side degrades to the
   * owners; genuine infrastructure failures propagate.
   */
  private List<String> withLinkedPages(String itemId, List<String> owners) {
    List<String> ids = new ArrayList<>(owners);
    try {
      Set<String> linked = widgetAssetRelationshipService.getLinkedPages(itemId);
      if (linked != null) ids.addAll(linked);
    } catch (PSValidationException | PSNotFoundException e) {
      log.debug("Linked-pages lookup unavailable for {}: {}", itemId, e.getMessage());
    } catch (RuntimeException e) {
      if (isAccessDenied(e) || isMissing(e)) {
        log.debug(
            "Linked-pages lookup found no resolvable item for {}: {}", itemId, e.getMessage());
      } else {
        throw e;
      }
    }
    return ids;
  }

  /**
   * One drill-down row for a dependent reference. Taxonomy entries are JCR node paths and
   * resolve via {@code findItemProperties(path)}; every other dimension carries an id that
   * resolves via {@code findItemPropertiesById}. Unresolvable rows are skipped (debug-logged)
   * so one unreadable dependent never blanks the whole dimension — the same per-row leniency
   * the search surface applies.
   */
  private PSDependencyDetail toDetailRow(String dimension, String entry) {
    if (entry == null || entry.isBlank()) return null;
    try {
      PSItemProperties props =
          "taxonomy".equals(dimension)
              ? folderHelper.findItemProperties(entry.trim())
              : folderHelper.findItemPropertiesById(entry.trim());
      if (props == null) return null;
      String title = firstNonBlank(props.getSummary(), props.getName(), "");
      return new PSDependencyDetail(
          dimension,
          safeContentId(props.getId()),
          title,
          props.getPath(),
          props.getType(),
          props.getStatus());
    } catch (Exception e) {
      log.debug("Dependency detail row unresolvable for {} ({}): {}", entry, dimension, e.getMessage());
      return null;
    }
  }

  private int safeContentId(String id) {
    if (id == null || id.isBlank()) return 0;
    try {
      return idMapper.getContentId(id);
    } catch (RuntimeException e) {
      return 0;
    }
  }

  private static String firstNonBlank(String... values) {
    if (values != null) {
      for (String value : values) {
        if (value != null && !value.isBlank()) return value;
      }
    }
    return "";
  }

  /**
   * Owned Active Assembly dependents for the drill-down {@code aa} dimension: the items linked
   * from the supplied item through owned AA relationships (the server-side counterpart of the
   * host-known AA-link count).
   */
  private Optional<List<String>> findOwnedActiveAssemblyIds(String itemId) {
    int contentId;
    try {
      contentId = idMapper.getContentId(itemId);
    } catch (RuntimeException e) {
      log.debug("Could not resolve id {}: {}", itemId, e.getMessage());
      return Optional.empty();
    }
    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setOwnerId(contentId);
    final List<PSRelationship> loaded;
    try {
      loaded = systemWs.loadRelationships(filter);
    } catch (Exception e) {
      if (isAccessDenied(e) || isMissing(e)) {
        log.debug(
            "Active Assembly lookup found no resolvable item for {}: {}", itemId, e.getMessage());
        return Optional.empty();
      }
      if (e instanceof RuntimeException re) throw re;
      throw new IllegalStateException(e);
    }
    List<String> ids = new ArrayList<>();
    if (loaded != null) {
      for (PSRelationship rel : loaded) {
        if (rel == null || rel.getConfig() == null) continue;
        if (!rel.getConfig().isActiveAssemblyRelationship()) continue;
        if (rel.getDependent() == null) continue;
        try {
          ids.add(idMapper.getString(rel.getDependent()));
        } catch (RuntimeException e) {
          log.debug("Skipping unresolvable AA dependent for {}: {}", itemId, e.getMessage());
        }
      }
    }
    return Optional.of(ids);
  }

  /**
   * Owner-side ids with the same failure contract as {@link #summariseFromCataloger}: {@code
   * Optional.empty()} on resolution failure / access denial, genuine failures propagate.
   */
  private Optional<List<String>> findOwnerIds(String itemId, String category) {
    try {
      List<String> rows = relationshipCataloger.findOwners(itemId, category, null, null);
      return Optional.of(rows == null ? List.of() : rows);
    } catch (RuntimeException e) {
      if (isAccessDenied(e) || isMissing(e)) {
        log.debug(
            "Relationship summary lookup found no resolvable item for {} ({}): {}",
            itemId,
            category,
            e.getMessage());
        return Optional.empty();
      }
      log.warn(
          "Relationship summary lookup failed for {} ({}): {}", itemId, category, e.getMessage());
      throw e;
    }
  }

  /** Dependent-side ids with the same failure contract as {@link #findOwnerIds}. */
  private Optional<List<String>> findDependentIds(String itemId, String category) {
    try {
      return Optional.of(findDependentsByCategory(itemId, category));
    } catch (RuntimeException e) {
      if (isAccessDenied(e) || isMissing(e)) {
        log.debug(
            "Relationship summary lookup found no resolvable item for {} ({}): {}",
            itemId,
            category,
            e.getMessage());
        return Optional.empty();
      }
      log.warn(
          "Relationship summary lookup failed for {} ({}): {}", itemId, category, e.getMessage());
      throw e;
    }
  }

  /**
   * Build a per-type summary by delegating to the underlying {@link
   * com.percussion.webservices.system.IPSSystemWs#findOwners} (OWNERS) or {@link
   * com.percussion.webservices.system.IPSSystemWs#findDependents} (DEPENDENTS) calls.
   *
   * <p>Returns {@link Optional#empty()} when the id cannot be resolved to a readable item: either
   * the pre-check fails or a downstream collaborator reports the item as missing / access-denied
   * (e.g. {@code PSContentDesignWs} throws {@code "Failed to get locator for item id=..."} for a
   * guid that resolves but whose item no longer exists — #6130). Only genuine infrastructure
   * failures (e.g. caller cannot read the item for an unexpected reason, JCR outage) propagate as
   * {@link RuntimeException} so the framework can return 500. The bot review on PR #1414/1415
   * flagged the previous empty-summary fallback as masking AuthZ as 200 — this method still
   * propagates real infra exceptions; the caller is expected to surface them.
   *
   * @param itemId the content id or guid-string of the item.
   * @param category the {@link PSRelationshipFilter} category to scope the lookup.
   * @param direction OWNERS walks up the parents (incoming from item's POV); DEPENDENTS walks down
   *     the children.
   */
  private Optional<PSRelationshipSummary> summariseFromCataloger(
      String itemId, String category, Direction direction) {
    List<PSRelationshipTypeBucket> byType = new ArrayList<>();
    long count = 0L;
    try {
      List<String> rows =
          direction == Direction.OWNERS
              ? relationshipCataloger.findOwners(itemId, category, null, null)
              : findDependentsByCategory(itemId, category);
      if (rows != null && !rows.isEmpty()) {
        count += rows.size();
        byType.add(new PSRelationshipTypeBucket(normaliseCategoryLabel(category), rows.size()));
      }
    } catch (RuntimeException e) {
      if (isAccessDenied(e) || isMissing(e)) {
        // Id-resolution failure or read-access denial one step downstream of the guid
        // pre-check: surface as empty so the adaptor maps to HTTP 403, with no ERROR log.
        log.debug(
            "Relationship summary lookup found no resolvable item for {} ({}): {}",
            itemId,
            category,
            e.getMessage());
        return Optional.empty();
      }
      // Surface the exception to the framework so the JAX-RS layer emits a 5xx. The dependency
      // viewer treats this as a real error and the operator investigates via the application log.
      log.warn(
          "Relationship summary lookup failed for {} ({}): {}", itemId, category, e.getMessage());
      throw e;
    }
    Collections.sort(byType, (a, b) -> Long.compare(b.getCount(), a.getCount()));
    return Optional.of(new PSRelationshipSummary(count, byType));
  }

  /**
   * Resolve the supplied itemId's dependent rows through {@link IPSSystemWs#findDependents}. Used
   * by the incoming dimension only; the per-owner query goes through {@link
   * IPSRelationshipCataloger#findOwners}.
   *
   * <p>Does not catch {@link RuntimeException} itself; the caller ({@link
   * #summariseFromCataloger}) classifies the failure — a missing item surfaces as empty
   * (AuthZ-equivalent, HTTP 403 via the adaptor) while genuine infra failures propagate as a 5xx.
   * The bot review on PR #1416 confirmed this contract — silent fallback to empty list is reserved
   * for the taxonomy / local dimensions where empty result is the documented AuthZ semantic.
   */
  private List<String> findDependentsByCategory(String itemId, String category) {
    IPSGuid guid = idMapper.getGuid(itemId);
    PSRelationshipFilter filter = new PSRelationshipFilter();
    filter.setCategory(category);
    // The dependent side of the supplied item: items owned by the supplied item in this
    // configuration. The filter narrows the dependent side to the supplied item's guid via
    // PSLocator so findDependents returns only those dependents of the supplied item.
    filter.setOwner(idMapper.getLocator(guid));
    var rows = systemWs.findDependents(guid, filter);
    if (rows == null) return java.util.Collections.emptyList();
    return rows.stream().map(idMapper::getString).collect(java.util.stream.Collectors.toList());
  }

  /**
   * Strip the internal {@code rs_} prefix used by {@link
   * com.percussion.design.objectstore.PSRelationshipConfig} for its category ids so the dependency
   * view does not display {@code rs_translation} to operators.
   */
  private static String normaliseCategoryLabel(String category) {
    if (category == null) return null;
    if (category.startsWith("rs_")) {
      return category.substring(3);
    }
    return category;
  }

  /** OWNERS walks up the parents; DEPENDENTS walks down the children. */
  private enum Direction {
    OWNERS,
    DEPENDENTS
  }
}
