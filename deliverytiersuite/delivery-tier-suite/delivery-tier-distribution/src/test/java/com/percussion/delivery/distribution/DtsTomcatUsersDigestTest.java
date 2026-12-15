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

package com.percussion.delivery.distribution;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Regression guard for #8198/#6939: no deliverymanager ({@code ps_manager}) password literal is
 * committed in the distribution pom or its Tomcat users template, and the built {@code
 * Deployment/Server/conf/tomcat-users.xml} carries either the operator-configured SHA-1 hex digest
 * or an empty locked slot — never a plaintext secret.
 *
 * <p>The shipped {@code server.xml} authenticates the {@code UserDatabaseRealm} through {@code
 * MessageDigestCredentialHandler algorithm="SHA"}, which compares SHA-1 hex digests. A verbatim
 * secret in the stored slot can never match what the handler computes from the presented
 * credential, so every BASIC-authenticated retrieval call (form summaries, CSV export) answers 401
 * until the credential is seeded/configured.
 *
 * <p>The digest is externalized via the Maven property {@code dts.deliverymanager.password.digest}
 * (or environment variable {@code DTS_DELIVERY_PASSWORD_DIGEST}); {@code maven-resources-plugin}
 * filters {@code src/main/tomcat11/conf/tomcat-users.xml} into {@code target/generated-config} and
 * Cargo copies it as a config file. The jetty9x profile keeps its own Jetty {@code
 * HashLoginService} realm ({@code dts-realm.properties}), which ships locked with no {@code
 * ps_manager} entry at all (#8220) — Jetty denies unknown users unconditionally, so the legacy
 * realm fail-closes until an operator supplies their own file via {@code config.home}.
 *
 * <p>The shipping-jar assertion is a no-op when {@code target/delivery-tier-distribution.jar} is
 * absent (IDE / ad-hoc runs); the source-tree assertions always run.
 */
class DtsTomcatUsersDigestTest {

  private static final String PASSWORD_PROPERTY = "dts.deliverymanager.password.digest";
  private static final String PASSWORD_ENV = "DTS_DELIVERY_PASSWORD_DIGEST";

  // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #6939, same as
  // DtsInstallerJarContainsTomcatTreeTest) — java.util.zip entry names always use '/',
  // never an OS filesystem separator.
  private static final String SHIPPED_TOMCAT_USERS_ENTRY =
      "distribution/Deployment/Server/conf/tomcat-users.xml";

  private static final Pattern PASSWORD_ELEMENT =
      Pattern.compile("<password>([^<]*)</password>");
  private static final Pattern USER_PASSWORD_ATTR =
      Pattern.compile("<user\\b[^>]*\\bpassword=\"([^\"]*)\"");
  private static final Pattern SHA1_HEX = Pattern.compile("^[0-9a-fA-F]{40}$");

  /**
   * Source-tree guard: the pom must not hardcode a cargo {@code <users>} password literal, must
   * externalize the digest through a property that defaults empty, must activate the env provider
   * profile, and the filtered template/user database must carry that externalized value. The
   * shipped {@code server.xml} must still declare the SHA credential handler.
   */
  @Test
  void sourceCargoUsersExternalizesDeliveryManagerPassword() throws Exception {
    Path pom = Path.of("pom.xml");
    assertTrue(Files.isRegularFile(pom), () -> "missing " + pom.toAbsolutePath());
    String pomXml = Files.readString(pom, StandardCharsets.UTF_8);

    Matcher passwordElements = PASSWORD_ELEMENT.matcher(pomXml);
    while (passwordElements.find()) {
      String value = passwordElements.group(1);
      boolean externalized =
          value.isEmpty() || (value.startsWith("${") && value.endsWith("}"));
      assertTrue(
          externalized,
          "pom must not hardcode a cargo <password> literal (#8198; non-placeholder value at"
              + " pom.xml offset "
              + passwordElements.start()
              + ")");
    }

    assertTrue(
        pomXml.contains("<" + PASSWORD_PROPERTY + "/>")
            || pomXml.contains(
                "<" + PASSWORD_PROPERTY + "></" + PASSWORD_PROPERTY + ">"),
        "pom properties must leave "
            + PASSWORD_PROPERTY
            + " empty by default so no credential is committed (#8198)");
    assertTrue(
        pomXml.contains("<name>env." + PASSWORD_ENV + "</name>"),
        "pom must activate the env provider profile for " + PASSWORD_ENV + " (#8198)");
    assertTrue(
        pomXml.contains("${project.build.directory}/generated-config/tomcat-users.xml"),
        "default-build cargo configfiles must consume the filtered tomcat-users template (#8198)");

    Path template = Path.of("src", "main", "tomcat11", "conf", "tomcat-users.xml");
    assertTrue(Files.isRegularFile(template), () -> "missing " + template.toAbsolutePath());
    String templateXml = Files.readString(template, StandardCharsets.UTF_8);
    assertTrue(
        templateXml.contains(
            "<user name=\"ps_manager\" password=\"${" + PASSWORD_PROPERTY + "}\""),
        "tomcat-users template must externalize the ps_manager digest via ${"
            + PASSWORD_PROPERTY
            + "} (#8198)");
    Matcher userAttrs = USER_PASSWORD_ATTR.matcher(templateXml);
    while (userAttrs.find()) {
      String value = userAttrs.group(1);
      boolean externalized =
          value.isEmpty() || (value.startsWith("${") && value.endsWith("}"));
      assertTrue(
          externalized,
          "tomcat-users template must not hardcode a password literal (#8198)");
    }

    Path generated = Path.of("target", "generated-config", "tomcat-users.xml");
    if (Files.isRegularFile(generated)) {
      String generatedXml = Files.readString(generated, StandardCharsets.UTF_8);
      Element psManager = findUserByName(parseXml(generatedXml), "ps_manager");
      assertNotNull(psManager, "filtered tomcat-users.xml must define the ps_manager user");
      String stored = psManager.getAttribute("password");
      String configured = configuredDigest();
      assertTrue(
          configured.isEmpty() ? stored.isEmpty() : SHA1_HEX.matcher(stored).matches(),
          "filtered tomcat-users.xml must carry the configured SHA-1 digest or an empty locked"
              + " slot, never a placeholder or plaintext secret (#8198)");
      assertEquals(
          configured,
          stored,
          "filtered tomcat-users.xml must resolve " + PASSWORD_PROPERTY + " (#8198)");
    }

    Path serverXml = Path.of("src", "main", "tomcat11", "conf", "server.xml");
    assertTrue(Files.isRegularFile(serverXml), () -> "missing " + serverXml.toAbsolutePath());
    String server = Files.readString(serverXml, StandardCharsets.UTF_8);
    assertTrue(
        server.contains("MessageDigestCredentialHandler")
            && server.contains("algorithm=\"SHA\""),
        "shipped server.xml must keep MessageDigestCredentialHandler algorithm=\"SHA\";"
            + " removing it changes what the stored tomcat-users.xml digest must be (#6939)");
  }

  /**
   * Shipping-jar guard: the assembled tomcat-users.xml defines {@code ps_manager} with either a
   * SHA-1 hex digest or an empty locked slot, never a plaintext secret. The configured-digest
   * equality check lives in {@link #sourceCargoUsersExternalizesDeliveryManagerPassword()} because
   * this test runs in the Maven {@code test} phase, before {@code package}, where an existing jar
   * may still be from a previous build (use {@code clean package} when switching credentials).
   */
  @Test
  void shippingJarTomcatUsersCarriesDigestOrLockedSlot() throws Exception {
    Path jar = Path.of("target", "delivery-tier-distribution.jar");
    if (!Files.isRegularFile(jar)) {
      return;
    }

    String usersXml;
    try (ZipFile zip = new ZipFile(jar.toFile())) {
      ZipEntry entry = zip.getEntry(SHIPPED_TOMCAT_USERS_ENTRY);
      if (entry == null) {
        fail(
            "Missing zip entry: "
                + SHIPPED_TOMCAT_USERS_ENTRY
                + ";"
                + " Cargo package was not staged before jar packaging."
                + " See antrun id=stage-cargo-package-into-assembly.");
      }
      try (InputStream in = zip.getInputStream(entry)) {
        usersXml = new String(in.readAllBytes(), StandardCharsets.UTF_8);
      }
    }

    Element psManager = findUserByName(parseXml(usersXml), "ps_manager");
    assertNotNull(psManager, "shipped tomcat-users.xml must define the ps_manager user");
    String stored = psManager.getAttribute("password");
    assertTrue(
        stored.isEmpty() || SHA1_HEX.matcher(stored).matches(),
        "shipped tomcat-users.xml must store a SHA-1 hex digest (or an empty locked slot),"
            + " never a plaintext deliverymanager password (#6939/#8198)");
  }

  /**
   * Regression guard for #8220: the jetty9x {@code HashLoginService} realm ships locked — the
   * source {@code dts-realm.properties} must define no realm entry at all (comments and blank
   * lines only) and must carry no credential-looking value. Jetty denies unknown users unconditionally, so an entry-less
   * realm fail-closes the five {@code HashLoginService} beans in {@code dts-realm.xml} until an
   * operator supplies their own realm file. Only comment and blank lines are allowed to mention
   * the login; the failure message names the offending line number, never its content.
   */
  @Test
  void jettyRealmShipsLockedWithoutCredential() throws Exception {
    Path realm = Path.of("src", "main", "resources", "etc", "dts-realm.properties");
    assertTrue(Files.isRegularFile(realm), () -> "missing " + realm.toAbsolutePath());
    java.util.List<String> lines = Files.readAllLines(realm, StandardCharsets.UTF_8);
    for (int i = 0; i < lines.size(); i++) {
      String trimmed = lines.get(i).trim();
      if (trimmed.isEmpty() || trimmed.startsWith("#")) {
        continue;
      }
      fail(
          "dts-realm.properties ships locked: no realm entry may be committed (#8220; line "
              + (i + 1)
              + ")");
    }
    String content = String.join("\n", lines);
    assertTrue(
        !Pattern.compile("[0-9a-fA-F]{40}").matcher(content).find(),
        "dts-realm.properties must not commit a credential-looking value (#8220)");
  }

  private static String configuredDigest() {
    String property = System.getProperty(PASSWORD_PROPERTY);
    if (property != null) {
      return property.trim();
    }
    String env = System.getenv(PASSWORD_ENV);
    return env == null ? "" : env.trim();
  }

  /**
   * Parses trusted build output (the filtered tomcat-users.xml, which carries no DOCTYPE);
   * external entities stay disabled as defense in depth.
   */
  private static Document parseXml(String xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    return factory.newDocumentBuilder().parse(new InputSource(new StringReader(xml)));
  }

  private static Element findUserByName(Document doc, String name) {
    NodeList users = doc.getElementsByTagName("user");
    for (int i = 0; i < users.getLength(); i++) {
      Element el = (Element) users.item(i);
      if (name.equals(el.getAttribute("name"))) {
        return el;
      }
    }
    return null;
  }
}
