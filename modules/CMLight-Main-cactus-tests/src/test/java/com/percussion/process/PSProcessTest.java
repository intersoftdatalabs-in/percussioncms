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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.process;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledOnOs;
import org.junit.jupiter.api.condition.OS;
import org.junit.jupiter.api.io.TempDir;

/**
 * Test the process package. These tests work off of an in-memory processes file (the {@code
 * sindex_create} definition is kept verbatim from the canonical test fixture in {@code
 * system/src/test/resources/com/percussion/process/processes.xml}).
 *
 * <p>Adjudicated under #9371 (parent #4530, batch 2): the original version loaded {@code
 * UnitTestResources/.../processes.xml} by relative file path (absent from this module), asserted
 * a Windows-form {@code C:\rware70\...} path, ran the Windows-only {@code cmd /c dir} process,
 * and carried a self-contradictory output assertion; disabling {@code setUp} also meant the
 * manager was never initialized. The restored tests are hermetic and cross-platform:
 * the working directory is a JUnit {@code @TempDir}, variable resolution is asserted in
 * platform-native path form, and the run test executes a tiny single-file Java program under
 * the JDK {@code java} launcher instead of a host shell command.
 *
 * <p>Enabled only on Linux/Windows/Solaris: {@link PSProcessManager}'s static OS detection
 * recognizes just those platforms and throws on others (e.g. macOS) — a preexisting production
 * limitation, so these suites skip cleanly there instead of failing in setup.
 */
@Deprecated
@SuppressWarnings({"rawtypes", "unchecked"})
@EnabledOnOs({OS.LINUX, OS.WINDOWS, OS.SOLARIS})
public class PSProcessTest {

  /** Stdout marker printed by the single-file program executed by the run test. */
  private static final String RUN_MARKER = "percussion-process-ok";

  /** Process execution deadline for the run test. */
  private static final long RUN_TIMEOUT_NANOS = 60_000_000_000L;

  @TempDir Path workDir;

  /**
   * The manager, initialized in {@link #setUp} and never <code>null</code> or modified afterward.
   */
  PSProcessManager m_mgr = null;

  /** values initialized in {@link #setUp}, never modified afterward. */
  Map m_vars = new HashMap();

  @Test
  public void testSindex() throws Exception {
    IPSProcess sindex = m_mgr.getProcess("sindex_create");
    PSProcessDef def = sindex.getProcessDef();

    String executable = def.getExecutable(m_vars);
    String[] args = def.getCommandParams(m_vars);
    assertEquals("sindex", executable);
    assertEquals(6, args.length);
    assertEquals("-cfg", args[0]);
    // PSPathResolver resolves {WORKING_DIR}/config/rware.cfg to an absolute,
    // platform-native path (the original test asserted the Windows backslash form).
    assertEquals(
        workDir.resolve(Path.of("config", "rware.cfg")).toAbsolutePath().toString(), args[1]);
    assertEquals("-library", args[2]);
    assertEquals("ce299", args[3]);
    assertEquals("-new", args[4]);
    assertEquals("-create", args[5]);
  }

  /**
   * Try running a process: start the {@code dirlisting} process (a single-file Java program that
   * prints {@link #RUN_MARKER}), wait — with a bounded deadline — for it to finish, and verify
   * its stdout. Replaces the original Windows-only {@code cmd /c dir} run, whose assertions
   * (non-empty output <i>and</i> empty output) could never pass together.
   *
   * @throws Exception If the process cannot be started.
   */
  @Test
  public void testProcessRun() throws Exception {
    IPSProcess process = m_mgr.getProcess("dirlisting");
    PSProcessAction action = process.start(m_vars);

    long deadline = System.nanoTime() + RUN_TIMEOUT_NANOS;
    while (action.getStatus() == PSProcessStatus.PROCESS_NOT_STARTED) {
      if (System.nanoTime() > deadline) {
        fail("Process failed to start within timeout");
      }
      synchronized (this) {
        wait(100);
      }
    }

    while (action.getStatus() != PSProcessStatus.PROCESS_FINISHED) {
      if (action.getStatus() == PSProcessStatus.PROCESS_FAILED_TO_START
          || action.getStatus() == PSProcessStatus.PROCESS_INTERRUPTED) {
        break;
      }
      if (System.nanoTime() > deadline) {
        fail("Process failed to complete within timeout");
      }
      synchronized (this) {
        wait(100);
      }
    }

    assertEquals(
        PSProcessStatus.PROCESS_FINISHED,
        action.getStatus(),
        "Process did not finish cleanly (status=" + action.getStatus() + ")");
    String output = action.getStdOutText();
    assertTrue(
        output.contains(RUN_MARKER), "Expected process stdout to contain marker, got: " + output);
  }

  @BeforeEach
  public void setUp() throws Exception {
    // Single-file program run by the "dirlisting" process definition. Executing it through
    // the JDK launcher keeps the run test hermetic and cross-platform (no host shell needed).
    Path helloJava = workDir.resolve("Hello.java");
    Files.writeString(
        helloJava,
        "public class Hello {\n"
            + "  public static void main(String[] args) {\n"
            + "    System.out.println(\""
            + RUN_MARKER
            + "\");\n"
            + "  }\n"
            + "}\n");

    String processesXml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<Processes>\n"
            + "  <PSXProcess name=\"sindex_create\" type=\"com.percussion.process.PSSimpleProcess\">\n"
            + "    <PSXProcessDef os=\"win, solaris, linux\">\n"
            + "      <executable value=\"sindex\" />\n"
            + "      <params>\n"
            + "        <PSXParam resolver=\"com.percussion.process.PSPathResolver\" name=\"cfg\" value=\"{WORKING_DIR}/config/rware.cfg\" />\n"
            + "        <PSXParam resolver=\"com.percussion.process.PSBasicResolver\" name=\"library\" value=\"{RW_LIBRARY_NAME}\" />\n"
            + "        <PSXParam name=\"new\" />\n"
            + "        <PSXParam name=\"create\" />\n"
            + "      </params>\n"
            + "    </PSXProcessDef>\n"
            + "  </PSXProcess>\n"
            + "  <PSXProcess name=\"dirlisting\" type=\"com.percussion.process.PSSimpleProcess\">\n"
            + "    <PSXProcessDef os=\"win, solaris, linux\">\n"
            + "      <executable value=\""
            + escapeXmlAttribute(javaExecutable().toString())
            + "\" />\n"
            + "      <params>\n"
            + "        <PSXParam value=\""
            + escapeXmlAttribute(helloJava.toAbsolutePath().toString())
            + "\" />\n"
            + "      </params>\n"
            + "    </PSXProcessDef>\n"
            + "  </PSXProcess>\n"
            + "</Processes>\n";

    m_mgr =
        new PSProcessManager(
            new ByteArrayInputStream(processesXml.getBytes(StandardCharsets.UTF_8)));

    m_vars.put("WORKING_DIR", workDir.toAbsolutePath().toString());
    m_vars.put("RW_LIBRARY_NAME", "ce299");
  }

  /** The JDK launcher of the running JVM, resolved portably. */
  private static Path javaExecutable() {
    String exe = System.getProperty("os.name", "").toLowerCase().startsWith("win") ? "java.exe" : "java";
    return Path.of(System.getProperty("java.home"), "bin", exe);
  }

  private static String escapeXmlAttribute(String value) {
    return value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;");
  }
}
