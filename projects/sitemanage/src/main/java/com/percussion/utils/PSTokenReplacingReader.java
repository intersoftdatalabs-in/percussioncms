// REFACTORED: CP-JAVA11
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
package com.percussion.utils;

import java.io.IOException;
import java.io.PushbackReader;
import java.io.Reader;
import java.nio.CharBuffer;
import org.apache.commons.text.StringEscapeUtils;

/**
 * Reader that replaces tokens in the input stream with values resolved by a token resolver.
 * Supports both normal and XML-encoded tokens.
 *
 * <p>Sunny Sal says: "Token replacement is like Bollywood remixes—same tune, new flavor!"
 */
public class PSTokenReplacingReader extends Reader {

  protected final PushbackReader pushbackReader;
  protected final IPSTokenResolver tokenResolver;
  protected final StringBuilder tokenNameBuffer = new StringBuilder();
  protected String tokenValue = null;
  protected int tokenValueIndex = 0;

  public PSTokenReplacingReader(Reader source, IPSTokenResolver resolver) {
    // Buffer must hold the longest literal prefix pushed back when a '$' turns out
    // not to start a token: "$XML" plus the following character (4 chars). The
    // previous size of 2 overflowed with a "Pushback buffer overflow" IOException
    // on inputs such as "$XMLx".
    this.pushbackReader = new PushbackReader(source, 8);
    this.tokenResolver = resolver;
  }

  @Override
  public int read(CharBuffer target) {
    throw new UnsupportedOperationException("Operation Not Supported");
  }

  /**
   * Sentinel returned by {@link #readSingle()} when a token resolved to an empty string and was
   * consumed without producing a character. {@link #read()} loops on it iteratively so a long run
   * of empty tokens cannot overflow the stack through recursion.
   */
  private static final int EMPTY_TOKEN_CONSUMED = -2;

  @Override
  public int read() throws IOException {
    int result;
    do {
      result = readSingle();
    } while (result == EMPTY_TOKEN_CONSUMED);
    return result;
  }

  private int readSingle() throws IOException {
    if (tokenValue != null) {
      if (tokenValueIndex < tokenValue.length()) {
        return tokenValue.charAt(tokenValueIndex++);
      }
      if (tokenValueIndex == tokenValue.length()) {
        tokenValue = null;
        tokenValueIndex = 0;
      }
    }

    int data = pushbackReader.read();
    if (data != '$') {
      return data;
    }

    boolean isXmlEncode = false;

    data = pushbackReader.read();
    if (data == -1) {
      // Trailing '$' at EOF: emit it literally; the next read returns -1.
      return '$';
    }
    if (data != '{') {
      if (data != 'X') {
        pushbackReader.unread(data);
        return '$';
      }

      data = pushbackReader.read();
      if (data == -1) {
        pushbackReader.unread('X');
        return '$';
      }
      if (data != 'M') {
        pushbackReader.unread(data);
        pushbackReader.unread('X');
        return '$';
      }

      data = pushbackReader.read();
      if (data == -1) {
        pushbackReader.unread('M');
        pushbackReader.unread('X');
        return '$';
      }
      if (data != 'L') {
        pushbackReader.unread(data);
        pushbackReader.unread('M');
        pushbackReader.unread('X');
        return '$';
      }

      data = pushbackReader.read();
      if (data == -1) {
        pushbackReader.unread('L');
        pushbackReader.unread('M');
        pushbackReader.unread('X');
        return '$';
      }
      if (data != '{') {
        pushbackReader.unread(data);
        pushbackReader.unread('L');
        pushbackReader.unread('M');
        pushbackReader.unread('X');
        return '$';
      } else {
        isXmlEncode = true;
      }
    }
    tokenNameBuffer.setLength(0);

    data = pushbackReader.read();
    while (data != '}') {
      if (data == -1) {
        // Unterminated token at EOF: re-emit the literal source text instead of
        // looping forever appending the EOF marker as a character.
        tokenValue = (isXmlEncode ? "$XML{" : "${") + tokenNameBuffer;
        tokenValueIndex = 0;
        return tokenValue.charAt(tokenValueIndex++);
      }
      tokenNameBuffer.append((char) data);
      data = pushbackReader.read();
    }

    var resolved = tokenResolver.resolveToken(tokenNameBuffer.toString());
    tokenValue = isXmlEncode ? StringEscapeUtils.escapeXml10(resolved) : resolved;

    if (tokenValue == null) {
      tokenValue = "${" + tokenNameBuffer + "}";
    }
    if (tokenValue.isEmpty()) {
      // An empty replacement contributes no characters; signal the caller to
      // move on to the next input character instead of indexing into the
      // empty string. The caller loops iteratively (see EMPTY_TOKEN_CONSUMED).
      tokenValue = null;
      tokenValueIndex = 0;
      return EMPTY_TOKEN_CONSUMED;
    }
    return tokenValue.charAt(tokenValueIndex++);
  }

  @Override
  public int read(char[] cbuf) throws IOException {
    return read(cbuf, 0, cbuf.length);
  }

  @Override
  public int read(char[] cbuf, int off, int len) throws IOException {
    int charsRead = 0;
    for (int i = 0; i < len; i++) {
      int nextChar = read();
      if (nextChar == -1) {
        if (charsRead == 0) {
          charsRead = -1;
        }
        break;
      }
      charsRead = i + 1;
      cbuf[off + i] = (char) nextChar;
    }
    return charsRead;
  }

  @Override
  public void close() throws IOException {
    pushbackReader.close();
  }

  @Override
  public long skip(long n) {
    throw new UnsupportedOperationException("Operation Not Supported");
  }

  @Override
  public boolean ready() throws IOException {
    return pushbackReader.ready();
  }

  @Override
  public boolean markSupported() {
    return false;
  }

  @Override
  public void mark(int readAheadLimit) {
    throw new UnsupportedOperationException("Operation Not Supported");
  }

  @Override
  public void reset() {
    throw new UnsupportedOperationException("Operation Not Supported");
  }
}
