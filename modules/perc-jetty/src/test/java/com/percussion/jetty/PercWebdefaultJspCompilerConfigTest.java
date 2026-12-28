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

package com.percussion.jetty;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * #8883: shipped JSP servlet descriptors must compile JSPs at the project's Java 25 baseline.
 *
 * <p>The Jetty 12.1 ee11 deploy module reads {@code jetty.deploy.defaultsDescriptorPath}, so the
 * deployed upstream {@code etc/webdefault-ee11.xml} is the effective webapp defaults descriptor and
 * overrides the JSP compiler level. Its upstream default {@code 1.8} rejects Java 14+ JSP syntax
 * (for example the switch expressions in {@code rxauth.jsp} backing {@code /auth/*}), returning
 * HTTP 500 on a fresh server. The {@code perc-webdefault.xml} overlay is kept in sync so both
 * descriptors declare the same level.
 */
class PercWebdefaultJspCompilerConfigTest {

  private static final String JAVA_BASELINE = "25";

  private static final Path MODULE_POM = Path.of("pom.xml");
  private static final Path REPO_POM = Path.of("modules", "perc-jetty").resolve(MODULE_POM);

  private static final Path PERC_WEBDEFAULT =
      Path.of("src", "main", "jetty", "defaults", "etc", "perc-webdefault.xml");
  private static final Path REPO_PERC_WEBDEFAULT =
      Path.of("modules", "perc-jetty").resolve(PERC_WEBDEFAULT);

  private static final Path MODULE_DIST_UPSTREAM_WEBDEFAULT =
      Path.of(
          "target", "distribution", "upstream", "etc", "webdefault-ee11.xml");
  private static final Path REPO_DIST_UPSTREAM_WEBDEFAULT =
      Path.of("modules", "perc-jetty").resolve(MODULE_DIST_UPSTREAM_WEBDEFAULT);

  @BeforeAll
  static void verifyBaselineMatchesToolchain() throws Exception {
    // Guard against drift between this assertion and the root Java toolchain pin.
    Path rootPom = findRepoRootPom();
    assertTrue(rootPom != null, "could not locate root pom.xml from " + cwd());
    Document doc = parseXml(rootPom);
    NodeList properties = doc.getElementsByTagName("properties");
    assertTrue(properties.getLength() >= 1, "root pom.xml must have a <properties> block");
    String javaVersion =
        directChildText((Element) properties.item(0), "java.version");
    assertTrue(javaVersion != null, "root pom.xml must declare <java.version>");
    assertEquals(
        JAVA_BASELINE,
        javaVersion,
        "JSP compiler source/target level must match root pom.xml java.version");
  }

  @Test
  void percWebdefaultJspServletUsesJavaBaseline() throws Exception {
    Path file = resolveExisting(PERC_WEBDEFAULT, REPO_PERC_WEBDEFAULT);
    Map<String, String> jspInitParams = jspServletInitParams(parseXml(file));
    assertEquals(JAVA_BASELINE, jspInitParams.get("compilerSourceVM"), file + " compilerSourceVM");
    assertEquals(JAVA_BASELINE, jspInitParams.get("compilerTargetVM"), file + " compilerTargetVM");
  }

  @Test
  void assembledUpstreamWebdefaultJspServletUsesJavaBaseline() throws Exception {
    Path file =
        resolveExisting(MODULE_DIST_UPSTREAM_WEBDEFAULT, REPO_DIST_UPSTREAM_WEBDEFAULT);
    // #9383: do not silently pass when the assembled descriptor is absent — the whole point
    // of this guard is to fail when the process-resources antrun patch did not run/apply.
    assertTrue(
        file != null,
        "assembled upstream webdefault-ee11.xml missing (looked for "
            + MODULE_DIST_UPSTREAM_WEBDEFAULT
            + " and "
            + REPO_DIST_UPSTREAM_WEBDEFAULT
            + "); antrun assembly did not stage it");
    Map<String, String> jspInitParams = jspServletInitParams(parseXml(file));
    assertEquals(
        JAVA_BASELINE,
        jspInitParams.get("compilerSourceVM"),
        "assembled " + file + " compilerSourceVM (antrun patch in pom.xml)");
    assertEquals(
        JAVA_BASELINE,
        jspInitParams.get("compilerTargetVM"),
        "assembled " + file + " compilerTargetVM (antrun patch in pom.xml)");
  }

  private static Map<String, String> jspServletInitParams(Document doc) {
    NodeList servlets = doc.getElementsByTagName("servlet");
    Element jsp = null;
    for (int i = 0; i < servlets.getLength(); i++) {
      Element servlet = (Element) servlets.item(i);
      String name = directChildText(servlet, "servlet-name");
      if ("jsp".equals(name)) {
        jsp = servlet;
        break;
      }
    }
    assertTrue(jsp != null, "descriptor has no <servlet> named jsp");
    Map<String, String> params = new HashMap<>();
    NodeList children = jsp.getChildNodes();
    for (int i = 0; i < children.getLength(); i++) {
      if (!(children.item(i) instanceof Element el)) {
        continue;
      }
      if ("init-param".equals(el.getTagName())) {
        String name = directChildText(el, "param-name");
        String value = directChildText(el, "param-value");
        if (name != null) {
          params.put(name, value);
        }
      }
    }
    return params;
  }

  private static String directChildText(Element parent, String tag) {
    NodeList children = parent.getChildNodes();
    for (int i = 0; i < children.getLength(); i++) {
      if (children.item(i) instanceof Element el && tag.equals(el.getTagName())) {
        String text = el.getTextContent();
        return text == null ? null : text.trim();
      }
    }
    return null;
  }

  private static Document parseXml(Path file) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(false);
    factory.setExpandEntityReferences(false);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (InputStream in = Files.newInputStream(file)) {
      return factory.newDocumentBuilder().parse(in);
    }
  }

  private static Path cwd() {
    return Path.of("").toAbsolutePath().normalize();
  }

  private static Path resolveExisting(Path moduleRelative, Path repoRelative) {
    Path cwd = cwd();
    Path[] candidates = {
      cwd.resolve(moduleRelative),
      cwd.resolve(repoRelative),
      cwd.getParent() != null ? cwd.getParent().resolve(repoRelative) : null
    };
    for (Path c : candidates) {
      if (c != null && Files.isRegularFile(c)) {
        return c.normalize();
      }
    }
    return null;
  }

  private static Path findRepoRootPom() {
    Path dir = cwd();
    while (dir != null) {
      Path pom = dir.resolve("pom.xml");
      if (Files.isRegularFile(pom) && Files.isRegularFile(dir.resolve(".mvn").resolve("wrapper"))) {
        return pom;
      }
      if (Files.isRegularFile(pom) && Files.isDirectory(dir.resolve("modules").resolve("perc-jetty"))) {
        return pom;
      }
      dir = dir.getParent();
    }
    return null;
  }
}
