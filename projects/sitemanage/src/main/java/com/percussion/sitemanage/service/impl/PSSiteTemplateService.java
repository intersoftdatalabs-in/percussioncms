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
package com.percussion.sitemanage.service.impl;

import static com.percussion.share.service.exception.PSParameterValidationUtils.rejectIfBlank;
import static com.percussion.share.spring.PSSpringWebApplicationContextUtils.getWebApplicationContext;
import static com.percussion.sitemanage.service.IPSSiteSectionMetaDataService.SECTION_SYSTEM_FOLDER_NAME;
import static com.percussion.sitemanage.service.IPSSiteSectionMetaDataService.TEMPLATES;
import static java.text.MessageFormat.format;
import static org.apache.commons.lang3.StringUtils.isNotBlank;
import static org.apache.commons.lang3.Validate.notEmpty;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.foldermanagement.service.IPSFolderService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.data.PSTemplateSummaryList;
import com.percussion.pagemanagement.service.IPSPageCatalogService;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pagemanagement.service.impl.PSPageManagementUtils;
import com.percussion.pagemanagement.service.impl.PSPageToTemplateException;
import com.percussion.pathmanagement.service.IPSPathService;
import com.percussion.queue.IPSPageImportQueue;
import com.percussion.security.SecureStringUtils;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.async.IPSAsyncJob;
import com.percussion.share.async.IPSAsyncJobService;
import com.percussion.share.async.PSAsyncJobStatus;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.IPSFolderPath;
import com.percussion.share.data.IPSItemSummary;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.share.service.exception.PSBeanValidationUtils;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrors;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.data.PSSiteImportCtx;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.data.PSSiteSummaryList;
import com.percussion.sitemanage.error.PSSiteImportException;
import com.percussion.sitemanage.service.AssignTemplate;
import com.percussion.sitemanage.service.AssignTemplateList;
import com.percussion.sitemanage.service.IPSSiteImportService;
import com.percussion.sitemanage.service.IPSSiteSectionMetaDataService;
import com.percussion.sitemanage.service.IPSSiteTemplateService;
import com.percussion.sitemanage.service.PSBlogBaseTemplatesRequest;
import com.percussion.sitemanage.service.PSBlogTemplateEligibility;
import com.percussion.sitemanage.service.PSBlogTemplateEligibilityList;
import com.percussion.sitemanage.service.PSPageToTemplatePair;
import com.percussion.sitemanage.service.PSSiteTemplates;
import com.percussion.sitemanage.service.PSSiteTemplates.CreateTemplate;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.MediaType;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.apache.commons.collections.CollectionUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * See interface.
 *
 * @author adamgent
 */
@Path("/sitetemplates")
@Component("siteTemplateService")
@Lazy
public class PSSiteTemplateService implements IPSSiteTemplateService {
  private IPSSiteManager siteMgr;

  private IPSFolderHelper folderHelper;

  private IPSTemplateService templateService;

  private IPSSiteSectionMetaDataService siteSectionMetaDataService;

  private IPSiteDao siteDao;

  private IPSSiteImportService templateImportService;

  private IPSAsyncJobService asyncJobService;

  private IPSAssetService assetService;

  private IPSPageService pageService;

  private IPSPageTemplateService pageTemplateService;

  private IPSItemWorkflowService itemWorkflowService;

  private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;

  private IPSPageCatalogService pageCatalogService;

  public static final String REGION_CONTENT = "perc-content";

  private static final String IMPORT_TEMPLATE_JOB_BEAN = "templateImportJob";

  private static final String IMPORT_STATUS_MESSAGE_PREFIX = "Importing template:";

  @Autowired
  public PSSiteTemplateService(
      IPSiteDao siteDao,
      IPSSiteSectionMetaDataService siteSectionMetaDataService,
      @Qualifier("sys_templateService") IPSTemplateService templateService,
      IPSAsyncJobService asyncJobService,
      IPSPageService pageService,
      IPSAssetService assetService,
      IPSItemWorkflowService itemWorkflowService,
      IPSWidgetAssetRelationshipService widgetAssetRelationshipService,
      IPSPageTemplateService pageTemplateService,
      IPSSiteManager siteMgr,
      IPSFolderHelper folderHelper) {
    super();
    this.siteDao = siteDao;
    this.siteSectionMetaDataService = siteSectionMetaDataService;
    this.templateService = templateService;
    this.asyncJobService = asyncJobService;
    this.pageService = pageService;
    this.assetService = assetService;
    this.itemWorkflowService = itemWorkflowService;
    this.widgetAssetRelationshipService = widgetAssetRelationshipService;
    this.pageTemplateService = pageTemplateService;
    this.siteMgr = siteMgr;
    this.folderHelper = folderHelper;
  }

  @GET
  @Path("/nosites")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSTemplateSummary> findTemplatesWithNoSite() {
    try {
      var sums = templateService.findAllUserTemplates();
      var rvalue = new ArrayList<PSTemplateSummary>();
      for (var sum : sums) {
        var paths = findFolderPaths(sum.getId());
        if (paths == null || paths.isEmpty()) {
          rvalue.add(sum);
        }
      }
      return new PSTemplateSummaryList(rvalue);
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  private List<IPSFolderPath> findFolderPaths(String templateId) throws PSDataServiceException {
    rejectIfBlank("findSitesByTemplate", "templateId", templateId);
    var sum = templateService.find(templateId);
    // Read-only base/assembly templates are stored by TEMPLATE-type GUIDs (0-4-N), not legacy
    // content GUIDs, so they have no site-section folder metadata; section lookup would throw
    // validateLegacyGuid and turn the endpoint into a 500 (#9157).
    if (sum.isReadOnly()) {
      return List.of();
    }
    return siteSectionMetaDataService.findSections(TEMPLATES, sum.getId());
  }

  @GET
  @Path("/sites/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSSiteSummary> findSitesByTemplate(@PathParam("id") String templateId) {
    try {
      var folderPaths = findFolderPaths(templateId);
      var paths = new ArrayList<String>();
      for (var fp : folderPaths) {
        paths.add(fp.getFolderPath());
      }
      var rvalue = new ArrayList<PSSiteSummary>();
      var sites = siteDao.findAllSummaries();
      for (var site : sites) {
        if (paths.contains(site.getFolderPath())) rvalue.add(site);
      }
      return new PSSiteSummaryList(rvalue);
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  /** This is used by <code>findTemplatesBySite</code> method. */
  private class FolderPath implements IPSFolderPath {
    private String folderPath;

    public String getFolderPath() {
      return folderPath;
    }

    public void setFolderPath(String folderPath) {
      this.folderPath = folderPath;
    }
  }

  @GET
  @Path("/templates/{id}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSTemplateSummary> findTemplatesBySite(@PathParam("id") String siteId) {
    try {
      rejectIfBlank("findTemplatesBySite", "siteId", siteId);

      return new PSTemplateSummaryList(findTemplates(siteId, null, null));
    } catch (PSValidationException
        | IPSTemplateService.PSTemplateException
        | IPSDataService.DataServiceNotFoundException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  @GET
  @Path("/templates/{id}/{widgetId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSTemplateSummary> findTemplatesBySite(
      @PathParam("id") String siteId, @PathParam("widgetId") String widgetId) {
    try {
      rejectIfBlank("findTemplatesBySite", "siteId", siteId);
      rejectIfBlank("findTemplatesBySite", "widgetId", widgetId);

      return new PSTemplateSummaryList(findTemplates(siteId, widgetId, null));
    } catch (PSValidationException
        | IPSTemplateService.PSTemplateException
        | IPSDataService.DataServiceNotFoundException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.sitemanage.service.IPSSiteTemplateService#findTypedTemplatesBySite
   *  (java.lang.String, com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum)
   */
  public List<PSTemplateSummary> findTypedTemplatesBySite(String siteId, PSTemplateTypeEnum type)
      throws PSValidationException,
          IPSTemplateService.PSTemplateException,
          IPSDataService.DataServiceNotFoundException {
    rejectIfBlank("findTemplatesBySite", "siteId", siteId);

    return new PSTemplateSummaryList(findTemplates(siteId, null, type));
  }

  /**
   * Finds templates for the specified site which have at least one instance of the specified
   * widget.
   *
   * @param siteId The id of a site. This <strong>DOES NOT</strong> have to be a valid id of an
   *     existing site.
   * @param widgetId this is the widget definition id. May be <code>null</code> to return all
   *     templates for the site.
   * @param type - the type of template. May be <code>null</code>
   * @return list of template summaries. Never <code>null</code>, may be empty.
   */
  private List<PSTemplateSummary> findTemplates(
      String siteId, String widgetId, PSTemplateTypeEnum type)
      throws IPSTemplateService.PSTemplateException, IPSDataService.DataServiceNotFoundException {
    PSSiteSummary site = null;
    try {
      site = siteDao.find(siteId);
    } catch (PSNotFoundException e) {
      // Unknown site is an expected outcome here (siteId need not be a valid
      // site id): debug only, then the empty list below — not an ERROR.
      log.debug("Failed to load site: {}", siteId);
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    } catch (Exception e) {
      log.error("Failed to load site: {} Error: {}", siteId, PSExceptionUtils.getMessageForLog(e));
    }
    if (site == null) {
      log.debug("Failed to load site: {}", siteId);
      return new ArrayList<>();
    }
    var folderPath = new FolderPath();
    folderPath.setFolderPath(site.getFolderPath());
    var items = siteSectionMetaDataService.findItems(folderPath, TEMPLATES);
    var templates = itemsToTemplates(items, site.getName(), type);
    if (widgetId != null) {
      templates.removeIf(tempSum -> !((PSTemplate) tempSum).hasWidget(widgetId));
    }
    return new PSTemplateSummaryList(templates);
  }

  private List<PSTemplateSummary> itemsToTemplates(
      List<IPSItemSummary> items, String siteName, PSTemplateTypeEnum type)
      throws IPSTemplateService.PSTemplateException {
    var templateIds = new ArrayList<String>();
    for (var i : items) {
      templateIds.add(i.getId());
    }
    var templateSummaries = templateService.loadUserTemplateSummaries(templateIds, siteName);
    var results = new ArrayList<PSTemplateSummary>();
    for (var template : templateSummaries) {
      if (type == null || type.equals(PSTemplateTypeEnum.NORMAL)) {
        if (template.getType() == null
            || PSTemplateTypeEnum.NORMAL.equals(PSTemplateTypeEnum.getEnum(template.getType())))
          results.add(template);
      } else if (type.equals(PSTemplateTypeEnum.getEnum(template.getType()))) {
        results.add(template);
      }
    }
    return new PSTemplateSummaryList(results);
  }

  @POST
  @Path("/")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSTemplateSummary> save(PSSiteTemplates siteTemplates) {
    try {
      validate(siteTemplates);
      for (CreateTemplate createTemplate : siteTemplates.getCreateTemplates()) {
        String createTemplateName = createTemplate.getName();

        if (StringUtils.containsAny(
            createTemplateName, SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS)) {
          for (int i = 0; i < SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS.length(); i++) {
            // Replace any invalid characters present. output eg. createTemplateName = Box-Copy-2-
            createTemplateName =
                StringUtils.replace(
                    createTemplateName,
                    String.valueOf(SecureStringUtils.INVALID_ITEM_NAME_CHARACTERS.charAt(i)),
                    "-");
          }
        }

        if (createTemplateName.substring(createTemplateName.length() - 1).equalsIgnoreCase("-")) {
          // eg. createTemplateName = Box-Copy //the base name for copied template
          createTemplateName = createTemplateName.substring(0, createTemplateName.length() - 3);
        }

        IPSSite site = siteMgr.findSite(createTemplate.getSiteIds().get(0));
        String templateFolderPathForSite =
            folderHelper.concatPath(site.getFolderRoot(), SECTION_SYSTEM_FOLDER_NAME, TEMPLATES);
        // find unique name for copied template.
        createTemplateName =
            folderHelper.getUniqueNameInFolder(
                templateFolderPathForSite, createTemplateName, "", 2, false);

        createTemplate.setName(createTemplateName);
      }

      List<CreateTemplate> createTemplates = siteTemplates.getCreateTemplates();
      List<AssignTemplate> assignTemplates = siteTemplates.getAssignTemplates();
      List<AssignTemplate> created = createTemplates(createTemplates);

      List<AssignTemplate> total = new ArrayList<>(assignTemplates);
      total.addAll(created);
      return new PSTemplateSummaryList(assignTemplates(total));
    } catch (PSDataServiceException | IPSPathService.PSPathNotFoundServiceException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Provisions blog base templates for one site (issue #8343). See {@link
   * IPSSiteTemplateService#provisionBlogBaseTemplates}.
   */
  @Override
  @POST
  @Path("/blog-base-templates")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSTemplateSummary> provisionBlogBaseTemplates(PSBlogBaseTemplatesRequest request) {
    if (request == null
        || StringUtils.isBlank(request.getSiteId())
        || StringUtils.isBlank(request.getIndexSourceTemplateId())
        || StringUtils.isBlank(request.getPostSourceTemplateId())) {
      throw new WebApplicationException(
          "siteId, indexSourceTemplateId and postSourceTemplateId are required", 400);
    }
    String siteId = request.getSiteId().trim();
    PSSiteSummary site;
    try {
      site = siteDao.find(siteId);
    } catch (Exception e) {
      throw new WebApplicationException("Site not found: " + siteId, 404);
    }
    if (site == null) {
      throw new WebApplicationException("Site not found: " + siteId, 404);
    }
    try {
      var results = new ArrayList<PSTemplateSummary>();
      results.add(
          provisionBlogBaseTemplate(
              siteId,
              request.getIndexSourceTemplateId().trim(),
              request.getIndexTemplateName(),
              PSBlogBaseTemplateProvisioner.DEFAULT_INDEX_TEMPLATE_NAME,
              PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID,
              "blog index"));
      results.add(
          provisionBlogBaseTemplate(
              siteId,
              request.getPostSourceTemplateId().trim(),
              request.getPostTemplateName(),
              PSBlogBaseTemplateProvisioner.DEFAULT_POST_TEMPLATE_NAME,
              PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID,
              "blog post"));
      return new PSTemplateSummaryList(results);
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Blog eligibility catalog for the Design template library (issue #8343). See {@link
   * IPSSiteTemplateService#findBlogTemplateEligibility}.
   */
  @Override
  @GET
  @Path("/blog-eligibility")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public List<PSBlogTemplateEligibility> findBlogTemplateEligibility() {
    try {
      var results = new PSBlogTemplateEligibilityList();
      var summaries = templateService.findAllUserTemplates();
      if (summaries == null) {
        return results;
      }
      for (var summary : summaries) {
        if (summary == null || StringUtils.isBlank(summary.getId())) {
          continue;
        }
        var template = templateService.load(summary.getId());
        if (template == null) {
          continue;
        }
        results.add(
            new PSBlogTemplateEligibility(
                template.getName(),
                template.hasWidget(PSBlogBaseTemplateProvisioner.BLOG_INDEX_WIDGET_ID),
                template.hasWidget(PSBlogBaseTemplateProvisioner.BLOG_POST_WIDGET_ID)));
      }
      return results;
    } catch (PSDataServiceException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  /**
   * Returns the site's existing eligible template for {@code widgetId} when one exists;
   * otherwise clones {@code sourceTemplateId} onto the site under a unique name, ensures the
   * clone carries the widget, and saves it.
   */
  private PSTemplateSummary provisionBlogBaseTemplate(
      String siteId,
      String sourceTemplateId,
      String requestedName,
      String defaultName,
      String widgetId,
      String kindLabel)
      throws PSDataServiceException {
    var eligible = findTemplatesBySite(siteId, widgetId);
    if (eligible != null && !eligible.isEmpty()) {
      return eligible.get(0);
    }
    var existingNames = new ArrayList<String>();
    for (var existing : findTemplatesBySite(siteId)) {
      if (existing != null && StringUtils.isNotBlank(existing.getName())) {
        existingNames.add(existing.getName());
      }
    }
    String name =
        PSBlogBaseTemplateProvisioner.uniqueTemplateName(
            PSBlogBaseTemplateProvisioner.sanitizeTemplateName(requestedName, defaultName),
            existingNames);
    var created = templateService.createTemplate(name, sourceTemplateId, siteId);
    if (created == null || StringUtils.isBlank(created.getId())) {
      throw new PSDataServiceException(
          "Could not create " + kindLabel + " base template from source " + sourceTemplateId);
    }
    try {
      var template = templateService.load(created.getId());
      if (PSBlogBaseTemplateProvisioner.ensureWidget(template, widgetId)) {
        templateService.save(template, siteId);
      }
    } catch (RuntimeException | PSDataServiceException e) {
      // Best-effort cleanup so a failed save does not leave a non-eligible orphan clone.
      try {
        templateService.delete(created.getId());
      } catch (Exception cleanupFailure) {
        log.debug(
            "Could not clean up failed {} base template {}: {}",
            kindLabel,
            created.getId(),
            cleanupFailure.toString());
      }
      throw e;
    }
    var summary = templateService.find(created.getId());
    return summary != null ? summary : created;
  }

  @Override
  @POST
  @Path("/createFromUrl")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSTemplateSummary createTemplateFromUrl(
      @Context HttpServletRequest request, PSSiteTemplates siteTemplates) {
    try {
      // Validation of required parameters
      notNull(siteTemplates);
      notNull(siteTemplates.getImportTemplate());
      notEmpty(siteTemplates.getImportTemplate().getSiteIds());
      notEmpty(siteTemplates.getImportTemplate().getUrl());

      // Get the user agent from request
      String userAgent = request.getHeader("User-Agent");

      // Get site name from parameter
      String siteName = siteTemplates.getImportTemplate().getSiteIds().get(0);
      PSSite site = findSiteById(siteName);
      if (site == null) {
        throw new WebApplicationException(
            "There was an unexpected error retrieving the selected site." + siteName);
      }

      // Set url to use to import the template
      site.setBaseUrl(siteTemplates.getImportTemplate().getUrl());

      // Import the template from URL
      PSSiteImportCtx importContext = templateImportService.importSiteFromUrl(site, userAgent);

      // Load created template to return it.
      PSTemplateSummary newTemplate = findTemplateById(importContext.getTemplateId().orElse(null));
      if (newTemplate == null) {
        throw new WebApplicationException(
            "There was an unexpected error creating the new template.");
      }

      return newTemplate;
    } catch (PSSiteImportException | PSDataServiceException e) {
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  @POST
  @Path("/createFromPage")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSTemplateSummary createTemplateFromPage(PSPageToTemplatePair pageToTemplatePair) {
    PSTemplateSummary templateSummary = null;
    try {
      templateSummary =
          buildTemplateFromPage(
              pageToTemplatePair.getPageId(),
              pageToTemplatePair.getSiteId(),
              pageToTemplatePair.getTemplateName());
    } catch (PSPageToTemplateException | IllegalArgumentException e) {
      // Caller-correctable failures (invalid/duplicate template name, missing
      // page) keep their message so the UI can show it in the create dialog
      // instead of a generic unexpected-error chrome (#9802).
      throw new WebApplicationException(e.getMessage());
    } catch (Exception e) {
      // Log the cause server-side (#9827): the client only sees the generic
      // message, and swallowing the stack here made live failures
      // undiagnosable from server.log.
      log.error(
          "createTemplateFromPage failed for pageId={} siteId={}: {}",
          pageToTemplatePair == null ? null : pageToTemplatePair.getPageId(),
          pageToTemplatePair == null ? null : pageToTemplatePair.getSiteId(),
          PSExceptionUtils.getMessageForLog(e),
          e);
      throw new WebApplicationException(
          "There was an unexpected error creating the new template from the page.");
    }

    return templateSummary;
  }

  private PSTemplateSummary buildTemplateFromPage(String pageId, String siteId, String templateName)
      throws Exception {
    PSTemplateSummary templateSummary = null;
    try {
      // Resolve (and validate) the new template name before any reads or
      // writes: an operator-supplied name must be well-formed and unused
      // for the site; a blank name keeps the legacy generated-name behavior.
      String newTemplateName = resolveCreateFromPageTemplateName(templateName, siteId);

      // Get the page
      PSPage page = getPageForPageId(pageId);

      // Load the Template
      templateSummary =
          templateService.createTemplate(newTemplateName, page.getTemplateId(), siteId);
      PSTemplate template = templateService.load(templateSummary.getId());

      // Transfer the metadata. Capture every page-owned value BEFORE
      // clearing any of them on the page (#9802): the previous order
      // cleared additionalHeadContent on the page first, so
      // template.setHtmlHeader(page.getAdditionalHeadContent()) below
      // always wrote "" and the page's head content was silently lost
      // (htmlHeader is the persisted template head-content field).
      String additionalHeadContent = page.getAdditionalHeadContent();
      String afterBodyStartContent = page.getAfterBodyStartContent();
      String beforeBodyCloseContent = page.getBeforeBodyCloseContent();
      String description = page.getDescription();
      template.setAdditionalHeadContent(additionalHeadContent);
      template.setHtmlHeader(additionalHeadContent);
      template.setAfterBodyStartContent(afterBodyStartContent);
      template.setBeforeBodyCloseContent(beforeBodyCloseContent);
      template.setDescription(description);
      template.setDocType(page.getDocType());
      page.setAdditionalHeadContent("");
      page.setAfterBodyStartContent("");
      page.setBeforeBodyCloseContent("");
      page.setDescription("");

      template.setType(PSTemplateTypeEnum.NORMAL.getLabel());
      // Save changes to the page and the template
      template = templateService.save(template);
      page = pageService.save(page);

      // Change the page Template
      itemWorkflowService.checkOut(page.getId());
      pageTemplateService.changeTemplate(page.getId(), template.getId());
      itemWorkflowService.checkIn(page.getId());
      IPSPageImportQueue importQueue =
          (IPSPageImportQueue) getWebApplicationContext().getBean("pageImportQueue");
      importQueue.removeImportPage(siteId, page.getId());
    } catch (Exception e) {
      throw e;
    }

    return templateSummary;
  }

  /**
   * Resolve the name for a template created from a page (#9802). A blank requested name keeps
   * the legacy generated-name behavior; a supplied name must match the same rules as {@code
   * TemplateAdaptor.validateCreateName} (trimmed, no whitespace, starts with a letter, then
   * letters/digits/{@code .}/{@code _}/{@code -}) and must not duplicate an existing template
   * name for the site (case-insensitive).
   */
  private String resolveCreateFromPageTemplateName(String templateName, String siteId)
      throws Exception {
    if (StringUtils.isBlank(templateName)) {
      return this.generateNewTemplateName(PSPageManagementUtils.TEMPLATE_NAME, siteId);
    }
    String name = validateCreateFromPageTemplateName(templateName);
    for (var existing : findTemplates(siteId, null, null)) {
      if (existing.getName() != null && existing.getName().equalsIgnoreCase(name)) {
        throw new PSPageToTemplateException(
            "A template named '" + name + "' already exists for this site.");
      }
    }
    return name;
  }

  private static String validateCreateFromPageTemplateName(String raw) {
    String name = raw.trim();
    if (name.chars().anyMatch(Character::isWhitespace)) {
      throw new IllegalArgumentException("template name cannot contain spaces");
    }
    if (!name.matches("[A-Za-z][A-Za-z0-9._-]*")) {
      throw new IllegalArgumentException(
          "template name must start with a letter and contain only letters, digits, '.', '_' or '-'");
    }
    return name;
  }

  private PSPage getPageForPageId(String pageId)
      throws PSPageToTemplateException,
          IPSDataService.DataServiceLoadException,
          PSValidationException,
          IPSDataService.DataServiceNotFoundException {
    PSPage page = null;
    if (pageId != null && !pageId.isEmpty()) page = pageService.find(pageId);
    else throw new PSPageToTemplateException("Page ID can not be null");
    return page;
  }

  @Override
  @POST
  @Path("/createFromUrlAsync")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  @Consumes({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public Long createTemplateFromUrlAsync(
      @Context HttpServletRequest request, PSSiteTemplates siteTemplates) {
    try {
      // Validation of required parameters
      notNull(siteTemplates);
      notNull(siteTemplates.getImportTemplate());
      notEmpty(siteTemplates.getImportTemplate().getSiteIds());
      notEmpty(siteTemplates.getImportTemplate().getUrl());

      // Get the user agent from request
      String userAgent = request.getHeader("User-Agent");

      // Get site name from parameter
      String siteName = siteTemplates.getImportTemplate().getSiteIds().get(0);
      PSSite site = findSiteById(siteName);
      if (site == null) {
        throw new WebApplicationException(
            "There was an unexpected error retrieving the selected site." + siteName);
      }

      PSSiteImportCtx importContext = new PSSiteImportCtx();
      importContext.setSite(site);
      // Set url to use to import the template
      importContext.setSiteUrl(siteTemplates.getImportTemplate().getUrl());
      importContext.setStatusMessagePrefix(IMPORT_STATUS_MESSAGE_PREFIX);
      importContext.setUserAgent(userAgent);

      // Execute the Job to import the template from URL
      return asyncJobService.startJob(IMPORT_TEMPLATE_JOB_BEAN, importContext);

    } catch (IPSFolderService.PSWorkflowNotFoundException e) {
      log.error(PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      throw new WebApplicationException(e.getMessage());
    }
  }

  @Override
  @GET
  @Path("/getImportedTemplate/{jobId}")
  @Produces({MediaType.APPLICATION_JSON, MediaType.APPLICATION_XML})
  public PSTemplateSummary getImportedTemplate(@PathParam("jobId") Long jobId)
      throws PSDataServiceException {
    notNull(jobId);

    PSAsyncJobStatus jobStatus = asyncJobService.getJobStatus(jobId);
    if (jobStatus == null) return null;

    if (jobStatus.getStatus().equals(IPSAsyncJob.COMPLETE_STATUS)) {
      Object jobResult = asyncJobService.getJobResult(jobId);
      if (jobResult != null) {
        PSSiteImportCtx importContext = (PSSiteImportCtx) jobResult;
        return findTemplateById(importContext.getTemplateId().orElse(null));
      }
    }
    return null;
  }

  /**
   * Finds a template by its id using templateService. If any runtime exception occurs, or if the
   * template is not found, it will return null.
   *
   * @param templateId The id of the template to retrieve.
   * @return The template summary. Can be null if not found or an exception occurred.
   */
  private PSTemplateSummary findTemplateById(String templateId) throws PSDataServiceException {
    return templateService.find(templateId);
  }

  /**
   * Finds a site by its name, which is also its id. using siteDao. If any runtime exception occurs,
   * or if the site is not found, it will return null.
   *
   * @param siteName The id(name) of the site to retrieve.
   * @return PSSite object, with site information. Can be null if not found or an exception
   *     occurred.
   */
  private PSSite findSiteById(String siteName) {
    try {
      return siteDao.find(siteName);
    } catch (RuntimeException | PSDataServiceException e) {
      log.error(e.getMessage(), e);
      return null;
    }
  }

  protected List<AssignTemplate> createTemplates(List<CreateTemplate> createTemplates)
      throws PSDataServiceException {
    List<AssignTemplate> rvalue = new ArrayList<>();
    for (CreateTemplate t : createTemplates) {
      PSTemplateSummary sum = createSiteTemplate(t);
      AssignTemplate assignTemplate = new AssignTemplate();
      assignTemplate.setSiteIds(t.getSiteIds());
      assignTemplate.setTemplateId(sum.getId());
      rvalue.add(assignTemplate);
    }
    return new AssignTemplateList(rvalue);
  }

  /**
   * Creates a template for a site.
   *
   * @param ct must contain one site, assumed not <code>null</code>.
   * @return the created template, never <code>null</code>.
   */
  private PSTemplateSummary createSiteTemplate(CreateTemplate ct) throws PSDataServiceException {
    if (ct.getSiteIds().size() != 1) {
      throw new IllegalArgumentException(
          "Can only create template for a specific site, no more or less.");
    }

    String siteId = ct.getSiteIds().get(0); // ID is name for now
    return templateService.createTemplate(ct.getName(), ct.getSourceTemplateId(), siteId);
  }

  protected List<PSTemplateSummary> assignTemplates(List<AssignTemplate> assignTemplates)
      throws PSDataServiceException {
    List<PSTemplateSummary> templates = new ArrayList<>();
    for (AssignTemplate t : assignTemplates) {
      PSTemplateSummary ts = assignTemplate(t);
      templates.add(ts);
    }
    return new PSTemplateSummaryList(templates);
  }

  protected PSTemplateSummary assignTemplate(AssignTemplate assignTemplate)
      throws PSDataServiceException {
    String templateId = assignTemplate.getTemplateId();
    PSTemplateSummary template = templateService.find(templateId);
    List<String> siteIds = assignTemplate.getSiteIds();

    List<PSSiteSummary> oldSites = findSitesByTemplate(templateId);
    List<PSSiteSummary> newSites = new ArrayList<>();

    for (String siteId : siteIds) {
      PSSite site = siteDao.find(siteId);
      if (site != null) newSites.add(siteDao.find(siteId));
    }
    // Typed set difference — avoid raw CollectionUtils.subtract unchecked conversion
    Collection<PSSiteSummary> remove = new ArrayList<>(oldSites);
    remove.removeAll(newSites);
    Collection<PSSiteSummary> add = new ArrayList<>(newSites);
    add.removeAll(oldSites);

    if (log.isDebugEnabled()) {
      log.debug(format("Removing sites:{1} from template:{0}", templateId, remove));
    }
    for (PSSiteSummary site : remove) {
      removeTemplate(site, templateId);
    }
    if (log.isDebugEnabled()) {
      log.debug(format("Add template:{0} to sites:{1}", templateId, add));
    }
    for (PSSiteSummary site : add) {
      addTemplate(site, templateId);
    }

    String oldName = template.getName();
    String newName = assignTemplate.getName();
    if (log.isDebugEnabled()) {
      log.debug(format("Old template name: {0}, new template name: {1}", oldName, newName));
    }
    if (isNotBlank(newName) && !oldName.equals(newName)) {
      log.debug("Changing templates name");
      PSTemplate fullTemplate = templateService.load(template.getId());
      fullTemplate.setName(newName);

      if (siteIds.size() > 1) {
        throw new IllegalArgumentException("Cannot save template for more than one site!");
      }
      if (siteIds.size() == 1) templateService.save(fullTemplate, siteIds.get(0));
      else templateService.save(fullTemplate);
    }
    PSTemplateSummary templateSummary = templateService.find(templateId);
    if (!newSites.isEmpty()) {
      templateSummary.setImageThumbPath(
          templateService.getTemplateThumbPath(templateSummary, newSites.get(0).getName()));
    }
    return templateSummary;
  }

  public void removeTemplate(PSSiteSummary site, String templateId) {
    if (log.isDebugEnabled())
      log.debug(format("Removing template: {1} from site: {0}", site, templateId));
    siteSectionMetaDataService.removeItem(site, TEMPLATES, templateId);
  }

  public void addTemplate(PSSiteSummary site, String templateId) {
    if (log.isDebugEnabled())
      log.debug(format("Adding template: {1} to site: {0}", site, templateId));
    siteSectionMetaDataService.addItem(site, TEMPLATES, templateId);
  }

  public Map<String, String> copyTemplates(String site1Id, String site2Id)
      throws PSDataServiceException, PSSiteImportException {
    rejectIfBlank("copyTemplates", "site1Id", site1Id);
    rejectIfBlank("copyTemplates", "site2Id", site2Id);

    Map<String, String> tempMap = new HashMap<>();

    PSSiteSummary site2 = siteDao.findSummary(site2Id);
    if (site2 != null) {
      Set<String> site2TempSet = new HashSet<>();
      for (PSTemplateSummary site2Template : findTemplatesBySite(site2Id)) {
        site2TempSet.add(site2Template.getName());
      }

      for (PSTemplateSummary site1Template : findTemplatesBySite(site1Id)) {
        String s1TempName = site1Template.getName();
        if (!site2TempSet.contains(s1TempName)) {
          PSTemplateSummary site2Template =
              templateService.createTemplate(s1TempName, site1Template.getId(), site2Id);
          tempMap.put(site1Template.getId(), site2Template.getId());
        }
      }

      // copy the unassigned template if exists
      PSSiteSummary site1 = siteDao.findSummary(site1Id);
      String templateId = getPageCatalogService().getCatalogTemplateIdBySite(site1.getName());
      if (!StringUtils.isBlank(templateId)) {
        PSTemplateSummary unassignedTemplate = findTemplateById(templateId);
        String s1TempName = unassignedTemplate.getName();
        if (!site2TempSet.contains(s1TempName)) {
          PSTemplateSummary site2Template =
              templateService.createTemplate(s1TempName, templateId, site2Id);
          tempMap.put(templateId, site2Template.getId());
        }
      }
    }

    return tempMap;
  }

  public PSValidationErrors validate(PSSiteTemplates siteTemplates)
      throws PSBeanValidationException {
    return PSBeanValidationUtils.getValidationErrorsOrFailIfInvalid(siteTemplates);
  }

  public IPSSiteImportService getTemplateImportService() {
    return templateImportService;
  }

  @Autowired
  public void setTemplateImportService(
      @Qualifier("templateImportService") IPSSiteImportService templateImportService) {
    this.templateImportService = templateImportService;
  }

  /**
   * @return the pageCatalogService
   */
  public IPSPageCatalogService getPageCatalogService() {
    if (pageCatalogService == null) {
      pageCatalogService =
          (IPSPageCatalogService) getWebApplicationContext().getBean("pageCatalogService");
    }

    return pageCatalogService;
  }

  /** The log instance to use for this class, never <code>null</code>. */
  private static final Logger log = LogManager.getLogger(PSSiteTemplateService.class);

  /**
   * Generates a name for a new template, using site-wide naming conventions. It avoids collision
   * with existing templates appending a numerical value to the end if necessary (Example:
   * New-Template-2)
   *
   * @param templateName Initial name. If it doesn't exist, it will be returned unchanged. Otherwise
   *     a number will be appended to it, to avoid name collision.
   * @param siteId The id of the site to which this template will belong. If the site already has a
   *     template with the same name, a numerical value will be appended to the end of the generated
   *     name to avoid collisions.
   * @return String The automatically generated name for the template. Never null or empty.
   */
  public String generateNewTemplateName(String templateName, String siteId) {
    var siteTemplates = this.findTemplatesBySite(siteId);
    var existingTemplateNames = new ArrayList<String>();
    for (var templateSummary : siteTemplates) {
      existingTemplateNames.add(templateSummary.getName());
    }
    int count = 1;
    String generatedTemplateName;
    for (var tname : existingTemplateNames) {
      if (tname.contains(templateName)) {
        count++;
      }
    }
    generatedTemplateName = PSPageManagementUtils.getNameForCount(templateName, count);
    return generatedTemplateName;
  }
}
