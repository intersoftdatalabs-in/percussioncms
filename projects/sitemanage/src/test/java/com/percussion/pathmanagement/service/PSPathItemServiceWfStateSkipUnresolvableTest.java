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
package com.percussion.pathmanagement.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.itemmanagement.service.IPSItemWorkflowService;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.service.IPSPageService;
import com.percussion.pathmanagement.data.PSItemByWfStateRequest;
import com.percussion.pathmanagement.service.impl.PSPathItemService;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.share.dao.IPSFolderHelper;
import com.percussion.share.data.PSItemProperties;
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
 * Regression for #8002: one stale or unloadable page under the requested path
 * must not fail the whole {@code item/wfState} request (HTTP 500) that backs
 * the Home Pages By Status gadget. Unresolvable rows are skipped; the
 * remaining items are still returned.
 */
@ExtendWith(MockitoExtension.class)
class PSPathItemServiceWfStateSkipUnresolvableTest {

  @Mock private IPSFolderHelper folderHelper;
  @Mock private IPSItemWorkflowService itemWorkflowService;
  @Mock private IPSContentMgr contentMgr;
  @Mock private IPSPageService pageService;
  @Mock private Query query;
  @Mock private QueryResult queryResult;
  @Mock private RowIterator rowIter;

  private PSPathItemService service;

  @BeforeEach
  void setUp() {
    service =
        new PSPathItemService(
            folderHelper,
            null,
            itemWorkflowService,
            null,
            null,
            contentMgr,
            null,
            pageService,
            null,
            null) {
          @Override
          protected String getFullFolderPath(String path) {
            return path;
          }

          @Override
          protected String getFolderRoot() {
            return "/";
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
        };
  }

  @Test
  void unresolvablePageIsSkippedAndOthersReturned() throws Exception {
    when(itemWorkflowService.getWorkflowId("Default Workflow")).thenReturn(5);
    when(itemWorkflowService.getStateId("Default Workflow", "")).thenReturn(-1);
    when(contentMgr.createQuery(anyString(), anyString())).thenReturn(query);
    when(contentMgr.executeQuery(any(Query.class), anyInt(), anyMap(), any()))
        .thenReturn(queryResult);
    when(queryResult.getRows()).thenReturn(rowIter);

    var goodHome = row("Home", "//Sites/Demo/Home");
    var stale = row("Stale", "//Sites/Demo/Stale");
    var goodAbout = row("About", "//Sites/Demo/About");
    when(rowIter.hasNext()).thenReturn(true, true, true, false);
    when(rowIter.nextRow()).thenReturn(goodHome, stale, goodAbout);

    // mkd-code-review[paths.hardcoded_sep]: adjudicated FP (issue #8002) — "/"
    // joins the CMS logical finder path, mirroring PSFolderPathUtils.concatPath,
    // not an OS filesystem path.
    when(folderHelper.concatPath(anyString(), anyString()))
        .thenAnswer(inv -> inv.getArgument(0) + "/" + inv.getArgument(1));
    when(folderHelper.findItemProperties(anyString()))
        .thenAnswer(
            inv -> {
              var props = new PSItemProperties();
              String arg = inv.getArgument(0);
              props.setName(arg);
              props.setPath(arg);
              props.setSummary("summary");
              return props;
            });

    var homePage = new PSPage();
    homePage.setSummary("home summary");
    var aboutPage = new PSPage();
    aboutPage.setSummary("about summary");
    when(pageService.findPageByPath("//Sites/Demo/Home/Home")).thenReturn(homePage);
    when(pageService.findPageByPath("//Sites/Demo/Stale/Stale"))
        .thenThrow(new RuntimeException("stale JCR row"));
    when(pageService.findPageByPath("//Sites/Demo/About/About")).thenReturn(aboutPage);

    var request = new PSItemByWfStateRequest();
    request.setPath("//Sites/Demo");
    request.setWorkflow("Default Workflow");
    request.setState("");

    List<PSItemProperties> items = service.findItemProperties(request);

    assertEquals(2, items.size(), "stale row must be skipped, others returned");
    assertTrue(
        items.stream().anyMatch(i -> "home summary".equals(i.getSummary())));
    assertTrue(
        items.stream().anyMatch(i -> "about summary".equals(i.getSummary())));
  }

  private static Row row(String title, String path) throws Exception {
    var row = mock(Row.class);
    var titleValue = mock(Value.class);
    when(titleValue.getString()).thenReturn(title);
    var pathValue = mock(Value.class);
    when(pathValue.getString()).thenReturn(path);
    when(row.getValue("rx:sys_title")).thenReturn(titleValue);
    when(row.getValue("jcr:path")).thenReturn(pathValue);
    return row;
  }
}
