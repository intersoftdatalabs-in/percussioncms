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
package com.percussion.pagemanagement.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.itemmanagement.service.IPSWorkflowHelper;
import com.percussion.pagemanagement.dao.IPSPageDao;
import com.percussion.pagemanagement.dao.IPSPageDaoHelper;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionCode;
import com.percussion.pagemanagement.data.PSRegionRenameUtils;
import com.percussion.pagemanagement.data.PSRegionWidgets;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.theme.service.IPSThemeService;
import com.percussion.utils.guid.IPSGuid;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Legacy assembly-template region rename migration (issue #9625, residual of #9582): saving a
 * legacy assembly template whose markup renames a region migrates page-owned region branches keyed
 * by the old id, preflights every affected page before writing anything, and restores
 * already-migrated pages when a page save fails or the enclosing save transaction rolls back.
 */
@Tag("UnitTest")
class PSAssemblyTemplateRegionRenameHookTest {

  private IPSPageDao pageDao;
  private IPSPageDaoHelper pageDaoHelper;
  private IPSWorkflowHelper workflowHelper;
  private IPSThemeService themeService;
  private IPSTemplateDao templateDao;
  private PSAssemblyTemplateRegionRenameHook hook;
  private IPSGuid templateGuid;
  private String templateId;

  @BeforeEach
  void setUp() {
    pageDao = mock(IPSPageDao.class);
    pageDaoHelper = mock(IPSPageDaoHelper.class);
    workflowHelper = mock(IPSWorkflowHelper.class);
    themeService = mock(IPSThemeService.class);
    templateDao = mock(IPSTemplateDao.class);
    var idMapper = mock(IPSIdMapper.class);
    templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, 101L);
    templateId = templateGuid.toString();
    when(idMapper.getString(any(IPSGuid.class)))
        .thenAnswer(invocation -> invocation.getArgument(0).toString());
    stubPageIds(idMapper, 42, "page-42");
    stubPageIds(idMapper, 43, "page-43");
    hook =
        new PSAssemblyTemplateRegionRenameHook(
            pageDao,
            pageDaoHelper,
            workflowHelper,
            idMapper,
            themeService,
            templateDao,
            mock(IPSAssemblyService.class));
  }

  private static void stubPageIds(IPSIdMapper idMapper, int contentId, String pageId) {
    var guid = mock(IPSGuid.class);
    when(idMapper.getGuidFromContentId(contentId)).thenReturn(guid);
    when(idMapper.getString(guid)).thenReturn(pageId);
  }

  /** Legacy assembly template markup with a container region holding content and sidebar. */
  private static String templateMarkup(String contentId) {
    return "<div id=\"container\" class=\"perc-region perc-vertical\">"
        + "<div id=\""
        + contentId
        + "\" class=\"perc-region hspan_8\">"
        + "#region(\""
        + contentId
        + "\" '' '' '' '')\n"
        + "</div>"
        + "<div id=\"sidebar\" class=\"perc-region hspan_2\">"
        + "#region(\"sidebar\" '' '' '' '')\n"
        + "</div>"
        + "</div>";
  }

  /** Stored markup whose two empty leaf regions are swapped for two identical top-level leaves. */
  private static String ambiguousStoredMarkup() {
    return "<div id=\"container\" class=\"perc-region box\">"
        + "<div id=\"leaf-a\" class=\"perc-region leaf\"></div>"
        + "<div id=\"leaf-b\" class=\"perc-region leaf\"></div>"
        + "</div>";
  }

  private static String ambiguousUpdatedMarkup() {
    return "<div id=\"leaf-x\" class=\"perc-region leaf\"></div>"
        + "<div id=\"leaf-y\" class=\"perc-region leaf\"></div>";
  }

  private static PSRegion region(String id, String cssClass, com.percussion.pagemanagement.data.PSRegionNode... children) {
    var region = new PSRegion();
    region.setRegionId(id);
    region.setCssClass(cssClass);
    region.setStartTag("<div class=\"perc-region " + cssClass + "\" id=\"" + id + "\">");
    region.setEndTag("</div>");
    region.getChildren().addAll(List.of(children));
    return region;
  }

  private static PSRegionCode code(String templateCode) {
    var code = new PSRegionCode();
    code.setTemplateCode(templateCode);
    return code;
  }

  private static PSWidgetItem widgetItem(String id) {
    var item = new PSWidgetItem();
    item.setId(id);
    item.setDefinitionId("def-" + id);
    return item;
  }

  private static PSRegionWidgets widgets(String regionId, String widgetId) {
    var widgets = new PSRegionWidgets();
    widgets.setRegionId(regionId);
    widgets.setWidgetItems(List.of(widgetItem(widgetId)));
    return widgets;
  }

  private static PSPage page(String pageId, String... regionIds) {
    var page = new PSPage();
    page.setId(pageId);
    page.setName(pageId);
    var branches = new PSRegionBranches();
    var regions = new ArrayList<PSRegion>();
    var associations = new HashSet<PSRegionWidgets>();
    for (var regionId : regionIds) {
      regions.add(
          region(
              regionId,
              "hspan_8",
              code("#region(\"" + regionId + "\" '' '' '' '')"),
              code("page content for " + regionId)));
      associations.add(widgets(regionId, "page-w-" + regionId));
    }
    branches.setRegions(regions);
    branches.setRegionWidgetAssociations(associations);
    page.setRegionBranches(branches);
    return page;
  }

  private void stubPageIds(Integer... contentIds) {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId))
        .thenReturn(List.of(contentIds));
  }

  @Test
  void renameMigratesOnlyPagesReferencingTheRenamedRegion() throws Exception {
    stubPageIds(42, 43);
    var affected = page("page-42", "content", "sidebar");
    var unaffected = page("page-43", "sidebar");
    when(pageDao.find("page-42")).thenReturn(affected);
    when(pageDao.find("page-43")).thenReturn(unaffected);

    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body"));
    assertNotNull(pending);
    pending.apply();

    var referenced = PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches());
    assertEquals(Set.of("main-body", "sidebar"), referenced);
    assertEquals(
        "page-w-content",
        affected.getRegionBranches().getRegionWidgetsMap().get("main-body").get(0).getId());
    var migratedRegion = affected.getRegionBranches().getRegions().get(0);
    assertTrue(
        migratedRegion.getStartTag().contains("id=\"main-body\""),
        "start tag id must follow the rename");
    assertTrue(
        migratedRegion.getChildren().get(0) instanceof PSRegionCode regionCode
            && regionCode.getTemplateCode().contains("#region(\"main-body\""),
        "#region macro must follow the rename");
    verify(pageDao, times(1)).save(affected);
    verify(pageDao, never()).save(unaffected);
    assertEquals(
        Set.of("sidebar"), PSRegionRenameUtils.referencedRegionIds(unaffected.getRegionBranches()));
  }

  @Test
  void saveWithoutRegionRenameDoesNotTouchAnyPage() throws Exception {
    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("content"));
    assertNull(pending);
    verify(pageDaoHelper, never()).findPageIdsByTemplateInRecentRevision(anyString());
    verify(pageDao, never()).find(anyString());
    verify(pageDao, never()).save(any());
  }

  @Test
  void renameRejectsSaveWhenAffectedPageIsCheckedOutToSomeoneElse() throws Exception {
    stubPageIds(42);
    when(pageDao.find("page-42")).thenReturn(page("page-42", "content"));
    when(workflowHelper.isCheckedOutToSomeoneElse("page-42")).thenReturn(true);

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body")));

    assertTrue(error.getMessage().contains("page-42"), error.getMessage());
    assertTrue(error.getMessage().contains("checked out"), error.getMessage());
    verify(pageDao, never()).save(any());
  }

  @Test
  void renameRejectsSaveWhenPageAlreadyHasTheNewRegionId() throws Exception {
    stubPageIds(42);
    when(pageDao.find("page-42")).thenReturn(page("page-42", "content", "main-body"));

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body")));

    assertTrue(error.getMessage().contains("main-body"), error.getMessage());
    verify(pageDao, never()).save(any());
  }

  @Test
  void ambiguousRenameReferencingPageRejectsSaveBeforeAnyWrite() throws Exception {
    stubPageIds(42);
    when(pageDao.find("page-42")).thenReturn(page("page-42", "leaf-a"));

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid,
                    "qa.tpl",
                    ambiguousStoredMarkup(),
                    ambiguousUpdatedMarkup()));

    assertTrue(error.getMessage().contains("leaf-a"), error.getMessage());
    assertTrue(error.getMessage().contains("No changes were saved"), error.getMessage());
    verify(pageDao, never()).save(any());
  }

  @Test
  void failureMigratingSecondPageRestoresFirstPage() throws Exception {
    stubPageIds(42, 43);
    var first = page("page-42", "content");
    var second = page("page-43", "content");
    when(pageDao.find("page-42")).thenReturn(first);
    when(pageDao.find("page-43")).thenReturn(second);
    when(pageDao.save(second)).thenThrow(new RuntimeException("simulated page save failure"));

    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body"));

    assertThrows(PSAssemblyException.class, pending::apply);
    pending.compensate();

    assertEquals(
        Set.of("content"),
        PSRegionRenameUtils.referencedRegionIds(first.getRegionBranches()));
    assertEquals(
        "page-w-content",
        first.getRegionBranches().getRegionWidgetsMap().get("content").get(0).getId());
    // First page saved during apply, then restored by compensation; second page was attempted once.
    verify(pageDao, times(2)).save(first);
    verify(pageDao, times(1)).save(second);
  }

  @Test
  void rollbackOfEnclosingSaveRestoresMigratedPages() throws Exception {
    stubPageIds(42);
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);
    TransactionSynchronizationManager.initSynchronization();
    try {
      var pending =
          hook.planRegionRenameMigration(
              templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body"));
      pending.apply();
      assertEquals(
          Set.of("main-body"),
          PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));

      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK);
      }

      assertEquals(
          Set.of("content"),
          PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
      verify(pageDao, times(2)).save(affected);
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void committedEnclosingSaveKeepsMigratedPages() throws Exception {
    stubPageIds(42);
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);
    TransactionSynchronizationManager.initSynchronization();
    try {
      var pending =
          hook.planRegionRenameMigration(
              templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body"));
      pending.apply();
      for (var synchronization : TransactionSynchronizationManager.getSynchronizations()) {
        synchronization.afterCompletion(TransactionSynchronization.STATUS_COMMITTED);
      }

      assertEquals(
          Set.of("main-body"),
          PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
      verify(pageDao, times(1)).save(affected);
    } finally {
      TransactionSynchronizationManager.clearSynchronization();
    }
  }

  @Test
  void renameIsIdempotentWhenSameSaveIsRetriedAfterSuccess() throws Exception {
    stubPageIds(42);
    var affected = page("page-42", "content");
    when(pageDao.find("page-42")).thenReturn(affected);

    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("content"), templateMarkup("main-body"));
    assertNotNull(pending);
    pending.apply();
    assertEquals(
        Set.of("main-body"), PSRegionRenameUtils.referencedRegionIds(affected.getRegionBranches()));
    verify(pageDao, times(1)).save(affected);

    // After the first save the stored markup already carries the new id, so nothing is detected.
    var retry =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("main-body"), templateMarkup("main-body"));
    assertNull(retry);
    verify(pageDao, times(1)).save(affected);
  }

  @Test
  void newTemplateWithoutStoredMarkupDoesNoRegionMigrationLookup() throws Exception {
    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", null, templateMarkup("content"));
    assertNull(pending);
    verify(pageDaoHelper, never()).findPageIdsByTemplateInRecentRevision(anyString());
    verify(pageDao, never()).save(any());
  }

  @Test
  void unparseableMarkupRejectsSaveWhenPagesReferenceTheTemplate() throws Exception {
    stubPageIds(42);
    when(pageDao.find("page-42")).thenReturn(page("page-42", "content"));
    var malformed = "<div class=\"perc-region\"><span>no id</span></div>";

    var error =
        assertThrows(
            PSAssemblyException.class,
            () ->
                hook.planRegionRenameMigration(
                    templateGuid, "qa.tpl", templateMarkup("content"), malformed));

    assertTrue(error.getMessage().contains("could not be parsed"), error.getMessage());
    verify(pageDao, never()).save(any());
  }

  @Test
  void unparseableMarkupWithNoReferencingPagesKeepsLegacySaveWorking() throws Exception {
    when(pageDaoHelper.findPageIdsByTemplateInRecentRevision(templateId)).thenReturn(List.of());
    var malformed = "<div class=\"perc-region\"><span>no id</span></div>";

    var pending =
        hook.planRegionRenameMigration(
            templateGuid, "qa.tpl", templateMarkup("content"), malformed);

    assertNull(pending);
    verify(pageDao, never()).save(any());
  }
}
