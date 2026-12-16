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
package com.percussion.services.assembly;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.apache.velocity.VelocityContext;
import org.apache.velocity.app.VelocityEngine;
import org.junit.jupiter.api.Test;

/** Regression guards for publish-time Velocity null evaluation (#8332). */
class SysAssemblyNullRelresultsGuardTest {

  private static final Pattern UNGUARDED_SLOT_SIZE =
      Pattern.compile(
          "#if\\((?:\\$sys\\.currentslot\\.slot\\s*&&\\s*)?\\$sys\\.currentslot\\.relresults\\.size\\(\\)");
  private static final Pattern UNGUARDED_CHILD_SIZE =
      Pattern.compile("#if\\(\\$childresults\\.size\\(\\)");

  @Test
  void sysAssemblySlotMacrosGuardNullRelresultsBeforeSizeComparison() throws Exception {
    String vm = readNormalized(systemFile(Path.of("cms", "content", "applications",
        "sys_resources", "ApplicationFiles", "vm", "sys_assembly.vm")));

    assertFalse(
        UNGUARDED_SLOT_SIZE.matcher(vm).find(),
        "slot macros must guard $sys.currentslot.relresults before calling size()");
    assertFalse(
        UNGUARDED_CHILD_SIZE.matcher(vm).find(),
        "children macro must guard $childresults before calling size()");
    assertTrue(
        vm.contains("#if($sys.currentslot.relresults && $sys.currentslot.relresults.size() > 0)"),
        "slot macros must null-check relresults");
    assertTrue(
        vm.contains("#if($childresults && $childresults.size() > 0)"),
        "children macro must null-check childresults");
  }

  @Test
  void sysAssemblySlotMacroEvaluatesWithNullRelresultsWithoutThrowing() throws Exception {
    String vm =
        readNormalized(
            systemFile(
                Path.of(
                    "cms",
                    "content",
                    "applications",
                    "sys_resources",
                    "ApplicationFiles",
                    "vm",
                    "sys_assembly.vm")));
    String template = vm + "\n#slot(\"rffTestSlot\" \"\" \"\" \"\" \"\" \"\")##";

    VelocityEngine engine = new VelocityEngine();
    engine.setProperty("runtime.strict_mode.enable", true);
    engine.init();
    Map<String, Object> sys = new HashMap<>();
    Map<String, Object> currentSlot = new HashMap<>();
    sys.put("currentslot", currentSlot);
    sys.put("part", new HashMap<String, Object>());
    sys.put("asm", new FakeAsm());
    sys.put("assemblyItem", new Object());
    sys.put("params", new HashMap<String, Object>());
    sys.put("activeAssembly", false);
    Map<String, Object> rx = new HashMap<>();
    rx.put("asmhelper", new FakeAsmHelper());
    VelocityContext ctx = new VelocityContext();
    ctx.put("sys", sys);
    ctx.put("rx", rx);
    ctx.put("sys_aamode", 0);

    StringWriter writer = new StringWriter();
    assertTrue(
        engine.evaluate(ctx, writer, "sys_assembly.vm-test", template),
        "Velocity evaluation should succeed");
    assertFalse(
        writer.toString().contains("Cannot find slot"),
        "known slot should not emit missing-slot markup");
  }

  @Test
  void calendarTemplateGuardsMissingMonthBinding() throws Exception {
    Path root = resolveRepoRoot();
    List<Path> dataFiles =
        List.of(
            root.resolve(
                Path.of(
                    "modules",
                    "perc-distribution-tree",
                    "src",
                    "main",
                    "resources",
                    "distribution",
                    "rxconfig",
                    "Installer",
                    "data",
                    "RxffTableData.xml")),
            root.resolve(
                Path.of(
                    "system", "FastForward", "Core", "Config", "Data", "RxffTableData.xml")));
    for (Path dataFile : dataFiles) {
      String xml = readNormalized(dataFile);
      String calendarTemplate = extractTemplate(xml, "rffPgCalendarMonth");
      assertTrue(
          calendarTemplate.contains("#if($month)"),
          dataFile + " calendar template must guard the calendar body with #if($month)");

      VelocityEngine engine = new VelocityEngine();
      engine.setProperty("runtime.strict_mode.enable", true);
      engine.init();
      String prelude =
          "#macro(displayfield $fieldname)##\n#end\n"
              + "#macro(initslot $slotname $params)##\n#end\n";
      VelocityContext ctx = new VelocityContext();
      ctx.put("sys", new HashMap<String, Object>());
      ctx.put("slot_params", new HashMap<String, Object>());
      StringWriter writer = new StringWriter();
      assertTrue(
          engine.evaluate(
              ctx, writer, "rffPgCalendarMonth-test", prelude + calendarTemplate),
          "calendar template evaluation should succeed");
      String output = writer.toString();
      assertFalse(
          output.contains("$month.setEvents") || output.contains("calmonths"),
          "missing $month binding must skip calendar body without leaking Velocity markup");
    }
  }

  private static String extractTemplate(String xml, String templateName) {
    String nameMarker = "<column name=\"NAME\">" + templateName + "</column>";
    int nameIdx = xml.indexOf(nameMarker);
    if (nameIdx < 0) {
      fail("template " + templateName + " not found");
    }
    String templateMarker = "<column name=\"TEMPLATE\">";
    int start = xml.indexOf(templateMarker, nameIdx);
    int end = xml.indexOf("</column>", start);
    if (start < 0 || end < 0) {
      fail("TEMPLATE column not found for " + templateName);
    }
    String escaped = xml.substring(start + templateMarker.length(), end);
    return escaped
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&");
  }

  private static Path systemFile(Path relative) {
    return resolveRepoRoot().resolve("system").resolve(relative);
  }

  private static String readNormalized(Path path) throws Exception {
    if (!Files.isRegularFile(path)) {
      fail("expected " + path.toAbsolutePath());
    }
    return Files.readString(path, StandardCharsets.UTF_8).replace("\r\n", "\n");
  }

  private static Path resolveRepoRoot() {
    Path dir = Path.of("").toAbsolutePath().normalize();
    while (dir != null) {
      if (Files.isDirectory(dir.resolve("system"))
          && Files.isDirectory(dir.resolve("modules").resolve("perc-distribution-tree"))) {
        return dir;
      }
      if (Files.isDirectory(dir.resolve("system").resolve("cms"))
          && Files.isDirectory(dir.resolve("system").resolve("FastForward"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    fail("could not resolve monorepo root from " + Path.of("").toAbsolutePath());
    return Path.of("").toAbsolutePath();
  }

  /** Minimal asm helper surface used by the slot macro under test. */
  public static final class FakeAsm {
    public Object findSlotByName(String name) {
      return "slot:" + name;
    }
  }

  /** Minimal rx.asmhelper surface; assemble returns null to reproduce missing results. */
  public static final class FakeAsmHelper {
    public boolean isAASlot(Object slot) {
      return false;
    }

    public Map<String, Object> slotAssemblyContext(Object slot) {
      return new HashMap<>();
    }

    public Map<String, Object> combine(Object sysParams, Object params) {
      return new HashMap<>();
    }

    public List<Object> assemble(Object item, Object slot, Object params) {
      return null;
    }
  }
}
