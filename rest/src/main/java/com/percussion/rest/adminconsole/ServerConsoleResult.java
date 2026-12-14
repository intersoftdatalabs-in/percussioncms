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

import com.fasterxml.jackson.annotation.JsonInclude;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.xml.bind.annotation.XmlRootElement;
import java.util.Set;

/**
 * Structured result of one Rhythmyx server console command (React Server Console panel, #8175).
 * Mirrors the {@code PSXConsoleCommandResults} document shape ({@code command}, {@code
 * resultCode}, {@code resultText}) produced by {@link com.percussion.server.IPSConsoleCommand}.
 */
@XmlRootElement(name = "ServerConsoleResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Structured server console command result")
public class ServerConsoleResult {

  /**
   * Result codes the console engine emits for successfully executed commands (#8195). {@code "0"}
   * is the generic success code (literal, e.g. {@code PSConsoleCommandShowStatusSearch}, and
   * synthesized by {@code ServerConsoleAdaptor} for codeless dump/status documents); {@code 1002}
   * is {@code ServerErrorCodes.RAW_DUMP} (search queue pause/resume output); the rest are the
   * {@code RCONSOLE_*} confirmation codes emitted on non-exception paths (e.g. {@code 1532} cache
   * flushed, {@code 1545} generic success, {@code 1554} folder-cache flushed, {@code 1515}
   * application restarted). Failure paths throw ({@code PSConsoleCommandException} /
   * {@code PSIllegalArgumentException}, mapped to HTTP 4xx/5xx) or surface engine error codes
   * (e.g. {@code PSCacheException} codes, {@code 1541} unable-to-execute), which are absent here
   * and therefore report {@code success=false}.
   */
  private static final Set<Integer> SUCCESS_CODES =
      Set.of(
          0, 1002, 1511, 1513, 1514, 1515, 1532, 1533, 1534, 1535, 1536, 1542, 1543, 1545, 1548,
          1549, 1550, 1551, 1554, 1555);

  private String command;
  private String resultCode;
  private String resultText;
  private boolean success;

  public ServerConsoleResult() {}

  public ServerConsoleResult(String command, String resultCode, String resultText) {
    this.command = command;
    this.resultCode = resultCode;
    this.resultText = resultText;
    this.success = isSuccessCode(resultCode);
  }

  /**
   * True when {@code resultCode} is a console-engine success code: {@code "0"} or one of {@link
   * #SUCCESS_CODES}. Unknown, blank-missing (handled by the adaptor's {@code "0"} synthesis), or
   * non-numeric codes report failure so engine error output never renders as success.
   */
  public static boolean isSuccessCode(String resultCode) {
    if (resultCode == null) {
      return false;
    }
    String code = resultCode.trim();
    if (code.isEmpty()) {
      return false;
    }
    try {
      return SUCCESS_CODES.contains(Integer.valueOf(code));
    } catch (NumberFormatException e) {
      return false;
    }
  }

  @Schema(description = "Echo of the executed command line")
  public String getCommand() {
    return command;
  }

  public void setCommand(String command) {
    this.command = command;
  }

  @Schema(
      description =
          "Numeric result code from the console command engine (\"0\" and RCONSOLE_* confirmation codes are success)")
  public String getResultCode() {
    return resultCode;
  }

  public void setResultCode(String resultCode) {
    this.resultCode = resultCode;
    this.success = isSuccessCode(resultCode);
  }

  @Schema(description = "Human-readable result / output text")
  public String getResultText() {
    return resultText;
  }

  public void setResultText(String resultText) {
    this.resultText = resultText;
  }

  @Schema(description = "True when resultCode is a console-engine success code")
  public boolean isSuccess() {
    return success;
  }

  public void setSuccess(boolean success) {
    this.success = success;
  }
}
