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

package com.percussion.rest.adminconsole;

/**
 * Adaptor for the Admin server console (React Server Console panel, #8175). Implemented in
 * sitemanage ({@code ServerConsoleAdaptor}) over {@code PSConsoleCommandParser}; Admin role is
 * enforced there.
 */
public interface IServerConsoleAdaptor {

  /**
   * Execute one Rhythmyx server console command and return its structured result.
   *
   * @param command raw command text (must be non-blank and parseable)
   * @return structured result, never {@code null}
   * @throws IllegalArgumentException when the command is blank or fails to parse (maps to 400)
   * @throws jakarta.ws.rs.WebApplicationException with 403 when the caller is not an Admin
   */
  ServerConsoleResult execute(String command);
}
