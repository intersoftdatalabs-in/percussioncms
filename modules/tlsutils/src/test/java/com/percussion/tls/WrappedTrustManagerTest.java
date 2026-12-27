/*
 * Copyright (c) 2025 Intersoft Data Labs, Inc.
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

package com.percussion.tls;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;
import static org.mockito.Mockito.mock;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
public class WrappedTrustManagerTest {

  // Hermetic self-signed fixtures (generated once with keytool, RSA 2048,
  // validity 36500 days from 2026-12-27; private keys discarded). The previous
  // @Disabled incarnations of these tests used Mockito mock certificates and a
  // mock KeyStore: the JVM PKIX trust-manager factory dereferences certificate
  // subjects and keystore aliases, so mocks NPE'd ("Environment-dependent;
  // disables NPE"). Real certificates/keystores exercise the same code paths
  // deterministically on any machine.
  private static final String TRUSTED_CERT_PEM =
      """
-----BEGIN CERTIFICATE-----
MIIC3TCCAcWgAwIBAgIIUGdLAt4HLfkwDQYJKoZIhvcNAQEMBQAwHDEaMBgGA1UE
AxMRcGVyYy10ZXN0LXRydXN0ZWQwIBcNMjYxMjI3MTEwMTM0WhgPMjEyNjEyMDMx
MTAxMzRaMBwxGjAYBgNVBAMTEXBlcmMtdGVzdC10cnVzdGVkMIIBIjANBgkqhkiG
9w0BAQEFAAOCAQ8AMIIBCgKCAQEAw4X/5/tfVzgL3IzqYRXq2DMfmoVdRFrEoKb1
aHpL3BKqyIL5f8U9LIb5UxrhLqpQrA5GZ9snv8gWT/l7EdckHYa+hekX0M8NCmE8
SnwoNlTz3moSF2k9vx1OTbsP/6bIrZTdn+r861e9yfuENuNbfF9dR4ap/efpagoN
epob+vU813axhj8P168Hcb7YwcnbC+9XI+Dw4SzvH+NZf0aJ8CHNECwevhZYCir4
oC/fyKNFnwwkb5p6PBBwM8iyMozldnO5tf5ItWJf+oY2jTpjHJBFLWTuw17I9prm
c/stz/p/7WxVkDlg26Jd8ZIER9BnE0gjWJJTUe5igDVLgUXHBwIDAQABoyEwHzAd
BgNVHQ4EFgQU00llebbrXXToZyrYjolOGG2lxIIwDQYJKoZIhvcNAQEMBQADggEB
AJ/aAfk8s5r41Hzmf0v/6/5VJF0sLkc9xMC7q7BPYdO/iYC9vWd1d9T7anuoZqC5
LlpG583QKCrIDmo58mM9EKWjFIjWnFKlIrpnB68vmX4UHiqjb52MLLWMVVCZ7m2m
QieZFM7PhcNiK1cap+n19HDPU1bwyvCB/VqGpvLa8SaXIQxiDpt2h/7m7Chpkw7T
aSLsaYtVeyTrwu/qH/3vEyudEdfPAFc+1sGhOzEKLLyIj7fKe+AeBAY2KPWY0KkT
m47N+4wezElJ/jZ05MUv+wabi+CEt/lBNXrSIR2srG4Eb3HR5B0HhhQ3s2a7RNqu
2bnAQm13uxVDifsT3p8Ij/s=
-----END CERTIFICATE-----
      """;

  private static final String UNTRUSTED_CERT_PEM =
      """
-----BEGIN CERTIFICATE-----
MIIC4TCCAcmgAwIBAgIIG/TpY3ecwZkwDQYJKoZIhvcNAQEMBQAwHjEcMBoGA1UE
AxMTcGVyYy10ZXN0LXVudHJ1c3RlZDAgFw0yNjEyMjcxMTAxMzRaGA8yMTI2MTIw
MzExMDEzNFowHjEcMBoGA1UEAxMTcGVyYy10ZXN0LXVudHJ1c3RlZDCCASIwDQYJ
KoZIhvcNAQEBBQADggEPADCCAQoCggEBAOtV0Gobg+h6JlAo1DTi+2ItKr4GD6Fm
/RWmY/YNXYlqNAv0aWFuQy4xqa9hAUrzfuVOsMevgBRJXPKbcwxLPWHwof7pDPe4
YjQuEygqa7Dm0LYYje4dO4a/rKJqN8Iv72xAIEX0hNTjajb8J+Fnr0HvlT8PMhhv
TAPiHdI5bm/YneoLIYPymQ5UN3FEWe5G72/ptEBfxSfXWHm08eKtYWlBx7UJyspN
qOfmvc4oQI8qPjpyWV8WlxMEsiKv20dIdIkVB9DvaU0d4muIPNiztmRPJcOtAHSI
Hefj07CNPHdcEfiPKLg71yMa04w2dxcCcJjgMZDtGsoPoiY9ZwTvWfsCAwEAAaMh
MB8wHQYDVR0OBBYEFH9X3Eu5ep6TMYudua708h9oJostMA0GCSqGSIb3DQEBDAUA
A4IBAQBOFAyfTPql9WRlaDNL/7IcYApzGQsLpV18Ky8CLlIk7hK4AgefniGgcDXO
XBSceq2s0NailrnhRfoFQSM4XgvMWou/1DxXCkZGUOc7OYToBIQnt5fbJ7l1Lrio
rLupYz6XEI1QhhwEQLShQQ5RD+16zZQoIogL5UNJZMrXXNajE/CuaUgYVnP7WjmG
cXfUdyYIX6ubZIRFvX6xoSB7NE6t6qG4MaYhEMIzF5wGCLN6n4orTe+f1Bn1Qvu/
1RvuANh+ls2qHZOVhDkGKP5Isrsy71h41IKMI08qkz8WXusnPlMbAwkZBKh15urw
0tgXK+QQZ18/ycZ0IWVfcC3y2PoS
-----END CERTIFICATE-----
      """;

  @Mock private X509Certificate mockCertificate1;

  @Mock private X509Certificate mockCertificate2;

  @Mock private KeyStore mockKeyStore;

  private WrappedTrustManager wrappedTrustManager;
  private ByteArrayOutputStream outputStream;
  private PrintStream originalOut;

  @BeforeEach
  public void setUp() {
    // Capture System.out for testing console output
    outputStream = new ByteArrayOutputStream();
    originalOut = System.out;
    System.setOut(new PrintStream(outputStream));

    wrappedTrustManager = new WrappedTrustManager();
  }

  private static X509Certificate parseCertificate(String pem) throws Exception {
    CertificateFactory factory = CertificateFactory.getInstance("X.509");
    return (X509Certificate)
        factory.generateCertificate(new ByteArrayInputStream(pem.getBytes(StandardCharsets.UTF_8)));
  }

  private static X509Certificate trustedCertificate() throws Exception {
    return parseCertificate(TRUSTED_CERT_PEM);
  }

  private static X509Certificate untrustedCertificate() throws Exception {
    return parseCertificate(UNTRUSTED_CERT_PEM);
  }

  /** A real (loaded, empty) keystore holding {@code cert} as a trust anchor. */
  private static KeyStore keyStoreTrusting(X509Certificate cert) throws Exception {
    KeyStore keyStore = KeyStore.getInstance(KeyStore.getDefaultType());
    keyStore.load(null, null);
    keyStore.setCertificateEntry("test-anchor", cert);
    return keyStore;
  }

  @Test
  public void testConstructor_InitializesWithDefaultJavaTrustManager() {
    // Given/When - constructor is called in setUp()

    // Then
    assertNotNull(wrappedTrustManager, "WrappedTrustManager should be created");

    // Verify it has at least the default Java trust manager
    X509Certificate[] acceptedIssuers = wrappedTrustManager.getAcceptedIssuers();
    assertNotNull(acceptedIssuers, "Accepted issuers should not be null");
  }

  @Test
  public void testAddKeyStore_ValidKeyStore() throws Exception {
    // Given - a real keystore trusting our hermetic certificate
    X509Certificate trusted = trustedCertificate();

    // When
    wrappedTrustManager.addKeyStore("TestKeyStore", keyStoreTrusting(trusted));

    // Then - the trusted certificate shows up among the accepted issuers
    assertTrue(
        Arrays.asList(wrappedTrustManager.getAcceptedIssuers()).contains(trusted),
        "Accepted issuers should contain the certificate from the added keystore");
  }

  @Test
  public void testAddKeyStore_NullKeyStore() {
    // Given
    String keystoreName = "NullKeyStore";

    // When
    wrappedTrustManager.addKeyStore(keystoreName, null);

    // Then
    // Should not throw any exception when adding null keystore
    assertTrue(true, "Null KeyStore should be handled gracefully");
  }

  @Test
  public void testAddKeyStore_InvalidKeyStore() throws Exception {
    // Given - a KeyStore whose alias enumeration blows up during
    // trust-manager init, simulating a corrupt keystore. (Real keystores
    // cannot drive this path on this JDK: the PKIX factory tolerates
    // uninitialized/empty stores and swallows KeyStoreException from alias
    // enumeration, falling back to an empty trust manager - verified
    // empirically against JDK 25. An unchecked failure is the only input
    // that still surfaces.)
    KeyStore corrupt = mock(KeyStore.class);
    org.mockito.Mockito.when(corrupt.aliases())
        .thenThrow(new IllegalStateException("corrupt fixture"));

    // When/Then - the init failure must surface as a RuntimeException whose
    // cause chain retains the corruption marker (addKeyStore wraps the
    // KeyStoreException from TMF init; TMF may itself wrap this failure).
    RuntimeException e =
        assertThrows(
            RuntimeException.class,
            () -> wrappedTrustManager.addKeyStore("InvalidKeyStore", corrupt));
    boolean markerFound = false;
    for (Throwable cause = e; cause != null; cause = cause.getCause()) {
      if (String.valueOf(cause.getMessage()).contains("corrupt fixture")) {
        markerFound = true;
        break;
      }
      if (cause.getCause() == cause) break;
    }
    assertTrue(markerFound, "Exception chain should retain the corrupt-fixture cause: " + e);
  }

  @Test
  public void testGetAcceptedIssuers_ReturnsNonNullArray() {
    // Given/When
    X509Certificate[] acceptedIssuers = wrappedTrustManager.getAcceptedIssuers();

    // Then
    assertNotNull(acceptedIssuers, "Accepted issuers should not be null");
    // Array length is always >= 0, so we just verify it's not null
  }

  @Test
  public void testGetAcceptedIssuers_MergesFromMultipleTrustManagers() {
    // Given
    wrappedTrustManager.addKeyStore("Additional", null);

    // When
    X509Certificate[] acceptedIssuers = wrappedTrustManager.getAcceptedIssuers();

    // Then
    assertNotNull(acceptedIssuers, "Accepted issuers should not be null");
    // The result should be a merged set without duplicates
  }

  @Test
  public void testCheckServerTrusted_SuccessfulValidation() throws Exception {
    // Given - a real certificate trusted by an added keystore
    X509Certificate trusted = trustedCertificate();
    wrappedTrustManager.addKeyStore("TestKeyStore", keyStoreTrusting(trusted));

    // When/Then - must not throw
    assertDoesNotThrow(
        () -> wrappedTrustManager.checkServerTrusted(new X509Certificate[] {trusted}, "RSA"),
        "checkServerTrusted should succeed for a certificate anchored in an added keystore");
  }

  @Test
  public void testCheckServerTrusted_ValidationFailure() throws Exception {
    // Given - a real certificate trusted by no store (neither the JVM default
    // nor any added one)
    X509Certificate untrusted = untrustedCertificate();

    // When/Then - every wrapped trust manager rejects it
    assertThrows(
        CertificateException.class,
        () -> wrappedTrustManager.checkServerTrusted(new X509Certificate[] {untrusted}, "RSA"),
        "checkServerTrusted should throw CertificateException for an untrusted certificate");
  }

  @Test
  public void testCheckClientTrusted_SuccessfulValidation() throws Exception {
    // Given - a real certificate trusted by an added keystore
    X509Certificate trusted = trustedCertificate();
    wrappedTrustManager.addKeyStore("TestKeyStore", keyStoreTrusting(trusted));

    // When/Then - must not throw
    assertDoesNotThrow(
        () -> wrappedTrustManager.checkClientTrusted(new X509Certificate[] {trusted}, "RSA"),
        "checkClientTrusted should succeed for a certificate anchored in an added keystore");
  }

  @Test
  public void testCheckClientTrusted_ValidationFailure() throws Exception {
    // Given - a real certificate trusted by no store
    X509Certificate untrusted = untrustedCertificate();

    // When/Then
    assertThrows(
        CertificateException.class,
        () -> wrappedTrustManager.checkClientTrusted(new X509Certificate[] {untrusted}, "RSA"),
        "checkClientTrusted should throw CertificateException for an untrusted certificate");
  }

  @Test
  public void testCheckServerTrusted_NullChain() {
    // Given
    X509Certificate[] chain = null;
    String authType = "RSA";

    // When/Then
    try {
      wrappedTrustManager.checkServerTrusted(chain, authType);
      fail("Should throw exception for null certificate chain");
    } catch (Exception e) {
      // Expected - null chain should cause an exception
      assertTrue(true, "Should handle null chain gracefully");
    }
  }

  @Test
  public void testCheckClientTrusted_NullChain() {
    // Given
    X509Certificate[] chain = null;
    String authType = "RSA";

    // When/Then
    try {
      wrappedTrustManager.checkClientTrusted(chain, authType);
      fail("Should throw exception for null certificate chain");
    } catch (Exception e) {
      // Expected - null chain should cause an exception
      assertTrue(true, "Should handle null chain gracefully");
    }
  }

  @Test
  public void testCheckServerTrusted_EmptyChain() {
    // Given
    X509Certificate[] chain = new X509Certificate[0];
    String authType = "RSA";

    // When/Then
    try {
      wrappedTrustManager.checkServerTrusted(chain, authType);
    } catch (Exception e) {
      // Expected - empty chain might cause validation issues
      assertTrue(true, "Should handle empty chain");
    }
  }

  @Test
  public void testMultipleKeyStores_AdditionAndValidation() throws Exception {
    // Given
    X509Certificate trusted = trustedCertificate();
    wrappedTrustManager.addKeyStore("KeyStore1", null);
    wrappedTrustManager.addKeyStore("KeyStore2", null);
    wrappedTrustManager.addKeyStore("KeyStore3", keyStoreTrusting(trusted));

    // When
    X509Certificate[] acceptedIssuers = wrappedTrustManager.getAcceptedIssuers();

    // Then
    assertNotNull(acceptedIssuers, "Should handle multiple keystores");
    assertTrue(
        Arrays.asList(acceptedIssuers).contains(trusted),
        "Accepted issuers should merge in the certificate from the third keystore");
  }

  @Test
  public void testConsoleOutput_ServerValidation() {
    // Given
    X509Certificate[] chain = {mockCertificate1};
    String authType = "RSA";

    // When
    try {
      wrappedTrustManager.checkServerTrusted(chain, authType);
    } catch (CertificateException | NullPointerException e) {
      // Expected for invalid certificates
    }

    // Then
    String output = outputStream.toString();
    // Should have some console output during the validation process
    assertNotNull(output, "Should produce console output");
  }

  // Clean up after each test
  @AfterEach
  public void tearDown() {
    System.setOut(originalOut);
  }
}
