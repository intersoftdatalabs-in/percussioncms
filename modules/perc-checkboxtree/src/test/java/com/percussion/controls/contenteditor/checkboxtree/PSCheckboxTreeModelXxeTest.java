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
package com.percussion.controls.contenteditor.checkboxtree;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Regression test for code-scanning alert #664 ({@code java/xxe}):
 * {@link PSCheckboxTreeModel} fetches its XML definition document over HTTP
 * and parses it through {@code PSSecureXMLUtils} with {@code
 * PSXmlSecurityOptions.secure()} (DOCTYPE disallowed, external entities
 * hard-disabled). The served document is a loopback-only test fixture; a
 * fixed {@code pssessionid} is passed so the model never performs its
 * session-id lookup request.
 */
class PSCheckboxTreeModelXxeTest {

  private static HttpServer serveOnce(String xml) throws Exception {
    byte[] bytes = xml.getBytes(StandardCharsets.UTF_8);
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/tree.xml",
        exchange -> {
          exchange.getResponseHeaders().set("Content-Type", "text/xml; charset=utf-8");
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
          }
        });
    server.start();
    return server;
  }

  private static URL baseUrl(HttpServer server) throws Exception {
    return URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/").toURL();
  }

  private static String causeChainMessages(Throwable throwable) {
    StringBuilder messages = new StringBuilder();
    for (Throwable cause = throwable; cause != null; cause = cause.getCause()) {
      messages.append(cause.getClass().getName()).append(": ").append(cause.getMessage()).append('\n');
      if (cause.getCause() == cause) {
        break;
      }
    }
    return messages.toString();
  }

  @Test
  void plainTreeDocumentLoads() throws Exception {
    HttpServer server =
        serveOnce("<Tree label=\"root\"><Node id=\"1\" label=\"One\"/></Tree>");
    try {
      PSCheckboxTreeModel model =
          new PSCheckboxTreeModel(baseUrl(server), "tree.xml", "test-session-id");
      assertEquals("root", model.getRoot().toString());
      assertEquals(1, model.getChildCount(model.getRoot()));
    } finally {
      server.stop(0);
    }
  }

  @Test
  void xxeDoctypeIsRejected(@TempDir Path tempDir) throws Exception {
    Path secret = tempDir.resolve("secret.txt");
    Files.writeString(secret, "XXE_SECRET_MUST_NOT_LEAK");
    // The entity reference must sit in element content, not in an attribute
    // value: external general entities are illegal in attribute values even
    // for an unsecured parser, so an attribute payload would fail to parse
    // with or without secure() hardening and prove nothing (Erlang #9609).
    // In content this payload is well-formed and parses fine unsecured, so
    // the rejection below can only come from secure() disallowing DOCTYPE.
    String payload =
        "<?xml version=\"1.0\"?>"
            + "<!DOCTYPE Tree [<!ENTITY xxe SYSTEM \""
            + secret.toUri()
            + "\">]>"
            + "<Tree label=\"root\">&xxe;</Tree>";
    HttpServer server = serveOnce(payload);
    try {
      RuntimeException thrown =
          assertThrows(
              RuntimeException.class,
              () -> new PSCheckboxTreeModel(baseUrl(server), "tree.xml", "test-session-id"));
      String chain = causeChainMessages(thrown);
      // secure() disallows DOCTYPE outright, so the parse fails before any
      // external entity could be resolved.
      assertTrue(
          chain.contains("SAXParseException") || chain.contains("DOCTYPE"),
          "expected a DOCTYPE parse failure, got: " + chain);
      assertFalse(chain.contains("XXE_SECRET_MUST_NOT_LEAK"));
    } finally {
      server.stop(0);
    }
  }
}
