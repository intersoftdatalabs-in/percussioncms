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
import com.fasterxml.jackson.annotation.JsonProperty;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * SCIM Enterprise User {@code manager} reference (RFC 7643 section 4.2): a single-valued complex
 * attribute carrying the manager's SCIM {@code value} (resource id), {@code $ref}, and {@code
 * displayName}. Some IdPs send a bare manager user-name string instead of the object form; {@link
 * ScimEnterpriseManagerDeserializer} accepts both shapes and normalizes the string to {@code
 * {value: "..."}}.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonDeserialize(using = ScimEnterpriseManagerDeserializer.class)
public class ScimEnterpriseManager {

  private String value;

  @JsonProperty("$ref")
  private String ref;

  private String displayName;

  public ScimEnterpriseManager() {}

  public ScimEnterpriseManager(String value) {
    this.value = value;
  }

  public String getValue() {
    return value;
  }

  public void setValue(String value) {
    this.value = value;
  }

  public String getRef() {
    return ref;
  }

  public void setRef(String ref) {
    this.ref = ref;
  }

  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }
}
