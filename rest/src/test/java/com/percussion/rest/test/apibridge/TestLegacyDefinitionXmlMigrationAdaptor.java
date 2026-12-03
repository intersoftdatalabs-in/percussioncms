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
package com.percussion.rest.test.apibridge;

import com.percussion.rest.migration.ILegacyDefinitionXmlMigrationAdaptor;
import com.percussion.rest.migration.LegacyDefinitionXmlStatus;
import java.time.Instant;
import java.util.List;
import org.springframework.stereotype.Component;

/** Spring test stub for {@link ILegacyDefinitionXmlMigrationAdaptor} (MainTest shared context). */
@Component
public class TestLegacyDefinitionXmlMigrationAdaptor implements ILegacyDefinitionXmlMigrationAdaptor {

  @Override
  public LegacyDefinitionXmlStatus getStatus(boolean rescan) {
    LegacyDefinitionXmlStatus status = new LegacyDefinitionXmlStatus();
    status.setGeneratedAt(Instant.now());
    status.setDetectionRan(true);
    status.setDetectionSource(rescan ? "ON_DEMAND" : "LAST_POLL");
    status.setClean(true);
    status.setLegacyFileCount(0);
    status.setMalformedFileCount(0);
    status.setGuidanceDocIds(List.of("admin-definition-xml-dual-run"));
    status.setSummary("Test stub: no legacy definition XML.");
    status.setFindings(List.of());
    status.setFindingsTruncated(false);
    return status;
  }
}
