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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.adminconsole.ServerConsoleResult;
import com.percussion.server.command.PSConsoleCommandException;
import jakarta.ws.rs.WebApplicationException;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;

/**
 * Admin server console adaptor gates and result mapping (#8175). Command parsing/execution is
 * substituted via the runner seam so no live server singletons are required.
 */
@Tag("UnitTest")
class ServerConsoleAdaptorTest {

  private static ServerConsoleAdaptor adminAdaptor(ServerConsoleAdaptor.ConsoleCommandRunner runner) {
    return new ServerConsoleAdaptor(() -> true, runner);
  }

  private static Document resultDoc(String command, String code, String text) {
    try {
      Document doc =
          DocumentBuilderFactory.newInstance().newDocumentBuilder().newDocument();
      org.w3c.dom.Element root = doc.createElement("PSXConsoleCommandResults");
      doc.appendChild(root);
      append(doc, root, "command", command);
      append(doc, root, "resultCode", code);
      append(doc, root, "resultText", text);
      return doc;
    } catch (Exception e) {
      throw new IllegalStateException("test document build failed", e);
    }
  }

  private static void append(Document doc, org.w3c.dom.Element root, String tag, String text) {
    org.w3c.dom.Element el = doc.createElement(tag);
    el.setTextContent(text);
    root.appendChild(el);
  }

  @Test
  void executeBlankIsIllegalArgument() {
    ServerConsoleAdaptor adaptor = adminAdaptor(cmd -> resultDoc(cmd, "0", "ok"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.execute("   "));
  }

  @Test
  void executeNullIsIllegalArgument() {
    ServerConsoleAdaptor adaptor = adminAdaptor(cmd -> resultDoc(cmd, "0", "ok"));
    assertThrows(IllegalArgumentException.class, () -> adaptor.execute(null));
  }

  @Test
  void executeNonAdminIs403() {
    ServerConsoleAdaptor adaptor =
        new ServerConsoleAdaptor(() -> false, cmd -> resultDoc(cmd, "0", "ok"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.execute("show version"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void executeMapsResultDocument() {
    ServerConsoleAdaptor adaptor =
        adminAdaptor(cmd -> resultDoc("show version", "0", "Version 8.2.0"));
    ServerConsoleResult out = adaptor.execute("show version");
    assertEquals("show version", out.getCommand());
    assertEquals("0", out.getResultCode());
    assertEquals("Version 8.2.0", out.getResultText());
    assertTrue(out.isSuccess());
  }

  @Test
  void executeParserRejectionPropagatesAsIllegalArgument() {
    ServerConsoleAdaptor adaptor =
        adminAdaptor(
            cmd -> {
              throw new IllegalArgumentException("Invalid command: bogus");
            });
    assertThrows(IllegalArgumentException.class, () -> adaptor.execute("bogus"));
  }

  @Test
  void executeFailureIs500() {
    ServerConsoleAdaptor adaptor =
        adminAdaptor(
            cmd -> {
              throw new PSConsoleCommandException(
                  com.intsof.percussioncms.auditlog.codes.ServerErrorCodes
                      .UNEXPECTED_EXCEPTION_CONSOLE);
            });
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.execute("show version"));
    assertEquals(500, ex.getResponse().getStatus());
  }

  @Test
  void executeNullDocumentIs500() {
    ServerConsoleAdaptor adaptor = adminAdaptor(cmd -> null);
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.execute("show version"));
    assertEquals(500, ex.getResponse().getStatus());
  }
}
