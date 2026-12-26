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

/**
 * SCIM 2.0 resource {@code meta} object (RFC 7643 section 3.1). {@code version} carries the
 * resource's strong ETag so the HTTP {@code ETag} response header and {@code meta.version} always
 * agree (#9194, RFC 7644 section 3.14).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimMeta {

  private String resourceType;
  private String version;
  private String location;

  public ScimMeta() {}

  public ScimMeta(String resourceType, String version) {
    this.resourceType = resourceType;
    this.version = version;
  }

  public String getResourceType() {
    return resourceType;
  }

  public void setResourceType(String resourceType) {
    this.resourceType = resourceType;
  }

  public String getVersion() {
    return version;
  }

  public void setVersion(String version) {
    this.version = version;
  }

  public String getLocation() {
    return location;
  }

  public void setLocation(String location) {
    this.location = location;
  }
}
