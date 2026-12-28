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
package com.percussion.share.test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.share.test.xml.PSXhtmlValidator;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/**
 * Behavioral tests for {@link PSXhtmlValidator} (restored #9326 from a disabled placeholder):
 * validating-XHTML parse acceptance/rejection and collected error reporting against the shared
 * valid/invalid fixtures and offline DTD entity resolver.
 */
class PSXhtmlValidatorTest {

  private static InputStream fixture(String name) {
    InputStream in = PSXhtmlValidatorTest.class.getResourceAsStream("/com/percussion/share/test/" + name);
    assertNotNull(in, "missing test fixture: " + name);
    return in;
  }

  @Test
  void validXhtmlFixturePassesWithNoErrors() throws Exception {
    var validator = new PSXhtmlValidator();
    try (InputStream in = fixture("test-xhtml-valid.html")) {
      assertTrue(validator.isValid(in));
    }
    assertTrue(validator.getErrors().isEmpty());
  }

  @Test
  void invalidXhtmlFixtureFailsAndReportsErrors() throws Exception {
    var validator = new PSXhtmlValidator();
    try (InputStream in = fixture("test-xhtml-invalid.html")) {
      assertFalse(validator.isValid(in));
    }
    assertFalse(validator.getErrors().isEmpty());
  }

  @Test
  void malformedXmlFailsAndReportsErrors() throws Exception {
    var validator = new PSXhtmlValidator();
    byte[] malformed = "<html><body><div></body></html>".getBytes(StandardCharsets.UTF_8);

    assertFalse(validator.isValid(new ByteArrayInputStream(malformed)));
    assertFalse(validator.getErrors().isEmpty());
  }

  @Test
  void nullInputStreamIsRejected() throws Exception {
    var validator = new PSXhtmlValidator();

    assertThrows(NullPointerException.class, () -> validator.isValid(null));
  }

  @Test
  void errorsCollectionIsUnmodifiable() throws Exception {
    var validator = new PSXhtmlValidator();
    try (InputStream in = fixture("test-xhtml-invalid.html")) {
      assertFalse(validator.isValid(in));
    }

    assertThrows(
        UnsupportedOperationException.class,
        () -> validator.getErrors().clear());
  }
}
