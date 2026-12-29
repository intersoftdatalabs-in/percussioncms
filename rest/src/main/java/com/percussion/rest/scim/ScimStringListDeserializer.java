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

import java.util.ArrayList;
import java.util.List;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ValueDeserializer;

/**
 * Deserializes a SCIM {@code attributes} / {@code excludedAttributes} member of a {@link
 * ScimSearchRequest} (#9365). RFC 7644 section 3.4.3 defines these as arrays of strings, but some
 * clients send a single comma-separated string (the GET query-parameter form); both shapes are
 * accepted and normalized to a list. Non-string array elements fail with {@code 400 invalidValue}.
 */
public class ScimStringListDeserializer extends ValueDeserializer<List<String>> {

  @Override
  public List<String> deserialize(JsonParser parser, DeserializationContext ctxt)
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
    if (node == null || node.isNull()) {
      return null;
    }
    if (node.isString()) {
      return split(node.stringValue());
    }
    if (node.isArray()) {
      List<String> out = new ArrayList<>();
      for (JsonNode element : node) {
        if (element == null || !element.isString()) {
          throw ScimException.invalidValue("attributes and excludedAttributes must be strings");
        }
        // An element may itself be comma-separated (the GET form nested in an array element).
        out.addAll(split(element.stringValue()));
      }
      return out;
    }
    throw ScimException.invalidValue("attributes and excludedAttributes must be a string or an array of strings");
  }

  private static List<String> split(String text) {
    List<String> out = new ArrayList<>();
    if (text == null || text.isBlank()) {
      return out;
    }
    for (String part : text.split(",", -1)) {
      out.add(part.trim());
    }
    return out;
  }
}
