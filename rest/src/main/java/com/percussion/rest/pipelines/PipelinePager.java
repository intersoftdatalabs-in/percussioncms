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

package com.percussion.rest.pipelines;

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.ArrayList;
import java.util.List;

/**
 * Read-only result-pager settings for one pipeline resource (classic {@code PSResultPager} +
 * query-pipe sorted columns, PAG-01/PAG-02 read).
 */
@XmlRootElement(name = "PipelinePager")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Read-only result-pager settings (page size, max pages, sort columns)")
public class PipelinePager {

  /** {@code true} when the resource carries pager settings (native IR or classic). */
  private boolean present;

  /** Max rows per page ({@code -1} = all). */
  private int maxRowsPerPage;

  /** Max pages processed ({@code -1} = all). */
  private int maxPages;

  /** Max displayed page links for multi-page navigation. */
  private int maxPageLinks;

  /** Ordered sort columns (classic query-pipe selector), empty when none. */
  private List<PipelinePagerSort> sort;

  public boolean isPresent() {
    return present;
  }

  public void setPresent(boolean present) {
    this.present = present;
  }

  public int getMaxRowsPerPage() {
    return maxRowsPerPage;
  }

  public void setMaxRowsPerPage(int maxRowsPerPage) {
    this.maxRowsPerPage = maxRowsPerPage;
  }

  public int getMaxPages() {
    return maxPages;
  }

  public void setMaxPages(int maxPages) {
    this.maxPages = maxPages;
  }

  public int getMaxPageLinks() {
    return maxPageLinks;
  }

  public void setMaxPageLinks(int maxPageLinks) {
    this.maxPageLinks = maxPageLinks;
  }

  public List<PipelinePagerSort> getSort() {
    return sort;
  }

  public void setSort(List<PipelinePagerSort> sort) {
    this.sort = sort != null ? sort : new ArrayList<>();
  }
}
