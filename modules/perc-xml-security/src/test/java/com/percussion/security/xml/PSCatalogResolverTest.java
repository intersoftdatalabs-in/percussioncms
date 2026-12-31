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

package com.percussion.security.xml;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
import java.io.StringReader;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.xml.transform.Source;
import javax.xml.transform.TransformerException;
import javax.xml.transform.stream.StreamSource;
import org.apache.xml.resolver.CatalogManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Regression: OASIS XML catalogs must load under secured SAX without TR9401 fallback AIOOBE, and
 * {@link PSCatalogResolver} must construct without failing startup.
 */
class PSCatalogResolverTest {

  @TempDir Path tempDir;

  @Test
  void defaultConstructorDoesNotThrow() {
    assertDoesNotThrow(
        () -> {
          new PSCatalogResolver();
        });
  }

  @Test
  void createDefaultCatalogManagerIsConfigured() {
    CatalogManager manager = PSCatalogResolver.createDefaultCatalogManager();
    assertNotNull(manager);
    assertTrue(manager.getIgnoreMissingProperties());
    // Private (non-static) catalog by default — avoids process-wide shared catalog corruption
    assertFalse(manager.getUseStaticCatalog());
    assertFalse(manager.getPreferPublic());
  }

  @Test
  void privateCatalogFlagControlsStaticCatalogSetting() {
    assertFalse(PSCatalogResolver.createCatalogManager(true).getUseStaticCatalog());
    assertTrue(PSCatalogResolver.createCatalogManager(false).getUseStaticCatalog());
  }

  @Test
  void oasisCatalogWithoutDoctypeLoadsWithoutAioobe() throws Exception {
    // Minimal OASIS catalog (no DOCTYPE) — same shape as shipping PercussionXMLCatalog.xml
    String catalogXml =
        """
        <?xml version="1.0"?>
        <catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog" prefer="system">
          <public publicId="-//Test//DTD Example//EN" uri="example.dtd"/>
        </catalog>
        """;
    Path catalogFile = tempDir.resolve("test-catalog.xml");
    Files.writeString(catalogFile, catalogXml, StandardCharsets.UTF_8);

    CatalogManager manager = PSCatalogResolver.createDefaultCatalogManager();
    // file URI form that CatalogManager accepts on all platforms
    String catalogUri = catalogFile.toUri().toString();
    manager.setCatalogFiles(catalogUri);

    PSCatalogResolver resolver = new PSCatalogResolver(manager);
    assertNotNull(resolver);
    assertNotNull(resolver.getCatalog());
  }

  @Test
  void packagedCatalogsDoNotDeclareDoctype() throws Exception {
    for (String resource : new String[] {"PercussionXMLCatalog.xml", "CustomXMLCatalog.xml"}) {
      URL url = PSCatalogResolver.class.getClassLoader().getResource(resource);
      assertNotNull(url, "classpath resource missing: " + resource);
      try (InputStream in = url.openStream()) {
        String text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        // Normalize for assertion; packaged catalogs must not force external catalog.dtd
        assertFalse(
            text.toUpperCase().contains("<!DOCTYPE"),
            resource + " must not declare DOCTYPE (breaks OASIS parse under secured SAX)");
      }
    }
  }

  // Regression (#9673): a relative xsl:import href must resolve against the processor-supplied
  // base URI. Discarding base (super.resolve(href, null)) made CatalogResolver re-enter this
  // override via virtual dispatch until StackOverflowError.
  @Test
  void relativeHrefResolvesAgainstBase() throws Exception {
    Path imported = tempDir.resolve("security.xsl");
    Files.writeString(imported, "<xsl:stylesheet/>", StandardCharsets.UTF_8);
    Path main = tempDir.resolve("main.xsl");
    Files.writeString(main, "<xsl:stylesheet/>", StandardCharsets.UTF_8);

    PSCatalogResolver resolver = new PSCatalogResolver();
    Source source = resolver.resolve("security.xsl", main.toUri().toString());

    assertNotNull(source);
    // Compare as Paths: URL string forms vary (file:/ vs file:///) across resolvers/platforms.
    assertEquals(imported, Path.of(java.net.URI.create(source.getSystemId())));
    closeStreamSource(source);
  }

  private static void closeStreamSource(Source source) throws Exception {
    if (source instanceof StreamSource streamSource && streamSource.getInputStream() != null) {
      streamSource.getInputStream().close();
    }
  }

  // Regression (#9673): a relative href with no base and no internal/catalog mapping must fail
  // closed with a TransformerException, never recurse to StackOverflowError.
  @Test
  void relativeHrefWithoutBaseFailsClosedWithoutStackOverflow() {
    PSCatalogResolver resolver = new PSCatalogResolver();

    TransformerException ex =
        assertThrows(
            TransformerException.class, () -> resolver.resolve("security.xsl", null));

    assertTrue(
        ex.getMessage() != null && ex.getMessage().contains("security.xsl"),
        "failure must name the href, was: " + ex.getMessage());
    // A blank base is no base: it must also fail closed instead of letting the superclass
    // manufacture a working-directory file base.
    assertThrows(TransformerException.class, () -> resolver.resolve("security.xsl", ""));
    assertThrows(TransformerException.class, () -> resolver.resolve("security.xsl", "  "));
  }

  // The internal-request resolver is consulted before the fail-closed relative check, so an
  // internally served relative import still resolves without a base.
  @Test
  void internalResolverHandlesRelativeHrefWithoutBase() throws Exception {
    PSCatalogResolver resolver = new PSCatalogResolver();
    resolver.setInternalRequestURIResolver(
        (href, base) -> new StreamSource(new StringReader("<x/>"), "internal:security"));

    Source source = resolver.resolve("security.xsl", null);

    assertNotNull(source);
    assertEquals("internal:security", source.getSystemId());
  }

  // Catalogued absolute imports (the file:sys_resources/... shape used by trusted CMS
  // stylesheets) must keep resolving through the catalog.
  @Test
  void catalogMappedAbsoluteHrefStillResolves() throws Exception {
    Path imported = tempDir.resolve("sys_Security.xsl");
    Files.writeString(imported, "<xsl:stylesheet/>", StandardCharsets.UTF_8);
    String catalogXml =
        """
        <?xml version="1.0"?>
        <catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog" prefer="system">
          <uri name="file:sys_resources/stylesheets/sys_Security.xsl" uri="%s"/>
        </catalog>
        """
            .formatted(imported.toUri().toString());
    Path catalogFile = tempDir.resolve("test-catalog.xml");
    Files.writeString(catalogFile, catalogXml, StandardCharsets.UTF_8);

    CatalogManager manager = PSCatalogResolver.createDefaultCatalogManager();
    manager.setCatalogFiles(catalogFile.toUri().toString());
    PSCatalogResolver resolver = new PSCatalogResolver(manager);

    Source source =
        resolver.resolve("file:sys_resources/stylesheets/sys_Security.xsl", null);

    assertNotNull(source);
    assertEquals(imported, Path.of(java.net.URI.create(source.getSystemId())));
    closeStreamSource(source);
  }

  // A bare relative catalog mapping (no base available) still resolves through the catalog;
  // only unmapped relative hrefs fail closed.
  @Test
  void bareRelativeCatalogMappingResolvesWithoutBase() throws Exception {
    Path imported = tempDir.resolve("security.xsl");
    Files.writeString(imported, "<xsl:stylesheet/>", StandardCharsets.UTF_8);
    String catalogXml =
        """
        <?xml version="1.0"?>
        <catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog" prefer="system">
          <uri name="security.xsl" uri="%s"/>
        </catalog>
        """
            .formatted(imported.toUri().toString());
    Path catalogFile = tempDir.resolve("test-catalog.xml");
    Files.writeString(catalogFile, catalogXml, StandardCharsets.UTF_8);

    CatalogManager manager = PSCatalogResolver.createDefaultCatalogManager();
    manager.setCatalogFiles(catalogFile.toUri().toString());
    PSCatalogResolver resolver = new PSCatalogResolver(manager);

    Source source = resolver.resolve("security.xsl", null);

    assertNotNull(source);
    assertEquals(imported, Path.of(java.net.URI.create(source.getSystemId())));
    closeStreamSource(source);
  }

  @Test
  void apacheFeatureUrisAreRealFeatureIdsNotDocPages() {
    assertTrue(
        PSSecureXMLUtils.X1_GENERAL_EXTERNAL_ENTITIES_FEATURE.startsWith(
            "http://apache.org/xml/features/"),
        "external-general-entities must use Apache feature URI");
    assertTrue(
        PSSecureXMLUtils.X1_EXTERNAL_PARAMETER_ENTITIES_FEATURE.startsWith(
            "http://apache.org/xml/features/"),
        "external-parameter-entities must use Apache feature URI");
    assertFalse(
        PSSecureXMLUtils.X1_GENERAL_EXTERNAL_ENTITIES_FEATURE.contains("xerces.apache.org"),
        "must not use documentation-page URLs as feature IDs");
  }
}
