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
/*
 * test.percussion.pso.preview MultiSiteResolutionControllerTest.java
 *
 * @author DavidBenua
 *
 */
package test.percussion.pso.preview;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.percussion.pso.preview.MultiSiteResolutionController;
import com.percussion.pso.preview.PreviewLocation;
import com.percussion.pso.preview.SiteFolderFinder;
import com.percussion.pso.preview.SiteFolderLocation;
import com.percussion.pso.preview.UrlBuilder;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.system.utils.IPSHtmlParameters;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.servlet.ModelAndView;

/**
 * @author DavidBenua
 */
@ExtendWith(MockitoExtension.class)
public class MultiSiteResolutionControllerTest {
  private static final Logger log = LogManager.getLogger(MultiSiteResolutionControllerTest.class);
  MultiSiteResolutionController cut;
  MockHttpServletRequest req;
  MockHttpServletResponse resp;
  @Mock IPSGuidManager gmgr;
  @Mock IPSAssemblyService asm;
  @Mock SiteFolderFinder finder;
  @Mock UrlBuilder builder;

  /**
   * @throws Exception
   */
  @BeforeEach
  public void setUp() {
    cut = new MultiSiteResolutionController();
    req = new MockHttpServletRequest();
    req.setMethod("POST");
    resp = new MockHttpServletResponse();
    MultiSiteResolutionController.setGmgr(gmgr);
    MultiSiteResolutionController.setAsm(asm);
    cut.setSiteFolderFinder(finder);
    cut.setUrlBuilder(builder);
    // Spring's AbstractController defaults to GET only; the servlet bean definitions
    // declare supportedMethods GET,POST, which these POST fixtures require.
    cut.setSupportedMethods(new String[] {"GET", "POST"});
  }

  @AfterEach
  public void tearDown() {
    MultiSiteResolutionController.setGmgr(null);
    MultiSiteResolutionController.setAsm(null);
  }

  private SiteFolderLocation location(String siteName, String folderPath) {
    SiteFolderLocation location = new SiteFolderLocation();
    // SiteFolderLocation.getSiteName() delegates to the site; use a real mock site
    // so the production getter path is exercised.
    com.percussion.services.sitemgr.IPSSite site = mock(com.percussion.services.sitemgr.IPSSite.class);
    when(site.getName()).thenReturn(siteName);
    location.setSite(site);
    location.setFolderPath(folderPath);
    return location;
  }

  /**
   * Happy path: resolves the template, finds every site-folder location, builds a preview url per
   * location and exposes them (sorted by site name) on the model.
   */
  @Test
  public final void testHandleRequestInternalHttpServletRequestHttpServletResponse()
      throws Exception {
    req.addParameter(IPSHtmlParameters.SYS_TEMPLATE, "55");
    req.addParameter(IPSHtmlParameters.SYS_CONTENTID, "1");
    req.addParameter(IPSHtmlParameters.SYS_FOLDERID, "2");

    SiteFolderLocation locB = location("bSite", "//Sites/b");
    SiteFolderLocation locA = location("aSite", "//Sites/a");
    when(finder.findSiteFolderLocations("1", "2", null)).thenReturn(List.of(locB, locA));

    IPSGuid templateGuid = mock(IPSGuid.class);
    // loadTemplate(IPSGuid, boolean) returns the concrete PSAssemblyTemplate.
    PSAssemblyTemplate template = mock(PSAssemblyTemplate.class);
    when(gmgr.makeGuid(55L, PSTypeEnum.TEMPLATE)).thenReturn(templateGuid);
    when(asm.loadTemplate(templateGuid, false)).thenReturn(template);
    when(template.getName()).thenReturn("myTemplate");

    when(builder.buildUrl(eq(template), anyMap(), eq(locA), eq(false)))
        .thenReturn("http://preview/a");
    when(builder.buildUrl(eq(template), anyMap(), eq(locB), eq(false)))
        .thenReturn("http://preview/b");

    ModelAndView mav = cut.handleRequest(req, resp);

    assertNotNull(mav);
    @SuppressWarnings({"unchecked", "rawtypes"})
    List<PreviewLocation> previews = (List<PreviewLocation>) mav.getModel().get("previews");
    assertNotNull(previews);
    assertEquals(2, previews.size());
    // Production sorts previews by site name, then path.
    assertEquals("aSite", previews.get(0).getSiteName());
    assertEquals("//Sites/a", previews.get(0).getPath());
    assertEquals("http://preview/a", previews.get(0).getUrl());
    assertEquals("bSite", previews.get(1).getSiteName());
    assertEquals("//Sites/b", previews.get(1).getPath());
    assertEquals("http://preview/b", previews.get(1).getUrl());

    verify(builder).buildUrl(eq(template), anyMap(), eq(locA), eq(false));
    verify(builder).buildUrl(eq(template), anyMap(), eq(locB), eq(false));
  }
}
