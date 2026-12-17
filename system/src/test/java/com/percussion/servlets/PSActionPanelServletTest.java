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
package com.percussion.servlets;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.apache.commons.collections.MultiHashMap;
import org.apache.commons.collections.MultiMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Query-contract URLs the Action Panel dispatcher sends to the React SPA. */
@Tag("UnitTest")
class PSActionPanelServletTest {

  @Test
  void actionPageUrlCarriesItemFolderAndSite() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "/Rhythmyx", 42, 10, 7L, false, false, "My Item", "/Rhythmyx/ui/actionpage/panel");

    assertTrue(url.startsWith("/Rhythmyx/cm/app/spa.jsp?entry=actionpage"));
    assertTrue(url.contains("contentId=42"));
    assertTrue(url.contains("folderId=10"));
    assertTrue(url.contains("siteId=7"));
    assertTrue(url.contains("title=My+Item"));
    assertTrue(url.contains("returnUrl=%2FRhythmyx%2Fui%2Factionpage%2Fpanel"));
    assertFalse(url.contains("choose=true"));
    assertFalse(url.contains("noAccess=true"));
  }

  @Test
  void actionPageUrlMarksChooser() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "", 42, null, null, true, false, null, null);

    assertTrue(url.startsWith("/cm/app/spa.jsp?entry=actionpage"));
    assertTrue(url.contains("choose=true"));
    assertFalse(url.contains("folderId="));
    assertFalse(url.contains("siteId="));
    assertFalse(url.contains("title="));
  }

  @Test
  void actionPageUrlMarksNoAccess() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "/Rhythmyx", 42, null, null, false, true, "Secret", null);

    assertTrue(url.contains("noAccess=true"));
    assertTrue(url.contains("title=Secret"));
    assertFalse(url.contains("choose=true"));
  }

  @Test
  void actionPageUrlEncodesSpecialCharacters() {
    String url =
        PSActionPanelServlet.buildActionPageSpaUrl(
            "/Rhythmyx", 1, null, null, false, false, "A & B <c>", null);

    assertTrue(url.contains("title=A+%26+B+%3Cc%3E"));
  }

  @Test
  void assemblyUrlCarriesItemAndTemplate() {
    String url = PSActionPanelServlet.buildAssemblySpaUrl("/Rhythmyx", 42, 99L);

    assertEquals(
        "/Rhythmyx/cm/app/spa.jsp?entry=assembly&contentId=42&templateId=99", url);
  }

  @Test
  void validateRequestParametersAcceptsNumericValuesAndBlanks() {
    PSActionPanelServlet.validateRequestParameters("42", null, null);
    PSActionPanelServlet.validateRequestParameters("42", "", "");
    PSActionPanelServlet.validateRequestParameters("42", "10", "7");
  }

  @Test
  void validateRequestParametersRejectsMissingOrNonNumericContentId() {
    IllegalArgumentException missing =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSActionPanelServlet.validateRequestParameters(null, null, null));
    assertEquals("sys_contentid is required and must be numeric", missing.getMessage());

    IllegalArgumentException nonNumeric =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSActionPanelServlet.validateRequestParameters("abc", null, null));
    assertEquals("sys_contentid is required and must be numeric", nonNumeric.getMessage());
  }

  @Test
  void validateRequestParametersRejectsNonNumericFolderAndSite() {
    IllegalArgumentException folder =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSActionPanelServlet.validateRequestParameters("42", "abc", null));
    assertEquals("sys_folderid must be numeric", folder.getMessage());

    IllegalArgumentException site =
        assertThrows(
            IllegalArgumentException.class,
            () -> PSActionPanelServlet.validateRequestParameters("42", null, "abc"));
    assertEquals("sys_siteid must be numeric", site.getMessage());
  }

  @Test
  void parseIdHelpersReturnNullForBlankValues() {
    assertNull(PSActionPanelServlet.parseIntegerOrNull(null));
    assertNull(PSActionPanelServlet.parseIntegerOrNull(""));
    assertNull(PSActionPanelServlet.parseIntegerOrNull("   "));
    assertNull(PSActionPanelServlet.parseLongOrNull(null));
    assertNull(PSActionPanelServlet.parseLongOrNull(""));
    assertNull(PSActionPanelServlet.parseLongOrNull("   "));
  }

  @Test
  void parseIdHelpersParseNumericValues() {
    assertEquals(Integer.valueOf(10), PSActionPanelServlet.parseIntegerOrNull("10"));
    assertEquals(Long.valueOf(7L), PSActionPanelServlet.parseLongOrNull("7"));
  }

  @Test
  void buildReturnUrlIncludesQueryStringWhenPresent() {
    HttpServletRequest request = mock(HttpServletRequest.class);
    when(request.getRequestURI()).thenReturn("/Rhythmyx/ui/actionpage/panel");
    when(request.getQueryString()).thenReturn("sys_contentid=42&sys_folderid=10");

    assertEquals(
        "/Rhythmyx/ui/actionpage/panel?sys_contentid=42&sys_folderid=10",
        PSActionPanelServlet.buildReturnUrl(request));
  }

  @Test
  void buildReturnUrlOmitsQuestionMarkWithoutQueryString() {
    HttpServletRequest request = mock(HttpServletRequest.class);
    when(request.getRequestURI()).thenReturn("/Rhythmyx/ui/actionpage/panel");
    when(request.getQueryString()).thenReturn(null);

    assertEquals(
        "/Rhythmyx/ui/actionpage/panel", PSActionPanelServlet.buildReturnUrl(request));
  }

  @Test
  void rememberFolderAndSiteStoresProvidedIdsOnSession() {
    HttpSession session = mock(HttpSession.class);

    PSActionPanelServlet.rememberFolderAndSite(session, "42", 10, 7L);

    verify(session).setAttribute("RxAP_42_folderid", 10);
    verify(session).setAttribute("RxAP_42_siteid", 7L);
  }

  @Test
  void rememberFolderAndSiteSkipsNullIds() {
    HttpSession session = mock(HttpSession.class);

    PSActionPanelServlet.rememberFolderAndSite(session, "42", null, null);

    verify(session, never()).setAttribute(anyString(), any());
  }

  @Test
  void resolvePanelTargetShowsPanelWhenItemHasNoSites() {
    HttpSession session = mock(HttpSession.class);
    MultiMap siteinfo = new MultiHashMap();

    PSActionPanelServlet.PanelTarget target =
        PSActionPanelServlet.resolvePanelTarget(session, "42", siteinfo, null, null);

    assertTrue(target.showPanel());
    assertNull(target.folderId());
    assertNull(target.siteId());
  }

  @Test
  void resolvePanelTargetShowsPanelWhenFolderAndSiteSupplied() {
    HttpSession session = mock(HttpSession.class);
    MultiMap siteinfo = new MultiHashMap();
    siteinfo.put("siteA", "/a");
    siteinfo.put("siteB", "/b");

    PSActionPanelServlet.PanelTarget target =
        PSActionPanelServlet.resolvePanelTarget(session, "42", siteinfo, 10, 7L);

    assertTrue(target.showPanel());
    assertEquals(Integer.valueOf(10), target.folderId());
    assertEquals(Long.valueOf(7L), target.siteId());
  }

  @Test
  void resolvePanelTargetFallsBackToSessionForMultipleSites() {
    HttpSession session = mock(HttpSession.class);
    when(session.getAttribute("RxAP_42_folderid")).thenReturn(10);
    when(session.getAttribute("RxAP_42_siteid")).thenReturn(7L);
    MultiMap siteinfo = new MultiHashMap();
    siteinfo.put("siteA", "/a");
    siteinfo.put("siteB", "/b");

    PSActionPanelServlet.PanelTarget target =
        PSActionPanelServlet.resolvePanelTarget(session, "42", siteinfo, null, null);

    assertTrue(target.showPanel());
    assertEquals(Integer.valueOf(10), target.folderId());
    assertEquals(Long.valueOf(7L), target.siteId());
  }

  @Test
  void resolvePanelTargetHidesPanelWhenMultipleSitesAndNoSessionFolder() {
    HttpSession session = mock(HttpSession.class);
    MultiMap siteinfo = new MultiHashMap();
    siteinfo.put("siteA", "/a");
    siteinfo.put("siteB", "/b");

    PSActionPanelServlet.PanelTarget target =
        PSActionPanelServlet.resolvePanelTarget(session, "42", siteinfo, null, null);

    assertFalse(target.showPanel());
    assertNull(target.folderId());
    assertNull(target.siteId());
  }

  @Test
  void resolvePanelTargetShowsPanelForSingleSiteMultipleFoldersWithFolderId() {
    HttpSession session = mock(HttpSession.class);
    MultiMap siteinfo = new MultiHashMap();
    siteinfo.put("siteA", "/a");
    siteinfo.put("siteA", "/b");

    PSActionPanelServlet.PanelTarget target =
        PSActionPanelServlet.resolvePanelTarget(session, "42", siteinfo, 10, null);

    assertTrue(target.showPanel());
    assertEquals(Integer.valueOf(10), target.folderId());
    assertNull(target.siteId());
  }

  @Test
  void resolvePanelTargetHidesPanelForSingleSiteMultipleFoldersWithoutFolderId() {
    HttpSession session = mock(HttpSession.class);
    MultiMap siteinfo = new MultiHashMap();
    siteinfo.put("siteA", "/a");
    siteinfo.put("siteA", "/b");

    PSActionPanelServlet.PanelTarget target =
        PSActionPanelServlet.resolvePanelTarget(session, "42", siteinfo, null, null);

    assertFalse(target.showPanel());
    assertNull(target.folderId());
    assertNull(target.siteId());
  }

  @Test
  void serviceRejectsNonNumericFolderBeforeDispatch() {
    HttpServletRequest request = mock(HttpServletRequest.class);
    HttpServletResponse response = mock(HttpServletResponse.class);
    when(request.getParameter("sys_contentid")).thenReturn("42");
    when(request.getParameter("sys_folderid")).thenReturn("abc");
    when(request.getParameter("sys_siteid")).thenReturn(null);

    PSActionPanelServlet servlet = new PSActionPanelServlet();
    IllegalArgumentException ex =
        assertThrows(IllegalArgumentException.class, () -> servlet.service(request, response));

    assertEquals("sys_folderid must be numeric", ex.getMessage());
  }
}
