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

package com.percussion.rest.sites;

import com.percussion.rest.Guid;
import com.percussion.rest.contenttypes.NamedObjectRef;
import com.percussion.system.utils.PSSiteManageBean;
import jakarta.annotation.Priority;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.Priorities;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.MultivaluedMap;
import jakarta.ws.rs.ext.MessageBodyReader;
import jakarta.ws.rs.ext.Provider;
import java.io.IOException;
import java.io.InputStream;
import java.lang.annotation.Annotation;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * JSON reader for {@link Site} PUT so {@code associatedTemplates: []} stays an empty list (clear)
 * instead of {@code null} (omit / unchanged) under CXF {@code UNWRAP_ROOT_VALUE} (#8177, same
 * quirk as #4465 {@code TemplateDetailJsonReader} and #4098 {@code displayFormatJsonReader}).
 *
 * <p>Must be listed on {@code rest-jax-rs} {@code jaxrs:providers} ahead of {@code
 * jacksonProvider}.
 */
@Provider
@Consumes(MediaType.APPLICATION_JSON)
@Priority(Priorities.USER - 100)
@PSSiteManageBean("siteJsonReader")
public class SiteJsonReader implements MessageBodyReader<Site> {

  /** Mapper without UNWRAP_ROOT_VALUE so the envelope is inspected explicitly. */
  private static final JsonMapper MAPPER = JsonMapper.builder().build();

  @Override
  public boolean isReadable(
      Class<?> type, Type genericType, Annotation[] annotations, MediaType mediaType) {
    if (type == null || !Site.class.isAssignableFrom(type)) {
      return false;
    }
    return mediaType == null || isJsonCompatible(mediaType);
  }

  @Override
  public Site readFrom(
      Class<Site> type,
      Type genericType,
      Annotation[] annotations,
      MediaType mediaType,
      MultivaluedMap<String, String> httpHeaders,
      InputStream entityStream)
      throws IOException {
    if (entityStream == null) {
      return new Site();
    }
    byte[] raw = entityStream.readAllBytes();
    if (raw.length == 0) {
      return new Site();
    }
    return parse(new String(raw, StandardCharsets.UTF_8));
  }

  /**
   * Bind Site JSON. Present {@code associatedTemplates: []} is an empty list (clear), not {@code
   * null} (omit). Accepts the {@code {"Site": ...}} envelope and bare flat bodies.
   *
   * @param json request body; may be null
   * @return non-null DTO
   */
  public static Site parse(String json) {
    if (json == null || json.isBlank()) {
      return new Site();
    }
    JsonNode root = readRoot(json);
    if (root == null) {
      return new Site();
    }
    JsonNode fields = resolveFields(root);
    Site out = convertSite(stripListSections(fields));
    if (fields.has("associatedTemplates") && !fields.get("associatedTemplates").isNull()) {
      out.setAssociatedTemplates(refsFromNode(fields.get("associatedTemplates")));
    }
    return out;
  }

  /** Parses the body and validates the envelope is a JSON object; null for JSON null. */
  private static JsonNode readRoot(String json) {
    JsonNode root;
    try {
      root = MAPPER.readTree(json);
    } catch (JacksonException e) {
      throw badRequest(e.getMessage());
    }
    if (root == null || root.isNull() || root.isMissingNode()) {
      return null;
    }
    if (!root.isObject()) {
      throw badRequest(null);
    }
    return root;
  }

  /** Unwraps the {@code Site} envelope when present, else the root itself. */
  private static JsonNode resolveFields(JsonNode root) {
    JsonNode nested = firstObject(root, "Site", "site");
    return nested != null ? nested : root;
  }

  /**
   * Copies the fields for DTO binding with the replace-semantics list stripped, so an omitted
   * property stays {@code null} (leave unchanged).
   */
  private static JsonNode stripListSections(JsonNode fields) {
    if (!fields.isObject()) {
      return fields;
    }
    ObjectNode copy = (ObjectNode) fields.deepCopy();
    // Defaults on this list are "replace". Strip it so an omitted property stays null.
    copy.remove("associatedTemplates");
    return copy;
  }

  private static Site convertSite(JsonNode fieldsForDto) {
    Site out;
    try {
      out = MAPPER.convertValue(fieldsForDto, Site.class);
    } catch (IllegalArgumentException e) {
      throw badRequest(e.getMessage());
    }
    return out != null ? out : new Site();
  }

  private static WebApplicationException badRequest(String message) {
    return new WebApplicationException(
        message != null ? message : "Invalid site detail", 400);
  }

  static List<NamedObjectRef> refsFromNode(JsonNode raw) {
    return collectList(raw, "NamedObjectRef", "namedObjectRef", SiteJsonReader::refFromNode);
  }

  /**
   * Shared array-or-wrapped-object list reader: accepts an array, a single row object, or a
   * wrapper object holding the rows under either envelope name.
   */
  private static <T> List<T> collectList(
      JsonNode raw, String wrapA, String wrapB, Function<JsonNode, T> rowParser) {
    if (raw == null || raw.isNull() || raw.isMissingNode()) {
      return new ArrayList<>();
    }
    if (raw.isArray()) {
      List<T> out = new ArrayList<>();
      for (JsonNode n : raw) {
        T row = rowParser.apply(n);
        if (row != null) {
          out.add(row);
        }
      }
      return out;
    }
    if (!raw.isObject()) {
      return new ArrayList<>();
    }
    JsonNode wrapped = raw.get(wrapA);
    if (wrapped == null) {
      wrapped = raw.get(wrapB);
    }
    if (wrapped != null) {
      return collectList(wrapped, wrapA, wrapB, rowParser);
    }
    T row = rowParser.apply(raw);
    List<T> single = new ArrayList<>();
    if (row != null) {
      single.add(row);
    }
    return single;
  }

  private static NamedObjectRef refFromNode(JsonNode n) {
    if (n == null || n.isNull() || !n.isObject()) {
      return null;
    }
    NamedObjectRef ref = new NamedObjectRef();
    String name = textField(n, "name");
    String label = textField(n, "label");
    if (name != null) {
      ref.setName(name);
    }
    if (label != null) {
      ref.setLabel(label);
    }
    Guid guid = guidFromNode(n.get("guid"));
    if (guid != null) {
      ref.setGuid(guid);
    }
    if (ref.getName() == null && ref.getGuid() == null) {
      return null;
    }
    return ref;
  }

  /** Parses the {@code guid} child; null when absent or carrying no identity. */
  private static Guid guidFromNode(JsonNode guidNode) {
    if (guidNode == null || guidNode.isNull() || !guidNode.isObject()) {
      return null;
    }
    Guid guid = new Guid();
    String sv = textField(guidNode, "stringValue");
    if (sv != null) {
      guid.setStringValue(sv);
    }
    JsonNode uuid = guidNode.get("uuid");
    if (uuid != null && uuid.isNumber()) {
      guid.setUuid(uuid.asInt());
    }
    if (guid.getStringValue() == null && guid.getUuid() <= 0) {
      return null;
    }
    return guid;
  }

  private static JsonNode firstObject(JsonNode root, String... names) {
    for (String name : names) {
      JsonNode n = root.get(name);
      if (n != null && n.isObject()) {
        return n;
      }
    }
    return null;
  }

  private static String textField(JsonNode node, String name) {
    JsonNode n = node.get(name);
    if (n == null || n.isNull()) {
      return null;
    }
    if (n.isString() || n.isNumber()) {
      String v = n.asString();
      return v != null && !v.isBlank() ? v : null;
    }
    return null;
  }

  private static boolean isJsonCompatible(MediaType mediaType) {
    if (mediaType == null) {
      return true;
    }
    String subtype = mediaType.getSubtype();
    return "json".equalsIgnoreCase(subtype)
        || (subtype != null && subtype.toLowerCase().endsWith("+json"));
  }
}
