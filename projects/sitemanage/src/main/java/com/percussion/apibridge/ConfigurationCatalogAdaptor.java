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

import com.percussion.rest.configcatalog.ConfigurationCatalogEntry;
import com.percussion.rest.configcatalog.IConfigurationCatalogAdaptor;
import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import com.percussion.server.PSServer;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BooleanSupplier;
import java.util.function.Function;
import java.util.function.Supplier;
import javax.xml.parsers.DocumentBuilder;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

/**
 * Read-only configuration catalog adaptor (#9029 Slice 1, Server/JVM domain). Live {@code
 * server.properties} values come from {@link PSServer#getProperty(String)}; {@code config.xml}
 * values are parsed (XXE-hardened) from {@code rxconfig/Server/config.xml} when present. Raw
 * secret values are masked inside {@link ConfigurationCatalog#toEntry} and never returned.
 *
 * <p>Read RBAC: Admin or Designer (Developer) — checked before any lookup so non-privileged
 * callers get 403 without an existence oracle for keys.
 */
@PSSiteManageBean
@Lazy
public class ConfigurationCatalogAdaptor implements IConfigurationCatalogAdaptor {

  private static final Logger log = LogManager.getLogger(ConfigurationCatalogAdaptor.class);

  static final String READ_REQUIRED =
      "Admin or Developer (Designer) role required to view the configuration catalog";

  private final BooleanSupplier readChecker;
  private final Function<String, String> propertyLookup;
  private final Supplier<Map<String, String>> configXmlLookup;

  /** Injected by Spring in production; unused when {@link #readChecker} is overridden in tests. */
  @Autowired(required = false)
  private IPSUserService userService;

  public ConfigurationCatalogAdaptor() {
    this(
        null,
        ConfigurationCatalogAdaptor::serverProperty,
        ConfigurationCatalogAdaptor::loadConfigXmlValues);
  }

  /** Package-visible for tests with explicit RBAC gate and value lookups. */
  ConfigurationCatalogAdaptor(
      BooleanSupplier readChecker,
      Function<String, String> propertyLookup,
      Supplier<Map<String, String>> configXmlLookup) {
    this.readChecker = readChecker != null ? readChecker : this::isCurrentUserAdminOrDesigner;
    this.propertyLookup = key -> propertyLookup != null ? propertyLookup.apply(key) : null;
    this.configXmlLookup =
        configXmlLookup != null ? configXmlLookup : () -> Map.of();
  }

  @Override
  public List<ConfigurationCatalogEntry> listEntries(
      String query, String category, String sourceFile) {
    requireReadAccess();
    Map<String, String> xmlValues = configXmlLookup.get();
    return ConfigurationCatalog.toEntries(
        ConfigurationCatalog.filter(query, category, sourceFile),
        key -> rawValue(key, xmlValues));
  }

  @Override
  public ConfigurationCatalogEntry findEntryByKey(String key) {
    requireReadAccess();
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition == null) {
      return null;
    }
    return ConfigurationCatalog.toEntry(definition, rawValue(key, configXmlLookup.get()));
  }

  private String rawValue(String key, Map<String, String> xmlValues) {
    ConfigurationCatalog.Definition definition = ConfigurationCatalog.findByKey(key);
    if (definition != null
        && ConfigurationCatalog.SOURCE_CONFIG_XML.equals(definition.sourceFile())) {
      return xmlValues != null ? xmlValues.get(key) : null;
    }
    try {
      return propertyLookup.apply(key);
    } catch (RuntimeException e) {
      // PSServer.getProperty requires initialized server props; a missing
      // singleton in a unit/embedded context must not fail the whole catalog.
      log.debug("Unable to read server property {}: {}", key, e.getMessage());
      return null;
    }
  }

  private static String serverProperty(String key) {
    return PSServer.getProperty(key);
  }

  /**
   * Parse the handful of catalogued {@code config.xml} values. Returns an empty map when the
   * file is absent/unreadable (catalog entries then report no live value, falling back to their
   * documented defaults for modified-from-default). Portable {@link Path} resolution only.
   */
  static Map<String, String> loadConfigXmlValues() {
    Map<String, String> values = new HashMap<>();
    Path configPath;
    try {
      configPath = Path.of(PSServer.getRxConfigDir()).resolve("config.xml");
    } catch (RuntimeException e) {
      log.debug("Unable to resolve rxconfig dir for config.xml catalog values: {}", e.getMessage());
      return values;
    }
    if (!Files.isRegularFile(configPath)) {
      return values;
    }
    try {
      DocumentBuilder builder =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure())
              .newDocumentBuilder();
      Document doc;
      try (var in = Files.newInputStream(configPath)) {
        doc = builder.parse(in);
      }
      Element root = doc.getDocumentElement();
      if (root == null) {
        return values;
      }
      putText(values, doc, "requestRoot", "requestRoot");
      putText(values, doc, "defaultAppName", "defaultAppName");
      putAttribute(values, root, "serverType", "serverType");
      putAttribute(values, root, "installType", "installType");
      putText(values, doc, "userSessionTimeout", "userSessionTimeout");
      putText(values, doc, "userSessionEnabled", "userSessionEnabled");
      NodeList searchConfigs = doc.getElementsByTagName("PSXSearchConfig");
      if (searchConfigs.getLength() > 0 && searchConfigs.item(0) instanceof Element search) {
        putAttribute(values, search, "fullTextSearchEnabled", "fullTextSearchEnabled");
        putAttribute(values, search, "maxSearchResult", "maxSearchResult");
      }
      return values;
    } catch (Exception e) {
      log.debug("Unable to parse config.xml for catalog values: {}", e.getMessage());
      return Map.of();
    }
  }

  private static void putText(
      Map<String, String> values, Document doc, String key, String tag) {
    NodeList nodes = doc.getElementsByTagName(tag);
    if (nodes.getLength() > 0) {
      String text = nodes.item(0).getTextContent();
      if (text != null && !text.isBlank()) {
        values.put(key, text.trim());
      }
    }
  }

  private static void putAttribute(
      Map<String, String> values, Element element, String key, String attribute) {
    if (element.hasAttribute(attribute)) {
      String value = element.getAttribute(attribute);
      if (value != null && !value.isBlank()) {
        values.put(key, value.trim());
      }
    }
  }

  private void requireReadAccess() {
    boolean allowed;
    try {
      allowed = readChecker.getAsBoolean();
    } catch (WebApplicationException e) {
      throw e;
    } catch (RuntimeException e) {
      log.error("Configuration catalog read check failed unexpectedly", e);
      throw new WebApplicationException(e, Response.Status.INTERNAL_SERVER_ERROR);
    }
    if (!allowed) {
      throw new WebApplicationException(READ_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdminOrDesigner() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName())
          || userService.isDesignUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for catalog read check: {}", e.getMessage());
      return false;
    }
  }
}
