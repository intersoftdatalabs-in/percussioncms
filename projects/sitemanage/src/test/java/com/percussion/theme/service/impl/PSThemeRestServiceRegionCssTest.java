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
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.share.service.IPSDataService.PSThemeNotFoundException;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.theme.data.PSRegionCSS;
import com.percussion.theme.data.PSRegionCssList;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * REST contract coverage for the per-region theme CSS endpoints in {@link PSThemeRestService}
 * (issue #9801): each endpoint delegates to {@link PSThemeService} and maps service failures to a
 * {@link WebApplicationException} carrying the service message, so the SPA receives an actionable
 * error instead of a silent success.
 *
 * <p>Path-injection validation of theme/template/region names lives in {@link PSThemeService} and
 * {@link PSRegionCSSFileService} and is covered by {@code PSThemeServiceSecurityTest} and {@code
 * PSRegionCSSFileServiceSecurityTest}.</p>
 */
class PSThemeRestServiceRegionCssTest {

  private PSThemeService themeService;
  private PSThemeRestService restService;

  @BeforeEach
  void setUp() {
    themeService = mock(PSThemeService.class);
    restService = new PSThemeRestService(themeService);
  }

  @Test
  void getRegionCssDelegatesAndReturnsRule() throws Exception {
    var rule = new PSRegionCSS("outer", "inner");
    rule.setProperties(List.of(new PSRegionCSS.Property("color", "red")));
    when(themeService.getRegionCSS("theme", "tpl", "outer", "inner")).thenReturn(rule);

    assertSame(rule, restService.getRegionCSS("theme", "tpl", "outer", "inner"));
    verify(themeService).getRegionCSS("theme", "tpl", "outer", "inner");
  }

  @Test
  void getRegionCssMapsThemeNotFoundToWebApplicationException() throws Exception {
    when(themeService.getRegionCSS("theme", "tpl", "outer", "inner"))
        .thenThrow(new PSThemeNotFoundException("theme not found: theme"));
    var ex =
        assertThrows(
            WebApplicationException.class,
            () -> restService.getRegionCSS("theme", "tpl", "outer", "inner"));
    assertEquals("theme not found: theme", ex.getMessage());
  }

  @Test
  void saveRegionCssDelegatesAndMapsFailure() throws Exception {
    var rule = new PSRegionCSS("outer", "inner");
    restService.saveRegionCSS("theme", "tpl", rule);
    verify(themeService).saveRegionCSS("theme", "tpl", rule);

    doThrow(new PSThemeNotFoundException("missing theme"))
        .when(themeService)
        .saveRegionCSS("bad", "tpl", rule);
    var ex =
        assertThrows(
            WebApplicationException.class,
            () -> restService.saveRegionCSS("bad", "tpl", rule));
    assertEquals("missing theme", ex.getMessage());
  }

  @Test
  void deleteRegionCssDelegatesAndMapsFailure() throws Exception {
    restService.deleteRegionCSS("theme", "tpl", "outer", "inner");
    verify(themeService).deleteRegionCSS("theme", "tpl", "outer", "inner");

    doThrow(new PSThemeNotFoundException("missing theme"))
        .when(themeService)
        .deleteRegionCSS("bad", "tpl", "outer", "inner");
    var ex =
        assertThrows(
            WebApplicationException.class,
            () -> restService.deleteRegionCSS("bad", "tpl", "outer", "inner"));
    assertEquals("missing theme", ex.getMessage());
  }

  @Test
  void mergeRegionCssDelegatesAndMapsFailure() throws Exception {
    var deleted = new PSRegionCssList();
    deleted.setRegions(List.of(new PSRegionCSS("outer", "inner")));
    restService.mergeRegionCSS("theme", "tpl-id", deleted);
    verify(themeService).mergeRegionCSS("theme", "tpl-id", deleted);

    doThrow(new PSDataServiceException("merge failed"))
        .when(themeService)
        .mergeRegionCSS("bad", "tpl-id", deleted);
    var ex =
        assertThrows(
            WebApplicationException.class,
            () -> restService.mergeRegionCSS("bad", "tpl-id", deleted));
    assertEquals("merge failed", ex.getMessage());
  }

  @Test
  void prepareForEditDelegatesAndMapsFailure() throws Exception {
    restService.prepareForEditRegionCSS("theme", "tpl");
    verify(themeService).prepareForEditRegionCSS("theme", "tpl");

    doThrow(new PSThemeNotFoundException("missing theme"))
        .when(themeService)
        .prepareForEditRegionCSS("bad", "tpl");
    var ex =
        assertThrows(
            WebApplicationException.class,
            () -> restService.prepareForEditRegionCSS("bad", "tpl"));
    assertEquals("missing theme", ex.getMessage());
  }

  @Test
  void clearCacheDelegatesToService() {
    restService.clearCacheRegionCSS("theme", "tpl");
    verify(themeService).clearCacheRegionCSS("theme", "tpl");
  }
}
