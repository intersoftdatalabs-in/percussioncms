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

package com.percussion.rest.sso;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Dry-run outcome for sample OIDC claims or SAML attributes against one stored provider (#9241,
 * #9564, parent #8977).
 *
 * <p>For OIDC, evaluation mirrors OIDC sign-in claim mapping: a configured {@code usernameClaim}
 * is tried first, then {@code preferred_username}, then the email claim (only when {@code
 * email_verified} is boolean {@code true} and the address is well-formed), then {@code sub}. For
 * SAML, evaluation mirrors SAML sign-in: the account selector is the configured stable
 * attribute's single usable value, otherwise the NameID; the email and display name resolve from
 * the standard assertion attributes; role mappings match multi-valued attributes
 * case-insensitively. Claim-role mappings canonicalize against the defined CMS roles exactly as
 * at sign-in. Evaluating a preview mutates no user, role, or configuration state.
 */
@XmlRootElement(name = "SsoClaimMappingPreviewResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Claim-mapping dry-run preview outcome")
public class SsoClaimMappingPreviewResult {

  private String id;
  private SsoProviderType type;
  private String resolvedUserName;
  private String userNameSource;
  private String resolvedEmail;
  private String resolvedDisplayName;
  private Boolean emailVerified;
  private String effectiveUsernameClaim;
  private String effectiveEmailClaim;
  private String effectiveGroupsClaim;
  private String effectiveStableAttribute;
  private List<String> groupValues = new ArrayList<>();
  private List<String> matchedRoles = new ArrayList<>();
  private List<String> unmatchedRoles = new ArrayList<>();
  private List<SsoClaimMappingOutcome> mappings = new ArrayList<>();
  private Boolean rolesCanonicalized;
  private List<String> messages = new ArrayList<>();

  public SsoClaimMappingPreviewResult() {}

  @Schema(description = "Provider id previewed")
  public String getId() {
    return id;
  }

  public void setId(String id) {
    this.id = id;
  }

  @Schema(description = "Provider type (OIDC or SAML)")
  public SsoProviderType getType() {
    return type;
  }

  public void setType(SsoProviderType type) {
    this.type = type;
  }

  @Schema(
      description =
          "CMS user name the sample claims resolve to, or null when no usable name is present")
  public String getResolvedUserName() {
    return resolvedUserName;
  }

  public void setResolvedUserName(String resolvedUserName) {
    this.resolvedUserName = resolvedUserName;
  }

  @Schema(
      description =
          "Resolution source: OIDC usernameClaim, preferred_username, verifiedEmail, or sub;"
              + " SAML stableAttribute or nameId; null when unresolved")
  public String getUserNameSource() {
    return userNameSource;
  }

  public void setUserNameSource(String userNameSource) {
    this.userNameSource = userNameSource;
  }

  @Schema(
      description =
          "Email address sign-in would store/use: present only when email_verified is boolean"
              + " true and the address is well-formed; null otherwise")
  public String getResolvedEmail() {
    return resolvedEmail;
  }

  public void setResolvedEmail(String resolvedEmail) {
    this.resolvedEmail = resolvedEmail;
  }

  @Schema(
      description =
          "SAML providers only: display name sign-in would store for JIT provisioning, resolved"
              + " from the standard display-name attributes; null otherwise")
  public String getResolvedDisplayName() {
    return resolvedDisplayName;
  }

  public void setResolvedDisplayName(String resolvedDisplayName) {
    this.resolvedDisplayName = resolvedDisplayName;
  }

  @Schema(
      description =
          "OIDC only: true only when the sample email_verified claim is JSON boolean true")
  public Boolean getEmailVerified() {
    return emailVerified;
  }

  public void setEmailVerified(Boolean emailVerified) {
    this.emailVerified = emailVerified;
  }

  @Schema(description = "Username claim actually consulted first (configured or default)")
  public String getEffectiveUsernameClaim() {
    return effectiveUsernameClaim;
  }

  public void setEffectiveUsernameClaim(String effectiveUsernameClaim) {
    this.effectiveUsernameClaim = effectiveUsernameClaim;
  }

  @Schema(description = "Email claim actually consulted (configured or default)")
  public String getEffectiveEmailClaim() {
    return effectiveEmailClaim;
  }

  public void setEffectiveEmailClaim(String effectiveEmailClaim) {
    this.effectiveEmailClaim = effectiveEmailClaim;
  }

  @Schema(description = "Groups claim whose values are reported in groupValues")
  public String getEffectiveGroupsClaim() {
    return effectiveGroupsClaim;
  }

  public void setEffectiveGroupsClaim(String effectiveGroupsClaim) {
    this.effectiveGroupsClaim = effectiveGroupsClaim;
  }

  @Schema(
      description =
          "SAML providers only: effective stable account-selection attribute used by the"
              + " preview (configured override or stored value); null when the NameID maps the"
              + " account")
  public String getEffectiveStableAttribute() {
    return effectiveStableAttribute;
  }

  public void setEffectiveStableAttribute(String effectiveStableAttribute) {
    this.effectiveStableAttribute = effectiveStableAttribute;
  }

  @Schema(
      description =
          "OIDC only: values asserted for the effective groups claim in the sample claims;"
              + " SAML providers report attribute values per mapping instead")
  public List<String> getGroupValues() {
    return groupValues;
  }

  public void setGroupValues(List<String> groupValues) {
    this.groupValues = groupValues != null ? new ArrayList<>(groupValues) : new ArrayList<>();
  }

  @Schema(description = "Canonical CMS roles the sample claims would grant, in mapping order")
  public List<String> getMatchedRoles() {
    return matchedRoles;
  }

  public void setMatchedRoles(List<String> matchedRoles) {
    this.matchedRoles = matchedRoles != null ? new ArrayList<>(matchedRoles) : new ArrayList<>();
  }

  @Schema(description = "Configured role names whose mappings did not match the sample claims")
  public List<String> getUnmatchedRoles() {
    return unmatchedRoles;
  }

  public void setUnmatchedRoles(List<String> unmatchedRoles) {
    this.unmatchedRoles =
        unmatchedRoles != null ? new ArrayList<>(unmatchedRoles) : new ArrayList<>();
  }

  @Schema(description = "Per-mapping outcomes in configured order")
  public List<SsoClaimMappingOutcome> getMappings() {
    return mappings;
  }

  public void setMappings(List<SsoClaimMappingOutcome> mappings) {
    this.mappings = mappings != null ? new ArrayList<>(mappings) : new ArrayList<>();
  }

  @Schema(
      description =
          "True when matched roles were canonicalized against the defined CMS roles; false"
              + " when the role directory was unavailable and names are shown as configured")
  public Boolean getRolesCanonicalized() {
    return rolesCanonicalized;
  }

  public void setRolesCanonicalized(Boolean rolesCanonicalized) {
    this.rolesCanonicalized = rolesCanonicalized;
  }

  @Schema(description = "Human-readable summary messages (never contain secret values)")
  public List<String> getMessages() {
    return messages;
  }

  public void setMessages(List<String> messages) {
    this.messages = messages != null ? new ArrayList<>(messages) : new ArrayList<>();
  }
}
