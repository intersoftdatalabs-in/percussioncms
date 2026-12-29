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

package com.percussion.security.xml;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.xml.sax.EntityResolver;
import org.xml.sax.InputSource;

/**
 * Entity resolver for the trusted-local-DTD validation path (#9465).
 *
 * <p>Every external resolution the parser requests — the external DTD subset named by {@code
 * <!DOCTYPE ... SYSTEM "...">} and external parameter entities included from inside a trusted DTD
 * (for example {@code <!ENTITY % BasicObjects SYSTEM "sys_BasicObjects.dtd">}) — is mediated here:
 *
 * <ul>
 *   <li>only regular files <em>below</em> an allow-listed trusted directory are served;
 *   <li>{@code file:} URLs and plain/relative paths are converted with portable {@link Path} APIs
 *       (never string-joined with {@code /} or {@code \}), normalized, checked for containment —
 *       including a real-path (symlink) check — and only then opened;
 *   <li>anything else — {@code http:}/{@code https:} and every other scheme, a path outside the
 *       allow-list (including {@code ..} escapes), a missing file, or a directory — resolves to an
 *       empty source.
 * </ul>
 *
 * <p>Returning an empty source instead of {@code null} is deliberate and fail-closed: {@code null}
 * would let the parser fall back to opening the system identifier itself, i.e. the network. An
 * empty DTD simply contributes no declarations, so validation of a document that needed the blocked
 * DTD fails with ordinary "must be declared" errors instead of succeeding on attacker-chosen
 * declarations.
 *
 * <p>This resolver is only ever installed on the validating builder created by {@link
 * PSSecureXMLUtils#getTrustedLocalDtdDocumentBuilder(PSXmlSecurityOptions)}. The default parsers
 * used for untrusted input keep their hard-disabled external-entity features and catalog resolver.
 */
public class PSTrustedLocalDtdEntityResolver implements EntityResolver {

  private static final Logger log = LogManager.getLogger(PSTrustedLocalDtdEntityResolver.class);

  private final List<Path> trustedDirectories;

  /**
   * Creates a resolver trusting only files below the directories allow-listed in {@code options}
   * (see {@link PSXmlSecurityOptions#getAllowedPathsForDtdDeclarations()}).
   *
   * @param options options carrying the trusted-directory allow-list; assumed not {@code null}
   * @throws IllegalArgumentException if the allow-list is {@code null} or empty
   */
  public PSTrustedLocalDtdEntityResolver(PSXmlSecurityOptions options) {
    Objects.requireNonNull(options, "options");
    String[] allowed = options.getAllowedPathsForDtdDeclarations();
    if (allowed == null || allowed.length == 0) {
      throw new IllegalArgumentException(
          "Trusted-local-DTD resolution requires a non-empty allowedPathsForDtdDeclarations list");
    }
    List<Path> dirs = new ArrayList<>(allowed.length);
    for (String entry : allowed) {
      if (entry != null && !entry.isBlank()) {
        dirs.add(Path.of(entry).toAbsolutePath().normalize());
      }
    }
    if (dirs.isEmpty()) {
      throw new IllegalArgumentException(
          "Trusted-local-DTD resolution requires at least one non-blank trusted directory");
    }
    this.trustedDirectories = List.copyOf(dirs);
  }

  /**
   * Creates a resolver trusting only files below {@code trustedDirectories}.
   *
   * @param trustedDirectories local directories trusted to contain DTD files; must be non-empty
   * @throws IllegalArgumentException if no directory is supplied or an entry is {@code null}
   */
  public PSTrustedLocalDtdEntityResolver(Path... trustedDirectories) {
    this(PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDirectories));
  }

  /**
   * Resolves an external entity/DTD identifier to a local file below a trusted directory, or to an
   * empty source when the identifier is not an existing regular file below a trusted directory.
   * Never opens a network (or any non-{@code file}) URL.
   *
   * @param publicId the public identifier, may be {@code null}
   * @param systemId the system identifier, may be {@code null}
   * @return a stream-backed source for an allowed local file, otherwise an empty source
   */
  @Override
  public InputSource resolveEntity(String publicId, String systemId) {
    Path trustedFile = resolveTrustedFile(systemId);
    if (trustedFile == null) {
      return PSSecureXMLUtils.getNoOpSource();
    }
    try {
      InputSource source = new InputSource(Files.newInputStream(trustedFile));
      source.setPublicId(publicId);
      source.setSystemId(trustedFile.toUri().toString());
      return source;
    } catch (IOException e) {
      log.warn(
          "Trusted local DTD file could not be opened; blocking identifier: {}", systemId);
      return PSSecureXMLUtils.getNoOpSource();
    }
  }

  /**
   * Maps a parser-supplied system identifier to an existing regular file below a trusted
   * directory, or returns {@code null} when the identifier must be blocked.
   */
  Path resolveTrustedFile(String systemId) {
    if (systemId == null || systemId.isBlank()) {
      return null;
    }
    String trimmed = systemId.trim();
    List<Path> candidates = new ArrayList<>();
    if (hasNonFileScheme(trimmed)) {
      log.warn("Blocking non-local external identifier for trusted DTD validation: {}", trimmed);
      return null;
    }
    if (trimmed.regionMatches(true, 0, "file:", 0, 5)) {
      Path fromUri = fileUrlToPath(trimmed);
      if (fromUri == null) {
        return null;
      }
      candidates.add(fromUri);
    } else {
      Path asPath;
      try {
        asPath = Path.of(trimmed);
      } catch (RuntimeException e) {
        log.warn("Blocking malformed path identifier for trusted DTD validation: {}", trimmed);
        return null;
      }
      if (asPath.isAbsolute()) {
        candidates.add(asPath);
      } else {
        // Relative names (the canonical Percussion case: a trusted DTD including a sibling by
        // bare file name) resolve only against a trusted directory, and containment below
        // re-checks the normalized result, so "../" escapes are blocked.
        for (Path trustedDir : trustedDirectories) {
          candidates.add(trustedDir.resolve(asPath));
        }
      }
    }
    for (Path candidate : candidates) {
      Path allowed = allowedFile(candidate);
      if (allowed != null) {
        return allowed;
      }
    }
    log.warn("Blocking external identifier outside trusted local DTD directories: {}", trimmed);
    return null;
  }

  /**
   * Returns {@code candidate} when it is an existing regular file strictly below a trusted
   * directory — by normalized path and, when both sides exist, by real (symlink-resolved) path —
   * otherwise {@code null}.
   */
  private Path allowedFile(Path candidate) {
    Path normalized = candidate.toAbsolutePath().normalize();
    for (Path trustedDir : trustedDirectories) {
      if (!normalized.startsWith(trustedDir) || normalized.equals(trustedDir)) {
        continue;
      }
      if (!Files.isRegularFile(normalized)) {
        continue;
      }
      try {
        Path realTrustedDir = trustedDir.toRealPath();
        Path realCandidate = normalized.toRealPath();
        if (realCandidate.startsWith(realTrustedDir) && !realCandidate.equals(realTrustedDir)) {
          return normalized;
        }
      } catch (IOException e) {
        log.warn("Could not resolve real path for candidate DTD; blocking: {}", normalized);
      }
    }
    return null;
  }

  /**
   * Reports whether the identifier carries a URI scheme other than {@code file:}. A single-letter
   * scheme is treated as a Windows drive letter (for example {@code C:\dtds\...}), not a scheme.
   */
  private static boolean hasNonFileScheme(String identifier) {
    int colon = identifier.indexOf(':');
    if (colon <= 1) {
      return false;
    }
    if (identifier.regionMatches(true, 0, "file:", 0, 5)) {
      return false;
    }
    String scheme = identifier.substring(0, colon);
    for (int i = 0; i < scheme.length(); i++) {
      char c = scheme.charAt(i);
      boolean valid = Character.isLetter(c) || (i > 0 && (Character.isDigit(c) || c == '+' || c == '-' || c == '.'));
      if (!valid) {
        return false;
      }
    }
    return Character.isLetter(scheme.charAt(0));
  }

  /** Converts a {@code file:} URL to a {@link Path} via {@link URI}, or {@code null} if invalid. */
  private static Path fileUrlToPath(String identifier) {
    try {
      URI uri = URI.create(identifier);
      if (!"file".equalsIgnoreCase(uri.getScheme())) {
        return null;
      }
      return Path.of(uri);
    } catch (RuntimeException e) {
      log.warn("Blocking malformed file: identifier for trusted DTD validation: {}", identifier);
      return null;
    }
  }
}
