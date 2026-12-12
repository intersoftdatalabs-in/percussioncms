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

package com.percussion.rest.userfolders;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.Objects;

/**
 * Workbench user folder or item placeholder node ({@code PSHierarchyNode}) for organizing design
 * objects such as Content Types, Templates, and Slots (CD-02).
 */
@XmlRootElement(name = "UserFolderNode")
@JsonRootName("UserFolderNode")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Workbench user folder or item placeholder node (PSHierarchyNode)")
public class UserFolderNode {

  public static final String TYPE_FOLDER = "FOLDER";
  public static final String TYPE_PLACEHOLDER = "PLACEHOLDER";

  private String guid;
  private String parentGuid;
  private String name;
  private String nodeType;
  private String domain;
  private String objectKey;
  private String objectGuid;

  public UserFolderNode() {}

  public UserFolderNode(
      String guid,
      String parentGuid,
      String name,
      String nodeType,
      String domain,
      String objectKey,
      String objectGuid) {
    this.guid = guid;
    this.parentGuid = parentGuid;
    this.name = name;
    this.nodeType = nodeType;
    this.domain = domain;
    this.objectKey = objectKey;
    this.objectGuid = objectGuid;
  }

  public String getGuid() {
    return guid;
  }

  public void setGuid(String guid) {
    this.guid = guid;
  }

  public String getParentGuid() {
    return parentGuid;
  }

  public void setParentGuid(String parentGuid) {
    this.parentGuid = parentGuid;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getNodeType() {
    return nodeType;
  }

  public void setNodeType(String nodeType) {
    this.nodeType = nodeType;
  }

  public String getDomain() {
    return domain;
  }

  public void setDomain(String domain) {
    this.domain = domain;
  }

  public String getObjectKey() {
    return objectKey;
  }

  public void setObjectKey(String objectKey) {
    this.objectKey = objectKey;
  }

  public String getObjectGuid() {
    return objectGuid;
  }

  public void setObjectGuid(String objectGuid) {
    this.objectGuid = objectGuid;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof UserFolderNode other)) return false;
    return Objects.equals(guid, other.guid)
        && Objects.equals(parentGuid, other.parentGuid)
        && Objects.equals(name, other.name)
        && Objects.equals(nodeType, other.nodeType)
        && Objects.equals(domain, other.domain)
        && Objects.equals(objectKey, other.objectKey)
        && Objects.equals(objectGuid, other.objectGuid);
  }

  @Override
  public int hashCode() {
    return Objects.hash(guid, parentGuid, name, nodeType, domain, objectKey, objectGuid);
  }
}
