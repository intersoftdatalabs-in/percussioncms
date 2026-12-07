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
package com.percussion.itemmanagement.data;

import com.percussion.share.data.PSAbstractDataObject;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Ad-hoc assignees (delegation) for one content item (#7811 / parent #4532).
 *
 * <p>The editor host reads the item's current delegation with
 * {@code GET .../workflow/assignees/{id}} and replaces it with
 * {@code POST .../workflow/assignees/{id}}. The list shape mirrors
 * {@link PSItemStateTransition} trigger lists so the WebUI unwraps both the
 * same way.</p>
 */
@XmlRootElement(name = "ItemAssignees")
public class PSItemAssignees extends PSAbstractDataObject {
  private static final long serialVersionUID = 1L;

  private String itemId;
  private ArrayList<String> assignees = new ArrayList<>();

  public String getItemId() {
    return itemId;
  }

  public void setItemId(String itemId) {
    this.itemId = itemId;
  }

  public List<String> getAssignees() {
    return assignees;
  }

  public void setAssignees(List<String> assignees) {
    if (assignees != null) {
      this.assignees = new ArrayList<>(assignees);
    } else {
      this.assignees.clear();
    }
  }
}
