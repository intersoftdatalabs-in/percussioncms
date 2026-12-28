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

package com.percussion.rest.sso;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.Objects;

/**
 * One external claim/attribute-to-role rule (#8978).
 *
 * <p>When the IdP asserts {@code sourceClaim} (OIDC claim or SAML attribute) with value {@code
 * externalValue} — or, when {@code externalValue} is absent, any value — the signed-in CMS user
 * receives CMS role {@code roleName}. Login-time evaluation lands in #8979 (OIDC) and #8980
 * (SAML); this slice persists and validates the rules.
 */
@XmlRootElement(name = "ClaimRoleMapping")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "External claim/attribute to CMS role mapping")
public class ClaimRoleMapping {

  private String sourceClaim;
  private String externalValue;
  private String roleName;

  public ClaimRoleMapping() {}

  public ClaimRoleMapping(String sourceClaim, String externalValue, String roleName) {
    this.sourceClaim = sourceClaim;
    this.externalValue = externalValue;
    this.roleName = roleName;
  }

  @Schema(description = "OIDC claim name or SAML attribute name asserted by the IdP")
  public String getSourceClaim() {
    return sourceClaim;
  }

  public void setSourceClaim(String sourceClaim) {
    this.sourceClaim = sourceClaim;
  }

  @Schema(
      description =
          "Required external claim/attribute value, or absent/null to match any value")
  public String getExternalValue() {
    return externalValue;
  }

  public void setExternalValue(String externalValue) {
    this.externalValue = externalValue;
  }

  @Schema(description = "CMS role granted when the mapping matches")
  public String getRoleName() {
    return roleName;
  }

  public void setRoleName(String roleName) {
    this.roleName = roleName;
  }

  /**
   * Value equality over all three fields (#9444): registry reads construct fresh instances on
   * every parse, and the sitemanage scheduled-refresh snapshot guard compares stored providers
   * (whose mapping lists compare element-wise) across those reads. Identity equality made that
   * guard never match for providers with nonempty mappings, silently discarding scheduled
   * refreshes. No caller relies on identity semantics for this DTO (no hash-collection or
   * identity-map use); equality is by field values, consistent with {@link #hashCode()}.
   */
  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof ClaimRoleMapping other)) {
      return false;
    }
    return Objects.equals(sourceClaim, other.sourceClaim)
        && Objects.equals(externalValue, other.externalValue)
        && Objects.equals(roleName, other.roleName);
  }

  @Override
  public int hashCode() {
    return Objects.hash(sourceClaim, externalValue, roleName);
  }
}
