// REFACTORED: CP-JAVA11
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

package com.percussion.pagemanagement.service.impl;

import static com.percussion.share.service.exception.PSParameterValidationUtils.rejectIfBlank;
import static com.percussion.share.service.exception.PSParameterValidationUtils.validateParameters;
import static com.percussion.share.spring.PSSpringWebApplicationContextUtils.getWebApplicationContext;
import static org.apache.commons.lang3.StringUtils.equalsIgnoreCase;
import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;
import static org.apache.commons.lang3.StringUtils.substringAfterLast;
import static org.apache.commons.lang3.Validate.isTrue;
import static org.apache.commons.lang3.Validate.noNullElements;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;
import static org.apache.commons.lang3.math.NumberUtils.toInt;

import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.IPSConstants;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.dao.impl.PSHtmlMetadataUtils;
import com.percussion.pagemanagement.data.PSHtmlMetadata;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionTreeUtils;
import com.percussion.pagemanagement.data.PSRegionWidgetAssociations;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.parser.PSTemplateRegionParser;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.share.dao.IPSGenericDao.LoadException;
import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.share.service.exception.PSBeanValidationUtils;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSSpringValidationException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrors;
import com.percussion.sitemanage.service.IPSSiteSectionService;
import com.percussion.theme.data.PSRegionCSSMigration;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import com.percussion.webservices.content.IPSContentDesignWs;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Will CRUD templates using the {@link IPSTemplateDao}.
 *
 * @author YuBingChen
 * @author adamgent
 */
@Component("sys_templateService")
@Lazy
@Transactional(noRollbackFor = Exception.class)
public class PSTemplateService implements IPSTemplateService {

  private IPSTemplateDao templateDao;
  private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  private IPSPageDao pageDao;
  private IPSPageDaoHelper pageDaoHelper;
  private IPSWorkflowHelper workflowHelper;

  @Value("${templateService.validatingDeleteTemplate:true}")
  private boolean validatingDeleteTemplate = true;

  private PSAbstractTemplateSorter templateSorter = new PSTemplateSorter();
  private IPSWidgetDao widgetDao;
  private IPSAssemblyService assemblyService;
  private IPSIdMapper idMapper;
  private final IPSContentDesignWs contentDesignWs;
  private final IPSThemeService themeService;

  /**
   * Instance of site section service, this service is not autowired by Spring during the
   * constructor. Avoid using it directly, instead use {@link #getSiteSectionService()}.
   */
  private IPSSiteSectionService siteSectionService;

  public IPSSiteSectionService getSiteSectionService() {
    if (siteSectionService == null) {
      siteSectionService =
          (IPSSiteSectionService) getWebApplicationContext().getBean("siteSectionService");
    }
    return siteSectionService;
  }

  @Autowired
  public PSTemplateService(
      @Lazy IPSTemplateDao templateDao,
      @Lazy IPSWidgetAssetRelationshipService widgetAssetRelationshipService,
      @Lazy IPSPageDao pageDao,
      @Lazy IPSPageDaoHelper pageDaoHelper,
      IPSWidgetService widgetService,
      IPSWorkflowHelper workflowHelper,
      IPSWidgetDao widgetDao,
      IPSAssemblyService assemblyService,
      IPSIdMapper idMapper,
      IPSContentDesignWs contentDesignWs,
      @Lazy IPSThemeService themeService) {
    super();
    this.templateDao = templateDao;
    this.widgetAssetRelationshipService = widgetAssetRelationshipService;
    this.pageDao = pageDao;
    this.pageDaoHelper = pageDaoHelper;
    this.workflowHelper = workflowHelper;
    this.regionWidgetAssocationsValidator = new RegionWidgetValidator(widgetService);
    this.widgetDao = widgetDao;
    this.assemblyService = assemblyService;
    this.idMapper = idMapper;
    this.contentDesignWs = contentDesignWs;
    this.themeService = themeService;
  }

  @Deprecated
  public PSTemplateSummary createTemplate(String name, String srcId) throws PSDataServiceException {
    return createTemplate(name, srcId, null);
  }

  public PSTemplateSummary createTemplate(String name, String srcId, String siteId)
      throws PSDataServiceException {
    return createTemplate(name, srcId, siteId, null);
  }

  public PSTemplateSummary createTemplate(
      String name, String srcId, String siteId, PSTemplateTypeEnum type)
      throws PSDataServiceException {
    validateParameters("createTemplate")
        .rejectIfBlank("name", name)
        .rejectIfBlank("sourceTemplateId", srcId)
        .throwIfInvalid();
    var template = templateDao.createTemplate(name, srcId);
    validate(template);
    updateBodyMarkupOrRegionTree(template);
    if (type != null) {
      template.setType(type.getLabel());
    }
    template = templateDao.save(template, siteId);

    // Base (assembly) templates are read-only; skip relationship copy without a full reload.
    // A find() here can fail with a null Hibernate connection after contentWs.saveItems runs
    // workflow JDBC on a separate connection (site create path).
    try {
      var srcTemplate = templateDao.find(srcId);
      if (srcTemplate != null && !srcTemplate.isReadOnly()) {
        widgetAssetRelationshipService.copyAssetWidgetRelationships(srcId, template.getId());
      }
    } catch (Exception e) {
      log.debug(
          "Skip copyAssetWidgetRelationships for srcId={} after createTemplate: {}",
          srcId,
          e.toString());
    }
    return template;
  }

  public void delete(String id) throws PSDataServiceException, PSNotFoundException {
    validateParameters("delete").rejectIfBlank("id", id).throwIfInvalid();
    delete(id, false);
  }

  public void delete(String id, boolean force) throws PSDataServiceException, PSNotFoundException {
    var builder = validateParameters("delete").rejectIfBlank("id", id).throwIfInvalid();
    var template = load(id);
    if (!force) {
      var errorMsg =
          "Template '" + template.getName() + "' cannot be deleted because it is being used by ";
      if (isAssociatedToPages(id)) {
        errorMsg += "one or more pages.";
        log.debug("{} Template id: {}", errorMsg, id);
        if (isValidatingDeleteTemplate()) {
          builder.reject("template.inUse", errorMsg);
          builder.throwIfInvalid();
        }
      } else if (isAssociatedToBlogs(id)) {
        errorMsg += "a blog.";
        log.debug("{} Template id: {}", errorMsg, id);
        if (isValidatingDeleteTemplate()) {
          builder.reject("template.inUse", errorMsg);
          builder.throwIfInvalid();
        }
      }
    }
    pageDaoHelper.replaceTemplateForPageInOlderRevisions(id);
    templateDao.remove(id);
  }

  private boolean isAssociatedToBlogs(String templateId)
      throws PSDataServiceException, PSNotFoundException {
    var blogTemplates = getSiteSectionService().findAllTemplatesUsedByBlogs(null);
    return blogTemplates.stream().anyMatch(templateId::equals);
  }

  public PSTemplateSummary find(String id) throws PSDataServiceException {
    rejectIfBlank("find", "id", id);
    var t = templateDao.find(id);
    return fullToSum(t);
  }

  /**
   * @deprecated This is used by unit test only. It cannot be used by production code
   */
  @Deprecated
  public PSTemplateSummary findUserTemplateByName_UsedByUnitTestOnly(String name)
      throws PSDataServiceException {
    rejectIfBlank("findUserTemplateByName", "name", name);
    var t = templateDao.findUserTemplateByName_UsedByUnitTestOnly(name);
    if (t == null) throw new DataServiceLoadException("Failed to find template with name: " + name);
    return fullToSum(t);
  }

  public IPSGuid findUserTemplateIdByName(String templateName, String siteName)
      throws PSValidationException, DataServiceLoadException {
    rejectIfBlank("findUserTemplateByNameAndSite", "templateName", templateName);
    rejectIfBlank("findUserTemplateByNameAndSite", "siteName", siteName);
    var templateGuid = templateDao.findUserTemplateIdByName(templateName, siteName);
    if (templateGuid == null)
      throw new DataServiceLoadException("Failed to find template with name: " + templateName);
    return templateGuid;
  }

  private PSTemplateSummary fullToSum(PSTemplate t) {
    if (t == null) return null;
    var ts = new PSTemplateSummary();
    PSSerializerUtils.copyFullToSummary(t, ts);
    return ts;
  }

  public List<PSTemplateSummary> findAll() throws LoadException, PSTemplateException {
    return sort(templateDao.findAllSummaries());
  }

  public List<PSTemplateSummary> findAll(String siteName)
      throws LoadException, PSTemplateException {
    return sort(templateDao.findAllSummaries(siteName));
  }

  public List<PSTemplateSummary> findAllUserTemplates() throws PSTemplateException {
    return sort(templateDao.findAllUserTemplateSummariesByType(PSTemplateTypeEnum.NORMAL));
  }

  public List<PSTemplateSummary> loadUserTemplateSummaries(List<String> ids, String siteName)
      throws PSTemplateException {
    return sort(templateDao.loadUserTemplateSummaries(ids, siteName));
  }

  public List<PSTemplateSummary> findBaseTemplates(String type) {
    return sort(templateDao.findBaseTemplates(type));
  }

  public List<PSTemplateSummary> sort(List<PSTemplateSummary> items) {
    return templateSorter.sort(items);
  }

  public PSTemplate load(String id) throws PSDataServiceException {
    rejectIfBlank("load", "id", id);
    return templateDao.find(id);
  }

  public String getTemplateThumbPath(PSTemplateSummary summary, String siteName) {
    return templateDao.getTemplateThumbPath(summary, siteName);
  }

  public PSTemplate save(PSTemplate object) throws PSDataServiceException {
    return save(object, null);
  }

  public PSTemplate save(PSTemplate object, String siteId) throws PSDataServiceException {
    return save(object, siteId, null);
  }

  @Override
  public PSTemplate save(PSTemplate object, String siteId, String pageId)
      throws PSDataServiceException {
    log.debug("Saving template");
    validateForSave(object);

    // If valid page id is supplied, then we'll bump the template's content migration revision
    var incrementRevision = false;
    if (pageId != null) {
      if (!isValidPageId(pageId))
        throw new DataServiceSaveException(
            "Page must exist and be checked out to the current user");
      incrementRevision = true;
    }

    updateBodyMarkupOrRegionTree(object);
    // Create-on-save (blank id, issue #8540): there is no stored template
    // to inherit metadata from — the object's own fields are the metadata.
    if (isNotBlank(object.getId())) {
      updateMetaData(object);
    }

    var template = isBlank(object.getId()) ? null : templateDao.find(object.getId());
    // Issue #9582/#9584: detect template region renames against the stored tree and preflight
    // every affected page and the theme's region CSS (ambiguous pairing, checkout and collision
    // guards) before anything is written, so an unsafe rename rejects the save with no
    // half-migrated pages or partially rewritten CSS behind.
    var renameDetection = detectTemplateRegionRenames(template, object);
    var pageRegionMigrations = planRegionRenameMigration(renameDetection, object);
    var regionCssMigration = planRegionCssMigration(renameDetection, template, object);
    updateRevision(template, object, incrementRevision);

    var savedTemplate = templateDao.save(object, siteId);

    // Migrate page-owned region branches keyed by a renamed template region id and the theme's
    // region CSS rules keyed by the old id in the same save operation, before the
    // widget-relationship post steps below run. On failure the template, theme CSS and any
    // already-migrated pages are restored best-effort (see migrateRegionRenames).
    migrateRegionRenames(regionCssMigration, pageRegionMigrations, template, object, siteId);

    var id = savedTemplate.getId();

    // Remove assets for the deleted widgets
    widgetAssetRelationshipService.removeAssetWidgetRelationships(id, savedTemplate.getWidgets());

    // Transition shared assets to Pending
    workflowHelper.transitionToPending(widgetAssetRelationshipService.getSharedAssets(id));

    // Update widget names (only if there was a change)
    var changedWidgets =
        template == null
            ? Map.<String, PSPair<String, String>>of()
            : getWidgetNamesChanged(template, savedTemplate);
    if (!changedWidgets.isEmpty()) {
      widgetAssetRelationshipService.updateWidgetsNames(id, changedWidgets);
    }

    return savedTemplate;
  }

  /**
   * A page whose stored region branches must be migrated for a template region rename (issue
   * #9582). The snapshot is the branches XML captured before the rename is applied in memory, used
   * to restore the page if a later page save fails after some pages were already migrated.
   */
  private static final class PlannedPageMigration {
    private final String pageId;
    private final PSPage page;
    private final String branchesSnapshot;
    private final Map<String, String> renames;

    PlannedPageMigration(
        String pageId, PSPage page, String branchesSnapshot, Map<String, String> renames) {
      this.pageId = pageId;
      this.page = page;
      this.branchesSnapshot = branchesSnapshot;
      this.renames = renames;
    }
  }

  /** Detects template region renames between the stored template and the one being saved. */
  private PSRegionRenameUtils.RenameDetection detectTemplateRegionRenames(
      PSTemplate storedTemplate, PSTemplate toSave) {
    if (storedTemplate == null || toSave == null) {
      return null;
    }
    return PSRegionRenameUtils.detectRegionRenames(
        storedTemplate.getRegionTree(), toSave.getRegionTree());
  }

  /**
   * Plans the theme region CSS migration for a template save that renames regions (issue #9584).
   * The theme whose persisted {@code perc-region.css} rules styled the stored template owns the
   * rules keyed by the old region ids, so it is migrated even if the save also switches themes.
   * Returns {@code null} when there are no renames/ambiguities, no theme to migrate, or no theme
   * service (unit-test constructions). Throws before the template is written when the CSS cannot
   * be migrated safely.
   */
  private PSRegionCSSMigration planRegionCssMigration(
      PSRegionRenameUtils.RenameDetection detection, PSTemplate storedTemplate, PSTemplate toSave)
      throws PSDataServiceException {
    if (detection == null || !detection.hasRenamesOrAmbiguous() || themeService == null) {
      return null;
    }
    var theme = resolveThemeForRegionCssMigration(storedTemplate, toSave);
    if (isBlank(theme)) {
      return null;
    }
    var scope = outerRegionScope(storedTemplate);
    var templateId = toSave == null ? null : toSave.getId();
    var plan =
        themeService.planRegionCSSRename(
            theme, templateId, detection.getRenames(), detection.getAmbiguousRemovedIds(), scope);
    if (plan == null || !plan.isChanged()) {
      return plan;
    }
    rejectSharedThemeRegionRename(theme, detection.getRenames(), storedTemplate, toSave);
    return plan;
  }

  /**
   * Rejects a rename migration when the moved CSS selectors (old or new) also apply to another
   * template using the same theme — including selectors matched through nested ancestor regions of
   * the other template — because the migration would remove styling from that template or leak
   * migrated styling onto it. Fails before writing anything and names the conflicting templates.
   */
  private void rejectSharedThemeRegionRename(
      String theme, Map<String, String> renames, PSTemplate storedTemplate, PSTemplate toSave)
      throws PSDataServiceException {
    if (renames == null
        || renames.isEmpty()
        || storedTemplate == null
        || storedTemplate.getRegionTree() == null) {
      return;
    }
    var affected = affectedSelectorKeys(storedTemplate, renames);
    if (affected.oldKeys().isEmpty() && affected.newKeys().isEmpty()) {
      return;
    }
    var savedId = toSave == null ? null : toSave.getId();
    var conflicts = findSharedThemeConflicts(theme, affected, savedId);
    if (conflicts.isEmpty()) {
      return;
    }
    throw new DataServiceSaveException(
        "Cannot rename regions of template '"
            + StringUtils.defaultString(toSave == null ? null : toSave.getName(), savedId)
            + "' because theme '"
            + theme
            + "' region CSS is shared with template(s) that conflict with the migration: "
            + StringUtils.join(conflicts, "; ")
            + ". No changes were saved. Update or rename those templates first, use a separate"
            + " theme, or rename the region back, then save again.");
  }

  private record AffectedSelectorKeys(Set<String> oldKeys, Set<String> newKeys) {}

  private static AffectedSelectorKeys affectedSelectorKeys(
      PSTemplate storedTemplate, Map<String, String> renames) {
    var oldKeys = new LinkedHashSet<String>();
    var newKeys = new LinkedHashSet<String>();
    var scope = outerRegionScope(storedTemplate);
    if (scope.isEmpty() || storedTemplate.getRegionTree() == null) {
      return new AffectedSelectorKeys(oldKeys, newKeys);
    }
    var root = storedTemplate.getRegionTree().getRootRegion();
    if (root == null || root.getChildren() == null) {
      return new AffectedSelectorKeys(oldKeys, newKeys);
    }
    var migratedKeys = new LinkedHashSet<String>();
    for (var child : root.getChildren()) {
      if (child instanceof PSRegion outerRegion
          && isNotBlank(outerRegion.getRegionId())
          && scope.contains(outerRegion.getRegionId())) {
        collectScopedRuleKeys(outerRegion, outerRegion.getRegionId(), migratedKeys);
      }
    }
    for (var key : migratedKeys) {
      var separator = key.indexOf('\u0000');
      var outer = key.substring(0, separator);
      var region = key.substring(separator + 1);
      if (!renames.containsKey(outer) && !renames.containsKey(region)) {
        continue;
      }
      oldKeys.add(key);
      newKeys.add(
          selectorRuleKey(
              renames.getOrDefault(outer, outer), renames.getOrDefault(region, region)));
    }
    return new AffectedSelectorKeys(oldKeys, newKeys);
  }

  private static void collectScopedRuleKeys(
      PSRegion region, String outerId, Set<String> keys) {
    if (isNotBlank(region.getRegionId())) {
      keys.add(selectorRuleKey(outerId, region.getRegionId()));
    }
    if (region.getChildren() != null) {
      for (var child : region.getChildren()) {
        if (child instanceof PSRegion childRegion) {
          collectScopedRuleKeys(childRegion, outerId, keys);
        }
      }
    }
  }

  private List<String> findSharedThemeConflicts(
      String theme, AffectedSelectorKeys affected, String savedId)
      throws PSDataServiceException {
    var templates = loadUserTemplatesForThemeCheck(theme);
    if (templates.isEmpty()) {
      return List.of();
    }
    var conflicts = new ArrayList<String>();
    var seenIds = new HashSet<String>();
    for (var other : templates) {
      if (other == null) {
        continue;
      }
      var otherId = other.getId();
      if (StringUtils.equals(otherId, savedId) || !seenIds.add(otherId)) {
        continue;
      }
      if (!StringUtils.equals(other.getTheme(), theme)) {
        continue;
      }
      var otherKeys = applicableSelectorKeys(other);
      var sharedOld = new LinkedHashSet<String>();
      for (var key : otherKeys) {
        if (affected.oldKeys().contains(key)) {
          sharedOld.add(describeSelectorKey(key));
        }
      }
      var sharedNew = new LinkedHashSet<String>();
      for (var key : otherKeys) {
        if (affected.newKeys().contains(key)) {
          sharedNew.add(describeSelectorKey(key));
        }
      }
      if (!sharedOld.isEmpty() || !sharedNew.isEmpty()) {
        var detail = new StringBuilder();
        if (!sharedOld.isEmpty()) {
          detail.append("still matches old selector(s) ").append(sharedOld);
        }
        if (!sharedNew.isEmpty()) {
          if (detail.length() > 0) {
            detail.append(" and ");
          }
          detail.append("also matches migrated selector(s) ").append(sharedNew);
        }
        conflicts.add(
            "template '"
                + StringUtils.defaultString(other.getName(), otherId)
                + "' ("
                + otherId
                + ") "
                + detail);
      }
    }
    return conflicts;
  }

  private List<PSTemplate> loadUserTemplatesForThemeCheck(String theme)
      throws PSDataServiceException {
    try {
      var templates = templateDao.findAll();
      return templates == null ? List.of() : templates;
    } catch (PSDataServiceException e) {
      throw new DataServiceSaveException(
          "Cannot verify other templates using theme '"
              + theme
              + "' before migrating renamed region CSS",
          e);
    }
  }

  /**
   * Every theme region CSS selector shape that can match regions in the template: each region's
   * self selector plus every ancestor-region / descendant-region pair, excluding the synthetic
   * layout root.
   */
  private static Set<String> applicableSelectorKeys(PSTemplate template) {
    var keys = new LinkedHashSet<String>();
    if (template == null || template.getRegionTree() == null) {
      return keys;
    }
    var root = template.getRegionTree().getRootRegion();
    if (root == null || root.getChildren() == null) {
      return keys;
    }
    for (var child : root.getChildren()) {
      if (child instanceof PSRegion region) {
        collectSelectorKeys(region, new ArrayList<>(), keys);
      }
    }
    return keys;
  }

  private static void collectSelectorKeys(
      PSRegion region, List<String> ancestors, Set<String> keys) {
    var id = region.getRegionId();
    if (isNotBlank(id)) {
      keys.add(selectorRuleKey(id, id));
      for (var ancestor : ancestors) {
        keys.add(selectorRuleKey(ancestor, id));
      }
      ancestors.add(id);
    }
    if (region.getChildren() != null) {
      for (var child : region.getChildren()) {
        if (child instanceof PSRegion childRegion) {
          collectSelectorKeys(childRegion, ancestors, keys);
        }
      }
    }
    if (isNotBlank(id)) {
      ancestors.remove(ancestors.size() - 1);
    }
  }

  private static String selectorRuleKey(String outer, String region) {
    return outer + "\u0000" + region;
  }

  private static String describeSelectorKey(String key) {
    var separator = key.indexOf('\u0000');
    var outer = key.substring(0, separator);
    var region = key.substring(separator + 1);
    return outer.equals(region) ? "#" + outer : "#" + outer + " #" + region;
  }

  /**
   * Outer-most region ids of the stored template (the root region's rendered child regions). The
   * theme region CSS rules of this template are keyed by these outer ids; scoping the migration to
   * them leaves rules belonging to other templates sharing the theme untouched.
   */
  private static Set<String> outerRegionScope(PSTemplate storedTemplate) {
    var scope = new LinkedHashSet<String>();
    if (storedTemplate == null || storedTemplate.getRegionTree() == null) {
      return scope;
    }
    var root = storedTemplate.getRegionTree().getRootRegion();
    if (root == null || root.getChildren() == null) {
      return scope;
    }
    for (var child : root.getChildren()) {
      if (child instanceof PSRegion region && isNotBlank(region.getRegionId())) {
        scope.add(region.getRegionId());
      }
    }
    return scope;
  }

  private static String resolveThemeForRegionCssMigration(
      PSTemplate storedTemplate, PSTemplate toSave) {
    if (storedTemplate != null && isNotBlank(storedTemplate.getTheme())) {
      return storedTemplate.getTheme();
    }
    if (toSave != null && isNotBlank(toSave.getTheme())) {
      return toSave.getTheme();
    }
    return null;
  }

  /**
   * Detects template region renames between the stored template and the one being saved and, for
   * every page using the template in a recent revision, plans the page-branch migration. All pages
   * are loaded and every guard is evaluated before the template (or any page) is written: a rename
   * that cannot be migrated safely — ambiguous pairing, a page already carrying the new region id,
   * or an affected page checked out to someone else — rejects the whole save with an actionable
   * error naming the affected pages and regions, so page-owned widget placements are never silently
   * orphaned (issue #9582). Pages that do not reference a renamed region are not planned and are
   * never saved.
   *
   * @return the planned page migrations, possibly empty; never {@code null}.
   */
  private List<PlannedPageMigration> planRegionRenameMigration(
      PSRegionRenameUtils.RenameDetection detection, PSTemplate toSave)
      throws PSDataServiceException {
    if (detection == null || !detection.hasRenamesOrAmbiguous() || toSave == null) {
      return List.of();
    }
    var templateId = toSave.getId();
    var pageContentIds = pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId);
    if (pageContentIds == null || pageContentIds.isEmpty()) {
      return List.of();
    }
    var planned = new ArrayList<PlannedPageMigration>();
    var blocked = new ArrayList<String>();
    for (var contentId : new LinkedHashSet<>(pageContentIds)) {
      planPageRegionMigration(contentId, detection, planned, blocked);
    }
    if (!blocked.isEmpty()) {
      throw new DataServiceSaveException(
          "Template '"
              + StringUtils.defaultString(toSave.getName(), templateId)
              + "' ("
              + templateId
              + ") renames regions that page-owned branches still reference, but the rename cannot"
              + " be migrated safely: "
              + StringUtils.join(blocked, "; ")
              + ". No changes were saved. Check in or reassign the affected pages, remove the"
              + " colliding page regions, or rename the regions back, then save again.");
    }
    return planned;
  }

  private void planPageRegionMigration(
      Integer contentId,
      PSRegionRenameUtils.RenameDetection detection,
      List<PlannedPageMigration> planned,
      List<String> blocked)
      throws PSDataServiceException {
    if (contentId == null) {
      return;
    }
    var pageId = resolvePageId(contentId);
    var page = pageDao.find(pageId);
    if (page == null) {
      log.warn(
          "Skipping region rename migration for missing page {} (contentId {})", pageId, contentId);
      return;
    }
    var branches = page.getRegionBranches();
    if (branches == null) {
      return;
    }
    var referenced = PSRegionRenameUtils.referencedRegionIds(branches);
    var blockedForPage = false;
    var ambiguousHit = intersection(referenced, detection.getAmbiguousRemovedIds());
    if (!ambiguousHit.isEmpty()) {
      blocked.add(
          "page "
              + pageId
              + " references region(s) "
              + ambiguousHit
              + " whose rename cannot be paired confidently with a new region");
      blockedForPage = true;
    }
    var relevantRenames = new LinkedHashMap<String, String>();
    detection
        .getRenames()
        .forEach(
            (oldId, newId) -> {
              if (referenced.contains(oldId)) {
                relevantRenames.put(oldId, newId);
              }
            });
    if (relevantRenames.isEmpty()) {
      return;
    }
    for (var entry : relevantRenames.entrySet()) {
      if (referenced.contains(entry.getValue())) {
        blocked.add(
            "page "
                + pageId
                + " already has a region '"
                + entry.getValue()
                + "' that rename of '"
                + entry.getKey()
                + "' would collide with");
        blockedForPage = true;
      }
    }
    if (isCheckedOutToSomeoneElse(pageId)) {
      blocked.add("page " + pageId + " is checked out to someone else");
      blockedForPage = true;
    }
    if (blockedForPage) {
      return;
    }
    var snapshot = PSSerializerUtils.marshal(branches);
    if (!PSRegionRenameUtils.applyRegionRenames(branches, relevantRenames)) {
      return;
    }
    // Preflight: the migrated branches must serialize before anything is persisted.
    PSSerializerUtils.marshal(branches);
    planned.add(new PlannedPageMigration(pageId, page, snapshot, relevantRenames));
    log.info("Planned page region migration for page {}: {}", pageId, relevantRenames);
  }

  private boolean isCheckedOutToSomeoneElse(String pageId) {
    if (workflowHelper == null) {
      return false;
    }
    try {
      return workflowHelper.isCheckedOutToSomeoneElse(pageId);
    } catch (Exception e) {
      log.warn(
          "Could not verify checkout state for page {} during template region rename migration: {}",
          pageId,
          PSExceptionUtils.getMessageForLog(e));
      // Fail safe: treat an unverifiable checkout state as unsafe to migrate.
      return true;
    }
  }

  private static Set<String> intersection(Set<String> left, Set<String> right) {
    var result = new LinkedHashSet<String>();
    if (left != null && right != null) {
      left.stream().filter(right::contains).forEach(result::add);
    }
    return result;
  }

  private String resolvePageId(int contentId) {
    try {
      var guid = idMapper == null ? null : idMapper.getGuidFromContentId(contentId);
      var pageId = guid == null ? null : idMapper.getString(guid);
      if (isNotBlank(pageId)) {
        return pageId;
      }
    } catch (RuntimeException e) {
      log.debug(
          "Falling back to bare content id {} for page region rename migration: {}",
          contentId,
          PSExceptionUtils.getMessageForLog(e));
    }
    return String.valueOf(contentId);
  }

  /**
   * Persists the planned theme region CSS and page-branch migrations after the template itself was
   * saved (issues #9582, #9584). If applying the region CSS or saving a page fails part-way through,
   * the stored template, the theme region CSS and every already-migrated page are restored
   * best-effort from their pre-save snapshots and the failure is reported — the save never leaves a
   * renamed template behind pages or theme CSS still keyed by the old region ids without attempting
   * to undo. Content-item saves are not a single database transaction in this codebase, so
   * compensation (after full preflight of every page and the CSS content) is the strongest
   * atomicity available here.
   */
  private void migrateRegionRenames(
      PSRegionCSSMigration cssMigration,
      List<PlannedPageMigration> planned,
      PSTemplate storedTemplate,
      PSTemplate savedTemplate,
      String siteId)
      throws PSDataServiceException {
    var cssChanged = cssMigration != null && cssMigration.isChanged();
    var pages = planned == null ? List.<PlannedPageMigration>of() : planned;
    if (!cssChanged && pages.isEmpty()) {
      return;
    }
    var migrated = new ArrayList<PlannedPageMigration>();
    var cssApplied = false;
    try {
      if (cssChanged) {
        themeService.applyRegionCSSRename(cssMigration);
        cssApplied = true;
        log.info(
            "Migrated region CSS for theme {} after template {} region rename",
            cssMigration.getTheme(),
            savedTemplate.getId());
      }
      for (var migration : pages) {
        pageDao.save(migration.page);
        migrated.add(migration);
        log.info(
            "Migrated page {} region branches for template {}: {}",
            migration.pageId,
            savedTemplate.getId(),
            migration.renames);
      }
    } catch (Exception e) {
      if (cssApplied) {
        restoreRegionCssQuietly(cssMigration);
      }
      compensateRegionRenameMigration(migrated, storedTemplate, siteId, e);
      throw new DataServiceSaveException(
          "Failed to migrate region rename changes for template '"
              + StringUtils.defaultString(savedTemplate.getName(), savedTemplate.getId())
              + "' after its regions were renamed. The template"
              + (cssChanged ? ", theme region CSS," : "")
              + " and any already-migrated pages were restored on a best-effort basis; see the"
              + " server log for compensation failures. Resolve the cause and save the template"
              + " again.",
          e);
    }
  }

  private void restoreRegionCssQuietly(PSRegionCSSMigration cssMigration) {
    try {
      themeService.restoreRegionCSS(cssMigration);
    } catch (Exception restoreError) {
      log.error(
          "Failed to restore region CSS for theme {} after region rename migration failure: {}",
          cssMigration.getTheme(),
          PSExceptionUtils.getMessageForLog(restoreError));
      log.debug(PSExceptionUtils.getDebugMessageForLog(restoreError));
    }
  }

  private void compensateRegionRenameMigration(
      List<PlannedPageMigration> migrated,
      PSTemplate storedTemplate,
      String siteId,
      Exception cause) {
    var failures = new ArrayList<String>();
    if (storedTemplate != null) {
      try {
        templateDao.save(storedTemplate, siteId);
      } catch (Exception e) {
        failures.add("template " + storedTemplate.getId());
        log.error(
            "Failed to restore template {} after region rename migration failure: {}",
            storedTemplate.getId(),
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
    }
    for (int i = migrated.size() - 1; i >= 0; i--) {
      var migration = migrated.get(i);
      try {
        migration.page.setRegionBranches(
            PSSerializerUtils.unmarshal(migration.branchesSnapshot, PSRegionBranches.class));
        pageDao.save(migration.page);
      } catch (Exception e) {
        failures.add("page " + migration.pageId);
        log.error(
            "Failed to restore page {} after region rename migration failure: {}",
            migration.pageId,
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
    }
    if (!failures.isEmpty()) {
      log.error(
          "Region rename migration compensation incomplete; unrestored: {}. Original failure: {}",
          failures,
          PSExceptionUtils.getMessageForLog(cause));
    }
  }

  private void updateRevision(PSTemplate current, PSTemplate toSave, boolean increment) {
    // No version or bad version interpreted as 0. A null current is a
    // create-on-save (blank id, issue #8540) — version starts at 0.
    var version = current == null ? 0 : toInt(current.getContentMigrationVersion(), 0);
    if (increment) version++;
    toSave.setContentMigrationVersion(String.valueOf(version));
  }

  private boolean isValidPageId(String pageId) {
    try {
      var page = pageDao.find(pageId);
      return page != null && workflowHelper.isCheckedOutToCurrentUser(pageId);
    } catch (Exception e) {
      // allow method to return false
      return false;
    }
  }

  private Map<String, PSPair<String, String>> getWidgetNamesChanged(
      PSTemplate template, PSTemplate savedTemplate) {
    var changedWidgets = new HashMap<String, PSPair<String, String>>();
    if (template.getWidgets() == null) {
      return changedWidgets;
    }
    var oldIdsToWidgetName = getWidgetIdsToNameMap(template.getWidgets());
    var idsToWidgetName = getWidgetIdsToNameMap(savedTemplate.getWidgets());
    for (var oldId : oldIdsToWidgetName.keySet()) {
      if (!idsToWidgetName.containsKey(oldId)) {
        continue;
      }
      var oldName = oldIdsToWidgetName.get(oldId);
      var newName = idsToWidgetName.get(oldId);
      if (!(isBlank(newName) && isBlank(oldName)) && !equalsIgnoreCase(oldName, newName)) {
        changedWidgets.put(oldId, new PSPair<>(oldName, newName));
      }
    }
    return changedWidgets;
  }

  private Map<String, String> getWidgetIdsToNameMap(List<PSWidgetItem> list) {
    return list.stream()
        .collect(Collectors.toMap(PSWidgetItem::getId, w -> w.getName().orElse("")));
  }

  private void checkDuplicatedNames(PSRegionTree region) throws DataServiceSaveException {
    var widgetNames = new HashSet<String>();
    for (var regionWidget : region.getRegionWidgetAssociations()) {
      for (var widgetItem : regionWidget.getWidgetItems()) {
        var name = widgetItem.getName().orElse("");
        if (!isBlank(name) && !widgetNames.add(name)) {
          throw new DataServiceSaveException(
              "Widget name '" + name + "' is already in use. Please use another name.");
        }
      }
    }
  }

  private void updateMetaData(PSTemplate object) throws PSDataServiceException {
    var metadata = loadHtmlMetadata(object.getId());
    if (object.getAdditionalHeadContent() == null) {
      object.setAdditionalHeadContent(metadata.getAdditionalHeadContent());
    }
    if (object.getAfterBodyStartContent() == null) {
      object.setAfterBodyStartContent(metadata.getAfterBodyStartContent());
    }
    if (object.getBeforeBodyCloseContent() == null) {
      object.setBeforeBodyCloseContent(metadata.getBeforeBodyCloseContent());
    }
    if (object.getProtectedRegion() == null) {
      object.setProtectedRegion(metadata.getProtectedRegion());
    }
    if (object.getProtectedRegionText() == null) {
      object.setProtectedRegionText(metadata.getProtectedRegionText());
    }
    if (object.getDocType() == null) {
      object.setDocType(metadata.getDocType());
    }
  }

  public boolean isAssociatedToPages(String templateId) throws PSValidationException {
    rejectIfBlank("isAssociatedToPages", "templateId", templateId);
    return !pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId).isEmpty();
  }

  public Collection<Integer> getPageIdsForTemplate(String templateId) {
    return pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId);
  }

  private void updateBodyMarkupOrRegionTree(PSTemplate object) {
    // If we have the body markup but not the tree, create the tree from the markup.
    if (isNotBlank(object.getBodyMarkup())
        && (object.getRegionTree() == null || object.getRegionTree().getRootRegion() == null)) {
      log.debug("Creating the region tree from markup.");
      var regions = new HashMap<String, PSRegion>();
      var parser = new PSTemplateRegionParser(regions);
      var pt = parser.parse(object.getBodyMarkup());
      var tree = Optional.ofNullable(object.getRegionTree()).orElseGet(PSRegionTree::new);
      tree.setRootRegion(pt.getRootNode());
      object.setRegionTree(tree);
    }
    // If we have the tree, create the markup from the tree.
    else if (object.getRegionTree() != null && object.getRegionTree().getRootRegion() != null) {
      log.debug("Creating markup from tree");
      var markup = PSRegionTreeUtils.treeToString(object.getRegionTree().getRootRegion());
      object.setBodyMarkup(markup);
    }
  }

  public PSHtmlMetadata loadHtmlMetadata(String id) throws PSDataServiceException {
    var metadata = new PSHtmlMetadata();
    var t = load(id);
    metadata.setId(id);
    PSHtmlMetadataUtils.copy(t, metadata);
    return metadata;
  }

  public String getTemplateEditUrl(String id) {
    isTrue(isNotBlank(id), "id may not be blank");
    var url =
        contentDesignWs.getItemEditUrl(
            idMapper.getGuid(id), TPL_CONTENT_TYPE, IPSConstants.SYS_HIDDEN_FIELDS_VIEW_NAME);
    return fixUrl(url);
  }

  private String fixUrl(String url) {
    isTrue(isNotBlank(url), "url may not be blank");
    if (url.startsWith("../")) url = "/Rhythmyx/" + url.substring(3);
    return url;
  }

  public void saveHtmlMetadata(PSHtmlMetadata metadata) throws PSDataServiceException {
    var t = load(metadata.getId());
    PSHtmlMetadataUtils.copy(metadata, t);
    save(t);
  }

  public PSValidationErrors validate(PSTemplate object)
      throws PSSpringValidationException, DataServiceSaveException {
    var e = PSBeanValidationUtils.validate(object);
    regionWidgetAssocationsValidator.validate(object, e);
    e.throwIfInvalid();
    var errors = e.getValidationErrors();
    if (object.getRegionTree() != null
        && object.getRegionTree().getRegionWidgetAssociations() != null) {
      checkDuplicatedNames(object.getRegionTree());
    }
    return errors;
  }

  /**
   * Validate for save. Creates (blank id — XML import, issue #8540)
   * normalize a blank id to {@code null} first: {@code null} passes the
   * {@code id} bean constraint (the DAO assigns the id on save) while
   * {@code ""}/{@code "   "} would fail it. Every other constraint still
   * applies via the full {@link #validate}.
   */
  private void validateForSave(PSTemplate object)
      throws PSSpringValidationException, DataServiceSaveException {
    if (isBlank(object.getId())) {
      object.setId(null);
    }
    validate(object);
  }

  private PSRegionWidgetAssociationsValidator<PSTemplate> regionWidgetAssocationsValidator;

  public static class RegionWidgetValidator
      extends PSRegionWidgetAssociationsValidator<PSTemplate> {
    public RegionWidgetValidator(IPSWidgetService widgetService) {
      super(widgetService);
    }

    @Override
    public String getField() {
      return "regionTree";
    }

    @Override
    public PSRegionWidgetAssociations getWidgetAssociations(
        PSTemplate wa, PSBeanValidationException e) {
      return wa.getRegionTree();
    }
  }

  public boolean isValidatingDeleteTemplate() {
    return validatingDeleteTemplate;
  }

  public void setValidatingDeleteTemplate(boolean validatingDeleteTemplate) {
    this.validatingDeleteTemplate = validatingDeleteTemplate;
  }

  /** Used to sort templates by name with case-insensitive order. */
  public abstract static class PSAbstractTemplateSorter implements Comparator<PSTemplateSummary> {
    private final Collator collator = Collator.getInstance();

    public int compare(PSTemplateSummary t1, PSTemplateSummary t2) {
      var name1 = getName(t1);
      var name2 = getName(t2);
      return collator.compare(name1, name2);
    }

    /** Override to get the name from the template for sorting. */
    protected abstract String getName(PSTemplateSummary t);

    /**
     * Returns a new sorted list. <strong>Changes to the new list will NOT change the inputted
     * list</strong>
     */
    public <T extends PSTemplateSummary> List<T> sort(List<T> items) {
      notNull(items);
      noNullElements(items);
      var sorted = new ArrayList<>(items);
      Collections.sort(sorted, this);
      return sorted;
    }
  }

  /** Sorts readonly and user templates. */
  public static class PSTemplateSorter extends PSAbstractTemplateSorter {
    @Override
    protected String getName(PSTemplateSummary t) {
      var name = t.getName();
      if (t.isReadOnly()) {
        var shortName = substringAfterLast(name, ".");
        name = isBlank(shortName) ? name : shortName;
      }
      notEmpty(name);
      return name;
    }
  }

  /** Export the selected template. */
  public PSTemplate exportTemplate(String id, String name)
      throws PSValidationException, PSTemplateException {
    rejectIfBlank("exportTemplate", "id", id);
    return templateDao.generateTemplateToExport(id, name);
  }

  /** Import the selected template. */
  public PSTemplate importTemplate(PSTemplate template, String siteId)
      throws PSDataServiceException, IPSPathService.PSPathNotFoundServiceException {
    notNull(template, "template");
    rejectIfBlank("importTemplate", "siteId", siteId);
    log.debug("Importing template");
    var validRegionWidgets = cleanRegionWidgets(template);
    template.getRegionTree().setRegionWidgetAssociations(validRegionWidgets);
    validate(template);
    updateBodyMarkupOrRegionTree(template);
    var savedTemplate = templateDao.generateTemplateFromSource(template, siteId);
    var id = savedTemplate.getId();
    widgetAssetRelationshipService.removeAssetWidgetRelationships(id, savedTemplate.getWidgets());
    workflowHelper.transitionToPending(widgetAssetRelationshipService.getSharedAssets(id));
    return savedTemplate;
  }

  private Set<PSRegionWidgets> cleanRegionWidgets(PSTemplate template)
      throws PSDataServiceException {
    var tree = template.getRegionTree();
    var regionWidgetsToValidate = tree.getRegionWidgetAssociations();
    var sets = new HashSet<PSRegionWidgets>();
    if (regionWidgetsToValidate == null) return sets;
    var fulls = widgetDao.findAll();
    for (var w : regionWidgetsToValidate) {
      var widgetValidItems = new ArrayList<PSWidgetItem>();
      var widgetItems = w.getWidgetItems();
      if (widgetItems != null) {
        for (var item : widgetItems) {
          if (fulls.stream()
              .anyMatch(widgetDef -> item.getDefinitionId().equalsIgnoreCase(widgetDef.getId()))) {
            widgetValidItems.add(item);
          }
        }
      }
      if (!widgetValidItems.isEmpty()) {
        w.setWidgetItems(widgetValidItems);
        sets.add(w);
      }
    }
    return sets;
  }

  /**
   * Creates a new template with specified templateName for the site with siteId, using
   * baseTemplateName as the base template.
   */
  public PSTemplateSummary createNewTemplate(
      String baseTemplateName, String templateName, String siteId)
      throws PSAssemblyException, PSDataServiceException {
    var baseTemplate = assemblyService.findTemplateByName(baseTemplateName);
    return this.createTemplate(templateName, idMapper.getString(baseTemplate.getGUID()), siteId);
  }

  /** The log instance to use for this class, never <code>null</code>. */
  private static final Logger log = LogManager.getLogger(IPSConstants.DESIGN_LOG);
}
