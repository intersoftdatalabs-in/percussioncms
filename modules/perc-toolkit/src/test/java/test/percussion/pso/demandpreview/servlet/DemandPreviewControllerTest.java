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

package test.percussion.pso.demandpreview.servlet;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.percussion.design.objectstore.PSLocator;
import com.percussion.error.PSException;
import com.percussion.pso.demandpreview.service.DemandPublisherService;
import com.percussion.pso.demandpreview.service.ItemTemplateService;
import com.percussion.pso.demandpreview.service.LinkBuilderService;
import com.percussion.pso.demandpreview.service.SiteEditionHolder;
import com.percussion.pso.demandpreview.service.SiteEditionLookUpService;
import com.percussion.pso.demandpreview.servlet.DemandPreviewController;
import com.percussion.pso.utils.IPSOItemSummaryFinder;
import com.percussion.services.assembly.IPSAssemblyTemplate;
import com.percussion.services.assembly.PSAssemblyException;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.sitemgr.IPSPublishingContext;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import java.util.concurrent.TimeoutException;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
public class DemandPreviewControllerTest {

  private static final Logger log = LogManager.getLogger(DemandPreviewControllerTest.class);

  @Mock IPSGuidManager gmgr;
  @Mock DemandPublisherService demandSvc;
  @Mock LinkBuilderService linkBuilder;
  @Mock ItemTemplateService itemTemplate;
  @Mock SiteEditionLookUpService siteLookup;
  @Mock IPSOItemSummaryFinder isFinder;

  TestableDemandPreviewController cut;

  @BeforeEach
  public void setUp() {
    cut = new TestableDemandPreviewController();
    cut.setGmgr(gmgr);
    cut.setDemandPublisherService(demandSvc);
    cut.setLinkBuilderService(linkBuilder);
    cut.setItemTemplateService(itemTemplate);
    cut.setSiteEditionLookUpService(siteLookup);
    cut.setIsFinder(isFinder);
  }

  @Test
  public void testDoPublishForPreview() throws Exception {
    // Mockito rewrite of the former empty JMock placeholder: drive the real
    // doPublishForPreview orchestration with hermetic service mocks.
    PSLocator contentLocator = new PSLocator(101, 1);
    IPSGuid contentGuid = mock(IPSGuid.class);
    IPSGuid folderGuid = mock(IPSGuid.class);
    IPSSite site = mock(IPSSite.class);
    IPSEdition edition = mock(IPSEdition.class);
    IPSPublishingContext context = mock(IPSPublishingContext.class);
    IPSAssemblyTemplate template = mock(IPSAssemblyTemplate.class);

    SiteEditionHolder holder = new SiteEditionHolder();
    holder.setSite(site);
    holder.setEdition(edition);
    holder.setContext(context);
    holder.setContextURLRootVar("http://test/");

    when(isFinder.getCurrentOrEditLocator("101")).thenReturn(contentLocator);
    // First call resolves the content locator, second the folder locator
    // (PSLocator has no value equality, so sequence + captor assertions are used).
    when(gmgr.makeGuid(any(PSLocator.class))).thenReturn(contentGuid, folderGuid);
    when(siteLookup.LookUpSiteEdition("301")).thenReturn(holder);
    when(context.getName()).thenReturn("previewContext");
    when(itemTemplate.findTemplate(site, contentGuid)).thenReturn(template);
    when(linkBuilder.buildLinkUrl(site, template, contentGuid, folderGuid, context, "http://test/"))
        .thenReturn("http://preview/foo/bar");

    String redirectTo = cut.doPublishForPreview("101", "202", "301");

    assertEquals("http://preview/foo/bar", redirectTo);
    verify(demandSvc).publishAndWait(edition, contentGuid, folderGuid);
    verify(itemTemplate).findTemplate(site, contentGuid);
    ArgumentCaptor<PSLocator> locatorCaptor = ArgumentCaptor.forClass(PSLocator.class);
    verify(gmgr, times(2)).makeGuid(locatorCaptor.capture());
    List<PSLocator> locators = locatorCaptor.getAllValues();
    assertEquals(101, locators.get(0).getId());
    assertEquals(202, locators.get(1).getId());
  }

  private class TestableDemandPreviewController extends DemandPreviewController {

    @Override
    public void setGmgr(IPSGuidManager gmgr) {
      super.setGmgr(gmgr);
    }

    @Override
    public String doPublishForPreview(String contentId, String folderId, String siteId)
        throws PSAssemblyException, TimeoutException, PSException {
      return super.doPublishForPreview(contentId, folderId, siteId);
    }

    @Override
    public void setIsFinder(IPSOItemSummaryFinder isFinder) {
      super.setIsFinder(isFinder);
    }
  }
}
