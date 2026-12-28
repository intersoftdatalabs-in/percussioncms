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

package com.percussion.rest.scim;

import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ValueDeserializer;

/**
 * Deserializes {@link ScimEnterpriseManager} from either the RFC 7643 object form ({@code
 * {"value": "...", "$ref": "...", "displayName": "..."}}) or the bare-string form some IdPs send
 * ({@code "manager-user"}), which normalizes to {@code {value: "manager-user"}}.
 */
public class ScimEnterpriseManagerDeserializer extends ValueDeserializer<ScimEnterpriseManager> {

  @Override
  public ScimEnterpriseManager deserialize(JsonParser parser, DeserializationContext ctxt)
      throws JacksonException {
    if (parser == null) {
      return null;
    }
    JsonToken token = parser.currentToken();
    if (token == null) {
      token = parser.nextToken();
    }
    if (token == null || token == JsonToken.VALUE_NULL) {
      return null;
    }
    if (token == JsonToken.VALUE_STRING) {
      String text = parser.getString();
      return text == null || text.isBlank() ? null : new ScimEnterpriseManager(text.trim());
    }
    JsonNode node = ctxt != null ? ctxt.readTree(parser) : parser.readValueAsTree();
    if (node == null || node.isNull()) {
      return null;
    }
    if (node.isString()) {
      String text = node.stringValue();
      return text == null || text.isBlank() ? null : new ScimEnterpriseManager(text.trim());
    }
    if (!node.isObject()) {
      throw ScimException.invalidValue("manager value must be an object or a string");
    }
    ScimEnterpriseManager manager = new ScimEnterpriseManager();
    manager.setValue(textOrNull(node.get("value")));
    manager.setRef(textOrNull(node.get("$ref")));
    String displayName = textOrNull(node.get("displayName"));
    manager.setDisplayName(displayName != null ? displayName : textOrNull(node.get("display")));
    return manager;
  }

  private static String textOrNull(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isString()) {
      throw ScimException.invalidValue("manager sub-attribute values must be strings");
    }
    String text = node.stringValue();
    return text == null || text.isBlank() ? null : text.trim();
  }
}
