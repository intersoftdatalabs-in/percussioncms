/*
 * Copyright 1999-2025 Percussion Software, Inc.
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

package com.percussion.security.xml;

import java.nio.file.Path;
import java.util.Objects;

/**
 * Allows for the setting of XML security options.
 *
 * <p>Prefer the {@link #secure()} or {@link #secureWithDtd()} factory methods for safe defaults.
 * Note that {@link PSSecureXMLUtils} will <em>always</em> hard-disable external entities and
 * external parameter entities regardless of the values set here, as a defense-in-depth measure
 * against XXE (CWE-611).
 *
 * <p>The one exception is {@link #secureWithTrustedLocalDtd(Path...)}: an explicit allow-list of
 * local directories whose DTD files — and only files below those directories — may be loaded for
 * DTD validation through {@link PSTrustedLocalDtdEntityResolver}. General external entities stay
 * disabled even on that path, and no allow-list means no trusted DTD loading (fail-closed).
 *
 * @author Percussion Software
 */
public class PSXmlSecurityOptions {

  /**
   * Creates a new options bundle with the given flags.
   *
   * @param enableExternalEntities whether external general entity references should be enabled;
   *     ignored by {@link PSSecureXMLUtils}, which always hard-disables them
   * @param enableDtdDeclarations whether {@code <!DOCTYPE>} declarations should be permitted by the
   *     secured parser
   * @param enableExternalDtdReferences whether the secured parser should fetch external DTDs
   * @param enableSecureProcessing whether the JAXP {@code secure-processing} feature should be
   *     turned on
   * @param enableExternalParameterEntities whether external parameter entity references should be
   *     enabled; ignored by {@link PSSecureXMLUtils}, which always hard-disables them
   * @param enableValidation whether the secured parser should perform DTD-based validation
   */
  public PSXmlSecurityOptions(
      boolean enableExternalEntities,
      boolean enableDtdDeclarations,
      boolean enableExternalDtdReferences,
      boolean enableSecureProcessing,
      boolean enableExternalParameterEntities,
      boolean enableValidation) {
    this.enableExternalEntities = enableExternalEntities;
    this.enableDtdDeclarations = enableDtdDeclarations;
    this.enableExternalDtdReferences = enableExternalDtdReferences;
    this.enableSecureProcessing = enableSecureProcessing;
    this.enableExternalParameterEntities = enableExternalParameterEntities;
    this.enableValidation = enableValidation;
  }

  /**
   * Returns the most restrictive secure defaults: no external entities, no DTDs, no external DTD
   * references, no external parameter entities, secure processing enabled, validation off.
   *
   * @return a new secure {@link PSXmlSecurityOptions} instance
   */
  public static PSXmlSecurityOptions secure() {
    return new PSXmlSecurityOptions(false, false, false, true, false, false);
  }

  /**
   * Returns secure defaults that still allow DTD declarations and local DTD loading. External
   * entities and external parameter entities remain disabled.
   *
   * <p>Use this when parsing Percussion CMS XML that relies on DTD-based entity definitions.
   *
   * @return a new secure {@link PSXmlSecurityOptions} instance with DTD support
   */
  public static PSXmlSecurityOptions secureWithDtd() {
    return new PSXmlSecurityOptions(false, true, true, true, false, false);
  }

  /**
   * Returns options for DTD validation against an explicit allow-list of trusted <em>local</em>
   * directories (#9465). DTD declarations, external DTD references and validation are enabled;
   * external general entities and the external-parameter-entity <em>flags</em> stay disabled —
   * parameter-entity inclusion inside a trusted DTD is mediated solely by {@link
   * PSTrustedLocalDtdEntityResolver}, which resolves only regular files below the allow-listed
   * directories and returns an empty source for everything else (including any network URL).
   *
   * <p>Fail-closed: at least one trusted directory is required; {@code null}/empty input is
   * rejected rather than silently producing options that trust nothing or everything. Directory
   * paths are stored as normalized absolute paths so later comparisons are portable across
   * platforms (Windows drive letters included) and immune to {@code ..} segments.
   *
   * @param trustedDirectories local directories trusted to contain DTD files; must be non-empty
   * @return a new trusted-local-DTD {@link PSXmlSecurityOptions} instance
   * @throws IllegalArgumentException if no trusted directory is supplied, or an entry is {@code
   *     null}
   */
  public static PSXmlSecurityOptions secureWithTrustedLocalDtd(Path... trustedDirectories) {
    if (trustedDirectories == null || trustedDirectories.length == 0) {
      throw new IllegalArgumentException(
          "secureWithTrustedLocalDtd requires at least one trusted local directory");
    }
    String[] allowed = new String[trustedDirectories.length];
    for (int i = 0; i < trustedDirectories.length; i++) {
      Objects.requireNonNull(trustedDirectories[i], "trustedDirectories[" + i + "]");
      allowed[i] = trustedDirectories[i].toAbsolutePath().normalize().toString();
    }
    PSXmlSecurityOptions options = new PSXmlSecurityOptions(false, true, true, true, false, true);
    options.setAllowedPathsForDtdDeclarations(allowed);
    return options;
  }

  /**
   * Reports whether {@code candidate} is a path strictly below one of the allow-listed trusted
   * DTD directories (see {@link #setAllowedPathsForDtdDeclarations}). Comparison is on normalized
   * absolute {@link Path}s, never on raw strings, so it is separator- and drive-letter-portable.
   * A {@code null} candidate, or a missing/empty allow-list, is never trusted (fail-closed).
   *
   * @param candidate the candidate DTD file path, may be {@code null}
   * @return {@code true} only when the normalized candidate lies below a trusted directory
   */
  public boolean isPathAllowedForDtdDeclarations(Path candidate) {
    if (candidate == null || allowedPathsForDtdDeclarations == null) {
      return false;
    }
    Path normalizedCandidate = candidate.toAbsolutePath().normalize();
    for (String allowed : allowedPathsForDtdDeclarations) {
      if (allowed == null || allowed.isBlank()) {
        continue;
      }
      Path trustedDir = Path.of(allowed).toAbsolutePath().normalize();
      if (normalizedCandidate.startsWith(trustedDir)
          && !normalizedCandidate.equals(trustedDir)) {
        return true;
      }
    }
    return false;
  }

  private boolean enableExternalEntities;
  private boolean enableDtdDeclarations;
  private boolean enableExternalDtdReferences;
  private boolean enableSecureProcessing;
  private boolean enableExternalParameterEntities;
  private boolean enableValidation;

  private String[] allowedPathsForDtdDeclarations;
  private String[] allowedPathsForExternalEntities;
  private String[] allowedPathsForImports;
  private String[] allowedPathsForIncludes;

  /**
   * Reports whether external general entity references should be enabled. Note that {@link
   * PSSecureXMLUtils} always hard-disables them regardless of this flag.
   *
   * @return {@code true} if external general entities are requested by the caller
   */
  public boolean isEnableExternalEntities() {
    return enableExternalEntities;
  }

  /**
   * Sets whether external general entity references should be enabled.
   *
   * @param enableExternalEntities {@code true} to request external general entity resolution; note
   *     that {@link PSSecureXMLUtils} overrides this to {@code false}
   */
  public void setEnableExternalEntities(boolean enableExternalEntities) {
    this.enableExternalEntities = enableExternalEntities;
  }

  /**
   * Reports whether {@code <!DOCTYPE>} declarations should be permitted by the secured parser.
   *
   * @return {@code true} if DTD declarations are enabled
   */
  public boolean isEnableDtdDeclarations() {
    return enableDtdDeclarations;
  }

  /**
   * Sets whether {@code <!DOCTYPE>} declarations should be permitted by the secured parser.
   *
   * @param enableDtdDeclarations {@code true} to allow DTD declarations
   */
  public void setEnableDtdDeclarations(boolean enableDtdDeclarations) {
    this.enableDtdDeclarations = enableDtdDeclarations;
  }

  /**
   * Reports whether the secured parser should fetch external DTDs.
   *
   * @return {@code true} if external DTD references are enabled
   */
  public boolean isEnableExternalDtdReferences() {
    return enableExternalDtdReferences;
  }

  /**
   * Sets whether the secured parser should fetch external DTDs.
   *
   * @param enableExternalDtdReferences {@code true} to enable external DTD references
   */
  public void setEnableExternalDtdReferences(boolean enableExternalDtdReferences) {
    this.enableExternalDtdReferences = enableExternalDtdReferences;
  }

  /**
   * Reports whether the JAXP {@code secure-processing} feature should be turned on.
   *
   * @return {@code true} if secure processing is enabled
   */
  public boolean isEnableSecureProcessing() {
    return enableSecureProcessing;
  }

  /**
   * Sets whether the JAXP {@code secure-processing} feature should be turned on.
   *
   * @param enableSecureProcessing {@code true} to enable secure processing
   */
  public void setEnableSecureProcessing(boolean enableSecureProcessing) {
    this.enableSecureProcessing = enableSecureProcessing;
  }

  /**
   * Reports whether external parameter entity references should be enabled. Note that {@link
   * PSSecureXMLUtils} always hard-disables them regardless of this flag.
   *
   * @return {@code true} if external parameter entities are requested by the caller
   */
  public boolean isEnableExternalParameterEntities() {
    return enableExternalParameterEntities;
  }

  /**
   * Sets whether external parameter entity references should be enabled.
   *
   * @param enableExternalParameterEntities {@code true} to request external parameter entity
   *     resolution; note that {@link PSSecureXMLUtils} overrides this to {@code false}
   */
  public void setEnableExternalParameterEntities(boolean enableExternalParameterEntities) {
    this.enableExternalParameterEntities = enableExternalParameterEntities;
  }

  /**
   * Reports whether the secured parser should perform DTD-based validation.
   *
   * @return {@code true} if validation is enabled
   */
  public boolean isEnableValidation() {
    return enableValidation;
  }

  /**
   * Sets whether the secured parser should perform DTD-based validation.
   *
   * @param enableValidation {@code true} to enable validation
   */
  public void setEnableValidation(boolean enableValidation) {
    this.enableValidation = enableValidation;
  }

  /**
   * Returns the allow-list of filesystem directories from which {@code <!DOCTYPE>} declarations may
   * load DTDs on the trusted-local-DTD path (see {@link #secureWithTrustedLocalDtd(Path...)}).
   *
   * @return the configured paths, or {@code null} when no allow-list is configured (fail-closed:
   *     the trusted-local-DTD path then trusts nothing)
   */
  public String[] getAllowedPathsForDtdDeclarations() {
    return allowedPathsForDtdDeclarations;
  }

  /**
   * Sets the allow-list of filesystem directories from which {@code <!DOCTYPE>} declarations may
   * load DTDs on the trusted-local-DTD path.
   *
   * @param allowedPathsForDtdDeclarations the directories to allow, or {@code null}/empty to trust
   *     no directory (fail-closed)
   */
  public void setAllowedPathsForDtdDeclarations(String[] allowedPathsForDtdDeclarations) {
    this.allowedPathsForDtdDeclarations = allowedPathsForDtdDeclarations;
  }

  /**
   * Returns the allow-list of filesystem paths from which external entities may be resolved.
   *
   * @return the configured paths, or {@code null} when no allow-list is configured
   */
  public String[] getAllowedPathsForExternalEntities() {
    return allowedPathsForExternalEntities;
  }

  /**
   * Sets the allow-list of filesystem paths from which external entities may be resolved.
   *
   * @param allowedPathsForExternalEntities the paths to allow, or {@code null} to disable path
   *     filtering
   */
  public void setAllowedPathsForExternalEntities(String[] allowedPathsForExternalEntities) {
    this.allowedPathsForExternalEntities = allowedPathsForExternalEntities;
  }

  /**
   * Returns the allow-list of filesystem paths from which XSL {@code <xsl:import>} elements may
   * resolve.
   *
   * @return the configured paths, or {@code null} when no allow-list is configured
   */
  public String[] getAllowedPathsForImports() {
    return allowedPathsForImports;
  }

  /**
   * Sets the allow-list of filesystem paths from which XSL {@code <xsl:import>} elements may
   * resolve.
   *
   * @param allowedPathsForImports the paths to allow, or {@code null} to disable path filtering
   */
  public void setAllowedPathsForImports(String[] allowedPathsForImports) {
    this.allowedPathsForImports = allowedPathsForImports;
  }

  /**
   * Returns the allow-list of filesystem paths from which XSL {@code <xsl:include>} elements may
   * resolve.
   *
   * @return the configured paths, or {@code null} when no allow-list is configured
   */
  public String[] getAllowedPathsForIncludes() {
    return allowedPathsForIncludes;
  }

  /**
   * Sets the allow-list of filesystem paths from which XSL {@code <xsl:include>} elements may
   * resolve.
   *
   * @param allowedPathsForIncludes the paths to allow, or {@code null} to disable path filtering
   */
  public void setAllowedPathsForIncludes(String[] allowedPathsForIncludes) {
    this.allowedPathsForIncludes = allowedPathsForIncludes;
  }
}
