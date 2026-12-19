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
 * One resolved dependency (or selected design object) shown in the Package Builder dependency
 * preview (#8549).
 */
@XmlRootElement(name = "BuilderDependency")
public class PSPackageBuilderDependency {

  private String objectType;
  private String objectTypeName;
  private String dependencyId;
  private String displayName;
  private String dependencyType;
  private boolean included;

  /** Default constructor for JAXB/Jackson. */
  public PSPackageBuilderDependency() {
    // For serialization
  }

  /**
   * Creates a resolved dependency descriptor.
   *
   * @param objectType the dependency object type, may not be {@code null}.
   * @param objectTypeName the displayable type name, may not be {@code null}.
   * @param dependencyId the dependency id, may not be {@code null}.
   * @param displayName the display name, may not be {@code null}.
   * @param dependencyType the dependency relationship type (Shared/Local/System/...).
   * @param included whether the dependency is included in the package.
   */
  public PSPackageBuilderDependency(
      String objectType,
      String objectTypeName,
      String dependencyId,
      String displayName,
      String dependencyType,
      boolean included) {
    this.objectType = objectType;
    this.objectTypeName = objectTypeName;
    this.dependencyId = dependencyId;
    this.displayName = displayName;
    this.dependencyType = dependencyType;
    this.included = included;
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
   * @return the dependency id, never {@code null}.
   */
  public String getDependencyId() {
    return dependencyId == null ? "" : dependencyId;
  }

  /**
   * Sets the dependency id.
   *
   * @param dependencyId the dependency id.
   */
  public void setDependencyId(String dependencyId) {
    this.dependencyId = dependencyId;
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

  /**
   * Returns the dependency relationship type name.
   *
   * @return the dependency type, never {@code null}.
   */
  public String getDependencyType() {
    return dependencyType == null ? "" : dependencyType;
  }

  /**
   * Sets the dependency relationship type name.
   *
   * @param dependencyType the dependency type.
   */
  public void setDependencyType(String dependencyType) {
    this.dependencyType = dependencyType;
  }

  /**
   * Returns whether the dependency is included.
   *
   * @return {@code true} when included.
   */
  public boolean isIncluded() {
    return included;
  }

  /**
   * Sets whether the dependency is included.
   *
   * @param included {@code true} when included.
   */
  public void setIncluded(boolean included) {
    this.included = included;
  }
}
