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

package com.percussion.apibridge.mkd;

import com.percussion.rest.i18n.I18nCorrectionSubmission;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Language-correction GCM transport seam.
 *
 * <p>The thin mkd-gcm SDK ({@code dev.monkeyking:mkd-gcm-sdk}) is not bundled in this build: its
 * dependency is intentionally disabled in {@code projects/sitemanage/pom.xml} until the artifact is
 * published to Maven Central, and the matching native staging is disabled in {@code
 * perc-distribution-tree}. This service therefore fails fast with an explicit
 * {@link IllegalStateException} instead of silently returning {@code null} and pretending the
 * correction was accepted.
 *
 * <p>When the SDK becomes available, restore the real GCM client implementation here and re-enable
 * the dependency and native staging in lockstep. Isolates JNA/native load so unit tests can mock
 * this type.
 */
public class MkdGcmCorrectionService {

  private static final Logger log = LogManager.getLogger(MkdGcmCorrectionService.class);

  /**
   * Rejects the correction because the GCM transport is unavailable in this build.
   *
   * @param submission validated REST body
   * @return never returns while mkd-gcm-sdk is unbundled
   * @throws IllegalStateException always; the REST boundary maps this to HTTP 503 (integration not
   *     configured)
   */
  public String postCorrection(I18nCorrectionSubmission submission) {
    log.warn("i18n correction rejected: mkd-gcm transport is not available in this build");
    throw new IllegalStateException(
        "i18n corrections GCM transport is not available in this build (mkd-gcm-sdk is not"
            + " bundled yet); the correction was not submitted");
  }
}
