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

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.data.PSConversionException;
import com.percussion.design.objectstore.PSDisplayError;
import com.percussion.design.objectstore.PSFieldValidationException;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.error.PSEvaluationException;
import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.data.PSItemEditorFields;
import com.percussion.itemmanagement.service.IPSItemService;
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
import com.percussion.share.dao.IPSGenericDao;
import com.percussion.share.dao.impl.PSLegacyExceptionUtils;
import com.percussion.share.dao.impl.PSContentItem;
import com.percussion.share.dao.impl.PSLegacyExceptionUtils;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.utils.exceptions.PSORMException;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.PSErrorException;
import com.percussion.webservices.PSErrorResultsException;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.Mockito;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * EditorHost field save (#4645): PUT maps a stale revision to HTTP 409 and does not write.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSItemServiceSaveEditorFieldsTest {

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
  @Mock private PSComponentSummary summary;
  @Mock private IPSGuid guid;

  private PSItemService service;

  @BeforeEach
  void setUp() {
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
  }

  @Test
  void staleRevisionMapsToConflictAndDoesNotSave() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 3));
    when(summary.getCheckoutUserName()).thenReturn("");

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(1);
    req.setFields(List.of(new PSItemEditorField("displaytitle", "Nope")));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void embeddedNulInLongTextMapsToBadRequestAndDoesNotSave() throws Exception {
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(new PSItemEditorField("description", "line\u0000two")));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
    verify(contentWs, never()).prepareForEdit(any(IPSGuid.class));
  }

  @Test
  void nonNumericValueMapsToBadRequestAndDoesNotSave() throws Exception {
    PSItemEditorField qty = new PSItemEditorField("qty", "abc");
    qty.setDataType("integer");
    qty.setMinimum("0");
    qty.setMaximum("10");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(qty));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
    verify(contentWs, never()).prepareForEdit(any(IPSGuid.class));
  }

  @Test
  void outOfRangeNumberMapsToBadRequestAndDoesNotSave() throws Exception {
    PSItemEditorField qty = new PSItemEditorField("qty", "11");
    qty.setDataType("number");
    qty.setMinimum("0");
    qty.setMaximum("10");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(qty));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void matchingRevisionSavesAndReturnsLiveRevision() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("displaytitle", "Welcome")));

    PSItemEditorFields saved = service.saveEditorFields("42", req);
    assertEquals(2, saved.getRevision());
    assertEquals("Welcome", item.getFields().get("displaytitle"));
    verify(contentItemDao).save(item);
  }

  @Test
  void inRangeIntegerSavesTheSubmittedValue() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorField qty = new PSItemEditorField("qty", "7");
    qty.setDataType("integer");
    qty.setMinimum("0");
    qty.setMaximum("10");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(qty));

    service.saveEditorFields("42", req);
    assertEquals("7", item.getFields().get("qty"));
  }

  @Test
  void invalidYesNoMapsToBadRequestAndDoesNotSave() throws Exception {
    PSItemEditorField flag = new PSItemEditorField("no_propagate", "maybe");
    flag.setDataType("boolean");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(flag));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
    verify(contentWs, never()).prepareForEdit(any(IPSGuid.class));
  }

  @Test
  void yesNoSavesCanonicalValueAndLeavesSiblingText() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    Map<String, Object> fields = new HashMap<>();
    fields.put("no_propagate", "yes");
    fields.put("summary", "Hello");
    item.setFields(fields);
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorField flag = new PSItemEditorField("no_propagate", "No");
    flag.setDataType("boolean");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(flag));

    PSItemEditorFields saved = service.saveEditorFields("42", req);
    assertEquals("no", item.getFields().get("no_propagate"));
    assertEquals("Hello", item.getFields().get("summary"));
    assertEquals("no", saved.getFields().stream()
        .filter(f -> "no_propagate".equals(f.getName()))
        .findFirst()
        .orElseThrow()
        .getValue());
    verify(contentItemDao).save(item);
  }

  @Test
  void invalidLinkSyntaxMapsToBadRequestAndDoesNotSave() throws Exception {
    PSItemEditorField page = new PSItemEditorField("page", "javascript:alert(1)");
    page.setDataType("link");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(page));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
    verify(folderHelper, never()).findItem(anyString());
    verify(folderHelper, never()).findItemById(anyString());
    verify(linkService, never()).createLink(anyInt(), anyInt(), anyInt(), any());
  }

  @Test
  void missingLinkTargetMapsToNotFoundAndDoesNotSave() throws Exception {
    when(folderHelper.findItemById("999")).thenThrow(new PSNotFoundException("missing"));
    PSItemEditorField page = new PSItemEditorField("page", "999");
    page.setDataType("link");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(page));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
    verify(waRelService, never()).updateLocalRelationshipAsset(anyString());
  }

  @Test
  void forbiddenLinkTargetMapsToForbiddenAndDoesNotSave() throws Exception {
    PSValidationException denied = Mockito.mock(PSValidationException.class);
    when(folderHelper.findItem("//Sites/Hidden/index")).thenThrow(denied);
    PSItemEditorField page = new PSItemEditorField("page", "//Sites/Hidden/index");
    page.setDataType("link");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(page));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.FORBIDDEN.getStatusCode(), ex.getResponse().getStatus());
    verify(contentItemDao, never()).save(any());
  }

  @Test
  void clearedLinkSavesEmptyAndDoesNotLookUpATarget() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorField page = new PSItemEditorField("page", "  ");
    page.setDataType("link");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(page));

    service.saveEditorFields("42", req);
    assertEquals("", item.getFields().get("page"));
    verify(folderHelper, never()).findItem(anyString());
    verify(folderHelper, never()).findItemById(anyString());
    verify(contentItemDao).save(item);
  }

  @Test
  void existingLinkIdSavesWithoutCreatingARelationship() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    when(folderHelper.findItemById("594")).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorField page = new PSItemEditorField("page", "594");
    page.setDataType("link");
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(page));

    WebApplicationException missing =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.NOT_FOUND.getStatusCode(), missing.getResponse().getStatus());

    when(folderHelper.findItemById("594")).thenReturn(Mockito.mock(PSPathItem.class));
    service.saveEditorFields("42", req);
    assertEquals("594", item.getFields().get("page"));
    verify(linkService, never()).createLink(anyInt(), anyInt(), anyInt(), any());
    verify(contentItemDao).save(item);
  }

  @Test
  void currentRevisionReadsLocator() {
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(7, 4));
    assertEquals(4, PSItemService.currentRevision(summary));
    assertEquals(0, PSItemService.currentRevision(null));
  }

  @Test
  void blankCommunityClearsContentStatusAndReturnsEmptyOption() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(summary.getCommunityId()).thenReturn(10);
    when(summary.getContentId()).thenReturn(42);
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    HashMap<String, Object> fields = new HashMap<>();
    fields.put("sys_communityid", "10");
    item.setFields(fields);
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("sys_communityid", "")));

    PSItemEditorFields saved = service.saveEditorFields("42", req);
    assertEquals("", item.getFields().get("sys_communityid"));
    assertEquals(
        "",
        saved.getFields().stream()
            .filter(field -> "sys_communityid".equals(field.getName()))
            .findFirst()
            .orElseThrow()
            .getValue());
    verify(summary).setCommunityId(0);
    InOrder order = inOrder(cmsObjectMgr, contentItemDao);
    order.verify(cmsObjectMgr).saveComponentSummaries(anyList());
    order.verify(cmsObjectMgr).evictComponentSummaries(List.of(42));
    order.verify(contentItemDao).save(item);
  }

  @Test
  void selectedCommunityDoesNotClearContentStatus() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(summary.getCommunityId()).thenReturn(10);
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("sys_communityid", "20")));

    PSItemEditorFields saved = service.saveEditorFields("42", req);
    assertEquals("20", item.getFields().get("sys_communityid"));
    assertEquals(
        "20",
        saved.getFields().stream()
            .filter(field -> "sys_communityid".equals(field.getName()))
            .findFirst()
            .orElseThrow()
            .getValue());
    verify(cmsObjectMgr, never()).saveComponentSummaries(anyList());
    verify(summary, never()).setCommunityId(anyInt());
  }

  @Test
  void communityClearOrmFailureIsConflict() throws Exception {
    PSComponentSummary stored =
        new PSComponentSummary(42, 2, 2, 2, PSComponentSummary.TYPE_ITEM, "Home", 1L, -1);
    stored.setCommunityId(10);
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(stored);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    HashMap<String, Object> fields = new HashMap<>();
    fields.put("sys_communityid", "10");
    item.setFields(fields);
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    doAnswer(
            invocation -> {
              List<?> rows = invocation.getArgument(0);
              assertEquals(1, rows.size());
              assertEquals(0, ((PSComponentSummary) rows.get(0)).getCommunityId());
              throw new PSORMException("locked");
            })
        .when(cmsObjectMgr)
        .saveComponentSummaries(anyList());

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("sys_communityid", "")));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), ex.getResponse().getStatus());
    assertEquals("10", item.getFields().get("sys_communityid"));
    assertEquals(10, stored.getCommunityId());
    verify(contentItemDao, never()).save(any());
    verify(cmsObjectMgr, never()).evictComponentSummaries(anyList());
  }

  @Test
  void unassignedCommunityReloadsAsEmptyOption() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCommunityId()).thenReturn(0);
    when(summary.getCheckoutUserName()).thenReturn("");
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);

    PSItemEditorFields loaded = service.getEditorFields("42");
    assertEquals(
        "",
        loaded.getFields().stream()
            .filter(field -> "sys_communityid".equals(field.getName()))
            .findFirst()
            .orElseThrow()
            .getValue());
  }

  /**
   * Field-rule rejection (#7604): a buried {@code PSFieldValidationException} (contentWs
   * multi-error result, DAO-decorated, DAO-wrapped) maps to HTTP 400 naming the failing field,
   * the rule message, and the submitted value — not an empty 500.
   */
  @Test
  void fieldRuleFailureMapsToBadRequestNamingFieldAndValue() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    when(contentItemDao.save(any()))
        .thenThrow(
            new IPSGenericDao.SaveException(
                "Error saving object", fieldRuleSaveFailure(guid)));

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("sys_title", "lower case title")));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    String body = String.valueOf(ex.getResponse().getEntity());
    assertTrue(body.contains("sys_title"), "rejection must name the submit name: " + body);
    assertTrue(body.contains("Title"), "rejection must name the display name: " + body);
    assertTrue(
        body.contains("Value must be upper case"), "rejection must carry the rule message: " + body);
    assertTrue(
        body.contains("lower case title"), "rejection must echo the submitted value: " + body);
  }

  /**
   * Rule-evaluation failure (#7624): a bare {@code ext:} registration passes zero parameters to a
   * one-parameter UDF, so the rule throws instead of returning {@code false} and no {@code
   * PSFieldValidationException} is ever built. The legacy evaluator wraps the {@code
   * PSEvaluationException} in a {@code RuntimeException} that aborts validation before the
   * collector runs; the save must still be rejected with HTTP 400 naming the submitted field
   * and the evaluation detail — not an empty 500.
   */
  @Test
  void ruleEvaluationFailureMapsToBadRequestNamingFieldAndDetail() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    // Faithful production shape: PSSimpleJavaUdf_toUpperCase/processUdf throws
    // PSConversionException (arity mismatch) -> PSRuleEvaluator wraps it in
    // PSEvaluationException -> PSFieldValidationRulesEvaluator.isValid wraps that in a
    // RuntimeException -> contentWs multi-error result -> DAO decoration.
    PSEvaluationException evaluation =
        new PSEvaluationException(
            0,
            new Object[] {
              "expect 1 parameter, 0 parameters were specified.",
              "PSSimpleJavaUdf_toUpperCase/processUdf"
            });
    RuntimeException evaluatorWrap =
        new RuntimeException(evaluation.getLocalizedMessage(), evaluation);
    PSErrorResultsException results = new PSErrorResultsException();
    results.addError(guid, new PSErrorException("Failed to save item", evaluatorWrap));
    when(contentItemDao.save(any()))
        .thenThrow(
            new IPSGenericDao.SaveException(
                "Error saving object", PSLegacyExceptionUtils.convertException(results)));

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("sys_title", "JourneyDTitle")));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    String body = String.valueOf(ex.getResponse().getEntity());
    assertTrue(body.contains("sys_title"), "rejection must name the submitted field: " + body);
    assertTrue(
        body.contains("expect 1 parameter"),
        "rejection must carry the evaluation detail: " + body);
  }

  /**
   * A raw {@code PSConversionException} in the save-failure chain (UDF arity/type failure that
   * never passed through the rule evaluator, e.g. a field-translation exit) maps the same way.
   */
  @Test
  void ruleConversionFailureMapsToBadRequestNamingField() throws Exception {
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    PSConversionException conversion =
        new PSConversionException(
            0,
            new Object[] {
              "expect 1 parameter, 0 parameters were specified.",
              "PSSimpleJavaUdf_toUpperCase/processUdf"
            });
    when(contentItemDao.save(any()))
        .thenThrow(new IPSGenericDao.SaveException("Error saving object", conversion));

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("sys_title", "JourneyDTitle")));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    String body = String.valueOf(ex.getResponse().getEntity());
    assertTrue(body.contains("sys_title"), "rejection must name the submitted field: " + body);
  }

  /** Non-rule save failures keep the existing internal-error surface. */
  @Test
  void nonRuleSaveFailureKeepsItemServiceException() throws Exception {    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCurrentLocator()).thenReturn(new PSLocator(42, 2));
    when(summary.getCheckoutUserName()).thenReturn("admin");
    when(workflowHelper.isCheckedOutToCurrentUser(anyString())).thenReturn(true);
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.prepareForEdit(guid)).thenReturn(null);
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>());
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    when(contentItemDao.save(any()))
        .thenThrow(
            new IPSGenericDao.SaveException(
                "Error saving object", new RuntimeException("database unavailable")));

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("displaytitle", "Welcome")));

    IPSItemService.PSItemServiceException ex =
        assertThrows(
            IPSItemService.PSItemServiceException.class,
            () -> service.saveEditorFields("42", req));
    assertEquals("Could not save item fields.", ex.getMessage());
  }

  /**
   * Extracted save guards (#7616): each guard rejects its own input without touching workflow
   * state or the DAO, and passes valid input through untouched.
   */
  @Test
  void saveGuardsRejectBadInputAndPassValidInput() {
    IPSItemService.PSItemServiceException missing =
        assertThrows(
            IPSItemService.PSItemServiceException.class, () -> PSItemService.requireSavePayload(null));
    assertEquals("Field payload is required.", missing.getMessage());
    assertDoesNotThrow(() -> PSItemService.requireSavePayload(new PSItemEditorFields()));

    PSItemEditorFields stale = new PSItemEditorFields();
    stale.setRevision(1);
    WebApplicationException conflict =
        assertThrows(WebApplicationException.class, () -> PSItemService.rejectStaleRevision(stale, 3));
    assertEquals(Response.Status.CONFLICT.getStatusCode(), conflict.getResponse().getStatus());
    PSItemEditorFields fresh = new PSItemEditorFields();
    fresh.setRevision(3);
    assertDoesNotThrow(() -> PSItemService.rejectStaleRevision(fresh, 3));
    PSItemEditorFields unchecked = new PSItemEditorFields();
    unchecked.setRevision(0);
    assertDoesNotThrow(() -> PSItemService.rejectStaleRevision(unchecked, 3));
    assertDoesNotThrow(() -> PSItemService.rejectStaleRevision(fresh, 0));

    PSItemEditorFields nul = new PSItemEditorFields();
    nul.setFields(List.of(new PSItemEditorField("description", "line\u0000two")));
    WebApplicationException badNul =
        assertThrows(WebApplicationException.class, () -> PSItemService.rejectInvalidFieldValues(nul));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), badNul.getResponse().getStatus());

    PSItemEditorField qty = new PSItemEditorField("qty", "abc");
    qty.setDataType("integer");
    qty.setMinimum("0");
    qty.setMaximum("10");
    PSItemEditorFields badNumber = new PSItemEditorFields();
    badNumber.setFields(List.of(qty));
    WebApplicationException badNumeric =
        assertThrows(
            WebApplicationException.class, () -> PSItemService.rejectInvalidFieldValues(badNumber));
    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), badNumeric.getResponse().getStatus());

    PSItemEditorFields ok = new PSItemEditorFields();
    ok.setFields(List.of(new PSItemEditorField("displaytitle", "Welcome")));
    assertDoesNotThrow(() -> PSItemService.rejectInvalidFieldValues(ok));
  }

  /**
   * Reproduces the production failure chain for a field-rule save rejection: the legacy save
   * throws {@code PSFieldValidationException}, contentWs wraps it in a {@code PSErrorException}
   * inside a {@code PSErrorResultsException}, and the DAO decorates that via {@code
   * PSLegacyExceptionUtils} exactly as {@code PSContentItemDao.save} does.
   */
  private static Exception fieldRuleSaveFailure(IPSGuid itemId) throws Exception {
    PSDisplayError displayError =
        new PSDisplayError(
            "<DisplayError errorCount=\"1\">"
                + "<GenericMessage>Item validation failed</GenericMessage>"
                + "<Details><FieldError submitName=\"sys_title\" displayName=\"Title\">"
                + "Value must be upper case"
                + "</FieldError></Details></DisplayError>");
    PSFieldValidationException validation =
        new PSFieldValidationException(0, new Object[0], displayError, "");
    PSErrorResultsException results = new PSErrorResultsException();
    results.addError(itemId, new PSErrorException("Failed to save item", validation));
    return PSLegacyExceptionUtils.convertException(results);
  }
}
