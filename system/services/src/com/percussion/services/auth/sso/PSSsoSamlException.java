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

package com.percussion.services.auth.sso;

/**
 * Typed SAML 2.0 sign-in failure (#8980). The {@link ErrorCode} lets the login servlet map every
 * rejection to a fixed, user-safe message without echoing IdP responses, assertions, or claims.
 */
public class PSSsoSamlException extends Exception {

  private static final long serialVersionUID = 1L;

  /** Machine-readable rejection reason. */
  public enum ErrorCode {
    PROVIDER_NOT_FOUND,
    PROVIDER_DISABLED,
    PROVIDER_UNSUPPORTED,
    CONFIG_ERROR,
    INVALID_BINDING,
    INVALID_STATE,
    INVALID_RESPONSE,
    INVALID_SIGNATURE,
    INVALID_ISSUER,
    INVALID_CONDITIONS,
    EXPIRED_ASSERTION,
    NOT_YET_VALID,
    INVALID_AUDIENCE,
    INVALID_RECIPIENT,
    INVALID_DESTINATION,
    INVALID_IN_RESPONSE_TO,
    REPLAY_DETECTED,
    INVALID_NAME_ID,
    PROVISIONING_DENIED,
    NO_ROLES
  }

  private final ErrorCode errorCode;

  public PSSsoSamlException(ErrorCode errorCode, String message) {
    super(message);
    if (errorCode == null) {
      throw new IllegalArgumentException("errorCode may not be null");
    }
    this.errorCode = errorCode;
  }

  public PSSsoSamlException(ErrorCode errorCode, String message, Throwable cause) {
    super(message, cause);
    if (errorCode == null) {
      throw new IllegalArgumentException("errorCode may not be null");
    }
    this.errorCode = errorCode;
  }

  public ErrorCode getErrorCode() {
    return errorCode;
  }
}
