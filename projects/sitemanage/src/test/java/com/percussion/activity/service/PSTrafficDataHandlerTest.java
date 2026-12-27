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
package com.percussion.activity.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.activity.data.PSContentTraffic;
import com.percussion.activity.data.PSContentTrafficRequest;
import com.percussion.activity.data.PSTrafficDetailsRequest;
import com.percussion.activity.service.impl.PSTrafficDataHandler;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Adjudication (#9281): the previous placeholder disabled this handler without exercising it. The
 * sample-data handler matches request settings against an XML fixture, but wrapped the {@code
 * granularity} and {@code trafficRequested} values in {@link java.util.Optional} before building
 * the lookup map, so no request could ever match the fixture. Restored hermetic coverage against
 * {@code src/test/resources/activity/Traffic.xml}.
 */
class PSTrafficDataHandlerTest {

  private static final String FIXTURE = "src/test/resources/activity/Traffic.xml";

  private PSTrafficDataHandler handler() {
    var handler = new PSTrafficDataHandler();
    handler.setFile(FIXTURE);
    return handler;
  }

  private PSContentTrafficRequest matchingRequest() {
    var request = new PSContentTrafficRequest();
    request.setPath("//Sites/site1");
    request.setStartDate("10/10/2010");
    request.setEndDate("10/14/2010");
    request.setGranularity("DAY");
    request.setTrafficRequested(
        List.of("VISITS", "NEW_PAGES", "UPDATED_PAGES", "TAKE_DOWNS", "LIVE_PAGES"));
    request.setUsage("uniquepageviews");
    return request;
  }

  @Test
  void getContentTraffic_matchingRequest_parsesAllPropertiesFromXml() {
    PSContentTraffic traffic = handler().getContentTraffic(matchingRequest());

    assertEquals("site1", traffic.getSite().orElse(null));
    assertEquals("1111", traffic.getSiteId().orElse(null));
    assertEquals("10/10/2010", traffic.getStartDate().orElse(null));
    assertEquals("10/14/2010", traffic.getEndDate().orElse(null));
    assertEquals(
        List.of("10/10/2010", "10/11/2010", "10/12/2010", "10/13/2010", "10/14/2010"),
        traffic.getDates().orElseThrow());
    assertEquals(List.of(30, 10, 11, 13, 20), traffic.getVisits().orElseThrow());
    assertEquals(List.of(0, 0, 0, 1, 1), traffic.getNewPages().orElseThrow());
    assertEquals(List.of(2, 1, 1, 1, 1), traffic.getPageUpdates().orElseThrow());
    assertEquals(List.of(0, 0, 0, 0, 0), traffic.getTakeDowns().orElseThrow());
    assertEquals(List.of(10, 10, 10, 13, 14), traffic.getLivePages().orElseThrow());
    assertEquals(List.of(2, 1, 1, 2, 2), traffic.getUpdateTotals().orElseThrow());
  }

  @Test
  void getContentTraffic_nonMatchingRequest_returnsEmptyTraffic() {
    var request = matchingRequest();
    request.setPath("//Sites/other");

    PSContentTraffic traffic = handler().getContentTraffic(request);

    assertTrue(traffic.getSite().isEmpty());
    assertTrue(traffic.getDates().isEmpty());
    assertTrue(traffic.getVisits().isEmpty());
  }

  @Test
  void getContentTraffic_nullRequest_isRejected() {
    assertThrows(NullPointerException.class, () -> handler().getContentTraffic(null));
  }

  @Test
  void getTrafficDetails_returnsEmptyDetailList() {
    var request = new PSTrafficDetailsRequest();
    request.setPath("//Sites/site1");

    var details = handler().getTrafficDetails(request);

    assertTrue(details.isEmpty());
  }

  @Test
  void getTrafficDetails_nullRequest_isRejected() {
    assertThrows(NullPointerException.class, () -> handler().getTrafficDetails(null));
  }
}
