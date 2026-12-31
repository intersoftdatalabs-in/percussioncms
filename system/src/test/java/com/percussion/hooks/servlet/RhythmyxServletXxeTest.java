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
package com.percussion.hooks.servlet;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.StringReader;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Document;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

/**
 * Regression test for code-scanning alert #582 ({@code java/xxe}):
 * {@link RhythmyxServlet#loadRhythmyxRoles} parses the Rhythmyx role-list
 * response through {@link RhythmyxServlet#createRoleListDocumentBuilder()},
 * which must reject DOCTYPE/external-entity payloads while still parsing a
 * plain role list (the only shape the servlet consumes).
 */
class RhythmyxServletXxeTest {

  @Test
  void plainRoleListParses() throws Exception {
    Document doc =
        RhythmyxServlet.createRoleListDocumentBuilder()
            .parse(new InputSource(new StringReader("<RoleList><Role name=\"Admin\"/><Role name=\"Editor\"/></RoleList>")));

    assertEquals(2, doc.getElementsByTagName("Role").getLength());
    assertEquals("Admin", doc.getElementsByTagName("Role").item(0).getAttributes().getNamedItem("name").getNodeValue());
  }

  @Test
  void xxeDoctypeIsRejected(@TempDir Path tempDir) throws Exception {
    Path secret = tempDir.resolve("secret.txt");
    Files.writeString(secret, "XXE_SECRET_MUST_NOT_LEAK");
    // The entity reference must sit in element content, not in an attribute
    // value: external general entities are illegal in attribute values even
    // for an unsecured parser, so an attribute payload would fail to parse
    // with or without secure() hardening and prove nothing (#9615; the
    // identical pattern was BLOCKed in sibling #9609). In content this
    // payload is well-formed and parses fine unsecured, so the rejection
    // below can only come from secure() disallowing DOCTYPE.
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE RoleList [<!ENTITY xxe SYSTEM \""
            + secret.toUri()
            + "\">]>"
            + "<RoleList><Role name=\"Admin\">&xxe;</Role></RoleList>";

    var builder = RhythmyxServlet.createRoleListDocumentBuilder();
    SAXException thrown =
        assertThrows(SAXException.class, () -> builder.parse(new InputSource(new StringReader(payload))));
    // secure() disallows DOCTYPE outright, so the parse fails before any
    // external entity could be resolved and the secret never appears.
    assertTrue(
        String.valueOf(thrown.getMessage()).contains("DOCTYPE"),
        "expected a DOCTYPE rejection, got: " + thrown.getMessage());
    assertFalse(String.valueOf(thrown.getMessage()).contains("XXE_SECRET_MUST_NOT_LEAK"));
  }
}
