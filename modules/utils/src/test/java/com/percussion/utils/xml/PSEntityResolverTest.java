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

package com.percussion.utils.xml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.security.xml.PSCatalogResolver;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.apache.xml.resolver.CatalogManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.xml.sax.InputSource;

public class PSEntityResolverTest {

  private static final Logger log = LogManager.getLogger(PSEntityResolverTest.class);

  private static final String PUBLIC_ID = "-//W3C//ENTITIES_Latin_1_for_XHTML//EN";
  private static final String SYSTEM_ID = "https://www.percussion.com/DTD/HTMLlat1x.ent";

  @TempDir public Path temporaryFolder;
  private File testInstallRoot;
  private String rxdeploydir;

  @BeforeEach
  public void setup() throws IOException {
    rxdeploydir = System.getProperty("rxdeploydir");
    testInstallRoot = temporaryFolder.resolve("testInstallRoot").toFile();
    System.setProperty("rxdeploydir", testInstallRoot.getAbsolutePath());
  }

  @AfterEach
  public void teardown() {
    if (rxdeploydir != null) {
      System.setProperty("rxdeploydir", rxdeploydir);
    } else {
      System.clearProperty("rxdeploydir");
    }
  }

  @Test
  public void testExternalEntityOutsideOfInstall() throws IOException {
    // Hermetic local "install" DTD + XML catalog replacing the production @@rxdir@@ catalog.
    Path dtdDir = temporaryFolder.resolve("DTD");
    Files.createDirectories(dtdDir);
    Path entityFile = dtdDir.resolve("HTMLlat1x.ent");
    String entityContent =
        """
        <!ENTITY nbsp   "&#160;">
        <!ENTITY iexcl  "&#161;">
        """;
    Files.writeString(entityFile, entityContent, StandardCharsets.UTF_8);

    String catalogXml =
        """
        <?xml version="1.0"?>
        <catalog xmlns="urn:oasis:names:tc:entity:xmlns:xml:catalog" prefer="system">
          <public publicId="%s" uri="DTD/HTMLlat1x.ent"/>
          <system systemId="%s" uri="DTD/HTMLlat1x.ent"/>
        </catalog>
        """
            .formatted(PUBLIC_ID, SYSTEM_ID);
    Path catalogFile = temporaryFolder.resolve("PercussionXMLCatalog.xml");
    Files.writeString(catalogFile, catalogXml, StandardCharsets.UTF_8);

    CatalogManager manager = new CatalogManager();
    manager.setIgnoreMissingProperties(true);
    manager.setPreferPublic(false);
    manager.setUseStaticCatalog(false);
    manager.setVerbosity(0);
    manager.setCatalogFiles(catalogFile.toUri().toString());

    PSCatalogResolver resolver = new PSCatalogResolver(manager);
    InputSource src = resolver.resolveEntity(PUBLIC_ID, SYSTEM_ID);

    assertNotNull(src);
    assertEquals(PUBLIC_ID, src.getPublicId());
    assertNotNull(src.getSystemId());
    assertTrue(
        src.getSystemId().endsWith("HTMLlat1x.ent"),
        "entity should resolve to the local test DTD, was: " + src.getSystemId());
    assertNotNull(src.getByteStream(), "resolved entity must have a byte stream");

    log.info("Resolved {} to SYSTEM of: {}", src.getPublicId(), src.getSystemId());
    String resolved = inputSourceToString(src);
    assertTrue(
        resolved.contains("<!ENTITY nbsp"),
        "resolved entity content should come from the local test DTD");
  }

  private String inputSourceToString(InputSource src) throws IOException {
    try (InputStream r = src.getByteStream()) {
      return new String(r.readAllBytes(), StandardCharsets.UTF_8);
    }
  }
}
