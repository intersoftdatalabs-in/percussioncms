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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.File;
import java.io.IOException;
import java.io.StringReader;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.EnabledOnOs;
import org.junit.jupiter.api.condition.OS;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Tests {@link PSProcessDaemon} end-to-end over loopback sockets.
 *
 * <p>Adjudicated under #9371 (parent #4530, batch 2): the original version required a
 * separately started daemon listening on fixed port 8888, a hand-copied {@code processes.xml}
 * under a configured virtual root, and the Windows {@code cmd /c dir} listing. The restored
 * version starts a real {@code PSProcessDaemon} in-process on an ephemeral port with a
 * temporary virtual root and a generated process file (its {@code dirlisting} process runs a
 * tiny single-file Java program under the JDK launcher, so no host shell is needed). One daemon
 * serves the whole class: the daemon's shutdown flag is JVM-static and cannot be reset, so a
 * fresh daemon per test would not restart reliably.
 *
 * <p>Enabled only on Linux/Windows/Solaris: {@link PSProcessManager}'s static OS detection
 * recognizes just those platforms and throws on others (e.g. macOS) — a preexisting production
 * limitation, so this suite skips cleanly there instead of failing in setup.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@SuppressWarnings({"rawtypes", "unchecked"})
@EnabledOnOs({OS.LINUX, OS.WINDOWS, OS.SOLARIS})
public class PSProcessDaemonTest {

  /** Stdout marker printed by the single-file program executed for {@code dirlisting}. */
  private static final String RUN_MARKER = "percussion-process-ok";

  private Path tempRoot;
  private File pathRoot;
  private File procDefFile;
  /** Module-relative root for the local-handler segment (public handler paths are relative-only). */
  private Path localHandlerRoot;
  private File localProcDefFile;
  private int port;
  private PSProcessDaemon daemon;

  @BeforeAll
  public void startDaemon() throws Exception {
    tempRoot = Files.createTempDirectory("perc-process-daemon-test-");
    pathRoot = tempRoot.toFile();

    // Fixture read by testGet(): /foo/bar/processes.xml under the virtual root.
    Path fixtureDir = tempRoot.resolve(Path.of("foo", "bar"));
    Files.createDirectories(fixtureDir);
    Files.writeString(
        fixtureDir.resolve("processes.xml"),
        "<Processes><!-- PSSimpleProcess fixture for PSProcessDaemonTest --></Processes>\n");

    Path helloJava = tempRoot.resolve("Hello.java");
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

    procDefFile = tempRoot.resolve("daemon-processes.xml").toFile();
    Files.writeString(procDefFile.toPath(), processesXml);

    // PSLocalCommandHandler only accepts relative paths, so its segment of
    // testCommandInterface runs under a module-relative target directory.
    localHandlerRoot = Path.of("target", "perc-process-daemon-test");
    Files.createDirectories(localHandlerRoot);
    localProcDefFile = localHandlerRoot.resolve("processes.xml").toFile();
    Files.writeString(localProcDefFile.toPath(), processesXml);

    Properties props = new Properties();
    props.setProperty("pathRoot", pathRoot.getAbsolutePath());
    props.setProperty("procDefFilename", procDefFile.getAbsolutePath());
    // The daemon binds all interfaces and speaks an unauthenticated protocol; restrict it to
    // loopback clients so the test daemon can never be driven from another host.
    props.setProperty("remoteIPFilter", "127.0.0.1");

    // PSProcessDaemon.scheduleShutdown() sets a JVM-static flag that is never cleared, so retry
    // with a fresh port only while no daemon has successfully started (and none was shut down).
    Exception lastFailure = null;
    for (int attempt = 0; attempt < 3 && daemon == null; attempt++) {
      port = freePort();
      props.setProperty("port", Integer.toString(port));
      try {
        PSProcessDaemon candidate = new PSProcessDaemon(props);
        if (waitForListening(port, 10_000)) {
          daemon = candidate;
        } else {
          candidate.join(2_000);
          lastFailure = new IOException("Daemon did not start listening on port " + port);
        }
      } catch (Exception e) {
        lastFailure = e;
      }
    }
    assertNotNull(daemon, "PSProcessDaemon failed to start: " + lastFailure);
  }

  @AfterAll
  public void stopDaemon() throws Exception {
    if (daemon != null) {
      PSProcessDaemon.scheduleShutdown(1);
      daemon.join(15_000);
      assertFalse(daemon.isAlive(), "PSProcessDaemon did not stop after scheduleShutdown");
      daemon = null;
    }
    if (tempRoot != null) {
      deleteTree(tempRoot);
    }
    if (localHandlerRoot != null) {
      deleteTree(localHandlerRoot);
    }
  }

  private static void deleteTree(Path root) throws IOException {
    if (!Files.exists(root)) {
      return;
    }
    try (var stream = Files.walk(root)) {
      stream
          .sorted(Comparator.reverseOrder())
          .forEach(
              path -> {
                try {
                  Files.deleteIfExists(path);
                } catch (IOException e) {
                  throw new IllegalStateException("Failed to delete " + path, e);
                }
              });
    }
  }

  private static int freePort() throws IOException {
    try (ServerSocket socket = new ServerSocket(0)) {
      return socket.getLocalPort();
    }
  }

  private static boolean waitForListening(int portToProbe, long timeoutMillis)
      throws InterruptedException {
    long deadline = System.nanoTime() + timeoutMillis * 1_000_000L;
    while (System.nanoTime() < deadline) {
      try (Socket socket = new Socket()) {
        socket.connect(new InetSocketAddress("127.0.0.1", portToProbe), 500);
        return true;
      } catch (IOException e) {
        Thread.sleep(100);
      }
    }
    return false;
  }

  /** The JDK launcher of the running JVM, resolved portably. */
  private static Path javaExecutable() {
    String exe =
        System.getProperty("os.name", "").toLowerCase().startsWith("win") ? "java.exe" : "java";
    return Path.of(System.getProperty("java.home"), "bin", exe);
  }

  private static String escapeXmlAttribute(String value) {
    return value
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace("\"", "&quot;");
  }

  /**
   * Builds a totally bogus doc and makes a request.
   *
   * @throws Exception
   */
  @Test
  public void testBadRootRequest() throws Exception {
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    Element root = PSXmlDocumentBuilder.createRoot(doc, "Process");
    PSXmlDocumentBuilder.addElement(doc, root, "child", "foo");
    Document resultDoc = sendDoc(doc);
    checkErrorResultDoc(resultDoc);
  }

  /**
   * Builds a doc w/ a valid root, but no name and makes a request.
   *
   * @throws Exception If any unexpected problems.
   */
  @Test
  public void testMissingNameAttrRequest() throws Exception {
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSXmlDocumentBuilder.createRoot(doc, PSProcessRequest.XML_NODE_NAME);
    Document resultDoc = sendDoc(doc);
    checkErrorResultDoc(resultDoc);
  }

  /**
   * Makes a valid request using a process name that doesn't exist in the process defs.
   *
   * @throws Exception If any unexpected problems.
   */
  @Test
  public void testInvalidProcNameRequest() throws Exception {
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    Element root = PSXmlDocumentBuilder.createRoot(doc, PSProcessRequest.XML_NODE_NAME);
    root.setAttribute("procName", "foobar");
    Document resultDoc = sendDoc(doc);
    checkErrorResultDoc(resultDoc);
  }

  /**
   * Makes a request for the 'dirlisting' process (a single-file Java program printing {@link
   * #RUN_MARKER} under the in-process daemon's generated process file).
   *
   * @throws Exception If any unexpected problems.
   */
  @Test
  public void testValidRequest() throws Exception {
    Map params = new HashMap();

    PSProcessRequest req = new PSProcessRequest("dirlisting", 5000, true, params);

    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    PSXmlDocumentBuilder.replaceRoot(doc, req.toXml(doc));
    Document resultDoc = sendDoc(doc);

    try {
      PSProcessRequestResult result =
          new PSProcessRequestResult(resultDoc.getDocumentElement());
      assertTrue(result.getStatusCode() == PSProcessRequestResult.STATUS_FINISHED);
      assertTrue(result.getResultCode() == 0);
      assertTrue(result.getResultText().trim().length() > 0);
      // the single-file program's stdout is returned as the result text
      assertTrue(result.getResultText().contains(RUN_MARKER));
    } catch (Exception e) {
      fail("Invalid doc returned from daemon.");
    }
  }

  /**
   * Attempt to make a few directories on the remote machine.
   *
   * @throws Exception If the send fails for any reason.
   */
  @Test
  public void testMakeDirectories() throws Exception {
    StringBuilder result = new StringBuilder(1000);
    List param = new ArrayList();
    param.add("/a/b/c/d");
    assertTrue(sendCommand("mkdir", param, result) == 0);
    param.set(0, "a/b/e");
    assertTrue(sendCommand("mkdir", param, result) == 0);
  }

  /**
   * Attempt to make a add and remove some files and directories on the remote machine.
   *
   * @throws Exception If the send fails for any reason.
   */
  @Test
  public void testRemove() throws Exception {
    // first, set up a sample structure
    StringBuilder result = new StringBuilder(1000);
    List param = new ArrayList();
    param.add("/x/y/z");
    assertTrue(sendCommand("mkdir", param, result) == 0);

    String sample0Filename = "x/elephant.doc";
    param.set(0, sample0Filename);
    String fileContent = "Why are elephants afraid of mice?";
    param.add(fileContent);
    assertTrue(sendCommand("put", param, result) == 0);

    String sample1Filename = "x/y/z/elephant2.doc";
    param.set(0, sample1Filename);
    param.add(fileContent);
    assertTrue(sendCommand("put", param, result) == 0);

    String sample2Filename = "x/y/z/elephant3.doc";
    param.set(0, "x/y/z/elephant3.doc");
    param.add(fileContent);
    assertTrue(sendCommand("put", param, result) == 0);

    // First delete elephant3.doc and make sure nothing else is gone
    param.clear();
    result.delete(0, result.length());
    param.add(sample1Filename);
    assertTrue(sendCommand("rm", param, result) == 0);
    param.set(0, sample2Filename);
    assertTrue(sendCommand("get", param, result) == 0);

    // now delete from root
    param.set(0, "x");
    assertTrue(sendCommand("rm", param, result) == 0);
    param.set(0, sample0Filename);
    assertTrue(sendCommand("get", param, result) > 0);
    param.set(0, sample2Filename);
    assertTrue(sendCommand("get", param, result) > 0);
  }

  /**
   * Make some directories and files, then check if they exist.
   *
   * @throws Exception If the send fails for any reason.
   */
  @Test
  public void testCheckExists() throws Exception {
    // first, set up a sample structure
    StringBuilder result = new StringBuilder(1000);
    List param = new ArrayList();
    String rootDir = "/checkexists";
    String sampleDir = rootDir + "/a";
    param.add(sampleDir);
    assertTrue(sendCommand(PSProcessDaemon.CMD_MAKE_DIRS, param, result) == 0);

    String sampleFilename = rootDir + "/elephant.doc";
    param.set(0, sampleFilename);
    String fileContent = "Why are elephants afraid of mice?";
    param.add(fileContent);
    assertTrue(sendCommand(PSProcessDaemon.CMD_SAVE_FILE, param, result) == 0);

    // test directory existence
    param.clear();
    param.add(sampleDir);
    result.delete(0, result.length());
    assertTrue(sendCommand(PSProcessDaemon.CMD_FS_OBJ_EXISTS, param, result) == 0);
    assertTrue(result.charAt(0) == '1');

    // test file existence
    param.set(0, sampleFilename);
    result.delete(0, result.length());
    assertTrue(sendCommand(PSProcessDaemon.CMD_FS_OBJ_EXISTS, param, result) == 0);
    assertTrue(result.charAt(0) == '1');

    // test non-existence
    param.set(0, rootDir + "/b");
    result.delete(0, result.length());
    assertTrue(sendCommand(PSProcessDaemon.CMD_FS_OBJ_EXISTS, param, result) == 0);
    assertTrue(result.charAt(0) == '0');

    // clean up
    param.clear();
    param.add(rootDir);
    assertTrue(sendCommand(PSProcessDaemon.CMD_REMOVE_FS_OBJ, param, result) == 0);
  }

  /**
   * Attempts to write a file to the remote file system.
   *
   * @throws Exception If the send fails for any reason.
   */
  @Test
  public void testPut() throws Exception {
    StringBuilder result = new StringBuilder(1000);
    List param = new ArrayList();
    param.add("/a");
    sendCommand("mkdir", param, result);
    result.delete(0, result.length());

    String relFilename = "a/elephant.doc";
    param.set(0, "/" + relFilename);
    String fileContent = "Why are elephants afraid of mice?";
    param.add(fileContent);
    assertTrue(sendCommand("put", param, result) == 0);

    result.delete(0, result.length());
    get(relFilename, result);
    assertTrue(result.indexOf("elephant") > 0);

    // try to overwrite the file
    param.set(0, relFilename);
    String fileContent2 = "Lions are big cats.";
    param.set(1, fileContent2);
    assertTrue(sendCommand("put", param, result) == 0);

    result.delete(0, result.length());
    get("/" + relFilename, result);
    assertTrue(result.indexOf("cats") > 0);
  }

  /**
   * Send a command unknown to the daemon and verify it fails.
   *
   * @throws Exception If the send fails for any reason.
   */
  @Test
  public void testInvalidCommand() throws Exception {
    StringBuilder result = new StringBuilder(1000);
    List param = new ArrayList();
    param.add("param1");
    assertTrue(sendCommand("foobar", param, result) == -1);
  }

  /**
   * Executes the 'get' command w/ valid and invalid paths. Assumes that a director called
   * "/foo/bar" exists under the virtual root w/ the processes.xml fixture.
   *
   * @throws Exception If the send fails for any reason.
   */
  @Test
  public void testGet() throws Exception {
    // supply a non-existent file path
    StringBuilder result = new StringBuilder(1000);
    assertTrue(get("/bad/path/processes.xml", result) > 0);
    assertTrue(result.toString().indexOf("FileNotFoundException") > 0);
    result.delete(0, result.length());

    // supply paths w/ .. in them
    assertTrue(get("../bad/path/processes.xml", result) > 0);
    assertTrue(result.toString().indexOf("supplied") > 0);
    assertTrue(get("..", result) > 0);

    // perform a valid get
    assertTrue(get("/foo/bar/processes.xml", result) == 0);
    assertTrue(result.toString().indexOf("PSSimpleProcess") > 0);
  }

  /**
   * Creates a {@link PSLocalCommandHandler} and a {@link PSRemoteCommandHandler} (pointed at the
   * in-process daemon) and executes all the methods for each instance, treating them each as
   * {@link IPSCommandHandler}s, rooted at temporary directories.
   */
  @Test
  public void testCommandInterface() throws Exception {
    IPSCommandHandler[] handlers = new IPSCommandHandler[2];
    handlers[0] = new PSLocalCommandHandler(null, localProcDefFile);
    handlers[1] = new PSRemoteCommandHandler("127.0.0.1", port, pathRoot);

    File[] roots = new File[2];
    roots[0] = localHandlerRoot.resolve("handlers-local").toFile();
    // the remote handler requires paths under the daemon's virtual root
    roots[1] = new File(pathRoot, "handlers-remote");

    for (int i = 0; i < handlers.length; i++) {
      IPSCommandHandler handler = handlers[i];
      File rootDir = roots[i];
      handler.makeDirectories(new File(rootDir, "n/o"));
      assertTrue(handler.fileSystemObjectExists(rootDir));
      File path = new File(rootDir, "elephant.doc");
      handler.saveTextFile(path, "Elephants");
      assertTrue(handler.getTextFile(path).indexOf("hants") > 0);
      handler.removeFileSystemObject(path);
      assertThrows(IOException.class, () -> handler.getTextFile(path));

      handler.saveTextFile(path, "Elephants");
      assertTrue(handler.fileSystemObjectExists(path));
      assertTrue(!handler.fileSystemObjectExists(new File(rootDir, "nonexistent-object")));
      handler.removeFileSystemObject(rootDir);
      assertThrows(IOException.class, () -> handler.getTextFile(path));
    }
  }

  /**
   * Convenience method that packages the supplied path into a list and calls {@link
   * #sendCommand(String, List, StringBuilder) sendCommand(list, result)}.
   *
   * @param path Assumed not <code>null</code> or empty.
   * @throws Exception If any unexpected problems.
   */
  private int get(String path, StringBuilder result) throws Exception {
    List param = new ArrayList();
    param.add(path);
    return sendCommand("get", param, result);
  }

  /** Convenience method that calls {@link PSProcessDaemon#sendCommand(String, int, String, List,
   * StringBuilder)} against the in-process daemon. */
  private int sendCommand(String cmdName, List params, StringBuilder result) throws Exception {
    return PSProcessDaemon.sendCommand("127.0.0.1", port, cmdName, params, result);
  }

  /**
   * Checks that the supplied doc is a {@link PSProcessRequestResult} and that the status code
   * indicates error, the result code is -1 and that the word 'java' doesn't appear in the result
   * text.
   */
  private void checkErrorResultDoc(Document resultDoc) {
    try {
      PSProcessRequestResult result =
          new PSProcessRequestResult(resultDoc.getDocumentElement());
      assertTrue(result.getStatusCode() == PSProcessRequestResult.STATUS_ERROR);
      assertTrue(result.getResultCode() == -1);
      // a simple check looking for exception such as java.lang.NullPtr...
      assertTrue(result.getResultText().toLowerCase().indexOf("java") < 0);
    } catch (Exception e) {
      fail("Invalid doc returned from daemon.");
    }
  }

  /**
   * Opens a socket to the in-process daemon and sends the supplied doc as a UTF-8 stream using
   * its specified protocal. It reads the results from that request, builds and xml doc and
   * returns it.
   *
   * @param input Assumed not <code>null</code>.
   * @return Never <code>null</code>.
   * @throws Exception If any unexpected problems.
   */
  private Document sendDoc(Document input) throws Exception {
    String output = PSXmlDocumentBuilder.toString(input);
    System.out.println(output);
    List params = new ArrayList();
    params.add(output);
    StringBuilder result = new StringBuilder(1000);
    int errorCode = sendCommand("execprocess", params, result);
    assertTrue(errorCode == 0, "Error code returned from daemon.");
    Document doc =
        PSXmlDocumentBuilder.createXmlDocument(new StringReader(result.toString()), false);
    System.out.println(PSXmlDocumentBuilder.toString(doc));
    return doc;
  }
}
