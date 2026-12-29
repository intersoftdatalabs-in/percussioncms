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

package com.percussion.tools.simple;

import com.percussion.security.xml.PSXmlSecurityOptions;
import com.percussion.utils.xml.PSSaxParseException;
import com.percussion.xml.PSXmlDocumentBuilder;
import com.percussion.xml.PSXmlTreeWalker;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.UnsupportedEncodingException;
import java.net.MalformedURLException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;
import org.xml.sax.SAXParseException;

/**
 * This class is used to extract an element from an XML file and write it to a new file. A DTD may
 * optionally be specified, and if so it is used to validate the new Xml after it has been
 * extracted. This class has a main method so that it may be used both from java or from the command
 * line.
 *
 * <p>Security note (#9465): DTD validation is confined to a trusted <em>local</em> DTD. The {@code
 * dtd} URL supplied by the caller must be a {@code file:} URL naming an existing local file; that
 * file's directory becomes the allow-listed trusted directory (see {@link
 * PSXmlSecurityOptions#secureWithTrustedLocalDtd(Path...)}) so the DTD may include sibling files
 * such as {@code sys_BasicObjects.dtd} by relative name, but nothing outside that directory and
 * never a network URL. Non-local or missing DTDs fail validation closed with an error string
 * (the extracted file is still written, as before). This keeps the CWE-611 external-DTD/entity
 * protections of the default parsers intact for untrusted input.
 */
public class PSXmlExtractor {

  /**
   * Default constructor; provided so the implicit default constructor has explicit Javadoc and
   * doclint does not warn about its use. All methods on this class are static.
   */
  public PSXmlExtractor() {
    // utility class - no instance state
  }

  private static final Logger log = LogManager.getLogger(PSXmlExtractor.class);

  /**
   * Uses the specified Element to extract xml from the source file and write it to the target file.
   * If a dtd is supplied, that is used to validate the target.
   *
   * @param source The source Xml file, may not be <code>null</code>. Must point to an existing Xml
   *     file. File is assumed to be in UTF-8.
   * @param target The file to write the extracted Xml to. May not be <code>
   * null</code>. File pointed to may or may not exist. If it does not, then it is created,
   *     including any necessary directories. If it exists, it will be overwritten.
   * @param element The element to extract. Must exist in the source document. May not be <code>null
   *     </code> or empty. Will extract the first instance of this element that is found.
   * @param dtd An optional dtd to use to validate or add it to the target. May be <code>null</code>
   *     . This must be provided if <code>dtdPath</code> is not <code>null</code>
   * @param excludeList a list of element names as Strings to exclude from the extracted element.
   *     May be <code>null</code>. All elements matching this name will be excluded.
   * @param addList a map of elements to add with parent element tag name as key and the <code>
   *     Element</code> object as value. All elements will be added after removing the elements from
   *     exclude list if provided. Adds the element to all elements matching the parent element
   *     name. May be <code>null</code>
   * @param dtdPath The path of the dtd to use to add a <code>DOCTYPE</code> element to the output
   *     document. May be <code>null</code>, in which case the element is not added. May only be
   *     specified if the <code>dtd</code> parameter is not <code>null</code>.
   * @return <code>null</code> if dtd is supplied and extracted xml is successfully validated, or if
   *     no dtd is supplid. Returns an error message if a dtd is supplied and validation fails.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws IOException if any io error occurs
   * @throws FileNotFoundException if any file cannot be located.
   * @throws SAXException if the source file cannot be parsed.
   */
  public static String extract(
      File source,
      File target,
      String element,
      URL dtd,
      List<String> excludeList,
      Map<String, Element> addList,
      String dtdPath)
      throws IOException, FileNotFoundException, SAXException {
    // validate params
    if (source == null || !source.exists())
      throw new IllegalArgumentException("source file is invalid");

    if (target == null) throw new IllegalArgumentException("target may not be null");

    if (element == null || element.trim().length() == 0)
      throw new IllegalArgumentException("element may not be null or empty.");

    if (dtdPath != null && dtd == null)
      throw new IllegalArgumentException(
          "The dtd must be specified to add the DOCTYPE to the target");

    String result = null;
    try (FileInputStream in = new FileInputStream(source)) {
      Document doc = PSXmlDocumentBuilder.createXmlDocument(in, false);

      // open target
      if (target.isDirectory()) throw new IllegalArgumentException("target must be a file");
      File targetDir = target.getAbsoluteFile().getParentFile();
      targetDir.mkdirs();
      if (target.exists()) target.delete();
      try (FileOutputStream out = new FileOutputStream(target)) {

        // Extract element and write it out
        PSXmlTreeWalker tree = new PSXmlTreeWalker(doc);
        tree.setCurrent(doc.getDocumentElement());
        String rootElementName = tree.getCurrentNodeName();

        Element el = tree.getNextElement(element);
        if (el == null) throw new IllegalArgumentException("element not found in source doc");

        Document newDoc = PSXmlDocumentBuilder.createXmlDocument(rootElementName, dtd, null);
        PSXmlDocumentBuilder.replaceRoot(newDoc, el);
        if (excludeList != null) {
          Iterator<String> i = excludeList.iterator();
          while (i.hasNext()) {
            String exclude = i.next();
            removeElement(newDoc, exclude);
          }
        }

        if (addList != null) {
          Iterator<Map.Entry<String, Element>> i = addList.entrySet().iterator();
          while (i.hasNext()) {
            Map.Entry<String, Element> entry = i.next();
            String parentElement = entry.getKey();
            Element child = entry.getValue();
            addElement(newDoc, parentElement, child);
          }
        }

        // validate with dtd if supplied
        if (dtd != null) {
          // Validating the document will write it out
          result = validate(newDoc, dtd);
        }

        PSXmlTreeWalker walker = new PSXmlTreeWalker(newDoc);
        walker.write(out);
        return result;
      }
    }
  }

  /**
   * Uses the specified Element to extract xml from the source file and write it to the target file.
   * If a dtd is supplied, that is used to validate the target.
   *
   * @param source The source Xml file, may not be <code>null</code>. Must point to an existing Xml
   *     file. File is assumed to be in UTF-8.
   * @param target The file to write the extracted Xml to. May not be <code>
   * null</code>. File pointed to may or may not exist. If it does not, then it is created,
   *     including any necessary directories. If it exists, it will be overwritten.
   * @param element The element to extract. Must exist in the source document. May not be <code>null
   *     </code> or empty. Will extract the first instance of this element that is found.
   * @param dtd An optional dtd to use to validate or add it to the target. May be <code>null</code>
   *     . This must be provided if <code>addDtd</code> is specified as <code>true</code>
   * @param excludeList a list of element names as Strings to exclude from the extracted element.
   *     May be <code>null</code>. All elements matching this name will be excluded.
   * @param addList a map of elements to add with parent element tag name as key and the <code>
   *     Element</code> object as value. All elements will be added after removing the elements from
   *     exclude list if provided. Adds the element to all elements matching the parent element
   *     name. May be <code>null</code>
   * @param addDtd if <code>true</code> the dtd must be specified and it validates the target with
   *     the dtd and adds the dtd to the target, otherwise it validates the target if the dtd is
   *     specified.
   * @return <code>null</code> if dtd is supplied and extracted xml is successfully validated, or if
   *     no dtd is supplid. Returns an error message if a dtd is supplied and validation fails.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws IOException if any io error occurs
   * @throws FileNotFoundException if any file cannot be located.
   * @throws SAXException if the source file cannot be parsed.
   */
  public static String extract(
      File source,
      File target,
      String element,
      URL dtd,
      List<String> excludeList,
      Map<String, Element> addList,
      boolean addDtd)
      throws IOException, FileNotFoundException, SAXException {
    // validate params
    if (source == null || !source.exists())
      throw new IllegalArgumentException("source file is invalid");

    if (target == null) throw new IllegalArgumentException("target may not be null");

    if (element == null || element.trim().length() == 0)
      throw new IllegalArgumentException("element may not be null or empty.");

    if (addDtd && dtd == null)
      throw new IllegalArgumentException("The dtd must be specified to add the dtd to the target");

    String dtdPath = addDtd ? dtd.toExternalForm() : null;
    return extract(source, target, element, dtd, excludeList, addList, dtdPath);
  }

  /**
   * Convenience overload of {@link #extract(File, File, String, URL, List, Map, String)} that
   * assumes <code>null</code> for <code>addList</code> and <code>null</code> for <code>dtdPath
   * </code>.
   *
   * @param source The source Xml file, may not be <code>null</code>. Must point to an existing Xml
   *     file. File is assumed to be in UTF-8.
   * @param target The file to write the extracted Xml to. May not be <code>null</code>. File
   *     pointed to may or may not exist. If it does not, then it is created, including any
   *     necessary directories. If it exists, it will be overwritten.
   * @param element The element to extract. Must exist in the source document. May not be <code>null
   *     </code> or empty. Will extract the first instance of this element that is found.
   * @param dtd An optional dtd to use to validate the target. May be <code>null</code>.
   * @param excludeList a list of element names as Strings to exclude from the extracted element.
   *     May be <code>null</code>. All elements matching this name will be excluded.
   * @return <code>null</code> if dtd is supplied and extracted xml is successfully validated, or if
   *     no dtd is supplied. Returns an error message if a dtd is supplied and validation fails.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws IOException if any io error occurs
   * @throws FileNotFoundException if any file cannot be located.
   * @throws SAXException if the source file cannot be parsed.
   */
  public static String extract(
      File source, File target, String element, URL dtd, List<String> excludeList)
      throws IOException, FileNotFoundException, SAXException {
    return extract(source, target, element, dtd, excludeList, null);
  }

  /**
   * Convenience overload of {@link #extract(File, File, String, URL, List, Map, boolean)} that
   * assumes <code>false</code> for <code>addDtd</code>.
   *
   * @param source The source Xml file, may not be <code>null</code>. Must point to an existing Xml
   *     file. File is assumed to be in UTF-8.
   * @param target The file to write the extracted Xml to. May not be <code>null</code>. File
   *     pointed to may or may not exist. If it does not, then it is created, including any
   *     necessary directories. If it exists, it will be overwritten.
   * @param element The element to extract. Must exist in the source document. May not be <code>null
   *     </code> or empty. Will extract the first instance of this element that is found.
   * @param dtd An optional dtd to use to validate the target. May be <code>null</code>.
   * @param excludeList a list of element names as Strings to exclude from the extracted element.
   *     May be <code>null</code>. All elements matching this name will be excluded.
   * @param addList a map of elements to add with parent element tag name as key and the <code>
   *     Element</code> object as value. May be <code>null</code>.
   * @return <code>null</code> if dtd is supplied and extracted xml is successfully validated, or if
   *     no dtd is supplied. Returns an error message if a dtd is supplied and validation fails.
   * @throws IllegalArgumentException if any param is invalid.
   * @throws IOException if any io error occurs
   * @throws FileNotFoundException if any file cannot be located.
   * @throws SAXException if the source file cannot be parsed.
   */
  public static String extract(
      File source,
      File target,
      String element,
      URL dtd,
      List<String> excludeList,
      Map<String, Element> addList)
      throws IOException, FileNotFoundException, SAXException {
    return extract(source, target, element, dtd, excludeList, addList, false);
  }

  /**
   * Validates the document using the supplied dtd.
   *
   * @param doc The doc to validate, assumed not <code>null</code>.
   * @param dtd The dtd to use, assumed not <code>null</code>.
   * @return <code>null</code> if doc validates, an error message if not.
   * @throws IOException if any io error occurs
   */
  @SuppressWarnings("rawtypes")
  private static String validate(Document doc, URL dtd) throws IOException {
    /*
     * add doctype for the dtd - need to read and write the doc line by line,
     * adding the doctype as we go, since in the dom, DOCTYPE is readonly
     */
    String result = null;

    // Trusted-local-DTD gate (#9465, CWE-611): validation may only proceed against a
    // caller-supplied local file DTD. Its directory is the explicit allow-list, so
    // sibling includes (sys_BasicObjects.dtd) resolve locally while any other
    // external identifier — network URLs included — is blocked by the resolver.
    Path trustedDirectory = trustedLocalDtdDirectory(dtd);
    if (trustedDirectory == null) {
      return "Document has failed to validate: \n"
          + "Error: trusted local DTD required — the dtd must be a file: URL naming an"
          + " existing local DTD file; refusing non-local DTD protocol: "
          + (dtd == null ? "null" : dtd.getProtocol())
          + "\n";
    }
    PSXmlSecurityOptions trustedOptions =
        PSXmlSecurityOptions.secureWithTrustedLocalDtd(trustedDirectory);

    try {
      // write doc to buffer
      ByteArrayOutputStream bout = new ByteArrayOutputStream();
      PSXmlDocumentBuilder.write(doc, bout);
      // now we have the doc with the dtd specified, read it in and validate
      ByteArrayInputStream docIn = null;
      try {
        docIn = new ByteArrayInputStream(bout.toByteArray());
        PSXmlDocumentBuilder.createXmlDocumentWithTrustedLocalDtd(docIn, trustedOptions);
      } catch (SAXException e) {
        if (e instanceof PSSaxParseException) {
          result = "Document has failed to validate: \n";

          Iterator errors = ((PSSaxParseException) e).getExceptions();
          while (errors.hasNext()) {
            SAXParseException spe = (SAXParseException) errors.next();
            result +=
                "Error: "
                    + spe.getLocalizedMessage()
                    + ", Line: "
                    + spe.getLineNumber()
                    + ", Column: "
                    + spe.getColumnNumber()
                    + "\n";
          }
        } else {
          result = e.toString();
        }
      } finally {
        if (bout != null)
          try {
            bout.close();
          } catch (Exception e) {
            /*ignore*/
          }
        if (docIn != null)
          try {
            docIn.close();
          } catch (Exception e) {
            /*ignore*/
          }
      }

    } catch (UnsupportedEncodingException e) {
      // not likely!
      result = e.toString();
    }

    return result;
  }

  /**
   * Vets a caller-supplied DTD URL for the trusted-local-DTD path and returns its containing
   * directory (the allow-listed trusted directory), or {@code null} when the URL is not an
   * existing local file: non-{@code file:} protocols (including {@code http:}), malformed URIs,
   * missing files, directories, and files with no parent directory are all refused fail-closed.
   *
   * @param dtd the DTD URL supplied by the caller, may be {@code null}
   * @return the normalized containing directory of an existing local DTD file, or {@code null}
   */
  private static Path trustedLocalDtdDirectory(URL dtd) {
    if (dtd == null || !"file".equalsIgnoreCase(dtd.getProtocol())) {
      return null;
    }
    Path dtdPath;
    try {
      dtdPath = Path.of(dtd.toURI());
    } catch (Exception e) {
      return null;
    }
    Path normalized = dtdPath.toAbsolutePath().normalize();
    if (!Files.isRegularFile(normalized)) {
      return null;
    }
    return normalized.getParent();
  }

  /**
   * Removes all occurences of the specified element from the document.
   *
   * @param doc The document from which to remove the element. Assumed not <code>null</code>.
   * @param elementName The name of the element to remove. Assumed not <code>
   * null</code>.
   */
  private static void removeElement(Document doc, String elementName) {
    NodeList elList = doc.getElementsByTagName(elementName);
    if (elList == null) return;

    for (int i = 0; i < elList.getLength(); i++) {
      Node node = elList.item(i);
      Node parent = node.getParentNode();
      parent.removeChild(node);
    }
  }

  /**
   * Adds the element to all occurrences of specified element in the document.
   *
   * @param doc The document to which add the element. Assumed not to be <code>null</code>.
   * @param elementName The name of the parent element to which the element to add. Assumed not to
   *     be <code>null</code> or empty.
   * @param element the element to add, Assumed not to be <code>null</code>
   */
  private static void addElement(Document doc, String elementName, Element element) {
    NodeList elList = doc.getElementsByTagName(elementName);
    if (elList == null) return;

    for (int i = 0; i < elList.getLength(); i++) {
      Node node = elList.item(i);
      Node elementCopy = doc.importNode(element, true);
      node.appendChild(elementCopy);
    }
  }

  /**
   * This class may be used from the command line. This is essentially a wrapper for {@link
   * #extract(File, File, String, URL, List)}. Arguments expected are:
   *
   * <ol>
   *   <li>source: The source Xml file. Must point to an existing Xml file. File is assumed to be in
   *       UTF-8.
   *   <li>target: The file to write the extracted Xml to. May not be <code>
   * null</code>. File pointed to may or may not exist. If it does not, then it is created,
   *       including any necessary directories. If it exists, it will be overwritten.
   *   <li>element: The element to extract. Must exist in the source document. Will extract the
   *       first instance of this element that is found.
   *   <li>dtd: Optional. dtd to use to validate the target, specifed as a file. If specifying any
   *       excludes, use "null" as a placeholder
   *   <li>excludes: Optional. one or more elements to exclude from the extracted element, separated
   *       by spaces as separate arguments.
   * </ol>
   *
   * Any errors are written to System.out
   *
   * @param args the command-line arguments as documented above
   */
  public static void main(String[] args) {
    File source = null;
    String element = null;
    try {
      // get the args
      if (!(args.length >= 3)) {
        System.out.println("Incorrect number of arguments.");
        printUsage();
        return;
      }

      source = new File(args[0]);
      File target = new File(args[1]);
      element = args[2];
      URL dtd = null;
      if (args.length >= 4 && !args[3].trim().equalsIgnoreCase("null")) {
        try {
          File dtdFile = new File(args[3]);
          dtd = dtdFile.toURI().toURL();
        } catch (MalformedURLException e) {
          System.out.println("Invalid dtd specified");
          return;
        }
      }

      List<String> excludeList = null;
      if (args.length >= 5) {
        excludeList = new ArrayList<>();
        for (int i = 4; i < args.length; i++) {
          excludeList.add(args[i]);
        }
      }

      String result = PSXmlExtractor.extract(source, target, element, dtd, excludeList);
      if (result != null) {
        System.out.println("Extraction of " + element + " from " + source + " failed:");
        System.out.println(result);
      } else {
        System.out.println("Extraction of " + element + " from " + source + " succeeded.");
      }
    } catch (Throwable t) {
      System.out.println("Extraction of " + element + " from " + source + " failed:");
      log.error(t.getMessage());
      log.debug(t.getMessage(), t);
    }
  }

  /** Prints cmd line usage to the screen. */
  private static void printUsage() {
    System.out.println("Usage:");
    System.out.print("java com.percussion.tools.simple.PSXmlExtractor ");
    System.out.println("<source file> <target file> <element> [<dtd file> <exludes>]");
  }
}
