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
package com.percussion.services.auth.data;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.util.Date;
import java.util.Objects;

/**
 * JPA entity for {@code PSX_SCIM_RESOURCE_METADATA} (#9705): the SCIM-owned metadata sidecar for
 * one CMS user or role — client-supplied {@code externalId}, {@code meta.lastModified}, and the
 * optional Enterprise User extension values (#9365). Keyed by resource type ({@code USER} /
 * {@code GROUP}) and normalized (trimmed, lower-cased) resource name.
 */
@Entity
@Table(name = "PSX_SCIM_RESOURCE_METADATA")
@IdClass(PSScimResourceMetadata.PK.class)
public class PSScimResourceMetadata implements Serializable {

  private static final long serialVersionUID = 1L;

  @Id
  @Column(name = "RESOURCE_TYPE", nullable = false, length = 8)
  private String resourceType;

  @Id
  @Column(name = "RESOURCE_NAME", nullable = false, length = 255)
  private String resourceName;

  @Column(name = "EXTERNAL_ID", length = 255)
  private String externalId;

  @Column(name = "LAST_MODIFIED")
  private Date lastModified;

  @Column(name = "EMPLOYEE_NUMBER", length = 255)
  private String employeeNumber;

  @Column(name = "COST_CENTER", length = 255)
  private String costCenter;

  @Column(name = "ORGANIZATION", length = 255)
  private String organization;

  @Column(name = "DIVISION", length = 255)
  private String division;

  @Column(name = "DEPARTMENT", length = 255)
  private String department;

  @Column(name = "MANAGER_VALUE", length = 255)
  private String managerValue;

  @Column(name = "MANAGER_REF", length = 1024)
  private String managerRef;

  @Column(name = "MANAGER_DISPLAY_NAME", length = 255)
  private String managerDisplayName;

  /** Composite primary key ((resourceType, resourceName)). */
  public static class PK implements Serializable {

    private static final long serialVersionUID = 1L;

    private String resourceType;
    private String resourceName;

    public PK() {}

    public PK(String resourceType, String resourceName) {
      this.resourceType = resourceType;
      this.resourceName = resourceName;
    }

    @Override
    public boolean equals(Object other) {
      if (this == other) {
        return true;
      }
      if (!(other instanceof PK pk)) {
        return false;
      }
      return Objects.equals(resourceType, pk.resourceType)
          && Objects.equals(resourceName, pk.resourceName);
    }

    @Override
    public int hashCode() {
      return Objects.hash(resourceType, resourceName);
    }
  }

  public String getResourceType() {
    return resourceType;
  }

  public void setResourceType(String resourceType) {
    this.resourceType = resourceType;
  }

  public String getResourceName() {
    return resourceName;
  }

  public void setResourceName(String resourceName) {
    this.resourceName = resourceName;
  }

  public String getExternalId() {
    return externalId;
  }

  public void setExternalId(String externalId) {
    this.externalId = externalId;
  }

  public Date getLastModified() {
    return lastModified;
  }

  public void setLastModified(Date lastModified) {
    this.lastModified = lastModified;
  }

  public String getEmployeeNumber() {
    return employeeNumber;
  }

  public void setEmployeeNumber(String employeeNumber) {
    this.employeeNumber = employeeNumber;
  }

  public String getCostCenter() {
    return costCenter;
  }

  public void setCostCenter(String costCenter) {
    this.costCenter = costCenter;
  }

  public String getOrganization() {
    return organization;
  }

  public void setOrganization(String organization) {
    this.organization = organization;
  }

  public String getDivision() {
    return division;
  }

  public void setDivision(String division) {
    this.division = division;
  }

  public String getDepartment() {
    return department;
  }

  public void setDepartment(String department) {
    this.department = department;
  }

  public String getManagerValue() {
    return managerValue;
  }

  public void setManagerValue(String managerValue) {
    this.managerValue = managerValue;
  }

  public String getManagerRef() {
    return managerRef;
  }

  public void setManagerRef(String managerRef) {
    this.managerRef = managerRef;
  }

  public String getManagerDisplayName() {
    return managerDisplayName;
  }

  public void setManagerDisplayName(String managerDisplayName) {
    this.managerDisplayName = managerDisplayName;
  }
}
