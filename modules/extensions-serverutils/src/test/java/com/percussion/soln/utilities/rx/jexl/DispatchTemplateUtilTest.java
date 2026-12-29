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

package test.percussion.soln.utilities.rx.jexl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.assembly.IPSAssemblyItem;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.contentmgr.IPSNodeDefinition;
import com.percussion.soln.utilities.rx.jexl.DispatchTemplateUtil;
import com.percussion.system.utils.IPSHtmlParameters;
import java.util.HashMap;
import java.util.Map;
import javax.jcr.Node;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

/**
 * Mockito rewrite (#9329) of the legacy jmock-based test removed when jmock was dropped.
 * {@link DispatchTemplateUtil} exposes {@code setAssemblyService} expressly "for unit testing
 * only", so the location-scheme lookup is exercised against a mock assembly service instead of
 * the Spring-backed locator.
 */
public class DispatchTemplateUtilTest {

  private final DispatchTemplateUtil util = new DispatchTemplateUtil();

  @AfterEach
  public void resetAssemblyService() {
    // Static test seam: never leak a mock into a shared test JVM.
    util.setAssemblyService(null);
  }

  @Test
  public void pickTemplateByTypeReturnsMappedTemplate() {
    Map<String, Object> templateMap = new HashMap<>();
    templateMap.put("percBlogPost", "blogTemplate");
    assertEquals("blogTemplate", util.pickTemplateByType("percBlogPost", templateMap, "fallback"));
  }

  @Test
  public void pickTemplateByTypeReturnsDefaultWhenTypeMissing() {
    assertEquals(
        "fallback", util.pickTemplateByType("percBlogPost", new HashMap<>(), "fallback"));
  }

  @Test
  public void pickTemplateByTypeRejectsNullMap() {
    assertThrows(
        IllegalArgumentException.class, () -> util.pickTemplateByType("x", null, "fallback"));
  }

  @Test
  public void pickTemplateDispatchesOnItemContentType() throws Exception {
    IPSNodeDefinition definition = mock(IPSNodeDefinition.class);
    when(definition.getInternalName()).thenReturn("percBlogPost");
    Node node = mock(Node.class);
    when(node.getDefinition()).thenReturn(definition);
    IPSAssemblyItem item = mock(IPSAssemblyItem.class);
    when(item.getNode()).thenReturn(node);

    Map<String, Object> templateMap = new HashMap<>();
    templateMap.put("percBlogPost", "blogTemplate");
    assertEquals("blogTemplate", util.pickTemplate(item, templateMap, "fallback"));
    assertEquals("fallback", util.pickTemplate(item, new HashMap<>(), "fallback"));
  }

  @Test
  public void pickTemplateRejectsNullItem() {
    assertThrows(
        IllegalArgumentException.class, () -> util.pickTemplate(null, new HashMap<>(), "x"));
  }

  @Test
  public void getLocationSchemeTemplateLoadsByVariantId() throws Exception {
    IPSAssemblyService assemblyService = mock(IPSAssemblyService.class);
    IPSAssemblyTemplate template = mock(IPSAssemblyTemplate.class);
    when(assemblyService.loadUnmodifiableTemplate("42")).thenReturn(template);
    util.setAssemblyService(assemblyService);

    Map<String, Object> params = new HashMap<>();
    params.put(IPSHtmlParameters.SYS_VARIANTID, "42");
    assertSame(template, util.getLocationSchemeTemplate(params));
    verify(assemblyService).loadUnmodifiableTemplate("42");
  }

  @Test
  public void getLocationSchemeTemplateReturnsNullWithoutVariantId() throws Exception {
    IPSAssemblyService assemblyService = mock(IPSAssemblyService.class);
    util.setAssemblyService(assemblyService);

    assertNull(util.getLocationSchemeTemplate(new HashMap<>()));
    verify(assemblyService, never()).loadUnmodifiableTemplate(org.mockito.ArgumentMatchers.anyString());
  }

  @Test
  public void safeLocationGenerateRejectsNullItem() {
    // findDefaultTemplate rejects a null item before any locator/service lookup.
    assertThrows(IllegalArgumentException.class, () -> util.safeLocationGenerate(null, "default"));
  }
}
