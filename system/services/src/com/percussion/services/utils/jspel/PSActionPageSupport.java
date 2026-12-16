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
package com.percussion.services.utils.jspel;

import com.percussion.cms.objectstore.PSInvalidContentTypeException;
import com.percussion.cms.objectstore.server.PSItemDefManager;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.PSGuidManagerLocator;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.assembly.IPSAssemblyWs;
import com.percussion.webservices.assembly.PSAssemblyWsLocator;
import com.percussion.webservices.assembly.data.PSAssemblyTemplateWs;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Shared Action Page resolution used by the legacy {@code PSActionPanelServlet} dispatcher and
 * the modern {@code actionpage} REST adaptor.
 *
 * <p>The default Active Assembly template algorithm is the historic Action Panel behavior: prefer
 * a template whose publish mode is {@code Default}, then the first {@code Always} template, then
 * the first {@code Page}, then the first {@code Snippet} — each group sorted by template name,
 * case-insensitive.
 */
public final class PSActionPageSupport {

  private static final Comparator<IPSAssemblyTemplate> BY_NAME =
      Comparator.comparing(IPSAssemblyTemplate::getName, String.CASE_INSENSITIVE_ORDER);

  private PSActionPageSupport() {}

  /**
   * Resolve the default Active Assembly template for a content type and site.
   *
   * @param contentTypeId legacy content type id
   * @param siteId legacy site id
   * @return the legacy template (variant) id, or {@code null} when none is available
   */
  public static Long findDefaultTemplateId(long contentTypeId, long siteId) {
    try {
      String ctypeName = PSItemDefManager.getInstance().contentTypeIdToName(contentTypeId);
      IPSAssemblyWs mgr = PSAssemblyWsLocator.getAssemblyWebservice();
      List<PSAssemblyTemplateWs> templates = mgr.loadAssemblyTemplates(null, ctypeName);
      IPSGuid siteGuid = PSGuidManagerLocator.getGuidMgr().makeGuid(siteId, PSTypeEnum.SITE);
      List<PSAssemblyTemplateWs> siteTemplates = new ArrayList<>();
      for (PSAssemblyTemplateWs template : templates) {
        if (template.getSites().containsKey(siteGuid)) {
          siteTemplates.add(template);
        }
      }
      return chooseDefaultTemplate(siteTemplates);
    } catch (PSInvalidContentTypeException e) {
      return null;
    }
  }

  /**
   * Pure part of {@link #findDefaultTemplateId(long, long)}: pick the preferred template from the
   * templates already filtered to one site.
   *
   * @param siteTemplates site-scoped templates, never {@code null}, may be empty
   * @return the legacy template (variant) id, or {@code null}
   */
  static Long chooseDefaultTemplate(List<PSAssemblyTemplateWs> siteTemplates) {
    if (siteTemplates == null || siteTemplates.isEmpty()) {
      return null;
    }
    IPSAssemblyTemplate chosen = null;
    for (PSAssemblyTemplateWs template : siteTemplates) {
      if (template.getTemplate().getPublishWhen() == IPSAssemblyTemplate.PublishWhen.Default) {
        chosen = template.getTemplate();
        break;
      }
    }
    if (chosen == null) {
      chosen =
          firstMatching(
              siteTemplates,
              template ->
                  template.getPublishWhen() == IPSAssemblyTemplate.PublishWhen.Always);
    }
    if (chosen == null) {
      chosen =
          firstMatching(
              siteTemplates,
              template -> template.getOutputFormat() == IPSAssemblyTemplate.OutputFormat.Page);
    }
    if (chosen == null) {
      chosen =
          firstMatching(
              siteTemplates,
              template ->
                  template.getOutputFormat() == IPSAssemblyTemplate.OutputFormat.Snippet);
    }
    return chosen == null ? null : Long.valueOf(chosen.getGUID().getUUID());
  }

  private static IPSAssemblyTemplate firstMatching(
      List<PSAssemblyTemplateWs> templates, TemplateFilter filter) {
    return templates.stream()
        .map(PSAssemblyTemplateWs::getTemplate)
        .filter(filter::accept)
        .sorted(BY_NAME)
        .findFirst()
        .orElse(null);
  }

  /** Template predicate used by the fallback chain. */
  @FunctionalInterface
  interface TemplateFilter {
    boolean accept(IPSAssemblyTemplate template);
  }
}
