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
package com.percussion.pathmanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.assetmanagement.service.IPSAssetService;
import com.percussion.assetmanagement.service.IPSWidgetAssetRelationshipService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.itemmanagement.service.IPSItemWorkflowService.PSItemWorkflowServiceException;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pathmanagement.data.PSItemByWfStateRequest;
import com.percussion.pathmanagement.service.IPSPathService.PSPathServiceException;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.workflow.IPSWorkflowService;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.dao.PSFolderPathUtils;
import com.percussion.share.data.PSItemProperties;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.ui.service.IPSListViewHelper;
import com.percussion.user.service.IPSUserService;
import java.util.List;
import javax.jcr.Value;
import javax.jcr.query.Query;
import javax.jcr.query.QueryResult;
import javax.jcr.query.Row;
import javax.jcr.query.RowIterator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * Covers the Pages By Status summary query
 * {@link PSPathItemService#findItemProperties(PSItemByWfStateRequest)}.
 *
 * <p>GH-8002: a single stale or inaccessible row under the queried path must not fail the whole
 * summary with HTTP 500 — such rows are skipped while resolvable rows are returned.
 */
@ExtendWith(MockitoExtension.class)
class PSPathItemServiceWfStateTest {

  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSIdMapper idMapper;
  @Mock private IPSItemWorkflowService itemWorkflowService;
  @Mock private IPSAssetService assetService;
  @Mock private IPSWidgetAssetRelationshipService widgetAssetRelationshipService;
  @Mock private IPSContentMgr contentMgr;
  @Mock private IPSWorkflowService workflowService;
  @Mock private IPSPageService pageService;
  @Mock private IPSListViewHelper listViewHelper;
  @Mock private IPSUserService userService;

  private PSPathItemService service;

  /** Minimal concrete subclass exposing the abstract path hooks. */
  private static class TestPathItemService extends PSPathItemService {
    TestPathItemService(
        IPSFolderHelper folderHelper,
        IPSIdMapper idMapper,
        IPSItemWorkflowService itemWorkflowService,
        IPSAssetService assetService,
        IPSWidgetAssetRelationshipService widgetAssetRelationshipService,
        IPSContentMgr contentMgr,
        IPSWorkflowService workflowService,
        IPSPageService pageService,
        IPSListViewHelper listViewHelper,
        IPSUserService userService) {
      super(
          folderHelper,
          idMapper,
          itemWorkflowService,
          assetService,
          widgetAssetRelationshipService,
          contentMgr,
          workflowService,
          pageService,
          listViewHelper,
          userService);
    }

    @Override
    protected String getFullFolderPath(String path) {
      return "//Sites/Demo";
    }

    @Override
    protected String getFolderRoot() {
      return "//Sites";
    }

    @Override
    protected String getInUsePagesResult() {
      return "";
    }

    @Override
    protected String getNotAuthorizedResult() {
      return "";
    }

    @Override
    protected String getInUseTemplatesResult() {
      return "";
    }
  }

  @BeforeEach
  void setUp() {
    service =
        new TestPathItemService(
            folderHelper,
            idMapper,
            itemWorkflowService,
            assetService,
            widgetAssetRelationshipService,
            contentMgr,
            workflowService,
            pageService,
            listViewHelper,
            userService);
  }

  private static Row row(String title, String path) throws Exception {
    Value titleValue = mock(Value.class);
    when(titleValue.getString()).thenReturn(title);
    Value pathValue = mock(Value.class);
    when(pathValue.getString()).thenReturn(path);
    Row row = mock(Row.class);
    when(row.getValue("rx:sys_title")).thenReturn(titleValue);
    when(row.getValue("jcr:path")).thenReturn(pathValue);
    return row;
  }

  private void stubQuery(Row... rows) throws Exception {
    Query query = mock(Query.class);
    when(contentMgr.createQuery(anyString(), eq(Query.SQL))).thenReturn(query);
    QueryResult result = mock(QueryResult.class);
    when(contentMgr.executeQuery(eq(query), anyInt(), anyMap(), isNull())).thenReturn(result);
    RowIterator iter = mock(RowIterator.class);
    when(result.getRows()).thenReturn(iter);
    var hasNext = new boolean[rows.length + 1];
    for (int i = 0; i < rows.length; i++) {
      hasNext[i] = true;
    }
    hasNext[rows.length] = false;
    var cursor = new int[] {0};
    when(iter.hasNext())
        .thenAnswer(inv -> hasNext[cursor[0]]);
    when(iter.nextRow())
        .thenAnswer(
            inv -> {
              Row r = rows[cursor[0]];
              cursor[0]++;
              return r;
            });
    when(itemWorkflowService.getWorkflowId("Default Workflow")).thenReturn(5);
    when(itemWorkflowService.getStateId("Default Workflow", "")).thenReturn(-1);
    when(folderHelper.concatPath(anyString(), anyString()))
        .thenAnswer(
            inv ->
                PSFolderPathUtils.concatPath(
                    inv.getArgument(0, String.class), inv.getArgument(1, String.class)));
  }

  private static PSItemByWfStateRequest request() {
    var req = new PSItemByWfStateRequest();
    req.setPath("/Sites/Demo");
    req.setWorkflow("Default Workflow");
    req.setState("");
    return req;
  }

  @Test
  void skipsUnresolvableRowsButKeepsGoodOnes() throws Exception {
    stubQuery(
        row("Home", "//Sites/Demo"),
        row("Stale", "//Sites/Demo"),
        row("Gone", "//Sites/Demo"));

    var homeProps = new PSItemProperties();
    homeProps.setName("Home");
    var otherProps = new PSItemProperties();
    otherProps.setName("Other");
    when(folderHelper.findItemProperties("//Sites/Demo/Home")).thenReturn(homeProps);
    when(folderHelper.findItemProperties("//Sites/Demo/Stale"))
        .thenThrow(new Exception("stale row"));
    when(folderHelper.findItemProperties("//Sites/Demo/Gone")).thenReturn(otherProps);

    var homePage = new PSPage();
    homePage.setSummary("home summary");
    when(pageService.findPageByPath("//Sites/Demo/Home")).thenReturn(homePage);
    when(pageService.findPageByPath("//Sites/Demo/Gone")).thenReturn(null);

    List<PSItemProperties> props = service.findItemProperties(request());

    assertEquals(1, props.size());
    assertEquals("Home", props.get(0).getName());
    assertEquals("home summary", props.get(0).getSummary());
    assertTrue(props.get(0).getPath().contains("Demo"));
  }

  @Test
  void unknownWorkflowStillFails() throws Exception {
    when(itemWorkflowService.getWorkflowId("Nope"))
        .thenThrow(new PSItemWorkflowServiceException("Invalid workflow: Nope"));
    var req = new PSItemByWfStateRequest();
    req.setPath("/Sites/Demo");
    req.setWorkflow("Nope");
    req.setState("");
    assertThrows(PSPathServiceException.class, () -> service.findItemProperties(req));
  }

  @Test
  void queryFailureStillFails() throws Exception {
    when(itemWorkflowService.getWorkflowId("Default Workflow")).thenReturn(5);
    when(itemWorkflowService.getStateId("Default Workflow", "")).thenReturn(-1);
    when(contentMgr.createQuery(anyString(), eq(Query.SQL)))
        .thenThrow(new RuntimeException("jcr down"));
    assertThrows(
        PSPathServiceException.class,
        () -> service.findItemProperties(request()),
        "a broken query is systemic and must still surface, not silently empty");
  }
}
