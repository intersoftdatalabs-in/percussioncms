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
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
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
 *       including a real-path (symlink) check — and only then opened. The path that is opened is
 *       the symlink-resolved (real) target (#9518), so no link is re-resolved at open time, while
 *       the {@link InputSource} system id keeps the logical (caller-supplied) URI: the parser
 *       therefore resolves relative sibling includes against the logical base and this resolver
 *       re-checks them in both logical and real space. Returning the real path as the system id
 *       instead would break sibling includes under a symlinked trusted root;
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
    AllowedFile allowed = resolveAllowedFile(systemId);
    if (allowed == null) {
      return PSSecureXMLUtils.getNoOpSource();
    }
    try {
      // Open the resolved (real) target with NOFOLLOW_LINKS (#9518): the final component was
      // verified to be the real file inside a trusted directory, so a symlink swapped in
      // between the containment check and this open fails closed instead of being followed.
      // The system id stays logical (below), decoupling the parser's relative-include base
      // from the safe open path.
      InputSource source =
          new InputSource(
              Files.newInputStream(
                  allowed.realPath(), StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS));
      source.setPublicId(publicId);
      source.setSystemId(allowed.logicalPath().toUri().toString());
      return source;
    } catch (IOException e) {
      log.warn(
          "Trusted local DTD file could not be opened; blocking identifier: {}", systemId);
      return PSSecureXMLUtils.getNoOpSource();
    }
  }

  /**
   * A validated candidate split into the two roles #9518 decouples: {@code logicalPath} is the
   * normalized caller-supplied path kept as the {@link InputSource} system id (the parser's
   * base for relative sibling includes); {@code realPath} is the symlink-resolved target that
   * containment was checked against and that is actually opened.
   */
  private record AllowedFile(Path logicalPath, Path realPath) {}

  /**
   * Maps a parser-supplied system identifier to the symlink-resolved (real) path of an existing
   * regular file below a trusted directory — the path {@link #resolveEntity} opens — or returns
   * {@code null} when the identifier must be blocked.
   */
  Path resolveTrustedFile(String systemId) {
    AllowedFile allowed = resolveAllowedFile(systemId);
    return allowed == null ? null : allowed.realPath();
  }

  /**
   * Maps a parser-supplied system identifier to its validated {@link AllowedFile} (logical +
   * real paths), or returns {@code null} when the identifier must be blocked.
   */
  private AllowedFile resolveAllowedFile(String systemId) {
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
      AllowedFile allowed = allowedFile(candidate);
      if (allowed != null) {
        return allowed;
      }
    }
    log.warn("Blocking external identifier outside trusted local DTD directories: {}", trimmed);
    return null;
  }

  /**
   * Returns the {@link AllowedFile} for {@code candidate} when it is an existing regular file
   * strictly below a trusted directory, otherwise {@code null}.
   *
   * <p>Containment is required in <em>real</em> space: the symlink-resolved candidate must lie
   * below a symlink-resolved trusted directory (so a link inside the trusted tree pointing
   * outside is blocked, #9499). The candidate is then accepted when it is contained in either
   * space that a parser/caller legitimately uses:
   *
   * <ul>
   *   <li><em>logical space</em> — the normalized candidate lies below the configured (logical)
   *       trusted directory. This covers the normal case, including a trusted root reached
   *       through a symlink component (for example {@code /var} → {@code /private/var}) where
   *       the parser resolves siblings against the logical base kept as the system id.
   *   <li><em>canonical space</em> — the normalized candidate already is its real path and lies
   *       below the real trusted directory. This covers identifiers supplied in canonical form
   *       (for example a {@code DOCTYPE} written with the resolved path of a symlinked trusted
   *       root): such a candidate is not below the logical trusted directory, yet its real
   *       containment was just verified.
   * </ul>
   *
   * <p>An outside path that merely <em>links into</em> a trusted directory satisfies neither
   * (it is neither logically contained nor in canonical form), so it stays blocked as before.
   *
   * <p>The lexical pre-check runs <em>before</em> any filesystem probe of the caller-supplied
   * candidate: a candidate lexically below neither a configured root nor its resolved root is
   * rejected without touching the filesystem, so a Windows UNC identifier
   * ({@code \\attacker\share\evil.dtd}) cannot trigger an outbound SMB connection merely by
   * being offered. Only operator-configured trusted roots are resolved during that pre-check.
   */
  private AllowedFile allowedFile(Path candidate) {
    Path normalized = candidate.toAbsolutePath().normalize();
    List<Path> realTrustedDirs = new ArrayList<>(trustedDirectories.size());
    boolean lexicallyContained = false;
    for (Path trustedDir : trustedDirectories) {
      Path realTrustedDir = null;
      try {
        realTrustedDir = trustedDir.toRealPath();
      } catch (IOException e) {
        // Root does not (yet) exist: it can contribute only its logical form below.
      }
      realTrustedDirs.add(realTrustedDir);
      if (!normalized.equals(trustedDir) && normalized.startsWith(trustedDir)) {
        lexicallyContained = true;
      }
      if (realTrustedDir != null
          && !normalized.equals(realTrustedDir)
          && normalized.startsWith(realTrustedDir)) {
        lexicallyContained = true;
      }
    }
    if (!lexicallyContained) {
      return null;
    }
    if (!Files.isRegularFile(normalized)) {
      return null;
    }
    Path realCandidate;
    try {
      realCandidate = normalized.toRealPath();
    } catch (IOException e) {
      log.warn("Could not resolve real path for candidate DTD; blocking: {}", normalized);
      return null;
    }
    if (!Files.isRegularFile(realCandidate, LinkOption.NOFOLLOW_LINKS)) {
      return null;
    }
    boolean canonicalForm = normalized.equals(realCandidate);
    for (int i = 0; i < trustedDirectories.size(); i++) {
      Path trustedDir = trustedDirectories.get(i);
      Path realTrustedDir = realTrustedDirs.get(i);
      if (realTrustedDir == null
          || realCandidate.equals(realTrustedDir)
          || !realCandidate.startsWith(realTrustedDir)) {
        continue;
      }
      boolean logicalContained =
          !normalized.equals(trustedDir) && normalized.startsWith(trustedDir);
      if (logicalContained || canonicalForm) {
        return new AllowedFile(normalized, realCandidate);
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
