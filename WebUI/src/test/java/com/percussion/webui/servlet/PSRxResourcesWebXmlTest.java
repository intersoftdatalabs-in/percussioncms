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
package com.percussion.webui.servlet;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashSet;
import java.util.Set;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.Test;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Guards the {@code PSRxResourcesServlet} mappings in {@code WEB-INF/web.xml} and their
 * authentication entry in {@code system-security-conf.xml} (#8129, #9012).
 *
 * <p>{@code PSDispatcherFilter} strips the {@code /Rhythmyx} prefix before forwarding into
 * this webapp, so the unprefixed mappings do the serving; the prefixed twins keep direct
 * hits on the exact mapping (same pattern as the #6140 retired-scheduler entries).
 */
public class PSRxResourcesWebXmlTest {

  private static final String SERVLET_NAME = "PSRxResourcesServlet";
  private static final String SERVLET_CLASS =
      "com.percussion.webui.servlet.PSRxResourcesServlet";

  @Test
  public void rxResourcesServletIsMappedForAllTreesAndPrefixes() throws Exception {
    Path webXml =
        Paths.get(
            System.getProperty("user.dir"), "src", "main", "webapp", "WEB-INF", "web.xml");
    if (!Files.isRegularFile(webXml)) {
      fail("web.xml not found at " + webXml);
    }
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    Element root =
        factory.newDocumentBuilder().parse(webXml.toFile()).getDocumentElement();

    boolean declared = false;
    NodeList servlets = root.getElementsByTagName("servlet");
    for (int i = 0; i < servlets.getLength(); i++) {
      Element servlet = (Element) servlets.item(i);
      if (SERVLET_NAME.equals(textOf(servlet, "servlet-name"))
          && SERVLET_CLASS.equals(textOf(servlet, "servlet-class"))) {
        declared = true;
        break;
      }
    }
    assertTrue(SERVLET_NAME + " must be declared with class " + SERVLET_CLASS, declared);

    Set<String> patterns = new HashSet<>();
    NodeList mappings = root.getElementsByTagName("servlet-mapping");
    for (int i = 0; i < mappings.getLength(); i++) {
      Element mapping = (Element) mappings.item(i);
      if (!SERVLET_NAME.equals(textOf(mapping, "servlet-name"))) {
        continue;
      }
      NodeList urlPatterns = mapping.getElementsByTagName("url-pattern");
      for (int j = 0; j < urlPatterns.getLength(); j++) {
        patterns.add(urlPatterns.item(j).getTextContent().trim());
      }
    }
    for (String expected :
        new String[] {
          "/rx_resources/*", "/sys_resources/*", "/web_resources/*",
          "/Rhythmyx/rx_resources/*", "/Rhythmyx/sys_resources/*",
          "/Rhythmyx/web_resources/*"
        }) {
      assertTrue(
          SERVLET_NAME + " must map " + expected + " (found mappings: " + patterns + ")",
          patterns.contains(expected));
    }
  }

  @Test
  public void webResourcesThemeServingRequiresFormAuthentication() throws Exception {
    Path securityConf =
        Paths.get(
            System.getProperty("user.dir"),
            "src",
            "main",
            "webapp",
            "WEB-INF",
            "config",
            "security",
            "system-security-conf.xml");
    if (!Files.isRegularFile(securityConf)) {
      fail("system-security-conf.xml not found at " + securityConf);
    }
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    Element root =
        factory.newDocumentBuilder().parse(securityConf.toFile()).getDocumentElement();

    Set<String> formPatterns = new HashSet<>();
    Set<String> anonymousPatterns = new HashSet<>();
    NodeList paths = root.getElementsByTagName("path");
    for (int i = 0; i < paths.getLength(); i++) {
      Element path = (Element) paths.item(i);
      String authType = path.getAttribute("authType");
      String value = path.getTextContent().trim();
      if ("form".equalsIgnoreCase(authType)) {
        formPatterns.add(value);
      } else if ("anonymous".equalsIgnoreCase(authType)) {
        anonymousPatterns.add(value);
      }
    }
    assertTrue(
        "/web_resources/* must require form authentication (found form entries: "
            + formPatterns
            + ")",
        formPatterns.contains("/web_resources/*"));
    assertFalse(
        "/web_resources/* must not be anonymous (found anonymous entries: "
            + anonymousPatterns
            + ")",
        anonymousPatterns.contains("/web_resources/*"));
  }

  private static String textOf(Element parent, String tag) {
    NodeList nodes = parent.getElementsByTagName(tag);
    if (nodes.getLength() == 0) {
      return null;
    }
    return nodes.item(0).getTextContent().trim();
  }
}
