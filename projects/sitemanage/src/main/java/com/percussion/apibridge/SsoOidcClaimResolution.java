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

import com.percussion.rest.sso.ClaimRoleMapping;
import com.percussion.rest.sso.SsoClaimMappingOutcome;
import com.percussion.rest.sso.SsoIdpConfig;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.apache.commons.lang3.StringUtils;

/**
 * Shared OIDC claim mapping for sign-in and the Admin dry-run preview (#9241, parent #8977).
 *
 * <p>One implementation serves both paths so a preview can never drift from the login behavior
 * it previews. Claim values arrive as a plain map ({@code JWTClaimsSet.getClaims()} at sign-in,
 * the sample-claims JSON map in a preview) holding strings, booleans, and string collections.
 *
 * <p>Resolution order, preserving the historical defaults exactly when the claim-name overrides
 * are blank (#9241): a configured {@code usernameClaim} first, then {@code preferred_username},
 * then the email claim ({@code emailClaim} override or {@code email}) — but only when {@code
 * email_verified} is JSON boolean {@code true} and the address is well-formed (fail-closed: an
 * unverified email never selects an account) — then {@code sub}. The resolved email follows the
 * same email-claim + verified rule that sign-in uses for JIT account email storage. The {@code
 * sub} step applies only when the subject is itself a usable CMS user name (#9417): opaque
 * subjects never resolve to a user name here (so they can never become a JIT account name) —
 * at sign-in they are carried through account-link/linking resolution in {@code
 * SsoOidcLoginService} instead, which validates only the effective CMS user name.
 */
final class SsoOidcClaimResolution {

  /** Reason codes for unmatched preview mappings (the UI localizes them via TMX, #9241). */
  static final String REASON_CLAIM_ABSENT = "CLAIM_ABSENT";
  static final String REASON_VALUE_MISMATCH = "VALUE_MISMATCH";
  static final String REASON_UNKNOWN_ROLE = "UNKNOWN_ROLE";
  static final String REASON_INCOMPLETE_MAPPING = "INCOMPLETE_MAPPING";

  static final String SOURCE_USERNAME_CLAIM = "usernameClaim";
  static final String SOURCE_PREFERRED_USERNAME = "preferred_username";
  static final String SOURCE_VERIFIED_EMAIL = "verifiedEmail";
  static final String SOURCE_SUB = "sub";

  private static final Pattern USER_NAME_PATTERN = Pattern.compile("[A-Za-z0-9._@+|~-]{1,128}");
  private static final Pattern EMAIL_PATTERN =
      Pattern.compile("[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,253}");

  private SsoOidcClaimResolution() {}

  /** User-name resolution outcome; both fields {@code null} when no usable name is present. */
  record UserNameResolution(String userName, String source) {}

  /** Effective username claim: configured override trimmed, or the historical default. */
  static String effectiveUsernameClaim(String configured) {
    String trimmed = StringUtils.trimToNull(configured);
    return trimmed != null ? trimmed : SsoIdpConfig.DEFAULT_USERNAME_CLAIM;
  }

  /** Effective email claim: configured override trimmed, or the historical default. */
  static String effectiveEmailClaim(String configured) {
    String trimmed = StringUtils.trimToNull(configured);
    return trimmed != null ? trimmed : SsoIdpConfig.DEFAULT_EMAIL_CLAIM;
  }

  /** Effective groups claim: configured override trimmed, or the historical default. */
  static String effectiveGroupsClaim(String configured) {
    String trimmed = StringUtils.trimToNull(configured);
    return trimmed != null ? trimmed : SsoIdpConfig.DEFAULT_GROUPS_CLAIM;
  }

  /**
   * Resolve the CMS user name from claims. A non-blank {@code usernameClaim} override is tried
   * first; the remaining chain is exactly the pre-#9241 resolution. When the override names an
   * email claim (the configured email claim or {@code email}), the verified-email guard applies
   * to that branch too, so an unverified address can never select an account through the
   * override either (Codex P1, #9241).
   */
  static UserNameResolution resolveUserName(
      Map<String, ?> claims, String usernameClaim, String emailClaim) {
    String configured = StringUtils.trimToNull(usernameClaim);
    if (configured != null) {
      String fromOverride = claimAsString(claims, configured);
      // Fail-closed (Codex P1, #9241): pointing the username override at an email claim
      // (the configured email claim, or the standard email claim) must not bypass the
      // verified-email safeguard — an unverified email address never selects an account.
      if (configured.equals(effectiveEmailClaim(emailClaim))
          || configured.equals(SsoIdpConfig.DEFAULT_EMAIL_CLAIM)) {
        String verified = resolveEmail(claims, configured);
        if (verified != null) {
          return new UserNameResolution(verified, SOURCE_VERIFIED_EMAIL);
        }
      } else if (isUsableUserName(fromOverride)) {
        return new UserNameResolution(fromOverride.trim(), SOURCE_USERNAME_CLAIM);
      }
    }
    String preferred = claimAsString(claims, SsoIdpConfig.DEFAULT_USERNAME_CLAIM);
    if (isUsableUserName(preferred)) {
      return new UserNameResolution(preferred.trim(), SOURCE_PREFERRED_USERNAME);
    }
    String verifiedEmail = resolveEmail(claims, emailClaim);
    if (verifiedEmail != null) {
      return new UserNameResolution(verifiedEmail, SOURCE_VERIFIED_EMAIL);
    }
    String sub = claimAsString(claims, "sub");
    if (isUsableUserName(sub)) {
      return new UserNameResolution(sub.trim(), SOURCE_SUB);
    }
    return new UserNameResolution(null, null);
  }

  /**
   * The email address sign-in would use: the effective email claim's value when {@code
   * email_verified} is boolean {@code true} and the address matches the email pattern, else
   * {@code null} (fail-closed, mirroring the historical JIT email store).
   */
  static String resolveEmail(Map<String, ?> claims, String emailClaim) {
    String email = claimAsString(claims, effectiveEmailClaim(emailClaim));
    if (email != null && isEmailVerified(claims) && EMAIL_PATTERN.matcher(email.trim()).matches()) {
      return email.trim();
    }
    return null;
  }

  /** {@code true} only when {@code email_verified} is JSON boolean {@code true}. */
  static boolean isEmailVerified(Map<String, ?> claims) {
    return claims != null && Boolean.TRUE.equals(claims.get("email_verified"));
  }

  static String claimAsString(Map<String, ?> claims, String claimName) {
    if (claims == null || claimName == null) {
      return null;
    }
    Object raw = claims.get(claimName);
    return raw instanceof String value ? value : null;
  }

  /** String values asserted for one claim: a scalar string, or the string items of a collection. */
  static List<String> claimValues(Map<String, ?> claims, String claimName) {
    List<String> values = new ArrayList<>();
    if (claims == null || claimName == null) {
      return values;
    }
    Object raw = claims.get(claimName);
    if (raw instanceof String s) {
      if (StringUtils.isNotBlank(s)) {
        values.add(s.trim());
      }
    } else if (raw instanceof Collection<?> collection) {
      for (Object item : collection) {
        if (item instanceof String s && StringUtils.isNotBlank(s)) {
          values.add(s.trim());
        }
      }
    }
    return values;
  }

  static boolean isUsableUserName(String value) {
    if (value == null) {
      return false;
    }
    String candidate = value.trim();
    return !candidate.isEmpty() && USER_NAME_PATTERN.matcher(candidate).matches();
  }

  /**
   * Evaluate claim-role mappings exactly as sign-in does (#8979): a mapping matches when its
   * source claim carries a value (the configured external value, when present) and its role name
   * canonicalizes against {@code allRoles}. A {@code null} {@code allRoles} skips
   * canonicalization (role names are reported as configured) — used only when the role directory
   * is unavailable to the preview; sign-in always passes the defined roles.
   */
  static List<SsoClaimMappingOutcome> evaluateMappings(
      List<ClaimRoleMapping> mappings, Map<String, ?> claims, List<String> allRoles) {
    List<SsoClaimMappingOutcome> outcomes = new ArrayList<>();
    if (mappings == null) {
      return outcomes;
    }
    for (ClaimRoleMapping mapping : mappings) {
      outcomes.add(evaluateMapping(mapping, claims, allRoles));
    }
    return outcomes;
  }

  private static SsoClaimMappingOutcome evaluateMapping(
      ClaimRoleMapping mapping, Map<String, ?> claims, List<String> allRoles) {
    SsoClaimMappingOutcome outcome = new SsoClaimMappingOutcome();
    if (mapping == null) {
      outcome.setMatched(false);
      outcome.setReasonCode(REASON_INCOMPLETE_MAPPING);
      outcome.setReason("Mapping is empty");
      return outcome;
    }
    String claimName = StringUtils.trimToNull(mapping.getSourceClaim());
    String roleName = StringUtils.trimToNull(mapping.getRoleName());
    String expected = StringUtils.trimToNull(mapping.getExternalValue());
    outcome.setSourceClaim(claimName);
    outcome.setExternalValue(expected);
    outcome.setRoleName(roleName);
    if (claimName == null || roleName == null) {
      outcome.setMatched(false);
      outcome.setReasonCode(REASON_INCOMPLETE_MAPPING);
      outcome.setReason("Every mapping needs a source claim and a CMS role");
      return outcome;
    }
    List<String> values = claimValues(claims, claimName);
    outcome.setClaimValues(values);
    if (values.isEmpty()) {
      outcome.setMatched(false);
      outcome.setReasonCode(REASON_CLAIM_ABSENT);
      outcome.setReason("Claim '" + claimName + "' is absent or empty in the sample claims");
      return outcome;
    }
    boolean valueMatches =
        expected == null || values.stream().anyMatch(value -> value.trim().equals(expected));
    if (!valueMatches) {
      outcome.setMatched(false);
      outcome.setReasonCode(REASON_VALUE_MISMATCH);
      outcome.setReason(
          "Claim '" + claimName + "' does not contain the required value '" + expected + "'");
      return outcome;
    }
    String canonical = allRoles == null ? roleName : canonicalRoleName(allRoles, roleName);
    if (canonical == null) {
      outcome.setMatched(false);
      outcome.setReasonCode(REASON_UNKNOWN_ROLE);
      outcome.setReason("CMS role '" + roleName + "' is not a defined role");
      return outcome;
    }
    outcome.setMatched(true);
    outcome.setRoleName(canonical);
    return outcome;
  }

  /** Canonical (defined-casing) CMS roles granted by the matched outcomes, in mapping order. */
  static List<String> matchedRoles(List<SsoClaimMappingOutcome> outcomes) {
    Set<String> roles = new LinkedHashSet<>();
    if (outcomes != null) {
      for (SsoClaimMappingOutcome outcome : outcomes) {
        if (outcome != null
            && Boolean.TRUE.equals(outcome.getMatched())
            && StringUtils.isNotBlank(outcome.getRoleName())) {
          roles.add(outcome.getRoleName().trim());
        }
      }
    }
    return new ArrayList<>(roles);
  }

  /** Configured role names whose mappings did not match, deduplicated in mapping order. */
  static List<String> unmatchedRoles(List<SsoClaimMappingOutcome> outcomes) {
    Set<String> roles = new LinkedHashSet<>();
    Set<String> seenLower = new LinkedHashSet<>();
    if (outcomes != null) {
      for (SsoClaimMappingOutcome outcome : outcomes) {
        if (outcome == null || Boolean.TRUE.equals(outcome.getMatched())) {
          continue;
        }
        String roleName = StringUtils.trimToNull(outcome.getRoleName());
        if (roleName != null && seenLower.add(roleName.toLowerCase(Locale.ROOT))) {
          roles.add(roleName);
        }
      }
    }
    return new ArrayList<>(roles);
  }

  static String canonicalRoleName(List<String> allRoles, String candidate) {
    if (allRoles == null || candidate == null) {
      return null;
    }
    for (String role : allRoles) {
      if (role != null && role.trim().equalsIgnoreCase(candidate)) {
        return role.trim();
      }
    }
    return null;
  }
}
