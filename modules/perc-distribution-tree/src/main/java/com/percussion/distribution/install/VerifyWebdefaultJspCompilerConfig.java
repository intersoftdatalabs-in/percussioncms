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
package com.percussion.distribution.install;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Build-time verification that the shipped CMS installer jar's assembled {@code
 * distribution/jetty/upstream/etc/webdefault-ee11.xml} pins the JSP servlet compiler source and
 * target VM to the project's Java baseline.
 *
 * <p>#9383: Jetty 12.1's ee11 deploy module reads {@code jetty.deploy.defaultsDescriptorPath}, so
 * the upstream {@code webdefault-ee11.xml} is the effective JSP descriptor. Jetty ships {@code
 * compilerSourceVM=compilerTargetVM=1.8}, which makes ECJ reject Java 14+ JSP syntax (the switch
 * expressions in {@code rxauth.jsp}) and returns HTTP 500 on a fresh server. The perc-jetty antrun
 * patch alone is not sufficient because {@code perc-distribution-tree} resolves the perc-jetty zip
 * from the local/remote repository; a fresh or isolated local repo can resolve a snapshot that
 * predates the patch. This gate runs on the final installer artifact (Maven {@code verify} phase),
 * not only the module-local target tree.
 *
 * <p>Bound via {@code exec-maven-plugin:java} so it runs identically on Windows, Linux, and macOS.
 * Like {@link VerifyJdbcDrivers}, {@code main} must not call {@link System#exit} under {@code
 * exec-maven-plugin:java} (in-process Maven JVM). See {@link BuildGateMains}.
 */
public final class VerifyWebdefaultJspCompilerConfig {

  static final int EXIT_OK = 0;
  static final int EXIT_INVOCATION = 1;
  static final int EXIT_ARTIFACT_MISSING = 2;
  static final int EXIT_DESCRIPTOR_MISSING = 3;
  static final int EXIT_DESCRIPTOR_UNREADABLE = 4;
  static final int EXIT_WRONG_COMPILER_VM = 5;

  static final String DEFAULT_EXPECTED_VM = "25";
  private static final String WEBDEFAULT_SUFFIX = "jetty/upstream/etc/webdefault-ee11.xml";
  private static final String DESCRIPTOR_ENTRY = "distribution/" + WEBDEFAULT_SUFFIX;

  private VerifyWebdefaultJspCompilerConfig() {}

  /**
   * Build-gate entry point; asserts the assembled installer jar's JSP descriptor uses the expected
   * compiler VM level.
   *
   * @param args CLI arguments; supports {@code --artifact <jar>} and {@code --expected-vm <level>}.
   */
  public static void main(String[] args) {
    BuildGateMains.complete(run(args), "VerifyWebdefaultJspCompilerConfig");
  }

  /**
   * Gate logic returning a process-style exit code (for tests and {@link #main}). Does not call
   * {@link System#exit}.
   */
  static int run(String[] args) {
    Path artifact = Paths.get("target", "perc-distribution-tree.jar");
    String expectedVm = DEFAULT_EXPECTED_VM;
    for (int i = 0; i < args.length; i++) {
      String flag = args[i];
      switch (flag) {
        case "--artifact":
          if (++i >= args.length) {
            System.err.println("ERROR: --artifact requires a value");
            return EXIT_INVOCATION;
          }
          artifact = Paths.get(args[i]);
          break;
        case "--expected-vm":
          if (++i >= args.length) {
            System.err.println("ERROR: --expected-vm requires a value");
            return EXIT_INVOCATION;
          }
          expectedVm = args[i];
          break;
        default:
          System.err.println("ERROR: unknown argument: " + flag);
          System.err.println(
              "Usage: VerifyWebdefaultJspCompilerConfig [--artifact <jar>] [--expected-vm <level>]");
          return EXIT_INVOCATION;
      }
    }
    if (expectedVm == null || expectedVm.isBlank()) {
      System.err.println("ERROR: --expected-vm must not be blank");
      return EXIT_INVOCATION;
    }
    if (!Files.isRegularFile(artifact)) {
      System.err.println("ERROR: installer artifact not found: " + artifact);
      return EXIT_ARTIFACT_MISSING;
    }

    Map<String, String> jspParams;
    String entryName;
    try (ZipFile zip = new ZipFile(artifact.toFile())) {
      ZipEntry entry = findDescriptorEntry(zip);
      if (entry == null) {
        System.err.println(
            "ERROR: " + DESCRIPTOR_ENTRY + " missing from installer artifact " + artifact);
        return EXIT_DESCRIPTOR_MISSING;
      }
      entryName = entry.getName();
      try (InputStream in = zip.getInputStream(entry)) {
        jspParams = jspServletInitParams(parseXml(in));
      }
    } catch (IOException | javax.xml.parsers.ParserConfigurationException
        | org.xml.sax.SAXException e) {
      System.err.println(
          "ERROR: failed to read/parse " + DESCRIPTOR_ENTRY + " from " + artifact + ": "
              + e.getMessage());
      return EXIT_DESCRIPTOR_UNREADABLE;
    }

    String sourceVm = jspParams.get("compilerSourceVM");
    String targetVm = jspParams.get("compilerTargetVM");
    if (!expectedVm.equals(sourceVm) || !expectedVm.equals(targetVm)) {
      System.err.println(
          "ERROR: " + entryName + " has compilerSourceVM=" + sourceVm + ", compilerTargetVM="
              + targetVm + "; expected " + expectedVm + " for both (#9383)");
      return EXIT_WRONG_COMPILER_VM;
    }
    System.out.println(
        "OK: " + entryName + " compilerSourceVM=" + sourceVm + " compilerTargetVM=" + targetVm);
    return EXIT_OK;
  }

  private static ZipEntry findDescriptorEntry(ZipFile zip) {
    ZipEntry preferred = zip.getEntry(DESCRIPTOR_ENTRY);
    if (preferred != null) {
      return preferred;
    }
    Enumeration<? extends ZipEntry> entries = zip.entries();
    while (entries.hasMoreElements()) {
      ZipEntry entry = entries.nextElement();
      if (!entry.isDirectory() && entry.getName().endsWith(WEBDEFAULT_SUFFIX)) {
        return entry;
      }
    }
    return null;
  }

  private static Document parseXml(InputStream in)
      throws javax.xml.parsers.ParserConfigurationException, org.xml.sax.SAXException, IOException {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(false);
    factory.setExpandEntityReferences(false);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setXIncludeAware(false);
    DocumentBuilder builder = factory.newDocumentBuilder();
    return builder.parse(in);
  }

  private static Map<String, String> jspServletInitParams(Document doc) throws IOException {
    NodeList servlets = doc.getElementsByTagName("servlet");
    Element jsp = null;
    for (int i = 0; i < servlets.getLength(); i++) {
      Element servlet = (Element) servlets.item(i);
      if ("jsp".equals(directChildText(servlet, "servlet-name"))) {
        jsp = servlet;
        break;
      }
    }
    if (jsp == null) {
      throw new IOException("descriptor has no <servlet> named jsp");
    }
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

  /** Lists the descriptor entries present in a zip; exposed for diagnostics/tests. */
  static List<String> descriptorEntries(Path artifact) throws IOException {
    List<String> found = new ArrayList<>();
    try (ZipFile zip = new ZipFile(artifact.toFile())) {
      Enumeration<? extends ZipEntry> entries = zip.entries();
      while (entries.hasMoreElements()) {
        ZipEntry entry = entries.nextElement();
        if (!entry.isDirectory() && entry.getName().endsWith(WEBDEFAULT_SUFFIX)) {
          found.add(entry.getName());
        }
      }
    }
    return found;
  }
}
