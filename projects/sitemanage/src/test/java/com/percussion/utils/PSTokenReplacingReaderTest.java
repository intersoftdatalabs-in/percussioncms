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
package com.percussion.utils;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.io.IOException;
import java.io.StringReader;
import java.nio.CharBuffer;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * Hermetic behavioral tests for {@link PSTokenReplacingReader} (Batch G, #9327). Replaces the
 * migration placeholder that never exercised the reader.
 *
 * <p>Regression coverage for defects fixed alongside these tests: an empty resolved token crashed
 * with {@code StringIndexOutOfBoundsException}, a literal {@code $XML} prefix that was not a token
 * overflowed the 2-char pushback buffer, and a trailing {@code $} or unterminated {@code ${...} at
 * EOF spun / fabricated characters instead of ending the stream.
 */
class PSTokenReplacingReaderTest {

  private static IPSTokenResolver resolver(Map<String, String> tokens) {
    return tokens::get;
  }

  private static String readAll(String input, IPSTokenResolver resolver) throws IOException {
    try (var reader = new PSTokenReplacingReader(new StringReader(input), resolver)) {
      return reader.readAllAsString();
    }
  }

  @Test
  void plainTextPassesThroughUnchanged() throws IOException {
    assertEquals("no tokens here", readAll("no tokens here", resolver(Map.of())));
    assertEquals("", readAll("", resolver(Map.of())));
  }

  @Test
  void dollarTokenIsReplaced() throws IOException {
    var tokens = Map.of("NAME", "World", "EMPTY", "");
    assertEquals("Hello World!", readAll("Hello ${NAME}!", resolver(tokens)));
    assertEquals("WorldWorld", readAll("${NAME}${NAME}", resolver(tokens)));
  }

  @Test
  void xmlEncodedTokenIsReplacedAndEscaped() throws IOException {
    var tokens = Map.of("VAL", "<a & \"b\">");
    assertEquals(
        "&lt;a &amp; &quot;b&quot;&gt;", readAll("$XML{VAL}", resolver(tokens)));
    // The plain form is not escaped.
    assertEquals("<a & \"b\">", readAll("${VAL}", resolver(tokens)));
  }

  @Test
  void unknownTokenIsReEmittedLiterally() throws IOException {
    assertEquals("x${UNKNOWN}y", readAll("x${UNKNOWN}y", resolver(Map.of())));
    assertEquals("${}", readAll("${}", resolver(Map.of())));
  }

  @Test
  void emptyResolvedTokenIsSkipped() throws IOException {
    var tokens = new HashMap<>(Map.of("EMPTY", ""));
    assertEquals("ab", readAll("a${EMPTY}b", resolver(tokens)));
    assertEquals("ab", readAll("a$XML{EMPTY}b", resolver(tokens)));
    assertEquals("", readAll("${EMPTY}", resolver(tokens)));
  }

  @Test
  void manyConsecutiveEmptyTokensDoNotOverflowStack() throws IOException {
    // Regression (Codex review, #9327): empty replacements must be skipped
    // iteratively, not recursively.
    var tokens = Map.of("EMPTY", "");
    var input = "${EMPTY}".repeat(10_000) + "tail";
    assertEquals("tail", readAll(input, resolver(tokens)));
    assertEquals(
        "tail", readAll("$XML{EMPTY}".repeat(1_000) + "tail", resolver(tokens)));
  }

  @Test
  void loneDollarAndNonTokenDollarSequencesAreLiteral() throws IOException {
    var tokens = Map.of("NAME", "World");
    assertEquals("cost is $5", readAll("cost is $5", resolver(tokens)));
    assertEquals("$Write", readAll("$Write", resolver(tokens)));
    assertEquals("$XM", readAll("$XM", resolver(tokens)));
    // "$XML" not followed by '{' is literal text, not a token start, while a
    // following "$XML{NAME}" in the same input is still a real token.
    assertEquals("$XMLx and World", readAll("$XMLx and $XML{NAME}", resolver(tokens)));
    assertEquals("$$", readAll("$$", resolver(tokens)));
  }

  @Test
  void trailingDollarAtEofEndsCleanly() throws IOException {
    assertEquals("pay$", readAll("pay$", resolver(Map.of())));
    assertEquals("$", readAll("$", resolver(Map.of())));
  }

  @Test
  void unterminatedTokenAtEofIsReEmittedLiterally() throws IOException {
    assertEquals("a${UNCLOSED", readAll("a${UNCLOSED", resolver(Map.of())));
    assertEquals("${", readAll("${", resolver(Map.of())));
  }

  @Test
  void bulkReadHonoursOffsetAndLengthAcrossTokens() throws IOException {
    var tokens = Map.of("NAME", "World");
    try (var reader = new PSTokenReplacingReader(new StringReader("x${NAME}y"), resolver(tokens))) {
      var buf = new char[4];
      var sb = new StringBuilder();
      int n;
      while ((n = reader.read(buf, 0, buf.length)) != -1) {
        sb.append(buf, 0, n);
      }
      assertEquals("xWorldy", sb.toString());

      // Single-char reads yield the same expansion.
      try (var single =
          new PSTokenReplacingReader(new StringReader("x${NAME}y"), resolver(tokens))) {
        var one = new StringBuilder();
        int c;
        while ((c = single.read()) != -1) {
          one.append((char) c);
        }
        assertEquals("xWorldy", one.toString());
        assertEquals(-1, single.read());
      }
    }
  }

  @Test
  void unsupportedOperationsHaveDeclaredContract() throws IOException {
    try (var reader =
        new PSTokenReplacingReader(new StringReader("data"), resolver(Map.of()))) {
      assertFalse(reader.markSupported());
      assertThrows(UnsupportedOperationException.class, () -> reader.read(CharBuffer.allocate(1)));
      assertThrows(UnsupportedOperationException.class, () -> reader.skip(1));
      assertThrows(UnsupportedOperationException.class, () -> reader.mark(1));
      assertThrows(UnsupportedOperationException.class, reader::reset);
    }
  }
}
