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
package com.percussion.distribution.install;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/**
 * Issue #7623: {@code install.xml} {@code secrets.heuristic} cluster is an adjudicated false
 * positive. Every password-named default in the installer Ant script is an empty placeholder
 * ({@code value=""}) populated at install time from operator input, and the remaining hits are
 * Ant target wiring names ({@code updateConfigXMLForPasswordFilter}) that carry no credential
 * material at all.
 *
 * <p>This guard pins the adjudication two ways: it fails if a non-empty password default is ever
 * committed to {@code install.xml}, and it fails if a password-named sink loses its inline
 * {@code mkd-code-review[secrets.heuristic]} suppression marker.
 */
@Tag("UnitTest")
class InstallXmlEmptyPasswordDefaultsGuardTest {

  private static final Path INSTALL_XML =
      Path.of(
          "src",
          "main",
          "resources",
          "distribution",
          "rxconfig",
          "Installer",
          "install.xml");

  /** Lines that name a password-adjacent Ant property, entry, or wiring target. */
  private static final Pattern PASSWORD_SINK =
      Pattern.compile("(?i)^(?=.*password)(?=.*(value=|target=|name=)).*");

  private static final Pattern VALUE_ATTR = Pattern.compile("value=\"([^\"]*)\"");

  private static final String SUPPRESSION_MARK = "mkd-code-review[secrets.heuristic]";

  @Test
  @DisplayName("install.xml password-named defaults must stay empty placeholders (#7623)")
  void passwordNamedDefaultsCarryEmptyValues() throws IOException {
    List<String> lines = readLines();
    List<String> violations = new ArrayList<>();
    for (int i = 0; i < lines.size(); i++) {
      String line = lines.get(i);
      if (!line.contains("Password") && !line.contains("password")) {
        continue;
      }
      Matcher m = VALUE_ATTR.matcher(line);
      while (m.find()) {
        if (!m.group(1).isEmpty()) {
          violations.add("line " + (i + 1) + " carries a non-empty password default: " + line.trim());
        }
      }
    }
    assertTrue(
        violations.isEmpty(),
        () ->
            "install.xml must never commit a real password default (empty installer"
                + " placeholders only). Offenders:\n" + String.join("\n", violations));
  }

  @Test
  @DisplayName("every install.xml password sink keeps its heuristic suppression marker (#7623)")
  void eachPasswordSinkHasSuppressionMarker() throws IOException {
    List<String> lines = readLines();
    List<String> sinks = new ArrayList<>();
    List<String> unmarked = new ArrayList<>();
    for (int i = 0; i < lines.size(); i++) {
      if (!PASSWORD_SINK.matcher(lines.get(i)).matches()) {
        continue;
      }
      sinks.add("line " + (i + 1));
      boolean marked = false;
      for (int j = Math.max(0, i - 3); j < i; j++) {
        if (lines.get(j).contains(SUPPRESSION_MARK) && lines.get(j).contains("#7623")) {
          marked = true;
          break;
        }
      }
      if (!marked) {
        unmarked.add("line " + (i + 1) + ": " + lines.get(i).trim());
      }
    }
    assertTrue(
        !sinks.isEmpty(), "expected password-named sinks in install.xml, found none");
    assertTrue(
        unmarked.isEmpty(),
        () ->
            "password-named sinks missing an inline // mkd-code-review[secrets.heuristic]"
                + " marker citing #7623:\n" + String.join("\n", unmarked));
  }

  @Test
  @DisplayName("install.xml carries the full #7623 suppression set (#7623)")
  void suppressionMarkerCountMatchesSinkCount() throws IOException {
    List<String> lines = readLines();
    long sinks = lines.stream().filter(l -> PASSWORD_SINK.matcher(l).matches()).count();
    long marks =
        lines.stream()
            .filter(l -> l.contains(SUPPRESSION_MARK) && l.contains("#7623"))
            .count();
    assertEquals(
        sinks,
        marks,
        () ->
            "one #7623 suppression marker per password sink: sinks=" + sinks + " marks=" + marks);
  }

  private static List<String> readLines() throws IOException {
    assertTrue(
        Files.isRegularFile(INSTALL_XML),
        () -> "missing install.xml: " + INSTALL_XML.toAbsolutePath().normalize());
    String text = Files.readString(INSTALL_XML, StandardCharsets.UTF_8);
    return List.of(text.split("\\R"));
  }
}
