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
 * One SCIM PATCH operation (RFC 7644 section 3.5.2). {@code op} is {@code add}, {@code replace},
 * or {@code remove}; {@code value} is decoded by the adaptor according to {@code path}
 * ({@code active}, {@code displayName}, {@code emails}, {@code groups}, {@code members},
 * {@code password}).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimPatchOp {

  private String op;
  private String path;
  private Object value;

  public ScimPatchOp() {}

  public String getOp() {
    return op;
  }

  public void setOp(String op) {
    this.op = op;
  }

  public String getPath() {
    return path;
  }

  public void setPath(String path) {
    this.path = path;
  }

  public Object getValue() {
    return value;
  }

  public void setValue(Object value) {
    this.value = value;
  }
}
