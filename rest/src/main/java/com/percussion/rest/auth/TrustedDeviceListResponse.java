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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.rest.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonRootName;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/** Response DTO listing the current user's valid trusted devices (#9320). */
@XmlRootElement(name = "TrustedDeviceListResponse")
@JsonRootName("TrustedDeviceListResponse")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "List of trusted devices and the configured remember-device lifetime")
public class TrustedDeviceListResponse {

  private List<TrustedDeviceSummary> trustedDevices = new ArrayList<>();
  private int rememberDeviceDays;

  public TrustedDeviceListResponse() {}

  public TrustedDeviceListResponse(
      List<TrustedDeviceSummary> trustedDevices, int rememberDeviceDays) {
    this.trustedDevices =
        trustedDevices != null ? new ArrayList<>(trustedDevices) : new ArrayList<>();
    this.rememberDeviceDays = rememberDeviceDays;
  }

  public List<TrustedDeviceSummary> getTrustedDevices() {
    return trustedDevices;
  }

  public void setTrustedDevices(List<TrustedDeviceSummary> trustedDevices) {
    this.trustedDevices = trustedDevices;
  }

  public int getRememberDeviceDays() {
    return rememberDeviceDays;
  }

  public void setRememberDeviceDays(int rememberDeviceDays) {
    this.rememberDeviceDays = rememberDeviceDays;
  }
}
