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
package com.percussion.itemmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.dao.IPSAssetDao;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.cms.objectstore.IPSFieldValue;
import com.percussion.cms.objectstore.PSCoreItem;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.cms.objectstore.PSItemChild;
import com.percussion.cms.objectstore.PSItemChildEntry;
import com.percussion.cms.objectstore.PSItemField;
import com.percussion.design.objectstore.PSLocator;
import com.percussion.itemmanagement.data.PSItemChildRow;
import com.percussion.itemmanagement.data.PSItemChildTable;
import com.percussion.itemmanagement.data.PSItemEditorField;
import com.percussion.itemmanagement.data.PSItemEditorFields;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.service.IPSTemplateService;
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
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentWs;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.HashMap;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Repeatable complex-child tables on the item editor endpoints (#8202,
 * parent #4530): GET attaches stored rows, PUT persists add/edit/delete
 * without corrupting scalar fields, and child NUL cells map to HTTP 400.
 */
@Tag("UnitTest")
@ExtendWith(MockitoExtension.class)
class PSItemServiceEditorChildTablesTest {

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
  @Mock private PSCoreItem core;
  @Mock private PSItemChild child;
  @Mock private PSItemChildEntry entry;
  @Mock private PSItemField cellField;
  @Mock private IPSFieldValue cellValue;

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

  private void stubChildRead() throws Exception {
    when(core.getAllChildren()).thenReturn(List.of(child).iterator());
    when(child.getName()).thenReturn("speakers");
    when(child.getDisplayName()).thenReturn("Speakers");
    when(child.getAllEntries()).thenReturn(List.of(entry).iterator());
    when(entry.getChildRowId()).thenReturn(7);
    when(entry.getAllFields()).thenReturn(List.of(cellField).iterator());
    when(cellField.getName()).thenReturn("speaker_name");
    when(cellField.getValue()).thenReturn(cellValue);
    when(cellValue.getValueAsString()).thenReturn("Ada");
  }

  @Test
  void getEditorFieldsAttachesStoredChildTables() throws Exception {
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>(java.util.Map.of("displaytitle", "Home")));
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCheckoutUserName()).thenReturn("");
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.loadItems(anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean()))
        .thenReturn(List.of(core));
    stubChildRead();

    PSItemEditorFields out = service.getEditorFields("42");

    assertEquals(1, out.getChildTables().size());
    assertEquals("speakers", out.getChildTables().get(0).getName());
    assertEquals(7, out.getChildTables().get(0).getRows().get(0).getRowId());
    assertEquals(
        "Ada", out.getChildTables().get(0).getRows().get(0).getFields().get(0).getValue());
  }

  @Test
  void getEditorFieldsSurvivesChildLoadFailure() throws Exception {
    PSContentItem item = new PSContentItem();
    item.setId("42");
    item.setType("percPage");
    item.setName("Home");
    item.setFields(new HashMap<>(java.util.Map.of("displaytitle", "Home")));
    when(contentItemDao.find(anyString(), anyBoolean())).thenReturn(item);
    when(workflowHelper.getComponentSummary(anyString())).thenReturn(summary);
    when(summary.getCheckoutUserName()).thenReturn("");
    when(idMapper.getGuid(anyString())).thenReturn(guid);
    when(contentWs.loadItems(anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean()))
        .thenThrow(new RuntimeException("ws down"));

    PSItemEditorFields out = service.getEditorFields("42");

    assertTrue(
        out.getFields().stream().anyMatch(f -> "displaytitle".equals(f.getName())));
    assertTrue(out.getChildTables().isEmpty());
  }

  @Test
  void savePersistsChildRowsAndEchoesStoredTables() throws Exception {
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
    when(contentWs.loadItems(anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean()))
        .thenReturn(List.of(core));
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(List.<PSItemChildEntry>of().iterator());
    when(child.isSequenced()).thenReturn(false);
    PSItemChildEntry added = org.mockito.Mockito.mock(PSItemChildEntry.class);
    PSItemField addedField = org.mockito.Mockito.mock(PSItemField.class);
    when(child.createAndAddChildEntry()).thenReturn(added);
    when(added.getFieldByName("speaker_name")).thenReturn(addedField);

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("displaytitle", "Welcome")));
    req.setChildTables(
        List.of(
            new PSItemChildTable(
                "speakers",
                "Speakers",
                List.of(
                    new PSItemChildRow(
                        0, List.of(new PSItemEditorField("speaker_name", "Grace")))))));

    PSItemEditorFields saved = service.saveEditorFields("42", req);

    assertEquals("Welcome", item.getFields().get("displaytitle"));
    verify(added).setAction(PSItemChildEntry.CHILD_ACTION_INSERT);
    verify(contentWs).saveItems(anyList(), anyBoolean(), anyBoolean());
    verify(contentItemDao).save(item);
    // No stored rows re-read (empty core children) so the request echoes back.
    assertEquals(1, saved.getChildTables().size());
    assertEquals("speakers", saved.getChildTables().get(0).getName());
  }

  @Test
  void childCellEntryFailureMapsToBadRequest() throws Exception {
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
    when(contentWs.loadItems(anyList(), anyBoolean(), anyBoolean(), anyBoolean(), anyBoolean()))
        .thenReturn(List.of(core));
    when(core.getChildByName("speakers")).thenReturn(child);
    when(child.getAllEntries()).thenReturn(List.<PSItemChildEntry>of().iterator());
    PSItemChildEntry added = org.mockito.Mockito.mock(PSItemChildEntry.class);
    PSItemField addedField = org.mockito.Mockito.mock(PSItemField.class);
    when(child.createAndAddChildEntry()).thenReturn(added);
    when(added.getFieldByName("note")).thenReturn(addedField);
    when(addedField.createFieldValue(anyString()))
        .thenThrow(new IllegalArgumentException("bad value"));

    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(2);
    req.setFields(List.of(new PSItemEditorField("displaytitle", "Home")));
    req.setChildTables(
        List.of(
            new PSItemChildTable(
                "speakers",
                null,
                List.of(new PSItemChildRow(0, List.of(new PSItemEditorField("note", "x")))))));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));

    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    // The scalar save already committed; only the child write is refused.
    verify(contentItemDao).save(item);
    verify(contentWs, never()).saveItems(anyList(), anyBoolean(), anyBoolean());
  }

  @Test
  void childNulCellMapsToBadRequestAndDoesNotSave() throws Exception {
    PSItemEditorFields req = new PSItemEditorFields();
    req.setRevision(0);
    req.setFields(List.of(new PSItemEditorField("displaytitle", "Home")));
    req.setChildTables(
        List.of(
            new PSItemChildTable(
                "speakers",
                null,
                List.of(
                    new PSItemChildRow(
                        0, List.of(new PSItemEditorField("speaker_name", "a\0b")))))));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> service.saveEditorFields("42", req));

    assertEquals(Response.Status.BAD_REQUEST.getStatusCode(), ex.getResponse().getStatus());
    assertTrue(ex.getMessage().contains("speakers"));
    verify(contentItemDao, never()).save(any());
  }
}
