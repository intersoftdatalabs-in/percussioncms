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

package com.percussion.services.auth.scim;

/**
 * Optional SCIM Enterprise User extension values (#9365) carried in the resource metadata sidecar
 * (#9705). Each field may be null; blank values normalize to null on write.
 */
public record PSScimEnterprise(
    String employeeNumber,
    String costCenter,
    String organization,
    String division,
    String department,
    String managerValue,
    String managerRef,
    String managerDisplayName) {

  public boolean isEmpty() {
    return employeeNumber == null
        && costCenter == null
        && organization == null
        && division == null
        && department == null
        && managerValue == null
        && managerRef == null
        && managerDisplayName == null;
  }
}
