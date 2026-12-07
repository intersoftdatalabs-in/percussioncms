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
package com.percussion.server;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.percussion.design.objectstore.PSServerConfiguration;
import java.lang.reflect.Constructor;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Covers the null contract of {@code PSServer.PSServerConfigChangeListener#configurationUpdated}.
 *
 * <p>A <code>null</code> configuration must be a no-op: no statics are touched and no exception is
 * raised. Non-null paths are intentionally untested here — they require live server statics
 * ({@code ms_srvConfig}, cache manager, security pool) that cannot be staged in a unit test; the
 * extract-helpers refactor (#7753) is statement-identical to the pre-refactor body, verified by
 * the full module suite.
 */
@DisplayName("PSServer - config change listener null guard (#7753)")
class PSServerConfigChangeListenerTest {

  private PSServerConfiguration savedSrvConfig;

  @BeforeEach
  void saveServerConfig() {
    savedSrvConfig = PSServer.ms_srvConfig;
  }

  @AfterEach
  void restoreServerConfig() {
    PSServer.ms_srvConfig = savedSrvConfig;
  }

  @Test
  @DisplayName("configurationUpdated(null) is a no-op and leaves server config untouched")
  void nullConfigIsNoOp() throws Exception {
    Constructor<PSServer> ctor = PSServer.class.getDeclaredConstructor();
    ctor.setAccessible(true);
    PSServer server = ctor.newInstance();
    PSServer.PSServerConfigChangeListener listener = server.new PSServerConfigChangeListener();

    assertDoesNotThrow(() -> listener.configurationUpdated(null));
    assertNull(PSServer.ms_srvConfig);
  }
}
