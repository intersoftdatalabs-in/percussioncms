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
package com.intsof.percussioncms.doctor.rxfix;

import java.util.ArrayList;
import java.util.List;

/** Result rows grouped per RxFix module run. */
public class DoctorRxFixReport {

  private String fixName;
  private List<DoctorRxFixResult> results = new ArrayList<>();

  public DoctorRxFixReport() {}

  public DoctorRxFixReport(String fixName, List<DoctorRxFixResult> results) {
    this.fixName = fixName;
    setResults(results);
  }

  public String getFixName() {
    return fixName;
  }

  public void setFixName(String fixName) {
    this.fixName = fixName;
  }

  public List<DoctorRxFixResult> getResults() {
    return results;
  }

  public void setResults(List<DoctorRxFixResult> results) {
    this.results = results == null ? new ArrayList<>() : new ArrayList<>(results);
  }
}
