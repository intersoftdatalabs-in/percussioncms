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
 * One OIDC provider field updated by a discovery refresh (#9273, parent #8977).
 *
 * <p>Reports only the field name and its previous / new values so the Admin UI can render an
 * inline diff. Endpoints are validated https (loopback http for mock IdPs) and issuer-origin
 * restricted before they are stored, and the response never carries secret material.
 */
@XmlRootElement(name = "SsoOidcDiscoveryChange")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One field changed by an OIDC discovery refresh")
public class SsoOidcDiscoveryChange {

  private String field;
  private String previousValue;
  private String newValue;

  public SsoOidcDiscoveryChange() {}

  public SsoOidcDiscoveryChange(String field, String previousValue, String newValue) {
    this.field = field;
    this.previousValue = previousValue;
    this.newValue = newValue;
  }

  @Schema(
      description =
          "Wire field name: authorizationEndpoint, tokenEndpoint, jwksUri, userInfoEndpoint,"
              + " endSessionEndpoint, or tokenEndpointAuthMethod")
  public String getField() {
    return field;
  }

  public void setField(String field) {
    this.field = field;
  }

  @Schema(description = "Value stored before the discovery refresh (null when unset)")
  public String getPreviousValue() {
    return previousValue;
  }

  public void setPreviousValue(String previousValue) {
    this.previousValue = previousValue;
  }

  @Schema(description = "Value stored after the discovery refresh (never a secret)")
  public String getNewValue() {
    return newValue;
  }

  public void setNewValue(String newValue) {
    this.newValue = newValue;
  }
}
