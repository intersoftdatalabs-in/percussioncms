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

/**
 * Request payload for moving or assigning a design object (Content Type, Template, Slot) into a
 * Workbench user folder, or clearing its folder assignment when {@code targetFolderGuid} is blank.
 */
@XmlRootElement(name = "AssignUserFolderItemRequest")
@JsonRootName("AssignUserFolderItemRequest")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Move a design object into a Workbench user folder or unfile it")
public class AssignUserFolderItemRequest {

  private String objectKey;
  private String objectGuid;
  private String objectName;
  private String targetFolderGuid;

  public AssignUserFolderItemRequest() {}

  public AssignUserFolderItemRequest(
      String objectKey, String objectGuid, String objectName, String targetFolderGuid) {
    this.objectKey = objectKey;
    this.objectGuid = objectGuid;
    this.objectName = objectName;
    this.targetFolderGuid = targetFolderGuid;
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

  public String getObjectName() {
    return objectName;
  }

  public void setObjectName(String objectName) {
    this.objectName = objectName;
  }

  public String getTargetFolderGuid() {
    return targetFolderGuid;
  }

  public void setTargetFolderGuid(String targetFolderGuid) {
    this.targetFolderGuid = targetFolderGuid;
  }
}
