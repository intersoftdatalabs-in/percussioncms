/*
 * Copyright 1999-2025 Percussion Software, Inc.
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
 * See the License for the specific language governing permissions and limitations
 * under the License.
 */

package com.percussion.server.actions;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;

import com.percussion.design.objectstore.server.IPSObjectStoreHandler;
import com.percussion.extension.IPSExtensionManager;
import com.percussion.server.PSRequest;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Tests the functionality of <code>PSActionSetRequestHandler</code>. */
@Tag("UnitTest")
public class PSActionSetRequestHandlerTest {

  /** Tests that the constructor validates its extension manager argument. */
  @Test
  public void testCtorRejectsNullExtensionManager() {
    IPSObjectStoreHandler osh = mock(IPSObjectStoreHandler.class);
    assertThrows(
        IllegalArgumentException.class, () -> new PSActionSetRequestHandler(osh, null));
  }

  /**
   * Tests that <code>PSActionSetRequestHandler</code> can be constructed (the object store is
   * currently unused) and that it will not process requests until initialized.
   */
  @Test
  public void testCtor() {
    IPSExtensionManager extMgr = mock(IPSExtensionManager.class);
    PSActionSetRequestHandler rh = new PSActionSetRequestHandler(null, extMgr);

    // makes sure requests cannot proceed when the handler is not initialized
    PSRequest request = mock(PSRequest.class);
    assertThrows(IllegalStateException.class, () -> rh.processRequest(request));
  }
}
