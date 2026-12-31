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

package com.percussion.apibridge;

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoClaimMappingOutcome;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Shared SAML claim/attribute resolution for sign-in and the Admin dry-run preview (#9564, parent
 * #8977). One implementation serves both paths so a preview can never drift from the SAML login
 * behavior it previews.
 *
 * <p>Attributes arrive as a plain map of attribute name to string values (the assertion's
 * {@code AttributeStatement} at sign-in, the sample-attributes JSON map in a preview). Lookup is
 * exact-name first and then case-insensitive for role/profile attributes, matching the historic
 * sign-in behavior; the stable account-selection attribute is selected by exact name only
 * (#9422) so a differently-cased attribute cannot select an account the administrator did not
 * configure.
 */
final class SsoSamlClaimResolution {

  /** User-name source when the configured stable attribute selected the account (#9564). */
  static final String SOURCE_STABLE_ATTRIBUTE = "stableAttribute";

  /** User-name source when the assertion NameID selected the account (#9564). */
  static final String SOURCE_NAME_ID = "nameId";

  /** Bound for one SAML attribute/profile value, mirroring the sign-in parser. */
  static final int MAX_TEXT_LENGTH = 2048;

  /** Bound for a preserved NameID subject (matches the account-link store subject limit). */
  static final int MAX_NAME_ID_LENGTH = SsoAccountLinkService.MAX_SUBJECT_LENGTH;

  private static final Pattern USER_NAME_PATTERN = Pattern.compile("[A-Za-z0-9._@+|~-]{1,128}");
  private static final Pattern EMAIL_PATTERN =
      Pattern.compile("[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}");

  /** Attribute names commonly carrying the user's display name (sign-in JIT + preview). */
  private static final String[] DISPLAY_NAME_ATTRIBUTES = {
    "displayName",
    "displayname",
    "name",
    "cn",
    "urn:oid:2.16.840.1.113730.3.1.241",
    "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name"
  };

  private SsoSamlClaimResolution() {}

  /** Why a configured stable account-selection attribute could not select an account. */
  enum AccountSelectorProblem {
    /** Configured stable attribute names an email attribute (never selects a CMS user). */
    EMAIL_ATTRIBUTE,
    /** Stable attribute is absent or carries multiple distinct values. */
    MISSING_OR_AMBIGUOUS,
    /** Stable attribute value is overlong or carries control characters. */
    UNUSABLE
  }

  /**
   * Account selection outcome for one assertion/sample. {@code selector} is null when selection
   * failed ({@code problem} non-null) or when no NameID was supplied (preview only). At sign-in
   * a null {@code stableAttribute} always returns the NameID.
   */
  record AccountSelection(String selector, String source, AccountSelectorProblem problem) {}

  /**
   * Resolves the authenticated account selector (#9422): a configured stable attribute must
   * carry exactly one usable value and it is the selector; without one the NameID remains the
   * selector unchanged. Problem outcomes let the caller map to sign-in exceptions or preview
   * warnings without duplicating the rules.
   */
  static AccountSelection resolveAccountSelector(
      String stableAttribute, String nameId, Map<String, List<String>> attributes) {
    String configured = StringUtils.trimToNull(stableAttribute);
    if (configured == null) {
      return new AccountSelection(nameId, nameId == null ? null : SOURCE_NAME_ID, null);
    }
    if (SsoIdpConfigAdaptor.isEmailAttributeName(configured)) {
      return new AccountSelection(null, null, AccountSelectorProblem.EMAIL_ATTRIBUTE);
    }
    // SAML attribute names are case-sensitive: select by the exact configured name only.
    // The case-insensitive helper used for role/profile attributes would let a differently
    // named attribute (e.g. UID for uid) select an account the administrator did not configure.
    List<String> rawValues = attributes == null ? null : attributes.get(configured);
    Set<String> distinctValues = new LinkedHashSet<>();
    if (rawValues != null) {
      for (String raw : rawValues) {
        String value = StringUtils.trimToNull(raw);
        if (value != null) {
          distinctValues.add(value);
        }
      }
    }
    if (distinctValues.size() != 1) {
      return new AccountSelection(null, null, AccountSelectorProblem.MISSING_OR_AMBIGUOUS);
    }
    String value = distinctValues.iterator().next();
    if (value.length() > MAX_NAME_ID_LENGTH || value.chars().anyMatch(c -> c < 0x20 || c == 0x7F)) {
      return new AccountSelection(null, null, AccountSelectorProblem.UNUSABLE);
    }
    return new AccountSelection(value, SOURCE_STABLE_ATTRIBUTE, null);
  }

  /** Whether a value is usable as a CMS user name (same pattern sign-in enforces). */
  static boolean isUsableUserName(String value) {
    if (value == null) {
      return false;
    }
    String candidate = value.trim();
    return !candidate.isEmpty() && USER_NAME_PATTERN.matcher(candidate).matches();
  }

  /**
   * Values asserted for one attribute: exact-name match first, then a case-insensitive match
   * over the remaining assertions (historic SAML sign-in behavior).
   */
  static List<String> valuesForAttribute(Map<String, List<String>> attributes, String name) {
    if (attributes == null || name == null) {
      return List.of();
    }
    List<String> exact = attributes.get(name);
    if (exact != null) {
      return exact;
    }
    for (Map.Entry<String, List<String>> entry : attributes.entrySet()) {
      if (entry.getKey().equalsIgnoreCase(name)) {
        return entry.getValue();
      }
    }
    return List.of();
  }

  /** First bounded value among the candidate attribute names, or {@code null}. */
  static String firstAttribute(Map<String, List<String>> attributes, String[] candidates) {
    for (String candidate : candidates) {
      List<String> values = valuesForAttribute(attributes, candidate);
      if (!values.isEmpty()) {
        String value = StringUtils.trimToNull(values.get(0));
        if (value != null && value.length() <= MAX_TEXT_LENGTH) {
          return value;
        }
      }
    }
    return null;
  }

  /**
   * Email address sign-in would store for JIT provisioning: the first email attribute value that
   * is well-formed. SAML assertions carry no {@code email_verified} claim, so only the shape
   * check applies (mirrors {@code SsoSamlLoginService.provisionNewUser}).
   */
  static String resolveEmail(Map<String, List<String>> attributes) {
    String email = firstAttribute(attributes, SsoIdpConfigAdaptor.EMAIL_ATTRIBUTES);
    if (email != null && EMAIL_PATTERN.matcher(email).matches()) {
      return email;
    }
    return null;
  }

  /** Display name sign-in would store for JIT provisioning, or {@code null}. */
  static String resolveDisplayName(Map<String, List<String>> attributes) {
    return firstAttribute(attributes, DISPLAY_NAME_ATTRIBUTES);
  }

  /**
   * Evaluate claim-role mappings exactly as SAML sign-in does (#8979/#9564): a mapping matches
   * when its source attribute carries a value (the configured external value, when present) and
   * its role name canonicalizes against {@code allRoles}. A {@code null} {@code allRoles} skips
   * canonicalization (role names are reported as configured) — used only when the role directory
   * is unavailable to the preview; sign-in always passes the defined roles.
   */
  static List<SsoClaimMappingOutcome> evaluateMappings(
      List<ClaimRoleMapping> mappings,
      Map<String, List<String>> attributes,
      List<String> allRoles) {
    List<SsoClaimMappingOutcome> outcomes = new ArrayList<>();
    if (mappings == null) {
      return outcomes;
    }
    for (ClaimRoleMapping mapping : mappings) {
      outcomes.add(evaluateMapping(mapping, attributes, allRoles));
    }
    return outcomes;
  }

  private static SsoClaimMappingOutcome evaluateMapping(
      ClaimRoleMapping mapping,
      Map<String, List<String>> attributes,
      List<String> allRoles) {
    SsoClaimMappingOutcome outcome = new SsoClaimMappingOutcome();
    if (mapping == null) {
      outcome.setMatched(false);
      outcome.setReasonCode(SsoOidcClaimResolution.REASON_INCOMPLETE_MAPPING);
      outcome.setReason("Mapping is empty");
      return outcome;
    }
    String attributeName = StringUtils.trimToNull(mapping.getSourceClaim());
    String roleName = StringUtils.trimToNull(mapping.getRoleName());
    String expected = StringUtils.trimToNull(mapping.getExternalValue());
    outcome.setSourceClaim(attributeName);
    outcome.setExternalValue(expected);
    outcome.setRoleName(roleName);
    if (attributeName == null || roleName == null) {
      outcome.setMatched(false);
      outcome.setReasonCode(SsoOidcClaimResolution.REASON_INCOMPLETE_MAPPING);
      outcome.setReason("Every mapping needs a source claim and a CMS role");
      return outcome;
    }
    List<String> values = valuesForAttribute(attributes, attributeName);
    outcome.setClaimValues(values);
    if (values.isEmpty()) {
      outcome.setMatched(false);
      outcome.setReasonCode(SsoOidcClaimResolution.REASON_CLAIM_ABSENT);
      outcome.setReason("Attribute '" + attributeName + "' is absent or empty in the sample attributes");
      return outcome;
    }
    boolean valueMatches =
        expected == null
            || values.stream()
                .anyMatch(value -> value != null && value.trim().equals(expected));
    if (!valueMatches) {
      outcome.setMatched(false);
      outcome.setReasonCode(SsoOidcClaimResolution.REASON_VALUE_MISMATCH);
      outcome.setReason(
          "Attribute '" + attributeName + "' does not contain the required value '" + expected + "'");
      return outcome;
    }
    String canonical =
        allRoles == null ? roleName : SsoOidcClaimResolution.canonicalRoleName(allRoles, roleName);
    if (canonical == null) {
      outcome.setMatched(false);
      outcome.setReasonCode(SsoOidcClaimResolution.REASON_UNKNOWN_ROLE);
      outcome.setReason("CMS role '" + roleName + "' is not a defined role");
      return outcome;
    }
    outcome.setMatched(true);
    outcome.setRoleName(canonical);
    return outcome;
  }

  /** Canonical (defined-casing) CMS roles granted by the matched outcomes, in mapping order. */
  static List<String> matchedRoles(List<SsoClaimMappingOutcome> outcomes) {
    return SsoOidcClaimResolution.matchedRoles(outcomes);
  }

  /** Configured role names whose mappings did not match, deduplicated in mapping order. */
  static List<String> unmatchedRoles(List<SsoClaimMappingOutcome> outcomes) {
    return SsoOidcClaimResolution.unmatchedRoles(outcomes);
  }
}
