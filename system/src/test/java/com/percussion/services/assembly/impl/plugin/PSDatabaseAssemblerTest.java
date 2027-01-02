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
package com.percussion.services.assembly.impl.plugin;

import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import com.percussion.services.assembly.IPSAssemblyResult;
import com.percussion.services.assembly.IPSAssemblyService;
import com.percussion.services.assembly.PSAssemblyServiceLocator;
import com.percussion.services.assembly.data.PSAssemblyTemplate;
import com.percussion.services.assembly.data.PSAssemblyWorkItem;
import com.percussion.utils.jexl.PSJexlEvaluator;
import com.percussion.utils.tools.PSBaseXmlConfigTest;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileWriter;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.stream.StreamResult;
import javax.xml.transform.stream.StreamSource;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

/**
 * Test the db assembly plugin
 *
 * @author dougrand
 */
public class PSDatabaseAssemblerTest extends PSBaseXmlConfigTest {
  private static File ms_test =
      new File("UnitTestResources/com/percussion/tablefactory/multichild.xml");

  private static File ms_test_out =
      new File("UnitTestResources/com/percussion/tablefactory/multichild_out.xml");

  // (Removed unused static assembly-service lookup: it required a live Spring context at class
  // init and prevented JUnit Platform discovery of this class entirely, #9973.)

  /**
   * @throws Exception
   */
  public void testDBAssembly() throws Exception {
    DocumentBuilderFactory f =
        PSSecureXMLUtils.getSecuredDocumentBuilderFactory(
            new PSXmlSecurityOptions(true, true, true, false, true, false));

    DocumentBuilder builder = f.newDocumentBuilder();

    Document doc = builder.parse(ms_test);

    PSJexlEvaluator bindings = setupBindings(doc);

    PSDatabaseAssembler dbassembler = new PSDatabaseAssembler();
    IPSAssemblyResult item = new PSAssemblyWorkItem();
    PSAssemblyTemplate tempt = new PSAssemblyTemplate();
    tempt.setTemplate(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<tabledefset>\n"
            + "  <tabledef allowSchemaChanges=\"n\" alter=\"n\" create=\"y\" delolddata=\"n\""
            + " isView=\"n\" name=\"TEST_PARENT\">\n"
            + "     <rowdef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"CONTENTID\">\n"
            + "           <jdbctype>INTEGER</jdbctype>\n"
            + "           <allowsnull>no</allowsnull>\n"
            + "        </columndef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"TITLE\">\n"
            + "           <jdbctype>VARCHAR</jdbctype>\n"
            + "           <size>50</size>\n"
            + "           <allowsnull>yes</allowsnull>\n"
            + "        </columndef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"BODY\">\n"
            + "           <jdbctype>CLOB</jdbctype>\n"
            + "           <allowsnull>yes</allowsnull>\n"
            + "        </columndef>         \n"
            + "     </rowdef>\n"
            + "     <primarykey action=\"c\">\n"
            + "        <name>CONTENTID</name>\n"
            + "     </primarykey>\n"
            + "  </tabledef>\n"
            + "  <tabledef allowSchemaChanges=\"n\" alter=\"n\" create=\"y\" delolddata=\"n\""
            + " isView=\"n\" name=\"TEST_CHILD1\">\n"
            + "     <rowdef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"CONTENTID\">\n"
            + "           <jdbctype>INTEGER</jdbctype>\n"
            + "           <allowsnull>no</allowsnull>\n"
            + "        </columndef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"ROWID\">\n"
            + "           <jdbctype>INTEGER</jdbctype>\n"
            + "           <allowsnull>no</allowsnull>\n"
            + "        </columndef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"DESCRIPTION\">\n"
            + "           <jdbctype>VARCHAR</jdbctype>\n"
            + "           <size>50</size>\n"
            + "           <allowsnull>yes</allowsnull>\n"
            + "        </columndef>\n"
            + "     </rowdef>\n"
            + "     <primarykey action=\"c\">\n"
            + "        <name>ROWID</name>\n"
            + "     </primarykey>\n"
            + "     <foreignkey action=\"c\">\n"
            + "        <fkColumn>\n"
            + "           <name>CONTENTID</name>\n"
            + "           <externalTable>TEST_PARENT</externalTable>\n"
            + "           <externalColumn>CONTENTID</externalColumn>\n"
            + "        </fkColumn>\n"
            + "     </foreignkey>\n"
            + "  </tabledef>\n"
            + "  <tabledef allowSchemaChanges=\"n\" alter=\"n\" create=\"y\" delolddata=\"n\""
            + " isView=\"n\" name=\"TEST_CHILD2\">\n"
            + "     <rowdef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"CONTENTID\">\n"
            + "           <jdbctype>INTEGER</jdbctype>\n"
            + "           <allowsnull>no</allowsnull>\n"
            + "        </columndef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"ROWID\">\n"
            + "           <jdbctype>INTEGER</jdbctype>\n"
            + "           <allowsnull>no</allowsnull>\n"
            + "        </columndef>\n"
            + "        <columndef action=\"c\" limitSizeForIndex=\"n\" name=\"REGION\">\n"
            + "           <jdbctype>INTEGER</jdbctype>\n"
            + "           <allowsnull>yes</allowsnull>\n"
            + "        </columndef>\n"
            + "     </rowdef>\n"
            + "     <primarykey action=\"c\">\n"
            + "        <name>ROWID</name>\n"
            + "     </primarykey>\n"
            + "     <foreignkey action=\"c\">\n"
            + "        <fkColumn>\n"
            + "           <name>CONTENTID</name>\n"
            + "           <externalTable>TEST_PARENT</externalTable>\n"
            + "           <externalColumn>CONTENTID</externalColumn>\n"
            + "        </fkColumn>\n"
            + "     </foreignkey>\n"
            + "  </tabledef>\n"
            + "</tabledefset>");

    bindings.bind("$sys.template", tempt.getTemplate());
    item.setBindings(bindings.getVars());
    item.setTemplate(tempt);
    IPSAssemblyResult result = dbassembler.assembleSingle(item);

    String resultstring = new String(result.getResultData());

    File temp = getTempXmlFile();
    FileWriter w = new FileWriter(temp);
    w.write(resultstring);
    w.close();

    compareXmlDocs(ms_test_out, temp);

    deleteTmpFiles();
  }

  /**
   * Preview transform must not create a SAX parser for a stream source (#9973): on the webapp
   * classpath the JAXP SAXParserFactory default is the Xerces-backed {@code
   * com.percussion.xml.PSSaxParserFactoryImpl} (jetty defaults jvm.ini), and JDK XSLTC then dies
   * with a ClassCastException on the JAXP security-manager property. The production code parses
   * to DOM and transforms a DOMSource instead (peer sites PSActionSet/PSXdTransformDom do the
   * same). The stylesheet is compiled before the production SAX factory property is installed so
   * the test isolates the source-transform stage the fix changes.
   */
  @Test
  public void testTransformPreviewDocumentFromDomSource() throws Exception {
    String xsl =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<xsl:stylesheet version=\"1.0\" xmlns:xsl=\"http://www.w3.org/1999/XSL/Transform\">"
            + "<xsl:output method=\"text\"/>"
            + "<xsl:template match=\"/datapublisher/tabledataset\">"
            + "<xsl:value-of select=\".\"/>"
            + "</xsl:template></xsl:stylesheet>";
    var templates =
        PSSecureXMLUtils.getSecuredStylesheetTransformerFactory()
            .newTemplates(new StreamSource(new StringReader(xsl)));

    String previous = System.getProperty("javax.xml.parsers.SAXParserFactory");
    try {
      System.setProperty(
          "javax.xml.parsers.SAXParserFactory", "com.percussion.xml.PSSaxParserFactoryImpl");
      var out = new ByteArrayOutputStream();
      // PSAssemblerBase static init resolves the assembly service through the locator; stub it
      // (peer pattern: PSNavonLandingPageUrlTest) so loading PSDatabaseAssembler needs no Spring
      // context in this plain unit fork.
      try (var locator = mockStatic(PSAssemblyServiceLocator.class)) {
        when(PSAssemblyServiceLocator.getAssemblyService())
            .thenReturn(mock(IPSAssemblyService.class));
        PSDatabaseAssembler.transformPreviewDocument(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                + "<datapublisher><tabledataset>hello-preview</tabledataset></datapublisher>",
            templates.newTransformer(),
            new StreamResult(out));
      }
      assertTrue(
          out.toString(StandardCharsets.UTF_8).contains("hello-preview"),
          out.toString(StandardCharsets.UTF_8));
    } finally {
      if (previous == null) {
        System.clearProperty("javax.xml.parsers.SAXParserFactory");
      } else {
        System.setProperty("javax.xml.parsers.SAXParserFactory", previous);
      }
    }
  }

  private PSJexlEvaluator setupBindings(Document doc) {
    PSJexlEvaluator eval = new PSJexlEvaluator();

    Element el = doc.getDocumentElement();
    eval.bind("$db.database", el.getAttribute("dbname"));
    eval.bind("$db.drivertype", el.getAttribute("drivertype"));
    eval.bind("$db.origin", el.getAttribute("origin"));
    eval.bind("$db.resource", el.getAttribute("resourceName"));

    NodeList tables = doc.getElementsByTagName("table");
    // Only one
    processTable(tables.item(0), -1, eval);

    return eval;
  }

  private void processTable(Node el, int index, PSJexlEvaluator eval) {
    NodeList children = el.getChildNodes();
    int count = children.getLength();
    int childindex = 0;
    int rowindex = 0;

    String name = ((Element) el).getAttribute("name");
    if (index < 0) eval.bind("$db.parent", name);
    else eval.bind("$db.child[" + index + "]", name);

    for (int i = 0; i < count; i++) {
      Node child = children.item(i);
      if (!(child instanceof Element)) continue;
      String elname = child.getNodeName();
      if (elname.equals("row")) {
        NodeList columns = child.getChildNodes();
        int colcount = columns.getLength();
        for (int j = 0; j < colcount; j++) {
          Node col = columns.item(j);
          if (!(col instanceof Element)) continue;
          Element colel = (Element) col;

          String colelname = col.getNodeName();

          if (colelname.equals("column")) {
            String columnname = colel.getAttribute("name");
            String colvalue = colel.getTextContent().trim();
            if (index < 0) {
              eval.bind("$row." + columnname, colvalue);
            } else {
              eval.bind("$child[" + index + "]." + columnname + "[" + rowindex + "]", colvalue);
            }
          } else if (colelname.equals("childtable")) {
            processTable(col, childindex++, eval);
          }
        }
        rowindex++;
      }
    }
  }

  @Override
  protected String getFilePrefix() {
    return "dbassembler";
  }
}
