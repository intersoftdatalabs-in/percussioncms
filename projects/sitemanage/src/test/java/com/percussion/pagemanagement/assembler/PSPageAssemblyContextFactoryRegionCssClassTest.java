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
package com.percussion.pagemanagement.assembler;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.pagemanagement.assembler.impl.PSAssemblyItemBridge.TemplateAndPage;
import com.percussion.pagemanagement.dao.IPSTemplateDao;
import com.percussion.pagemanagement.data.PSPage;
import com.percussion.pagemanagement.data.PSRegion;
import com.percussion.pagemanagement.data.PSRegionBranches;
import com.percussion.pagemanagement.data.PSRegionCode;
import com.percussion.pagemanagement.data.PSRegionTree;
import com.percussion.pagemanagement.data.PSRegionTreeUtils;
import com.percussion.pagemanagement.data.PSTemplate;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.service.IPSWidgetService;
import com.percussion.services.assembly.IPSAssemblyItem;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import java.util.List;
import java.util.Vector;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Asserts page-level region CSS-class overrides (#9522) reach the assembled template markup for
 * unlocked regions while template-owned (locked) regions stay byte-identical.
 */
@Tag("UnitTest")
class PSPageAssemblyContextFactoryRegionCssClassTest {

  private static final String SOURCE_TEMPLATE = "perc.base.template";
  private static final String CONTENT_START_TAG =
      "<div class=\"perc-region perc-region-leaf perc-vertical hspan_8 vspan_4 \""
          + " noAutoResize=\"false\" id=\"content\"> <div class=\" perc-vertical \"> ";
  private static final String SIDEBAR_START_TAG =
      "<div class=\"perc-region perc-region-leaf perc-vertical hspan_2 \""
          + " noAutoResize=\"false\" id=\"sidebar\"> <div class=\" perc-vertical \"> ";

  private static PSRegion region(String id, String startTag, String endTag) {
    var region = new PSRegion();
    region.setRegionId(id);
    region.setStartTag(startTag);
    region.setEndTag(endTag);
    return region;
  }

  private static PSRegionCode code(String templateCode) {
    var code = new PSRegionCode();
    code.setTemplateCode(templateCode);
    return code;
  }

  private static PSTemplate template() {
    var root = region("percRoot", null, null);
    var container =
        region("container", "<div class=\"perc-region perc-vertical hspan_12\" id=\"container\">", "</div>");
    var content = region("content", CONTENT_START_TAG, " </div></div> ");
    content.getChildren().add(code("#region(\"content\",\"\",\"\",\"\",\"\")"));
    var sidebar = region("sidebar", SIDEBAR_START_TAG, " </div></div> ");
    sidebar.getChildren().add(code("#region(\"sidebar\",\"\",\"\",\"\",\"\")"));
    var footer = region("footer", "<div class=\"perc-region\" id=\"footer\"></div>", "</div>");
    container.getChildren().addAll(List.of(content, sidebar, footer));
    root.getChildren().add(container);
    root.getChildren().add(code("#perc_templateFooter()"));

    var tree = new PSRegionTree();
    tree.setRootRegion(root);
    var templateWidget = new PSWidgetItem();
    templateWidget.setId("900");
    templateWidget.setName("tpl-w");
    templateWidget.setDefinitionId("defSidebar");
    tree.setRegionWidgets("sidebar", List.of(templateWidget));

    var template = new PSTemplate();
    template.setName("tpl1");
    template.setSourceTemplateName(SOURCE_TEMPLATE);
    template.setRegionTree(tree);
    return template;
  }

  private static PSPage page(PSRegionBranches branches) {
    var page = new PSPage();
    page.setId("1-101-7");
    page.setRegionBranches(branches);
    return page;
  }

  private static PSRegionBranches pageBranchesWithOverrides() {
    var content = region("content", null, null);
    content.setCssClass("landing highlight");
    var lockedSidebar = region("sidebar", null, null);
    lockedSidebar.setCssClass("hacked-locked");
    var branches = new PSRegionBranches();
    branches.setRegions(List.of(content, lockedSidebar));
    return branches;
  }

  private static String renderTemplateHtml(PSTemplate template, PSPage page) throws Exception {
    IPSAssemblyService assemblyService = mock(IPSAssemblyService.class);
    IPSTemplateDao templateDao = mock(IPSTemplateDao.class);
    IPSWidgetService widgetService = mock(IPSWidgetService.class);
    IPSRenderLinkContextFactory linkFactory = mock(IPSRenderLinkContextFactory.class);

    PSWidgetDefinition def = mock(PSWidgetDefinition.class);
    when(def.getUserPref()).thenReturn(List.of());
    when(widgetService.load(anyString())).thenReturn(def);

    var baseTemplate = mock(PSAssemblyTemplate.class);
    when(baseTemplate.getName()).thenReturn(SOURCE_TEMPLATE);
    when(baseTemplate.getAssembler()).thenReturn("velocityAssembler");
    when(baseTemplate.getTemplate()).thenReturn("");
    when(baseTemplate.getBindings()).thenReturn(new Vector<>());
    when(templateDao.loadBaseTemplateByName(SOURCE_TEMPLATE)).thenReturn(baseTemplate);

    var factory =
        new PSPageAssemblyContextFactory(assemblyService, templateDao, widgetService, linkFactory);
    factory.setWidgetRegionsAssembler(mock(IPSRegionsAssembler.class));
    factory.setOverridedRegionsAssembler(mock(IPSRegionsAssembler.class));

    var tp = mock(TemplateAndPage.class);
    when(tp.getPage()).thenReturn(page);
    when(tp.getTemplate()).thenReturn(template);
    when(tp.getItemType()).thenReturn(TemplateAndPage.ItemType.PAGE);

    var item = mock(IPSAssemblyItem.class);
    var cloned = mock(IPSAssemblyItem.class);
    when(item.clone()).thenReturn(cloned);
    when(cloned.getUserName()).thenReturn("tester");
    when(item.getParameterValue(PSPageAssemblyContextFactory.ASSEMBLY_PARAM_EDITMODE, "false"))
        .thenReturn("false");
    when(item.getParameterValue(PSPageAssemblyContextFactory.ASSEMBLY_PARAM_SCRIPTSOFF, "false"))
        .thenReturn("false");
    when(
            item.getParameterValue(
                PSPageAssemblyContextFactory.ASSEMBLY_PARAM_EDITTYPE,
                PSAbstractAssemblyContext.EditType.PAGE.name()))
        .thenReturn(PSAbstractAssemblyContext.EditType.PAGE.name());

    factory.createContext(item, tp, true);

    ArgumentCaptor<IPSAssemblyTemplate> assembledTemplate =
        ArgumentCaptor.forClass(IPSAssemblyTemplate.class);
    verify(item).setTemplate(assembledTemplate.capture());
    return assembledTemplate.getValue().getTemplate();
  }

  @Test
  void assembledTemplateMarkupCarriesUnlockedOverrideAndKeepsLockedRegionIntact()
      throws Exception {
    var template = template();
    String baselineMarkup = PSRegionTreeUtils.treeToString(template.getRegionTree().getRootRegion());
    String originalContentStartTag =
        template.getRegionTree().getDescendentRegions().stream()
            .filter(r -> "content".equals(r.getRegionId()))
            .findFirst()
            .orElseThrow()
            .getStartTag();

    String assembled = renderTemplateHtml(template, page(pageBranchesWithOverrides()));

    assertTrue(
        assembled.contains(
            "class=\"perc-region perc-region-leaf perc-vertical hspan_8 vspan_4"
                + " landing highlight\" noAutoResize=\"false\" id=\"content\">"),
        "unlocked region markup must carry the page override class");
    assertTrue(assembled.contains(SIDEBAR_START_TAG), "locked region markup must be byte-identical");
    assertFalse(assembled.contains("hacked-locked"), "locked region override must be ignored");
    assertTrue(
        assembled.contains("<div class=\"perc-region perc-vertical hspan_12\" id=\"container\">"),
        "unmodified regions must be byte-identical");
    assertEquals(
        originalContentStartTag,
        template.getRegionTree().getDescendentRegions().stream()
            .filter(r -> "content".equals(r.getRegionId()))
            .findFirst()
            .orElseThrow()
            .getStartTag(),
        "assembly rendering must not mutate the template region tree");

    String emptyBranchesAssembled = renderTemplateHtml(template(), page(new PSRegionBranches()));
    assertEquals(
        baselineMarkup,
        emptyBranchesAssembled,
        "pages without page-branch overrides must render the template markup byte-identically");
  }
}
