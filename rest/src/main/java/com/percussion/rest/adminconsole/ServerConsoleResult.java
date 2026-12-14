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

/**
 * Structured result of one Rhythmyx server console command (React Server Console panel, #8175).
 * Mirrors the {@code PSXConsoleCommandResults} document shape ({@code command}, {@code
 * resultCode}, {@code resultText}) produced by {@link com.percussion.server.IPSConsoleCommand}.
 */
@XmlRootElement(name = "ServerConsoleResult")
@JsonInclude(JsonInclude.Include.NON_NULL)
@Schema(description = "Structured server console command result")
public class ServerConsoleResult {

  private String command;
  private String resultCode;
  private String resultText;
  private boolean success;

  public ServerConsoleResult() {}

  public ServerConsoleResult(String command, String resultCode, String resultText) {
    this.command = command;
    this.resultCode = resultCode;
    this.resultText = resultText;
    this.success = "0".equals(resultCode);
  }

  @Schema(description = "Echo of the executed command line")
  public String getCommand() {
    return command;
  }

  public void setCommand(String command) {
    this.command = command;
  }

  @Schema(description = "Numeric result code from the console command engine (\"0\" is success)")
  public String getResultCode() {
    return resultCode;
  }

  public void setResultCode(String resultCode) {
    this.resultCode = resultCode;
    this.success = "0".equals(resultCode);
  }

  @Schema(description = "Human-readable result / output text")
  public String getResultText() {
    return resultText;
  }

  public void setResultText(String resultText) {
    this.resultText = resultText;
  }

  @Schema(description = "True when resultCode is \"0\"")
  public boolean isSuccess() {
    return success;
  }

  public void setSuccess(boolean success) {
    this.success = success;
  }
}
