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
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

import com.percussion.cms.objectstore.PSAction;
import com.percussion.cms.objectstore.PSComponentSummary;
import com.percussion.rest.actions.ActionMenu;
import com.percussion.services.menus.PSActionMenu;
import com.percussion.webservices.ui.IPSUiDesignWs;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.IntFunction;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * {@link ActionMenuAdaptor#findAllowedContentTypes} honors the supplied folder/item scope:
 * creatable types are scoped to the communities of the supplied ids (Percussion has no
 * per-folder type list; the legacy generator scoped by the session community). Null/empty
 * scopes keep the legacy unscoped list; supplied-but-unresolvable scopes fail closed.
 */
@Tag("UnitTest")
class ActionMenuAdaptorContentTypesTest {

  private static final int COMMUNITY_A = 301;
  private static final int COMMUNITY_B = 302;

  @AfterEach
  void tearDown() {
    ActionMenuAdaptor.clearRequestHibernateIndex();
  }

  private static PSActionMenu item(String name) {
    return new PSActionMenu(
        name, name + " label", PSAction.TYPE_MENUITEM, "edit.html", PSAction.HANDLER_SERVER, 0);
  }

  /** Fresh menus per call: scoping prunes converted DTO children in place. */
  private static List<PSActionMenu> freshMenus() {
    PSActionMenu group =
        new PSActionMenu("sub-Assets", "Assets", PSAction.TYPE_MENU, "", PSAction.HANDLER_CLIENT, 0);
    group.setChildren(List.of(item("percFileAsset"), item("rffImage")));
    return List.of(item("percPage"), item("rffFile"), group);
  }

  private static PSComponentSummary summary(int communityId) {
    PSComponentSummary summary = new PSComponentSummary();
    summary.setContentTypeId(101);
    summary.setCommunityId(communityId);
    return summary;
  }

  private static IntFunction<Set<String>> communityTypeNames() {
    return communityId -> {
      if (communityId == COMMUNITY_A) {
        return Set.of("percPage", "percFileAsset");
      }
      if (communityId == COMMUNITY_B) {
        return Set.of("rffImage");
      }
      return Set.of();
    };
  }

  private static ActionMenuAdaptor adaptor(
      Map<Integer, PSComponentSummary> summariesById) {
    return new ActionMenuAdaptor(
        mock(IPSUiDesignWs.class),
        () -> true,
        () -> List.of(),
        ActionMenuAdaptor.DEFAULT_UI_CONTEXTS_CACHE_TTL_MILLIS,
        () -> null,
        () -> List.of(),
        () -> -1,
        ActionMenuAdaptorContentTypesTest::freshMenus,
        summariesById::get,
        communityTypeNames());
  }

  private static List<String> leafNames(List<ActionMenu> menus) {
    List<String> names = new ArrayList<>();
    collectLeafNames(menus, names);
    return names;
  }

  private static void collectLeafNames(List<ActionMenu> menus, List<String> names) {
    if (menus == null) {
      return;
    }
    for (ActionMenu menu : menus) {
      if (menu.getChildren() == null || menu.getChildren().isEmpty()) {
        names.add(menu.getName());
      } else {
        collectLeafNames(menu.getChildren(), names);
      }
    }
  }

  @Test
  void nullScope_returnsLegacyUnscopedMenus() {
    ActionMenuAdaptor adaptor = adaptor(Map.of());

    List<ActionMenu> out = adaptor.findAllowedContentTypes(null);

    assertEquals(
        List.of("percPage", "rffFile", "percFileAsset", "rffImage"), leafNames(out));
  }

  @Test
  void emptyAndNonPositiveScopes_returnLegacyUnscopedMenus() {
    ActionMenuAdaptor adaptor = adaptor(Map.of(101, summary(COMMUNITY_B)));

    assertEquals(
        List.of("percPage", "rffFile", "percFileAsset", "rffImage"),
        leafNames(adaptor.findAllowedContentTypes(new Integer[0])));
    // The REST reader coerces unparsable ids to 0; 0 must read as "no scope", not a folder.
    assertEquals(
        List.of("percPage", "rffFile", "percFileAsset", "rffImage"),
        leafNames(adaptor.findAllowedContentTypes(new Integer[] {0, -3, null})));
  }

  @Test
  void communityAScope_returnsOnlyCommunityATypesAndPrunesGroup() {
    ActionMenuAdaptor adaptor = adaptor(Map.of(501, summary(COMMUNITY_A)));

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {501});

    assertEquals(List.of("percPage", "percFileAsset"), leafNames(out));
    // Structured group survives with only its allowed child.
    assertEquals(2, out.size());
    assertEquals("sub-Assets", out.get(1).getName());
    assertEquals(1, out.get(1).getChildren().size());
    assertEquals("percFileAsset", out.get(1).getChildren().get(0).getName());
  }

  @Test
  void communityBScope_returnsOnlyCommunityBTypes() {
    ActionMenuAdaptor adaptor = adaptor(Map.of(601, summary(COMMUNITY_B)));

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {601});

    assertEquals(List.of("rffImage"), leafNames(out));
  }

  @Test
  void multiCommunityScope_returnsUnionOfExpectedSubsets() {
    ActionMenuAdaptor adaptor =
        adaptor(Map.of(501, summary(COMMUNITY_A), 601, summary(COMMUNITY_B)));

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {501, 601});

    assertEquals(List.of("percPage", "percFileAsset", "rffImage"), leafNames(out));
  }

  @Test
  void unknownScopeOnly_failsClosedEmpty() {
    ActionMenuAdaptor adaptor = adaptor(Map.of());

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {999});

    assertTrue(out.isEmpty());
  }

  @Test
  void unknownPlusKnownScope_usesKnownSubset() {
    ActionMenuAdaptor adaptor = adaptor(Map.of(501, summary(COMMUNITY_A)));

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {999, 501});

    assertEquals(List.of("percPage", "percFileAsset"), leafNames(out));
  }

  @Test
  void loaderFailureForOneId_stillScopesByRemainingIds() {
    Map<Integer, PSComponentSummary> summaries = new HashMap<>();
    summaries.put(501, summary(COMMUNITY_A));
    ActionMenuAdaptor adaptor =
        new ActionMenuAdaptor(
            mock(IPSUiDesignWs.class),
            () -> true,
            () -> List.of(),
            ActionMenuAdaptor.DEFAULT_UI_CONTEXTS_CACHE_TTL_MILLIS,
            () -> null,
            () -> List.of(),
            () -> -1,
            ActionMenuAdaptorContentTypesTest::freshMenus,
            id -> {
              if (id == 999) {
                throw new IllegalStateException("summary down");
              }
              return summaries.get(id);
            },
            communityTypeNames());

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {999, 501});

    assertEquals(List.of("percPage", "percFileAsset"), leafNames(out));
  }

  @Test
  void allCommunityItem_imposesNoConstraint() {
    ActionMenuAdaptor adaptor = adaptor(Map.of(701, summary(0), 601, summary(COMMUNITY_B)));

    List<ActionMenu> out = adaptor.findAllowedContentTypes(new Integer[] {701, 601});

    assertEquals(
        List.of("percPage", "rffFile", "percFileAsset", "rffImage"), leafNames(out));
  }

  @Test
  void menuSupplierFailure_returnsEmpty() {
    ActionMenuAdaptor adaptor =
        new ActionMenuAdaptor(
            mock(IPSUiDesignWs.class),
            () -> true,
            () -> List.of(),
            ActionMenuAdaptor.DEFAULT_UI_CONTEXTS_CACHE_TTL_MILLIS,
            () -> null,
            () -> List.of(),
            () -> -1,
            () -> {
              throw new IllegalStateException("helper down");
            },
            id -> summary(COMMUNITY_A),
            communityTypeNames());

    assertTrue(adaptor.findAllowedContentTypes(new Integer[] {501}).isEmpty());
    assertTrue(adaptor.findAllowedContentTypes(null).isEmpty());
  }

  @Test
  void normalizeScopeIds_dropsNonPositiveAndDuplicates() {
    assertEquals(List.of(), ActionMenuAdaptor.normalizeScopeIds(null));
    assertEquals(List.of(), ActionMenuAdaptor.normalizeScopeIds(new Integer[0]));
    assertEquals(
        List.of(5, 7),
        ActionMenuAdaptor.normalizeScopeIds(new Integer[] {0, 5, -1, null, 5, 7, 5}));
  }

  @Test
  void filterMenusByContentTypeNames_isCaseInsensitiveAndFailsClosedOnEmptyAllowlist() {
    ActionMenu page = new ActionMenu();
    page.setName("percPage");
    ActionMenu file = new ActionMenu();
    file.setName("percFileAsset");

    assertEquals(
        List.of(page),
        ActionMenuAdaptor.filterMenusByContentTypeNames(
            List.of(page, file), Set.of("PERCPAGE")));
    assertTrue(
        ActionMenuAdaptor.filterMenusByContentTypeNames(List.of(page), Set.of()).isEmpty());
    assertTrue(
        ActionMenuAdaptor.filterMenusByContentTypeNames(null, Set.of("percPage")).isEmpty());
  }
}
