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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.utils.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.percussion.security.PSEncryptionException;
import com.percussion.security.PSEncryptor;
import java.io.File;
import java.io.IOException;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Test class for PSEncryptor. */
public class PSEncryptorTests {

  @TempDir public Path temporaryFolder;
  private String rxdeploydir;
  private String secureDirPath;

  @BeforeEach
  public void setup() throws IOException {
    rxdeploydir = System.getProperty("rxdeploydir");
    System.setProperty("rxdeploydir", temporaryFolder.toAbsolutePath().toString());
    Path secureDir = temporaryFolder.resolve("rxconfig").resolve("secure");
    Files.createDirectories(secureDir);
    // PSEncryptor appends the key file name directly to the supplied location.
    secureDirPath = secureDir.toAbsolutePath().toString() + File.separator;
    resetEncryptorSingleton();
  }

  @AfterEach
  public void teardown() {
    resetEncryptorSingleton();
    // Restore the deploy dir property if it was set prior to test
    if (rxdeploydir != null) {
      System.setProperty("rxdeploydir", rxdeploydir);
    } else {
      System.clearProperty("rxdeploydir");
    }
  }

  /**
   * PSEncryptor keeps a process-wide singleton keyed to the first key location it was constructed
   * with. Reset it between tests so each test uses its own temporary secure directory instead of a
   * key location leaked from another test in the same JVM.
   */
  private static void resetEncryptorSingleton() {
    try {
      Field instance = PSEncryptor.class.getDeclaredField("instance");
      instance.setAccessible(true);
      instance.set(null, null);
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException("Unable to reset PSEncryptor singleton for test isolation", e);
    }
  }

  public PSEncryptorTests() {}

  @Test
  public void testKeyStorage() throws PSEncryptionException {
    String encrypted = PSEncryptor.encryptString(secureDirPath, "Gnomes rule!!!");
    assertNotNull(encrypted);
    assertNotEquals("Gnomes rule!!!", encrypted);
    assertEquals("Gnomes rule!!!", PSEncryptor.decryptString(secureDirPath, encrypted));
  }

  @Test
  public void testgetUIDandPassword() {
    assertEquals(PSEncryptor.getUID("uid:password"), ("uid"));
    assertEquals(PSEncryptor.getPassword("uid:password"), ("password"));

    assertEquals(PSEncryptor.getUID("uid:pass::ord"), ("uid"));
    assertEquals(PSEncryptor.getPassword("uid:pass::ord"), ("pass::ord"));
  }

  @Test
  public void testCredentials() throws PSEncryptionException {
    String enc =
        PSEncryptor.getInstance("AES", secureDirPath).encryptCredentials("user1", "user1$:Pass");

    assertNotNull(enc);
    assertNotEquals("user1:user1$:Pass", enc);

    enc = PSEncryptor.getInstance("AES", secureDirPath).decryptCredentials(enc, "user1$:Pass");

    assertNotNull(enc);
    assertEquals("user1:user1$:Pass", enc);
  }

  @Test
  public void testClientStyleOfGetInstance() throws PSEncryptionException {
    // Simulate a client using an explicit user-home style secure directory (hermetic temp home).
    Path fakeHome = temporaryFolder.resolve("home");
    String clientSecureDir =
        fakeHome.resolve(".perc-secure").toAbsolutePath().toString() + File.separator;
    resetEncryptorSingleton();

    String pw = PSEncryptor.encryptString(clientSecureDir, "Cocaine is a hell of a drug.");
    assertNotEquals(pw, "Cocaine is a hell of a drug.");
    String dpw = PSEncryptor.decryptString(clientSecureDir, pw);
    assertEquals("Cocaine is a hell of a drug.", dpw);
  }
}
