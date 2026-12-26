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
 * SSRF-safe refresh of a SAML provider from a metadata URL (#9193). The URL must be an absolute
 * https URL (http only for loopback mock IdPs) with no embedded credentials; redirects are never
 * followed and the response is size/time bounded before the same XXE-hardened parse as import.
 */
@XmlRootElement(name = "SsoSamlMetadataRefreshRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "SAML IdP metadata URL refresh request")
public class SsoSamlMetadataRefreshRequest {

  private String metadataUrl;

  public SsoSamlMetadataRefreshRequest() {}

  @Schema(description = "Https metadata URL to fetch (SSRF-validated; redirects never followed)")
  public String getMetadataUrl() {
    return metadataUrl;
  }

  public void setMetadataUrl(String metadataUrl) {
    this.metadataUrl = metadataUrl;
  }
}
