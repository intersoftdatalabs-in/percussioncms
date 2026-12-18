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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.Guid;
import com.percussion.services.catalog.IPSCatalogSummary;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.filter.IPSFilterService;
import com.percussion.services.filter.IPSItemFilterRuleDef;
import com.percussion.services.filter.data.PSItemFilter;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.system.IPSSystemDesignWs;
import jakarta.ws.rs.WebApplicationException;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * #8402 item filter copy/rename: Admin-only; copy persists a new filter with source rules;
 * rename loads locked, sets the new name, and saves. Duplicate target name is 409; missing
 * source is null (404 at the resource).
 */
@Tag("UnitTest")
class ItemFilterAdaptorCopyRenameTest {

  private IPSFilterService filterService;
  private IPSSystemDesignWs designWs;
  private ItemFilterAdaptor adaptor;
  private IPSGuid guid;
  private IPSGuid copyGuid;

  @BeforeEach
  void setUp() {
    com.percussion.utils.request.PSRequestInfo.resetRequestInfo();
    com.percussion.utils.request.PSRequestInfo.initRequestInfo(new HashMap<String, Object>());
    com.percussion.utils.request.PSRequestInfo.setRequestInfo(
        com.percussion.utils.request.PSRequestInfo.KEY_JSESSIONID, "test-session");
    com.percussion.utils.request.PSRequestInfo.setRequestInfo(
        com.percussion.utils.request.PSRequestInfo.KEY_USER, "Admin");
    filterService = mock(IPSFilterService.class);
    designWs = mock(IPSSystemDesignWs.class);
    adaptor = new ItemFilterAdaptor(filterService, designWs, () -> true);
    guid = new PSGuid(PSTypeEnum.ITEM_FILTER, 42L);
    copyGuid = new PSGuid(PSTypeEnum.ITEM_FILTER, 43L);
    when(designWs.findItemFilters(any())).thenReturn(Collections.emptyList());
  }

  @AfterEach
  void tearDown() {
    com.percussion.utils.request.PSRequestInfo.resetRequestInfo();
  }

  @Test
  void copy_createsAndSavesWithSourceRules() throws Exception {
    PSItemFilter source = stubFilter("preview", "source filter", guid);
    IPSItemFilterRuleDef ruleDef = mock(IPSItemFilterRuleDef.class);
    when(ruleDef.getRuleName()).thenReturn("sys_filterByPublishDate");
    when(ruleDef.getGUID()).thenReturn(new PSGuid(PSTypeEnum.ITEM_FILTER, 8L));
    when(ruleDef.getParams()).thenReturn(Map.of("maxAge", "30"));
    when(source.getRuleDefs()).thenReturn(Set.of(ruleDef));
    when(filterService.findAllFilters()).thenReturn(List.of(source));

    PSItemFilter copy = stubFilter("previewCopy", "source filter", copyGuid);
    when(designWs.createItemFilters(eq(List.of("previewCopy")), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(copy));
    when(filterService.loadFilter(eq(copyGuid))).thenReturn(copy);
    when(filterService.createRuleDef(eq("sys_filterByPublishDate"), any())).thenReturn(ruleDef);

    com.percussion.rest.itemfilter.ItemFilter out = adaptor.copyItemFilter("preview", "previewCopy");

    assertEquals("previewCopy", out.getName());
    verify(designWs).createItemFilters(eq(List.of("previewCopy")), eq("test-session"), eq("Admin"));
    @SuppressWarnings("unchecked")
    ArgumentCaptor<List<PSItemFilter>> saved = ArgumentCaptor.forClass(List.class);
    verify(designWs).saveItemFilters(saved.capture(), eq(true), eq("test-session"), eq("Admin"));
    assertEquals(1, saved.getValue().size());
    verify(filterService).createRuleDef(eq("sys_filterByPublishDate"), eq(Map.of("maxAge", "30")));
  }

  @Test
  void copy_duplicateTarget_is409() throws Exception {
    PSItemFilter source = stubFilter("preview", "d", guid);
    when(filterService.findAllFilters()).thenReturn(List.of(source));
    IPSCatalogSummary existing = mock(IPSCatalogSummary.class);
    when(existing.getName()).thenReturn("taken");
    when(designWs.findItemFilters(eq("taken"))).thenReturn(List.of(existing));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.copyItemFilter("preview", "taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).createItemFilters(anyList(), any(), any());
  }

  @Test
  void copy_missingSource_returnsNull() {
    when(filterService.findAllFilters()).thenReturn(Collections.emptyList());
    assertNull(adaptor.copyItemFilter("missing", "newCopy"));
    verify(designWs, never()).createItemFilters(anyList(), any(), any());
  }

  @Test
  void copy_invalidName_is400() {
    assertThrows(IllegalArgumentException.class, () -> adaptor.copyItemFilter("preview", "has space"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.copyItemFilter("preview", "  "));
    verify(designWs, never()).createItemFilters(anyList(), any(), any());
  }

  @Test
  void rename_setsNameSavesAndReloads() throws Exception {
    PSItemFilter source = stubFilter("preview", "d", guid);
    PSItemFilter domain = stubFilter("renamedPreview", "d", guid);
    when(filterService.findAllFilters()).thenReturn(List.of(source));
    when(designWs.loadItemFilters(eq(List.of(guid)), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(domain));
    when(filterService.loadFilter(eq(guid))).thenReturn(domain);

    com.percussion.rest.itemfilter.ItemFilter out =
        adaptor.renameItemFilter("preview", "renamedPreview");

    assertEquals("renamedPreview", out.getName());
    verify(domain).setName("renamedPreview");
    verify(designWs)
        .saveItemFilters(eq(List.of(domain)), eq(true), eq("test-session"), eq("Admin"));
  }

  @Test
  void rename_duplicateTarget_is409() throws Exception {
    PSItemFilter source = stubFilter("preview", "d", guid);
    when(filterService.findAllFilters()).thenReturn(List.of(source));
    IPSCatalogSummary existing = mock(IPSCatalogSummary.class);
    when(existing.getName()).thenReturn("taken");
    when(designWs.findItemFilters(eq("taken"))).thenReturn(List.of(existing));

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameItemFilter("preview", "taken"));
    assertEquals(409, ex.getResponse().getStatus());
    verify(designWs, never()).loadItemFilters(anyList(), eq(true), eq(false), any(), any());
  }

  @Test
  void rename_caseOnlyChange_skipsUniquenessAndSaves() throws Exception {
    PSItemFilter source = stubFilter("preview", "d", guid);
    PSItemFilter domain = stubFilter("Preview", "d", guid);
    when(filterService.findAllFilters()).thenReturn(List.of(source));
    when(designWs.loadItemFilters(eq(List.of(guid)), eq(true), eq(false), eq("test-session"), eq("Admin")))
        .thenReturn(List.of(domain));
    when(filterService.loadFilter(eq(guid))).thenReturn(domain);

    com.percussion.rest.itemfilter.ItemFilter out = adaptor.renameItemFilter("preview", "Preview");

    assertEquals("Preview", out.getName());
    verify(domain).setName("Preview");
  }

  @Test
  void rename_missingSource_returnsNull() throws Exception {
    when(filterService.findAllFilters()).thenReturn(Collections.emptyList());
    assertNull(adaptor.renameItemFilter("missing", "newName"));
    verify(designWs, never()).loadItemFilters(anyList(), eq(true), eq(false), any(), any());
  }

  @Test
  void rename_nonAdmin_is403() {
    ItemFilterAdaptor nonAdmin = new ItemFilterAdaptor(filterService, designWs, () -> false);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> nonAdmin.renameItemFilter("preview", "x"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  private PSItemFilter stubFilter(String name, String description, IPSGuid filterGuid) {
    PSItemFilter filter = mock(PSItemFilter.class);
    when(filter.getName()).thenReturn(name);
    when(filter.getDescription()).thenReturn(description);
    when(filter.getGUID()).thenReturn(filterGuid);
    when(filter.getLegacyAuthtypeId()).thenReturn(null);
    when(filter.getParentFilter()).thenReturn(null);
    when(filter.getRuleDefs()).thenReturn(new HashSet<>());
    return filter;
  }
}
