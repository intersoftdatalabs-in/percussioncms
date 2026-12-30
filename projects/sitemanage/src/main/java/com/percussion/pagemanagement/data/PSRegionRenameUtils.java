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
package com.percussion.pagemanagement.data;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import net.htmlparser.jericho.Attribute;
import net.htmlparser.jericho.Source;
import net.htmlparser.jericho.StartTag;
import org.apache.commons.lang3.StringUtils;

/**
 * Server-side region-rename support for template saves (issue #9582, residual of #9570).
 *
 * <p>The Design Template Layout Editor rewrites a renamed region's own template references (its
 * {@code regionId}, start-tag {@code id}, direct {@code #region(...)} placeholders, legacy {@code
 * id} attribute and template widget associations) atomically on the client, but pages store their
 * own region branches and widget associations keyed by the template region id. Assembly merges a
 * page branch into the template tree by exact region id ({@code PSAbstractMergedRegionTree}), so a
 * template region rename that reached the server without migrating page branches silently orphaned
 * every page-placed widget in that region.
 *
 * <p>This utility owns the two halves of the server-side fix:
 *
 * <ul>
 *   <li>{@link #detectRegionRenames(PSRegionTree, PSRegionTree)} compares the stored template tree
 *       with the tree being saved and pairs removed region ids with added region ids that are
 *       renames of the same region node. Pairing is structural: a region's normalized signature
 *       (CSS class, end tag, non-identity attributes, normalized start tag and code children,
 *       descendant structure and template widget association ids, ignoring its own id) must match
 *       uniquely, or — when several identical empty regions make signatures indistinguishable — the
 *       tree position must match uniquely. A sole remaining removed/added pair is paired by
 *       elimination, covering a rename saved together with small edits to that same region.
 *       Removals that cannot be paired confidently while additions exist are reported as ambiguous
 *       so the caller can refuse the save instead of guessing. Pure additions and pure deletions
 *       are never reported as renames.
 *   <li>{@link #applyRegionRenames(PSRegionBranches, Map)} rewrites a page's stored branches in
 *       place: region ids (including nested branch regions), the {@code id} attribute of each
 *       renamed region's own first start tag, legacy {@code id} attributes, {@code #region(...)}
 *       macro first arguments in code children, and region-widget association keys. Nesting,
 *       widgets and CSS classes are preserved verbatim. Applying the same renames twice is a no-op
 *       the second time (idempotent).
 * </ul>
 */
public final class PSRegionRenameUtils {

  private PSRegionRenameUtils() {}

  /**
   * Region-id charset the layout editor enforces ({@code /^[A-Za-z][A-Za-z0-9_.-]*$/} in
   * {@code pageTemplateLayoutModel.ts}). A rename target outside this charset is never written
   * into a start-tag attribute or a {@code #region(...)} macro: detection reports it as ambiguous
   * instead, and {@link #applyRegionRenames} ignores it, so a hand-crafted save cannot inject
   * markup/Velocity through a new region id.
   */
  private static final Pattern SAFE_REGION_ID = Pattern.compile("[A-Za-z][A-Za-z0-9_.-]*");

  private static boolean isSafeRegionId(String regionId) {
    return regionId != null && SAFE_REGION_ID.matcher(regionId).matches();
  }

  /** Outcome of comparing a stored template tree with the tree being saved. */
  public static final class RenameDetection {
    private final Map<String, String> renames;
    private final Set<String> ambiguousRemovedIds;

    private RenameDetection(Map<String, String> renames, Set<String> ambiguousRemovedIds) {
      this.renames = Collections.unmodifiableMap(new LinkedHashMap<>(renames));
      this.ambiguousRemovedIds =
          Collections.unmodifiableSet(new LinkedHashSet<>(ambiguousRemovedIds));
    }

    /** Old region id → new region id for confidently paired renames, in old-tree order. */
    public Map<String, String> getRenames() {
      return renames;
    }

    /**
     * Removed region ids that could not be paired confidently while added regions exist. Callers
     * that find page branches referencing these ids must refuse the save (or otherwise avoid
     * silently orphaning that page content) rather than guessing a pairing.
     */
    public Set<String> getAmbiguousRemovedIds() {
      return ambiguousRemovedIds;
    }

    public boolean hasRenamesOrAmbiguous() {
      return !renames.isEmpty() || !ambiguousRemovedIds.isEmpty();
    }
  }

  private static final class RegionInfo {
    private final String id;
    private final String path;
    private final String signature;

    RegionInfo(String id, String path, String signature) {
      this.id = id;
      this.path = path;
      this.signature = signature;
    }
  }

  /**
   * Detects region renames between the stored template tree and the tree being saved. Either tree
   * (or its root region) may be {@code null}, in which case no renames are reported.
   */
  public static RenameDetection detectRegionRenames(PSRegionTree oldTree, PSRegionTree newTree) {
    if (oldTree == null
        || newTree == null
        || oldTree.getRootRegion() == null
        || newTree.getRootRegion() == null) {
      return new RenameDetection(Map.of(), Set.of());
    }
    var oldInfos = collectRegions(oldTree);
    var newInfos = collectRegions(newTree);
    var oldById = indexById(oldInfos);
    var newById = indexById(newInfos);
    var removed = new ArrayList<RegionInfo>();
    for (var info : oldInfos) {
      if (!newById.containsKey(info.id) && oldById.get(info.id) == info) {
        removed.add(info);
      }
    }
    var added = new ArrayList<RegionInfo>();
    for (var info : newInfos) {
      if (!oldById.containsKey(info.id) && newById.get(info.id) == info) {
        added.add(info);
      }
    }
    if (removed.isEmpty() || added.isEmpty()) {
      // Pure deletions and pure additions are not renames.
      return new RenameDetection(Map.of(), Set.of());
    }

    var renames = new LinkedHashMap<String, String>();
    var removedById = new LinkedHashMap<String, RegionInfo>();
    removed.forEach(info -> removedById.put(info.id, info));
    var addedById = new LinkedHashMap<String, RegionInfo>();
    added.forEach(info -> addedById.put(info.id, info));
    pairByUniqueSignature(removedById, addedById, renames);
    pairByUniquePath(removedById, addedById, renames);
    if (removedById.size() == 1 && addedById.size() == 1) {
      var oldInfo = removedById.values().iterator().next();
      var newInfo = addedById.values().iterator().next();
      renames.put(oldInfo.id, newInfo.id);
      removedById.clear();
      addedById.clear();
    }
    // Report renames in old-tree traversal order regardless of the pairing stage that found them.
    var ordered = new LinkedHashMap<String, String>();
    for (var info : removed) {
      var newId = renames.get(info.id);
      if (newId != null) {
        ordered.put(info.id, newId);
      }
    }
    var ambiguous = new LinkedHashSet<>(removedById.keySet());
    var orderedIterator = ordered.entrySet().iterator();
    while (orderedIterator.hasNext()) {
      var entry = orderedIterator.next();
      if (!isSafeRegionId(entry.getValue())) {
        orderedIterator.remove();
        ambiguous.add(entry.getKey());
      }
    }
    return new RenameDetection(ordered, ambiguous);
  }

  /** Pairs removed/added regions whose normalized signature matches uniquely on both sides. */
  private static void pairByUniqueSignature(
      Map<String, RegionInfo> removedById,
      Map<String, RegionInfo> addedById,
      Map<String, String> renames) {
    var removedBySignature = groupBySignature(removedById);
    var addedBySignature = groupBySignature(addedById);
    var pairs = new ArrayList<String[]>();
    for (var entry : removedBySignature.entrySet()) {
      var removedGroup = entry.getValue();
      var addedGroup = addedBySignature.get(entry.getKey());
      if (removedGroup.size() == 1 && addedGroup != null && addedGroup.size() == 1) {
        pairs.add(new String[] {removedGroup.get(0).id, addedGroup.get(0).id});
      }
    }
    pairs.forEach(
        pair -> {
          renames.put(pair[0], pair[1]);
          removedById.remove(pair[0]);
          addedById.remove(pair[1]);
        });
  }

  /** Pairs remaining removed/added regions occupying the same unique tree position. */
  private static void pairByUniquePath(
      Map<String, RegionInfo> removedById,
      Map<String, RegionInfo> addedById,
      Map<String, String> renames) {
    var removedByPath = new LinkedHashMap<String, List<RegionInfo>>();
    removedById
        .values()
        .forEach(
            info -> removedByPath.computeIfAbsent(info.path, k -> new ArrayList<>()).add(info));
    var addedByPath = new LinkedHashMap<String, List<RegionInfo>>();
    addedById
        .values()
        .forEach(info -> addedByPath.computeIfAbsent(info.path, k -> new ArrayList<>()).add(info));
    var pairs = new ArrayList<String[]>();
    for (var entry : removedByPath.entrySet()) {
      var addedGroup = addedByPath.get(entry.getKey());
      if (entry.getValue().size() == 1 && addedGroup != null && addedGroup.size() == 1) {
        pairs.add(new String[] {entry.getValue().get(0).id, addedGroup.get(0).id});
      }
    }
    pairs.forEach(
        pair -> {
          renames.put(pair[0], pair[1]);
          removedById.remove(pair[0]);
          addedById.remove(pair[1]);
        });
  }

  private static Map<String, List<RegionInfo>> groupBySignature(Map<String, RegionInfo> byId) {
    var groups = new LinkedHashMap<String, List<RegionInfo>>();
    byId.values()
        .forEach(info -> groups.computeIfAbsent(info.signature, k -> new ArrayList<>()).add(info));
    return groups;
  }

  private static Map<String, RegionInfo> indexById(List<RegionInfo> infos) {
    var byId = new LinkedHashMap<String, RegionInfo>();
    infos.forEach(info -> byId.putIfAbsent(info.id, info));
    return byId;
  }

  private static List<RegionInfo> collectRegions(PSRegionTree tree) {
    var widgetMap = tree.getRegionWidgetsMap();
    var infos = new ArrayList<RegionInfo>();
    collectRegion(tree.getRootRegion(), "", widgetMap, infos);
    return infos;
  }

  private static void collectRegion(
      PSRegion region,
      String path,
      Map<String, List<PSWidgetItem>> widgetMap,
      List<RegionInfo> infos) {
    infos.add(new RegionInfo(region.getRegionId(), path, signature(region, widgetMap)));
    collectChildRegions(region, path, widgetMap, infos);
  }

  private static void collectChildRegions(
      PSRegion region,
      String path,
      Map<String, List<PSWidgetItem>> widgetMap,
      List<RegionInfo> infos) {
    var children = region.getChildren();
    if (children == null) {
      return;
    }
    for (var i = 0; i < children.size(); i++) {
      if (children.get(i) instanceof PSRegion child) {
        collectRegion(child, joinPath(path, i), widgetMap, infos);
      }
    }
  }

  private static String joinPath(String parentPath, int index) {
    return parentPath.isEmpty() ? String.valueOf(index) : parentPath + "." + index;
  }

  /**
   * Normalized structural signature of a region, ignoring its own identity carriers (region id,
   * start-tag {@code id} attribute equal to its id, legacy {@code id} attributes equal to its id,
   * and {@code #region} macros naming its own id in direct code children).
   */
  private static String signature(PSRegion region, Map<String, List<PSWidgetItem>> widgetMap) {
    var sb = new StringBuilder();
    sb.append("css=").append(StringUtils.defaultString(region.getCssClass()));
    sb.append("|end=").append(StringUtils.defaultString(region.getEndTag()));
    sb.append("|attrs=").append(normalizedAttributes(region));
    sb.append("|start=").append(normalizeIdentity(region.getStartTag(), region.getRegionId()));
    sb.append("|widgets=").append(widgetSignature(widgetMap.get(region.getRegionId())));
    sb.append("|children=");
    var children = region.getChildren();
    if (children != null) {
      for (var child : children) {
        if (child instanceof PSRegion childRegion) {
          sb.append('[').append(signature(childRegion, widgetMap)).append(']');
        } else if (child instanceof PSRegionCode code) {
          sb.append("<code>")
              .append(normalizeIdentity(code.getTemplateCode(), region.getRegionId()))
              .append("</code>");
        } else {
          sb.append("<other:").append(child.getClass().getSimpleName()).append('>');
        }
      }
    }
    return sb.toString();
  }

  private static String normalizedAttributes(PSRegion region) {
    var attributes = region.getAttributes();
    if (attributes == null || attributes.isEmpty()) {
      return "";
    }
    var normalized = new ArrayList<String>();
    for (var attr : attributes) {
      var value = StringUtils.defaultString(attr.getValue()).trim();
      if ("id".equalsIgnoreCase(StringUtils.defaultString(attr.getName()).trim())
          && value.equals(region.getRegionId())) {
        continue;
      }
      normalized.add(StringUtils.defaultString(attr.getName()) + "=" + attr.getValue());
    }
    Collections.sort(normalized);
    return String.join(",", normalized);
  }

  private static String widgetSignature(List<PSWidgetItem> widgets) {
    if (widgets == null || widgets.isEmpty()) {
      return "";
    }
    var parts = new ArrayList<String>();
    for (var widget : widgets) {
      parts.add(
          StringUtils.defaultString(widget.getId())
              + "#"
              + StringUtils.defaultString(widget.getDefinitionId()));
    }
    return String.join(",", parts);
  }

  /** Replaces this region's own id in {@code id} attributes and {@code #region(...)} macros. */
  private static String normalizeIdentity(String text, String ownId) {
    if (StringUtils.isBlank(text) || StringUtils.isBlank(ownId)) {
      return StringUtils.defaultString(text);
    }
    var quoted = Pattern.quote(ownId);
    var result =
        text.replaceAll("(?i)(id\\s*=\\s*[\"'])" + quoted + "([\"'])", "$1__RENAMED_REGION__$2");
    return result.replaceAll(
        "#region\\((\\s*)([\"'])" + quoted + "\\2", "#region($1$2__RENAMED_REGION__$2");
  }

  /**
   * Rewrites every stored identity carrier of the renamed regions in the given page branches:
   * region ids (including nested branch regions), each renamed region's own first start-tag {@code
   * id} attribute, legacy {@code id} attributes, {@code #region(...)} macro first arguments in code
   * children, and region-widget association keys. Returns {@code true} when at least one carrier
   * changed. Applying the same renames a second time changes nothing.
   */
  public static boolean applyRegionRenames(PSRegionBranches branches, Map<String, String> renames) {
    if (branches == null || renames == null || renames.isEmpty()) {
      return false;
    }
    // Defense in depth (detection already filters these): never write an unsafe new id into
    // stored markup carriers.
    var safeRenames = new LinkedHashMap<String, String>();
    renames.forEach(
        (oldId, newId) -> {
          if (isSafeRegionId(newId)) {
            safeRenames.put(oldId, newId);
          }
        });
    if (safeRenames.isEmpty()) {
      return false;
    }
    renames = safeRenames;
    var changed = false;
    var regions = branches.getRegions();
    if (regions != null) {
      for (var region : regions) {
        changed |= applyToRegion(region, renames);
      }
    }
    changed |= applyToAssociations(branches, renames);
    return changed;
  }

  private static boolean applyToRegion(PSAbstractRegion region, Map<String, String> renames) {
    var changed = false;
    var oldId = region.getRegionId();
    var newId = renames.get(oldId);
    if (newId != null) {
      region.setRegionId(newId);
      region.setStartTag(rewriteStartTagId(region.getStartTag(), oldId, newId));
      changed |= applyToAttributes(region, oldId, newId);
      changed = true;
    }
    var children = region.getChildren();
    if (children != null) {
      for (var child : children) {
        if (child instanceof PSAbstractRegion childRegion) {
          changed |= applyToRegion(childRegion, renames);
        } else if (child instanceof PSRegionCode code) {
          changed |= applyToCode(code, renames);
        }
      }
    }
    return changed;
  }

  private static boolean applyToAttributes(PSAbstractRegion region, String oldId, String newId) {
    var changed = false;
    var attributes = region.getAttributes();
    if (attributes != null) {
      for (var attr : attributes) {
        if ("id".equalsIgnoreCase(StringUtils.defaultString(attr.getName()).trim())
            && StringUtils.defaultString(attr.getValue()).trim().equals(oldId)) {
          attr.setValue(newId);
          changed = true;
        }
      }
    }
    return changed;
  }

  private static boolean applyToCode(PSRegionCode code, Map<String, String> renames) {
    var rewritten = rewriteRegionMacros(code.getTemplateCode(), renames);
    if (StringUtils.equals(rewritten, code.getTemplateCode())) {
      return false;
    }
    code.setTemplateCode(rewritten);
    return true;
  }

  private static String rewriteRegionMacros(String templateCode, Map<String, String> renames) {
    if (StringUtils.isBlank(templateCode)) {
      return templateCode;
    }
    var result = templateCode;
    for (var entry : renames.entrySet()) {
      var pattern =
          Pattern.compile("#region\\((\\s*)([\"'])" + Pattern.quote(entry.getKey()) + "\\2");
      var matcher = pattern.matcher(result);
      var rewritten = new StringBuffer();
      while (matcher.find()) {
        // Build the replacement from the matched groups so only the new id itself is inserted
        // (Matcher.quoteReplacement would also escape the group references we construct here).
        var replacement =
            "#region(" + matcher.group(1) + matcher.group(2) + entry.getValue() + matcher.group(2);
        matcher.appendReplacement(rewritten, java.util.regex.Matcher.quoteReplacement(replacement));
      }
      matcher.appendTail(rewritten);
      result = rewritten.toString();
    }
    return result;
  }

  /**
   * Rewrites the {@code id} attribute of the first start tag in {@code startTag} when its decoded
   * value equals {@code oldId}, mirroring the template layout editor's rename (the server derives
   * region ids from that attribute when it re-parses template markup). Any other tag is left
   * untouched.
   */
  private static String rewriteStartTagId(String startTag, String oldId, String newId) {
    if (StringUtils.isBlank(startTag)) {
      return startTag;
    }
    var source = new Source(startTag);
    StartTag first = source.getFirstStartTag();
    if (first == null) {
      return startTag;
    }
    Attribute idAttr = first.getAttributes().get("id");
    if (idAttr == null || !idAttr.hasValue() || !oldId.equals(idAttr.getValue())) {
      return startTag;
    }
    var valueSegment = idAttr.getValueSegment();
    if (valueSegment == null) {
      return startTag;
    }
    return startTag.substring(0, valueSegment.getBegin())
        + newId
        + startTag.substring(valueSegment.getEnd());
  }

  private static boolean applyToAssociations(
      PSRegionBranches branches, Map<String, String> renames) {
    var associations = branches.getRegionWidgetAssociations();
    if (associations == null || associations.isEmpty()) {
      return false;
    }
    // Region id participates in PSRegionWidgets equality/hashCode, so the set must be rebuilt
    // around the mutated keys rather than mutated in place.
    var snapshot = new ArrayList<>(associations);
    associations.clear();
    var changed = false;
    for (var association : snapshot) {
      var newId = renames.get(association.getRegionId());
      if (newId != null) {
        association.setRegionId(newId);
        changed = true;
      }
      associations.add(association);
    }
    return changed;
  }

  /**
   * All region ids referenced by the given page branches: every branch region (including nested
   * descendant regions) plus every region-widget association key. Never {@code null}.
   */
  public static Set<String> referencedRegionIds(PSRegionBranches branches) {
    var ids = new LinkedHashSet<String>();
    if (branches == null) {
      return ids;
    }
    var regions = branches.getRegions();
    if (regions != null) {
      regions.forEach(region -> collectRegionIds(region, ids));
    }
    var associations = branches.getRegionWidgetAssociations();
    if (associations != null) {
      associations.forEach(association -> ids.add(association.getRegionId()));
    }
    return ids;
  }

  private static void collectRegionIds(PSAbstractRegion region, Set<String> ids) {
    ids.add(region.getRegionId());
    var children = region.getChildren();
    if (children != null) {
      for (var child : children) {
        if (child instanceof PSAbstractRegion childRegion) {
          collectRegionIds(childRegion, ids);
        }
      }
    }
  }
}
