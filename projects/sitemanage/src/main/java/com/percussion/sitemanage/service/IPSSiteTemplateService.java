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
package com.percussion.sitemanage.service;

import com.percussion.pagemanagement.data.PSTemplate.PSTemplateTypeEnum;
import com.percussion.pagemanagement.data.PSTemplateSummary;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSBeanValidationException;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrors;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.error.PSSiteImportException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.ws.rs.core.Context;
import java.util.List;
import java.util.Map;

/** Manages the site-to-template associations. */
public interface IPSSiteTemplateService {

  String generateNewTemplateName(String templateName, String siteId);

  /**
   * Finds templates associated to a site.
   *
   * @param siteId The id of a site. This <strong>DOES NOT</strong> have to be a valid id of an
   *     existing site.
   * @return if the site cannot be found the list of templates will be empty, never <code>null
   *     </code>.
   */
  List<PSTemplateSummary> findTemplatesBySite(String siteId);

  /**
   * Finds templates for the specified site which have an instance of the specified widget.
   *
   * @param siteId never blank.
   * @param widgetId the widget definition id, never blank.
   * @return list of template summaries, never <code>null</code>, may be empty.
   */
  List<PSTemplateSummary> findTemplatesBySite(String siteId, String widgetId);

  /**
   * Finds templates for the specified site which have a corresponding type. See
   * com.percussion.pagemanagement.dao.findUserTemplatesByType(PSTemplateTypeEnum) for details.
   *
   * @author federicoromanelli
   * @param siteId never blank.
   * @param type - the type of template. Never <code>null</code>
   * @return list of template summaries, never <code>null</code>, may be <code>empty</code>.
   */
  List<PSTemplateSummary> findTypedTemplatesBySite(String siteId, PSTemplateTypeEnum type)
      throws PSValidationException,
          IPSTemplateService.PSTemplateException,
          IPSDataService.DataServiceNotFoundException;

  List<PSSiteSummary> findSitesByTemplate(String templateId);

  List<PSTemplateSummary> findTemplatesWithNoSite();

  List<PSTemplateSummary> save(PSSiteTemplates siteTemplates);

  /**
   * Creates a new template with an HTML widget on it, a new page using that template, and in the
   * local content of the widget in the page, the contents of the imported page from the provided
   * URL.
   *
   * @param request the {@link HttpServletRequest} object that represents that request.
   * @param siteTemplates It must contain an ImportTemplate object that has the name of the site to
   *     which the template will belong, and a valid url to use to import the content for the new
   *     template. Note: The id of a site is its name.
   * @return The template summary of the template that was created from the contents of the provided
   *     URL.
   */
  PSTemplateSummary createTemplateFromUrl(
      @Context HttpServletRequest request, PSSiteTemplates siteTemplates);

  /**
   * Creates a new template with an HTML widget on it, a new page using that template, and in the
   * local content of the widget in the page, the contents of the imported page from the provided
   * URL.
   *
   * @param request the {@link HttpServletRequest} object that represents that request.
   * @param siteTemplates It must contain an ImportTemplate object that has the name of the site to
   *     which the template will belong, and a valid url to use to import the content for the new
   *     template. Note: The id of a site is its name.
   * @return jobId of the asynchronous job created to process importing template from URL. This id
   *     can be used to poll for job status.
   */
  Long createTemplateFromUrlAsync(
      @Context HttpServletRequest request, PSSiteTemplates siteTemplates);

  /**
   * Once the import template from url job is completed, it gets the new template that was created
   * in the process.
   *
   * @param jobId the id of the job that was running to import the template. This id is the same
   *     that is returned by the method createTemplateFromUrl.
   * @return the imported template, can be <code>null</code> if the job hasn't finished, or if it
   *     wasn't possible to retrieve result from the job.
   */
  PSTemplateSummary getImportedTemplate(Long jobId) throws PSDataServiceException;

  PSValidationErrors validate(PSSiteTemplates siteTemplates) throws PSBeanValidationException;

  /**
   * Copies all templates from the specified source site to the specified target site. Names,
   * assets, and local content will be retained. Existing templates will not be updated.
   *
   * @param site1Id The source site id, never blank.
   * @param site2Id The target site id, never blank.
   * @return map whose key is the source template id (guid string) and associated value is the id
   *     (guid string) of the newly created template, never <code>null</code>.
   */
  Map<String, String> copyTemplates(String site1Id, String site2Id)
      throws PSDataServiceException, PSSiteImportException;

  PSTemplateSummary createTemplateFromPage(PSPageToTemplatePair pair);

  /**
   * Provisions blog base templates for one site (issue #8343, gaps G-02/G-03/G-04): clones the
   * chosen source layout templates onto the site and ensures the clones carry the {@code
   * percBlogIndexPage} (index) and {@code percBlogPost} (post) widgets, making them
   * blog-eligible for Home Create Blog. When the site already has an eligible template for a
   * kind, that template is returned for the kind and no clone is created for it.
   *
   * @param request site id, source template ids per kind, optional target names
   * @return summaries of the index and post templates (index first), never {@code null}
   */
  List<PSTemplateSummary> provisionBlogBaseTemplates(PSBlogBaseTemplatesRequest request);

  /**
   * Blog eligibility catalog for the Design template library (issue #8343): for every user
   * template, whether it contains the Blog List ({@code percBlogIndexPage}) and/or Blog Post
   * ({@code percBlogPost}) widget. System/base assembly templates are not user templates and
   * are absent from the result (they carry no pagemanagement widget associations).
   *
   * @return one row per user template, keyed by template name; never {@code null}
   */
  List<PSBlogTemplateEligibility> findBlogTemplateEligibility();
}
