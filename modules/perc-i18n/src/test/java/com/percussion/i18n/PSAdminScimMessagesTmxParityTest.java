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
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Parity guard between Admin SCIM provisioning TypeScript message keys ({@code
 * WebUI/src/main/ts/admin/messages.ts}, {@code perc.ui.admin.scim@...}) and {@code CmsUi.tmx}
 * (#9366).
 *
 * <p>Asserts every {@code perc.ui.admin.scim@} key defined in {@code messages.ts} is cataloged
 * in {@code CmsUi.tmx} exactly once with a matching {@code en-us} source segment. Without this
 * link a renamed TS literal (for example the named-token revoke prompt) silently falls back to
 * English in every non-English locale while the shipped TMX translations stay unreachable.
 * Mirrors {@link PSAdminPackagesMessagesTmxParityTest}.
 */
public class PSAdminScimMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.admin.scim@";
  private static final Pattern KEY_PATTERN = Pattern.compile("\"(perc\\.ui\\.admin\\.scim@[^\"]+)\"");

  @Test
  public void allAdminScimKeys_areCatalogedInCmsUiTmx() throws Exception {
    Path messagesTs = resolveMessagesTs();
    assertNotNull(messagesTs, "WebUI/src/main/ts/admin/messages.ts not found");
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = new LinkedHashSet<>();
    Matcher matcher = KEY_PATTERN.matcher(Files.readString(messagesTs, StandardCharsets.UTF_8));
    while (matcher.find()) {
      tsKeys.add(matcher.group(1));
    }
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.admin.scim@ keys in admin/messages.ts");

    Map<String, List<String>> enSegsByTuid = loadAdminScimEnSegments(parse(cmsUi));
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : tsKeys) {
      collectKeyMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing perc.ui.admin.scim@ keys: " + missing);
    assertTrue(
        mismatched.isEmpty(), "CmsUi.tmx en-us segments differ from messages.ts: " + mismatched);
  }

  private static Map<String, List<String>> loadAdminScimEnSegments(Document doc) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      List<String> enSegs = enSegsByTuid.computeIfAbsent(tuid, k -> new ArrayList<>());
      collectEnglishSegments(tu, enSegs);
    }
    return enSegsByTuid;
  }

  private static void collectEnglishSegments(Element tu, List<String> enSegs) {
    NodeList tuvs = tu.getElementsByTagName("tuv");
    for (int j = 0; j < tuvs.getLength(); j++) {
      Element tuv = (Element) tuvs.item(j);
      if (!"en-us".equalsIgnoreCase(tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT))) {
        continue;
      }
      NodeList segs = tuv.getElementsByTagName("seg");
      if (segs.getLength() > 0) {
        enSegs.add(segs.item(0).getTextContent());
      }
    }
  }

  private static void collectKeyMismatch(
      String tuid, List<String> enSegs, List<String> missing, List<String> mismatched) {
    if (enSegs == null || enSegs.isEmpty()) {
      missing.add(tuid);
      return;
    }
    String expectedEn = tuid.substring(PREFIX.length());
    if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
      mismatched.add(tuid + " -> " + enSegs);
    }
  }

  private static Document parse(Path tmx) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    return factory.newDocumentBuilder().parse(tmx.toFile());
  }

  private static Path resolveMessagesTs() throws URISyntaxException {
    URL url = PSAdminScimMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      // Walk ancestors of the TMX resource (target/classes/i18n -> module -> repo root) so the
      // guard resolves messages.ts in both standalone-module and reactor-root builds.
      Path root = Paths.get(url.toURI()).getParent();
      for (int i = 0; i < 8 && root != null; i++) {
        Path candidate = root.resolve("WebUI").resolve("src").resolve("main").resolve("ts")
            .resolve("admin").resolve("messages.ts");
        if (Files.isRegularFile(candidate)) {
          return candidate;
        }
        root = root.getParent();
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("..", "..", "WebUI", "src", "main", "ts", "admin", "messages.ts"),
          Paths.get("WebUI", "src", "main", "ts", "admin", "messages.ts"),
        };
    for (Path candidate : candidates) {
      Path abs = candidate.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSAdminScimMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx"),
        };
    for (Path candidate : candidates) {
      Path abs = candidate.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }
}
