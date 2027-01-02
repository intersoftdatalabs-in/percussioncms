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

// REFACTORED: CP-JAVA11

package com.percussion.apibridge;

import com.percussion.rest.errors.UnexpectedException;
import com.percussion.rest.preferences.IPreferenceAdaptor;
import com.percussion.rest.preferences.UserPreference;
import com.percussion.rest.preferences.UserPreferenceList;
import com.percussion.server.PSRequest;
import com.percussion.server.PSUserSession;
import com.percussion.services.legacy.IPSCmsObjectMgr;
import com.percussion.servlets.PSSecurityFilter;
import com.percussion.system.utils.PSSiteManageBean;
import jakarta.ws.rs.NotFoundException;
import java.util.function.Supplier;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;

/** Adaptor for user preferences management in Percussion CMS. */
@PSSiteManageBean
public class PreferencesAdaptor implements IPreferenceAdaptor {

  private static final Logger log = LogManager.getLogger(PreferencesAdaptor.class);

  /** Resource defaults applied on save when category/context are blank. */
  private static final String DEFAULT_CATEGORY = "sys_preferences";

  private static final String DEFAULT_CONTEXT = "private";

  private final IPSCmsObjectMgr objectMgr;
  private final Supplier<PSUserSession> sessionSupplier;

  /** Default constructor for servlet / Spring instantiation. */
  public PreferencesAdaptor() {
    this(null, PreferencesAdaptor::currentSession);
  }

  /**
   * Test / explicit-wiring constructor.
   *
   * @param objectMgr CMS object manager used for preference persistence
   */
  @Autowired
  PreferencesAdaptor(IPSCmsObjectMgr objectMgr) {
    this(objectMgr, PreferencesAdaptor::currentSession);
  }

  /**
   * Test / explicit-wiring constructor with a session supplier.
   *
   * @param objectMgr CMS object manager used for preference persistence
   * @param sessionSupplier supplies the current user session
   */
  PreferencesAdaptor(IPSCmsObjectMgr objectMgr, Supplier<PSUserSession> sessionSupplier) {
    this.objectMgr = objectMgr;
    this.sessionSupplier = sessionSupplier;
  }

  @Override
  public UserPreferenceList getAllUserPreferences() {
    var session = getSession();
    var userPrefs =
        objectMgr.findPersistentPropertiesByName(session.getRealAuthenticatedUserEntry());
    return ApiUtils.convertUserProperties(userPrefs);
  }

  @Override
  public UserPreferenceList saveAllUserPreferences(UserPreferenceList prefs) {
    var session = getSession();
    try {
      for (var pref : prefs) {
        objectMgr.savePersistentPropertyMeta(ApiUtils.convertUserPreferenceToMeta(pref));
        objectMgr.savePersistentProperty(ApiUtils.convertUserPreference(pref));
      }
      return this.getAllUserPreferences();
    } catch (Exception e) {
      log.error("An error occurred when updating user preferences.", e);
      throw new UnexpectedException();
    }
  }

  @Override
  public UserPreference loadPreference(String preference) {
    var session = getSession();
    var userPrefs =
        objectMgr.findPersistentPropertiesByName(session.getRealAuthenticatedUserEntry());
    // convertPSPersistentProperty (via convertUserProperty) must copy PROPERTYVALUE —
    // omitting value made GET /preferences/{name} return empty payloads and dropped
    // Developer default ACL RUNTIME_VISIBLE on reload (#2948).
    return userPrefs.stream()
        .filter(p -> p.getName().equalsIgnoreCase(preference))
        .findFirst()
        .map(ApiUtils::convertUserProperty)
        .orElseThrow(NotFoundException::new);
  }

  @Override
  public UserPreference savePreference(UserPreference pref) {
    var session = getSession();
    var p = ApiUtils.convertUserPreference(pref);
    var pm = ApiUtils.convertUserPreferenceToMeta(pref);

    objectMgr.savePersistentPropertyMeta(pm);
    objectMgr.savePersistentProperty(p);

    return ApiUtils.convertPSPersistentProperty(p);
  }

  /**
   * Delete a stored preference for the signed-in user.
   *
   * <p>The old check used {@code session.getUserProperties().contains(pref)}: the
   * session cache only holds {@code sys_session} properties, and
   * {@code PSPersistentProperty.equals(UserPreference)} is always false — so DELETE
   * always returned 404 and preference keys could never be cleared (Content Explorer
   * "Reset view defaults", #9920). Match the persisted row by name (case-insensitive,
   * like {@link #loadPreference}), category, and context, then delete that attached row.
   */
  @Override
  public void deletePreference(UserPreference pref) {
    if (pref == null || pref.getName() == null || pref.getName().trim().isEmpty()) {
      throw new NotFoundException();
    }
    var session = getSession();
    String expectedName = pref.getName().trim();
    String expectedCategory = normalizeOrDefault(pref.getCategory(), DEFAULT_CATEGORY);
    String expectedContext = normalizeOrDefault(pref.getContext(), DEFAULT_CONTEXT);
    var userPrefs =
        objectMgr.findPersistentPropertiesByName(session.getRealAuthenticatedUserEntry());
    var match =
        userPrefs.stream()
            .filter(p -> p.getName() != null && p.getName().equalsIgnoreCase(expectedName))
            .filter(
                p -> normalizeOrDefault(p.getCategory(), DEFAULT_CATEGORY).equals(expectedCategory))
            .filter(p -> normalizeOrDefault(p.getContext(), DEFAULT_CONTEXT).equals(expectedContext))
            .findFirst();
    if (match.isEmpty()) {
      throw new NotFoundException();
    }
    objectMgr.deletePersistentProperty(match.get());
  }

  private static String normalizeOrDefault(String value, String fallback) {
    return value == null || value.trim().isEmpty() ? fallback : value.trim();
  }

  private static PSUserSession currentSession() {
    PSRequest req = PSSecurityFilter.getCurrentRequest();
    return req.getUserSession();
  }

  private PSUserSession getSession() {
    return sessionSupplier.get();
  }
}
