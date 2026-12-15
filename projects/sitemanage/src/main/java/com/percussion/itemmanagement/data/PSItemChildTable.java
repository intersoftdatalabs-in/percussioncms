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
package com.percussion.itemmanagement.data;

import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * One repeatable complex-child table ({@code PSItemChild} field set) for the
 * React content editor (#8202, parent #4530). Rows serialize in display order;
 * the server persists that order for sequenced child sets.
 */
@XmlRootElement(name = "ChildTable")
public class PSItemChildTable {

  private String name;
  private String displayName;
  private List<PSItemChildRow> rows = new ArrayList<>();

  public PSItemChildTable() {}

  public PSItemChildTable(String name, String displayName, List<PSItemChildRow> rows) {
    this.name = name;
    this.displayName = displayName;
    this.rows = rows == null ? new ArrayList<>() : rows;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  public List<PSItemChildRow> getRows() {
    return rows;
  }

  public void setRows(List<PSItemChildRow> rows) {
    this.rows = rows == null ? new ArrayList<>() : rows;
  }
}
