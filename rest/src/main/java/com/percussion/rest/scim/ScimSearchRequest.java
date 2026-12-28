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

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.List;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * SCIM 2.0 {@code POST /.search} request body (RFC 7644 section 3.4.3, #9365): the {@code
 * urn:ietf:params:scim:api:messages:2.0:SearchRequest} schema carrying {@code filter}, {@code
 * startIndex}, {@code count}, {@code sortBy}, {@code sortOrder}, {@code attributes}, and {@code
 * excludedAttributes} — the POST equivalent of the GET list query parameters, reusing the same
 * filtering, pagination, sorting, and projection logic. {@code attributes}/{@code
 * excludedAttributes} are arrays per the RFC (a single comma-separated string is also accepted;
 * see {@link ScimStringListDeserializer}).
 *
 * <p>Validation ({@link #requireValid}) mirrors the GET list semantics: a missing body, a {@code
 * schemas} list that does not carry the SearchRequest URN, {@code startIndex < 1}, or {@code count
 * < 0} fail with {@code 400 invalidValue} in the SCIM error schema. Defaults match the GET list ({@code
 * startIndex} 1, {@code count} 100); {@code count} 0 keeps the existing "all matching (capped)"
 * adaptor semantics.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimSearchRequest {

  public static final String SCHEMA = "urn:ietf:params:scim:api:messages:2.0:SearchRequest";

  /** Default 1-based first result, mirroring the GET list {@code @DefaultValue("1")}. */
  public static final int DEFAULT_START_INDEX = 1;

  /** Default page size, mirroring the GET list {@code @DefaultValue("100")}. */
  public static final int DEFAULT_COUNT = 100;

  private List<String> schemas;
  private String filter;
  private Integer startIndex;
  private Integer count;
  private String sortBy;
  private String sortOrder;

  @JsonDeserialize(using = ScimStringListDeserializer.class)
  private List<String> attributes;

  @JsonDeserialize(using = ScimStringListDeserializer.class)
  private List<String> excludedAttributes;

  public ScimSearchRequest() {}

  /**
   * Validate {@code request} and return it for chaining.
   *
   * @throws ScimException {@code 400 invalidValue} when the body is missing, carries a {@code
   *     schemas} list without the SearchRequest URN, or has out-of-range pagination
   */
  public static ScimSearchRequest requireValid(ScimSearchRequest request) {
    if (request == null) {
      throw ScimException.invalidValue("SearchRequest body is required");
    }
    if (request.schemas != null && !request.schemas.isEmpty()) {
      boolean recognized =
          request.schemas.stream().anyMatch(schema -> schema != null && SCHEMA.equalsIgnoreCase(schema.trim()));
      if (!recognized) {
        throw ScimException.invalidValue(
            "schemas must contain " + SCHEMA);
      }
    }
    if (request.startIndex != null && request.startIndex < 1) {
      throw ScimException.invalidValue("startIndex must be >= 1");
    }
    if (request.count != null && request.count < 0) {
      throw ScimException.invalidValue("count must be >= 0");
    }
    return request;
  }

  /** Effective 1-based {@code startIndex} (default {@link #DEFAULT_START_INDEX}). */
  public int effectiveStartIndex() {
    return startIndex == null ? DEFAULT_START_INDEX : startIndex;
  }

  /** Effective page size (default {@link #DEFAULT_COUNT}; 0 keeps adaptor "all" semantics). */
  public int effectiveCount() {
    return count == null ? DEFAULT_COUNT : count;
  }

  /** {@code attributes} as the comma-separated GET parameter form, or {@code null} when absent. */
  public String attributesParameter() {
    return join(attributes);
  }

  /** {@code excludedAttributes} as the comma-separated GET parameter form, or {@code null}. */
  public String excludedAttributesParameter() {
    return join(excludedAttributes);
  }

  private static String join(List<String> values) {
    if (values == null || values.isEmpty()) {
      return null;
    }
    return String.join(",", values);
  }

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  public String getFilter() {
    return filter;
  }

  public void setFilter(String filter) {
    this.filter = filter;
  }

  public Integer getStartIndex() {
    return startIndex;
  }

  public void setStartIndex(Integer startIndex) {
    this.startIndex = startIndex;
  }

  public Integer getCount() {
    return count;
  }

  public void setCount(Integer count) {
    this.count = count;
  }

  public String getSortBy() {
    return sortBy;
  }

  public void setSortBy(String sortBy) {
    this.sortBy = sortBy;
  }

  public String getSortOrder() {
    return sortOrder;
  }

  public void setSortOrder(String sortOrder) {
    this.sortOrder = sortOrder;
  }

  public List<String> getAttributes() {
    return attributes;
  }

  public void setAttributes(List<String> attributes) {
    this.attributes = attributes;
  }

  public List<String> getExcludedAttributes() {
    return excludedAttributes;
  }

  public void setExcludedAttributes(List<String> excludedAttributes) {
    this.excludedAttributes = excludedAttributes;
  }
}
