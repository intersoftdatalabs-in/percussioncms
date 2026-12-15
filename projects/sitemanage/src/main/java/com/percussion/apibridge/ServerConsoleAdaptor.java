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

import com.percussion.error.PSException;
import com.percussion.rest.adminconsole.IServerConsoleAdaptor;
import com.percussion.rest.adminconsole.ServerConsoleResult;
import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.server.IPSConsoleCommand;
import com.percussion.server.PSRequest;
import com.percussion.server.command.PSConsoleCommandParser;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.share.service.exception.PSDataServiceException;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.function.BooleanSupplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.w3c.dom.Document;
import org.w3c.dom.NodeList;

/**
 * Admin server console (React Server Console panel, #8175) over {@link PSConsoleCommandParser}.
 * Admin role is required — the same {@code SACE_ADMINISTER_SERVER} audience the retired {@code
 * console.jsp} served via {@code PSRemoteConsoleHandler}. Console commands execute with a {@code
 * null} request, which {@link IPSConsoleCommand#execute(PSRequest)} explicitly permits.
 */
@PSSiteManageBean
@Lazy
public class ServerConsoleAdaptor implements IServerConsoleAdaptor {

  private static final Logger log = LogManager.getLogger(ServerConsoleAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to execute server console commands";

  private final BooleanSupplier adminChecker;
  private final ConsoleCommandRunner runner;

  /** Injected by Spring in production; unused when {@link #adminChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public ServerConsoleAdaptor() {
    this(null, null);
  }

  /** Package-visible for tests with an explicit Admin gate and command runner. */
  ServerConsoleAdaptor(BooleanSupplier adminChecker, ConsoleCommandRunner runner) {
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
    this.runner = runner != null ? runner : ServerConsoleAdaptor::runCommand;
  }

  @Override
  public ServerConsoleResult execute(String command) {
    // Auth first: non-Admin callers get 403 without a validation oracle that
    // distinguishes blank from well-formed commands (residual nit, #8244).
    requireAdmin();
    if (StringUtils.isBlank(command)) {
      throw new IllegalArgumentException("command is required");
    }
    String trimmed = command.trim();
    Document result;
    try {
      result = runner.run(trimmed);
    } catch (IllegalArgumentException e) {
      // Blank (already guarded) or unparseable command text from the parser seam.
      throw e;
    } catch (PSException e) {
      // Parser rejections (PSIllegalArgumentException) and command failures that carry a
      // product message are client errors when the text is invalid, server errors otherwise.
      // PSConsoleCommandException during execution always indicates a server-side failure.
      throw new WebApplicationException(e.getMessage(), e, Response.Status.INTERNAL_SERVER_ERROR);
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      throw new WebApplicationException(e.getMessage(), e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    return toResult(trimmed, result);
  }

  /**
   * Parse + execute seam. Production delegates to {@link PSConsoleCommandParser} with a {@code
   * null} request (permitted by {@link IPSConsoleCommand}); tests substitute canned documents.
   */
  interface ConsoleCommandRunner {
    Document run(String command) throws PSException;
  }

  /** Package-visible for tests: exercises the real parser translation without a server. */
  static Document runCommand(String command) throws PSException {
    IPSConsoleCommand parsed;
    try {
      parsed = PSConsoleCommandParser.parse(command);
    } catch (PSException e) {
      // Unparseable console text is a 400 at the HTTP layer.
      throw new IllegalArgumentException(e.getMessage(), e);
    }
    return parsed.execute(null);
  }

  static ServerConsoleResult toResult(String command, Document doc) {
    if (doc == null) {
      throw new WebApplicationException(
          "Console command returned no result", Response.Status.INTERNAL_SERVER_ERROR);
    }
    String resultCode = textOf(doc, "resultCode");
    String resultText = textOf(doc, "resultText");
    if (StringUtils.isBlank(resultText)) {
      // Status/dump commands (e.g. "show status server", "show applications",
      // "dump usersessions") carry their payload in sibling elements with an
      // empty or absent <resultText/> — serialize those instead of showing blank.
      resultText = serializePayloadElements(doc);
    }
    if (StringUtils.isBlank(resultCode)) {
      // Commands that executed without throwing but emit no <resultCode/>
      // (e.g. "dump usersessions") succeeded.
      resultCode = "0";
    }
    String echoed = textOf(doc, "command");
    return new ServerConsoleResult(
        StringUtils.defaultIfBlank(echoed, command),
        resultCode,
        StringUtils.defaultString(resultText));
  }

  private static String textOf(Document doc, String tag) {
    NodeList nodes = doc.getElementsByTagName(tag);
    if (nodes == null || nodes.getLength() == 0) {
      return null;
    }
    String text = nodes.item(0).getTextContent();
    return text != null ? text.trim() : null;
  }

  /**
   * Serialize non-metadata child elements of the result root (everything besides {@code
   * command}/{@code resultCode}/{@code resultText}) so structured payloads are not lost.
   */
  static String serializePayloadElements(Document doc) {
    if (doc.getDocumentElement() == null) {
      return "";
    }
    NodeList children = doc.getDocumentElement().getChildNodes();
    StringBuilder out = new StringBuilder();
    for (int i = 0; i < children.getLength(); i++) {
      org.w3c.dom.Node child = children.item(i);
      if (child.getNodeType() != org.w3c.dom.Node.ELEMENT_NODE) {
        continue;
      }
      String name = child.getNodeName();
      if ("command".equals(name) || "resultCode".equals(name) || "resultText".equals(name)) {
        continue;
      }
      String xml = serializeNode(child);
      if (!xml.isEmpty()) {
        if (out.length() > 0) {
          out.append('\n');
        }
        out.append(xml);
      }
    }
    return out.toString().trim();
  }

  /**
   * Secured transformer for console payload serialization. Uses {@link
   * PSSecureXMLUtils#getSecuredTransformerFactory()} (XXE-hardened: external DTD/stylesheet
   * access disabled, JDK implementation pinned) instead of a bare {@code
   * TransformerFactory.newInstance()} — the sole unsecured factory in sitemanage prod (#8195).
   */
  static javax.xml.transform.TransformerFactory newPayloadTransformerFactory() {
    return PSSecureXMLUtils.getSecuredTransformerFactory();
  }

  private static String serializeNode(org.w3c.dom.Node node) {
    try {
      javax.xml.transform.Transformer transformer =
          newPayloadTransformerFactory().newTransformer();
      transformer.setOutputProperty(javax.xml.transform.OutputKeys.OMIT_XML_DECLARATION, "yes");
      transformer.setOutputProperty(javax.xml.transform.OutputKeys.INDENT, "no");
      java.io.StringWriter writer = new java.io.StringWriter();
      transformer.transform(
          new javax.xml.transform.dom.DOMSource(node),
          new javax.xml.transform.stream.StreamResult(writer));
      return writer.toString().trim();
    } catch (RuntimeException | javax.xml.transform.TransformerException e) {
      log.debug("Failed to serialize console payload element: {}", e.getMessage());
      String text = node.getTextContent();
      return text != null ? text.trim() : "";
    }
  }

  private void requireAdmin() {
    boolean allowed;
    try {
      allowed = adminChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Admin check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }
}
