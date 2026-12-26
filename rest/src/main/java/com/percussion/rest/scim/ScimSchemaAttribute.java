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

/**
 * One attribute of a SCIM 2.0 schema (RFC 7643 section 7). Describes the attributes the CMS SCIM
 * provisioning surface supports (#9194, parent #8977).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public class ScimSchemaAttribute {

  private String name;
  private String type;
  private Boolean multiValued;
  private Boolean required;
  private Boolean caseExact;
  private String mutability;
  private String returned;
  private String uniqueness;
  private String description;
  private List<ScimSchemaAttribute> subAttributes;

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

  public Boolean getMultiValued() {
    return multiValued;
  }

  public void setMultiValued(Boolean multiValued) {
    this.multiValued = multiValued;
  }

  public Boolean getRequired() {
    return required;
  }

  public void setRequired(Boolean required) {
    this.required = required;
  }

  public Boolean getCaseExact() {
    return caseExact;
  }

  public void setCaseExact(Boolean caseExact) {
    this.caseExact = caseExact;
  }

  public String getMutability() {
    return mutability;
  }

  public void setMutability(String mutability) {
    this.mutability = mutability;
  }

  public String getReturned() {
    return returned;
  }

  public void setReturned(String returned) {
    this.returned = returned;
  }

  public String getUniqueness() {
    return uniqueness;
  }

  public void setUniqueness(String uniqueness) {
    this.uniqueness = uniqueness;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public List<ScimSchemaAttribute> getSubAttributes() {
    return subAttributes;
  }

  public void setSubAttributes(List<ScimSchemaAttribute> subAttributes) {
    this.subAttributes = subAttributes;
  }
}
