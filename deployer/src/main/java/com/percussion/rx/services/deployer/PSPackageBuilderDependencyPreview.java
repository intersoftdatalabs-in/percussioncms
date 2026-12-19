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

/**
 * Dependency preview returned by the Package Builder for a selection of design objects (#8549).
 */
@XmlRootElement(name = "PackageBuilderDependencyPreview")
public class PSPackageBuilderDependencyPreview {

  private List<PSPackageBuilderObject> requested = new ArrayList<>();
  private List<PSPackageBuilderDependency> resolved = new ArrayList<>();
  private List<PSPackageBuilderObject> missing = new ArrayList<>();
  private List<String> warnings = new ArrayList<>();

  /** Default constructor for JAXB/Jackson. */
  public PSPackageBuilderDependencyPreview() {
    // For serialization
  }

  /**
   * Returns the requested design objects.
   *
   * @return the requested objects, never {@code null}.
   */
  @XmlElement(name = "requested")
  public List<PSPackageBuilderObject> getRequested() {
    return requested;
  }

  /**
   * Replaces the requested design objects.
   *
   * @param requested the requested objects, may be {@code null}.
   */
  public void setRequested(List<PSPackageBuilderObject> requested) {
    this.requested = requested == null ? new ArrayList<>() : requested;
  }

  /**
   * Returns the resolved dependency entries.
   *
   * @return the resolved entries, never {@code null}.
   */
  @XmlElement(name = "resolved")
  public List<PSPackageBuilderDependency> getResolved() {
    return resolved;
  }

  /**
   * Replaces the resolved dependency entries.
   *
   * @param resolved the resolved entries, may be {@code null}.
   */
  public void setResolved(List<PSPackageBuilderDependency> resolved) {
    this.resolved = resolved == null ? new ArrayList<>() : resolved;
  }

  /**
   * Returns the selected design objects that could not be resolved.
   *
   * @return the missing objects, never {@code null}.
   */
  @XmlElement(name = "missing")
  public List<PSPackageBuilderObject> getMissing() {
    return missing;
  }

  /**
   * Replaces the missing design objects.
   *
   * @param missing the missing objects, may be {@code null}.
   */
  public void setMissing(List<PSPackageBuilderObject> missing) {
    this.missing = missing == null ? new ArrayList<>() : missing;
  }

  /**
   * Returns operator-readable warnings for the preview.
   *
   * @return the warnings, never {@code null}.
   */
  @XmlElement(name = "warning")
  public List<String> getWarnings() {
    return warnings;
  }

  /**
   * Replaces the preview warnings.
   *
   * @param warnings the warnings, may be {@code null}.
   */
  public void setWarnings(List<String> warnings) {
    this.warnings = warnings == null ? new ArrayList<>() : warnings;
  }
}
