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
package com.percussion.rx.services.deployer;

import jakarta.xml.bind.annotation.XmlRootElement;

/**
 * One pickable design object in the Package Builder (#8549).
 */
@XmlRootElement(name = "BuilderObject")
public class PSPackageBuilderObject {

  private String objectType;
  private String objectTypeName;
  private String objectId;
  private String displayName;

  /** Default constructor for JAXB/Jackson. */
  public PSPackageBuilderObject() {
    // For serialization
  }

  /**
   * Creates a design-object descriptor.
   *
   * @param objectType the dependency object type, may not be {@code null}.
   * @param objectTypeName the displayable type name, may not be {@code null}.
   * @param objectId the dependency id, may not be {@code null}.
   * @param displayName the display name, may not be {@code null}.
   */
  public PSPackageBuilderObject(
      String objectType, String objectTypeName, String objectId, String displayName) {
    this.objectType = objectType;
    this.objectTypeName = objectTypeName;
    this.objectId = objectId;
    this.displayName = displayName;
  }

  /**
   * Returns the dependency object type.
   *
   * @return the object type, never {@code null}.
   */
  public String getObjectType() {
    return objectType == null ? "" : objectType;
  }

  /**
   * Sets the dependency object type.
   *
   * @param objectType the object type.
   */
  public void setObjectType(String objectType) {
    this.objectType = objectType;
  }

  /**
   * Returns the displayable type name.
   *
   * @return the type name, never {@code null}.
   */
  public String getObjectTypeName() {
    return objectTypeName == null ? "" : objectTypeName;
  }

  /**
   * Sets the displayable type name.
   *
   * @param objectTypeName the type name.
   */
  public void setObjectTypeName(String objectTypeName) {
    this.objectTypeName = objectTypeName;
  }

  /**
   * Returns the dependency id.
   *
   * @return the object id, never {@code null}.
   */
  public String getObjectId() {
    return objectId == null ? "" : objectId;
  }

  /**
   * Sets the dependency id.
   *
   * @param objectId the object id.
   */
  public void setObjectId(String objectId) {
    this.objectId = objectId;
  }

  /**
   * Returns the display name.
   *
   * @return the display name, never {@code null}.
   */
  public String getDisplayName() {
    return displayName == null ? "" : displayName;
  }

  /**
   * Sets the display name.
   *
   * @param displayName the display name.
   */
  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }
}
