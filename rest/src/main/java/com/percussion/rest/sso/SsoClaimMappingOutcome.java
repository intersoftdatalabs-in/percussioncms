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
 * Per-mapping outcome of a claim-mapping dry-run preview (#9241).
 *
 * <p>{@code matched} mirrors sign-in evaluation exactly: the source claim is present with a
 * non-blank value, the external value matches when one is configured, and the role name
 * canonicalizes against the defined CMS roles. {@code reason} explains a non-match in
 * administrator terms.
 */
@XmlRootElement(name = "SsoClaimMappingOutcome")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Dry-run outcome for one claim-role mapping")
public class SsoClaimMappingOutcome {

  private String sourceClaim;
  private String externalValue;
  private String roleName;
  private Boolean matched;
  private List<String> claimValues = new ArrayList<>();
  private String reason;
  private String reasonCode;

  public SsoClaimMappingOutcome() {}

  @Schema(description = "Configured source claim name")
  public String getSourceClaim() {
    return sourceClaim;
  }

  public void setSourceClaim(String sourceClaim) {
    this.sourceClaim = sourceClaim;
  }

  @Schema(description = "Configured required external value, or null to match any value")
  public String getExternalValue() {
    return externalValue;
  }

  public void setExternalValue(String externalValue) {
    this.externalValue = externalValue;
  }

  @Schema(description = "Configured CMS role name")
  public String getRoleName() {
    return roleName;
  }

  public void setRoleName(String roleName) {
    this.roleName = roleName;
  }

  @Schema(description = "True when this mapping would grant its role at sign-in")
  public Boolean getMatched() {
    return matched;
  }

  public void setMatched(Boolean matched) {
    this.matched = matched;
  }

  @Schema(description = "String values asserted for the source claim in the sample claims")
  public List<String> getClaimValues() {
    return claimValues;
  }

  public void setClaimValues(List<String> claimValues) {
    this.claimValues = claimValues != null ? new ArrayList<>(claimValues) : new ArrayList<>();
  }

  @Schema(description = "Human-readable explanation when the mapping did not match")
  public String getReason() {
    return reason;
  }

  public void setReason(String reason) {
    this.reason = reason;
  }

  @Schema(
      description =
          "Machine-readable non-match code (CLAIM_ABSENT, VALUE_MISMATCH, UNKNOWN_ROLE,"
              + " INCOMPLETE_MAPPING) so clients can localize the explanation; null when matched")
  public String getReasonCode() {
    return reasonCode;
  }

  public void setReasonCode(String reasonCode) {
    this.reasonCode = reasonCode;
  }
}
