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

package com.percussion.apibridge;

import static com.percussion.assetmanagement.service.impl.PSPreviewPageUtils.getEmptyTemplateWidgets;
import static com.percussion.assetmanagement.service.impl.PSPreviewPageUtils.getUsedPageAssets;

import com.percussion.assetmanagement.data.PSAsset;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship;
import com.percussion.assetmanagement.data.PSAssetWidgetRelationship.PSAssetResourceType;
import com.percussion.assetmanagement.data.PSOrphanedAssetSummary;
import com.percussion.assetmanagement.data.PSReportFailedToRunException;
import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.assetmanagement.service.impl.PSPreviewPageUtils;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.contentmigration.service.IPSContentMigrationService;
import com.percussion.contentmigration.service.PSContentMigrationException;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.design.objectstore.PSRelationship;
import com.percussion.itemmanagement.data.PSAssetSiteImpact;
import com.percussion.itemmanagement.data.PSItemStateTransition;
import com.percussion.itemmanagement.service.IPSItemService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.assembler.PSAbstractMergedRegionTree;
import com.percussion.pagemanagement.assembler.PSMergedRegion;
import com.percussion.pagemanagement.assembler.PSMergedRegion.PSMergedRegionOwner;
import com.percussion.pagemanagement.assembler.PSMergedRegionTree;
import com.percussion.pagemanagement.assembler.PSWidgetInstance;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSPageChangeEvent;
import com.percussion.pagemanagement.data.PSPageChangeEvent.PSPageChangeEventType;
import com.percussion.pagemanagement.data.PSPageReportLine;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pagemanagement.service.impl.PSPageChangeHandler;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.pathmanagement.service.impl.PSPathUtils;
import com.percussion.recent.service.rest.IPSRecentService;
import com.percussion.rest.assets.Asset;
import com.percussion.rest.assets.AssetField;
import com.percussion.rest.assets.AssetFieldList;
import com.percussion.rest.assets.IAssetAdaptor;
import com.percussion.rest.errors.AssetNotFoundException;
import com.percussion.rest.errors.BackendException;
import com.percussion.rest.errors.ContentMigrationException;
import com.percussion.rest.errors.FolderNotFoundException;
import com.percussion.rest.errors.NotAuthorizedException;
import com.percussion.rest.errors.PageNotFoundException;
import com.percussion.rest.errors.TemplateNotFoundException;
import com.percussion.rest.pages.CalendarInfo;
import com.percussion.rest.pages.CodeInfo;
import com.percussion.rest.pages.IPageAdaptor;
import com.percussion.rest.pages.Page;
import com.percussion.rest.pages.PageLayoutStyleOverrides;
import com.percussion.rest.pages.Region;
import com.percussion.rest.pages.SeoInfo;
import com.percussion.rest.pages.Widget;
import com.percussion.rest.pages.WidgetProperty;
import com.percussion.rest.pages.WidgetAssetPromoteRequest;
import com.percussion.rest.pages.WidgetAssetScopeChange;
import com.percussion.rest.pages.WidgetAssetUsage;
import com.percussion.rest.pages.WorkflowInfo;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.workflow.data.PSWorkflow;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.PSDateUtils;
import com.percussion.share.dao.PSFolderPathUtils;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.IPSNameGenerator;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.system.utils.IPSHtmlParameters;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.net.URI;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Map.Entry;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import org.apache.commons.collections.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.time.FastDateFormat;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;

@PSSiteManageBean
@Lazy
public class PageAdaptor extends SiteManageAdaptorBase implements IPageAdaptor {

  private enum WorkflowStates {
    APPROVE,
    ARCHIVE,
    REVIEW
  }

  private IPSPathService pathService;
  private final IPSFolderHelper folderHelper;
  private final IPSSiteSectionService sectionService;
  private IPSPageService pageService;
  private IPSTemplateService templateService;
  private final IPSWorkflowHelper wfHelper;
  private final IPSContentItemDao contentItemDao;
  private final IPSWidgetService widgetService;
  private final IPSWidgetAssetRelationshipService widgetAssetService;
  private final IPSNameGenerator nameGenerator;
  private final IPSAssetService assetService;
  private final IAssetAdaptor assetAdaptor;
  @Autowired(required = false)
  private IPSSiteDataService siteDataService;
  @Autowired(required = false)
  private IPSContentMigrationService migrationService;
  @Autowired(required = false)
  private IPSRecentService recentService;
  @Autowired(required = false)
  private IPSItemService itemService;
  private IPSIdMapper idMapper;

  public static final Logger log = LogManager.getLogger(PageAdaptor.class);

  /**
   * Strict JSON codec for widget property rows (#9488); readValue/writeValueAsString are
   * thread-safe. Trailing tokens are rejected explicitly rather than relying on the Jackson
   * major-version default (#9536).
   */
  private static final ObjectMapper WIDGET_PROPERTY_MAPPER =
      JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).build();

  @Autowired
  public PageAdaptor(
      @Qualifier("pathService") IPSPathService pathService,
      IPSFolderHelper folderHelper,
      IPSSiteSectionService sectionService,
      IPSIdMapper idMapper,
      IPSPageService pageService,
      IPSTemplateService templateService,
      IPSWorkflowHelper wfHelper,
      @Qualifier(value = "contentItemDao") IPSContentItemDao contentItemDao,
      IPSWidgetService widgetService,
      IPSWidgetAssetRelationshipService widgetAssetService,
      IPSNameGenerator nameGenerator,
      IPSItemWorkflowService itemWorkflowService,
      IPSAssetService assetService,
      IPSUserService userService,
      IAssetAdaptor assetAdaptor) {
    super(userService, itemWorkflowService);
    this.pathService = pathService;
    this.folderHelper = folderHelper;
    this.sectionService = sectionService;
    this.idMapper = idMapper;
    this.pageService = pageService;
    this.templateService = templateService;
    this.wfHelper = wfHelper;
    this.contentItemDao = contentItemDao;
    this.widgetService = widgetService;
    this.widgetAssetService = widgetAssetService;
    this.nameGenerator = nameGenerator;
    this.assetService = assetService;
    this.assetAdaptor = assetAdaptor;
  }

  /** Test seams for collaborators that Spring injects by type in production. */
  void setSiteDataService(IPSSiteDataService siteDataService) {
    this.siteDataService = siteDataService;
  }

  void setMigrationService(IPSContentMigrationService migrationService) {
    this.migrationService = migrationService;
  }

  void setRecentService(IPSRecentService recentService) {
    this.recentService = recentService;
  }

  void setItemService(IPSItemService itemService) {
    this.itemService = itemService;
  }

  @Override
  public Page getPage(URI baseUri, String site, String path, String pageName)
      throws BackendException, PSDataServiceException {
    checkAPIPermission();

    var url = new UrlParts(site, path, pageName);
    var pathServicePath = StringUtils.substring(url.getUrl(), 1);
    PSPathItem pathItem;
    try {
      pathItem = pathService.find(pathServicePath);
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new PageNotFoundException();
    }

    if (!"percPage".equals(pathItem.getType())) {
      throw new PageNotFoundException();
    }

    var page = new Page();
    PSPage psPage;
    try {
      psPage = pageService.findPageByPath(url.getUrl());
    } catch (IPSPageService.PSPageException | PSValidationException e) {
      throw new BackendException(e.getMessage(), e);
    }

    PSItemProperties itemProperties;
    try {
      itemProperties = pathService.findItemProperties(StringUtils.substring(url.getUrl(), 1));
    } catch (PSDataServiceException | IPSPathService.PSPathServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
    var summ = wfHelper.getComponentSummary(itemProperties.getId());

    page.setName(psPage.getName());
    page.setSiteName(site);
    page.setFolderPath(path);
    page.setId(psPage.getId());
    page.setDisplayName(psPage.getLinkTitle());

    var template = templateService.load(psPage.getTemplateId());
    page.setTemplateName(template.getName());

    var wf = loadWorkflow(psPage.getWorkflowId());
    var wfInfo = new WorkflowInfo();
    page.setWorkflow(wfInfo);
    wfInfo.setName(wf.getName());
    wfInfo.setCheckedOutUser(StringUtils.defaultString(summ.getCheckoutUserName()));
    wfInfo.setCheckedOut(
        summ.getCheckoutUserName() != null && !summ.getCheckoutUserName().isEmpty());
    wfInfo.setState(itemProperties.getStatus());

    var seo = new SeoInfo();
    seo.setBrowserTitle(psPage.getTitle());

    PSContentItem contentItem;
    try {
      contentItem = contentItemDao.find(psPage.getId());
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }

    var fields = contentItem.getFields();
    var calInfo = new CalendarInfo();
    page.setCalendar(calInfo);
    @SuppressWarnings("unchecked")
    var calendarsValue = (List<String>) fields.get("page_calendar");
    calInfo.setCalendars(calendarsValue);
    var startDateStr = (String) fields.get("page_start_date");
    Date startDate =
        StringUtils.isNotEmpty(startDateStr)
            ? PSDateUtils.parseSystemDateString(startDateStr)
            : null;
    calInfo.setStartDate(startDate);

    var endDateStr = (String) fields.get("page_end_date");
    Date endDate =
        StringUtils.isNotEmpty(endDateStr) ? PSDateUtils.parseSystemDateString(endDateStr) : null;
    calInfo.setEndDate(endDate);

    var overridePostDateStr = (String) fields.get("sys_contentpostdate");
    Date overridePostDate =
        StringUtils.isNotEmpty(overridePostDateStr)
            ? PSDateUtils.parseSystemDateString(overridePostDateStr)
            : null;
    page.setOverridePostDate(overridePostDate);

    @SuppressWarnings("unchecked")
    var pageCategories = (List<String>) fields.get("page_categories_tree");
    if (pageCategories != null) {
      seo.setCategories(pageCategories);
    }

    var autoGenerate = (String) fields.get("auto_generate_summary");
    page.setSummary("1".equals(autoGenerate) ? "" : (String) fields.get("page_summary"));

    boolean hideSearch =
        psPage.getNoindex() != null && psPage.getNoindex().equalsIgnoreCase("true");
    seo.setHideSearch(hideSearch);
    seo.setMetaDescription(psPage.getDescription());
    seo.setTags(new ArrayList<>(psPage.getTags()));

    page.setSeo(seo);

    var code = new CodeInfo();
    page.setCode(code);
    code.setAfterStart(psPage.getAfterBodyStartContent());
    code.setBeforeClose(psPage.getBeforeBodyCloseContent());
    code.setHead(psPage.getAdditionalHeadContent());

    getRegionInfo(baseUri, page, psPage, template);

    return page;
  }

  /** Outcome of {@link #updateRegionInfo}: whether the page changed, plus widget renames
   * ({@code [widgetId, newName]} entries: cross-region relocations #9370 and inspector
   * renames #9488) whose asset relationships must be synced after the page save. */
  private static final class RegionUpdateOutcome {
    boolean changed;
    final List<String[]> renames = new ArrayList<>();
  }

  /**
   * Stored widget property map as wire rows (#9488), sorted by name like the JAXB
   * property adapter marshals them. Each value is JSON-encoded with the shared
   * serializer so the client edits the same {@code valueJson} text the template
   * layout editor round-trips.
   */
  private static List<WidgetProperty> widgetPropertyRows(Map<String, Object> properties) {
    List<WidgetProperty> rows = new ArrayList<>();
    if (properties == null || properties.isEmpty()) {
      return rows;
    }
    List<String> names = new ArrayList<>(properties.keySet());
    names.sort(String::compareTo);
    for (String name : names) {
      Object value = properties.get(name);
      rows.add(
          new WidgetProperty(
              name, value == null ? "null" : PSSerializerUtils.getJsonFromObject(value)));
    }
    return rows;
  }

  /**
   * Wire property rows as the stored {@link PSWidgetItem} map (#9488). Null lists
   * never reach here (callers treat them as "leave unchanged"); an empty list
   * clears the map. Blank/duplicate names and non-JSON values fail closed —
   * the client validation gate should have refused them already.
   */
  private static Map<String, Object> widgetPropertyMap(
      List<WidgetProperty> rows, String label) {
    Map<String, Object> map = new LinkedHashMap<>();
    for (WidgetProperty row : rows) {
      String name = row == null ? "" : StringUtils.defaultString(row.getName()).trim();
      if (name.isEmpty()) {
        throw new RuntimeException(label + " property name is required");
      }
      if (map.containsKey(name)) {
        throw new RuntimeException("Duplicate " + label + " property '" + name + "'");
      }
      String valueJson = row.getValueJson();
      if (StringUtils.isBlank(valueJson)) {
        throw new RuntimeException(label + " property '" + name + "' value must be valid JSON");
      }
      try {
        map.put(name, WIDGET_PROPERTY_MAPPER.readValue(valueJson, Object.class));
      } catch (Exception e) {
        throw new RuntimeException(
            label + " property '" + name + "' value must be valid JSON", e);
      }
    }
    return map;
  }

  /**
   * Applies inspector-submitted widget fields (#9488) to an editable-region widget:
   * rename (recording the asset-relationship sync the relocation path uses),
   * description, and the properties/CSS-properties maps. Null wire fields leave
   * the stored values unchanged so older clients that never send them cannot
   * wipe configuration. Callers gate this on the region being editable, so
   * locked template widgets are never touched.
   */
  private static void applyWidgetInspectorFields(
      PSWidgetItem item, Widget submitted, RegionUpdateOutcome outcome) {
    if (StringUtils.isNotBlank(submitted.getName())
        && !submitted.getName().equals(item.getName().orElse(""))) {
      if (StringUtils.isNotBlank(item.getId())) {
        outcome.renames.add(new String[] {item.getId(), submitted.getName()});
      }
      item.setName(submitted.getName());
    }
    if (submitted.getDescription() != null) {
      item.setDescription(submitted.getDescription());
    }
    if (submitted.getProperties() != null) {
      item.setProperties(widgetPropertyMap(submitted.getProperties(), "Widget"));
    }
    if (submitted.getCssProperties() != null) {
      item.setCssProperties(widgetPropertyMap(submitted.getCssProperties(), "CSS"));
    }
  }

  /**
   * Applies a submitted region {@code cssClass} (#9488) to the page's own
   * region branch (pulled from the template first when absent) and returns
   * whether the page changed. Unchanged submissions — every save
   * round-trips the current class — must not pull the template region.
   * Callers gate on the region being editable.
   */
  private boolean applyRegionCssClass(
      PSPage psPage, PSTemplate template, PSMergedRegion existingRegion, Region updateRegion) {
    if (updateRegion.getCssClass() == null) {
      return false;
    }
    String currentCssClass =
        existingRegion.getOriginalRegion() == null
            ? ""
            : StringUtils.defaultString(existingRegion.getOriginalRegion().getCssClass());
    if (currentCssClass.equals(updateRegion.getCssClass())) {
      return false;
    }
    pullTemplateRegionToPage(psPage, template, updateRegion.getName());
    if (psPage.getRegionBranches() == null
        || psPage.getRegionBranches().getRegions() == null) {
      return false;
    }
    for (PSRegion pageRegion : psPage.getRegionBranches().getRegions()) {
      if (pageRegion != null && updateRegion.getName().equals(pageRegion.getRegionId())) {
        pageRegion.setCssClass(updateRegion.getCssClass());
        return true;
      }
    }
    return false;
  }

  /**
   * Rename uniqueness (#9488): every proposed rename (relocation or
   * inspector) must be page-wide unique in the resulting document, matched
   * case-insensitively like the asset content finder that resolves
   * relationships by widget name — two same-name widgets could otherwise
   * resolve each other's content after this save. Validated against the
   * post-update branches, so removing the conflicting widget in the same
   * payload still passes. Template-owned widgets in locked regions never
   * appear in the page branches but do participate in by-name content
   * lookup (#9488 codex round 3), so merged template instances the
   * branches do not already represent (by widget id) are counted too.
   */
  private static void assertProposedWidgetNamesUnique(
      PSPage psPage, Map<String, PSMergedRegion> regionMap, RegionUpdateOutcome outcome) {
    if (psPage.getRegionBranches() == null) {
      return;
    }
    for (String[] rename : outcome.renames) {
      String proposed = rename[1].trim().toLowerCase();
      Set<String> branchWidgetIds = new HashSet<>();
      int matches =
          countBranchWidgetNameMatches(psPage, proposed, branchWidgetIds)
              + countTemplateWidgetNameMatches(regionMap, proposed, branchWidgetIds);
      if (matches > 1) {
        throw new RuntimeException("Widget name '" + rename[1] + "' is already in use");
      }
    }
  }

  /**
   * Whether a widget item's name equals the proposed name, case-insensitively after trimming
   * (#9167; the shared comparison for branch and template-merged instances).
   */
  private static boolean widgetNameMatches(PSWidgetItem item, String proposed) {
    return proposed.equals(
        StringUtils.defaultString(item.getName().orElse("")).trim().toLowerCase());
  }

  /**
   * Count proposed-name matches among the page-branch widget items (#9167), collecting every
   * non-blank branch widget id into {@code branchWidgetIds} for the template pass.
   */
  private static int countBranchWidgetNameMatches(
      PSPage psPage, String proposed, Set<String> branchWidgetIds) {
    int matches = 0;
    for (PSRegionWidgets assoc : psPage.getRegionBranches().getRegionWidgetAssociations()) {
      matches += countAssocWidgetNameMatches(assoc, proposed, branchWidgetIds);
    }
    return matches;
  }

  /** Count proposed-name matches within one region association, recording its widget ids. */
  private static int countAssocWidgetNameMatches(
      PSRegionWidgets assoc, String proposed, Set<String> branchWidgetIds) {
    int matches = 0;
    if (assoc.getWidgetItems() == null) {
      return matches;
    }
    for (PSWidgetItem item : assoc.getWidgetItems()) {
      if (item == null) {
        continue;
      }
      if (StringUtils.isNotBlank(item.getId())) {
        branchWidgetIds.add(item.getId());
      }
      if (widgetNameMatches(item, proposed)) {
        matches++;
      }
    }
    return matches;
  }

  /**
   * Count proposed-name matches among template-owned merged instances that the page branches
   * do not already represent by widget id (#9167).
   */
  private static int countTemplateWidgetNameMatches(
      Map<String, PSMergedRegion> regionMap, String proposed, Set<String> branchWidgetIds) {
    int matches = 0;
    for (PSMergedRegion mergedRegion : regionMap.values()) {
      if (mergedRegion.getOwner() != PSMergedRegionOwner.TEMPLATE
          || mergedRegion.getWidgetInstances() == null) {
        continue;
      }
      for (PSWidgetInstance instance : mergedRegion.getWidgetInstances()) {
        PSWidgetItem item = instance == null ? null : instance.getItem();
        if (item == null || branchWidgetIds.contains(item.getId())) {
          continue;
        }
        if (widgetNameMatches(item, proposed)) {
          matches++;
        }
      }
    }
    return matches;
  }

  private RegionUpdateOutcome updateRegionInfo(Page page, PSPage psPage, PSTemplate template)
      throws PSDataServiceException {
    RegionUpdateOutcome outcome = new RegionUpdateOutcome();
    boolean savePage = false;

    PSAbstractMergedRegionTree tree =
        new PSMergedRegionTree(widgetService, template.getRegionTree(), psPage.getRegionBranches());

    Collection<Region> updateRegions = ApiUtils.orEmpty(page.getBody());
    if (CollectionUtils.isEmpty(updateRegions)) {
      return outcome;
    }

    Map<String, PSMergedRegion> regionMap = tree.getMergedRegionMap();

    // Cross-region moves (#9370): a widget already saved on the page may be
    // submitted under a different region than the one owning it today.
    // Snapshot every page-owned widget by id up front so the destination
    // region can claim the existing instance (preserving its server-side
    // relationships) instead of failing with "Cannot find widget id".
    Map<String, PSWidgetItem> pageWidgetsById = new java.util.HashMap<>();
    Map<String, String> pageWidgetRegionById = new java.util.HashMap<>();
    if (psPage.getRegionBranches() != null) {
      for (PSRegionWidgets assoc :
          psPage.getRegionBranches().getRegionWidgetAssociations()) {
        for (PSWidgetItem item : assoc.getWidgetItems()) {
          if (item != null && item.getId() != null && !item.getId().isBlank()) {
            pageWidgetsById.put(item.getId(), item);
            pageWidgetRegionById.put(item.getId(), assoc.getRegionId());
          }
        }
      }
    }
    Set<String> claimedWidgetIds = new java.util.HashSet<>();
    // (widgetId, sourceRegionName) per accepted relocation (#9370).
    List<String[]> relocations = new ArrayList<>();

    for (Region updateRegion : updateRegions) {
      PSMergedRegion existingRegion = regionMap.get(updateRegion.getName());
      Collection<Widget> updateWidgets = ApiUtils.orEmpty(updateRegion.getWidgets());
      if (existingRegion != null
          && updateWidgets != null
          && CollectionUtils.isEmpty(existingRegion.getSubRegions())) {

        PSMergedRegionOwner owner = existingRegion.getOwner();

        List<PSWidgetInstance> existingInstances = existingRegion.getWidgetInstances();
        if (existingInstances == null) {
          existingInstances = new ArrayList<>();
        }

        int instanceSize = existingInstances.size();

        // Can modify region if it is owned by the page, or there are
        // not widgets in it from the template
        boolean regionEditable = (instanceSize == 0 || owner.equals(PSMergedRegionOwner.PAGE));

        boolean clearRegion =
            updateRegion.getWidgets() == null || updateRegion.getWidgets().isEmpty();
        List<PSWidgetItem> updateWidgetList = new ArrayList<>();
        List<PSWidgetItem> newWidgetList = new ArrayList<>();

        for (Widget updateWidget : ApiUtils.orEmpty(updateRegion.getWidgets())) {

          // ID-bearing submissions resolve exclusively by ID (#9370): a
          // name match against a different instance in this region would
          // claim the wrong widget (e.g. a removed namesake) and discard
          // the submitted source instance.
          PSWidgetItem existingWidget =
              StringUtils.isNotEmpty(updateWidget.getId())
                  ? findWidgetById(existingInstances, updateWidget.getId())
                  : findWidget(existingInstances, updateWidget);

          if (existingWidget != null
              && StringUtils.isNotEmpty(updateWidget.getId())
              && !claimedWidgetIds.add(updateWidget.getId())) {
            throw new RuntimeException(
                "Widget id "
                    + updateWidget.getId()
                    + " is submitted under more than one region");
          }

          if (existingWidget == null && regionEditable) {
            if (StringUtils.isNotEmpty(updateWidget.getId())) {
              // Relocate an existing page widget submitted under a new
              // region (#9370) when its source region is editable and the
              // instance has not already been claimed by another region in
              // this payload; otherwise fail closed as before.
              PSWidgetItem relocated =
                  relocatablePageWidget(
                      pageWidgetsById,
                      pageWidgetRegionById,
                      regionMap,
                      updateWidget.getId(),
                      updateRegion.getName());
              if (relocated != null && claimedWidgetIds.add(updateWidget.getId())) {
                existingWidget = relocated;
                // Persist the client's collision-free instance name
                // (#9370): reusing the instance without its submitted
                // name would leave a duplicate name in the destination.
                if (StringUtils.isNotBlank(updateWidget.getName())) {
                  String oldName = relocated.getName().orElse("");
                  if (!oldName.equals(updateWidget.getName())) {
                    outcome.renames.add(
                        new String[] {updateWidget.getId(), updateWidget.getName()});
                  }
                  relocated.setName(updateWidget.getName());
                }
                relocations.add(
                    new String[] {
                      updateWidget.getId(), pageWidgetRegionById.get(updateWidget.getId())
                    });
              } else {
                throw new RuntimeException(
                    "Cannot find widget id "
                        + updateWidget.getId()
                        + " on region "
                        + updateRegion.getName());
              }
            }

            if (existingWidget == null) {
              if (StringUtils.isEmpty(updateWidget.getId())
                  && StringUtils.isEmpty(updateWidget.getName())) {
                throw new RuntimeException("Must specify either id or name on widget");
              }

              existingWidget = new PSWidgetItem();
              existingWidget.setDefinitionId(updateWidget.getType());
              existingWidget.setId(updateWidget.getId());
              existingWidget.setName(updateWidget.getName());
              // Duplicated widgets (#9370) carry the source instance id:
              // clone its server-side configuration onto the new instance
              // (submitted inspector rows, when present, win below, #9488).
              if (StringUtils.isNotBlank(updateWidget.getDuplicateOfId())) {
                PSWidgetItem source = pageWidgetsById.get(updateWidget.getDuplicateOfId());
                if (source != null) {
                  if (StringUtils.isBlank(updateWidget.getType())) {
                    existingWidget.setDefinitionId(source.getDefinitionId());
                  }
                  source.getDescription().ifPresent(existingWidget::setDescription);
                  existingWidget.setProperties(new HashMap<>(source.getProperties()));
                  existingWidget.setCssProperties(new HashMap<>(source.getCssProperties()));
                }
              }
            }
          }
          // Inspector fields (#9488): name/description/properties apply only
          // inside editable regions; locked template widgets stay untouched.
          if (existingWidget != null && regionEditable) {
            applyWidgetInspectorFields(existingWidget, updateWidget, outcome);
          }
          // will add placeholder nulls for non editable regions
          newWidgetList.add(existingWidget);

          updateWidgetList.add(existingWidget);
        }

        // Region CSS class (#9488), extracted to keep this loop readable.
        if (regionEditable
            && applyRegionCssClass(psPage, template, existingRegion, updateRegion)) {
          savePage = true;
        }

        // update region widgets

        if (regionEditable && !(updateWidgets.isEmpty() && existingInstances.isEmpty())) {

          Set<PSRegionWidgets> widgetAssoc =
              psPage.getRegionBranches().getRegionWidgetAssociations();

          // Manually remove items. remove method does not work due to
          // hashcode/equals not correct D-01991
          Set<PSRegionWidgets> newWidgetAssoc = new HashSet<>();
          for (PSRegionWidgets widgetToAdd : widgetAssoc) {
            if (!widgetToAdd.getRegionId().equals(updateRegion.getName())) {
              newWidgetAssoc.add(widgetToAdd);
            }
          }

          if (!clearRegion) {
            pullTemplateRegionToPage(psPage, template, updateRegion.getName());
          }

          psPage.getRegionBranches().setRegionWidgetAssociations(newWidgetAssoc);

          psPage
              .getRegionBranches()
              .setRegionWidgets(updateRegion.getName(), updateWidgetList);

          savePage = true;
        }

      } else {
        // log ignoring unknown region.
      }
    }

    // Atomic relocation (#9370): a payload that submits only the
    // destination region must not leave the widget associated with its
    // source region as well.
    for (String[] relocation : relocations) {
      String widgetId = relocation[0];
      String sourceRegionName = relocation[1];
      if (psPage.getRegionBranches() == null || sourceRegionName == null) {
        continue;
      }
      for (PSRegionWidgets assoc :
          psPage.getRegionBranches().getRegionWidgetAssociations()) {
        if (sourceRegionName.equals(assoc.getRegionId()) && assoc.getWidgetItems() != null) {
          assoc.getWidgetItems().removeIf(item -> widgetId.equals(item.getId()));
        }
      }
    }

    assertProposedWidgetNamesUnique(psPage, regionMap, outcome);

    outcome.changed = savePage;
    return outcome;
  }

  private void getRegionInfo(URI baseUri, Page page, PSPage psPage, PSTemplate template)
      throws BackendException, PSDataServiceException {

    boolean existingPage = StringUtils.isNotEmpty(psPage.getId());

    List<Region> itemRegions = new ArrayList<>();
    page.setBody(itemRegions);

    PSAbstractMergedRegionTree tree =
        new PSMergedRegionTree(widgetService, template.getRegionTree(), psPage.getRegionBranches());

    Map<String, PSRelationship> assetWidgets =
        (psPage.getId() == null) ? new HashMap<>() : getUsedPageAssets(psPage, template);

    HashSet<String> emptyTemplateWidgetIds = emptyTemplateWidgetIdSet(template);

    for (Entry<String, PSMergedRegion> regionEntry : tree.getMergedRegionMap().entrySet()) {

      String regionName = regionEntry.getKey();
      PSMergedRegion mergedRegion = regionEntry.getValue();
      if (!CollectionUtils.isEmpty(mergedRegion.getSubRegions())) {
        continue;
      }
      Region itemRegion = new Region();
      itemRegion.setName(regionName);
      itemRegions.add(itemRegion);

      itemRegion.setType(mergedRegion.getOwner().name());
      applyMergedRegionCssClass(itemRegion, mergedRegion);

      boolean readOnlyRegion = isReadOnlyTemplateRegion(mergedRegion);

      List<PSWidgetItem> existingRegionWidgets = getMergedWidgetItemsForRegion(tree, regionName);

      // end update regions

      itemRegion.setEditable(!readOnlyRegion);
      List<Widget> regionWidgets = new ArrayList<>();
      itemRegion.setWidgets(regionWidgets);

      if (existingRegionWidgets != null) {

        for (PSWidgetItem widget : existingRegionWidgets) {
          regionWidgets.add(
              newRegionWidget(
                  baseUri, widget, assetWidgets.get(widget.getId()), emptyTemplateWidgetIds,
                  readOnlyRegion));
        }
      }
    }
  }

  /** Ids of the template's empty widgets, whose instances stay editable (#9167 extraction). */
  private static HashSet<String> emptyTemplateWidgetIdSet(PSTemplate template) {
    Set<PSWidgetItem> emptyTemplateWidgets = getEmptyTemplateWidgets(template);
    HashSet<String> emptyTemplateWidgetIds = new HashSet<>();
    for (PSWidgetItem emptyTemplateWidgetId : emptyTemplateWidgets) {
      emptyTemplateWidgetIds.add(emptyTemplateWidgetId.getId());
    }
    return emptyTemplateWidgetIds;
  }

  /**
   * Copy the merged region's CSS class onto the wire region (#9167): the chosen
   * (page-override or template) region node carries it (#9488); locked regions expose the
   * template value read-only. A blank class becomes {@code null}.
   */
  private static void applyMergedRegionCssClass(Region itemRegion, PSMergedRegion mergedRegion) {
    if (mergedRegion.getOriginalRegion() != null) {
      String mergedCssClass = mergedRegion.getOriginalRegion().getCssClass();
      itemRegion.setCssClass(StringUtils.isBlank(mergedCssClass) ? null : mergedCssClass);
    }
  }

  /**
   * Whether a template-owned merged region is read-only (#9167): template regions carrying
   * sub-regions or widget instances cannot be edited from the page.
   */
  private static boolean isReadOnlyTemplateRegion(PSMergedRegion mergedRegion) {
    if (mergedRegion.getOwner() == PSMergedRegionOwner.TEMPLATE) {

      List<PSMergedRegion> subRegions = mergedRegion.getSubRegions();
      List<PSWidgetInstance> widgetInstances = mergedRegion.getWidgetInstances();

      if ((subRegions != null && !subRegions.isEmpty())
          || (widgetInstances != null && !widgetInstances.isEmpty())) {
        return true;
      }
    }
    return false;
  }

  /**
   * Build one wire widget for a merged widget item (#9167): identity/inspector fields,
   * scope/editable flags, and any linked asset content.
   */
  private Widget newRegionWidget(
      URI baseUri,
      PSWidgetItem widget,
      PSRelationship assetRels,
      Set<String> emptyTemplateWidgetIds,
      boolean readOnlyRegion)
      throws BackendException, PSDataServiceException {
    String name = ApiUtils.orNull(widget.getName());
    String id = widget.getId();
    Widget itemWidget = new Widget();

    itemWidget.setId(id);
    itemWidget.setName(name);
    itemWidget.setType(widget.getDefinitionId());
    // Inspector fields (#9488): description + property rows ride the
    // override wire so unlocked-region widgets can be edited in
    // Page Layout mode; empty maps stay omitted (NON_NULL lean wire).
    itemWidget.setDescription(widget.getDescription().orElse(null));
    if (!widget.getProperties().isEmpty()) {
      itemWidget.setProperties(widgetPropertyRows(widget.getProperties()));
    }
    if (!widget.getCssProperties().isEmpty()) {
      itemWidget.setCssProperties(widgetPropertyRows(widget.getCssProperties()));
    }

    itemWidget.setScope(Widget.SCOPE_LOCAL);

    // we can edit a widget if it is from a template and empty
    // or from the page.
    if (emptyTemplateWidgetIds.contains(id) || !readOnlyRegion) {
      itemWidget.setEditable(true);
    } else {
      itemWidget.setEditable(false);
    }

    attachWidgetAsset(baseUri, itemWidget, assetRels);

    // get content for asset.
    return itemWidget;
  }

  /**
   * Attach the linked asset (shared or local) to a wire widget (#9167); widgets without an
   * asset relationship keep no asset. Local assets expose their non-system fields.
   */
  private void attachWidgetAsset(URI baseUri, Widget itemWidget, PSRelationship assetRels)
      throws BackendException, PSDataServiceException {
    if (assetRels == null) {
      return;
    }

    Asset asset = new Asset();
    itemWidget.setAsset(asset);

    boolean isLocal = assetRels.getConfig().getName().equals("LocalContent");

    itemWidget.setScope(isLocal ? Widget.SCOPE_LOCAL : Widget.SCOPE_SHARED);

    PSLocator assetLocator = assetRels.getDependent();
    assetLocator.setRevision(-1);

    String guidString = idMapper.getString(assetLocator);

    if (!isLocal) {
      itemWidget.setAsset(assetAdaptor.getSharedAsset(baseUri, guidString));
    } else {
      PSAsset assetItem;
      try {
        assetItem = assetService.load(guidString, true);
      } catch (IPSAssetService.PSAssetServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
      if (assetItem != null) {
        populateLocalAssetFields(asset, assetItem);
      }
    }
  }

  /**
   * Copy a loaded local asset's user fields onto the wire asset (#9167), skipping system
   * ({@code sys_*}), {@code revision}, and {@code jcr:*} fields.
   */
  private static void populateLocalAssetFields(Asset asset, PSAsset assetItem) {
    AssetFieldList restAssetFields = new AssetFieldList();
    asset.setFields(restAssetFields);

    Map<String, Object> assetFields = assetItem.getFields();

    for (Entry<String, Object> field : assetFields.entrySet()) {
      String fieldName = field.getKey();
      if (!fieldName.startsWith("sys_")
          && !fieldName.equals("revision")
          && !fieldName.startsWith("jcr:")) {
        String value = (field.getValue() == null) ? null : field.getValue().toString();
        restAssetFields.add(new AssetField(field.getKey(), value));
      }
    }
  }

  /**
   * Returns the existing page widget {@code widgetId} when it may relocate into {@code
   * targetRegionName} (#9370): the widget is page-owned today under a different region and
   * that source region is editable (page-owned, or a template region carrying no instances).
   * Anything else returns {@code null} so the caller fails closed.
   */
  private PSWidgetItem relocatablePageWidget(
      Map<String, PSWidgetItem> pageWidgetsById,
      Map<String, String> pageWidgetRegionById,
      Map<String, PSMergedRegion> regionMap,
      String widgetId,
      String targetRegionName) {
    PSWidgetItem item = pageWidgetsById.get(widgetId);
    String sourceRegionName = pageWidgetRegionById.get(widgetId);
    if (item == null
        || sourceRegionName == null
        || sourceRegionName.equals(targetRegionName)) {
      return null;
    }
    PSMergedRegion source = regionMap.get(sourceRegionName);
    if (source == null) {
      return null;
    }
    List<PSWidgetInstance> sourceInstances = source.getWidgetInstances();
    boolean sourceEditable =
        sourceInstances == null
            || sourceInstances.isEmpty()
            || PSMergedRegionOwner.PAGE.equals(source.getOwner());
    return sourceEditable ? item : null;
  }

  private PSWidgetItem findWidgetById(List<PSWidgetInstance> existingInstances, String widgetId) {
    for (PSWidgetInstance instance : existingInstances) {
      PSWidgetItem widget = instance.getItem();
      if (widget != null && widgetId.equals(widget.getId())) {
        return widget;
      }
    }
    return null;
  }

  private PSWidgetItem findWidget(List<PSWidgetInstance> existingInstances, Widget updateWidget) {
    // An explicit ID match always wins over a name match (#9370): two
    // instances may share a name across a relocation rename boundary.
    if (updateWidget.getId() != null) {
      PSWidgetItem byId = findWidgetById(existingInstances, updateWidget.getId());
      if (byId != null) {
        return byId;
      }
    }
    for (PSWidgetInstance instance : existingInstances) {
      PSWidgetItem widget = instance.getItem();

      if (updateWidget.getName() != null
          && widget.getName().isPresent()
          && updateWidget.getName().equals(widget.getName().orElse(null))) {
        return widget;
      }
    }
    return null;
  }

  private void pullTemplateRegionToPage(PSPage psPage, PSTemplate template, String regionName) {
    List<PSRegion> currentRegions = psPage.getRegionBranches().getRegions();

    if (currentRegions == null) {
      currentRegions = new ArrayList<>();
    }

    boolean found = false;
    for (PSRegion checkRegion : currentRegions) {
      if (checkRegion != null && checkRegion.getRegionId().equals(regionName)) {
        found = true;
        break;
      }
    }

    if (!found) {
      PSRegion tempRegion = null;

      for (PSRegion tempRegionLoop : template.getRegionTree().getDescendentRegions()) {
        if (regionName.equals(tempRegionLoop.getRegionId())) {
          tempRegion = tempRegionLoop;
          tempRegion.setStartTag(null);
          tempRegion.setEndTag(null);
          break;
        }
      }

      currentRegions.add(tempRegion);
    }
    psPage.getRegionBranches().setRegions(currentRegions);
  }

  private List<PSWidgetItem> getMergedWidgetItemsForRegion(
      PSAbstractMergedRegionTree tree, String regionName) {
    List<PSWidgetInstance> existingRegionWidgetInstances =
        tree.getMergedRegionMap().get(regionName).getWidgetInstances();
    List<PSWidgetItem> existingRegionWidgets = new ArrayList<>();
    if (existingRegionWidgetInstances != null) {
      for (PSWidgetInstance existingRegionWidgetInstance : existingRegionWidgetInstances) {
        existingRegionWidgets.add(existingRegionWidgetInstance.getItem());
      }
    }
    return existingRegionWidgets;
  }

  @Override
  public Page renamePage(URI baseUri, String siteName, String path, String pageName, String newName)
      throws BackendException, PSDataServiceException {

    checkAPIPermission();

    var url = new UrlParts(siteName, path, pageName);

    var folderUrl = new UrlParts(url.getSite(), url.getPath(), null);
    var pathServicePath = StringUtils.substring(folderUrl.getUrl(), 1);
    String originalName = pageName;
    try {
      pathService.find(pathServicePath);
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new FolderNotFoundException();
    }

    // If required state is not set then get current state to return to.
    String endState = "Draft";
    String currentState = "Draft"; // PXA This seems mostly for debugging
    // purposes?
    PSPage psPage;
    try {
      psPage = pageService.findPageByPath(url.getUrl());
    } catch (IPSPageService.PSPageException | PSValidationException e) {
      throw new BackendException(e.getMessage(), e);
    }

    if (psPage == null) {
      throw new PageNotFoundException(
          "Unable to rename Page: " + url.getUrl() + " as the target Page was not found.");
    }
    currentState = getWorkflowState(psPage);
    endState = currentState;

    if (!wfHelper.isCheckedOutToCurrentUser(psPage.getId())) {
      try {
        itemWorkflowService.forceCheckOut(psPage.getId());
      } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
    }

    psPage.setName(newName);

    // Save the Page
    try {
      psPage = pageService.save(psPage);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }

    // Make sure the metadata change event is queued as well
    pageService.savePageMetadata(psPage.getId());

    if (wfHelper.isCheckedOutToCurrentUser(psPage.getId())) {
      try {
        itemWorkflowService.checkIn(psPage.getId());
      } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
    }

    return getPage(baseUri, url.getSite(), url.getPath(), newName);
  }

  @Override
  public Page updatePage(URI baseUri, Page toPage) throws BackendException, PSDataServiceException {
    checkAPIPermission();

    var url =
        new UrlParts(
            toPage.getSiteName(),
            toPage.getFolderPath(),
            toPage.getName());

    var folderUrl =
        new UrlParts(toPage.getSiteName(), toPage.getFolderPath(), null);
    var pathServicePath = StringUtils.substring(folderUrl.getUrl(), 1);

    try {
      pathService.find(pathServicePath);

    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      throw new FolderNotFoundException();
    }
    PSPage psPage;
    try {
      psPage = pageService.findPageByPath(url.getUrl());
    } catch (IPSPageService.PSPageException | PSValidationException e) {
      throw new BackendException(e.getMessage(), e);
    }
    if (psPage == null) {
      if (PSFolderPathUtils.testHasInvalidChars(toPage.getName())) {
        throw new IllegalArgumentException(
            "Cannot create a page with following chars in the name"
                + SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS);
      }

      createNewPage(baseUri, toPage, null);
    } else {

      createNewPage(baseUri, toPage, psPage);
    }

    Page currentPage =
        getPage(
            baseUri,
            toPage.getSiteName(),
            toPage.getFolderPath(),
            toPage.getName());

    return currentPage;
  }

  private void updateBookmarkedUsers(String pageId, List<String> users) {
    for (String u : users) {
      try {
        itemService.addToMyPages(u, pageId);
      } catch (Exception e) {
        log.warn("Error adding Page {} to the Recent list for user {}", pageId, u);
      }
    }
  }

  private void updateRecentUsers(String pageId, List<String> users) {
    for (String u : users) {
      try {
        recentService.addRecentItemByUser(u, pageId);
      } catch (Exception e) {
        log.warn("Error adding Page {} to the Recent list for user {}", pageId, u);
      }
    }
  }

  private void createNewPage(URI baseUri, Page toPage, PSPage page)
      throws BackendException, PSDataServiceException {
    boolean newPage = (page == null);

    if (page == null) {
      page = new PSPage();
    }

    // If required state is not set then get current state to return to.
    String endState = resolveEndState(toPage, newPage, page);

    forceCheckoutForUpdate(page, newPage);

    UrlParts folderUrl =
        new UrlParts(toPage.getSiteName(), toPage.getFolderPath(), null);

    // set default values
    if (newPage) {
      page.setTitle(toPage.getName());
      page.setLinkTitle(toPage.getName());
    }

    applyCodeInfo(page, toPage);

    applySeoInfo(page, toPage);
    // default linktitle to name
    if (toPage.getDisplayName() != null) {
      page.setLinkTitle(toPage.getDisplayName());
    }

    if (toPage.getName() != null) {
      page.setName(toPage.getName());
    }

    PSTemplate template = null;
    String templateId = resolveTemplateId(page, toPage);

    template = templateService.load(templateId);

    if (toPage.getDisplayName() != null) {
      page.setLinkTitle(toPage.getDisplayName());
    }

    // Snapshot the page's named asset relationships BEFORE the region
    // update (#9370): a cross-region relocation may rename its widget in
    // this payload, and the renamed PDU_WIDGET_NAME must be re-synced
    // after the save or the by-name content finder orphans the moved
    // widget's content. This is the full-page counterpart of the
    // overrides-path sync in updatePageLayoutStyleOverrides. The same
    // snapshot must also resolve duplicateOfId in the asset pass after
    // the save (#9506): a source widget removed in this payload is
    // absent from any post-save re-query. A brand-new page has neither
    // pre-existing assets nor relocations.
    Map<String, PSRelationship> preChangeAssetWidgets =
        snapshotPreChangeAssetWidgets(toPage, page, template, newPage);
    RegionUpdateOutcome outcome = updateRegionInfo(toPage, page, template);
    page = saveCreatedPage(page);
    syncRelocatedWidgetRelationshipNames(page, preChangeAssetWidgets, outcome.renames);

    if (toPage.getBookmarkedUsers() != null && !toPage.getBookmarkedUsers().isEmpty()) {
      updateBookmarkedUsers(page.getId(), toPage.getBookmarkedUsers());
    }

    if (toPage.getRecentUsers() != null && !toPage.getBookmarkedUsers().isEmpty()) {
      updateRecentUsers(page.getId(), toPage.getBookmarkedUsers());
    }

    // getRegionInfo(toPage, page, template, false);

    // Resolve assets against the pre-change snapshot (see above), not a
    // post-save re-query, so a duplicate whose source was removed in
    // this same save still resolves duplicateOfId (#9506), mirroring
    // the overrides path. New pages keep the post-save query.
    if (preChangeAssetWidgets != null) {
      updateAssetInfo(baseUri, toPage, page, template, preChangeAssetWidgets);
    } else {
      updateAssetInfo(baseUri, toPage, page, template);
    }

    applyCalendarAndPageFields(toPage, page);

    String currentState = setWorkflowState(page.getId(), endState, new ArrayList<>());

    checkInAfterCreate(page);
  }

  /**
   * Resolve the workflow state to transition the saved page to (#9167): the submitted state
   * when present, otherwise the page's current state ({@code Draft} for a new page).
   */
  private String resolveEndState(Page toPage, boolean newPage, PSPage page) {
    // If required state is not set then get current state to return to.
    String currentState = "Draft"; // PXA This seems mostly for debugging
    // purposes?
    if (!newPage) {
      currentState = getWorkflowState(page);
    }

    WorkflowInfo wfInfo = toPage.getWorkflow();
    String state = wfInfo == null ? null : wfInfo.getState();
    if (StringUtils.isNotEmpty(state)) {
      return state;
    }
    return currentState;
  }

  /**
   * Force-checkout an existing page for update unless already checked out to the current user
   * (#9167); new pages skip the checkout entirely (short-circuit preserved).
   */
  private void forceCheckoutForUpdate(PSPage page, boolean newPage)
      throws BackendException, PSDataServiceException {
    if (!newPage && !wfHelper.isCheckedOutToCurrentUser(page.getId())) {
      try {
        itemWorkflowService.forceCheckOut(page.getId());
      } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
    }
  }

  /** Copy the submitted code-info snippets onto the page, skipping null values (#9167). */
  private static void applyCodeInfo(PSPage page, Page toPage) {
    CodeInfo code = toPage.getCode();
    if (code != null) {
      String head = code.getHead();
      if (head != null) {
        page.setAdditionalHeadContent(head);
      }
      String afterStart = code.getAfterStart();
      if (afterStart != null) {
        page.setAfterBodyStartContent(afterStart);
      }
      String beforeClose = code.getBeforeClose();
      if (beforeClose != null) {
        page.setBeforeBodyCloseContent(beforeClose);
      }
    }
  }

  /** Copy the submitted SEO info onto the page (#9167); noindex is always set when present. */
  private static void applySeoInfo(PSPage page, Page toPage) {
    SeoInfo seo = toPage.getSeo();
    if (seo != null) {
      if (seo.getMetaDescription() != null) {
        page.setDescription(seo.getMetaDescription());
      }

      // default title to page name
      if (seo.getBrowserTitle() != null) {
        page.setTitle(seo.getBrowserTitle());
      }

      Boolean hideSearch = seo.getHideSearch();
      page.setNoindex((hideSearch != null && hideSearch) ? "true" : "false");

      List<String> tags = seo.getTags();
      if (tags != null) {
        page.setTags(tags);
      }
    }
  }

  /**
   * Resolve the template id for the save (#9167): a submitted template name is looked up and
   * stamped on the page; otherwise the page's existing template id is required.
   */
  private String resolveTemplateId(PSPage page, Page toPage) throws PSDataServiceException {
    String templateName = toPage.getTemplateName();

    if (templateName != null && !templateName.isEmpty()) {
      String templateId =
          idMapper.getString(
              templateService.findUserTemplateIdByName(
                  templateName, toPage.getSiteName()));

      page.setTemplateId(templateId);
      return templateId;
    }

    String templateId = page.getTemplateId();
    if (StringUtils.isEmpty(templateId)) {
      throw new RuntimeException("templateName is required");
    }
    return templateId;
  }

  /**
   * Snapshot pre-change asset relationships for an existing page submitted with a body
   * (#9167); brand-new pages and body-less submissions have no snapshot.
   */
  private Map<String, PSRelationship> snapshotPreChangeAssetWidgets(
      Page toPage, PSPage page, PSTemplate template, boolean newPage)
      throws PSDataServiceException {
    return !newPage && toPage.getBody() != null && !toPage.getBody().isEmpty()
        ? getUsedPageAssets(page, template)
        : null;
  }

  /** Save the page, wrapping data-service failures (#9167); returns the saved page. */
  private PSPage saveCreatedPage(PSPage page) throws BackendException {
    try {
      return pageService.save(page);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  /**
   * Apply calendar/post-date/category/summary fields to the content item and persist +
   * notify when anything changed (#9167). Field expressions (including the start-date
   * branch's end-date formatting) are preserved verbatim.
   */
  private void applyCalendarAndPageFields(Page toPage, PSPage page) throws BackendException {
    CalendarInfo calInfo = toPage.getCalendar();
    List<String> categories = toPage.getSeo() == null ? null : toPage.getSeo().getCategories();

    boolean isUpdated = false;
    FastDateFormat dateFormat = FastDateFormat.getInstance("yyyy-MM-dd HH:mm:ss.S");
    PSContentItem contentItem;
    try {
      contentItem = contentItemDao.find(page.getId());
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
    Map<String, Object> fields = contentItem.getFields();
    if (calInfo != null) {
      if (calInfo.getCalendars() != null) {
        fields.put("page_calendar", calInfo.getCalendars());
      }
      if (calInfo.getStartDate() != null) {
        fields.put("page_start_date", dateFormat.format(calInfo.getEndDate()));
      }
      if (calInfo.getEndDate() != null) {
        fields.put("page_end_date", dateFormat.format(calInfo.getEndDate()));
      }
      isUpdated = true;
    }
    if (toPage.getOverridePostDate() != null) {
      fields.put("sys_contentpostdate", dateFormat.format(toPage.getOverridePostDate()));
      isUpdated = true;
    }
    if (categories != null) {
      fields.put("page_categories_tree", categories);
      isUpdated = true;
    }
    // Setting to null or empty string is the same as auto generate.
    if (toPage.getSummary() != null) {
      if (StringUtils.isNotBlank(toPage.getSummary())) {
        fields.put("auto_generate_summary", "0");
        fields.put("page_summary", toPage.getSummary());
      } else {
        fields.put("auto_generate_summary", "1");
      }
      isUpdated = true;
    }

    if (isUpdated) {
      try {
        contentItemDao.save(contentItem);
      } catch (PSDataServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
      PSPageChangeHandler ph = new PSPageChangeHandler();
      PSPageChangeEvent pageChangeEvent = new PSPageChangeEvent();
      pageChangeEvent.setPageId(page.getId());
      pageChangeEvent.setType(PSPageChangeEventType.PAGE_SAVED);
      ph.pageChanged(pageChangeEvent);
    }
  }

  /** Check the saved page back in when it is checked out to the current user (#9167). */
  private void checkInAfterCreate(PSPage page)
      throws BackendException, PSDataServiceException {
    if (wfHelper.isCheckedOutToCurrentUser(page.getId())) {
      try {
        itemWorkflowService.checkIn(page.getId());
      } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
    }
  }

  private String getWorkflowState(PSPage page) {
    PSItemStateTransition transitions = itemWorkflowService.getTransitions(page.getId());

    String currentState = transitions.getStateName();

    return currentState;
  }

  /**
   * Keeps named asset relationships in sync when a relocated widget was renamed (#9370):
   * the content finder matches relationships by widget name, so a stale {@code
   * PDU_WIDGET_NAME} would orphan the moved widget's content.
   */
  private void syncRelocatedWidgetRelationshipNames(
      PSPage page, Map<String, PSRelationship> assetWidgets, List<String[]> renames)
      throws BackendException {
    if (assetWidgets == null || renames == null || renames.isEmpty()) {
      return;
    }
    for (String[] rename : renames) {
      PSRelationship rel = assetWidgets.get(rename[0]);
      if (rel == null) {
        continue;
      }
      try {
        PSAssetWidgetRelationship awRel =
            new PSAssetWidgetRelationship(
                page.getId(),
                Long.parseLong(rename[0]),
                rename[1],
                idMapper.getString(rel.getDependent()),
                0);
        awRel.setRelationshipId(rel.getId());
        awRel.setWidgetInstanceName(rename[1]);
        widgetAssetService.updateAssetWidgetRelationship(awRel);
      } catch (PSDataServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
    }
  }

  /**
   * Widgets to update must already have been created and saved. Widget asset will not be updated if
   * a widget name, or widget id has not been set.
   *
   * @param toPage
   * @param page
   * @param template
   */
  private void updateAssetInfo(URI baseUri, Page toPage, PSPage page, PSTemplate template)
      throws BackendException, PSDataServiceException {
    updateAssetInfo(baseUri, toPage, page, template, getUsedPageAssets(page, template));
  }

  private void updateAssetInfo(
      URI baseUri,
      Page toPage,
      PSPage page,
      PSTemplate template,
      Map<String, PSRelationship> assetWidgets)
      throws BackendException, PSDataServiceException {
    if (toPage.getBody() == null) {
      return;
    }


    PSAbstractMergedRegionTree tree =
        new PSMergedRegionTree(widgetService, template.getRegionTree(), page.getRegionBranches());

    Set<PSWidgetItem> emptyTemplateWidgets = getEmptyTemplateWidgets(template);
    HashSet<String> emptyTemplateWidgetIds = new HashSet<>();
    for (PSWidgetItem emptyTemplateWidgetId : emptyTemplateWidgets) {
      emptyTemplateWidgetIds.add(emptyTemplateWidgetId.getId());
    }

    List<Region> bodyRegions = toPage.getBody();
    if (bodyRegions != null) {
      for (Region region : bodyRegions) {
        PSMergedRegion systemRegion =
            tree.getMergedRegionMap().get(region.getName());
        if (systemRegion == null) {
          // Unknown/stale regions are ignored by updateRegionInfo; the
          // asset pass must not dereference them after persistence (#9370).
          continue;
        }
        List<Widget> widgets = region.getWidgets();
        List<PSWidgetInstance> systemRegionWidgets = systemRegion.getWidgetInstances();

        if (widgets != null) {
          for (Widget widget : widgets) {

            PSWidgetItem widgetItem = findWidget(systemRegionWidgets, widget);

            boolean isEditable =
                widgetItem != null
                    && (emptyTemplateWidgetIds.contains(widgetItem.getId())
                        || systemRegion.getOwner().equals(PSMergedRegionOwner.PAGE));

            if (isEditable && widget.getAsset() != null) {

              // Newly placed/duplicated widgets are submitted id-less; the
              // asset helpers below parse the submitted id, so backfill it
              // from the persisted instance matched above (#9370).
              if (StringUtils.isBlank(widget.getId())) {
                widget.setId(widgetItem.getId());
              }
              if (StringUtils.isBlank(widget.getType())) {
                widget.setType(widgetItem.getDefinitionId());
              }

              String id = widgetItem.getId();

              PSRelationship assetRels = assetWidgets.get(id);
              Asset asset = widget.getAsset();

              //
              if (assetRels != null && Boolean.TRUE.equals(asset.getRemove())) {
                try {
                  // delete asset
                  String toRemoveGuid = idMapper.getString(assetRels.getDependent());
                  if (assetRels.getConfig().getName().equals("LocalContent")) {
                    assetService.delete(toRemoveGuid);
                  } else {
                    // clear shared asset relationship but do not remove item
                    String assetId = idMapper.getString(assetRels.getDependent());
                    PSAssetWidgetRelationship awRel =
                        new PSAssetWidgetRelationship(
                            page.getId(),
                            Long.parseLong(widget.getId()),
                            widget.getType(),
                            assetId,
                            0);
                    assetService.clearAssetWidgetRelationship(awRel);
                  }
                } catch (PSDataServiceException | PSNotFoundException e) {
                  throw new BackendException(e.getMessage(), e);
                }
              } else {
                boolean requestSharedAsset =
                    (asset.getFolderPath() != null && asset.getName() != null);

                if (requestSharedAsset) {

                  updateSharedAsset(page, widget, assetRels, asset);

                } else {
                  updateLocalAsset(page, template, widget, id, assetRels, asset, assetWidgets);
                }
              }
            } // if ediable widget
          } // end loop widgets
        } // end if widgets
      } // end for body
    } // end if bodyRegions != null
  }


  /**
   * Clones the source widget's local asset for a duplicated widget (#9370), preserving typed
   * field values server-side. Returns the new asset id, or {@code null} when this submission is
   * not a duplicate of a local-asset widget (callers fall back to orphan/create handling).
   */
  private String cloneDuplicatedLocalAsset(
      PSPage page,
      Widget widget,
      String persistedWidgetId,
      Map<String, PSRelationship> assetWidgets)
      throws BackendException {
    if (StringUtils.isBlank(widget.getDuplicateOfId()) || assetWidgets == null) {
      return null;
    }
    PSRelationship sourceRel = assetWidgets.get(widget.getDuplicateOfId());
    if (sourceRel == null || !"LocalContent".equals(sourceRel.getConfig().getName())) {
      return null;
    }
    try {
      String sourceGuid = idMapper.getString(sourceRel.getDependent());
      PSAsset sourceAsset = assetService.load(sourceGuid, true);
      PSAsset copy = new PSAsset();
      copy.setType(sourceAsset.getType());
      String newName = nameGenerator.generateLocalContentName();
      copy.setName(newName);
      Map<String, Object> copyFields = copy.getFields();
      copyFields.putAll(sourceAsset.getFields());
      copyFields.put(IPSHtmlParameters.SYS_TITLE, newName);
      PSAsset saved = assetService.save(copy);
      PSAssetWidgetRelationship awRel =
          new PSAssetWidgetRelationship(
              page.getId(),
              Long.parseLong(persistedWidgetId),
              widget.getType(),
              saved.getId(),
              0);
      assetService.createAssetWidgetRelationship(awRel);
      return saved.getId();
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  private void updateLocalAsset(
      PSPage page,
      PSTemplate template,
      Widget widget,
      String id,
      PSRelationship assetRels,
      Asset asset,
      Map<String, PSRelationship> assetWidgets)
      throws BackendException {
    // LOCAL ASSET
    if (asset.getFields() == null) {
      return;
    }
    HashMap<String, String> fields = localAssetFields(asset);
    String guidString =
        assetRels == null
            ? resolveNewLocalAssetGuid(page, template, widget, id, assetWidgets, fields)
            : updateExistingLocalAsset(assetRels, fields);
    checkInLocalAsset(guidString);
  }

  /** Build the submitted field map for a local asset, skipping null-named fields (#9167). */
  private static HashMap<String, String> localAssetFields(Asset asset) {
    HashMap<String, String> fields = new HashMap<>();
    for (AssetField field : asset.getFields()) {
      String fieldName = field.getName();
      String fieldValue = field.getValue();
      if (fieldName != null) {
        fields.put(fieldName, fieldValue);
      }
    }
    return fields;
  }

  /**
   * Resolve the asset guid for a widget with no existing asset relationship (#9167): clone a
   * duplicated source asset when possible, otherwise re-associate a matching orphaned asset,
   * otherwise create and associate a new local asset.
   */
  private String resolveNewLocalAssetGuid(
      PSPage page,
      PSTemplate template,
      Widget widget,
      String id,
      Map<String, PSRelationship> assetWidgets,
      HashMap<String, String> fields)
      throws BackendException {
    // Duplicated local-asset widgets (#9370) clone the source
    // asset's typed server-side fields instead of round-tripping
    // lossy string-serialized wire fields.
    String guidString = cloneDuplicatedLocalAsset(page, widget, id, assetWidgets);
    if (guidString != null) {
      return guidString;
    }
    return associateOrphanedOrNewLocalAsset(page, template, widget, id, fields);
  }

  /**
   * Re-associate matching orphaned assets (same widget name/type), applying the submitted
   * fields to each in iteration order (#9167), or create and associate a new local asset when
   * none matches.
   */
  private String associateOrphanedOrNewLocalAsset(
      PSPage page, PSTemplate template, Widget widget, String id, HashMap<String, String> fields)
      throws BackendException {
    // Re Associate to unused asset if one
    // exists with same widget name.
    String guidString = null;
    Set<PSOrphanedAssetSummary> unusedAssets =
        PSPreviewPageUtils.getOrphanedAssetsSummaries(page, template);
    Iterator<PSOrphanedAssetSummary> iterator = unusedAssets.iterator();
    boolean foundOrphan = false;

    while (iterator.hasNext()) {

      PSOrphanedAssetSummary orphan = iterator.next();
      if (StringUtils.equals(widget.getName(), orphan.getName())
          && StringUtils.equals(widget.getType(), orphan.getType())) {
        foundOrphan = true;
        PSAssetWidgetRelationship awRel =
            new PSAssetWidgetRelationship(
                page.getId(),
                Long.parseLong(widget.getId()),
                widget.getType(),
                orphan.getId(),
                0);
        try {
          assetService.createAssetWidgetRelationship(awRel);

          guidString = orphan.getId();
          PSAsset assetItem = assetService.load(guidString, true);
          assetItem.getFields().putAll(fields);
          PSAsset savedAsset = assetService.save(assetItem);
          guidString = savedAsset.getId();
        } catch (PSDataServiceException e) {
          throw new BackendException(e.getMessage(), e);
        }
      }
    }

    if (!foundOrphan) {
      guidString = createAndAssociateLocalAsset(page.getId(), id, widget.getType(), fields);
    }
    return guidString;
  }

  /** Update the fields of the existing local asset linked by {@code assetRels} (#9167). */
  private String updateExistingLocalAsset(PSRelationship assetRels, HashMap<String, String> fields)
      throws BackendException {
    try {
      String guidString = idMapper.getString(assetRels.getDependent());
      PSAsset assetItem = assetService.load(guidString, true);
      itemWorkflowService.checkOut(guidString);
      assetItem.getFields().putAll(fields);
      PSAsset savedAsset = assetService.save(assetItem);
      return savedAsset.getId();
    } catch (IPSItemWorkflowService.PSItemWorkflowServiceException | PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  /** Check in the updated local asset when one was resolved (#9167). */
  private void checkInLocalAsset(String guidString) throws BackendException {
    if (guidString != null) {
      try {
        itemWorkflowService.checkIn(guidString);
      } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
        throw new BackendException(e.getMessage(), e);
      }
    }
  }


  private void updateSharedAsset(PSPage page, Widget widget, PSRelationship assetRels, Asset asset)
      throws BackendException {
    // existing asset.
    PSPathItem pathItem = null;
    boolean pathNotFound = true;
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9066, same as
    // #8758/#6325) — CMS logical repository path for IPSPathService.find, not an OS filesystem
    // path; '/' joins folderPath and name in finder form on every platform.
    String fullPath = asset.getFolderPath() + "/" + asset.getName();
    try {
      pathItem = pathService.find(fullPath);
      pathNotFound = pathItem == null;
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      // We rethrow if the path not found later.
    }

    try {
      if (assetRels == null) {
        // new shared asset
        if (pathNotFound) {
          throw new AssetNotFoundException();
        }
        PSAssetWidgetRelationship awRel =
            new PSAssetWidgetRelationship(
                page.getId(),
                Long.parseLong(widget.getId()),
                widget.getType(),
                pathItem.getId(),
                0);
        awRel.setResourceType(PSAssetResourceType.shared);
        assetService.createAssetWidgetRelationship(awRel);
      } else if (assetRels.getConfig().getName().equals("LocalContent")) {
        if (!pathNotFound) {
          throw new BackendException(
              "Cannot convert local asset to shared asset, asset already exists at " + fullPath);
        }
        PSAssetWidgetRelationship awRel =
            new PSAssetWidgetRelationship(
                page.getId(),
                Long.parseLong(widget.getId()),
                widget.getType(),
                idMapper.getString(assetRels.getDependent()),
                0);
        assetService.shareLocalContent(
            asset.getName(),
            StringUtils.substringAfter(asset.getFolderPath(), "/"),
            awRel);

      } else {
        if (pathItem == null) throw new AssetNotFoundException();

        if (idMapper.getContentId(pathItem.getId()) != assetRels.getDependent().getId()) {
          PSAssetWidgetRelationship awRel =
              new PSAssetWidgetRelationship(
                  page.getId(),
                  Long.parseLong(widget.getId()),
                  widget.getType(),
                  pathItem.getId(),
                  0);
          awRel.setResourceType(PSAssetResourceType.shared);
          awRel.setReplacedRelationshipId(assetRels.getId());
          assetService.updateAssetWidgetRelationship(awRel);
        }

        // else same so nothing to do.

      }
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  public IPSPathService getPathService() {
    return pathService;
  }

  public void setPathService(IPSPathService pathService) {
    this.pathService = pathService;
  }

  @Override
  public void deletePage(URI baseUri, String siteName, String path, String pageName)
      throws BackendException {
    checkAPIPermission();

    UrlParts url = new UrlParts(siteName, path, pageName);
    String pathServicePath = StringUtils.substring(url.getUrl(), 1);
    PSPathItem pathItem = null;
    try {
      pathItem = pathService.find(pathServicePath);

    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      // Change to say that path is not a page
      throw new PageNotFoundException();
    }

    if (!pathItem.getType().equals("percPage")) {
      throw new PageNotFoundException();
    }

    try {
      pageService.delete(pathItem.getId());
    } catch (PSValidationException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public Page getPage(URI baseUri, String id) throws BackendException {
    checkAPIPermission();

    try {

      Page page = new Page();

      PSPage psPage = pageService.load(id);

      if (psPage == null) {
        throw new PageNotFoundException(id);
      }

      PSItemProperties itemProperties = pathService.findItemProperties(psPage.getFolderPath());
      PSComponentSummary summ = wfHelper.getComponentSummary(itemProperties.getId());

      page.setName(psPage.getName());

      PSSiteSummary site = siteDataService.findByPath(psPage.getFolderPath() + psPage.getName());
      page.setSiteName(site.getName());
      page.setFolderPath(PSPathUtils.getBaseFolderFromPath(psPage.getFolderPath()));
      page.setId(psPage.getId());
      page.setDisplayName(psPage.getLinkTitle());

      PSTemplate template = templateService.load(psPage.getTemplateId());

      page.setTemplateName(template.getName());

      PSWorkflow wf = loadWorkflow(psPage.getWorkflowId());
      WorkflowInfo wfInfo = new WorkflowInfo();
      page.setWorkflow(wfInfo);
      wfInfo.setName(wf.getName());

      wfInfo.setCheckedOutUser(StringUtils.defaultString(summ.getCheckoutUserName()));
      if (summ.getCheckoutUserName() != null && !summ.getCheckoutUserName().isEmpty()) {
        wfInfo.setCheckedOut(true);
      } else {
        wfInfo.setCheckedOut(false);
      }

      wfInfo.setState(itemProperties.getStatus());

      SeoInfo seo = new SeoInfo();

      seo.setBrowserTitle(psPage.getTitle());

      // Other fields from internal content type

      // Find the content item for the given id
      PSContentItem contentItem = contentItemDao.find(psPage.getId());
      Map<String, Object> fields = contentItem.getFields();
      CalendarInfo calInfo = new CalendarInfo();
      page.setCalendar(calInfo);
      @SuppressWarnings("unchecked")
      List<String> calendarsValue = (List<String>) fields.get("page_calendar");
      calInfo.setCalendars(calendarsValue);
      String startDateStr = (String) fields.get("page_start_date");
      Date startDate = null;
      if (StringUtils.isNotEmpty(startDateStr)) {
        startDate = PSDateUtils.parseSystemDateString(startDateStr);
      }
      calInfo.setStartDate(startDate);

      String endDateStr = (String) fields.get("page_end_date");
      Date endDate = null;
      if (StringUtils.isNotEmpty(endDateStr)) {
        endDate = PSDateUtils.parseSystemDateString(endDateStr);
      }

      calInfo.setEndDate(endDate);

      String overridePostDateStr = (String) fields.get("sys_contentpostdate");
      Date overridePostDate = null;
      if (StringUtils.isNotEmpty(overridePostDateStr)) {
        overridePostDate = PSDateUtils.parseSystemDateString(overridePostDateStr);
      }

      page.setOverridePostDate(overridePostDate);

      @SuppressWarnings("unchecked")
      List<String> pageCategories = (List<String>) fields.get("page_categories_tree");
      if (pageCategories != null) {
        seo.setCategories(pageCategories);
      }

      String autoGenerate = (String) fields.get("auto_generate_summary");

      if ("1".equals(autoGenerate)) {
        page.setSummary("");
      } else {
        page.setSummary((String) fields.get("page_summary"));
      }

      boolean hideSearch =
          (psPage.getNoindex() != null && psPage.getNoindex().equalsIgnoreCase("true"));
      seo.setHideSearch(hideSearch);
      seo.setMetaDescription(psPage.getDescription());
      seo.setTags(new ArrayList<>(psPage.getTags()));

      page.setSeo(seo);

      CodeInfo code = new CodeInfo();
      page.setCode(code);
      code.setAfterStart(psPage.getAfterBodyStartContent());
      code.setBeforeClose(psPage.getBeforeBodyCloseContent());
      code.setHead(psPage.getAdditionalHeadContent());

      getRegionInfo(baseUri, page, psPage, template);

      return page;
    } catch (PSDataServiceException | IPSPathService.PSPathServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  @Override
  public PageLayoutStyleOverrides getPageLayoutStyleOverrides(URI baseUri, String pageId)
      throws BackendException {
    PSPage psPage = loadPageForOverrides(pageId);
    checkPageOverridePermission(psPage);
    PSTemplate template = loadTemplateForOverrides(psPage);
    return buildPageLayoutStyleOverrides(baseUri, psPage, template);
  }

  @Override
  public PageLayoutStyleOverrides updatePageLayoutStyleOverrides(
      URI baseUri, String pageId, PageLayoutStyleOverrides overrides) throws BackendException {
    if (overrides == null || (overrides.getBody() == null && overrides.getHead() == null)) {
      throw new WebApplicationException(
          "At least one of body or head is required for page layout/style overrides.",
          Response.Status.BAD_REQUEST);
    }
    PSPage psPage = loadPageForOverrides(pageId);
    checkPageOverridePermission(psPage);
    checkPageOverrideCheckoutConflict(psPage);
    PSTemplate template = loadTemplateForOverrides(psPage);

    boolean changed = false;
    Page regionDocument = null;
    List<String[]> relocationRenames = List.of();
    Map<String, PSRelationship> preChangeAssetWidgets = null;
    if (overrides.getBody() != null) {
      LayoutOverrideBody bodyOutcome = applyLayoutOverrideBody(overrides, psPage, template);
      regionDocument = bodyOutcome.regionDocument();
      preChangeAssetWidgets = bodyOutcome.preChangeAssetWidgets();
      changed = bodyOutcome.changed();
      relocationRenames = bodyOutcome.relocationRenames();
    }
    boolean headChanged = applyLayoutOverrideHead(overrides, psPage);
    changed = changed || headChanged;
    if (!changed) {
      return buildPageLayoutStyleOverrides(baseUri, psPage, template);
    }

    boolean checkedOutHere = false;
    try {
      checkedOutHere = checkoutPageForOverrides(psPage);
      PSPage saved = pageService.save(psPage);
      PSPage effective = saved != null ? saved : psPage;
      // Mirror the full-page save (#9370) for NEW asset associations
      // only: after region info persists (new widgets now carry server
      // ids), link placed/duplicated asset-backed widgets. Existing
      // widgets are deliberately excluded — re-running the full asset
      // pass on them would rewrite local asset fields from their
      // string-serialized wire form and corrupt multi-valued content
      // during ordinary layout-only saves.
      syncRelocatedWidgetRelationshipNames(effective, preChangeAssetWidgets, relocationRenames);
      syncNewLayoutOverrideAssets(
          baseUri, regionDocument, effective, template, preChangeAssetWidgets);
      if (checkedOutHere) {
        itemWorkflowService.checkIn(psPage.getId());
        checkedOutHere = false;
      }
      return buildPageLayoutStyleOverrides(baseUri, effective, template);
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      throw new BackendException(e.getMessage(), e);
    } finally {
      if (checkedOutHere) {
        checkInPageOnFailure(psPage);
      }
    }
  }

  /** Outcome of applying the body half of a layout/style override save (#9167 extraction). */
  private record LayoutOverrideBody(
      Page regionDocument,
      Map<String, PSRelationship> preChangeAssetWidgets,
      boolean changed,
      List<String[]> relocationRenames) {}

  /**
   * Apply the submitted body regions to a scratch {@link Page} (#9167): snapshots asset
   * relationships BEFORE the layout change (#9370, so a source widget removed in the same
   * payload still resolves for typed duplicate cloning), then runs the region update.
   */
  private LayoutOverrideBody applyLayoutOverrideBody(
      PageLayoutStyleOverrides overrides, PSPage psPage, PSTemplate template)
      throws BackendException {
    Page regionDocument = new Page();
    regionDocument.setBody(overrides.getBody());
    try {
      // Snapshot asset relationships BEFORE the layout change (#9370):
      // a source widget removed in the same payload must still resolve
      // for typed duplicate cloning.
      Map<String, PSRelationship> preChangeAssetWidgets = getUsedPageAssets(psPage, template);
      RegionUpdateOutcome outcome = updateRegionInfo(regionDocument, psPage, template);
      return new LayoutOverrideBody(
          regionDocument, preChangeAssetWidgets, outcome.changed, outcome.renames);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  /**
   * Apply the submitted head content when it differs from the stored value (#9167).
   *
   * @return whether the head changed (and therefore the page must be saved)
   */
  private static boolean applyLayoutOverrideHead(
      PageLayoutStyleOverrides overrides, PSPage psPage) {
    if (overrides.getHead() != null
        && !Objects.equals(overrides.getHead(), psPage.getAdditionalHeadContent())) {
      psPage.setAdditionalHeadContent(overrides.getHead());
      return true;
    }
    return false;
  }

  /**
   * Check the page out to the current user unless it already is (#9167), so the caller knows
   * whether this save owns the checkout and must check it back in.
   *
   * @return whether this call performed the checkout
   */
  private boolean checkoutPageForOverrides(PSPage psPage)
      throws PSDataServiceException, IPSItemWorkflowService.PSItemWorkflowServiceException {
    if (!wfHelper.isCheckedOutToCurrentUser(psPage.getId())) {
      itemWorkflowService.checkOut(psPage.getId());
      return true;
    }
    return false;
  }

  /**
   * Mirror the full-page asset pass for NEW widgets only (#9167): id-less asset-backed widgets
   * in the submitted body are collected into a scratch document and handed to {@link
   * #updateAssetInfo}; existing widgets are deliberately excluded (see the call site).
   */
  private void syncNewLayoutOverrideAssets(
      URI baseUri,
      Page regionDocument,
      PSPage effective,
      PSTemplate template,
      Map<String, PSRelationship> preChangeAssetWidgets)
      throws BackendException, PSDataServiceException {
    if (regionDocument != null && regionDocument.getBody() != null) {
      Page assetDocument = new Page();
      List<Region> assetRegions = new ArrayList<>();
      for (Region region : regionDocument.getBody()) {
        List<Widget> freshWidgets = new ArrayList<>();
        for (Widget widget : ApiUtils.orEmpty(region.getWidgets())) {
          if (StringUtils.isBlank(widget.getId()) && widget.getAsset() != null) {
            freshWidgets.add(widget);
          }
        }
        if (!freshWidgets.isEmpty()) {
          Region assetRegion = new Region();
          assetRegion.setName(region.getName());
          assetRegion.setWidgets(freshWidgets);
          assetRegions.add(assetRegion);
        }
      }
      if (!assetRegions.isEmpty()) {
        assetDocument.setBody(assetRegions);
        updateAssetInfo(baseUri, assetDocument, effective, template, preChangeAssetWidgets);
      }
    }
  }

  /** Best-effort check-in after a failed override save (#9167); failures are only logged. */
  private void checkInPageOnFailure(PSPage psPage) {
    try {
      itemWorkflowService.checkIn(psPage.getId());
    } catch (Exception cleanupError) {
      log.warn(
          "Could not check in page {} after failed layout/style override save: {}",
          psPage.getId(),
          cleanupError.getMessage());
    }
  }

  @Override
  public WidgetAssetScopeChange promotePageWidgetAsset(
      URI baseUri, String pageId, String widgetId, WidgetAssetPromoteRequest request)
      throws BackendException {
    if (request == null
        || StringUtils.isBlank(request.getWidgetType())
        || StringUtils.isBlank(request.getName())
        || StringUtils.isBlank(request.getFolderPath())) {
      throw new WebApplicationException(
          "widgetType, name and folderPath are required to promote a widget asset.",
          Response.Status.BAD_REQUEST);
    }
    long widgetIdLong = parseWidgetId(widgetId);
    WidgetAssetContext ctx = resolveWidgetAsset(pageId, widgetId, true);
    if (!ctx.local) {
      throw new WebApplicationException(
          "Widget asset on page " + pageId + " is not a local asset.", Response.Status.CONFLICT);
    }
    String name = request.getName().trim();
    // Finder form without a leading slash (for example "Assets/SiteA/shared").
    // The Assets segment must survive into shareLocalContent: copyAsset builds
    // the copy folder as getFolderPath("/" + path), which only maps to the
    // Assets repository root when the path still starts with "Assets/".
    // Stripping the first segment here (previous substringAfter form) produced
    // "//<folder>" and newCopies failed live (#9099).
    String folderPath = StringUtils.stripStart(request.getFolderPath().trim(), "/");
    // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8969, same as
    // #9066/#8758) — CMS logical repository path for IPSPathService.find, not an OS filesystem
    // path; '/' joins folderPath and name in finder form on every platform.
    String fullPath = folderPath + "/" + name;
    try {
      PSPathItem existing = pathService.find(fullPath);
      if (existing != null) {
        throw new WebApplicationException(
            "Cannot promote local asset to shared asset, asset already exists at " + fullPath,
            Response.Status.CONFLICT);
      }
    } catch (IPSPathService.PSPathServiceException | PSDataServiceException e) {
      // Not found at the target path: promotion may proceed (mirrors updateSharedAsset).
    }
    PSAssetWidgetRelationship awRel =
        new PSAssetWidgetRelationship(pageId, widgetIdLong, request.getWidgetType(), ctx.assetId, 0);
    String newAssetId;
    try {
      newAssetId = assetService.shareLocalContent(name, folderPath, awRel);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
    if (StringUtils.isBlank(newAssetId)) {
      throw new BackendException("Promoting the local asset did not return a shared asset id.");
    }
    return buildScopeChange(newAssetId, WidgetAssetScopeChange.SCOPE_SHARED, name, folderPath);
  }

  @Override
  public WidgetAssetScopeChange detachPageWidgetAsset(
      URI baseUri, String pageId, String widgetId, String widgetType) throws BackendException {
    if (StringUtils.isBlank(widgetType)) {
      throw new WebApplicationException(
          "widgetType is required to detach a widget asset.", Response.Status.BAD_REQUEST);
    }
    long widgetIdLong = parseWidgetId(widgetId);
    WidgetAssetContext ctx = resolveWidgetAsset(pageId, widgetId, true);
    if (ctx.local) {
      throw new WebApplicationException(
          "Widget asset on page " + pageId + " is not a shared asset.", Response.Status.CONFLICT);
    }
    PSAssetWidgetRelationship awRel =
        new PSAssetWidgetRelationship(pageId, widgetIdLong, widgetType, ctx.assetId, 0);
    awRel.setResourceType(PSAssetResourceType.shared);
    String newAssetId;
    try {
      newAssetId = assetService.detachSharedContent(awRel);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
    if (StringUtils.isBlank(newAssetId)) {
      throw new BackendException("Detaching the shared asset did not return a local asset id.");
    }
    return buildScopeChange(newAssetId, WidgetAssetScopeChange.SCOPE_LOCAL, null, null);
  }

  @Override
  public WidgetAssetUsage getPageWidgetAssetUsage(URI baseUri, String pageId, String widgetId)
      throws BackendException {
    parseWidgetId(widgetId);
    WidgetAssetContext ctx = resolveWidgetAsset(pageId, widgetId, false);
    if (itemService == null) {
      throw new BackendException("Asset usage service is not available.");
    }
    List<PSAssetSiteImpact> impacts = itemService.getAssetSiteImpact(List.of(ctx.assetId));
    WidgetAssetUsage usage = new WidgetAssetUsage();
    usage.setAssetId(ctx.assetId);
    usage.setScope(
        ctx.local ? WidgetAssetScopeChange.SCOPE_LOCAL : WidgetAssetScopeChange.SCOPE_SHARED);
    if (impacts != null && !impacts.isEmpty() && impacts.get(0) != null) {
      PSAssetSiteImpact impact = impacts.get(0);
      usage.setReferencingPages(usagePageLabels(impact));
      usage.setReferencingTemplates(usageTemplateLabels(impact));
    }
    usage.setUsageCount(
        usage.getReferencingPages().size() + usage.getReferencingTemplates().size());
    WidgetAssetScopeChange loaded =
        buildScopeChange(ctx.assetId, usage.getScope(), null, null);
    usage.setName(loaded.getName());
    usage.setFolderPath(loaded.getFolderPath());
    return usage;
  }

  /** Referencing page labels for one asset impact (name, falling back to path). */
  private static List<String> usagePageLabels(PSAssetSiteImpact impact) {
    List<String> labels = new ArrayList<>();
    if (impact.getOwnerPages() != null) {
      for (PSItemProperties owner : impact.getOwnerPages()) {
        if (owner == null) {
          continue;
        }
        String label = StringUtils.isNotBlank(owner.getName()) ? owner.getName() : owner.getPath();
        if (StringUtils.isNotBlank(label)) {
          labels.add(label);
        }
      }
    }
    return labels;
  }

  /** Referencing template labels for one asset impact. */
  private static List<String> usageTemplateLabels(PSAssetSiteImpact impact) {
    List<String> labels = new ArrayList<>();
    if (impact.getOwnerTemplates() != null) {
      for (var owner : impact.getOwnerTemplates()) {
        if (owner != null && StringUtils.isNotBlank(owner.getName())) {
          labels.add(owner.getName());
        }
      }
    }
    return labels;
  }

  /** Parsed widget asset context: owning page/template plus the widget's asset relationship. */
  private static class WidgetAssetContext {
    private final String assetId;
    private final boolean local;

    private WidgetAssetContext(String assetId, boolean local) {
      this.assetId = assetId;
      this.local = local;
    }
  }

  private static long parseWidgetId(String widgetId) {
    if (StringUtils.isBlank(widgetId)) {
      throw new WebApplicationException("Widget id is required.", Response.Status.BAD_REQUEST);
    }
    try {
      return Long.parseLong(widgetId.trim());
    } catch (NumberFormatException e) {
      throw new WebApplicationException(
          "Widget id must be numeric: " + widgetId, Response.Status.BAD_REQUEST);
    }
  }

  /**
   * Resolves the asset attached to one widget of a page under the same author gate as the
   * layout/style override contract (assignee/admin; checkout conflict for writes). Missing page
   * maps to 404 via {@link #loadPageForOverrides}; a widget without an asset maps to 404 too.
   */
  private WidgetAssetContext resolveWidgetAsset(String pageId, String widgetId, boolean write)
      throws BackendException {
    PSPage psPage = loadPageForOverrides(pageId);
    checkPageOverridePermission(psPage);
    if (write) {
      checkPageOverrideCheckoutConflict(psPage);
    }
    PSTemplate template = loadTemplateForOverrides(psPage);
    Map<String, PSRelationship> assetWidgets = getUsedPageAssets(psPage, template);
    PSRelationship rel = assetWidgets == null ? null : assetWidgets.get(widgetId);
    if (rel == null) {
      throw new WebApplicationException(
          "No asset is attached to widget " + widgetId + " on page " + pageId,
          Response.Status.NOT_FOUND);
    }
    String assetId = idMapper.getString(rel.getDependent());
    if (StringUtils.isBlank(assetId)) {
      throw new WebApplicationException(
          "No asset is attached to widget " + widgetId + " on page " + pageId,
          Response.Status.NOT_FOUND);
    }
    boolean local =
        rel.getConfig() != null && "LocalContent".equals(rel.getConfig().getName());
    return new WidgetAssetContext(assetId, local);
  }

  /**
   * Builds the scope-change response, enriching name/type/folder from the persisted asset when
   * it can be loaded. Enrichment is best-effort: the promote fallback name/folder always
   * describe the requested target even if the reload races a just-created item.
   */
  private WidgetAssetScopeChange buildScopeChange(
      String assetId, String scope, String fallbackName, String fallbackFolderPath) {
    WidgetAssetScopeChange change = new WidgetAssetScopeChange();
    change.setAssetId(assetId);
    change.setScope(scope);
    change.setName(fallbackName);
    change.setFolderPath(fallbackFolderPath);
    try {
      PSAsset loaded = assetService.load(assetId);
      if (loaded != null) {
        if (StringUtils.isNotBlank(loaded.getName())) {
          change.setName(loaded.getName());
        }
        change.setType(loaded.getType());
        if (loaded.getFolderPaths() != null && !loaded.getFolderPaths().isEmpty()) {
          change.setFolderPath(
              StringUtils.substring(
                  PSPathUtils.getFinderPath(loaded.getFolderPaths().get(0)), 1));
        }
      }
    } catch (Exception e) {
      log.debug("Could not load asset {} to enrich scope-change response: {}", assetId, e.getMessage());
    }
    return change;
  }

  /** Loads the page for the scoped layout/style override contract, mapping missing to 404. */
  private PSPage loadPageForOverrides(String pageId) throws BackendException {
    if (StringUtils.isBlank(pageId)) {
      throw new WebApplicationException("Page id is required.", Response.Status.BAD_REQUEST);
    }
    try {
      PSPage psPage = pageService.load(pageId);
      if (psPage == null) {
        throw new PageNotFoundException(pageId);
      }
      return psPage;
    } catch (IPSDataService.DataServiceNotFoundException e) {
      throw new PageNotFoundException(pageId);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  /** Author gate: assignee/admin workflow assignment (mirrors itemmanagement field-save). */
  private void checkPageOverridePermission(PSPage psPage) throws BackendException {
    try {
      if (!itemWorkflowService.isModifiableByUser(psPage.getId())) {
        throw new NotAuthorizedException();
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSValidationException | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  /** Conflicts with another user's checkout are 409, mirroring itemmanagement field-save. */
  private void checkPageOverrideCheckoutConflict(PSPage psPage) throws BackendException {
    try {
      PSComponentSummary summary = wfHelper.getComponentSummary(psPage.getId());
      if (summary != null
          && StringUtils.isNotBlank(summary.getCheckoutUserName())
          && !wfHelper.isCheckedOutToCurrentUser(psPage.getId())) {
        throw new WebApplicationException(
            "Page is checked out to user " + summary.getCheckoutUserName() + ".",
            Response.Status.CONFLICT);
      }
    } catch (WebApplicationException e) {
      throw e;
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  private PSTemplate loadTemplateForOverrides(PSPage psPage) throws BackendException {
    try {
      PSTemplate template = templateService.load(psPage.getTemplateId());
      if (template == null) {
        throw new BackendException("Template not found for page " + psPage.getId());
      }
      return template;
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  private PageLayoutStyleOverrides buildPageLayoutStyleOverrides(
      URI baseUri, PSPage psPage, PSTemplate template) throws BackendException {
    PageLayoutStyleOverrides overrides = new PageLayoutStyleOverrides();
    overrides.setId(psPage.getId());
    overrides.setName(psPage.getName());
    overrides.setFolderPath(PSPathUtils.getBaseFolderFromPath(psPage.getFolderPath()));
    overrides.setTemplateName(template.getName());
    if (siteDataService != null && StringUtils.isNotBlank(psPage.getFolderPath())) {
      try {
        PSSiteSummary site = siteDataService.findByPath(psPage.getFolderPath() + psPage.getName());
        if (site != null) {
          overrides.setSiteName(site.getName());
        }
      } catch (PSDataServiceException | RuntimeException e) {
        log.debug("Could not resolve site name for page {}", psPage.getId(), e);
      }
    }
    Page regionDocument = new Page();
    try {
      getRegionInfo(baseUri, regionDocument, psPage, template);
    } catch (PSDataServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
    overrides.setBody(regionDocument.getBody());
    overrides.setHead(psPage.getAdditionalHeadContent());
    return overrides;
  }

  public String createAndAssociateLocalAsset(
      String pageId, String widgetId, String widgetDefId, Map<String, String> setFields)
      throws BackendException {
    try {
      PSWidgetDefinition widgetDef = widgetService.load(widgetDefId);
      PSAsset asset = new PSAsset();
      PSAsset newAsset = null;

      Optional<PSWidgetDefinition.WidgetPrefs> prefsOpt = widgetDef.getWidgetPrefs();
      if (prefsOpt.isPresent()) {
        PSWidgetDefinition.WidgetPrefs prefs = prefsOpt.get();
        // some assets do not have supporting type we currently do not update
        // widget properties
        if (!StringUtils.isEmpty(prefs.getContenttypeName())) {
          asset.setType(prefs.getContenttypeName());
          String newName = nameGenerator.generateLocalContentName();
          asset.setName(newName);
          Map<String, Object> fields = asset.getFields();
          // Only currently support single string value fields in local asset
          for (Entry<String, String> field : setFields.entrySet()) {
            fields.put(field.getKey(), field.getValue());
          }
          fields.putAll(setFields);
          fields.put(
              IPSHtmlParameters.SYS_WORKFLOWID,
              "" + itemWorkflowService.getLocalContentWorkflowId());
          fields.put(IPSHtmlParameters.SYS_TITLE, newName);
          newAsset = assetService.save(asset);
          PSAssetWidgetRelationship awRel =
              new PSAssetWidgetRelationship(
                  pageId, Long.parseLong(widgetId), widgetDefId, newAsset.getId(), 0);
          assetService.createAssetWidgetRelationship(awRel);
        }
      }
      if (newAsset != null) {
        return newAsset.getId();
      } else {
        return null;
      }
    } catch (PSDataServiceException | IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      throw new BackendException(e.getMessage(), e);
    }
  }

  private int recursivelyWorkflowAllPages(WorkflowStates state, int counter, String path)
      throws IPSPathService.PSPathServiceException,
          PSDataServiceException,
          IPSItemWorkflowService.PSItemWorkflowServiceException {
    int ctr = counter;

    if (path == null) {
      path = "";
    }

    PSPathItem pi = pathService.find(path);
    if (pi == null) {
      return ctr;
    }

    Set<String> itemList = new HashSet<>();
    List<PSPathItem> children = pathService.findChildren(path);
    for (PSPathItem child : children) {
      ctr = workflowChildPage(state, ctr, path, child, itemList);
    }
    transitionWorkflowPages(state, itemList);

    return ctr;
  }

  private int workflowChildPage(
      WorkflowStates state, int ctr, String path, PSPathItem child, Set<String> itemList)
      throws IPSPathService.PSPathServiceException,
          PSDataServiceException,
          IPSItemWorkflowService.PSItemWorkflowServiceException {
    if (child.isFolder()) {
      // The recursive call starts from ctr and returns the running total, so returning it
      // directly (instead of re-adding ctr) avoids double-counting pages visited before
      // this folder — twin of AssetAdaptor workflowChildAsset (#8803).
      // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #9066, same as
      // #8758/#6325) — CMS logical repository path for IPSPathService.find/findChildren,
      // not an OS filesystem path; '/' joins parent and child name in finder form.
      return recursivelyWorkflowAllPages(state, ctr, path + "/" + child.getName());
    }
    if (child.isPage() && !wfHelper.isArchived(child.getId())) {
      this.itemWorkflowService.checkIn(child.getId());
      itemList.add(child.getId());
      return ctr + 1;
    }
    return ctr;
  }

  private void transitionWorkflowPages(WorkflowStates state, Set<String> itemList)
      throws PSDataServiceException {
    if (state == WorkflowStates.APPROVE) {
      wfHelper.transitionToPending(itemList);
    } else if (state == WorkflowStates.ARCHIVE) {
      wfHelper.transitionToArchive(itemList);
    } else if (state == WorkflowStates.REVIEW) {
      wfHelper.transitionToReview(itemList);
    }
  }

  @Override
  public int approveAllPages(URI baseUri, String folderPath) throws BackendException {
    try {
      int counter = 0;

      if (folderPath == null) {
        folderPath = "";
      }

      String path = folderPath;

      counter = recursivelyWorkflowAllPages(WorkflowStates.APPROVE, 0, path);
      return counter;
    } catch (IPSPathService.PSPathServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public Page changePageTemplate(URI baseUri, Page p) throws BackendException {
    try {
      Page ret = null;

      String pageId = null;
      String templateName = null;

      if (p != null && p.getId() != null && p.getTemplateName() != null) {
        pageId = p.getId();
        templateName = p.getTemplateName();

        if (pageId.isEmpty() || templateName.isEmpty()) {
          throw new PageNotFoundException();
        }
      } else {
        throw new PageNotFoundException();
      }

      if (!wfHelper.isCheckedOutToCurrentUser(pageId)) {
        itemWorkflowService.forceCheckOut(pageId);
      }

      String templateId =
          idMapper.getString(
              templateService.findUserTemplateIdByName(
                  templateName, p.getSiteName()));

      if (templateId != null) {
        ArrayList<String> pageIds = new ArrayList<>();
        pageIds.add(pageId);
        try {
          migrationService.migrateContentOnTemplateChange(templateId, null, pageIds);
        } catch (PSContentMigrationException e) {
          log.error(
              "An error occurred change Page {} to template {}. Error: {}",
              pageId,
              templateName,
              PSExceptionUtils.getMessageForLog(e));
          throw new ContentMigrationException();
        } catch (PSDataServiceException e) {
          throw new BackendException(e.getMessage(), e);
        }
      } else {
        throw new TemplateNotFoundException(templateName);
      }

      if (wfHelper.isCheckedOutToCurrentUser(pageId)) {
        itemWorkflowService.checkIn(pageId);
      }
      ret = getPage(baseUri, pageId);

      return ret;
    } catch (IPSItemWorkflowService.PSItemWorkflowServiceException
        | BackendException
        | PSValidationException
        | IPSDataService.DataServiceLoadException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public List<String> allPagesReport(URI baseUri, String siteFolderPath) throws BackendException {
    checkAPIPermission();

    List<String> ret = new ArrayList<>();
    List<PSPageReportLine> pages;

    try {
      pages = pageService.findAllPages(siteFolderPath);

      for (PSPageReportLine row : pages) {
        String csvData = row.toCSVRow();

        if (ret.isEmpty()) {
          ret.add(row.getHeaderRow());
        }

        if (csvData != null) {
          ret.add(row.toCSVRow());
        }
      }
    } catch (PSReportFailedToRunException | PSDataServiceException e) {
      log.error("An error occurred while running the All Pages Report", e);
      throw new BackendException(e);
    }

    return ret;
  }

  @Override
  public int archiveAllPages(URI baseUri, String folderPath) throws BackendException {
    try {
      int counter = 0;

      if (folderPath == null) {
        folderPath = "";
      }

      String path = folderPath;

      counter = recursivelyWorkflowAllPages(WorkflowStates.ARCHIVE, 0, path);
      return counter;
    } catch (IPSPathService.PSPathServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }

  @Override
  public int submitForReviewAllPages(URI baseUri, String folderPath) throws BackendException {
    try {
      int counter = 0;

      if (folderPath == null) {
        folderPath = "";
      }

      String path = folderPath;

      counter = recursivelyWorkflowAllPages(WorkflowStates.REVIEW, 0, path);
      return counter;
    } catch (IPSPathService.PSPathServiceException
        | IPSItemWorkflowService.PSItemWorkflowServiceException
        | PSDataServiceException e) {
      throw new BackendException(e);
    }
  }
}
