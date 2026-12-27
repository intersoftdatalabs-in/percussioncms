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
package com.percussion.services.assembly.ui;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.IPSAssemblyTemplate.OutputFormat;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.ui.PSVariantMigrationBean.Variant;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentmgr.IPSContentMgr;
import com.percussion.services.contentmgr.PSContentMgrLocator;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.security.IPSAclService;
import com.percussion.services.security.IPSBackEndRoleMgr;
import com.percussion.services.security.PSAclServiceLocator;
import com.percussion.services.security.PSRoleMgrLocator;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.PSSiteManagerLocator;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Hermetic unit tests for {@link PSVariantMigrationBean}. The service locators used by the bean are
 * mocked so no Spring context or repository is required.
 */
public class PSVariantMigrationBeanTest {

  private IPSAssemblyService assembly = mock(IPSAssemblyService.class);
  private IPSContentMgr contentMgr = mock(IPSContentMgr.class);
  private IPSSiteManager siteMgr = mock(IPSSiteManager.class);
  private IPSAclService aclService = mock(IPSAclService.class);
  private IPSBackEndRoleMgr roleMgr = mock(IPSBackEndRoleMgr.class);

  private MockedStatic<PSAssemblyServiceLocator> asmLocator;
  private MockedStatic<PSContentMgrLocator> cmLocator;
  private MockedStatic<PSSiteManagerLocator> siteLocator;
  private MockedStatic<PSAclServiceLocator> aclLocator;
  private MockedStatic<PSRoleMgrLocator> roleLocator;

  private void stubServices() {
    asmLocator = mockStatic(PSAssemblyServiceLocator.class);
    asmLocator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(assembly);
    cmLocator = mockStatic(PSContentMgrLocator.class);
    cmLocator.when(PSContentMgrLocator::getContentMgr).thenReturn(contentMgr);
    siteLocator = mockStatic(PSSiteManagerLocator.class);
    siteLocator.when(PSSiteManagerLocator::getSiteManager).thenReturn(siteMgr);
    aclLocator = mockStatic(PSAclServiceLocator.class);
    aclLocator.when(PSAclServiceLocator::getAclService).thenReturn(aclService);
    roleLocator = mockStatic(PSRoleMgrLocator.class);
    roleLocator.when(PSRoleMgrLocator::getBackEndRoleManager).thenReturn(roleMgr);
  }

  private void closeServices() {
    if (asmLocator != null) asmLocator.close();
    if (cmLocator != null) cmLocator.close();
    if (siteLocator != null) siteLocator.close();
    if (aclLocator != null) aclLocator.close();
    if (roleLocator != null) roleLocator.close();
  }

  @Test
  public void testInitializationWithNoTemplates() throws Exception {
    when(roleMgr.findCommunitiesByName("%")).thenReturn(List.of());
    when(siteMgr.findAllSites()).thenReturn(List.of());
    when(assembly.findAllTemplates()).thenReturn(Set.of());

    try {
      stubServices();
      PSVariantMigrationBean bean = new PSVariantMigrationBean();
      assertNotNull(bean.getVariants());
      assertTrue(bean.getVariants().isEmpty());
      assertTrue(bean.getProcessedvariants().isEmpty());
      assertEquals("admin-convert-variants-result", bean.process());
      assertNotNull(bean.getHelpFile());
      assertFalse(bean.getHelpFile().isBlank());
    } finally {
      closeServices();
    }
  }

  @Test
  public void testInitializationGroupsLegacyVariant() throws Exception {
    IPSAssemblyTemplate template = mock(IPSAssemblyTemplate.class);
    when(template.getAssembler()).thenReturn("");
    when(template.getOutputFormat()).thenReturn(OutputFormat.Page);
    when(template.getStyleSheetPath()).thenReturn("P_EIGeneric.xsl");
    when(template.getName()).thenReturn("MyVariant");
    when(template.getAssemblyUrl()).thenReturn("../rxs_Shared_cas/xyz");
    when(template.getGUID()).thenReturn(new PSGuid(PSTypeEnum.TEMPLATE, 501));
    when(template.getSlots()).thenReturn(Set.of());
    when(template.getTemplate()).thenReturn(null);

    when(roleMgr.findCommunitiesByName("%")).thenReturn(List.of());
    when(siteMgr.findAllSites()).thenReturn(List.of());
    when(assembly.findAllTemplates()).thenReturn(Set.of(template));
    when(contentMgr.findNodeDefinitionsByTemplate(template.getGUID())).thenReturn(List.of());
    when(aclService.loadAclForObject(template.getGUID())).thenReturn(null);
    when(assembly.findTemplateByName("MyVariant_v")).thenThrow(mock(PSAssemblyException.class));

    try {
      stubServices();
      PSVariantMigrationBean bean = new PSVariantMigrationBean();
      Collection<Variant> variants = bean.getVariants();
      assertEquals(1, variants.size());

      Variant variant = variants.iterator().next();
      assertEquals("MyVariant", variant.getName());
      assertEquals("../rxs_Shared_cas/xyz", variant.getResource());
      assertEquals("P_EIGeneric.xsl", variant.getStylesheet());
      assertEquals("MyVariant_v", variant.getNewtemplatename());
      assertFalse(variant.getProcessed());
      assertFalse(variant.getSelected());
      assertTrue(variant.getErrors().isEmpty());
      assertTrue(variant.getContenttypes().isEmpty());
      assertTrue(variant.getSlots().isEmpty());
      assertTrue(variant.getSites().isEmpty());
      assertTrue(variant.getCommunities().isEmpty());
      assertEquals(1, variant.getVariants().size());
    } finally {
      closeServices();
    }
  }

  @Test
  public void testVariantValidationAndOrdering() {
    assertThrows(IllegalArgumentException.class, () -> new Variant(" ", "res", "ss.xsl"));
    assertThrows(IllegalArgumentException.class, () -> new Variant("name", " ", "ss.xsl"));
    assertThrows(IllegalArgumentException.class, () -> new Variant("name", "res", " "));

    Variant a = new Variant("A", "res", "ss.xsl");
    Variant b = new Variant("B", "res", "ss.xsl");
    assertTrue(a.compareTo(b) < 0);
    assertTrue(b.compareTo(a) > 0);
    assertEquals(0, a.compareTo(new Variant("A", "other", "other.xsl")));

    a.setSelected(true);
    a.setProcessed(true);
    a.setNewtemplatename("A_v");
    assertTrue(a.getSelected());
    assertTrue(a.getProcessed());
    assertEquals("A_v", a.getNewtemplatename());
    assertThrows(IllegalArgumentException.class, () -> a.setNewtemplatename(" "));

    a.getErrors().add("error");
    a.getCommunities().add("Community");
    a.getSites().add(new PSGuid(PSTypeEnum.SITE, 1));
    a.getSlots().add(new PSGuid(PSTypeEnum.SLOT, 2));
    assertEquals(1, a.getErrors().size());
    assertEquals(1, a.getCommunities().size());
    assertEquals(1, a.getSites().size());
    assertEquals(1, a.getSlots().size());
  }
}
