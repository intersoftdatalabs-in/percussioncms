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

package com.percussion.rest.actionpage;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Server-resolved Action Page state for one content item: community access, folder/site
 * placements, and the default Active Assembly template when a site and folder are known.
 *
 * <p>Allowed actions are not duplicated here; the Action Page reuses the existing action-menu
 * REST surface ({@code /actions/find/types}, {@code /actions/find/templates/{id}}).
 */
@XmlRootElement(name = "ActionPageInfo")
@Schema(description = "Action Page state for a content item")
public class ActionPageInfo {

  @Schema(description = "Content item id")
  private int contentId;

  @Schema(description = "Item title")
  private String title;

  @Schema(description = "Whether the current user shares the item community")
  private boolean accessible;

  @Schema(description = "Default Active Assembly template id, when site and folder are known")
  private Long defaultTemplateId;

  @Schema(description = "Site/folder placements of the item")
  private List<ActionPagePlacement> placements = new ArrayList<>();

  public ActionPageInfo() {}

  public int getContentId() {
    return contentId;
  }

  public void setContentId(int contentId) {
    this.contentId = contentId;
  }

  public String getTitle() {
    return title;
  }

  public void setTitle(String title) {
    this.title = title;
  }

  public boolean isAccessible() {
    return accessible;
  }

  public void setAccessible(boolean accessible) {
    this.accessible = accessible;
  }

  public Long getDefaultTemplateId() {
    return defaultTemplateId;
  }

  public void setDefaultTemplateId(Long defaultTemplateId) {
    this.defaultTemplateId = defaultTemplateId;
  }

  public List<ActionPagePlacement> getPlacements() {
    return placements;
  }

  public void setPlacements(List<ActionPagePlacement> placements) {
    this.placements = placements == null ? new ArrayList<>() : placements;
  }
}
