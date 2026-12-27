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
import java.util.ArrayList;
import java.util.List;

/**
 * SCIM 2.0 {@code ServiceProviderConfig} (RFC 7643 section 5) served at {@code
 * /scim/v2/ServiceProviderConfig} (#9194, parent #8977).
 *
 * <p>Capability flags reflect what the CMS SCIM provisioning endpoints actually implement: PATCH,
 * filtering with the RFC 7644 filter grammar (eq/ne/co/sw/ew/pr/gt/ge/lt/le with and/or/not and
 * grouping), password changes, ETag/If-Match, bounded bulk operations, and {@code sortBy}/
 * {@code sortOrder} sorting (#9242) are supported.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimServiceProviderConfig {

  public static final String SCHEMA =
      "urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig";

  private List<String> schemas = List.of(SCHEMA);
  private ScimSupported patch;
  private ScimBulk bulk;
  private ScimFilter filter;
  private ScimSupported changePassword;
  private ScimSupported sort;
  private ScimSupported etag;
  private List<ScimAuthenticationScheme> authenticationSchemes;
  private ScimMeta meta;

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  public ScimSupported getPatch() {
    return patch;
  }

  public void setPatch(ScimSupported patch) {
    this.patch = patch;
  }

  public ScimBulk getBulk() {
    return bulk;
  }

  public void setBulk(ScimBulk bulk) {
    this.bulk = bulk;
  }

  public ScimFilter getFilter() {
    return filter;
  }

  public void setFilter(ScimFilter filter) {
    this.filter = filter;
  }

  public ScimSupported getChangePassword() {
    return changePassword;
  }

  public void setChangePassword(ScimSupported changePassword) {
    this.changePassword = changePassword;
  }

  public ScimSupported getSort() {
    return sort;
  }

  public void setSort(ScimSupported sort) {
    this.sort = sort;
  }

  public ScimSupported getEtag() {
    return etag;
  }

  public void setEtag(ScimSupported etag) {
    this.etag = etag;
  }

  public List<ScimAuthenticationScheme> getAuthenticationSchemes() {
    if (authenticationSchemes == null) {
      authenticationSchemes = new ArrayList<>();
    }
    return authenticationSchemes;
  }

  public void setAuthenticationSchemes(List<ScimAuthenticationScheme> authenticationSchemes) {
    this.authenticationSchemes = authenticationSchemes;
  }

  public ScimMeta getMeta() {
    return meta;
  }

  public void setMeta(ScimMeta meta) {
    this.meta = meta;
  }

  /** Generic {@code {"supported": boolean}} capability block. */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public static class ScimSupported {

    private boolean supported;

    public ScimSupported() {}

    public ScimSupported(boolean supported) {
      this.supported = supported;
    }

    public boolean isSupported() {
      return supported;
    }

    public void setSupported(boolean supported) {
      this.supported = supported;
    }
  }

  /** {@code bulk} capability block (RFC 7643 section 5). */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public static class ScimBulk {

    private boolean supported;
    private Integer maxOperations;
    private Integer maxPayloadSize;

    public ScimBulk() {}

    public ScimBulk(boolean supported, Integer maxOperations, Integer maxPayloadSize) {
      this.supported = supported;
      this.maxOperations = maxOperations;
      this.maxPayloadSize = maxPayloadSize;
    }

    public boolean isSupported() {
      return supported;
    }

    public void setSupported(boolean supported) {
      this.supported = supported;
    }

    public Integer getMaxOperations() {
      return maxOperations;
    }

    public void setMaxOperations(Integer maxOperations) {
      this.maxOperations = maxOperations;
    }

    public Integer getMaxPayloadSize() {
      return maxPayloadSize;
    }

    public void setMaxPayloadSize(Integer maxPayloadSize) {
      this.maxPayloadSize = maxPayloadSize;
    }
  }

  /** {@code filter} capability block (RFC 7643 section 5). */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public static class ScimFilter {

    private boolean supported;
    private Integer maxResults;

    public ScimFilter() {}

    public ScimFilter(boolean supported, Integer maxResults) {
      this.supported = supported;
      this.maxResults = maxResults;
    }

    public boolean isSupported() {
      return supported;
    }

    public void setSupported(boolean supported) {
      this.supported = supported;
    }

    public Integer getMaxResults() {
      return maxResults;
    }

    public void setMaxResults(Integer maxResults) {
      this.maxResults = maxResults;
    }
  }

  /** One {@code authenticationSchemes} entry (RFC 7643 section 5). */
  @JsonInclude(JsonInclude.Include.NON_NULL)
  public static class ScimAuthenticationScheme {

    private String type;
    private String name;
    private String description;
    private boolean primary;

    public ScimAuthenticationScheme() {}

    public ScimAuthenticationScheme(String type, String name, String description, boolean primary) {
      this.type = type;
      this.name = name;
      this.description = description;
      this.primary = primary;
    }

    public String getType() {
      return type;
    }

    public void setType(String type) {
      this.type = type;
    }

    public String getName() {
      return name;
    }

    public void setName(String name) {
      this.name = name;
    }

    public String getDescription() {
      return description;
    }

    public void setDescription(String description) {
      this.description = description;
    }

    public boolean isPrimary() {
      return primary;
    }

    public void setPrimary(boolean primary) {
      this.primary = primary;
    }
  }
}
