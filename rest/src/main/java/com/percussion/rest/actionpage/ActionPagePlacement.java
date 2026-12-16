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
import java.util.Objects;

/** One site/folder placement of a content item, for the Action Page chooser. */
@XmlRootElement(name = "ActionPagePlacement")
@Schema(description = "Site and folder placement of a content item")
public class ActionPagePlacement {

  @Schema(description = "Site name, or * when the item is outside every site")
  private String siteName;

  @Schema(description = "Site id, or null when the item is outside every site")
  private Long siteId;

  @Schema(description = "Folder path containing the item")
  private String folderPath;

  @Schema(description = "Folder id, or null when the path no longer resolves")
  private Integer folderId;

  public ActionPagePlacement() {}

  public ActionPagePlacement(String siteName, Long siteId, String folderPath, Integer folderId) {
    this.siteName = siteName;
    this.siteId = siteId;
    this.folderPath = folderPath;
    this.folderId = folderId;
  }

  public String getSiteName() {
    return siteName;
  }

  public void setSiteName(String siteName) {
    this.siteName = siteName;
  }

  public Long getSiteId() {
    return siteId;
  }

  public void setSiteId(Long siteId) {
    this.siteId = siteId;
  }

  public String getFolderPath() {
    return folderPath;
  }

  public void setFolderPath(String folderPath) {
    this.folderPath = folderPath;
  }

  public Integer getFolderId() {
    return folderId;
  }

  public void setFolderId(Integer folderId) {
    this.folderId = folderId;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof ActionPagePlacement other)) {
      return false;
    }
    return Objects.equals(siteName, other.siteName)
        && Objects.equals(siteId, other.siteId)
        && Objects.equals(folderPath, other.folderPath)
        && Objects.equals(folderId, other.folderId);
  }

  @Override
  public int hashCode() {
    return Objects.hash(siteName, siteId, folderPath, folderId);
  }
}
