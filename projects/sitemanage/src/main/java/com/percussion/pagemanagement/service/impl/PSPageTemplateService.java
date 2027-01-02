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
// REFACTORED: CP-JAVA11
package com.percussion.pagemanagement.service.impl;

import static org.apache.commons.lang3.StringUtils.isNotBlank;
import static org.apache.commons.lang3.Validate.isTrue;

import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pagemanagement.service.IPSPageTemplateService;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.share.service.exception.PSDataServiceException;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * @author JaySeletz
 */
@Component("pageTemplateService")
@Lazy
public class PSPageTemplateService implements IPSPageTemplateService {
  private static final Logger log = LogManager.getLogger(PSPageTemplateService.class);

  private IPSPageDao pageDao;
  private IPSTemplateDao templateDao;
  private IPSItemWorkflowService itemWorkflowService;

  @Autowired
  public PSPageTemplateService(
      IPSPageDao pageDao,
      IPSTemplateDao templateDao,
      IPSItemWorkflowService itemWorkflowService) {
    this.pageDao = pageDao;
    this.templateDao = templateDao;
    this.itemWorkflowService = itemWorkflowService;
  }

  @Override
  public void changeTemplate(String pageId, String templateId) throws PSDataServiceException {
    isTrue(isNotBlank(pageId), "pageId may not be blank");
    isTrue(isNotBlank(templateId), "templateId may not be blank");

    var page = pageDao.find(pageId);
    var template = templateDao.find(templateId);

    if (page == null) {
      throw new PSDataServiceException(
          "The page you have selected doesn't exist in the system. Please refresh and try again.");
    }

    if (template == null) {
      throw new PSDataServiceException(
          "The template you have selected doesn't exist in the system. Please refresh and try"
              + " again.");
    }

    // Persisting through pageDao.save reaches contentWs.saveItems, which rejects
    // updates to items not checked out to the caller ("Cannot update a content
    // item which is not checked out by a user", PSServerItem). Editor/assembly
    // hosts and the createFromPage/content-migration callers hold (or take) a
    // checkout themselves, but direct REST callers (Explorer change-page-template,
    // cleanup calls) may not — those always 500'd. Mirror
    // PSContentMigrationService: refuse a page checked out to someone else, take
    // a checkout only when the page is not already checked out to the current
    // user, and release exactly the checkout this call took (#9973).
    if (itemWorkflowService.isCheckedOutToSomeoneElse(pageId)) {
      throw new PSDataServiceException(
          "The page you have selected is being edited by someone else. Please try again later.");
    }

    boolean checkedOutByThisCall = false;
    if (!itemWorkflowService.isCheckedOutToCurrentUser(pageId)) {
      try {
        itemWorkflowService.checkOut(pageId);
      } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
        throw new PSDataServiceException(
            "Failed to check out the page you have selected. Please refresh and try again.", e);
      }
      checkedOutByThisCall = true;
    }

    try {
      page.setTemplateId(templateId);
      page.setTemplateContentMigrationVersion(template.getContentMigrationVersion());
      pageDao.save(page);
    } catch (PSDataServiceException | RuntimeException e) {
      if (checkedOutByThisCall) {
        releaseCheckout(pageId);
      }
      throw e;
    }

    if (checkedOutByThisCall) {
      releaseCheckout(pageId);
    }
  }

  /**
   * Best-effort release of a checkout this call took. A check-in failure leaves the page checked
   * out to the current user (recoverable on next open) and must not mask the template change
   * outcome, mirroring PSContentMigrationService.
   */
  private void releaseCheckout(String pageId) {
    try {
      itemWorkflowService.checkIn(pageId);
    } catch (IPSItemWorkflowService.PSItemWorkflowServiceException e) {
      log.warn(
          "changeTemplate: failed to check in page {} after template switch: {}",
          pageId,
          PSExceptionUtils.getMessageForLog(e));
    }
  }

  @Override
  public List<Integer> findPageIdsByTemplate(String templateId)
      throws IPSPageService.PSPageException {
    return pageDao.getPageIdsByFieldNameAndValue(FIELD_NAME_TEMPLATE_ID, templateId);
  }
}
