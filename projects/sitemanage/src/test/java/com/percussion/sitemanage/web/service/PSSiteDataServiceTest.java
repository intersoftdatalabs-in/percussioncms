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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.sitemanage.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.error.PSNotFoundException;
import com.percussion.share.data.PSEnumVals;
import com.percussion.share.data.PSMapWrapper;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrors;
import com.percussion.sitemanage.data.PSSite;
import com.percussion.sitemanage.data.PSSiteProperties;
import com.percussion.sitemanage.data.PSSiteStatisticsSummary;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.data.PSSiteSummaryList;
import com.percussion.sitemanage.service.impl.PSSiteDataRestService;
import com.percussion.sitemanage.service.impl.PSSiteDataService;
import jakarta.ws.rs.WebApplicationException;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.Mock;
import org.mockito.MockitoAnnotations;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link PSSiteDataRestService}
 * delegation and exception-to-HTTP mapping over a mocked {@link PSSiteDataService}. The
 * allow-list itself is pinned by {@code PSSiteDataRestServiceXssTest} and NavTree-create mapping
 * by {@code PSSiteDataRestServiceSaveNavTest}; here the remaining surface (load/find/findAll/
 * delete/validate/properties/statistics/import passthroughs) is pinned at the REST boundary.
 */
@Tag("UnitTest")
class PSSiteDataServiceTest {

  @Mock private PSSiteDataService siteDataService;

  private PSSiteDataRestService rest;

  @BeforeEach
  void setUp() {
    MockitoAnnotations.openMocks(this);
    rest = new PSSiteDataRestService(siteDataService);
  }

  @Test
  void loadReturnsServiceSite() throws Exception {
    PSSite site = new PSSite();
    site.setName("Demo");
    when(siteDataService.load("Demo")).thenReturn(site);
    assertSame(site, rest.load("Demo"));
  }

  @Test
  void loadMapsNotFoundTo404() throws Exception {
    when(siteDataService.load("Missing"))
        .thenThrow(new IPSDataService.DataServiceNotFoundException("no site"));
    var ex = assertThrows(WebApplicationException.class, () -> rest.load("Missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void loadRejectsUnsafeIdBeforeDelegating() throws Exception {
    var ex = assertThrows(WebApplicationException.class, () -> rest.load("<script>"));
    assertEquals(400, ex.getResponse().getStatus());
    verify(siteDataService, never()).load(any());
  }

  @Test
  void findReturnsSummaryAndMapsLoadFailure() throws Exception {
    PSSiteSummary summary = new PSSiteSummary();
    summary.setName("Demo");
    when(siteDataService.find("Demo")).thenReturn(summary);
    assertSame(summary, rest.find("Demo"));

    when(siteDataService.find("Broken"))
        .thenThrow(new com.percussion.share.dao.IPSGenericDao.LoadException("db down"));
    assertThrows(WebApplicationException.class, () -> rest.find("Broken"));
  }

  @Test
  void findAllWrapsServiceList() {
    PSSiteSummary a = new PSSiteSummary();
    a.setName("A");
    when(siteDataService.findAll(true)).thenReturn(List.of(a));
    PSSiteSummaryList result = rest.findAll(true);
    assertEquals(1, result.size());
    assertSame(a, result.get(0));
    verify(siteDataService).findAll(true);
  }

  @Test
  void deleteDelegatesAndMapsFailureMessage() throws Exception {
    rest.delete("Demo");
    verify(siteDataService).delete("Demo");

    org.mockito.Mockito.doThrow(new PSDataServiceException("cannot delete"))
        .when(siteDataService)
        .delete("Locked");
    var ex = assertThrows(WebApplicationException.class, () -> rest.delete("Locked"));
    assertTrue(ex.getMessage().contains("cannot delete"), ex.getMessage());
  }

  @Test
  void validatePassesThroughAndMapsValidationFailure() throws Exception {
    PSSite site = new PSSite();
    PSValidationErrors errors = mock(PSValidationErrors.class);
    when(siteDataService.validate(site)).thenReturn(errors);
    assertSame(errors, rest.validate(site));

    when(siteDataService.validate(site)).thenThrow(validationEx("bad site"));
    var ex = assertThrows(WebApplicationException.class, () -> rest.validate(site));
    assertTrue(ex.getMessage().contains("bad site"), ex.getMessage());
  }

  @Test
  void choicesAndCopyInfoPassThrough() {
    PSEnumVals choices = new PSEnumVals();
    PSMapWrapper copyInfo = new PSMapWrapper();
    when(siteDataService.getChoices()).thenReturn(choices);
    when(siteDataService.getCopySiteInfo()).thenReturn(copyInfo);
    assertSame(choices, rest.getChoices());
    assertSame(copyInfo, rest.getCopySiteInfo());
  }

  @Test
  void getSitePropertiesPassesThroughAndMapsNotFound() throws Exception {
    PSSiteProperties props = new PSSiteProperties();
    when(siteDataService.getSiteProperties("Demo")).thenReturn(props);
    assertSame(props, rest.getSiteProperties("Demo"));

    when(siteDataService.getSiteProperties("Missing"))
        .thenThrow(new PSNotFoundException("site Missing"));
    assertThrows(WebApplicationException.class, () -> rest.getSiteProperties("Missing"));
  }

  @Test
  void updateSitePropertiesMapsServiceFailureTo500() throws Exception {
    PSSiteProperties props = new PSSiteProperties();
    when(siteDataService.updateSiteProperties(props))
        .thenThrow(new PSDataServiceException("save failed"));
    var ex = assertThrows(WebApplicationException.class, () -> rest.updateSiteProperties(props));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  void statisticsAndImportChecksPassThrough() throws Exception {
    PSSiteStatisticsSummary stats = new PSSiteStatisticsSummary();
    when(siteDataService.getSiteStatistics("Demo")).thenReturn(stats);
    assertSame(stats, rest.getSiteStatistics("Demo"));

    when(siteDataService.isSiteBeingImported("Demo")).thenReturn("job-7");
    assertEquals("job-7", rest.isSiteBeingImported("Demo"));

    PSSite imported = new PSSite();
    when(siteDataService.getImportedSite(42L)).thenReturn(imported);
    assertSame(imported, rest.getImportedSite(42L));
  }

  @Test
  void validateFoldersDelegatesOwnershipOfErrors() throws Exception {
    var req = new com.percussion.sitemanage.data.PSValidateCopyFoldersRequest();
    rest.validateFolders(req);
    verify(siteDataService).validateFolders(req);

    org.mockito.Mockito.doThrow(validationEx("bad folder"))
        .when(siteDataService)
        .validateFolders(req);
    var ex = assertThrows(WebApplicationException.class, () -> rest.validateFolders(req));
    assertTrue(ex.getMessage().contains("bad folder"), ex.getMessage());
  }

  /** {@link PSValidationException} is abstract; an anonymous subclass carries the message. */
  private static PSValidationException validationEx(String message) {
    return new PSValidationException(message) {};
  }
}
