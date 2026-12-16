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
package com.percussion.sitemanage.data;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.test.PSDataObjectTestUtils;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/**
 * Wire regression test for #8353: optional job details must survive
 * serialization. The DTO previously exposed them via {@code Optional}
 * getters, which the CXF/JAXB wire silently dropped — Status/Logs/history
 * rows arrived without status, server name, or failure reason even though the
 * service layer had set them.
 */
class PSSitePublishJobWireTest {

  private static PSSitePublishJob failedJob() {
    PSSitePublishJob job = new PSSitePublishJob();
    job.setJobId(1002L);
    job.setSiteName("Corporate_Investments");
    job.setStatus("Failed");
    job.setPubServerId(102L);
    job.setPubServerName("BadLocal");
    job.setErrorMessage("Failed to copy files for edition 'BADLOCAL_FULL'.");
    job.setEditionName("BADLOCAL_FULL");
    job.setPublishKind("full");
    return job;
  }

  @Test
  void xmlWireCarriesStatusServerAndReason() {
    String xml = PSDataObjectTestUtils.doXmlSerialization(failedJob()).expectedXml;
    assertTrue(xml.contains("<status>Failed</status>"), "status on wire: " + xml);
    assertTrue(xml.contains("<pubServerName>BadLocal</pubServerName>"), "server on wire");
    assertTrue(
        xml.contains("Failed to copy files for edition"), "failure reason on wire");
    assertTrue(xml.contains("<editionName>BADLOCAL_FULL</editionName>"), "edition on wire");
  }

  @Test
  void jsonWireCarriesStatusServerAndReason() throws Exception {
    String json = new ObjectMapper().writeValueAsString(failedJob());
    assertTrue(json.contains("\"status\":\"Failed\""), "status on wire: " + json);
    assertTrue(json.contains("\"pubServerName\":\"BadLocal\""), "server on wire");
    assertTrue(json.contains("Failed to copy files for edition"), "failure reason on wire");
    assertTrue(json.contains("\"editionName\":\"BADLOCAL_FULL\""), "edition on wire");
  }

  @Test
  void unsetDetailsStayOffTheWire() {
    PSSitePublishJob job = new PSSitePublishJob();
    job.setJobId(1001L);
    job.setSiteName("Corporate_Investments");
    String xml = PSDataObjectTestUtils.doXmlSerialization(job).expectedXml;
    assertFalse(xml.contains("<status>"), "no status element when unset");
    assertFalse(xml.contains("<errorMessage>"), "no reason element when unset");
  }
}
