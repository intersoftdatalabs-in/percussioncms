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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.server.PSServer;
import com.percussion.services.pipeline.http.PSPipelineHttpHostAllowList;
import com.percussion.services.pipeline.http.PSPipelineHttpUrl;
import com.percussion.util.PSProperties;
import java.lang.reflect.Field;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Operator host allow-list (#8550, parent #1690 §5.2): server.properties stubs use the exact
 * production {@link PSProperties} type on {@code PSServer.ms_serverProps} (never bare {@code
 * Properties}) and statics are restored after every test.
 */
@DisplayName("Pipeline HTTP host allow-list (server.properties)")
class PSPipelineHttpHostAllowListTest {

  private PSProperties previousProps;
  private Field propsField;

  @BeforeEach
  void setUp() throws Exception {
    propsField = PSServer.class.getDeclaredField("ms_serverProps");
    propsField.setAccessible(true);
    previousProps = (PSProperties) propsField.get(null);
    propsField.set(null, new PSProperties());
  }

  @AfterEach
  void restoreServerProps() throws Exception {
    if (propsField != null) {
      propsField.set(null, previousProps);
    }
  }

  private void stubAllowedHosts(String value) throws Exception {
    PSProperties props = new PSProperties();
    if (value != null) {
      props.put(PSPipelineHttpHostAllowList.PROP_ALLOWED_HOSTS, value);
    }
    propsField.set(null, props);
  }

  @Test
  @DisplayName("unconfigured fails closed to loopback")
  void unconfigured_loopbackOnly() throws Exception {
    stubAllowedHosts(null);
    PSPipelineHttpHostAllowList list = PSPipelineHttpHostAllowList.resolve();
    assertTrue(list.isLoopbackOnly());
    assertTrue(PSPipelineHttpUrl.requireSafe("http://127.0.0.1/pipeline-http-fixture") != null);
    assertTrue(PSPipelineHttpUrl.requireSafe("http://localhost:8080/items") != null);

    PSPipelineIrException cloud =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("https://erp.example/api/items"));
    assertTrue(cloud.getMessage().contains("loopback"), cloud.getMessage());

    assertFalse(list.evaluateUrl("https://erp.example/api").allowed());
    assertTrue(list.evaluateUrl("http://127.0.0.1/x").allowed());
  }

  @Test
  @DisplayName("bare hostname entry requires https for non-loopback")
  void bareHost_requiresHttps() throws Exception {
    stubAllowedHosts("erp.example");
    assertTrue(
        PSPipelineHttpUrl.requireSafe("https://erp.example/api/items") != null);
    PSPipelineIrException http =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("http://erp.example/api/items"));
    assertTrue(http.getMessage().contains("https"), http.getMessage());
    // loopback unaffected by entries
    assertTrue(PSPipelineHttpUrl.requireSafe(PSPipelineHttpUrl.BUNDLED_FIXTURE_URL) != null);
  }

  @Test
  @DisplayName("scheme-pinned entry allows only its scheme")
  void schemePinned_onlyMatchingScheme() throws Exception {
    stubAllowedHosts("http://erp.example");
    assertTrue(PSPipelineHttpUrl.requireSafe("http://erp.example/api") != null);
    PSPipelineIrException httpsRejected =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("https://erp.example/api"));
    assertTrue(httpsRejected.getMessage().contains("pins scheme"), httpsRejected.getMessage());
  }

  @Test
  @DisplayName("later matching entry permits scheme despite earlier mismatch (Codex P2)")
  void schemeMismatch_doesNotShadowLaterEntry() throws Exception {
    stubAllowedHosts("https://erp.example,http://erp.example");
    assertTrue(PSPipelineHttpUrl.requireSafe("http://erp.example/api") != null);
    assertTrue(PSPipelineHttpUrl.requireSafe("https://erp.example/api") != null);

    stubAllowedHosts("*.corp.example,http://api.corp.example");
    assertTrue(PSPipelineHttpUrl.requireSafe("http://api.corp.example/x") != null);
    // https still permitted by the bare wildcard entry.
    assertTrue(PSPipelineHttpUrl.requireSafe("https://other.corp.example/x") != null);
    // http to a host only matched by the bare wildcard stays blocked.
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpUrl.requireSafe("http://other.corp.example/x"));
  }

  @Test
  @DisplayName("single-label internal hostnames accepted (bare and scheme-pinned)")
  void singleLabelHosts_accepted() throws Exception {
    stubAllowedHosts("erp,intranet-api");
    assertTrue(PSPipelineHttpUrl.requireSafe("https://erp/api") != null);
    assertTrue(PSPipelineHttpUrl.requireSafe("https://intranet-api/api") != null);
    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("http://erp/api"));

    stubAllowedHosts("http://erp");
    assertTrue(PSPipelineHttpUrl.requireSafe("http://erp/api") != null);

    PSPipelineHttpHostAllowList list = PSPipelineHttpHostAllowList.parse("erp");
    assertTrue(list.getInvalidEntries().isEmpty(), list.getInvalidEntries().toString());
  }

  @Test
  @DisplayName("wildcard suffix matches subdomains only")
  void wildcard_subdomainsOnly() {
    PSPipelineHttpHostAllowList list = PSPipelineHttpHostAllowList.parse("*.corp.example");
    assertTrue(list.evaluateUrl("https://api.corp.example/x").allowed());
    assertTrue(list.evaluateUrl("https://a.b.corp.example/x").allowed());
    assertFalse(list.evaluateUrl("https://corp.example/x").allowed());
    assertFalse(list.evaluateUrl("https://evilcorp.example/x").allowed());
    assertFalse(list.evaluateUrl("http://api.corp.example/x").allowed());
  }

  @Test
  @DisplayName("IPv4 CIDR matches literals in range; bare CIDR requires https")
  void cidr_rangeAndScheme() throws Exception {
    stubAllowedHosts("10.0.0.0/8,192.168.1.10");
    assertTrue(PSPipelineHttpUrl.requireSafe("https://10.2.3.4/api") != null);
    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("https://172.16.0.9/api"));
    assertThrows(
        PSPipelineIrException.class, () -> PSPipelineHttpUrl.requireSafe("http://10.2.3.4/api"));

    stubAllowedHosts("http://10.0.0.0/8");
    assertTrue(PSPipelineHttpUrl.requireSafe("http://10.2.3.4/api") != null);
  }

  @Test
  @DisplayName("metadata hosts hard-blocked even when allow-listed")
  void metadata_hardBlocked() throws Exception {
    stubAllowedHosts("169.254.169.254,169.254.0.0/16,metadata.google.internal");
    PSPipelineHttpHostAllowList list = PSPipelineHttpHostAllowList.resolve();
    assertFalse(list.evaluateUrl("http://169.254.169.254/latest/meta-data/").allowed());
    assertFalse(list.evaluateUrl("https://169.254.170.2/x").allowed());
    assertThrows(
        PSPipelineIrException.class,
        () -> PSPipelineHttpUrl.requireSafe("http://169.254.169.254/latest/meta-data/"));
  }

  @Test
  @DisplayName("invalid entries are reported and never matched (fail-closed)")
  void invalidEntries_reported() {
    PSPipelineHttpHostAllowList list =
        PSPipelineHttpHostAllowList.parse(
            "0.0.0.0/0,*,ftp://x.example,exa*mple.com,10.0.0.0/33,erp.example/path,user@erp.example,ok.example");
    assertEquals(1, list.getEntries().size());
    assertEquals(List.of("ok.example"), list.describeEntries());
    assertEquals(7, list.getInvalidEntries().size());
    assertTrue(list.evaluateUrl("https://ok.example/x").allowed());
    assertFalse(list.evaluateUrl("https://erp.example/x").allowed());
  }

  @Test
  @DisplayName("all-invalid configuration stays loopback-only")
  void allInvalid_loopbackOnly() {
    PSPipelineHttpHostAllowList list =
        PSPipelineHttpHostAllowList.parse("0.0.0.0/0,*");
    assertTrue(list.isLoopbackOnly());
    assertFalse(list.isConfigured());
    assertTrue(list.evaluateUrl("http://localhost/x").allowed());
  }

  @Test
  @DisplayName("userinfo still rejected when host is allow-listed")
  void userinfo_rejected() throws Exception {
    stubAllowedHosts("erp.example");
    PSPipelineIrException ex =
        assertThrows(
            PSPipelineIrException.class,
            () -> PSPipelineHttpUrl.requireSafe("https://user:secret@erp.example/api"));
    assertTrue(ex.getMessage().toLowerCase().contains("userinfo"), ex.getMessage());
  }

  @Test
  @DisplayName("diagnostics evaluation names scheme/host problems without throwing")
  void evaluateUrl_diagnostics() {
    PSPipelineHttpHostAllowList list = PSPipelineHttpHostAllowList.parse("erp.example");
    assertFalse(list.evaluateUrl("").allowed());
    assertFalse(list.evaluateUrl("file:///tmp/x").allowed());
    assertFalse(list.evaluateUrl("https://user@erp.example/x").allowed());
    var ok = list.evaluateUrl("https://ERP.example./x");
    assertTrue(ok.allowed());
    assertEquals("erp.example", ok.host());
  }
}
