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

package com.percussion.apibridge;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

/**
 * DOM binding table for every catalogued {@code config.xml} key (#9029, #9235). Each key maps to
 * the exact XML location the CMS reads: a root attribute ({@code serverType}, {@code installType}),
 * a section attribute (({@code PSXLogger}, {@code PSXServerCacheSettings}, {@code
 * PSXSearchConfig}, {@code CxAppletOptions}), an element text value, nested element text ({@code
 * PSXAcl/multiMembershipBehavior}), or a {@code PSXSearchConfig/Properties/Property[@name=…]}
 * entry. Writes only touch the bound node (creating the section/property when absent), so
 * unrelated elements, attributes, and comments survive a parse/serialize round trip.
 */
final class ConfigurationCatalogXmlBinding {

  private ConfigurationCatalogXmlBinding() {}

  enum Kind {
    ROOT_ATTRIBUTE,
    SECTION_ATTRIBUTE,
    ELEMENT_TEXT,
    NESTED_ELEMENT_TEXT,
    SEARCH_PROPERTY
  }

  record Binding(String key, Kind kind, String section, String name) {}

  private static final String SEARCH_CONFIG = "PSXSearchConfig";

  private static final Map<String, Binding> BINDINGS = buildBindings();

  private static Map<String, Binding> buildBindings() {
    Map<String, Binding> map = new LinkedHashMap<>();
    // Existing config.xml catalog keys (#9029 Slice 1).
    add(map, new Binding("requestRoot", Kind.ELEMENT_TEXT, null, "requestRoot"));
    add(map, new Binding("defaultAppName", Kind.ELEMENT_TEXT, null, "defaultAppName"));
    add(map, new Binding("serverType", Kind.ROOT_ATTRIBUTE, null, "serverType"));
    add(map, new Binding("installType", Kind.ROOT_ATTRIBUTE, null, "installType"));
    add(map, new Binding("userSessionTimeout", Kind.ELEMENT_TEXT, null, "userSessionTimeout"));
    add(map, new Binding("userSessionEnabled", Kind.ELEMENT_TEXT, null, "userSessionEnabled"));
    add(map, new Binding("fullTextSearchEnabled", Kind.SECTION_ATTRIBUTE, SEARCH_CONFIG, "fullTextSearchEnabled"));
    add(map, new Binding("maxSearchResult", Kind.SECTION_ATTRIBUTE, SEARCH_CONFIG, "maxSearchResult"));
    // PSXLogger (#9235).
    add(map, new Binding("psxLogger.logErrors", Kind.SECTION_ATTRIBUTE, "PSXLogger", "logErrors"));
    add(map, new Binding("psxLogger.logAppStartStop", Kind.SECTION_ATTRIBUTE, "PSXLogger", "logAppStartStop"));
    add(map, new Binding("psxLogger.logAppStatistics", Kind.SECTION_ATTRIBUTE, "PSXLogger", "logAppStatistics"));
    add(map, new Binding("psxLogger.logBasicUserActivity", Kind.SECTION_ATTRIBUTE, "PSXLogger", "logBasicUserActivity"));
    add(map, new Binding("psxLogger.logDetailedUserActivity", Kind.SECTION_ATTRIBUTE, "PSXLogger", "logDetailedUserActivity"));
    // PSXServerCacheSettings (#9235).
    add(map, new Binding("psxServerCacheSettings.enabled", Kind.SECTION_ATTRIBUTE, "PSXServerCacheSettings", "enabled"));
    add(map, new Binding("psxServerCacheSettings.maxMemory", Kind.SECTION_ATTRIBUTE, "PSXServerCacheSettings", "maxMemory"));
    add(map, new Binding("psxServerCacheSettings.maxDiskSpace", Kind.SECTION_ATTRIBUTE, "PSXServerCacheSettings", "maxDiskSpace"));
    add(map, new Binding("psxServerCacheSettings.maxPageSize", Kind.SECTION_ATTRIBUTE, "PSXServerCacheSettings", "maxPageSize"));
    add(map, new Binding("psxServerCacheSettings.agingTime", Kind.SECTION_ATTRIBUTE, "PSXServerCacheSettings", "agingTime"));
    // PSXSearchConfig (#9235).
    add(map, new Binding("psxSearchConfig.adminMaster", Kind.SECTION_ATTRIBUTE, SEARCH_CONFIG, "adminMaster"));
    add(map, new Binding("psxSearchConfig.traceEnabled", Kind.SECTION_ATTRIBUTE, SEARCH_CONFIG, "traceEnabled"));
    add(map, new Binding("psxSearchConfig.indexRootDir", Kind.SEARCH_PROPERTY, SEARCH_CONFIG, "indexRootDir"));
    add(map, new Binding("psxSearchConfig.synonym_expansion", Kind.SEARCH_PROPERTY, SEARCH_CONFIG, "synonym_expansion"));
    add(map, new Binding("psxSearchConfig.index_on_startup", Kind.SEARCH_PROPERTY, SEARCH_CONFIG, "index_on_startup"));
    // Auth, sandbox, ACL and applet flags (#9235).
    add(map, new Binding("allowDetailedAuthErrorMsgs", Kind.ELEMENT_TEXT, null, "AllowDetailedAuthErrorMsgs"));
    add(map, new Binding("disableSandboxSecurity", Kind.ELEMENT_TEXT, null, "DisableSandboxSecurity"));
    add(map, new Binding("psxAcl.multiMembershipBehavior", Kind.NESTED_ELEMENT_TEXT, "PSXAcl", "multiMembershipBehavior"));
    add(map, new Binding("cxAppletOptions.selectiveViewRefresh", Kind.SECTION_ATTRIBUTE, "CxAppletOptions", "selectiveViewRefresh"));
    return Collections.unmodifiableMap(map);
  }

  private static void add(Map<String, Binding> map, Binding binding) {
    map.put(binding.key(), binding);
  }

  /** Read every bound value present in {@code doc}; absent/blank values are omitted. */
  static Map<String, String> readAll(Document doc) {
    Map<String, String> values = new LinkedHashMap<>();
    if (doc == null) {
      return values;
    }
    for (Binding binding : BINDINGS.values()) {
      String value = extract(doc, binding);
      if (value != null && !value.isBlank()) {
        values.put(binding.key(), value);
      }
    }
    return values;
  }

  /** Read one catalogued key from {@code doc}; {@code null} when unknown, absent, or blank. */
  static String extract(Document doc, String key) {
    Binding binding = key == null ? null : BINDINGS.get(key);
    if (binding == null || doc == null) {
      return null;
    }
    return extract(doc, binding);
  }

  private static String extract(Document doc, Binding binding) {
    return switch (binding.kind()) {
      case ROOT_ATTRIBUTE -> {
        Element root = doc.getDocumentElement();
        yield root != null && root.hasAttribute(binding.name())
            ? blankToNull(root.getAttribute(binding.name()))
            : null;
      }
      case SECTION_ATTRIBUTE -> {
        Element section = findSection(doc, binding.section());
        yield section != null && section.hasAttribute(binding.name())
            ? blankToNull(section.getAttribute(binding.name()))
            : null;
      }
      case ELEMENT_TEXT -> {
        Element element = firstElement(doc, binding.name());
        yield element == null ? null : blankToNull(element.getTextContent());
      }
      case NESTED_ELEMENT_TEXT -> {
        Element section = findSection(doc, binding.section());
        Element child = section == null ? null : childElement(section, binding.name());
        yield child == null ? null : blankToNull(child.getTextContent());
      }
      case SEARCH_PROPERTY -> {
        Element property = findSearchProperty(doc, binding.name(), false);
        yield property == null ? null : blankToNull(property.getTextContent());
      }
    };
  }

  /**
   * Write one catalogued key into {@code doc}, creating its section/property when absent.
   * Returns {@code false} for an unknown key so the caller can report the same error it always
   * did for non-writable config.xml keys.
   */
  static boolean apply(Document doc, String key, String value) {
    Binding binding = key == null ? null : BINDINGS.get(key);
    if (binding == null || doc == null || doc.getDocumentElement() == null) {
      return false;
    }
    String text = value == null ? "" : value;
    switch (binding.kind()) {
      case ROOT_ATTRIBUTE -> doc.getDocumentElement().setAttribute(binding.name(), text);
      case SECTION_ATTRIBUTE -> ensureSection(doc, binding.section()).setAttribute(binding.name(), text);
      case ELEMENT_TEXT -> ensureTopLevelText(doc, binding.name(), text);
      case NESTED_ELEMENT_TEXT -> {
        Element section = ensureSection(doc, binding.section());
        Element child = childElement(section, binding.name());
        if (child == null) {
          child = doc.createElement(binding.name());
          section.appendChild(child);
        }
        child.setTextContent(text);
      }
      case SEARCH_PROPERTY -> {
        Element property = findSearchProperty(doc, binding.name(), true);
        if (property != null) {
          property.setTextContent(text);
        }
      }
    }
    return true;
  }

  private static Element findSection(Document doc, String tagName) {
    NodeList nodes = doc.getElementsByTagName(tagName);
    for (int i = 0; i < nodes.getLength(); i++) {
      if (nodes.item(i) instanceof Element element) {
        return element;
      }
    }
    return null;
  }

  private static Element ensureSection(Document doc, String tagName) {
    Element existing = findSection(doc, tagName);
    if (existing != null) {
      return existing;
    }
    Element created = doc.createElement(tagName);
    applySectionDefaults(created);
    doc.getDocumentElement().appendChild(created);
    return created;
  }

  /**
   * Seed required attributes when a missing section has to be created so the resulting config.xml
   * still parses: {@code PSXLogger} and {@code PSXAcl} require an {@code id}, and
   * {@code PSXServerCacheSettings} requires {@code enabled} plus the four numeric cache bounds
   * (the shipped defaults). Bound values are applied immediately afterwards by {@link #apply}.
   */
  private static void applySectionDefaults(Element section) {
    switch (section.getTagName()) {
      case "PSXLogger" -> section.setAttribute("id", "1");
      case "PSXAcl" -> section.setAttribute("id", "1");
      case "PSXServerCacheSettings" -> {
        section.setAttribute("id", "0");
        section.setAttribute("enabled", "yes");
        section.setAttribute("maxMemory", "104857600");
        section.setAttribute("maxDiskSpace", "1073741824");
        section.setAttribute("maxPageSize", "256000");
        section.setAttribute("agingTime", "-1");
      }
      default -> {
        // PSXSearchConfig / CxAppletOptions parse with missing-attribute defaults.
      }
    }
  }

  private static Element firstElement(Document doc, String tagName) {
    return findSection(doc, tagName);
  }

  private static void ensureTopLevelText(Document doc, String tagName, String value) {
    Element element = firstElement(doc, tagName);
    if (element == null) {
      element = doc.createElement(tagName);
      doc.getDocumentElement().appendChild(element);
    }
    element.setTextContent(value);
  }

  private static Element childElement(Element parent, String tagName) {
    for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element element && tagName.equals(element.getTagName())) {
        return element;
      }
    }
    return null;
  }

  private static Element findSearchProperty(Document doc, String propertyName, boolean create) {
    Element search = create ? ensureSection(doc, SEARCH_CONFIG) : findSection(doc, SEARCH_CONFIG);
    if (search == null) {
      return null;
    }
    Element properties = childElement(search, "Properties");
    if (properties == null) {
      if (!create) {
        return null;
      }
      properties = doc.createElement("Properties");
      search.appendChild(properties);
    }
    for (Node node = properties.getFirstChild(); node != null; node = node.getNextSibling()) {
      if (node instanceof Element property
          && "Property".equals(property.getTagName())
          && propertyName.equals(property.getAttribute("name"))) {
        return property;
      }
    }
    if (!create) {
      return null;
    }
    Element property = doc.createElement("Property");
    property.setAttribute("name", propertyName);
    properties.appendChild(property);
    return property;
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.trim();
  }
}
