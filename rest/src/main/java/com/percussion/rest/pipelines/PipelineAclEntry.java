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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One application ACL entry in {@link PipelineSecuritySettings} (APP-09 / §5.11, parent #1690).
 *
 * <p>{@code type} is {@code USER}, {@code GROUP}, or {@code ROLE}; {@code accessLevel} is the
 * classic application access bitmask ({@code AACE_DATA_QUERY} 0x1, {@code AACE_DATA_CREATE} 0x2,
 * {@code AACE_DATA_UPDATE} 0x4, {@code AACE_DATA_DELETE} 0x8, design bits 0x10..0x80).
 */
@XmlRootElement(name = "PipelineAclEntry")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Pipeline application ACL entry (classic access bitmask)")
public class PipelineAclEntry {

  private String name;
  private String type;
  private Integer accessLevel;

  public PipelineAclEntry() {}

  public PipelineAclEntry(String name, String type, Integer accessLevel) {
    this.name = name;
    this.type = type;
    this.accessLevel = accessLevel;
  }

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
    this.type = type;
  }

  public Integer getAccessLevel() {
    return accessLevel;
  }

  public void setAccessLevel(Integer accessLevel) {
    this.accessLevel = accessLevel;
  }
}
