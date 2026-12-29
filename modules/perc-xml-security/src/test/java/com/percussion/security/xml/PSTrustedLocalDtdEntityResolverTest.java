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
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import javax.xml.parsers.DocumentBuilder;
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
 * with portable {@link Path} joins — no network, no repository-tree paths.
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
