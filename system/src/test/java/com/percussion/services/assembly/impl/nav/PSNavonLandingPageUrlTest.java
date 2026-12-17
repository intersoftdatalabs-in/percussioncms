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
package com.percussion.services.assembly.impl.nav;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.IPSAssemblyErrors;
import com.percussion.services.assembly.IPSAssemblyResult;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.impl.nav.PSNavHelper.PSSectionTypeEnum;
import com.percussion.services.contentmgr.IPSNode;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.utils.guid.IPSGuid;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import javax.jcr.Property;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Regression tests for nav landing-page URL loading (#8449): when the landing template
 * does not bind {@code $pagelink} (provisioned blog templates), {@code getLandingPageLink}
 * throws {@link PSAssemblyException}; nav property access must degrade to the default
 * {@code "#"} URL instead of failing the whole assembly (search-index rendering).
 */
class PSNavonLandingPageUrlTest {

  private PSNavonNodeInvocationHandler handlerWithLandingPage(
      IPSAssemblyService asm, String landingUrlOrNull, boolean throwMissingPagelink)
      throws Exception {
    IPSGuid templateId = mock(IPSGuid.class);
    when(asm.getLandingPageLink(any(IPSAssemblyResult.class), any(IPSNode.class), any(IPSGuid.class)))
        .thenAnswer(
            invocation -> {
              if (throwMissingPagelink) {
                throw new PSAssemblyException(
                    IPSAssemblyErrors.MISSING_PAGELINK, templateId);
              }
              return landingUrlOrNull;
            });

    PSNavHelper helper = mock(PSNavHelper.class);
    when(helper.getTemplateForContent(any(IPSGuid.class))).thenReturn(templateId);
    when(helper.getAssemblyItem()).thenReturn(mock(IPSAssemblyResult.class));

    IPSNode contained = mock(IPSNode.class);
    Property typeProp = mock(Property.class);
    when(typeProp.getString()).thenReturn("section");
    when(contained.getProperty("rx:no_type")).thenReturn(typeProp);

    IPSNode landingNode = mock(IPSNode.class);
    when(landingNode.getGuid()).thenReturn(new PSLegacyGuid(10019, 1));
    Property landingPage = mock(Property.class);
    when(landingPage.getNode()).thenReturn(landingNode);

    PSNavonNodeInvocationHandler handler =
        new PSNavonNodeInvocationHandler(
            helper, contained, PSNavAxisEnum.NONE, PSSectionTypeEnum.section);
    Field landingField = PSNavonNodeInvocationHandler.class.getDeclaredField("m_landingPage");
    landingField.setAccessible(true);
    landingField.set(handler, landingPage);
    return handler;
  }

  private static Property loadLandingPageUrl(PSNavonNodeInvocationHandler handler)
      throws Exception {
    Method method = PSNavonNodeInvocationHandler.class.getDeclaredMethod("loadLandingPageUrl");
    method.setAccessible(true);
    try {
      return (Property) method.invoke(handler);
    } catch (java.lang.reflect.InvocationTargetException e) {
      throw (Exception) e.getCause();
    }
  }

  @Test
  void missingPagelinkBindingDegradesToDefaultHashUrl() throws Exception {
    IPSAssemblyService asm = mock(IPSAssemblyService.class);
    PSNavonNodeInvocationHandler handler =
        handlerWithLandingPage(asm, null, true);

    Property url;
    try (MockedStatic<PSAssemblyServiceLocator> locator =
        mockStatic(PSAssemblyServiceLocator.class)) {
      locator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(asm);
      url = loadLandingPageUrl(handler);
    }

    assertNotNull(url);
    assertEquals("#", url.getString());
  }

  @Test
  void landingPageLinkIsUsedWhenTemplateBindsPagelink() throws Exception {
    IPSAssemblyService asm = mock(IPSAssemblyService.class);
    PSNavonNodeInvocationHandler handler =
        handlerWithLandingPage(asm, "/Sites/Site/index.html", false);

    Property url;
    try (MockedStatic<PSAssemblyServiceLocator> locator =
        mockStatic(PSAssemblyServiceLocator.class)) {
      locator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(asm);
      url = loadLandingPageUrl(handler);
    }

    assertNotNull(url);
    assertEquals("/Sites/Site/index.html", url.getString());
  }

  @Test
  void nullLandingPageLinkKeepsDefaultHashUrl() throws Exception {
    IPSAssemblyService asm = mock(IPSAssemblyService.class);
    PSNavonNodeInvocationHandler handler = handlerWithLandingPage(asm, null, false);

    Property url;
    try (MockedStatic<PSAssemblyServiceLocator> locator =
        mockStatic(PSAssemblyServiceLocator.class)) {
      locator.when(PSAssemblyServiceLocator::getAssemblyService).thenReturn(asm);
      url = loadLandingPageUrl(handler);
    }

    assertNotNull(url);
    assertEquals("#", url.getString());
  }

  @Test
  void externalLinkTypeUsesExternalUrlField() throws Exception {
    IPSNode contained = mock(IPSNode.class);
    Property typeProp = mock(Property.class);
    when(typeProp.getString()).thenReturn("externallink");
    Property externalUrlProp = mock(Property.class);
    when(externalUrlProp.getString()).thenReturn("https://example.com/offsite");
    when(contained.getProperty("rx:no_type")).thenReturn(typeProp);
    when(contained.getProperty("rx:no_externalUrl")).thenReturn(externalUrlProp);

    PSNavHelper helper = mock(PSNavHelper.class);
    PSNavonNodeInvocationHandler handler =
        new PSNavonNodeInvocationHandler(
            helper, contained, PSNavAxisEnum.NONE, PSSectionTypeEnum.section);

    assertEquals("https://example.com/offsite", loadLandingPageUrl(handler).getString());
  }

  @Test
  void invalidTypeAndMissingLandingPageKeepsDefaultHashUrl() throws Exception {
    IPSNode contained = mock(IPSNode.class);
    Property typeProp = mock(Property.class);
    when(typeProp.getString()).thenReturn("not-a-section-type");
    when(contained.getProperty("rx:no_type")).thenReturn(typeProp);

    PSNavHelper helper = mock(PSNavHelper.class);
    PSNavonNodeInvocationHandler handler =
        new PSNavonNodeInvocationHandler(
            helper, contained, PSNavAxisEnum.NONE, PSSectionTypeEnum.section);

    assertEquals("#", loadLandingPageUrl(handler).getString());
  }

  @Test
  void missingTemplateForLandingPageKeepsDefaultHashUrl() throws Exception {
    PSNavHelper helper = mock(PSNavHelper.class);
    when(helper.getTemplateForContent(any(IPSGuid.class))).thenReturn(null);

    IPSNode contained = mock(IPSNode.class);
    Property typeProp = mock(Property.class);
    when(typeProp.getString()).thenReturn("section");
    when(contained.getProperty("rx:no_type")).thenReturn(typeProp);

    IPSNode landingNode = mock(IPSNode.class);
    when(landingNode.getGuid()).thenReturn(new PSLegacyGuid(10019, 1));
    Property landingPage = mock(Property.class);
    when(landingPage.getNode()).thenReturn(landingNode);

    PSNavonNodeInvocationHandler handler =
        new PSNavonNodeInvocationHandler(
            helper, contained, PSNavAxisEnum.NONE, PSSectionTypeEnum.section);
    Field landingField = PSNavonNodeInvocationHandler.class.getDeclaredField("m_landingPage");
    landingField.setAccessible(true);
    landingField.set(handler, landingPage);

    assertEquals("#", loadLandingPageUrl(handler).getString());
  }
}
