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

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.preferences.UserPreference;
import com.percussion.server.PSPersistentProperty;
import com.percussion.server.PSUserSession;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import jakarta.ws.rs.NotFoundException;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

/**
 * DELETE {@code /preferences/} contract for {@link PreferencesAdaptor} (#9920, parent #4530).
 *
 * <p>The old implementation checked {@code session.getUserProperties().contains(pref)} against
 * the {@code sys_session} cache using a {@code UserPreference} object, so it never matched and
 * DELETE always returned 404 — Content Explorer "Reset view defaults" could not clear server
 * keys. These tests pin matching by persisted row identity (name/category/context).
 */
@ExtendWith(MockitoExtension.class)
@Tag("UnitTest")
class PreferencesAdaptorDeleteTest {

  @Mock private IPSCmsObjectMgr objectMgr;
  @Mock private PSUserSession session;

  private PreferencesAdaptor adaptor() {
    return new PreferencesAdaptor(objectMgr, () -> session);
  }

  private static UserPreference pref(String name, String category, String context) {
    UserPreference pref = new UserPreference();
    pref.setName(name);
    pref.setCategory(category);
    pref.setContext(context);
    pref.setValue("");
    pref.setUserName("Admin");
    return pref;
  }

  @Test
  void deletesMatchingStoredPropertyByNameCategoryAndContext() {
    PSPersistentProperty stored =
        new PSPersistentProperty(
            "Admin",
            "perc.explorer.detailDensity.v1",
            "content_explorer",
            "private",
            "\"compact\"");
    when(session.getRealAuthenticatedUserEntry()).thenReturn("Admin");
    when(objectMgr.findPersistentPropertiesByName("Admin")).thenReturn(List.of(stored));

    adaptor().deletePreference(pref("PERC.EXPLORER.DETAILDENSITY.V1", "content_explorer", "private"));

    verify(objectMgr).deletePersistentProperty(stored);
  }

  @Test
  void defaultsBlankCategoryAndContextToResourceDefaults() {
    PSPersistentProperty stored =
        new PSPersistentProperty(
            "Admin", "developer.defaultObjectAclTemplate", "sys_preferences", "private", "{}");
    when(session.getRealAuthenticatedUserEntry()).thenReturn("Admin");
    when(objectMgr.findPersistentPropertiesByName("Admin")).thenReturn(List.of(stored));

    adaptor().deletePreference(pref("developer.defaultObjectAclTemplate", " ", ""));

    verify(objectMgr).deletePersistentProperty(stored);
  }

  @Test
  void throwsNotFoundWhenKeyAbsent() {
    when(session.getRealAuthenticatedUserEntry()).thenReturn("Admin");
    when(objectMgr.findPersistentPropertiesByName("Admin")).thenReturn(List.of());

    assertThrows(
        NotFoundException.class,
        () -> adaptor().deletePreference(pref("missing.pref", "content_explorer", "private")));
    verify(objectMgr, never()).deletePersistentProperty(any());
  }

  @Test
  void doesNotDeleteSameNameInDifferentCategory() {
    PSPersistentProperty stored =
        new PSPersistentProperty(
            "Admin", "perc.explorer.detailDensity.v1", "sys_preferences", "private", "\"compact\"");
    when(session.getRealAuthenticatedUserEntry()).thenReturn("Admin");
    when(objectMgr.findPersistentPropertiesByName("Admin")).thenReturn(List.of(stored));

    assertThrows(
        NotFoundException.class,
        () ->
            adaptor()
                .deletePreference(
                    pref("perc.explorer.detailDensity.v1", "content_explorer", "private")));
    verify(objectMgr, never()).deletePersistentProperty(any());
  }

  @Test
  void throwsNotFoundForBlankPreferenceName() {
    assertThrows(NotFoundException.class, () -> adaptor().deletePreference(pref(" ", null, null)));
    verify(objectMgr, never()).findPersistentPropertiesByName(any());
  }
}
