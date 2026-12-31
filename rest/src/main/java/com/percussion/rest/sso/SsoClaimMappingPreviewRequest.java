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
/**
 * Sample-claims / sample-attributes input for the claim-mapping dry-run preview (#9241, #9564,
 * parent #8977). OIDC providers preview sample claims JSON through {@code claimsJson}; SAML
 * providers preview sample assertion attributes JSON through {@code samlAttributesJson}
 * (plus an optional sample {@code nameId}).
 *
 * <p>The preview is strictly read-only: it evaluates the sample claims/attributes against
 * claim-role mappings and the username/email resolution and mutates no user, role, or
 * configuration state.
 *
 * <p>Sample claims and per-preview mappings travel as raw JSON <em>strings</em> ({@code
 * claimsJson}, {@code claimRoleMappingsJson}) rather than bound map/list fields: the production
 * CXF JSON provider does not bind {@code Map} or bean-list fields of this DTO reliably
 * (verified live, #9241 — scalar fields bound but the claims map arrived empty and the mappings
 * list arrived empty), while plain string fields bind under every provider (the SAML
 * metadata-import precedent). The sitemanage adaptor parses and bounds-checks both server-side.
 *
 * <p>The optional override fields are three-state: {@code null} (absent) falls back to the stored
 * provider configuration, while an explicitly supplied value — including a blank string, which
 * restores the historical defaults — is used for this preview only. The same rule applies to
 * {@code claimRoleMappingsJson}: {@code null} uses the stored mappings, a supplied JSON array
 * (even empty) replaces them for this preview. This lets the Admin editor preview unsaved form
 * edits before
 * saving.
 */
@XmlRootElement(name = "SsoClaimMappingPreviewRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Sample OIDC claims or SAML attributes for a claim-mapping dry-run preview")
public class SsoClaimMappingPreviewRequest {

  private String claimsJson;
  private String samlAttributesJson;
  private String nameId;
  private String stableAttribute;
  private String usernameClaim;
  private String emailClaim;
  private String groupsClaim;
  private String claimRoleMappingsJson;

  public SsoClaimMappingPreviewRequest() {}

  @Schema(
      description =
          "Sample IdP claims as a JSON object string (string/boolean/array values are"
              + " evaluated; nested objects are ignored by role matching, mirroring sign-in)")
  public String getClaimsJson() {
    return claimsJson;
  }

  public void setClaimsJson(String claimsJson) {
    this.claimsJson = claimsJson;
  }

  @Schema(
      description =
          "SAML providers only: sample assertion attributes as a JSON object string mapping an"
              + " attribute name to a string value or an array of string values (multi-valued"
              + " attributes are evaluated exactly as at sign-in)")
  public String getSamlAttributesJson() {
    return samlAttributesJson;
  }

  public void setSamlAttributesJson(String samlAttributesJson) {
    this.samlAttributesJson = samlAttributesJson;
  }

  @Schema(
      description =
          "SAML providers only: optional sample NameID. Used as the account selector when no"
              + " stable attribute is configured; blank or absent resolves only through the"
              + " stable attribute.")
  public String getNameId() {
    return nameId;
  }

  public void setNameId(String nameId) {
    this.nameId = nameId;
  }

  @Schema(
      description =
          "SAML providers only: optional per-preview stable-attribute override. Null uses the"
              + " stored provider value; a supplied value (including blank, which restores the"
              + " NameID mapping) previews unsaved editor edits for this call only.")
  public String getStableAttribute() {
    return stableAttribute;
  }

  public void setStableAttribute(String stableAttribute) {
    this.stableAttribute = stableAttribute;
  }

  @Schema(
      description =
          "OIDC only: optional per-preview username claim override. Null uses the stored"
              + " provider value; blank restores the preferred_username default.")
  public String getUsernameClaim() {
    return usernameClaim;
  }

  public void setUsernameClaim(String usernameClaim) {
    this.usernameClaim = usernameClaim;
  }

  @Schema(
      description =
          "OIDC only: optional per-preview email claim override. Null uses the stored provider"
              + " value; blank restores the email default.")
  public String getEmailClaim() {
    return emailClaim;
  }

  public void setEmailClaim(String emailClaim) {
    this.emailClaim = emailClaim;
  }

  @Schema(
      description =
          "OIDC only: optional per-preview groups claim override. Null uses the stored provider"
              + " value; blank restores the groups default.")
  public String getGroupsClaim() {
    return groupsClaim;
  }

  public void setGroupsClaim(String groupsClaim) {
    this.groupsClaim = groupsClaim;
  }

  @Schema(
      description =
          "Optional per-preview claim-role mappings as a JSON array string. Null uses the"
              + " stored mappings; a supplied array (even empty) replaces them for this"
              + " preview only.")
  public String getClaimRoleMappingsJson() {
    return claimRoleMappingsJson;
  }

  public void setClaimRoleMappingsJson(String claimRoleMappingsJson) {
    this.claimRoleMappingsJson = claimRoleMappingsJson;
  }
}
