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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.rest.actionpage.ActionPageInfo;
import com.percussion.rest.actionpage.ActionPagePlacement;
import java.util.List;
import org.apache.commons.collections.MultiHashMap;
import org.apache.commons.collections.MultiMap;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
class ActionPageAdaptorTest {

  private static final int CONTENT_ID = 42;

  private static PSComponentSummary summary(int communityId, long contentTypeId) {
    PSComponentSummary sum = mock(PSComponentSummary.class);
    when(sum.getName()).thenReturn("My Item");
    when(sum.getCommunityId()).thenReturn(communityId);
    when(sum.getContentTypeId()).thenReturn(contentTypeId);
    return sum;
  }

  private static MultiMap siteMap() {
    MultiMap map = new MultiHashMap();
    map.put("Site A", "/Sites/SiteA/folder");
    map.put("*", "/Assets/loose");
    return map;
  }

  private static ActionPageAdaptor adaptor(
      PSComponentSummary sum, MultiMap placements, List<String> heldRoles, List<String> communityRoles, Long templateId) {
    return new ActionPageAdaptor(
        id -> id == CONTENT_ID ? sum : null,
        id -> placements,
        name -> "Site A".equals(name) ? 7L : null,
        path -> path.endsWith("/folder") ? 10 : 11,
        (contentTypeId, siteId) -> templateId,
        communityId -> communityRoles,
        () -> heldRoles);
  }

  @Test
  void missingItemReturnsNull() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), siteMap(), List.of(), List.of(), null);

    assertNull(adaptor.getItemInfo(99, null, null));
  }

  @Test
  void accessIsGrantedWhenCommunityRoleIsHeldIgnoringCase() {
    ActionPageAdaptor adaptor =
        adaptor(
            summary(5, 100L),
            siteMap(),
            List.of("admin"),
            List.of("Admin"),
            null);

    assertTrue(adaptor.getItemInfo(CONTENT_ID, null, null).isAccessible());
  }

  @Test
  void accessIsDeniedWhenNoCommunityRoleIsHeld() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), siteMap(), List.of("author"), List.of("admin"), null);

    assertFalse(adaptor.getItemInfo(CONTENT_ID, null, null).isAccessible());
  }

  @Test
  void accessIsDeniedWhenUserHasNoRoles() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), siteMap(), List.of(), List.of("admin"), null);

    assertFalse(adaptor.getItemInfo(CONTENT_ID, null, null).isAccessible());
  }

  @Test
  void placementsResolveSiteAndFolderIdsAndKeepNoSitePlacement() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), siteMap(), List.of("admin"), List.of("admin"), null);

    ActionPageInfo info = adaptor.getItemInfo(CONTENT_ID, null, null);

    assertEquals(2, info.getPlacements().size());
    ActionPagePlacement noSite = info.getPlacements().get(0);
    assertEquals("*", noSite.getSiteName());
    assertNull(noSite.getSiteId());
    assertEquals("/Assets/loose", noSite.getFolderPath());
    assertEquals(11, noSite.getFolderId());

    ActionPagePlacement siteA = info.getPlacements().get(1);
    assertEquals("Site A", siteA.getSiteName());
    assertEquals(7L, siteA.getSiteId());
    assertEquals("/Sites/SiteA/folder", siteA.getFolderPath());
    assertEquals(10, siteA.getFolderId());
  }

  @Test
  void defaultTemplateResolvedOnlyWithSiteAndFolderContext() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), siteMap(), List.of("admin"), List.of("admin"), 99L);

    assertNull(adaptor.getItemInfo(CONTENT_ID, null, null).getDefaultTemplateId());
    assertNull(adaptor.getItemInfo(CONTENT_ID, 7L, null).getDefaultTemplateId());
    assertEquals(99L, adaptor.getItemInfo(CONTENT_ID, 7L, 10).getDefaultTemplateId());
  }

  @Test
  void inaccessibleItemDoesNotLeakPlacementsOrTemplate() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), siteMap(), List.of(), List.of("admin"), 99L);

    ActionPageInfo info = adaptor.getItemInfo(CONTENT_ID, 7L, 10);

    assertFalse(info.isAccessible());
    assertTrue(info.getPlacements().isEmpty());
    assertNull(info.getDefaultTemplateId());
  }

  @Test
  void noPlacementsYieldsEmptyList() {
    ActionPageAdaptor adaptor =
        adaptor(summary(5, 100L), new MultiHashMap(), List.of(), List.of(), null);

    assertTrue(adaptor.getItemInfo(CONTENT_ID, null, null).getPlacements().isEmpty());
  }
}
