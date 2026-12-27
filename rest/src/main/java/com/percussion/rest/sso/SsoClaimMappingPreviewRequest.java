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
 * Sample-claims input for the OIDC claim-mapping dry-run preview (#9241, parent #8977).
 *
 * <p>The preview is strictly read-only: it evaluates the sample claims against claim-role
 * mappings and the username/email claim resolution and mutates no user, role, or configuration
 * state.
 *
 * <p>Sample claims travel as a raw JSON-object <em>string</em> ({@code claimsJson}) rather than
 * a bound map: the production CXF JSON provider does not bind {@code Map} fields reliably
 * (verified live, #9241 — scalar fields bound but the claims map arrived empty), while plain
 * string fields bind under every provider (the SAML metadata-import precedent). The sitemanage
 * adaptor parses and bounds-checks the JSON server-side.
 *
 * <p>The optional override fields are three-state: {@code null} (absent) falls back to the stored
 * provider configuration, while an explicitly supplied value — including a blank string, which
 * restores the historical defaults — is used for this preview only. The same rule applies to
 * {@code claimRoleMappings}: {@code null} uses the stored mappings, a supplied list (even empty)
 * replaces them for this preview. This lets the Admin editor preview unsaved form edits before
 * saving.
 */
@XmlRootElement(name = "SsoClaimMappingPreviewRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Sample OIDC claims for a claim-mapping dry-run preview")
public class SsoClaimMappingPreviewRequest {

  private String claimsJson;
  private String usernameClaim;
  private String emailClaim;
  private String groupsClaim;
  private List<ClaimRoleMapping> claimRoleMappings;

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
          "Optional per-preview username claim override. Null uses the stored provider value;"
              + " blank restores the preferred_username default.")
  public String getUsernameClaim() {
    return usernameClaim;
  }

  public void setUsernameClaim(String usernameClaim) {
    this.usernameClaim = usernameClaim;
  }

  @Schema(
      description =
          "Optional per-preview email claim override. Null uses the stored provider value;"
              + " blank restores the email default.")
  public String getEmailClaim() {
    return emailClaim;
  }

  public void setEmailClaim(String emailClaim) {
    this.emailClaim = emailClaim;
  }

  @Schema(
      description =
          "Optional per-preview groups claim override. Null uses the stored provider value;"
              + " blank restores the groups default.")
  public String getGroupsClaim() {
    return groupsClaim;
  }

  public void setGroupsClaim(String groupsClaim) {
    this.groupsClaim = groupsClaim;
  }

  @Schema(
      description =
          "Optional per-preview claim-role mappings. Null uses the stored mappings; a supplied"
              + " list replaces them for this preview only.")
  public List<ClaimRoleMapping> getClaimRoleMappings() {
    return claimRoleMappings;
  }

  public void setClaimRoleMappings(List<ClaimRoleMapping> claimRoleMappings) {
    this.claimRoleMappings =
        claimRoleMappings != null ? new ArrayList<>(claimRoleMappings) : null;
  }
}
