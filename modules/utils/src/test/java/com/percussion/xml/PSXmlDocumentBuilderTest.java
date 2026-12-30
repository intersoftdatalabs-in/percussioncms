/*
 * Copyright 1999-2025 Percussion Software, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License. You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under the License
 * is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express
 * or implied.
 *
 * See the License for the specific language governing permissions and limitations under the
 * License.
 */
package com.percussion.xml;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNotSame;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.utils.tools.IPSUtilsConstants;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.StringReader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

/** This file contains tests for both the document builder and the tree walker. */
public class PSXmlDocumentBuilderTest {
  public PSXmlDocumentBuilderTest() {}

  @Test
  public void testCreateBooksWithDtd() throws IOException, org.xml.sax.SAXException {
    internalTestBooks(true);
  }

  @Test
  public void testCreateBooksWithoutDtd() throws IOException, org.xml.sax.SAXException {
    internalTestBooks(false);
  }

  /**
   * Regression test for code-scanning alert #667 ({@code java/xxe}): this utility intentionally
   * supports DTD-bearing CMS documents (see {@link #testCreateBooksWithDtd}), but external entities
   * must never be resolved. Builders come from {@code PSSecureXMLUtils} with {@code
   * secureWithDtd()} (external general/parameter entities hard-disabled, entity expansion off) and a
   * catalog-only {@code EntityResolver} (empty source for anything not in the XML catalog), so the
   * secret file behind the external entity must not appear in the parsed document.
   */
  @Test
  public void testExternalEntityIsNotResolved(@TempDir Path tempDir)
      throws IOException, org.xml.sax.SAXException {
    Path secret = tempDir.resolve("secret.txt");
    Files.writeString(secret, "XXE_SECRET_MUST_NOT_LEAK");
    String payload =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<!DOCTYPE BookList ["
            + "<!ELEMENT BookList (Book*)>"
            + "<!ELEMENT Book (title)>"
            + "<!ELEMENT title (#PCDATA)>"
            + "<!ENTITY xxe SYSTEM \""
            + secret.toUri()
            + "\">]>"
            + "<BookList><Book><title>&xxe;</title></Book></BookList>";

    Document doc = PSXmlDocumentBuilder.createXmlDocument(new StringReader(payload), false);

    assertNotNull(doc);
    assertFalse(
        doc.getDocumentElement().getTextContent().contains("XXE_SECRET_MUST_NOT_LEAK"),
        "external entity must not be resolved into the parsed document");
  }

  protected void internalTestBooks(boolean withDtd) throws IOException, org.xml.sax.SAXException {
    StringBuilder buf = new StringBuilder();

    if (withDtd) buf.append(ms_bookListDtd);

    buf.append("<BookList>\n");
    for (int i = 0; i < m_books.size(); i++) {
      buf.append(m_books.get(i).toXmlString());
    }
    buf.append("</BookList>");
    StringReader docStringReader = new StringReader(buf.toString());
    Document doc;
    if (withDtd) doc = PSXmlDocumentBuilder.createXmlDocument(docStringReader, true);
    else doc = PSXmlDocumentBuilder.createXmlDocument(docStringReader, false);

    PSXmlTreeWalker walker = new PSXmlTreeWalker(doc);

    assertEquals(
        walker.getCurrent(),
        doc.getDocumentElement(),
        "the root should be the initial current node");

    int i = 0;
    for (Element el = walker.getNextElement("Book", PSXmlTreeWalker.GET_NEXT_ALLOW_CHILDREN);
        el != null;
        el = walker.getNextElement("Book", PSXmlTreeWalker.GET_NEXT_ALLOW_SIBLINGS)) {
      String title = walker.getElementData("title", false);
      String isbn = walker.getElementData("isbn", false);

      Element authorEl = walker.getNextElement("author", PSXmlTreeWalker.GET_NEXT_ALLOW_CHILDREN);
      String author = PSXmlTreeWalker.getElementData(authorEl);
      String authorId = authorEl.getAttribute("id");

      assertEquals(new Book(title, isbn, author, authorId), m_books.get(i++));

      // pop
      walker.setCurrent(el);
    }
    assertEquals(i, m_books.size(), "Did we get all the books?");

    performSerialization(doc);
  }

  public void performSerialization(Document doc) throws IOException, org.xml.sax.SAXException {
    // write it out, read it back in
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    PSXmlDocumentBuilder.write(doc, out);
    byte[] bytes = out.toByteArray();
    ByteArrayInputStream in = new ByteArrayInputStream(bytes);

    Document serDoc = PSXmlDocumentBuilder.createXmlDocument(in, false);

    // then write out what we read in
    out = new ByteArrayOutputStream();
    PSXmlDocumentBuilder.write(serDoc, out);
    bytes = out.toByteArray();
    in = new ByteArrayInputStream(bytes);

    Document serDoc2 = PSXmlDocumentBuilder.createXmlDocument(in, false);

    assertDocEquals(serDoc, serDoc2);
  }

  @Test
  public void testCopyTree() throws Exception {
    StringReader r = new StringReader("<document><a><b/></a></document>");
    Document d = PSXmlDocumentBuilder.createXmlDocument();
    Document td = PSXmlDocumentBuilder.createXmlDocument(r, false);
    d.appendChild(d.createElement("document"));
    NodeList nl = td.getDocumentElement().getElementsByTagName("a");
    Node n = PSXmlDocumentBuilder.copyTree(d, d.getDocumentElement(), nl.item(0), true);
    assertDocEquals(d, td);
    assertNotNull(n);
    assertNotSame(n, nl.item(0));
    // Test null handling
    n = PSXmlDocumentBuilder.copyTree(d, d.getDocumentElement(), null, false);
    assertNull(n);
  }

  @Test
  @SuppressWarnings("deprecation")
  public void testRemoveElementDeprecatedAndCurrent() {
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    Element root = doc.createElement("root");
    doc.appendChild(root);
    Element child = doc.createElement("child");
    root.appendChild(child);
    assertEquals(1, root.getChildNodes().getLength());

    // Deprecated two-arg form still delegates to removeElement(Element)
    PSXmlDocumentBuilder.removeElement(doc, child);
    assertEquals(0, root.getChildNodes().getLength());

    Element child2 = doc.createElement("child2");
    root.appendChild(child2);
    PSXmlDocumentBuilder.removeElement(child2);
    assertEquals(0, root.getChildNodes().getLength());
  }

  // recursive document comparison (DOM nodes do not implement value equality on their own)
  public void assertDocEquals(Document a, Document b) {
    assertNotNull(a);
    assertNotNull(b);
    assertNotNull(a.getDocumentElement());
    assertNotNull(b.getDocumentElement());
    assertDocNodeEquals(a.getDocumentElement(), b.getDocumentElement());
  }

  /**
   * Compares two DOM nodes structurally, ignoring whitespace-only text nodes so formatting
   * indentation differences introduced by a serialize/parse round trip do not fail the comparison.
   */
  private void assertDocNodeEquals(Node expected, Node actual) {
    assertEquals(expected.getNodeType(), actual.getNodeType());
    assertEquals(expected.getNodeName(), actual.getNodeName());
    if (expected.getNodeType() == Node.ELEMENT_NODE) {
      assertAttrs(expected.getAttributes(), actual.getAttributes());
      List<Node> expectedChildren = significantChildren(expected);
      List<Node> actualChildren = significantChildren(actual);
      assertEquals(
          expectedChildren.size(),
          actualChildren.size(),
          "child count differs for element " + expected.getNodeName());
      for (int i = 0; i < expectedChildren.size(); i++) {
        assertDocNodeEquals(expectedChildren.get(i), actualChildren.get(i));
      }
    } else if (expected.getNodeType() == Node.TEXT_NODE
        || expected.getNodeType() == Node.CDATA_SECTION_NODE
        || expected.getNodeType() == Node.COMMENT_NODE) {
      assertEquals(expected.getNodeValue(), actual.getNodeValue());
    }
  }

  private static List<Node> significantChildren(Node parent) {
    List<Node> children = new ArrayList<Node>();
    NodeList nodes = parent.getChildNodes();
    for (int i = 0; i < nodes.getLength(); i++) {
      Node child = nodes.item(i);
      if (child.getNodeType() == Node.TEXT_NODE && child.getNodeValue().trim().isEmpty()) {
        continue;
      }
      children.add(child);
    }
    return children;
  }

  // attributes comparison
  public void assertAttrs(NamedNodeMap a, NamedNodeMap b) {
    // make a copy of all the A attributes, then ensure they
    // map 1:1 to the B attributes
    HashMap<String, String> aNodes = new HashMap<String, String>();
    for (int i = 0; i < a.getLength(); i++) {
      Attr att = (Attr) a.item(i);
      aNodes.put(att.getName(), att.getValue());
    }

    for (int i = 0; i < b.getLength(); i++) {
      Attr att = (Attr) b.item(i);
      String aVal = aNodes.remove(att.getName());
      assertTrue(aVal != null);
      assertEquals(aVal, att.getValue());
    }

    assertEquals(aNodes.size(), 0);
  }

  @BeforeEach
  public void setUp() {
    m_books = new ArrayList<Book>();
    m_books.add(new Book("\"The Power and the Glory\"", "12345'6789'", "&Graham \"Greene", "1"));
    m_books.add(new Book("Our Man in Havana", "223456<789>", "Graham Greene", "1"));
    m_books.add(new Book("The Man Within", "323456789", "Graham Greene", "1"));
    m_books.add(new Book("<The Inhe<<ri>tor>>s", "423&4567'\"89", "William Golding", "2"));
    m_books.add(new Book("The Honourable Schoolboy", "523456789", "John le Carre", "3"));
    m_books.add(
        new Book("All Quiet on the Western Front", "623456789", "Erich Maria Remarque", "4"));
  }

  private static final String ms_bookListDtd =
      "<?xml version=\"1.0\" encoding=\""
          + IPSUtilsConstants.RX_STANDARD_ENC
          + "\" standalone=\"yes\" ?>\n"
          + "<!DOCTYPE BookList [\n"
          + "\t<!ELEMENT BookList (Book*)>\n"
          + "\t<!ELEMENT Book (title, isbn, author)>\n"
          + "\t<!ELEMENT title (#PCDATA)>\n"
          + "\t<!ELEMENT isbn (#PCDATA)>\n"
          + "\t<!ELEMENT author (#PCDATA)>\n"
          + "\t<!ATTLIST author id CDATA #REQUIRED>\n"
          + "]>";

  private ArrayList<Book> m_books;

  protected class Book implements Comparable<Book> {
    public Book(String title, String isbn, String author, String authorId) {
      m_title = title;
      m_isbn = isbn;
      m_author = author;
      m_authorId = authorId;
    }

    @Override
    public boolean equals(Object o) {
      if (this == o) return true;
      if (!(o instanceof Book)) return false;
      Book book = (Book) o;
      return Objects.equals(m_title, book.m_title)
          && Objects.equals(m_isbn, book.m_isbn)
          && Objects.equals(m_author, book.m_author)
          && Objects.equals(m_authorId, book.m_authorId);
    }

    @Override
    public int hashCode() {
      return Objects.hash(m_title, m_isbn, m_author, m_authorId);
    }

    @Override
    public int compareTo(Book b) {
      int compare = m_title.compareTo(b.m_title);
      if (compare != 0) return compare;
      compare = m_isbn.compareTo(b.m_isbn);
      if (compare != 0) return compare;
      compare = m_authorId.compareTo(b.m_authorId);
      if (compare != 0) return compare;
      compare = m_author.compareTo(b.m_author);
      if (compare != 0) return compare;
      return 0;
    }

    public String toXmlString() {
      StringBuilder buf = new StringBuilder("<Book>\n\t<title>");
      buf.append(PSXmlTreeWalker.convertToXmlEntities(m_title));
      buf.append("</title>\n");
      buf.append("\t<isbn>");
      buf.append(PSXmlTreeWalker.convertToXmlEntities(m_isbn));
      buf.append("</isbn>\n");
      buf.append("\t<author id=\"");
      buf.append(PSXmlTreeWalker.convertToXmlEntities(m_authorId));
      buf.append("\">");
      buf.append(PSXmlTreeWalker.convertToXmlEntities(m_author));
      buf.append("</author>\n</Book>");
      return buf.toString();
    }

    private String m_title;
    private String m_isbn;
    private String m_author;
    private String m_authorId;
  }
}
