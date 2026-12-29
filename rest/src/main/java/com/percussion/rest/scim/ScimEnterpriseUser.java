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

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonInclude;
import tools.jackson.databind.annotation.JsonDeserialize;

/**
 * SCIM 2.0 Enterprise User extension (RFC 7643 section 4.2, #9365): {@code employeeNumber}, {@code
 * costCenter}, {@code organization}, {@code division}, {@code department}, and {@code manager}.
 * Serialized on {@link ScimUser} under the {@link #SCHEMA} URN key. The CMS user has no fields for
 * these attributes, so the sitemanage adaptor persists them in the SCIM resource-metadata sidecar
 * (same sidecar that carries {@code externalId}).
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
@JsonDeserialize(using = ScimEnterpriseUserDeserializer.class)
public class ScimEnterpriseUser {

  public static final String SCHEMA =
      "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";

  private String employeeNumber;
  private String costCenter;
  private String organization;
  private String division;
  private String department;
  private ScimEnterpriseManager manager;

  public ScimEnterpriseUser() {}

  /** True when no attribute (including every manager sub-attribute) carries a value. */
  @JsonIgnore
  public boolean isEmpty() {
    return isBlank(employeeNumber)
        && isBlank(costCenter)
        && isBlank(organization)
        && isBlank(division)
        && isBlank(department)
        && (manager == null
            || (isBlank(manager.getValue())
                && isBlank(manager.getRef())
                && isBlank(manager.getDisplayName())));
  }

  private static boolean isBlank(String value) {
    return value == null || value.isBlank();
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

  public ScimEnterpriseManager getManager() {
    return manager;
  }

  public void setManager(ScimEnterpriseManager manager) {
    this.manager = manager;
  }
}
