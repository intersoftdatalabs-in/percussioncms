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
package com.percussion.utils.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.security.dao.IPSSecurityItemsDao;
import com.percussion.share.data.PSListWrapper;
import com.percussion.share.data.PSMapWrapper;
import com.percussion.utils.data.PSLogData;
import com.percussion.utils.data.PSPrivateKeysResponse;
import com.percussion.utils.service.IPSUtilityService;
import com.percussion.utils.service.impl.PSUtilityRestService;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Hermetic tests for the utility REST resource {@link PSUtilityRestService} (Batch G, #9327).
 * Replaces the migration placeholder with direct behavioral tests over mocked collaborators; the
 * encrypt/decrypt round-trip itself is covered by {@code PSUtilityserviceTest} against a temp
 * rxdir.
 */
class PSUtilityServiceRestTest {

  private IPSUtilityService service;
  private IPSSecurityItemsDao securityItemsDao;
  private PSUtilityRestService restService;

  @BeforeEach
  void setUp() {
    service = mock(IPSUtilityService.class);
    securityItemsDao = mock(IPSSecurityItemsDao.class);
    restService = new PSUtilityRestService(service, securityItemsDao);
  }

  private static PSMapWrapper mapOf(String string, String key) {
    var wrapper = new PSMapWrapper();
    wrapper.getEntries().put(PSUtilityRestService.STRING_KEY, string);
    if (key != null) {
      wrapper.getEntries().put(PSUtilityRestService.KEY_KEY, key);
    }
    return wrapper;
  }

  @Test
  void encryptStringDelegatesWithStringAndKey() {
    when(service.encryptString("secret", "k1")).thenReturn("ENC(secret)");

    var result = restService.encryptString(mapOf("secret", "k1"));

    assertEquals("ENC(secret)", result.getEntries().get(PSUtilityRestService.STRING_KEY));
  }

  @Test
  void decryptStringDelegatesWithStringAndKey() {
    when(service.decryptString("ENC(secret)", "k1")).thenReturn("secret");

    var result = restService.decryptString(mapOf("ENC(secret)", "k1"));

    assertEquals("secret", result.getEntries().get(PSUtilityRestService.STRING_KEY));
  }

  @Test
  void encryptStringDefaultsMissingValues() {
    when(service.encryptString("", null)).thenReturn("ENC(empty)");

    var result = restService.encryptString(new PSMapWrapper());
    assertEquals("ENC(empty)", result.getEntries().get(PSUtilityRestService.STRING_KEY));

    // A null payload is treated as an empty map rather than failing.
    var fromNull = restService.encryptString(null);
    assertEquals("ENC(empty)", fromNull.getEntries().get(PSUtilityRestService.STRING_KEY));
  }

  @Test
  void encryptStringsMapsEachInputToItsEncryptedFormWithDefaultKey() {
    when(service.encryptString(anyString(), org.mockito.ArgumentMatchers.isNull()))
        .thenAnswer(inv -> "ENC(" + inv.getArgument(0) + ")");

    var values = new PSListWrapper();
    values.setList(List.of("alpha", "beta"));

    var result = restService.encryptStrings(values);

    assertEquals(
        Map.of("alpha", "ENC(alpha)", "beta", "ENC(beta)"), result.getEntries());
  }

  @Test
  void decryptStringsMapsEachInputToItsDecryptedFormWithDefaultKey() {
    when(service.decryptString(anyString(), org.mockito.ArgumentMatchers.isNull()))
        .thenAnswer(inv -> "DEC(" + inv.getArgument(0) + ")");

    var values = new PSListWrapper();
    values.setList(List.of("x1"));

    var result = restService.decryptStrings(values);

    assertEquals(Map.of("x1", "DEC(x1)"), result.getEntries());
  }

  @Test
  void batchEndpointsRejectNullWrapper() {
    assertThrows(NullPointerException.class, () -> restService.encryptStrings(null));
    assertThrows(NullPointerException.class, () -> restService.decryptStrings(null));
  }

  @Test
  void logDelegatesTypeCategoryAndMessage() {
    var result = restService.log(new PSLogData("error", "General", "boom"));

    assertEquals("Logged the message.", result.getOperation());
    verify(service).log("error", "General", "boom");
  }

  @Test
  void logDefaultsNullFields() {
    restService.log(new PSLogData());

    verify(service).log("info", "General", "");
  }

  @Test
  void logRejectsNullPayload() {
    assertThrows(NullPointerException.class, () -> restService.log(null));
  }

  @Test
  void getSaaSSettingDelegatesToService() {
    when(service.isSaaSEnvironment()).thenReturn(true);
    assertTrue(restService.getSaaSSetting());

    when(service.isSaaSEnvironment()).thenReturn(false);
    assertFalse(restService.getSaaSSetting());
  }

  @Test
  void getPrivateKeysDelegatesToDao() {
    when(securityItemsDao.getAvailablePrivateKeys()).thenReturn(List.of("key-a", "key-b"));

    PSPrivateKeysResponse result = restService.getPrivateKeys();

    assertEquals(List.of("key-a", "key-b"), result.getKeyNames());
  }
}
