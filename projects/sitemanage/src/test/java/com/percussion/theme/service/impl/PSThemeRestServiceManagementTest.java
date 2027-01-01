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
package com.percussion.theme.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.share.service.IPSDataService.DataServiceDeleteException;
import com.percussion.share.service.IPSDataService.DataServiceLoadException;
import com.percussion.share.service.IPSDataService.DataServiceSaveException;
import com.percussion.share.service.IPSDataService.PSThemeNotFoundException;
import com.percussion.theme.data.PSRichTextCustomStyle;
import com.percussion.theme.data.PSTheme;
import com.percussion.theme.data.PSThemeSummary;
import com.percussion.theme.data.PSThemeSummaryList;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Method;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * REST contract coverage for the theme management endpoints in {@link PSThemeRestService}
 * (issue #9822, parent #8960): summary list, CSS load, the legacy GET create endpoints (from an
 * existing theme and from the default theme), delete, and custom rich-text styles. Each endpoint
 * delegates to {@link PSThemeService}; the create/delete/load surfaces that declare checked
 * exceptions keep them unwrapped (same as before #9822) while the wrapped ones map failures to a
 * {@link WebApplicationException} carrying the service message.
 */
class PSThemeRestServiceManagementTest {

  private PSThemeService themeService;
  private PSThemeRestService restService;

  @BeforeEach
  void setUp() {
    themeService = mock(PSThemeService.class);
    restService = new PSThemeRestService(themeService);
  }

  @Test
  void findAllDelegatesAndReturnsThemeSummaryList() {
    var summary = new PSThemeSummary();
    summary.setName("perc-default");
    when(themeService.findAll()).thenReturn(List.of(summary));

    PSThemeSummaryList result = restService.findAll();

    assertEquals(1, result.size());
    assertSame(summary, result.get(0));
    verify(themeService).findAll();
  }

  @Test
  void findAllMapsRuntimeFailureToWebApplicationException() {
    when(themeService.findAll()).thenThrow(new RuntimeException("theme root unreadable"));

    var ex = assertThrows(WebApplicationException.class, () -> restService.findAll());

    assertEquals("theme root unreadable", ex.getMessage());
  }

  @Test
  void loadDelegatesAndMapsFailures() throws Exception {
    var theme = new PSTheme();
    theme.setTheme("t1");
    theme.setCSS("body { color: red; }");
    when(themeService.load("t1")).thenReturn(theme);

    assertSame(theme, restService.load("t1"));
    verify(themeService).load("t1");

    when(themeService.load("bad")).thenThrow(new DataServiceLoadException("cannot load: bad"));
    var loadEx = assertThrows(WebApplicationException.class, () -> restService.load("bad"));
    assertEquals("cannot load: bad", loadEx.getMessage());

    when(themeService.load("missing"))
        .thenThrow(new PSThemeNotFoundException("theme not found: missing"));
    var missingEx =
        assertThrows(WebApplicationException.class, () -> restService.load("missing"));
    assertEquals("theme not found: missing", missingEx.getMessage());
  }

  @Test
  void createFromExistingDelegatesAndMapsFailures() throws Exception {
    var created = new PSThemeSummary();
    created.setName("copy");
    when(themeService.create("copy", "orig")).thenReturn(created);

    PSThemeSummary result = restService.create("copy", "orig");

    assertSame(created, result);
    verify(themeService).create("copy", "orig");

    when(themeService.create("copy2", "orig"))
        .thenThrow(new DataServiceSaveException("copy failed"));
    var saveEx =
        assertThrows(
            WebApplicationException.class, () -> restService.create("copy2", "orig"));
    assertEquals("copy failed", saveEx.getMessage());

    when(themeService.create("copy3", "missing"))
        .thenThrow(new PSThemeNotFoundException("theme not found: missing"));
    var missingEx =
        assertThrows(
            WebApplicationException.class, () -> restService.create("copy3", "missing"));
    assertEquals("theme not found: missing", missingEx.getMessage());
  }

  @Test
  void createFromDefaultDelegates() throws Exception {
    var created = new PSThemeSummary();
    created.setName("fresh");
    when(themeService.createFromDefault("fresh")).thenReturn(created);

    PSThemeSummary result = restService.createFromDefault("fresh");

    assertSame(created, result);
    verify(themeService).createFromDefault("fresh");
  }

  @Test
  void deleteDelegatesAndPropagatesDeclaredFailures() throws Exception {
    restService.delete("old");
    verify(themeService).delete("old");

    doThrow(new PSThemeNotFoundException("delete target missing"))
        .when(themeService)
        .delete("bad");
    var missingEx = assertThrows(PSThemeNotFoundException.class, () -> restService.delete("bad"));
    assertEquals("delete target missing", missingEx.getMessage());

    doThrow(new DataServiceDeleteException("cannot delete"))
        .when(themeService)
        .delete("locked");
    var deleteEx =
        assertThrows(DataServiceDeleteException.class, () -> restService.delete("locked"));
    assertEquals("cannot delete", deleteEx.getMessage());
  }

  @Test
  void getRichTextCustomStylesWrapsServiceList() {
    var style = new PSRichTextCustomStyle();
    style.setClassName("perc-body-text-1");
    style.setClassLabel("Body text 1");
    when(themeService.getRichTextCustomStyles()).thenReturn(List.of(style));

    List<PSRichTextCustomStyle> result = restService.getRichTextCustomStyles();

    assertEquals(1, result.size());
    assertSame(style, result.get(0));
    verify(themeService).getRichTextCustomStyles();
  }

  @Test
  void themeManagementEndpointsKeepDocumentedRoutesAndLegacyGetCreateContract() throws Exception {
    assertRoute("findAll", GET.class, "/summary/all");
    assertRoute("load", GET.class, "/css/{name}", String.class);
    assertRoute(
        "create", GET.class, "/create/{newTheme}/{existingTheme}", String.class, String.class);
    assertRoute("createFromDefault", GET.class, "/create/{newTheme}", String.class);
    assertRoute("delete", DELETE.class, "/delete/{theme}", String.class);
    assertRoute("getRichTextCustomStyles", GET.class, "/customstyles");

    // The create endpoints must stay GET: the legacy Design gallery and the
    // WebUI theme client both call them with GET (issue #9822).
    Method create = PSThemeRestService.class.getMethod("create", String.class, String.class);
    Method createFromDefault =
        PSThemeRestService.class.getMethod("createFromDefault", String.class);
    assertNull(create.getAnnotation(jakarta.ws.rs.POST.class));
    assertNull(createFromDefault.getAnnotation(jakarta.ws.rs.POST.class));
    assertNotNull(create.getAnnotation(GET.class));
    assertNotNull(createFromDefault.getAnnotation(GET.class));
  }

  private <A extends java.lang.annotation.Annotation> void assertRoute(
      String name, Class<A> httpMethod, String path, Class<?>... params) throws Exception {
    Method method = PSThemeRestService.class.getMethod(name, params);
    assertNotNull(method.getAnnotation(httpMethod), name + " must carry the expected HTTP method");
    Path pathAnnotation = method.getAnnotation(Path.class);
    assertNotNull(pathAnnotation, name + " must declare a @Path");
    assertEquals(path, pathAnnotation.value(), name + " route mismatch");
    assertTrue(
        PSThemeRestService.class.getAnnotation(Path.class).value().equals("/theme"),
        "PSThemeRestService root path must stay /theme");
  }
}
