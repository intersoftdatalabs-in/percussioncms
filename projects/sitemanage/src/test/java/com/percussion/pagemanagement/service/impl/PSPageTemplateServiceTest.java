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
package com.percussion.pagemanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.share.service.exception.PSDataServiceException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * {@code changeTemplate} checkout contract (#9973): persisting the switched template through
 * {@code pageDao.save} reaches {@code contentWs.saveItems}, which rejects updates to items not
 * checked out to the caller ("Cannot update a content item which is not checked out by a user").
 * Direct REST callers that hold no checkout (Explorer change-page-template, spec cleanup) always
 * 500'd; the service now refuses a page checked out to someone else, takes a checkout only when
 * the page is not already checked out to the current user, and releases exactly the checkout it
 * took — the PSContentMigrationService pattern.
 */
@Tag("UnitTest")
class PSPageTemplateServiceTest {

  private static final String PAGE_ID = "16777215-101-10001";
  private static final String TEMPLATE_ID = "0-4-1016";
  private static final String MIGRATION_VERSION = "3";

  private IPSPageDao pageDao;
  private IPSTemplateDao templateDao;
  private IPSItemWorkflowService itemWorkflowService;
  private PSPageTemplateService service;
  private PSPage page;
  private PSTemplate template;

  @BeforeEach
  void setUp() throws Exception {
    pageDao = mock(IPSPageDao.class);
    templateDao = mock(IPSTemplateDao.class);
    itemWorkflowService = mock(IPSItemWorkflowService.class);
    service = new PSPageTemplateService(pageDao, templateDao, itemWorkflowService);

    page = new PSPage();
    page.setId(PAGE_ID);
    page.setTemplateId("0-4-1000");
    template = new PSTemplate();
    template.setId(TEMPLATE_ID);
    template.setContentMigrationVersion(MIGRATION_VERSION);

    when(pageDao.find(PAGE_ID)).thenReturn(page);
    when(templateDao.find(TEMPLATE_ID)).thenReturn(template);
    when(itemWorkflowService.isCheckedOutToSomeoneElse(PAGE_ID)).thenReturn(false);
    when(itemWorkflowService.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(false);
  }

  @Test
  void checkedInPage_checkoutSaveCheckin() throws Exception {
    service.changeTemplate(PAGE_ID, TEMPLATE_ID);

    assertEquals(TEMPLATE_ID, page.getTemplateId());
    assertEquals(MIGRATION_VERSION, page.getTemplateContentMigrationVersion());
    var order = inOrder(itemWorkflowService, pageDao);
    order.verify(itemWorkflowService).checkOut(PAGE_ID);
    order.verify(pageDao).save(page);
    order.verify(itemWorkflowService).checkIn(PAGE_ID);
  }

  @Test
  void alreadyCheckedOutToCurrentUser_noCheckoutRoundTrip() throws Exception {
    when(itemWorkflowService.isCheckedOutToCurrentUser(PAGE_ID)).thenReturn(true);

    service.changeTemplate(PAGE_ID, TEMPLATE_ID);

    assertEquals(TEMPLATE_ID, page.getTemplateId());
    verify(pageDao).save(page);
    verify(itemWorkflowService, never()).checkOut(PAGE_ID);
    verify(itemWorkflowService, never()).checkIn(PAGE_ID);
  }

  @Test
  void checkedOutToSomeoneElse_refusedWithoutSave() throws Exception {
    when(itemWorkflowService.isCheckedOutToSomeoneElse(PAGE_ID)).thenReturn(true);

    var ex =
        assertThrows(
            PSDataServiceException.class, () -> service.changeTemplate(PAGE_ID, TEMPLATE_ID));

    assertTrue(ex.getMessage().contains("being edited by someone else"), ex.getMessage());
    verify(pageDao, never()).save(page);
    verify(itemWorkflowService, never()).checkOut(PAGE_ID);
  }

  @Test
  void saveFailure_releasesCheckoutAndRethrows() throws Exception {
    var failure = new PSDataServiceException("Error saving object: PSContentItem[...]");
    doThrow(failure).when(pageDao).save(page);

    var ex =
        assertThrows(
            PSDataServiceException.class, () -> service.changeTemplate(PAGE_ID, TEMPLATE_ID));

    assertSame(failure, ex);
    verify(itemWorkflowService).checkOut(PAGE_ID);
    verify(itemWorkflowService).checkIn(PAGE_ID);
  }

  @Test
  void checkoutFailure_wrappedAndNoSave() throws Exception {
    var failure = new IPSItemWorkflowService.PSItemWorkflowServiceException("checkout denied");
    doThrow(failure).when(itemWorkflowService).checkOut(PAGE_ID);

    var ex =
        assertThrows(
            PSDataServiceException.class, () -> service.changeTemplate(PAGE_ID, TEMPLATE_ID));

    assertSame(failure, ex.getCause());
    verify(pageDao, never()).save(page);
    verify(itemWorkflowService, never()).checkIn(PAGE_ID);
  }

  @Test
  void missingPage_throwsWithoutTouchingWorkflow() throws Exception {
    when(pageDao.find(PAGE_ID)).thenReturn(null);

    assertThrows(
        PSDataServiceException.class, () -> service.changeTemplate(PAGE_ID, TEMPLATE_ID));

    verify(pageDao, never()).save(page);
    verify(itemWorkflowService, never()).checkOut(PAGE_ID);
    verify(itemWorkflowService, never()).isCheckedOutToSomeoneElse(PAGE_ID);
  }
}
