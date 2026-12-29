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

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ValueDeserializer;

/**
 * Deserializes {@link ScimEnterpriseUser} matching attribute names case-insensitively, per SCIM
 * semantics (RFC 7643 section 3.2) — the same normalization {@link
 * ScimEnterpriseManagerDeserializer} applies to {@code manager} sub-attributes. The production
 * SCIM mapper does not enable case-insensitive bean binding, so without this deserializer a
 * payload such as {@code {"Department":"Engineering","manager":{"VALUE":"boss"}}} would keep the
 * manager while silently discarding {@code Department} on POST and erasing it on PUT. Known
 * enterprise attribute names are canonicalized to their fields; unknown keys are still ignored.
 */
public class ScimEnterpriseUserDeserializer extends ValueDeserializer<ScimEnterpriseUser> {

  @Override
  public ScimEnterpriseUser deserialize(JsonParser parser, DeserializationContext ctxt)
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
    JsonNode node = ctxt != null ? ctxt.readTree(parser) : parser.readValueAsTree();
    return fromNode(node);
  }

  /** Parses an enterprise extension from an already-read tree node (shared with {@link ScimUser}). */
  static ScimEnterpriseUser fromNode(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (!node.isObject()) {
      throw ScimException.invalidValue("Enterprise extension value must be an object");
    }
    Map<String, JsonNode> fieldsByLowerName = new LinkedHashMap<>();
    for (Map.Entry<String, JsonNode> field : node.properties()) {
      if (field.getKey() != null) {
        fieldsByLowerName.put(field.getKey().toLowerCase(Locale.ROOT), field.getValue());
      }
    }
    ScimEnterpriseUser enterprise = new ScimEnterpriseUser();
    enterprise.setEmployeeNumber(textOrNull(fieldsByLowerName.get("employeenumber")));
    enterprise.setCostCenter(textOrNull(fieldsByLowerName.get("costcenter")));
    enterprise.setOrganization(textOrNull(fieldsByLowerName.get("organization")));
    enterprise.setDivision(textOrNull(fieldsByLowerName.get("division")));
    enterprise.setDepartment(textOrNull(fieldsByLowerName.get("department")));
    JsonNode managerNode = fieldsByLowerName.get("manager");
    if (managerNode != null && !managerNode.isNull()) {
      enterprise.setManager(ScimEnterpriseManagerDeserializer.fromNode(managerNode));
    }
    return enterprise;
  }

  private static String textOrNull(JsonNode node) {
    if (node == null || node.isNull()) {
      return null;
    }
    if (node.isString()) {
      String text = node.stringValue();
      return text == null || text.isBlank() ? null : text.trim();
    }
    if (node.isNumber() || node.isBoolean()) {
      // Jackson's String deserializer coerces numeric/boolean tokens; preserve that behavior.
      String text = node.toString().trim();
      return text.isEmpty() ? null : text;
    }
    throw ScimException.invalidValue("Enterprise attribute values must be strings");
  }
}
