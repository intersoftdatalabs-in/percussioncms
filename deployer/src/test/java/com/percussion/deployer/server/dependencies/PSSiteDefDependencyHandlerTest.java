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
package com.percussion.deployer.server.dependencies;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.deployer.objectstore.PSDependency;
import com.percussion.deployer.objectstore.PSDependencyFile;
import com.percussion.deployer.objectstore.PSDeployableElement;
import com.percussion.deployer.server.PSDependencyDef;
import com.percussion.deployer.server.PSDependencyMap;
import com.percussion.security.PSSecurityToken;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.services.sitemgr.data.PSSite;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.types.PSPair;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.AbstractSet;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.hibernate.LazyInitializationException;
import org.junit.jupiter.api.Test;

/**
 * Regression tests for SiteDef dependency resolution after the site entity is detached from
 * Hibernate (#8596). {@code PSSite.templates} is lazy, so dependency preview must use the site
 * service association DTO instead of touching the detached collection.
 */
class PSSiteDefDependencyHandlerTest {

  @Test
  void getChildDependencies_resolvesTemplatesThroughSiteServiceWithoutLazyCollection()
      throws Exception {
    PSSite site = newSite();
    LazyTemplateSet lazyTemplates = new LazyTemplateSet();
    site.setAssociatedTemplates(lazyTemplates);

    IPSSiteManager siteMgr = mock(IPSSiteManager.class);
    when(siteMgr.findAllSites()).thenReturn(List.of(site));
    when(siteMgr.findSiteTemplatesAssociations()).thenReturn(siteTemplateAssociations());

    IPSPublisherService pubSvc = mock(IPSPublisherService.class);
    when(pubSvc.findAllEditionsBySite(any(IPSGuid.class))).thenReturn(List.of());

    PSDependency templateDep = dependency("11", "TemplateDef", "Base Template");
    PSDependency variantDep = dependency("22", "VariantDef", "Legacy Variant");
    PSDependencyHandler templateHandler = mock(PSDependencyHandler.class);
    PSDependencyHandler variantHandler = mock(PSDependencyHandler.class);
    PSDependencyHandler contextHandler = mock(PSDependencyHandler.class);
    PSDependencyHandler editionHandler = mock(PSDependencyHandler.class);
    when(templateHandler.getDependency(any(), eq("11"))).thenReturn(templateDep);
    when(templateHandler.getDependency(any(), eq("22"))).thenReturn(null);
    when(variantHandler.getDependency(any(), eq("22"))).thenReturn(variantDep);

    TestSiteDefHandler handler = newHandler(siteMgr, pubSvc, mock(IPSAssemblyService.class));
    handler.templateHandler = templateHandler;
    handler.variantHandler = variantHandler;
    handler.contextHandler = contextHandler;
    handler.editionHandler = editionHandler;

    PSDependency siteDep =
        dependency(
            "303", PSSiteDefDependencyHandler.DEPENDENCY_TYPE, "Corporate_Investments");
    List<PSDependency> children =
        toList(handler.getChildDependencies(mock(PSSecurityToken.class), siteDep));

    assertEquals(List.of(templateDep, variantDep), children);
    assertFalse(
        lazyTemplates.wasTouched(),
        "lazy PSSite.templates must not be initialized outside a Hibernate session");
    verify(templateHandler).getDependency(any(), eq("11"));
    verify(variantHandler).getDependency(any(), eq("22"));
    verify(variantHandler, never()).getDependency(any(), eq("11"));
    verify(templateHandler, never()).getDependency(any(), eq("33"));
  }

  @Test
  void getChildDependencies_handlesEmptySiteTemplateAssociations() throws Exception {
    PSSite site = newSite();
    LazyTemplateSet lazyTemplates = new LazyTemplateSet();
    site.setAssociatedTemplates(lazyTemplates);

    IPSSiteManager siteMgr = mock(IPSSiteManager.class);
    when(siteMgr.findAllSites()).thenReturn(List.of(site));
    when(siteMgr.findSiteTemplatesAssociations()).thenReturn(Map.of());

    IPSPublisherService pubSvc = mock(IPSPublisherService.class);
    when(pubSvc.findAllEditionsBySite(any(IPSGuid.class))).thenReturn(List.of());

    TestSiteDefHandler handler =
        newHandler(siteMgr, pubSvc, mock(IPSAssemblyService.class));
    handler.templateHandler = mock(PSDependencyHandler.class);
    handler.variantHandler = mock(PSDependencyHandler.class);
    handler.contextHandler = mock(PSDependencyHandler.class);
    handler.editionHandler = mock(PSDependencyHandler.class);

    PSDependency siteDep =
        dependency(
            "303", PSSiteDefDependencyHandler.DEPENDENCY_TYPE, "Corporate_Investments");
    List<PSDependency> children =
        toList(handler.getChildDependencies(mock(PSSecurityToken.class), siteDep));

    assertTrue(children.isEmpty());
    assertFalse(lazyTemplates.wasTouched());
  }

  @Test
  void getDependencyFiles_hydratesTemplatesFromSiteServiceBeforeSerializingSite()
      throws Exception {
    PSSite site = newSite();
    LazyTemplateSet lazyTemplates = new LazyTemplateSet();
    site.setAssociatedTemplates(lazyTemplates);

    IPSSiteManager siteMgr = mock(IPSSiteManager.class);
    when(siteMgr.findAllSites()).thenReturn(List.of(site));
    when(siteMgr.findSiteTemplatesAssociations()).thenReturn(siteTemplateAssociations());

    IPSAssemblyService asmSvc = mock(IPSAssemblyService.class);
    when(asmSvc.loadUnmodifiableTemplate(any(IPSGuid.class)))
        .thenAnswer(
            invocation -> {
              IPSGuid guid = invocation.getArgument(0);
              IPSAssemblyTemplate template = mock(IPSAssemblyTemplate.class);
              when(template.getGUID()).thenReturn(guid);
              return template;
            });

    TestSiteDefHandler handler =
        newHandler(siteMgr, mock(IPSPublisherService.class), asmSvc);
    PSDependency siteDep =
        dependency(
            "303", PSSiteDefDependencyHandler.DEPENDENCY_TYPE, "Corporate_Investments");

    List<PSDependencyFile> files =
        toList(handler.getDependencyFiles(mock(PSSecurityToken.class), siteDep));

    assertEquals(1, files.size());
    assertFalse(lazyTemplates.wasTouched());
    assertEquals(2, site.getAssociatedTemplates().size());
    String xml = Files.readString(files.get(0).getFile().toPath(), StandardCharsets.UTF_8);
    assertTrue(
        xml.contains("template-id"), "site XML should include hydrated associated template ids");
  }

  @Test
  void getDependency_clearsPreviousSiteCacheOnReload() throws Exception {
    PSSite site = newSite();
    IPSSiteManager siteMgr = mock(IPSSiteManager.class);
    when(siteMgr.findAllSites()).thenReturn(List.of(site)).thenReturn(List.of());

    TestSiteDefHandler handler =
        newHandler(
            siteMgr, mock(IPSPublisherService.class), mock(IPSAssemblyService.class));
    PSSecurityToken tok = mock(PSSecurityToken.class);

    assertNotNull(handler.getDependency(tok, "303"));
    assertNull(handler.getDependency(tok, "303"));
  }

  private static PSSite newSite() {
    PSSite site = new PSSite();
    site.setSiteId(303L);
    site.setName("Corporate_Investments");
    return site;
  }

  private static Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> siteTemplateAssociations() {
    Map<PSPair<IPSGuid, String>, Collection<IPSGuid>> associations = new LinkedHashMap<>();
    associations.put(
        new PSPair<>(new PSGuid(PSTypeEnum.SITE, 999L), "Other_Site"),
        List.of(new PSGuid(PSTypeEnum.TEMPLATE, 33L)));
    associations.put(
        new PSPair<>(new PSGuid(PSTypeEnum.SITE, 303L), "Corporate_Investments"),
        List.of(
            new PSGuid(PSTypeEnum.TEMPLATE, 11L), new PSGuid(PSTypeEnum.TEMPLATE, 22L)));
    return associations;
  }

  private static PSDependency dependency(String id, String type, String name) {
    return new PSDeployableElement(
        PSDependency.TYPE_SHARED, id, type, type, name, false, false, false, false);
  }

  private static PSDependencyDef siteDef() {
    return new PSDependencyDef(
        PSSiteDefDependencyHandler.DEPENDENCY_TYPE,
        "Site Definition",
        PSSiteDefDependencyHandler.class.getName(),
        false,
        false,
        false,
        true,
        false,
        false,
        false);
  }

  private static TestSiteDefHandler newHandler(
      IPSSiteManager siteMgr, IPSPublisherService pubSvc, IPSAssemblyService asmSvc) {
    TestSiteDefHandler handler = new TestSiteDefHandler(mock(PSDependencyMap.class), siteMgr);
    handler.setPublisherServiceForTest(pubSvc);
    handler.setAssemblyServiceForTest(asmSvc);
    return handler;
  }

  private static <T> List<T> toList(Iterator<T> iterator) {
    List<T> out = new ArrayList<>();
    iterator.forEachRemaining(out::add);
    return out;
  }

  private static final class TestSiteDefHandler extends PSSiteDefDependencyHandler {
    PSDependencyHandler templateHandler;
    PSDependencyHandler variantHandler;
    PSDependencyHandler contextHandler;
    PSDependencyHandler editionHandler;

    TestSiteDefHandler(PSDependencyMap map, IPSSiteManager siteMgr) {
      super(siteDef(), map);
      setSiteManagerForTest(siteMgr);
    }

    @Override
    protected PSDependencyHandler getDependencyHandler(String type) {
      if (PSTemplateDefDependencyHandler.DEPENDENCY_TYPE.equals(type)) {
        return templateHandler;
      }
      if (PSVariantDefDependencyHandler.DEPENDENCY_TYPE.equals(type)) {
        return variantHandler;
      }
      if (PSContextDefDependencyHandler.DEPENDENCY_TYPE.equals(type)) {
        return contextHandler;
      }
      if (PSEditionDefDependencyHandler.DEPENDENCY_TYPE.equals(type)) {
        return editionHandler;
      }
      return super.getDependencyHandler(type);
    }

    @Override
    public void addAclDependency(
        PSSecurityToken tok,
        PSTypeEnum key,
        PSDependency dep,
        Collection<PSDependency> childDeps) {
      // ACL dependency resolution requires the Spring ACL service; unrelated to site templates.
    }
  }

  /** Simulates a detached Hibernate collection that cannot initialize outside a session. */
  private static final class LazyTemplateSet extends AbstractSet<IPSAssemblyTemplate> {
    private static final String MESSAGE =
        "Cannot lazily initialize collection of role "
            + "'com.percussion.services.sitemgr.data.PSSite.templates' with key '303' (no session)";

    private final AtomicBoolean touched = new AtomicBoolean();

    @Override
    public Iterator<IPSAssemblyTemplate> iterator() {
      touched.set(true);
      throw new LazyInitializationException(MESSAGE);
    }

    @Override
    public int size() {
      touched.set(true);
      throw new LazyInitializationException(MESSAGE);
    }

    boolean wasTouched() {
      return touched.get();
    }
  }
}
