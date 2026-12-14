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

import java.util.Locale;

/**
 * Outcome of one HTTP-backed UPDATE execute (parent #1690): the wire method used, the response
 * status, and the affected-row count reported back on the pipeline execute result.
 *
 * <p>The runtime publishes these as execute-result metadata; nothing here is persisted in the
 * pipeline IR.
 */
public class HttpMutationResult {

  private String operation;
  private String method;
  private int statusCode;
  private int affectedRows;

  /**
   * True when the request was served by the bundled classpath fixture instead of a live loopback
   * call (no wire traffic, deterministic affected-row count).
   */
  private boolean fixtureResolved;

  public HttpMutationResult() {}

  public HttpMutationResult(
      String operation, String method, int statusCode, int affectedRows, boolean fixtureResolved) {
    this.operation = operation;
    this.method = method != null ? method.trim().toUpperCase(Locale.ROOT) : null;
    this.statusCode = statusCode;
    this.affectedRows = affectedRows;
    this.fixtureResolved = fixtureResolved;
  }

  public String getOperation() {
    return operation;
  }

  public void setOperation(String operation) {
    this.operation = operation;
  }

  public String getMethod() {
    return method;
  }

  public void setMethod(String method) {
    this.method = method != null ? method.trim().toUpperCase(Locale.ROOT) : null;
  }

  public int getStatusCode() {
    return statusCode;
  }

  public void setStatusCode(int statusCode) {
    this.statusCode = statusCode;
  }

  public int getAffectedRows() {
    return affectedRows;
  }

  public void setAffectedRows(int affectedRows) {
    this.affectedRows = affectedRows;
  }

  public boolean isFixtureResolved() {
    return fixtureResolved;
  }

  public void setFixtureResolved(boolean fixtureResolved) {
    this.fixtureResolved = fixtureResolved;
  }
}
