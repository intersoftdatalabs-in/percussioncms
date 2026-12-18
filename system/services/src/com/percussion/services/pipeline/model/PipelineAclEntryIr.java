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

package com.percussion.services.pipeline.model;

import java.util.Objects;

/**
 * One application ACL entry on a pipeline IR document (APP-09, parent #1690).
 *
 * <p>Mirrors classic {@code PSAclEntry}: {@code type} is {@link #TYPE_USER}, {@link #TYPE_GROUP},
 * or {@link #TYPE_ROLE}; {@code accessLevel} is the classic application access bitmask ({@code
 * AACE_DATA_QUERY} 0x1, {@code AACE_DATA_CREATE} 0x2, {@code AACE_DATA_UPDATE} 0x4, {@code
 * AACE_DATA_DELETE} 0x8, design bits 0x10..0x80).
 */
public class PipelineAclEntryIr {

  public static final String TYPE_USER = "USER";
  public static final String TYPE_GROUP = "GROUP";
  public static final String TYPE_ROLE = "ROLE";

  private String name;
  private String type = TYPE_USER;
  private int accessLevel;

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type != null ? type : TYPE_USER;
  }

  public int getAccessLevel() {
    return accessLevel;
  }

  public void setAccessLevel(int accessLevel) {
    this.accessLevel = accessLevel;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineAclEntryIr that)) {
      return false;
    }
    return accessLevel == that.accessLevel
        && Objects.equals(name, that.name)
        && Objects.equals(type, that.type);
  }

  @Override
  public int hashCode() {
    return Objects.hash(name, type, accessLevel);
  }
}
