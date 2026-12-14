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

package com.percussion.rest.assembly;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Slot-level differences between two revisions of an assembled page. Item lists are ordered by
 * sort rank, the same order the Active Assembly canvas shows.
 */
@XmlRootElement(name = "AssemblyRevisionCompareSlot")
@Schema(description = "Slot contents for both revisions plus added, removed, and moved item ids")
public class AssemblyRevisionCompareSlot {

  private int slotId;
  private String name;
  private String label;
  private boolean changed;
  private List<AssemblyRevisionCompareItem> leftItems = new ArrayList<>();
  private List<AssemblyRevisionCompareItem> rightItems = new ArrayList<>();
  private List<Integer> added = new ArrayList<>();
  private List<Integer> removed = new ArrayList<>();
  private List<Integer> moved = new ArrayList<>();
  private List<Integer> retemplated = new ArrayList<>();

  public AssemblyRevisionCompareSlot() {}

  public AssemblyRevisionCompareSlot(int slotId, String name, String label) {
    this.slotId = slotId;
    this.name = name;
    this.label = label;
  }

  public int getSlotId() {
    return slotId;
  }

  public void setSlotId(int slotId) {
    this.slotId = slotId;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getLabel() {
    return label;
  }

  public void setLabel(String label) {
    this.label = label;
  }

  public boolean isChanged() {
    return changed;
  }

  public void setChanged(boolean changed) {
    this.changed = changed;
  }

  public List<AssemblyRevisionCompareItem> getLeftItems() {
    return leftItems;
  }

  public void setLeftItems(List<AssemblyRevisionCompareItem> leftItems) {
    this.leftItems = leftItems == null ? new ArrayList<>() : leftItems;
  }

  public List<AssemblyRevisionCompareItem> getRightItems() {
    return rightItems;
  }

  public void setRightItems(List<AssemblyRevisionCompareItem> rightItems) {
    this.rightItems = rightItems == null ? new ArrayList<>() : rightItems;
  }

  public List<Integer> getAdded() {
    return added;
  }

  public void setAdded(List<Integer> added) {
    this.added = added == null ? new ArrayList<>() : added;
  }

  public List<Integer> getRemoved() {
    return removed;
  }

  public void setRemoved(List<Integer> removed) {
    this.removed = removed == null ? new ArrayList<>() : removed;
  }

  public List<Integer> getMoved() {
    return moved;
  }

  public void setMoved(List<Integer> moved) {
    this.moved = moved == null ? new ArrayList<>() : moved;
  }

  /** Ids kept in the same position but rendered with a different snippet template. */
  public List<Integer> getRetemplated() {
    return retemplated;
  }

  public void setRetemplated(List<Integer> retemplated) {
    this.retemplated = retemplated == null ? new ArrayList<>() : retemplated;
  }
}
