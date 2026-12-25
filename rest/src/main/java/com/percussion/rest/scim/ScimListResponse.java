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

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.xml.bind.annotation.XmlElement;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * SCIM 2.0 ListResponse (RFC 7644 section 3.4.2). Concrete subclasses keep Jackson/CXF
 * (de)serialization free of generic type erasure.
 */
@XmlRootElement(name = "ListResponse")
public abstract class ScimListResponse<T> {

  protected List<String> schemas = List.of("urn:ietf:params:scim:api:messages:2.0:ListResponse");
  protected int totalResults;
  protected int startIndex = 1;
  protected int itemsPerPage;

  @XmlElement(name = "Resources")
  protected List<T> resources = new ArrayList<>();

  public List<String> getSchemas() {
    return schemas;
  }

  public void setSchemas(List<String> schemas) {
    this.schemas = schemas;
  }

  public int getTotalResults() {
    return totalResults;
  }

  public void setTotalResults(int totalResults) {
    this.totalResults = totalResults;
  }

  public int getStartIndex() {
    return startIndex;
  }

  public void setStartIndex(int startIndex) {
    this.startIndex = startIndex;
  }

  public int getItemsPerPage() {
    return itemsPerPage;
  }

  public void setItemsPerPage(int itemsPerPage) {
    this.itemsPerPage = itemsPerPage;
  }

  @JsonProperty("Resources")
  public List<T> getResources() {
    return resources;
  }

  public void setResources(List<T> resources) {
    this.resources = resources;
  }
}
