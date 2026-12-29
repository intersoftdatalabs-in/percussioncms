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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilder;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.xml.sax.ErrorHandler;
import org.xml.sax.InputSource;
import org.xml.sax.SAXParseException;

/**
 * Behavioral tests for the trusted-local-DTD path (#9465): the allow-list in {@link
 * PSXmlSecurityOptions}, the fail-closed local-only {@link PSTrustedLocalDtdEntityResolver}, and a
 * validating parse through {@link PSSecureXMLUtils#getTrustedLocalDtdDocumentBuilder} whose DTD
 * includes a sibling by relative name. All fixtures are written under a JUnit {@code @TempDir}
 * with portable {@link Path} joins — no network, no repository-tree paths. The symlink cases
 * (#9499) pin the real-path containment check in {@code allowedFile}; they abort (not fail)
 * where the platform/filesystem cannot create symlinks.
 */
class PSTrustedLocalDtdEntityResolverTest {

  @TempDir Path trustedDir;
  @TempDir Path outsideDir;

  private Path writeDtd(Path dir, String name, String content) throws Exception {
    Path file = dir.resolve(name);
    Files.writeString(file, content, StandardCharsets.UTF_8);
    return file;
  }

  private static String readRemaining(InputSource source) throws Exception {
    if (source.getByteStream() != null) {
      return new String(source.getByteStream().readAllBytes(), StandardCharsets.UTF_8);
    }
    if (source.getCharacterStream() != null) {
      char[] buffer = new char[4096];
      StringBuilder sb = new StringBuilder();
      int n;
      while ((n = source.getCharacterStream().read(buffer)) != -1) {
        sb.append(buffer, 0, n);
      }
      return sb.toString();
    }
    return "";
  }

  /**
   * Creates {@code link} -> {@code target}, or aborts the test when this platform/filesystem
   * cannot create symbolic links (e.g. Windows CI without Developer Mode / symlink privilege).
   * Portable: callers build both paths with {@link Path#resolve}; no separator literals are used
   * for filesystem paths here.
   */
  private static Path createSymbolicLinkOrAbort(Path link, Path target) {
    try {
      return Files.createSymbolicLink(link, target);
    } catch (UnsupportedOperationException | IOException | SecurityException e) {
      Assumptions.abort(
          "Symbolic link creation unavailable on this platform/filesystem, skipping symlink pin: "
              + e);
      return link;
    }
  }

  // --- PSXmlSecurityOptions allow-list ---

  @Test
  void secureWithTrustedLocalDtdRequiresDirectoryAndSetsValidatingFlags() {
    assertThrows(
        IllegalArgumentException.class, () -> PSXmlSecurityOptions.secureWithTrustedLocalDtd());
    assertThrows(
        IllegalArgumentException.class,
        () -> PSXmlSecurityOptions.secureWithTrustedLocalDtd((Path[]) null));

    PSXmlSecurityOptions options = PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDir);
    assertTrue(options.isEnableValidation());
    assertTrue(options.isEnableDtdDeclarations());
    assertTrue(options.isEnableExternalDtdReferences());
    assertFalse(options.isEnableExternalEntities());
    assertFalse(options.isEnableExternalParameterEntities());
    assertEquals(1, options.getAllowedPathsForDtdDeclarations().length);
    assertEquals(
        trustedDir.toAbsolutePath().normalize().toString(),
        options.getAllowedPathsForDtdDeclarations()[0]);
  }

  @Test
  void pathAllowedOnlyStrictlyBelowTrustedDirectory() {
    PSXmlSecurityOptions options = PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDir);
    assertTrue(options.isPathAllowedForDtdDeclarations(trustedDir.resolve("sys_BasicObjects.dtd")));
    assertTrue(
        options.isPathAllowedForDtdDeclarations(trustedDir.resolve("sub").resolve("nested.dtd")));
    assertFalse(options.isPathAllowedForDtdDeclarations(trustedDir));
    assertFalse(options.isPathAllowedForDtdDeclarations(outsideDir.resolve("evil.dtd")));
    assertFalse(options.isPathAllowedForDtdDeclarations(trustedDir.resolve("..").resolve("x.dtd")));
    assertFalse(options.isPathAllowedForDtdDeclarations(null));
    assertFalse(PSXmlSecurityOptions.secure().isPathAllowedForDtdDeclarations(trustedDir.resolve("a.dtd")));
  }

  // --- PSTrustedLocalDtdEntityResolver ---

  @Test
  void resolverServesSiblingByRelativeNameAndByFileUrl() throws Exception {
    Path sibling = writeDtd(trustedDir, "sys_BasicObjects.dtd", "<!-- basic -->");
    PSTrustedLocalDtdEntityResolver resolver = new PSTrustedLocalDtdEntityResolver(trustedDir);

    InputSource byName = resolver.resolveEntity(null, "sys_BasicObjects.dtd");
    assertEquals("<!-- basic -->", readRemaining(byName));

    InputSource byUrl = resolver.resolveEntity(null, sibling.toUri().toString());
    assertEquals("<!-- basic -->", readRemaining(byUrl));
    assertEquals(sibling.toUri().toString(), byUrl.getSystemId());
  }

  @Test
  void resolverBlocksNetworkOutsideAndEscapeIdentifiers() throws Exception {
    writeDtd(outsideDir, "evil.dtd", "<!-- evil -->");
    writeDtd(trustedDir, "inside.dtd", "<!-- inside -->");
    PSTrustedLocalDtdEntityResolver resolver = new PSTrustedLocalDtdEntityResolver(trustedDir);

    // Network identifiers must never be opened (127.0.0.1:1 could never serve here; the
    // resolver returns an empty source without attempting a connection at all).
    assertEquals("", readRemaining(resolver.resolveEntity(null, "http://127.0.0.1:1/evil.dtd")));
    assertEquals("", readRemaining(resolver.resolveEntity(null, "https://example.invalid/evil.dtd")));
    // Existing file outside the allow-list.
    assertEquals(
        "", readRemaining(resolver.resolveEntity(null, outsideDir.resolve("evil.dtd").toUri().toString())));
    assertEquals("", readRemaining(resolver.resolveEntity(null, outsideDir.resolve("evil.dtd").toString())));
    // ../ escape from a trusted directory.
    Path escape = trustedDir.resolve("..").resolve(outsideDir.getFileName().toString()).resolve("evil.dtd");
    assertEquals("", readRemaining(resolver.resolveEntity(null, escape.toString())));
    assertEquals("", readRemaining(resolver.resolveEntity(null, "../evil.dtd")));
    // Missing file inside the trusted directory, a directory itself, and null/blank ids.
    assertEquals("", readRemaining(resolver.resolveEntity(null, "missing.dtd")));
    assertEquals("", readRemaining(resolver.resolveEntity(null, trustedDir.toUri().toString())));
    assertEquals("", readRemaining(resolver.resolveEntity(null, null)));
    assertEquals("", readRemaining(resolver.resolveEntity(null, "  ")));
    // Malformed path identifiers (e.g. embedded NUL) block instead of throwing.
    assertEquals("", readRemaining(resolver.resolveEntity(null, "bad\u0000name.dtd")));
  }

  @Test
  void resolverBlocksSymlinkEscapingTrustedDirectory() throws Exception {
    // #9499 pin: a link *inside* the trusted directory whose real target is outside must be
    // blocked. The normalized (link) path passes the plain containment check, so this fails if
    // the real-path (symlink-resolved) check in allowedFile is ever dropped.
    Path evil = writeDtd(outsideDir, "evil.dtd", "<!-- evil -->");
    Path escapeLink = createSymbolicLinkOrAbort(trustedDir.resolve("escape.dtd"), evil);
    PSTrustedLocalDtdEntityResolver resolver = new PSTrustedLocalDtdEntityResolver(trustedDir);

    assertEquals("", readRemaining(resolver.resolveEntity(null, "escape.dtd")));
    assertEquals("", readRemaining(resolver.resolveEntity(null, escapeLink.toString())));
    assertEquals("", readRemaining(resolver.resolveEntity(null, escapeLink.toUri().toString())));
    assertNull(resolver.resolveTrustedFile("escape.dtd"));
    assertNull(resolver.resolveTrustedFile(escapeLink.toString()));

    // Same escape through a linked directory component.
    Path linkedDir = createSymbolicLinkOrAbort(trustedDir.resolve("linked-outside"), outsideDir);
    Path throughLink = linkedDir.resolve("evil.dtd");
    assertEquals("", readRemaining(resolver.resolveEntity(null, throughLink.toString())));
    assertEquals("", readRemaining(resolver.resolveEntity(null, throughLink.toUri().toString())));
    assertNull(resolver.resolveTrustedFile(throughLink.toString()));
  }

  @Test
  void resolverServesSymlinkResolvingInsideTrustedDirectory() throws Exception {
    // #9499 control: a link inside the trusted directory resolving to a real file also inside
    // is served. The current contract returns the normalized (link) path from allowedFile —
    // returning the real path instead was tried for TOCTOU hardening and reverted: it changes
    // the InputSource system id to the canonical URI, which blocks relative sibling includes
    // under a symlinked trusted root. See the residual filed from this change.
    Path real = writeDtd(trustedDir, "real-inside.dtd", "<!-- inside -->");
    Path alias = createSymbolicLinkOrAbort(trustedDir.resolve("alias-inside.dtd"), real);
    PSTrustedLocalDtdEntityResolver resolver = new PSTrustedLocalDtdEntityResolver(trustedDir);

    assertEquals(
        "<!-- inside -->", readRemaining(resolver.resolveEntity(null, "alias-inside.dtd")));
    assertEquals("<!-- inside -->", readRemaining(resolver.resolveEntity(null, alias.toString())));
    assertEquals(
        "<!-- inside -->", readRemaining(resolver.resolveEntity(null, alias.toUri().toString())));

    Path resolved = resolver.resolveTrustedFile("alias-inside.dtd");
    assertNotNull(resolved);
    assertEquals(alias.toAbsolutePath().normalize(), resolved);
  }

  @Test
  void resolverWithoutAllowListFailsClosed() {
    assertThrows(
        IllegalArgumentException.class,
        () -> new PSTrustedLocalDtdEntityResolver(PSXmlSecurityOptions.secure()));
    assertThrows(
        IllegalArgumentException.class, () -> new PSTrustedLocalDtdEntityResolver());
  }

  // --- Validating builder end-to-end (hermetic, @TempDir DTDs) ---

  private static final class CollectingErrorHandler implements ErrorHandler {
    final List<SAXParseException> errors = new ArrayList<>();

    @Override
    public void warning(SAXParseException e) {
      errors.add(e);
    }

    @Override
    public void error(SAXParseException e) {
      errors.add(e);
    }

    @Override
    public void fatalError(SAXParseException e) throws SAXParseException {
      errors.add(e);
      throw e;
    }
  }

  @Test
  void trustedBuilderValidatesAgainstLocalDtdWithSiblingInclude() throws Exception {
    writeDtd(
        trustedDir,
        "sys_BasicObjects.dtd",
        "<!ELEMENT root (child)>\n<!ELEMENT child (#PCDATA)>\n");
    Path dtd =
        writeDtd(
            trustedDir,
            "main.dtd",
            "<!ENTITY % BasicObjects SYSTEM \"sys_BasicObjects.dtd\">\n%BasicObjects;\n");

    String xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE root SYSTEM \""
            + dtd.toUri()
            + "\">\n<root><child>ok</child></root>\n";

    DocumentBuilder builder =
        PSSecureXMLUtils.getTrustedLocalDtdDocumentBuilder(
            PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDir));
    CollectingErrorHandler handler = new CollectingErrorHandler();
    builder.setErrorHandler(handler);
    builder.parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
    assertTrue(handler.errors.isEmpty(), "expected clean validation, got: " + handler.errors);
  }

  @Test
  void trustedBuilderRejectsNetworkDtd() throws Exception {
    String xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<!DOCTYPE root SYSTEM \"http://127.0.0.1:1/evil.dtd\">\n<root><child>ok</child></root>\n";

    DocumentBuilder builder =
        PSSecureXMLUtils.getTrustedLocalDtdDocumentBuilder(
            PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDir));
    CollectingErrorHandler handler = new CollectingErrorHandler();
    builder.setErrorHandler(handler);
    boolean threw = false;
    try {
      builder.parse(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));
    } catch (Exception e) {
      threw = true;
    }
    // Blocked DTD contributes no declarations, so validation fails closed rather
    // than succeeding (and no network connection is attempted: 127.0.0.1:1 refuses).
    assertTrue(threw || !handler.errors.isEmpty(), "network DTD must not validate cleanly");
  }

  @Test
  void trustedBuilderRequiresOptInOptions() {
    assertThrows(
        IllegalArgumentException.class,
        () -> PSSecureXMLUtils.getTrustedLocalDtdDocumentBuilder(PSXmlSecurityOptions.secure()));
    assertThrows(
        IllegalArgumentException.class,
        () -> PSSecureXMLUtils.getTrustedLocalDtdDocumentBuilder(null));
    PSXmlSecurityOptions noValidation = PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDir);
    noValidation.setEnableValidation(false);
    assertThrows(
        IllegalArgumentException.class,
        () -> PSSecureXMLUtils.getTrustedLocalDtdDocumentBuilder(noValidation));
    assertNotNull(
        PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDir).getAllowedPathsForDtdDeclarations());
  }
}
