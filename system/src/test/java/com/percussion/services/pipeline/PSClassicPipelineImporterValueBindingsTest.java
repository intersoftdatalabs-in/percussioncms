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

package com.percussion.services.pipeline;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.percussion.services.pipeline.model.PipelineIrDocument;
import com.percussion.services.pipeline.model.SelectorStageIr;
import com.percussion.services.pipeline.model.WhereClauseIr;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Classic where-clause replacement values import to executable expanded bindings (#8351):
 * cookies, CGI variables, user context, and CMS item status map to their dedicated IR kinds
 * (not inventory-only {@code OTHER}); a multi-valued HTML parameter under {@code IN} imports as
 * {@code COLLECTION}; numeric literals carry {@code NUMBER} typed coercion.
 */
@DisplayName("Classic pipeline where-clause value bindings import (#8351)")
class PSClassicPipelineImporterValueBindingsTest {

  private static final String CLASSIC_XML =
      """
      <?xml version="1.0" encoding="utf-8"?>
      <PSXApplication id="0" enabled="yes" hidden="no" startPriority="0" version="2.0">
        <name>classic_value_bindings</name>
        <requestRoot>classic_value_bindings</requestRoot>
        <PSXDataSet id="1">
          <name>items</name>
          <PSXQueryPipe id="2">
            <name>qpipe</name>
            <PSXDataSelector id="30" method="whereClause" unique="no">
              <WhereClauses>
                <PSXWhereClause id="0" omitWhenNull="no">
                  <PSXConditional id="0">
                    <variable>
                      <PSXBackEndColumn id="0">
                        <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                        <column>OWNER</column>
                        <columnAlias />
                      </PSXBackEndColumn>
                    </variable>
                    <operator>=</operator>
                    <value>
                      <PSXUserContext id="0"><name>user/name</name></PSXUserContext>
                    </value>
                    <boolean>AND</boolean>
                  </PSXConditional>
                </PSXWhereClause>
                <PSXWhereClause id="1" omitWhenNull="no">
                  <PSXConditional id="1">
                    <variable>
                      <PSXBackEndColumn id="0">
                        <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                        <column>TYPE</column>
                        <columnAlias />
                      </PSXBackEndColumn>
                    </variable>
                    <operator>=</operator>
                    <value>
                      <PSXCgiVariable id="0"><name>HTTP_X_QA_TYPE</name></PSXCgiVariable>
                    </value>
                    <boolean>AND</boolean>
                  </PSXConditional>
                </PSXWhereClause>
                <PSXWhereClause id="2" omitWhenNull="no">
                  <PSXConditional id="2">
                    <variable>
                      <PSXBackEndColumn id="0">
                        <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                        <column>NAME</column>
                        <columnAlias />
                      </PSXBackEndColumn>
                    </variable>
                    <operator>=</operator>
                    <value>
                      <PSXCookie id="0"><name>qa_name</name></PSXCookie>
                    </value>
                    <boolean>AND</boolean>
                  </PSXConditional>
                </PSXWhereClause>
                <PSXWhereClause id="3" omitWhenNull="no">
                  <PSXConditional id="3">
                    <variable>
                      <PSXBackEndColumn id="0">
                        <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                        <column>STATEID</column>
                        <columnAlias />
                      </PSXBackEndColumn>
                    </variable>
                    <operator>=</operator>
                    <value>
                      <PSXContentItemStatus id="0"><name>CONTENTSTATUS.STATEID</name></PSXContentItemStatus>
                    </value>
                    <boolean>AND</boolean>
                  </PSXConditional>
                </PSXWhereClause>
                <PSXWhereClause id="4" omitWhenNull="no">
                  <PSXConditional id="4">
                    <variable>
                      <PSXBackEndColumn id="0">
                        <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                        <column>NAME</column>
                        <columnAlias />
                      </PSXBackEndColumn>
                    </variable>
                    <operator>IN</operator>
                    <value>
                      <PSXHtmlParameter id="0"><name>names</name></PSXHtmlParameter>
                    </value>
                    <boolean>AND</boolean>
                  </PSXConditional>
                </PSXWhereClause>
                <PSXWhereClause id="5" omitWhenNull="no">
                  <PSXConditional id="5">
                    <variable>
                      <PSXBackEndColumn id="0">
                        <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                        <column>LOOKUPVALUE</column>
                        <columnAlias />
                      </PSXBackEndColumn>
                    </variable>
                    <operator>=</operator>
                    <value>
                      <PSXNumericLiteral id="0"><number>99</number><format>0</format></PSXNumericLiteral>
                    </value>
                    <boolean>AND</boolean>
                  </PSXConditional>
                </PSXWhereClause>
              </WhereClauses>
              <Sorting/>
              <nativeStatement/>
              <Caching enabled="no"/>
            </PSXDataSelector>
          </PSXQueryPipe>
        </PSXDataSet>
      </PSXApplication>
      """;

  @Test
  void importClassic_mapsExpandedValueKinds() throws Exception {
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(CLASSIC_XML.getBytes(StandardCharsets.UTF_8)));

    SelectorStageIr selector = doc.findResource("items").getStages().getSelector();
    assertNotNull(selector);
    List<WhereClauseIr> clauses = selector.getWhereClauses();
    assertEquals(6, clauses.size());

    assertEquals(WhereClauseIr.KIND_USER_CONTEXT, clauses.get(0).getRightKind());
    assertEquals("user/name", clauses.get(0).getRight());

    assertEquals(WhereClauseIr.KIND_HEADER, clauses.get(1).getRightKind());
    // Classic CGI HTTP_* names normalize to servlet header names (#8351 agy BLOCK 1).
    assertEquals("X-Qa-Type", clauses.get(1).getRight());

    assertEquals(WhereClauseIr.KIND_COOKIE, clauses.get(2).getRightKind());
    assertEquals("qa_name", clauses.get(2).getRight());

    assertEquals(WhereClauseIr.KIND_CMS_ITEM_STATUS, clauses.get(3).getRightKind());
    assertEquals("CONTENTSTATUS.STATEID", clauses.get(3).getRight());

    assertEquals(WhereClauseIr.KIND_COLLECTION, clauses.get(4).getRightKind());
    assertEquals("IN", clauses.get(4).getOperator());
    assertEquals("names", clauses.get(4).getRight());

    assertEquals(WhereClauseIr.KIND_LITERAL, clauses.get(5).getRightKind());
    assertEquals(WhereClauseIr.TYPE_NUMBER, clauses.get(5).getValueType());
    assertEquals("99", clauses.get(5).getRight());

    // IR JSON round-trip preserves the expanded bindings.
    PipelineIrDocument decoded =
        PSPipelineIrJsonCodec.fromJson(PSPipelineIrJsonCodec.toJson(doc));
    assertEquals(doc, decoded);
  }

  @Test
  void importClassic_formattedLiteralsImportCanonicalValues() throws Exception {
    String xml =
        """
        <?xml version="1.0" encoding="utf-8"?>
        <PSXApplication id="0" enabled="yes" hidden="no" startPriority="0" version="2.0">
          <name>classic_formatted_literals</name>
          <requestRoot>classic_formatted_literals</requestRoot>
          <PSXDataSet id="1">
            <name>items</name>
            <PSXQueryPipe id="2">
              <name>qpipe</name>
              <PSXDataSelector id="30" method="whereClause" unique="no">
                <WhereClauses>
                  <PSXWhereClause id="0" omitWhenNull="no">
                    <PSXConditional id="0">
                      <variable>
                        <PSXBackEndColumn id="0">
                          <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                          <column>LOOKUPVALUE</column>
                          <columnAlias />
                        </PSXBackEndColumn>
                      </variable>
                      <operator>=</operator>
                      <value>
                        <PSXNumericLiteral id="0"><number>1,000.50</number><format>#,##0.00</format></PSXNumericLiteral>
                      </value>
                      <boolean>AND</boolean>
                    </PSXConditional>
                  </PSXWhereClause>
                  <PSXWhereClause id="1" omitWhenNull="no">
                    <PSXConditional id="1">
                      <variable>
                        <PSXBackEndColumn id="0">
                          <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                          <column>CREATED</column>
                          <columnAlias />
                        </PSXBackEndColumn>
                      </variable>
                      <operator>=</operator>
                      <value>
                        <PSXDateLiteral id="0"><date>01/15/2026</date><format>MM/dd/yyyy</format></PSXDateLiteral>
                      </value>
                      <boolean>AND</boolean>
                    </PSXConditional>
                  </PSXWhereClause>
                </WhereClauses>
                <Sorting/>
                <nativeStatement/>
                <Caching enabled="no"/>
              </PSXDataSelector>
            </PSXQueryPipe>
          </PSXDataSet>
        </PSXApplication>
        """;
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));

    List<WhereClauseIr> clauses = doc.findResource("items").getStages().getSelector()
        .getWhereClauses();
    assertEquals(2, clauses.size());
    // Grouped classic format canonicalizes to a plain NUMBER string (#8351 agy BLOCK 2).
    assertEquals(WhereClauseIr.TYPE_NUMBER, clauses.get(0).getValueType());
    assertEquals("1000.5", clauses.get(0).getRight());
    // Non-ISO classic date format canonicalizes to an ISO instant on 2026-01-15 in the
    // JVM default zone (timezone-independent assertion, #8351 agy round 3).
    assertEquals(WhereClauseIr.TYPE_DATE, clauses.get(1).getValueType());
    assertEquals(
        java.time.LocalDate.of(2026, 1, 15),
        java.time.Instant.parse(clauses.get(1).getRight())
            .atZone(java.time.ZoneId.systemDefault())
            .toLocalDate());
  }

  @Test
  void importClassic_mapsScalarParamTextLiteralAndCollectionBinding() throws Exception {
    String xml =
        """
        <?xml version="1.0" encoding="utf-8"?>
        <PSXApplication id="0" enabled="yes" hidden="no" startPriority="0" version="2.0">
          <name>classic_scalar_operands</name>
          <requestRoot>classic_scalar_operands</requestRoot>
          <PSXDataSet id="1">
            <name>items</name>
            <PSXQueryPipe id="2">
              <name>qpipe</name>
              <PSXDataSelector id="30" method="whereClause" unique="no">
                <WhereClauses>
                  <PSXWhereClause id="0" omitWhenNull="no">
                    <PSXConditional id="0">
                      <variable>
                        <PSXBackEndColumn id="0">
                          <tableAlias>PSX_ADMINLOOKUP</tableAlias>
                          <column>OWNER</column>
                          <columnAlias />
                        </PSXBackEndColumn>
                      </variable>
                      <operator>=</operator>
                      <value>
                        <PSXSingleHtmlParameter id="0"><name>p_single</name></PSXSingleHtmlParameter>
                      </value>
                      <boolean>AND</boolean>
                    </PSXConditional>
                  </PSXWhereClause>
                  <PSXWhereClause id="1" omitWhenNull="no">
                    <PSXConditional id="1">
                      <variable>
                        <PSXBackEndColumn id="0">
                          <tableAlias>T</tableAlias>
                          <column>NAME</column>
                          <columnAlias />
                        </PSXBackEndColumn>
                      </variable>
                      <operator>=</operator>
                      <value>
                        <PSXHtmlParameter id="0"><name>scalar</name></PSXHtmlParameter>
                      </value>
                      <boolean>AND</boolean>
                    </PSXConditional>
                  </PSXWhereClause>
                  <PSXWhereClause id="2" omitWhenNull="no">
                    <PSXConditional id="2">
                      <variable>
                        <PSXBackEndColumn id="0">
                          <tableAlias>T</tableAlias>
                          <column>NOTE</column>
                          <columnAlias />
                        </PSXBackEndColumn>
                      </variable>
                      <operator>=</operator>
                      <value>
                        <PSXTextLiteral id="0"><text>hello</text></PSXTextLiteral>
                      </value>
                      <boolean>AND</boolean>
                    </PSXConditional>
                  </PSXWhereClause>
                  <PSXWhereClause id="3" omitWhenNull="no">
                    <PSXConditional id="3">
                      <variable>
                        <PSXBackEndColumn id="0">
                          <tableAlias>T</tableAlias>
                          <column>TAG</column>
                          <columnAlias />
                        </PSXBackEndColumn>
                      </variable>
                      <operator>NOT IN</operator>
                      <value>
                        <PSXHtmlParameter id="0"><name>multi</name></PSXHtmlParameter>
                      </value>
                      <boolean>AND</boolean>
                    </PSXConditional>
                  </PSXWhereClause>
                </WhereClauses>
                <Sorting/>
                <nativeStatement/>
                <Caching enabled="no"/>
              </PSXDataSelector>
            </PSXQueryPipe>
          </PSXDataSet>
        </PSXApplication>
        """;
    PipelineIrDocument doc =
        PSClassicPipelineImporter.importFromXml(
            new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8)));

    List<WhereClauseIr> clauses =
        doc.findResource("items").getStages().getSelector().getWhereClauses();
    assertEquals(4, clauses.size());

    // Single-valued HTML parameter keeps PARAM with the alias-qualified column left operand.
    assertEquals(WhereClauseIr.KIND_COLUMN, clauses.get(0).getLeftKind());
    assertEquals("PSX_ADMINLOOKUP.OWNER", clauses.get(0).getLeft());
    assertEquals(WhereClauseIr.KIND_PARAM, clauses.get(0).getRightKind());
    assertEquals("p_single", clauses.get(0).getRight());

    // Scalar HTML parameter keeps PARAM; IN/NOT IN imports as COLLECTION.
    assertEquals(WhereClauseIr.KIND_PARAM, clauses.get(1).getRightKind());
    assertEquals("scalar", clauses.get(1).getRight());
    assertEquals("T.NAME", clauses.get(1).getLeft());
    assertEquals(WhereClauseIr.KIND_COLLECTION, clauses.get(3).getRightKind());
    assertEquals("multi", clauses.get(3).getRight());

    assertEquals(WhereClauseIr.KIND_LITERAL, clauses.get(2).getRightKind());
    assertEquals("hello", clauses.get(2).getRight());
    assertNull(clauses.get(2).getValueType());
  }
}
