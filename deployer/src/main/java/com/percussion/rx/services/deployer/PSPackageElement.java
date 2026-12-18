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
import java.util.Objects;

/**
 * One design-object element recorded for an installed package (#8398). Exposed by the Package
 * Manager element inspector REST endpoint.
 */
@XmlRootElement(name = "PackageElement")
public class PSPackageElement {

  private String objectGuid;
  private int objectType;
  private String typeName;
  private long version;

  /** Default constructor for JAXB/Jackson. */
  public PSPackageElement() {
    // For serialization
  }

  /**
   * Creates a package element DTO.
   *
   * @param objectGuid the design object GUID, may be {@code null}.
   * @param objectType the PSTypeEnum ordinal.
   * @param typeName displayable element type name.
   * @param version the element version.
   */
  public PSPackageElement(String objectGuid, int objectType, String typeName, long version) {
    this.objectGuid = objectGuid;
    this.objectType = objectType;
    this.typeName = typeName;
    this.version = version;
  }

  /**
   * Returns the design object GUID string.
   *
   * @return the GUID string, may be {@code null}.
   */
  public String getObjectGuid() {
    return objectGuid;
  }

  /**
   * Sets the design object GUID string.
   *
   * @param objectGuid the GUID string, may be {@code null}.
   */
  public void setObjectGuid(String objectGuid) {
    this.objectGuid = objectGuid;
  }

  /**
   * Returns the numeric PSTypeEnum ordinal for this element.
   *
   * @return the object type ordinal.
   */
  public int getObjectType() {
    return objectType;
  }

  /**
   * Sets the numeric PSTypeEnum ordinal for this element.
   *
   * @param objectType the object type ordinal.
   */
  public void setObjectType(int objectType) {
    this.objectType = objectType;
  }

  /**
   * Returns the displayable element type name.
   *
   * @return the type name, never {@code null}.
   */
  public String getTypeName() {
    return typeName == null ? "" : typeName;
  }

  /**
   * Sets the displayable element type name.
   *
   * @param typeName the type name, may be {@code null}.
   */
  public void setTypeName(String typeName) {
    this.typeName = typeName;
  }

  /**
   * Returns the element version recorded for the package.
   *
   * @return the version.
   */
  public long getVersion() {
    return version;
  }

  /**
   * Sets the element version recorded for the package.
   *
   * @param version the version.
   */
  public void setVersion(long version) {
    this.version = version;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof PSPackageElement that)) return false;
    return objectType == that.objectType
        && version == that.version
        && Objects.equals(objectGuid, that.objectGuid)
        && Objects.equals(typeName, that.typeName);
  }

  @Override
  public int hashCode() {
    return Objects.hash(objectGuid, objectType, typeName, version);
  }
}
