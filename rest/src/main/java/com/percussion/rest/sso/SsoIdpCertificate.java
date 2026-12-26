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
 * One trusted SAML IdP signing certificate entry (#9193, parent #8977).
 *
 * <p>Supports zero-downtime IdP certificate rollover: the primary {@code idpCertificate} plus any
 * number of additional (staged/active) certificates are all trusted for signature verification, so
 * assertions signed by either the active or the staged certificate validate during rollover.
 * {@code notAfter} is derived by the server from the X.509 certificate on read (ISO-8601 instant)
 * and ignored on write; it is {@code null} when the stored value is not a parseable certificate.
 */
@XmlRootElement(name = "SsoIdpCertificate")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "One trusted SAML IdP signing certificate (expiry derived on read)")
public class SsoIdpCertificate {

  private String certificate;
  private String notAfter;

  public SsoIdpCertificate() {}

  public SsoIdpCertificate(String certificate, String notAfter) {
    this.certificate = certificate;
    this.notAfter = notAfter;
  }

  @Schema(description = "IdP signing certificate (PEM or base64 DER; public, returned on read)")
  public String getCertificate() {
    return certificate;
  }

  public void setCertificate(String certificate) {
    this.certificate = certificate;
  }

  @Schema(
      description =
          "Certificate expiry (notAfter) as an ISO-8601 instant, derived by the server on read;"
              + " ignored on write, null when unparseable")
  public String getNotAfter() {
    return notAfter;
  }

  public void setNotAfter(String notAfter) {
    this.notAfter = notAfter;
  }
}
