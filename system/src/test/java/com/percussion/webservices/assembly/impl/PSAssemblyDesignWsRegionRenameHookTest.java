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
package com.percussion.webservices.assembly.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.intsof.percussioncms.auditlog.codes.AssemblyErrorCodes;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplateRegionRenameHook;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.PSSiteManagerLocator;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.assembly.data.PSAssemblyTemplateWs;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

/**
 * Legacy SOAP assembly-template save region rename hook wiring (issue #9625): the stored template
 * markup is snapshotted before the incoming markup overwrites it, the page-managed migration is
 * planned before the template save, applied after the template and site associations are saved,
 * and compensated when applying fails or when planning rejects the save.
 */
@Tag("UnitTest")
class PSAssemblyDesignWsRegionRenameHookTest {

  private static final long TEMPLATE_ID = 101L;
  private static final String OLD_MARKUP =
      "<div id=\"content\" class=\"perc-region hspan_8\">"
          + "#region(\"content\" '' '' '' '')\n</div>";
  private static final String NEW_MARKUP =
      "<div id=\"main-body\" class=\"perc-region hspan_8\">"
          + "#region(\"main-body\" '' '' '' '')\n</div>";

  private PSAssemblyDesignWs ws;
  private IPSAssemblyService assemblyService;
  private IPSSiteManager siteManager;
  private IPSAssemblyTemplateRegionRenameHook hook;
  private IPSAssemblyTemplateRegionRenameHook.PendingRegionRenameMigration pending;
  private IPSGuid templateGuid;
  private PSAssemblyTemplate stored;
  private PSAssemblyTemplateWs templateWs;

  @BeforeEach
  void setUp() throws Exception {
    ws = new PSAssemblyDesignWs();
    assemblyService = mock(IPSAssemblyService.class);
    siteManager = mock(IPSSiteManager.class);
    hook = mock(IPSAssemblyTemplateRegionRenameHook.class);
    pending = mock(IPSAssemblyTemplateRegionRenameHook.PendingRegionRenameMigration.class);
    ws.setRegionRenameHook(hook);
    templateGuid = new PSGuid(PSTypeEnum.TEMPLATE, TEMPLATE_ID);
    stored = template("qa.tpl", OLD_MARKUP);
    var incoming = template("qa.tpl", NEW_MARKUP);
    templateWs = new PSAssemblyTemplateWs(incoming, new HashMap<>());
    when(siteManager.findSiteTemplatesAssociations()).thenReturn(Map.of());
  }

  private static PSAssemblyTemplate template(String name, String markup) {
    var template = new PSAssemblyTemplate();
    template.setGUID(new PSGuid(PSTypeEnum.TEMPLATE, TEMPLATE_ID));
    template.setName(name);
    template.setLabel(name);
    template.setAssembler("Java/global/percussion/assembly/velocityAssembler");
    template.setTemplate(markup);
    return template;
  }

  private void stubStoredTemplate() throws Exception {
    when(assemblyService.loadTemplate(eq(templateGuid), eq(true))).thenReturn(stored);
  }

  @Test
  void snapshotsStoredMarkupBeforeOverwriteAndAppliesMigrationAfterSave() throws Exception {
    stubStoredTemplate();
    when(hook.planRegionRenameMigration(
            eq(templateGuid), eq("qa.tpl"), eq(OLD_MARKUP), eq(NEW_MARKUP)))
        .thenReturn(pending);

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      ws.saveTemplateWs(templateWs, 3);
    }

    verify(hook).planRegionRenameMigration(templateGuid, "qa.tpl", OLD_MARKUP, NEW_MARKUP);
    verify(assemblyService).saveTemplate(stored);
    var order = inOrder(hook, assemblyService, pending);
    order.verify(hook).planRegionRenameMigration(templateGuid, "qa.tpl", OLD_MARKUP, NEW_MARKUP);
    order.verify(assemblyService).saveTemplate(stored);
    order.verify(pending).apply();
    verify(pending, never()).compensate();
    assertEquals(NEW_MARKUP, stored.getTemplate());
  }

  @Test
  void hookRejectionPreventsTemplateSave() throws Exception {
    stubStoredTemplate();
    when(hook.planRegionRenameMigration(eq(templateGuid), anyString(), any(), any()))
        .thenThrow(new PSAssemblyException("region rename cannot be migrated"));

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      var error =
          assertThrows(PSAssemblyException.class, () -> ws.saveTemplateWs(templateWs, 3));
      assertTrue(error.getMessage().contains("cannot be migrated"), error.getMessage());
    }

    verify(assemblyService, never()).saveTemplate(any());
    verifyNoInteractions(pending);
  }

  @Test
  void applyFailureCompensatesPagesAndPropagates() throws Exception {
    stubStoredTemplate();
    when(hook.planRegionRenameMigration(eq(templateGuid), anyString(), any(), any()))
        .thenReturn(pending);
    org.mockito.Mockito.doThrow(new PSAssemblyException("page migration failed"))
        .when(pending)
        .apply();

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      assertThrows(PSAssemblyException.class, () -> ws.saveTemplateWs(templateWs, 3));
    }

    verify(assemblyService).saveTemplate(stored);
    verify(pending).compensate();
  }

  @Test
  void applyRuntimeFailureCompensatesPagesAndWrapsAsAssemblyException() throws Exception {
    stubStoredTemplate();
    when(hook.planRegionRenameMigration(eq(templateGuid), anyString(), any(), any()))
        .thenReturn(pending);
    org.mockito.Mockito.doThrow(new IllegalStateException("page save blew up"))
        .when(pending)
        .apply();

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      var error =
          assertThrows(PSAssemblyException.class, () -> ws.saveTemplateWs(templateWs, 3));
      assertTrue(error.getMessage().contains("page save blew up"), error.getMessage());
    }

    verify(pending).compensate();
  }

  @Test
  void newTemplateWithoutStoredTemplateSkipsHook() throws Exception {
    when(assemblyService.loadTemplate(eq(templateGuid), eq(true)))
        .thenThrow(new PSAssemblyException(AssemblyErrorCodes.TEMPLATE_MISSING, templateGuid));

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      ws.saveTemplateWs(templateWs, 3);
    }

    verifyNoInteractions(hook);
    verify(assemblyService).saveTemplate(any());
  }

  @Test
  void noHookConfiguredKeepsLegacySaveWorking() throws Exception {
    ws.setRegionRenameHook(null);
    stubStoredTemplate();

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      ws.saveTemplateWs(templateWs, 3);
    }

    verify(assemblyService).saveTemplate(stored);
  }

  @Test
  void resolvesHookLazilyFromInjectedProvider() throws Exception {
    @SuppressWarnings("unchecked")
    ObjectProvider<IPSAssemblyTemplateRegionRenameHook> provider = mock(ObjectProvider.class);
    when(provider.getIfAvailable()).thenReturn(hook);
    ws = new PSAssemblyDesignWs();
    ws.setRegionRenameHookProvider(provider);
    stubStoredTemplate();
    when(hook.planRegionRenameMigration(eq(templateGuid), anyString(), any(), any()))
        .thenReturn(pending);

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      ws.saveTemplateWs(templateWs, 3);
    }

    verify(provider).getIfAvailable();
    verify(pending).apply();
  }

  @Test
  void missingProviderHookKeepsLegacySaveWorking() throws Exception {
    @SuppressWarnings("unchecked")
    ObjectProvider<IPSAssemblyTemplateRegionRenameHook> provider = mock(ObjectProvider.class);
    when(provider.getIfAvailable()).thenReturn(null);
    ws = new PSAssemblyDesignWs();
    ws.setRegionRenameHookProvider(provider);
    stubStoredTemplate();

    try (var serviceLocator = mockStatic(PSAssemblyServiceLocator.class);
        var siteLocator = mockStatic(PSSiteManagerLocator.class)) {
      serviceLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assemblyService);
      siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteManager);

      ws.saveTemplateWs(templateWs, 3);
    }

    verify(provider).getIfAvailable();
    verify(assemblyService).saveTemplate(stored);
  }
}
