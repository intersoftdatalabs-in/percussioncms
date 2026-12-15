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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.adminconsole.IServerConsoleAdaptor;
import com.percussion.rest.adminconsole.ServerConsoleResult;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/** Test adaptor for the Admin server console API bridge (MainTest Spring context). */
@Component
@Lazy
public class TestServerConsoleAdaptor implements IServerConsoleAdaptor {

  @Override
  public ServerConsoleResult execute(String command) {
    return new ServerConsoleResult(command, "0", "test-stub");
  }
}
