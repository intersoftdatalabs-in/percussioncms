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

package com.percussion.sitemanage.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.services.sitemgr.IPSSite;
import com.percussion.share.service.IPSDataService;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.sitemanage.dao.IPSiteDao;
import com.percussion.sitemanage.dao.IPSSitePublishDao;
import com.percussion.sitemanage.data.PSSiteSummary;
import com.percussion.sitemanage.service.impl.PSSiteDataService;
import java.lang.reflect.Field;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Hermetic restoration of the {@code Disabled} stub (#9282 Batch E): {@link PSSiteDataService}
 * lookup contracts that do not need the full Spring hub — {@code findByPath} (found / not-found /
 * null), {@code findByLegacySiteId} (found / missing / blank), and publishing-root delegation.
 * Uses the established mock-shell + {@code thenCallRealMethod} pattern (constructor skipped,
 * collaborator fields injected reflectively); {@code findAll} listing semantics are pinned by
 * {@code PSSiteDataServiceFindAllTest}.
 */
@Tag("UnitTest")
class PSSiteDataServiceTest {

  private IPSiteDao siteDao;
  private IPSSitePublishDao sitePublishDao;
  private PSSiteDataService service;

  @BeforeEach
  void setUp() throws Exception {
    siteDao = mock(IPSiteDao.class);
    sitePublishDao = mock(IPSSitePublishDao.class);
    service = mock(PSSiteDataService.class);
    setField(service, "siteDao", siteDao);
    setField(service, "sitePublishDao", sitePublishDao);
    // any() (not anyString()) so the null-path guard in the real method is exercised.
    when(service.findByPath(org.mockito.ArgumentMatchers.any())).thenCallRealMethod();
    when(service.findByLegacySiteId(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyBoolean()))
        .thenCallRealMethod();
    when(service.getBasePublishingRoot(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString()))
        .thenCallRealMethod();
    when(service.getDefaultPublishingRoot(org.mockito.ArgumentMatchers.any(IPSSite.class), org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.anyString()))
        .thenCallRealMethod();
  }

  @Test
  void findByPathReturnsDaoSummary() throws Exception {
    PSSiteSummary summary = summary("Demo");
    when(siteDao.findByPath("//Sites/Demo")).thenReturn(summary);
    assertSame(summary, service.findByPath("//Sites/Demo"));
  }

  @Test
  void findByPathThrowsNotFoundWithPathInMessage() {
    when(siteDao.findByPath("//Sites/Missing")).thenReturn(null);
    var ex =
        assertThrows(
            IPSDataService.DataServiceNotFoundException.class,
            () -> service.findByPath("//Sites/Missing"));
    assertTrue(ex.getMessage().contains("//Sites/Missing"), ex.getMessage());
  }

  @Test
  void findByPathRejectsNullPath() {
    assertThrows(PSValidationException.class, () -> service.findByPath(null));
  }

  @Test
  void findByLegacySiteIdReturnsDaoSummary() throws Exception {
    PSSiteSummary summary = summary("Legacy");
    when(siteDao.findByLegacySiteId("42", true)).thenReturn(summary);
    assertSame(summary, service.findByLegacySiteId("42", true));
  }

  @Test
  void findByLegacySiteIdThrowsLoadWhenDaoMisses() {
    when(siteDao.findByLegacySiteId("42", false)).thenReturn(null);
    var ex =
        assertThrows(
            IPSDataService.DataServiceLoadException.class,
            () -> service.findByLegacySiteId("42", false));
    assertTrue(ex.getMessage().contains("42"), ex.getMessage());
  }

  @Test
  void findByLegacySiteIdRejectsBlankId() {
    assertThrows(PSValidationException.class, () -> service.findByLegacySiteId(" ", true));
  }

  @Test
  void publishingRootsDelegateToPublishDao() throws Exception {
    when(sitePublishDao.getPublishingBase("/pub", "Demo")).thenReturn("/pub/Demo");
    assertEquals("/pub/Demo", service.getBasePublishingRoot("/pub", "Demo"));

    IPSSite site = mock(IPSSite.class);
    when(site.getName()).thenReturn("Demo");
    when(sitePublishDao.getPublishingDeliveryRoot("Demo", "perc", "/delivery")).thenReturn("/delivery/Demo");
    assertEquals("/delivery/Demo", service.getDefaultPublishingRoot(site, "perc", "/delivery"));
    verify(sitePublishDao).getPublishingDeliveryRoot("Demo", "perc", "/delivery");
  }

  private static PSSiteSummary summary(String name) {
    PSSiteSummary sum = new PSSiteSummary();
    sum.setName(name);
    return sum;
  }

  private static void setField(Object target, String name, Object value) throws Exception {
    Field field = PSSiteDataService.class.getDeclaredField(name);
    field.setAccessible(true);
    field.set(target, value);
  }
}
