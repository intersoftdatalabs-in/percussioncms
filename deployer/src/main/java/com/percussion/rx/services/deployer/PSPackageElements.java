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

import jakarta.xml.bind.annotation.XmlElement;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Collection of design-object elements recorded for one installed package (#8398).
 */
@XmlRootElement(name = "PackageElements")
public class PSPackageElements {

  private String packageName;
  private List<PSPackageElement> elements = new ArrayList<>();

  /** Default constructor for JAXB/Jackson. */
  public PSPackageElements() {
    // For serialization
  }

  /**
   * Creates the element collection for a package.
   *
   * @param packageName the package descriptor name, may be {@code null}.
   */
  public PSPackageElements(String packageName) {
    this.packageName = packageName;
  }

  /**
   * Returns the package descriptor name.
   *
   * @return the package name, may be {@code null}.
   */
  public String getPackageName() {
    return packageName;
  }

  /**
   * Sets the package descriptor name.
   *
   * @param packageName the package name, may be {@code null}.
   */
  public void setPackageName(String packageName) {
    this.packageName = packageName;
  }

  /**
   * Returns the package elements.
   *
   * @return the elements, never {@code null}, may be empty.
   */
  @XmlElement(name = "element")
  public List<PSPackageElement> getElements() {
    return elements;
  }

  /**
   * Replaces the package elements.
   *
   * @param elements the elements, may be {@code null}.
   */
  public void setElements(List<PSPackageElement> elements) {
    this.elements = elements == null ? new ArrayList<>() : elements;
  }

  /**
   * Adds one package element.
   *
   * @param element the element, may not be {@code null}.
   */
  public void add(PSPackageElement element) {
    if (element == null) {
      throw new IllegalArgumentException("element may not be null");
    }
    elements.add(element);
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof PSPackageElements that)) return false;
    return Objects.equals(packageName, that.packageName)
        && Objects.equals(elements, that.elements);
  }

  @Override
  public int hashCode() {
    return Objects.hash(packageName, elements);
  }
}
