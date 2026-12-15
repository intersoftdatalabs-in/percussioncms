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
package com.percussion.rest.admintools;

/** Raised when a caller names a doctor command token that is not in the catalog. */
public class UnknownDoctorCommandException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final String command;

  public UnknownDoctorCommandException(String command) {
    super("Unknown doctor command: " + command);
    this.command = command;
  }

  public String getCommand() {
    return command;
  }
}
