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
 * Structured compare of two revisions of an assembled page: field values, slot contents, and the
 * assembler render URLs for both revisions. Distinct from the Explorer revision compare ({@code
 * /itemmanagement/item/compare}) — this one is assembly-aware and includes slot differences.
 */
@XmlRootElement(name = "AssemblyRevisionCompare")
@Schema(description = "Structured field and slot compare of two assembly revisions")
public class AssemblyRevisionCompare {

  private int contentId;
  private int templateId;
  private int rev1;
  private int rev2;
  private String leftPreviewUrl;
  private String rightPreviewUrl;
  private List<AssemblyRevisionCompareField> fields = new ArrayList<>();
  private List<AssemblyRevisionCompareSlot> slots = new ArrayList<>();

  public int getContentId() {
    return contentId;
  }

  public void setContentId(int contentId) {
    this.contentId = contentId;
  }

  public int getTemplateId() {
    return templateId;
  }

  public void setTemplateId(int templateId) {
    this.templateId = templateId;
  }

  public int getRev1() {
    return rev1;
  }

  public void setRev1(int rev1) {
    this.rev1 = rev1;
  }

  public int getRev2() {
    return rev2;
  }

  public void setRev2(int rev2) {
    this.rev2 = rev2;
  }

  public String getLeftPreviewUrl() {
    return leftPreviewUrl;
  }

  public void setLeftPreviewUrl(String leftPreviewUrl) {
    this.leftPreviewUrl = leftPreviewUrl;
  }

  public String getRightPreviewUrl() {
    return rightPreviewUrl;
  }

  public void setRightPreviewUrl(String rightPreviewUrl) {
    this.rightPreviewUrl = rightPreviewUrl;
  }

  public List<AssemblyRevisionCompareField> getFields() {
    return fields;
  }

  public void setFields(List<AssemblyRevisionCompareField> fields) {
    this.fields = fields == null ? new ArrayList<>() : fields;
  }

  public List<AssemblyRevisionCompareSlot> getSlots() {
    return slots;
  }

  public void setSlots(List<AssemblyRevisionCompareSlot> slots) {
    this.slots = slots == null ? new ArrayList<>() : slots;
  }
}
