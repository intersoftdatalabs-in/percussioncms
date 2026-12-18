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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Developer Pipelines updater key + transaction-scope keys (TXN-02 multi-table mutations,
 * parent #1690/#8404) are present in {@code DeveloperUi.tmx} with the English fallback segments
 * used by {@code WebUI/src/main/ts/developer/messages.ts}. Covers the #7457/#7458 updater and
 * transaction-mode sections plus the #8404 multi-table qualified-key/atomic fan-out hints.
 */
public class PSDeveloperPipelineTransactionMutationKeysTmxTest {

  /** {@code perc.ui.developer@...} keys for updater/tx-scope sections (en-us fallback text). */
  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Append key column from catalog",
          "Catalog primary-key columns",
          "Update policy",
          "Allow insert, update, and delete independently on this native update resource. All three off locks the resource: Test invoke with a mutation operation then fails closed. Classic XML Applications are not rewritten.",
          "Allow inserts",
          "Allow updates",
          "Allow deletes",
          "Key columns",
          "Comma-separated backend key columns for row identity (UPD-02). Each entry must match a mapped backend column; multi-table tanks require table-qualified alias.column entries. Blank, duplicate, or unknown entries are rejected (UPD-03). Leave empty to persist no keys.",
          "TYPE, NAME",
          "Multi-table tanks require table-qualified keys (alias.column) for every table written. The planner fans out one plan per table in join order and fails closed when a written table has no key.",
          "L.ID, X.ID",
          "Key column entries must not be blank. Remove the extra comma, or clear the field to persist no keys.",
          "Save update policy",
          "Saving…",
          "Update policy saved.",
          "Could not save update policy.",
          "Enter a resource name before saving the update policy.",
          "Transaction scope",
          "Atomicity for multi-plan update mutations on this native update resource: none commits each plan independently, row commits each plan in its own transaction, all shares one transaction so any failure rolls back every plan, including multi-table fan-out writes (TXN-02). Unknown modes are rejected; classic XML Applications are not rewritten.",
          "Multi-table writes fan out one plan per table in join order (DELETE runs in reverse). Use all to roll back every table when any plan fails.",
          "Scope",
          "none — each plan auto-commits",
          "row — commit per plan",
          "all — one transaction, roll back all on failure",
          "Save transaction scope",
          "Transaction scope saved.",
          "Could not save transaction scope.",
          "Enter a resource name before saving the transaction scope.");

  @Test
  public void updaterAndTransactionScopeKeys_areRegisteredWithEnglishFallback() throws Exception {
    Map<String, List<String>> enByTuid = loadDeveloperEnglishSegments();
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    List<String> duplicates = new ArrayList<>();
    for (String en : EXPECTED_ENGLISH) {
      String tuid = "perc.ui.developer@" + en;
      List<String> shipped = enByTuid.get(tuid);
      if (shipped == null || shipped.isEmpty()) {
        missing.add(tuid);
      } else if (shipped.size() > 1) {
        duplicates.add(tuid);
      } else if (!en.equals(shipped.get(0))) {
        mismatched.add(tuid + " -> " + shipped.get(0));
      }
    }
    assertTrue(
        missing.isEmpty(),
        "DeveloperUi.tmx missing updater/transaction-scope keys: " + missing);
    assertTrue(duplicates.isEmpty(), "DeveloperUi.tmx duplicate updater/tx keys: " + duplicates);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx English fallback differs from messages.ts: " + mismatched);
    assertEquals(EXPECTED_ENGLISH.size(), EXPECTED_ENGLISH.stream().distinct().count());
  }

  private static Map<String, List<String>> loadDeveloperEnglishSegments() throws Exception {
    Path tmx = resolveDeveloperUiTmx();
    assertNotNull(tmx, "DeveloperUi.tmx not found");
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    Document doc = factory.newDocumentBuilder().parse(tmx.toFile());
    Map<String, List<String>> out = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.developer@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if (!"en-us".equalsIgnoreCase(tuv.getAttribute("xml:lang"))) {
          continue;
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          out.computeIfAbsent(tuid, k -> new ArrayList<>())
              .add(segs.item(0).getTextContent());
        }
      }
    }
    return out;
  }

  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperPipelineTransactionMutationKeysTmxTest.class.getResource("/i18n/DeveloperUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "DeveloperUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "DeveloperUi.tmx"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }
}
