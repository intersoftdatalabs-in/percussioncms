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

package com.percussion.services.pipeline.notify;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * SMTP host:port parsing (#8550 Codex round 2): IPv6 literals must survive parsing instead of
 * having their final segment mistaken for a port.
 */
@DisplayName("Pipeline SMTP mail sender host parsing")
class PSPipelineSmtpMailSenderTest {

  @Test
  @DisplayName("hostname / ipv4 with and without port")
  void parse_hostAndPort() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test", 25),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test", 587),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:587"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("127.0.0.1", 2525),
        PSPipelineSmtpMailSender.parseHostPort("127.0.0.1:2525"));
  }

  @Test
  @DisplayName("unbracketed IPv6 literal kept whole with default port")
  void parse_unbracketedIpv6() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("::1"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("fd00::25", 25),
        PSPipelineSmtpMailSender.parseHostPort("fd00::25"));
  }

  @Test
  @DisplayName("bracketed IPv6 unwraps and honors explicit port")
  void parse_bracketedIpv6() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("[::1]"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 2525),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:2525"));
  }

  @Test
  @DisplayName("invalid port suffix stays part of the host")
  void parse_invalidPort() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test:notaport", 25),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:notaport"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test:70000", 25),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:70000"));
  }

  @Test
  @DisplayName("null, blank, and padded server values default to port 25")
  void parse_nullBlankAndTrimmed() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("", 25),
        PSPipelineSmtpMailSender.parseHostPort(null));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("", 25),
        PSPipelineSmtpMailSender.parseHostPort("    "));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test", 587),
        PSPipelineSmtpMailSender.parseHostPort("  smtp.example.test:587  "));
  }

  @Test
  @DisplayName("single-colon port range boundaries and blank-port forms")
  void parse_singleColonBoundaries() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test", 1),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:1"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test", 65535),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:65535"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test:0", 25),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:0"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test:65536", 25),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:65536"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort(":2525", 25),
        PSPipelineSmtpMailSender.parseHostPort(":2525"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("smtp.example.test:", 25),
        PSPipelineSmtpMailSender.parseHostPort("smtp.example.test:"));
  }

  @Test
  @DisplayName("bracketed IPv6 literal without valid port keeps the default port")
  void parse_bracketedIpv6InvalidPortForms() {
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:notaport"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:0"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:65536"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 1),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:1"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 65535),
        PSPipelineSmtpMailSender.parseHostPort("[::1]:65535"));
    assertEquals(
        new PSPipelineSmtpMailSender.HostPort("::1", 25),
        PSPipelineSmtpMailSender.parseHostPort("[::1]trailing"));
  }
}
