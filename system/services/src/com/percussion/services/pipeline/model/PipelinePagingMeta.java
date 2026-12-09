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

package com.percussion.services.pipeline.model;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Paging metadata for one paged query read (inventory §5.5 PAG-03: expose paging metadata to
 * consumers — links/counts).
 *
 * <p>Present on {@link PipelineExecuteResult} only when the request asked for a page
 * ({@code page} / {@code pageSize}); unpaged reads carry no block. Counts describe the full
 * result ({@code totalCount}) while {@code rows} carries just this page. Links are page
 * numbers (never URIs): {@code first}/{@code prev}/{@code next}/{@code last} navigate one
 * step, {@code pages} is the link window honoring the resource pager {@code maxPageLinks}
 * (all pages when the resource carries no pager stage).
 */
public class PipelinePagingMeta {

  /** 1-based page number served in {@code rows}. */
  private int page;

  /** Effective rows per page (request size capped by the pager stage). */
  private int pageSize;

  /** Total rows available before slicing. */
  private int totalCount;

  /** Total pages available (capped by the pager {@code maxPages} when configured). */
  private int totalPages;

  /** First page number, or {@code null} when no pages exist. */
  private Integer first;

  /** Previous page number, or {@code null} on the first page. */
  private Integer prev;

  /** Next page number, or {@code null} on the last page. */
  private Integer next;

  /** Last page number, or {@code null} when no pages exist. */
  private Integer last;

  /** Ordered page-link window for multi-page navigation. */
  private List<Integer> pages = new ArrayList<>();

  public int getPage() {
    return page;
  }

  public void setPage(int page) {
    this.page = page;
  }

  public int getPageSize() {
    return pageSize;
  }

  public void setPageSize(int pageSize) {
    this.pageSize = pageSize;
  }

  public int getTotalCount() {
    return totalCount;
  }

  public void setTotalCount(int totalCount) {
    this.totalCount = totalCount;
  }

  public int getTotalPages() {
    return totalPages;
  }

  public void setTotalPages(int totalPages) {
    this.totalPages = totalPages;
  }

  public Integer getFirst() {
    return first;
  }

  public void setFirst(Integer first) {
    this.first = first;
  }

  public Integer getPrev() {
    return prev;
  }

  public void setPrev(Integer prev) {
    this.prev = prev;
  }

  public Integer getNext() {
    return next;
  }

  public void setNext(Integer next) {
    this.next = next;
  }

  public Integer getLast() {
    return last;
  }

  public void setLast(Integer last) {
    this.last = last;
  }

  public List<Integer> getPages() {
    return pages;
  }

  public void setPages(List<Integer> pages) {
    this.pages = pages != null ? new ArrayList<>(pages) : new ArrayList<>();
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelinePagingMeta that)) {
      return false;
    }
    return page == that.page
        && pageSize == that.pageSize
        && totalCount == that.totalCount
        && totalPages == that.totalPages
        && Objects.equals(first, that.first)
        && Objects.equals(prev, that.prev)
        && Objects.equals(next, that.next)
        && Objects.equals(last, that.last)
        && Objects.equals(pages, that.pages);
  }

  @Override
  public int hashCode() {
    return Objects.hash(page, pageSize, totalCount, totalPages, first, prev, next, last, pages);
  }
}
