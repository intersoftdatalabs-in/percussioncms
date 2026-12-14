/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

package com.percussion.rest.test.apibridge;

import com.percussion.rest.adminconsole.IServerConsoleAdaptor;
import com.percussion.rest.adminconsole.ServerConsoleResult;
import org.springframework.stereotype.Component;

/** Test adaptor for the Admin server console API bridge (MainTest Spring context). */
@Component
public class TestServerConsoleAdaptor implements IServerConsoleAdaptor {

  @Override
  public ServerConsoleResult execute(String command) {
    return new ServerConsoleResult(command, "0", "test-stub");
  }
}
