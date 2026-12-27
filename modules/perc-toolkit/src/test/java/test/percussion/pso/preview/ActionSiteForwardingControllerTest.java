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
 * test.percussion.pso.preview ActionSiteForwardingControllerTest.java
 *
 * @author DavidBenua
 *
 */
package test.percussion.pso.preview;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.percussion.pso.preview.AbstractMenuController;
import com.percussion.pso.preview.ActionSiteForwardingController;
import com.percussion.pso.preview.PreviewLocation;
import com.percussion.pso.preview.SiteFolderFinder;
import com.percussion.pso.preview.SiteFolderLocation;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.system.utils.IPSHtmlParameters;
import com.percussion.webservices.security.IPSSecurityWs;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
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
import org.springframework.web.servlet.view.RedirectView;

/**
 * @author DavidBenua
 */
@ExtendWith(MockitoExtension.class)
public class ActionSiteForwardingControllerTest {
  private static final Logger log = LogManager.getLogger(ActionSiteForwardingControllerTest.class);

  @Mock IPSAssemblyService asm;
  @Mock IPSSecurityWs secws;
  @Mock SiteFolderFinder finder;

  ActionSiteForwardingController cut;
  MockHttpServletRequest req;
  MockHttpServletResponse resp;

  /**
   * @throws Exception
   */
  @BeforeEach
  public void setUp() {
    cut = new ActionSiteForwardingController();
    ActionSiteForwardingController.setAsm(asm);
    AbstractMenuController.setSecws(secws);
    cut.setSiteFolderFinder(finder);

    req = new MockHttpServletRequest();
    req.setMethod("POST");
    resp = new MockHttpServletResponse();
    cut.setViewName("myView");
    cut.setBaseUrl("myBaseUrl");
    // Spring's AbstractController defaults to GET only; the servlet bean definitions
    // declare supportedMethods GET,POST, which these POST fixtures require.
    cut.setSupportedMethods(new String[] {"GET", "POST"});
  }

  @AfterEach
  public void tearDown() {
    AbstractMenuController.setAsm(null);
    AbstractMenuController.setSecws(null);
  }

  private SiteFolderLocation locationFor(IPSSite site) {
    SiteFolderLocation location = new SiteFolderLocation();
    location.setSite(site);
    location.setFolderid(2);
    return location;
  }

  /**
   * When the request already carries a site id, the controller redirects straight to the base
   * url without resolving any site folders.
   */
  @Test
  public final void testHandleRequestWithSiteId() throws Exception {
    req.addParameter(IPSHtmlParameters.SYS_CONTENTID, "1");
    req.addParameter(IPSHtmlParameters.SYS_FOLDERID, "2");
    req.addParameter(IPSHtmlParameters.SYS_SITEID, "99");

    ModelAndView mav = cut.handleRequest(req, resp);

    assertNotNull(mav);
    assertInstanceOf(RedirectView.class, mav.getView());
    assertEquals("myBaseUrl", ((RedirectView) mav.getView()).getUrl());
    assertEquals("99", mav.getModel().get(IPSHtmlParameters.SYS_SITEID));
    verifyNoInteractions(finder);
  }

  /**
   * When the item is found on exactly one site, the controller redirects to the base url with that
   * site id added to the parameters.
   */
  @Test
  public final void testHandleRequestOneSite() throws Exception {
    req.addParameter(IPSHtmlParameters.SYS_CONTENTID, "1");
    req.addParameter(IPSHtmlParameters.SYS_FOLDERID, "2");

    IPSSite site = mock(IPSSite.class);
    when(site.getSiteId()).thenReturn(11L);
    when(site.getName()).thenReturn("onlySite");
    when(finder.findSiteFolderLocations("1", "2", "")).thenReturn(List.of(locationFor(site)));

    ModelAndView mav = cut.handleRequest(req, resp);

    assertNotNull(mav);
    assertInstanceOf(RedirectView.class, mav.getView());
    assertEquals("myBaseUrl", ((RedirectView) mav.getView()).getUrl());
    assertEquals("11", mav.getModel().get(IPSHtmlParameters.SYS_SITEID));
    verify(finder).findSiteFolderLocations("1", "2", "");
  }

  /**
   * When the item is found on multiple sites, the controller renders the configured view with one
   * preview location per site instead of redirecting.
   */
  @Test
  public final void testHandleRequestInternalTwoSites() throws Exception {
    req.addParameter(IPSHtmlParameters.SYS_CONTENTID, "1");
    req.addParameter(IPSHtmlParameters.SYS_FOLDERID, "2");

    IPSSite siteA = mock(IPSSite.class);
    when(siteA.getSiteId()).thenReturn(11L);
    when(siteA.getName()).thenReturn("aSite");
    IPSSite siteB = mock(IPSSite.class);
    when(siteB.getSiteId()).thenReturn(22L);
    when(siteB.getName()).thenReturn("bSite");
    when(finder.findSiteFolderLocations("1", "2", ""))
        .thenReturn(List.of(locationFor(siteA), locationFor(siteB)));

    ModelAndView mav = cut.handleRequest(req, resp);

    assertNotNull(mav);
    assertEquals("myView", mav.getViewName());
    @SuppressWarnings("unchecked")
    List<PreviewLocation> previews = (List<PreviewLocation>) mav.getModel().get("previews");
    assertNotNull(previews);
    assertEquals(2, previews.size());

    Set<String> siteNames = new HashSet<>();
    Set<String> urls = new HashSet<>();
    for (PreviewLocation preview : previews) {
      siteNames.add(preview.getSiteName());
      urls.add(preview.getUrl());
      assertTrue(preview.getUrl().startsWith("myBaseUrl"), preview.getUrl());
      assertTrue(preview.getUrl().contains(IPSHtmlParameters.SYS_SITEID + "="), preview.getUrl());
    }
    assertEquals(Set.of("aSite", "bSite"), siteNames);
    assertTrue(urls.stream().anyMatch(url -> url.contains("sys_siteid=11")), urls.toString());
    assertTrue(urls.stream().anyMatch(url -> url.contains("sys_siteid=22")), urls.toString());
  }
}
