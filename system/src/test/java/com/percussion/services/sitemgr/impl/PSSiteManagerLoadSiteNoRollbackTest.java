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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.services.sitemgr.impl;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.percussion.services.error.PSNotFoundException;
import com.percussion.utils.guid.IPSGuid;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

/**
 * Loading a missing site is an expected outcome, not a transaction failure (#8857): {@code
 * loadSite} must not mark the surrounding transaction rollback-only via {@link
 * PSNotFoundException}. Sibling site methods (save/create) already declare {@code noRollbackFor};
 * the load methods pin the same contract Spring reads at the proxy boundary.
 */
class PSSiteManagerLoadSiteNoRollbackTest {

  @Test
  void loadSiteByNameDeclaresNoRollbackForNotFound() throws Exception {
    var tx =
        PSSiteManager.class.getMethod("loadSite", String.class).getAnnotation(Transactional.class);
    assertNotNull(tx, "loadSite(String) must declare method-level @Transactional");
    assertArrayEquals(new Class<?>[] {PSNotFoundException.class}, tx.noRollbackFor());
  }

  @Test
  void loadSiteByGuidDeclaresNoRollbackForNotFound() throws Exception {
    var tx =
        PSSiteManager.class
            .getMethod("loadSite", IPSGuid.class)
            .getAnnotation(Transactional.class);
    assertNotNull(tx, "loadSite(IPSGuid) must declare method-level @Transactional");
    assertArrayEquals(new Class<?>[] {PSNotFoundException.class}, tx.noRollbackFor());
  }

  @Test
  void loadSiteImplByNameDeclaresNoRollbackForNotFound() throws Exception {
    var tx =
        PSSiteManager.class
            .getMethod("loadSiteImpl", String.class)
            .getAnnotation(Transactional.class);
    assertNotNull(tx, "loadSiteImpl(String) must declare method-level @Transactional");
    assertArrayEquals(new Class<?>[] {PSNotFoundException.class}, tx.noRollbackFor());
  }

  @Test
  void loadSiteImplByGuidDeclaresNoRollbackForNotFound() throws Exception {
    var tx =
        PSSiteManager.class
            .getMethod("loadSiteImpl", IPSGuid.class)
            .getAnnotation(Transactional.class);
    assertNotNull(tx, "loadSiteImpl(IPSGuid) must declare method-level @Transactional");
    assertArrayEquals(new Class<?>[] {PSNotFoundException.class}, tx.noRollbackFor());
  }
}
