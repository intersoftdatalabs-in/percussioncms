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
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.rest.adminconsole.ServerConsoleResult;
import com.percussion.server.command.PSConsoleCommandException;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.data.PSUserProviderType;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import java.lang.reflect.Field;
import javax.xml.XMLConstants;
import javax.xml.transform.TransformerFactory;
import java.util.List;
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
  void executeNonAdminBlankIs403Not400() {
    // Residual nit (#8244): the Admin gate runs before blank validation so
    // non-Admin callers cannot distinguish blank from well-formed commands.
    ServerConsoleAdaptor adaptor =
        new ServerConsoleAdaptor(() -> false, cmd -> resultDoc(cmd, "0", "ok"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.execute("   "));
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
  void executeMapsRconsoleConfirmationCodesToSuccess() {
    // BLOCK 2 (#8195): successful commands emit RCONSOLE_* confirmation codes
    // (flush cache 1532, generic success 1545, folder-cache 1554, app restarted 1515);
    // they must render as success, not as errors.
    for (String code : new String[] {"1532", "1545", "1554", "1515"}) {
      ServerConsoleAdaptor adaptor =
          adminAdaptor(cmd -> resultDoc(cmd, code, "confirmation message"));
      ServerConsoleResult out = adaptor.execute("flush cache");
      assertEquals(code, out.getResultCode());
      assertTrue(out.isSuccess(), "code " + code + " is success");
    }
  }

  @Test
  void executeMapsEngineFailureCodeToFailure() {
    // RCONSOLE_UNABLE_TO_EXECUTE_CACHE_COMMAND (1541) surfaces an engine failure.
    ServerConsoleAdaptor adaptor =
        adminAdaptor(cmd -> resultDoc(cmd, "1541", "unable to execute cache command"));
    ServerConsoleResult out = adaptor.execute("restart cache");
    assertEquals("1541", out.getResultCode());
    assertFalse(out.isSuccess());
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

  @Test
  void payloadTransformerFactoryIsXxeHardened() throws Exception {
    // BLOCK 1 (#8195): the console payload sink must serialize through the secured
    // factory (PSSecureXMLUtils) — external DTD/stylesheet access disabled — and must
    // not fall back to a bare TransformerFactory with external access permitted.
    TransformerFactory factory = ServerConsoleAdaptor.newPayloadTransformerFactory();
    assertEquals("", factory.getAttribute(XMLConstants.ACCESS_EXTERNAL_DTD));
    assertEquals("", factory.getAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET));
    assertTrue(factory.getFeature(XMLConstants.FEATURE_SECURE_PROCESSING));
  }

  @Test
  void executeEscapesPayloadMarkupWhenSerializing() {
    // Entity-looking payload text must serialize literally (escaped), never resolved:
    // the secured transformer only copies the already-parsed DOM, it resolves nothing.
    Document doc = resultDoc("show status search", "0", "");
    org.w3c.dom.Element status = doc.createElement("PSXSearchStatus");
    status.setTextContent("indexed &amp; ready <ok>");
    doc.getDocumentElement().appendChild(status);
    ServerConsoleAdaptor adaptor = adminAdaptor(cmd -> doc);
    ServerConsoleResult out = adaptor.execute("show status search");
    assertTrue(out.isSuccess());
    assertTrue(out.getResultText().contains("PSXSearchStatus"));
    assertTrue(out.getResultText().contains("&amp;amp;"));
    assertTrue(out.getResultText().contains("&lt;ok&gt;"));
  }

  @Test
  void executeSerializesSiblingPayloadWhenResultTextBlank() throws Exception {
    Document doc =
        DocumentBuilderFactory.newInstance().newDocumentBuilder().newDocument();
    org.w3c.dom.Element root = doc.createElement("PSXConsoleCommandResults");
    doc.appendChild(root);
    append(doc, root, "command", "show status server");
    append(doc, root, "resultCode", "0");
    append(doc, root, "resultText", "");
    org.w3c.dom.Element status = doc.createElement("PSXServerStatus");
    org.w3c.dom.Element item = doc.createElement("uptime");
    item.setTextContent("12345");
    status.appendChild(item);
    root.appendChild(status);
    ServerConsoleAdaptor adaptor = adminAdaptor(cmd -> doc);
    ServerConsoleResult out = adaptor.execute("show status server");
    assertEquals("0", out.getResultCode());
    assertTrue(out.isSuccess());
    assertTrue(out.getResultText().contains("PSXServerStatus"));
    assertTrue(out.getResultText().contains("12345"));
  }

  @Test
  void executeDefaultsMissingResultCodeToSuccess() throws Exception {
    Document doc =
        DocumentBuilderFactory.newInstance().newDocumentBuilder().newDocument();
    org.w3c.dom.Element root = doc.createElement("PSXConsoleCommandResults");
    doc.appendChild(root);
    append(doc, root, "command", "dump usersessions");
    org.w3c.dom.Element sessions = doc.createElement("UserSessions");
    sessions.setTextContent("none");
    root.appendChild(sessions);
    ServerConsoleAdaptor adaptor = adminAdaptor(cmd -> doc);
    ServerConsoleResult out = adaptor.execute("dump usersessions");
    assertEquals("0", out.getResultCode());
    assertTrue(out.isSuccess());
    assertTrue(out.getResultText().contains("UserSessions"));
  }

  @Test
  void realParserRejectionTranslatesToIllegalArgument() {
    // Exercises the production runCommand seam (real PSConsoleCommandParser,
    // no server singletons): unparseable text must surface as 400-mapped
    // IllegalArgumentException, never a raw PSException.
    IllegalArgumentException ex =
        assertThrows(
            IllegalArgumentException.class,
            () -> ServerConsoleAdaptor.runCommand("frobnicate widget"));
    assertTrue(ex.getCause() instanceof com.percussion.error.PSException);
  }

  @Test
  void isCurrentUserAdminWithoutUserServiceIsFalse() {
    ServerConsoleAdaptor adaptor = new ServerConsoleAdaptor(() -> true, cmd -> null);
    assertFalse(adaptor.isCurrentUserAdmin());
  }

  @Test
  void isCurrentUserAdminResolvesServiceAdmin() throws Exception {
    assertTrue(withUserService("Admin", true, false).isCurrentUserAdmin());
    assertFalse(withUserService("editor1", false, false).isCurrentUserAdmin());
  }

  @Test
  void isCurrentUserAdminRejectsNullOrBlankUser() throws Exception {
    ServerConsoleAdaptor adaptor = withUserService(null, true, false);
    assertFalse(adaptor.isCurrentUserAdmin());
    PSCurrentUser blank = new PSCurrentUser();
    blank.setName("  ");
    IPSUserService service = mock(IPSUserService.class);
    when(service.getCurrentUser()).thenReturn(blank);
    assertFalse(withService(service).isCurrentUserAdmin());
  }

  @Test
  void isCurrentUserAdminFailsClosedOnServiceError() throws Exception {
    assertFalse(withUserService("Admin", true, true).isCurrentUserAdmin());
  }

  private static ServerConsoleAdaptor withUserService(
      String name, boolean admin, boolean fail) throws Exception {
    IPSUserService service = mock(IPSUserService.class);
    if (fail) {
      when(service.getCurrentUser()).thenThrow(new PSDataServiceException("db down"));
    } else if (name == null) {
      when(service.getCurrentUser()).thenReturn(null);
    } else {
      PSCurrentUser user = new PSCurrentUser();
      user.setName(name);
      user.setProviderType(PSUserProviderType.INTERNAL);
      when(service.getCurrentUser()).thenReturn(user);
      when(service.isAdminUser(name)).thenReturn(admin);
    }
    return withService(service);
  }

  private static ServerConsoleAdaptor withService(IPSUserService service) throws Exception {
    ServerConsoleAdaptor adaptor = new ServerConsoleAdaptor(() -> true, cmd -> null);
    Field field = ServerConsoleAdaptor.class.getDeclaredField("userService");
    field.setAccessible(true);
    field.set(adaptor, service);
    return adaptor;
  }
}
