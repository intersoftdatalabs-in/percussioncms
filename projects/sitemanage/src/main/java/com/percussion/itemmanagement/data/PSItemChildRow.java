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
 * One repeatable complex-child row for the React content editor (#8202,
 * parent #4530). {@code rowId} is the server {@code PSItemChildEntry} row id;
 * zero or negative means a new row the server has not stored yet.
 */
@XmlRootElement(name = "ChildRow")
public class PSItemChildRow {

  private int rowId;
  private List<PSItemEditorField> fields = new ArrayList<>();

  public PSItemChildRow() {}

  public PSItemChildRow(int rowId, List<PSItemEditorField> fields) {
    this.rowId = rowId;
    this.fields = fields == null ? new ArrayList<>() : fields;
  }

  public int getRowId() {
    return rowId;
  }

  public void setRowId(int rowId) {
    this.rowId = rowId;
  }

  public List<PSItemEditorField> getFields() {
    return fields;
  }

  public void setFields(List<PSItemEditorField> fields) {
    this.fields = fields == null ? new ArrayList<>() : fields;
  }
}
