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
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.service.IPSItemService.PSItemServiceException;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.service.IPSTemplateService;
import com.percussion.pathmanagement.data.PSPathItem;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.services.linkmanagement.IPSManagedLinkDao;
import com.percussion.services.notification.IPSNotificationService;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.system.IPSSystemService;
import com.percussion.services.useritems.IPSUserItemsDao;
import com.percussion.share.dao.IPSContentItemDao;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import org.mockito.Mockito;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Advisory per-field server validation (#7960, parent #4532):
 * {@code POST fields/validate/{id}} runs the save-time guards for one field
 * without persisting anything.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSItemServiceValidateEditorFieldTest {

  @Mock private IPSIdMapper idMapper;
  @Mock private IPSSystemService systemService;
  @Mock private IPSWorkflowHelper workflowHelper;
  @Mock private IPSContentWs contentWs;
  @Mock private IPSWidgetAssetRelationshipService waRelService;
  @Mock private IPSItemWorkflowService itemWfService;
  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSContentItemDao contentItemDao;
  @Mock private IPSAssetDao assetDao;
  @Mock private IPSTemplateService templateService;
  @Mock private IPSUserItemsDao userItemDao;
  @Mock private IPSNotificationService notificationService;
  @Mock private IPSPublisherService pubService;
  @Mock private IPSManagedLinkDao linkService;
  @Mock private IPSCmsObjectMgr cmsObjectMgr;

  private PSItemService service;

  @BeforeEach
  void setUp() throws Exception {
    service =
        new PSItemService(
            idMapper,
            systemService,
            workflowHelper,
            contentWs,
            waRelService,
            itemWfService,
            folderHelper,
            contentItemDao,
            assetDao,
            templateService,
            userItemDao,
            notificationService,
            pubService,
            linkService);
    service.setCmsObjectMgr(cmsObjectMgr);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    Mockito.lenient()
        .when(contentItemDao.find(anyString(), anyBoolean()))
        .thenReturn(item);
  }

  @Test
  void inRangeIntegerValidatesWithoutSaving() throws Exception {
    PSItemEditorField qty = new PSItemEditorField("qty", "7");
    qty.setDataType("integer");
    qty.setMinimum("0");
    qty.setMaximum("10");

    PSItemEditorField validated = service.validateEditorField("42", qty);

    assertEquals("7", validated.getValue());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void blankValueValidatesSoOptionalClearsNeverRaise() throws Exception {
    PSItemEditorField cleared = new PSItemEditorField("displaytitle", "  ");

    PSItemEditorField validated = service.validateEditorField("42", cleared);

    assertEquals("  ", validated.getValue());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void embeddedNulMapsToBadRequest() throws Exception {
    PSItemEditorField description =
        new PSItemEditorField("description", "line\u0000two");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> service.validateEditorField("42", description));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void nonNumericValueMapsToBadRequest() throws Exception {
    PSItemEditorField qty = new PSItemEditorField("qty", "abc");
    qty.setDataType("integer");
    qty.setMinimum("0");
    qty.setMaximum("10");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> service.validateEditorField("42", qty));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void invalidLinkSyntaxMapsToBadRequest() throws Exception {
    PSItemEditorField page = new PSItemEditorField("page", "javascript:alert(1)");
    page.setDataType("link");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> service.validateEditorField("42", page));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
    verify(folderHelper, never()).findItem(anyString());
    verify(folderHelper, never()).findItemById(anyString());
  }

  @Test
  void missingLinkTargetMapsToNotFound() throws Exception {
    when(folderHelper.findItemById("999")).thenThrow(new PSNotFoundException("missing"));
    PSItemEditorField page = new PSItemEditorField("page", "999");
    page.setDataType("link");

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> service.validateEditorField("42", page));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void existingLinkIdValidatesAndNormalizes() throws Exception {
    when(folderHelper.findItemById("594")).thenReturn(Mockito.mock(PSPathItem.class));
    PSItemEditorField page = new PSItemEditorField("page", "  594  ");
    page.setDataType("link");

    PSItemEditorField validated = service.validateEditorField("42", page);

    assertEquals("594", validated.getValue());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void missingItemThrowsAndNeverValidates() throws Exception {
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(null);

    assertThrows(
        PSItemServiceException.class,
        () -> service.validateEditorField("42", new PSItemEditorField("qty", "7")));
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void nullFieldThrowsAndNeverValidates() throws Exception {
    assertThrows(PSItemServiceException.class, () -> service.validateEditorField("42", null));
    verify(contentItemDao, never()).save(any());
  }
}
