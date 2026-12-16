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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.dao.PSSerializerUtils;
import com.percussion.sitemanage.json.JacksonContextResolver;
import org.junit.jupiter.api.Test;

/**
 * Publish job detail fields must survive the wire in both formats the {@code /pubstatus} endpoint
 * produces (#8353). Optional-returning getters were dropped by JAXB/XML, so Server/Status/Reason
 * arrived empty in clients that read XML.
 */
class PSSitePublishJobWireTest {

  private static PSSitePublishJob populatedJob() {
    var job = new PSSitePublishJob();
    job.setJobId(1002L);
    job.setSiteId("1");
    job.setSiteName("FastForward");
    job.setPubServerName("bad-server");
    job.setStatus("Publishing Finished '1002'");
    job.setStartDate("12/16/2026");
    job.setStartTime("01:00:00 PM");
    job.setEditionName("BADLOCAL_FULL");
    job.setPublishKind("full");
    job.setErrorMessage("Failed to copy files for edition 'BADLOCAL_FULL'");
    job.setIsStopping(Boolean.TRUE);
    return job;
  }

  @Test
  void xmlKeepsJobDetailFields() throws Exception {
    String xml = PSSerializerUtils.marshal(populatedJob());

    assertTrue(xml.contains("<status>Publishing Finished '1002'</status>"), xml);
    assertTrue(xml.contains("<pubServerName>bad-server</pubServerName>"), xml);
    assertTrue(
        xml.contains(
            "<errorMessage>Failed to copy files for edition 'BADLOCAL_FULL'</errorMessage>"),
        xml);
    assertTrue(xml.contains("<editionName>BADLOCAL_FULL</editionName>"), xml);
    assertTrue(xml.contains("<publishKind>full</publishKind>"), xml);
    assertTrue(xml.contains("<startDate>12/16/2026</startDate>"), xml);
    assertTrue(xml.contains("<startTime>01:00:00 PM</startTime>"), xml);
    assertTrue(xml.contains("<isStopping>true</isStopping>"), xml);
    assertFalse(xml.contains("present"), xml);
  }

  @Test
  void xmlRoundTripRestoresJobDetailFields() throws Exception {
    PSSitePublishJob copy =
        PSSerializerUtils.unmarshal(
            PSSerializerUtils.marshal(populatedJob()), PSSitePublishJob.class);

    assertEquals("Publishing Finished '1002'", copy.getStatus());
    assertEquals("bad-server", copy.getPubServerName());
    assertEquals("Failed to copy files for edition 'BADLOCAL_FULL'", copy.getErrorMessage());
    assertEquals("BADLOCAL_FULL", copy.getEditionName());
    assertEquals("full", copy.getPublishKind());
    assertEquals("12/16/2026", copy.getStartDate());
    assertEquals("01:00:00 PM", copy.getStartTime());
    assertEquals(Boolean.TRUE, copy.getIsStopping());
  }

  @Test
  void jsonKeepsJobDetailFieldsAsScalars() {
    var mapper = new JacksonContextResolver().getContext(PSSitePublishJob.class);
    String json = mapper.writeValueAsString(populatedJob());

    assertTrue(json.contains("\"status\" : \"Publishing Finished '1002'\""), json);
    assertTrue(json.contains("\"pubServerName\" : \"bad-server\""), json);
    assertTrue(
        json.contains(
            "\"errorMessage\" : \"Failed to copy files for edition 'BADLOCAL_FULL'\""),
        json);
    assertTrue(json.contains("\"editionName\" : \"BADLOCAL_FULL\""), json);
    assertTrue(json.contains("\"publishKind\" : \"full\""), json);
    assertTrue(json.contains("\"startDate\" : \"12/16/2026\""), json);
    assertTrue(json.contains("\"startTime\" : \"01:00:00 PM\""), json);
    assertTrue(json.contains("\"isStopping\" : true"), json);
    assertFalse(json.contains("\"present\""), json);
    assertFalse(json.contains("\"empty\""), json);
  }

  @Test
  void unsetJobDetailsStayOffTheXmlWire() throws Exception {
    var job = new PSSitePublishJob();
    job.setJobId(1001L);
    job.setSiteName("FastForward");

    String xml = PSSerializerUtils.marshal(job);

    assertFalse(xml.contains("<status>"), xml);
    assertFalse(xml.contains("<errorMessage>"), xml);
    assertFalse(xml.contains("<pubServerName>"), xml);
    assertFalse(xml.contains("<editionName>"), xml);
  }
}
