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

import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSAaRelationship;
import com.percussion.itemmanagement.data.PSItemRevisionCompareResult;
import com.percussion.itemmanagement.data.PSItemRevisionFieldDiff;
import com.percussion.itemmanagement.service.impl.PSItemEditorFieldsMapper;
import com.percussion.itemmanagement.service.impl.PSItemRevisionCompare;
import com.percussion.rest.assembly.AssemblyRevisionCompare;
import com.percussion.rest.assembly.AssemblyRevisionCompareField;
import com.percussion.rest.assembly.AssemblyRevisionCompareItem;
import com.percussion.rest.assembly.AssemblyRevisionCompareSlot;
import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSTemplateSlot;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.legacy.PSCmsObjectMgrLocator;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import com.percussion.webservices.content.PSContentWsLocator;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Builds the assembly revision compare payload: editable field values plus slot contents for each
 * revision, and the assembler render URL for each side.
 *
 * <p>Distinct from {@code PSItemService.compareRevisions} (the Explorer field compare): this one is
 * assembly-aware and reads the Active Assembly relationships scoped to the revision GUID. Only
 * relationships whose configs use the owner revision differ between revisions; when the config does
 * not use owner revision both sides show the current slot contents, which is the stored truth.
 */
public class AssemblyRevisionCompareBuilder {

  private static final Logger log = LogManager.getLogger(AssemblyRevisionCompareBuilder.class);

  private final RevisionItemLoader items;
  private final TemplateSlotLoader templates;
  private final SlotRelationshipLoader relationships;
  private final ItemNamer namer;
  private final PreviewUrlBuilder previews;

  /** Production constructor: live services. */
  public AssemblyRevisionCompareBuilder(PreviewUrlBuilder previews) {
    this(
        AssemblyRevisionCompareBuilder::loadLiveRevisionItem,
        AssemblyRevisionCompareBuilder::loadLiveTemplateSlots,
        AssemblyRevisionCompareBuilder::loadLiveSlotRelationships,
        AssemblyRevisionCompareBuilder::liveNames,
        previews);
  }

  /** Package-visible for unit tests. */
  AssemblyRevisionCompareBuilder(
      RevisionItemLoader items,
      TemplateSlotLoader templates,
      SlotRelationshipLoader relationships,
      ItemNamer namer,
      PreviewUrlBuilder previews) {
    this.items = items;
    this.templates = templates;
    this.relationships = relationships;
    this.namer = namer;
    this.previews = previews;
  }

  /**
   * Compare two revisions of one assembled item.
   *
   * @return compare payload, or {@code null} when the template or either revision is not found
   */
  public AssemblyRevisionCompare compare(int contentId, int templateId, int rev1, int rev2) {
    try {
      List<IPSTemplateSlot> slots = templates.slots(templateId);
      if (slots == null) {
        return null;
      }
      PSContentItem left = items.load(contentId, rev1);
      PSContentItem right = items.load(contentId, rev2);
      if (left == null || right == null) {
        return null;
      }
      AssemblyRevisionCompare out = new AssemblyRevisionCompare();
      out.setContentId(contentId);
      out.setTemplateId(templateId);
      out.setRev1(rev1);
      out.setRev2(rev2);
      out.setLeftPreviewUrl(previews.build(contentId, templateId, rev1));
      out.setRightPreviewUrl(previews.build(contentId, templateId, rev2));
      out.setFields(fieldDiffs(contentId, rev1, rev2, left, right));
      out.setSlots(slotDiffs(contentId, rev1, rev2, slots));
      return out;
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      log.debug(
          "Assembly revision compare failed for {} rev {} vs {}: {}",
          contentId,
          rev1,
          rev2,
          e.toString());
      throw new IllegalStateException("Assembly revision compare failed", e);
    }
  }

  private static List<AssemblyRevisionCompareField> fieldDiffs(
      int contentId, int rev1, int rev2, PSContentItem left, PSContentItem right) {
    PSItemRevisionCompareResult diff =
        PSItemRevisionCompare.diff(
            String.valueOf(contentId),
            rev1,
            rev2,
            PSItemEditorFieldsMapper.fromContentItem(left, ""),
            PSItemEditorFieldsMapper.fromContentItem(right, ""));
    List<AssemblyRevisionCompareField> rows = new ArrayList<>();
    for (PSItemRevisionFieldDiff row : diff.getFields()) {
      String name = StringUtils.defaultString(row.getName());
      rows.add(
          new AssemblyRevisionCompareField(
              name,
              name,
              StringUtils.defaultString(row.getLeftValue()),
              StringUtils.defaultString(row.getRightValue()),
              row.isChanged()));
    }
    return rows;
  }

  private List<AssemblyRevisionCompareSlot> slotDiffs(
      int contentId, int rev1, int rev2, List<IPSTemplateSlot> slots) throws Exception {
    List<AssemblyRevisionCompareSlot> out = new ArrayList<>();
    for (IPSTemplateSlot slot : slots) {
      if (slot == null || slot.getGUID() == null) {
        continue;
      }
      int slotId = slot.getGUID().getUUID();
      List<AssemblyRevisionCompareItem> left = slotItems(contentId, rev1, slotId);
      List<AssemblyRevisionCompareItem> right = slotItems(contentId, rev2, slotId);
      String name = StringUtils.defaultString(slot.getName());
      AssemblyRevisionCompareSlot row =
          new AssemblyRevisionCompareSlot(
              slotId, name, StringUtils.defaultIfBlank(slot.getLabel(), name));
      row.setLeftItems(left);
      row.setRightItems(right);
      row.setAdded(missingIds(right, left));
      row.setRemoved(missingIds(left, right));
      row.setMoved(movedIds(left, right));
      row.setRetemplated(retemplatedIds(left, right));
      row.setChanged(
          !row.getAdded().isEmpty()
              || !row.getRemoved().isEmpty()
              || !row.getMoved().isEmpty()
              || !row.getRetemplated().isEmpty());
      out.add(row);
    }
    return out;
  }

  private List<AssemblyRevisionCompareItem> slotItems(int contentId, int revision, int slotId)
      throws Exception {
    List<PSAaRelationship> rels = relationships.load(contentId, revision, slotId);
    List<PSAaRelationship> ordered = rels == null ? List.of() : new ArrayList<>(rels);
    ordered.sort((a, b) -> Integer.compare(safeSortRank(a), safeSortRank(b)));
    List<Integer> ids = new ArrayList<>();
    for (PSAaRelationship rel : ordered) {
      if (rel.getDependent() != null) {
        ids.add(rel.getDependent().getId());
      }
    }
    Map<Integer, String> names = namer.names(ids);
    List<AssemblyRevisionCompareItem> out = new ArrayList<>();
    for (PSAaRelationship rel : ordered) {
      if (rel.getDependent() == null) {
        continue;
      }
      int dependentId = rel.getDependent().getId();
      out.add(
          new AssemblyRevisionCompareItem(
              dependentId,
              StringUtils.defaultString(names.get(dependentId)),
              safeTemplateId(rel),
              safeSortRank(rel)));
    }
    return out;
  }

  private static int safeTemplateId(PSAaRelationship rel) {
    try {
      return rel.getTemplateId() == null ? 0 : rel.getTemplateId().getUUID();
    } catch (RuntimeException e) {
      return 0;
    }
  }

  private static int safeSortRank(PSAaRelationship rel) {
    try {
      return rel.getSortRank();
    } catch (RuntimeException e) {
      return 0;
    }
  }

  /**
   * Ids in {@code right} that have no matching occurrence in {@code left}, in right order. Slot
   * occurrences are matched by content id plus occurrence index, so the same snippet twice in a
   * slot does not look like a removal when only one occurrence was dropped.
   */
  static List<Integer> missingIds(
      List<AssemblyRevisionCompareItem> right, List<AssemblyRevisionCompareItem> left) {
    Set<String> present = new HashSet<>(occurrenceKeys(left));
    List<Integer> out = new ArrayList<>();
    List<String> rightKeys = occurrenceKeys(right);
    for (int i = 0; i < right.size(); i++) {
      if (!present.contains(rightKeys.get(i))) {
        out.add(right.get(i).getContentId());
      }
    }
    return out;
  }

  /** Ids whose matching occurrence sits at a different position, in left order. */
  static List<Integer> movedIds(
      List<AssemblyRevisionCompareItem> left, List<AssemblyRevisionCompareItem> right) {
    Map<String, Integer> rightIndex = new LinkedHashMap<>();
    List<String> rightKeys = occurrenceKeys(right);
    for (int i = 0; i < rightKeys.size(); i++) {
      rightIndex.put(rightKeys.get(i), i);
    }
    List<Integer> out = new ArrayList<>();
    List<String> leftKeys = occurrenceKeys(left);
    for (int i = 0; i < left.size(); i++) {
      Integer other = rightIndex.get(leftKeys.get(i));
      if (other != null && other != i) {
        out.add(left.get(i).getContentId());
      }
    }
    return out;
  }

  /** Matching occurrences whose snippet template changed. */
  static List<Integer> retemplatedIds(
      List<AssemblyRevisionCompareItem> left, List<AssemblyRevisionCompareItem> right) {
    Map<String, Integer> rightTemplates = new LinkedHashMap<>();
    List<String> rightKeys = occurrenceKeys(right);
    for (int i = 0; i < rightKeys.size(); i++) {
      rightTemplates.put(rightKeys.get(i), right.get(i).getTemplateId());
    }
    List<Integer> out = new ArrayList<>();
    List<String> leftKeys = occurrenceKeys(left);
    for (int i = 0; i < left.size(); i++) {
      Integer otherTemplate = rightTemplates.get(leftKeys.get(i));
      if (otherTemplate != null && otherTemplate.intValue() != left.get(i).getTemplateId()) {
        out.add(left.get(i).getContentId());
      }
    }
    return out;
  }

  /** Content id plus occurrence index — the identity of one slot occurrence. */
  private static List<String> occurrenceKeys(List<AssemblyRevisionCompareItem> items) {
    Map<Integer, Integer> seen = new LinkedHashMap<>();
    List<String> keys = new ArrayList<>();
    for (AssemblyRevisionCompareItem item : items) {
      int occurrence = seen.merge(item.getContentId(), 1, Integer::sum) - 1;
      keys.add(item.getContentId() + "#" + occurrence);
    }
    return keys;
  }

  // ---- live collaborators -------------------------------------------------

  private static PSContentItem loadLiveRevisionItem(int contentId, int revision) {
    String revisionGuid = PSItemRevisionCompare.revisionGuid(String.valueOf(contentId), revision);
    try {
      return liveContentItemDao().find(revisionGuid, false);
    } catch (RuntimeException e) {
      throw e;
    } catch (Exception e) {
      // A revision that cannot be loaded is a 404-equivalent, not a 500.
      log.debug("Revision item {} not loadable: {}", revisionGuid, e.toString());
      return null;
    }
  }

  private static IPSContentItemDao liveContentItemDao() {
    Object bean = PSBaseServiceLocator.getBean("contentItemDao");
    if (!(bean instanceof IPSContentItemDao dao)) {
      throw new IllegalStateException("contentItemDao bean is not configured");
    }
    return dao;
  }

  private static List<IPSTemplateSlot> loadLiveTemplateSlots(int templateId) {
    IPSAssemblyService service = PSAssemblyServiceLocator.getAssemblyService();
    IPSGuid guid =
        PSGuidManagerLocator.getGuidMgr().makeGuid(templateId, PSTypeEnum.TEMPLATE);
    IPSAssemblyTemplate template = service.findTemplate(guid);
    if (template == null || template.getSlots() == null) {
      return template == null ? null : List.of();
    }
    List<IPSTemplateSlot> ordered = new ArrayList<>(template.getSlots());
    ordered.sort((a, b) -> StringUtils.defaultString(a.getName()).compareTo(StringUtils.defaultString(b.getName())));
    return ordered;
  }

  private static List<PSAaRelationship> loadLiveSlotRelationships(
      int contentId, int revision, int slotId) throws Exception {
    IPSContentWs ws = PSContentWsLocator.getContentWebservice();
    IPSGuid owner = new PSLegacyGuid(contentId, revision);
    IPSGuid slot = PSGuidManagerLocator.getGuidMgr().makeGuid(slotId, PSTypeEnum.SLOT);
    return ws.loadSlotContentRelationships(owner, slot);
  }

  private static Map<Integer, String> liveNames(Collection<Integer> contentIds) {
    Map<Integer, String> out = new LinkedHashMap<>();
    if (contentIds == null || contentIds.isEmpty()) {
      return out;
    }
    Set<Integer> unique = new TreeSet<>(contentIds);
    try {
      IPSCmsObjectMgr cms = PSCmsObjectMgrLocator.getObjectManager();
      List<PSComponentSummary> summaries = cms.loadComponentSummaries(unique);
      for (PSComponentSummary summary : summaries) {
        if (summary != null) {
          out.put(summary.getContentId(), StringUtils.defaultString(summary.getName()));
        }
      }
    } catch (RuntimeException e) {
      log.debug("Slot item name lookup failed: {}", e.toString());
    }
    return out;
  }

  @FunctionalInterface
  interface RevisionItemLoader {
    PSContentItem load(int contentId, int revision) throws Exception;
  }

  @FunctionalInterface
  interface TemplateSlotLoader {
    /** Null when the template does not exist. */
    List<IPSTemplateSlot> slots(int templateId) throws Exception;
  }

  @FunctionalInterface
  interface SlotRelationshipLoader {
    List<PSAaRelationship> load(int contentId, int revision, int slotId) throws Exception;
  }

  @FunctionalInterface
  interface ItemNamer {
    Map<Integer, String> names(Collection<Integer> contentIds);
  }

  @FunctionalInterface
  interface PreviewUrlBuilder {
    String build(int contentId, int templateId, int revision);
  }
}
