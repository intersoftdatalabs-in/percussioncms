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
package com.percussion.share.relationship.data;

import com.fasterxml.jackson.annotation.JsonRootName;
import com.percussion.share.data.PSAbstractDataObject;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/** Item-level rows for one dependency dimension (#8114, parent #4530). */
@XmlRootElement(name = "PSDependencyDetailList")
@JsonRootName("PSDependencyDetailList")
public class PSDependencyDetailList extends PSAbstractDataObject {

  private static final long serialVersionUID = 1L;

  private ArrayList<PSDependencyDetail> items = new ArrayList<>();

  public PSDependencyDetailList() {
    super();
  }

  public PSDependencyDetailList(List<PSDependencyDetail> items) {
    this.items = items == null ? new ArrayList<>() : new ArrayList<>(items);
  }

  public List<PSDependencyDetail> getItems() {
    return items;
  }

  public void setItems(List<PSDependencyDetail> items) {
    this.items = items == null ? new ArrayList<>() : new ArrayList<>(items);
  }
}
