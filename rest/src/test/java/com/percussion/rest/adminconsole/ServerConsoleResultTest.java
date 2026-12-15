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

package com.percussion.rest.adminconsole;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Success contract for console-engine result codes (#8195 BLOCK 2). The engine returns {@code
 * ServerErrorCodes.RCONSOLE_*} confirmation codes (and the generic {@code "0"}) for successfully
 * executed commands; failures throw or surface engine error codes. Equating success with {@code
 * "0"} rendered successful flush/restart/search commands as errors in the Server Console panel.
 */
@Tag("UnitTest")
class ServerConsoleResultTest {

  @Test
  void zeroIsSuccess() {
    assertTrue(new ServerConsoleResult("show version", "0", "Version 8.2.0").isSuccess());
  }

  @Test
  void rconsoleConfirmationCodesAreSuccess() {
    // RCONSOLE_CACHE_FLUSHED, RCONSOLE_SUCCESS, RCONSOLE_FOLDERCACHE_FLUSHED,
    // RCONSOLE_APP_RESTARTED, RAW_DUMP (search queue pause/resume output).
    for (String code : new String[] {"1532", "1545", "1554", "1515", "1002"}) {
      assertTrue(
          new ServerConsoleResult("cmd", code, "ok").isSuccess(), "code " + code + " is success");
      assertTrue(ServerConsoleResult.isSuccessCode(code), "static code " + code + " is success");
    }
  }

  @Test
  void ftsDisabledAndPartialIndexCodesAreSuccess() {
    // Residual nit (#8244): 1549 (RCONSOLE_FTS_DISABLED — FTS not enabled) and
    // 1551 (RCONSOLE_ITEMS_INDEXED_INVALID_CTYPES — queued with invalid ctype
    // warnings) stay success-classified. Both are emitted on non-exception
    // engine paths with explanatory text — failure modes throw instead
    // (PSConsoleCommandException / PSIllegalArgumentException) or surface
    // engine error codes absent from SUCCESS_CODES (e.g. 1541). The
    // resultText carries the nuance; success only means "command executed".
    for (String code : new String[] {"1548", "1549", "1550", "1551"}) {
      assertTrue(
          new ServerConsoleResult("cmd", code, "informational").isSuccess(),
          "code " + code + " is success");
      assertTrue(ServerConsoleResult.isSuccessCode(code), "static code " + code + " is success");
    }
  }

  @Test
  void engineFailureCodesAreNotSuccess() {
    // RCONSOLE_UNABLE_TO_EXECUTE_CACHE_COMMAND and arbitrary engine error codes.
    for (String code : new String[] {"1541", "9999", "-1"}) {
      assertFalse(
          new ServerConsoleResult("cmd", code, "failed").isSuccess(),
          "code " + code + " is not success");
      assertFalse(ServerConsoleResult.isSuccessCode(code), "static code " + code + " is not success");
    }
  }

  @Test
  void blankAndNonNumericCodesAreNotSuccess() {
    assertFalse(ServerConsoleResult.isSuccessCode(null));
    assertFalse(ServerConsoleResult.isSuccessCode(""));
    assertFalse(ServerConsoleResult.isSuccessCode("  "));
    assertFalse(ServerConsoleResult.isSuccessCode("ok"));
  }

  @Test
  void setterRecomputesSuccess() {
    ServerConsoleResult result = new ServerConsoleResult("cmd", "0", "ok");
    assertTrue(result.isSuccess());
    result.setResultCode("1532");
    assertTrue(result.isSuccess());
    result.setResultCode("1541");
    assertFalse(result.isSuccess());
  }
}
