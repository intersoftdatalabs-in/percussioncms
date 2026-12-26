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
 * Import one SAML 2.0 IdP metadata XML document into a stored SAML provider (#9193). The XML is
 * parsed XXE-hardened (DOCTYPE/ENTITY forbidden, external entities disabled); on success the
 * provider's entityID, SSO/SLO URLs, and signing certificates are replaced from the metadata.
 */
@XmlRootElement(name = "SsoSamlMetadataImportRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "SAML IdP metadata XML import request")
public class SsoSamlMetadataImportRequest {

  private String metadataXml;

  public SsoSamlMetadataImportRequest() {}

  @Schema(description = "IdP metadata XML (EntityDescriptor document) to import")
  public String getMetadataXml() {
    return metadataXml;
  }

  public void setMetadataXml(String metadataXml) {
    this.metadataXml = metadataXml;
  }
}
