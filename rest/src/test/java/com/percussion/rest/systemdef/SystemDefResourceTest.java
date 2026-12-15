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

package com.percussion.rest.systemdef;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.contenttypes.ContentTypeControlProperty;
import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriInfo;
import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

@Tag("UnitTest")
public class SystemDefResourceTest {

  private ISystemDefAdaptor adaptor;
  private SystemDefResource resource;

  @BeforeEach
  public void setUp() {
    adaptor = mock(ISystemDefAdaptor.class);
    resource = new SystemDefResource(adaptor);
    UriInfo uriInfo = mock(UriInfo.class);
    when(uriInfo.getBaseUri()).thenReturn(URI.create("http://localhost/services/"));
    resource.setUriInfo(uriInfo);
  }

  @Test
  public void getSystemDefDelegatesToAdaptor() {
    SystemDefDetail d = new SystemDefDetail();
    d.setFieldCount(3);
    when(adaptor.getSystemDef(any())).thenReturn(d);

    assertEquals(3, resource.getSystemDef().getFieldCount());
    verify(adaptor).getSystemDef(any());
  }

  @Test
  public void getSystemDefWrapsFailuresAs500() {
    IllegalStateException boom = new IllegalStateException("object store down");
    when(adaptor.getSystemDef(any())).thenThrow(boom);

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSystemDef());
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void getSystemDefWithoutInjectionFailsWithDiagnostic() {
    SystemDefResource bare = new SystemDefResource();
    WebApplicationException ex = assertThrows(WebApplicationException.class, bare::getSystemDef);
    assertEquals(500, ex.getResponse().getStatus());
    assertInstanceOf(IllegalStateException.class, ex.getCause());
  }

  @Test
  public void getSystemDefForbiddenWhenNotAdmin() {
    when(adaptor.getSystemDef(any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));

    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getSystemDef());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateSystemDefDelegatesToAdaptor() {
    SystemDefDetail body = new SystemDefDetail();
    SystemDefDetail updated = new SystemDefDetail();
    updated.setFieldCount(2);
    when(adaptor.updateSystemDef(any(), any())).thenReturn(updated);

    assertEquals(2, resource.updateSystemDef(body).getFieldCount());
    verify(adaptor).updateSystemDef(any(), eq(body));
  }

  @Test
  public void updateSystemDefInvalidFieldIs400() {
    when(adaptor.updateSystemDef(any(), any()))
        .thenThrow(new IllegalArgumentException("Unknown field: missing"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateSystemDef(new SystemDefDetail()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void updateSystemDefLockConflictIs409() {
    when(adaptor.updateSystemDef(any(), any()))
        .thenThrow(
            new SystemDefDesignLockException("Could not save system definition; locked by other"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateSystemDef(new SystemDefDetail()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void updateSystemDefForbiddenWhenNotAdmin() {
    when(adaptor.updateSystemDef(any(), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateSystemDef(new SystemDefDetail()));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void updateSystemDefWrapsUnexpectedFailures() {
    IllegalStateException boom = new IllegalStateException("design ws down");
    when(adaptor.updateSystemDef(any(), any())).thenThrow(boom);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.updateSystemDef(new SystemDefDetail()));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void mapWriteFailureLockMessageOnIllegalStateIs409() {
    WebApplicationException ex =
        SystemDefResource.mapWriteFailure(new IllegalStateException("object is not locked"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void addFieldDelegatesToAdaptor() {
    SystemDefFieldSummary body = new SystemDefFieldSummary();
    body.setName("sys_custom");
    SystemDefDetail updated = new SystemDefDetail();
    updated.setFieldCount(1);
    when(adaptor.addField(any(), any())).thenReturn(updated);

    assertEquals(1, resource.addField(body).getFieldCount());
    verify(adaptor).addField(any(), eq(body));
  }

  @Test
  public void addFieldInvalidNameIs400() {
    when(adaptor.addField(any(), any()))
        .thenThrow(new IllegalArgumentException("name is required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.addField(new SystemDefFieldSummary()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void addFieldDuplicateIs409() {
    when(adaptor.addField(any(), any()))
        .thenThrow(new WebApplicationException("System field already exists: sys_custom", 409));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.addField(new SystemDefFieldSummary()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void addFieldLockConflictIs409() {
    when(adaptor.addField(any(), any()))
        .thenThrow(
            new SystemDefDesignLockException("Could not save system definition; locked by other"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.addField(new SystemDefFieldSummary()));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void addFieldForbiddenWhenNotAdmin() {
    when(adaptor.addField(any(), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.addField(new SystemDefFieldSummary()));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void addFieldWrapsUnexpectedFailures() {
    IllegalStateException boom = new IllegalStateException("design ws down");
    when(adaptor.addField(any(), any())).thenThrow(boom);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.addField(new SystemDefFieldSummary()));
    assertEquals(500, ex.getResponse().getStatus());
    assertSame(boom, ex.getCause());
  }

  @Test
  public void deleteFieldReturns204() {
    Response out = resource.deleteField("sys_custom");
    assertEquals(204, out.getStatus());
    verify(adaptor).deleteField(any(), eq("sys_custom"));
  }

  @Test
  public void deleteFieldBlankNameIs400() {
    doThrow(new IllegalArgumentException("name is required"))
        .when(adaptor)
        .deleteField(any(), eq(" "));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteField(" "));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void deleteFieldUnknownIs400() {
    doThrow(new IllegalArgumentException("Unknown field: missing"))
        .when(adaptor)
        .deleteField(any(), eq("missing"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteField("missing"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void deleteFieldLockConflictIs409() {
    doThrow(new SystemDefDesignLockException("Could not save system definition; locked by other"))
        .when(adaptor)
        .deleteField(any(), eq("sys_custom"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteField("sys_custom"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void deleteFieldForbiddenWhenNotAdmin() {
    doThrow(new WebApplicationException("Admin role required", 403))
        .when(adaptor)
        .deleteField(any(), eq("sys_custom"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.deleteField("sys_custom"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void getFieldControlPropertiesDelegatesToAdaptor() {
    SystemDefControlProperties envelope = new SystemDefControlProperties();
    envelope.setFieldName("sys_title");
    envelope.setProperties(List.of(new ContentTypeControlProperty("height", "200")));
    when(adaptor.getFieldControlProperties(any(), eq("sys_title"))).thenReturn(envelope);

    SystemDefControlProperties out = resource.getFieldControlProperties("sys_title");
    assertEquals("sys_title", out.getFieldName());
    assertEquals("200", out.getProperties().get(0).getValue());
  }

  @Test
  public void getFieldControlPropertiesNullIs404() {
    when(adaptor.getFieldControlProperties(any(), eq("nope"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getFieldControlProperties("nope"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getFieldControlPropertiesFieldNotFoundIs404() {
    when(adaptor.getFieldControlProperties(any(), eq("nope")))
        .thenThrow(new WebApplicationException("System field not found", 404));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getFieldControlProperties("nope"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getFieldControlPropertiesForbiddenWhenNotAdmin() {
    when(adaptor.getFieldControlProperties(any(), eq("sys_title")))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getFieldControlProperties("sys_title"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldControlPropertiesSuccess() {
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of(new ContentTypeControlProperty("width", "640")));
    SystemDefControlProperties updated = new SystemDefControlProperties();
    updated.setFieldName("sys_title");
    updated.setProperties(List.of(new ContentTypeControlProperty("width", "640")));
    when(adaptor.replaceFieldControlProperties(any(), eq("sys_title"), any())).thenReturn(updated);

    SystemDefControlProperties out =
        resource.replaceFieldControlProperties("sys_title", body);
    assertEquals("640", out.getProperties().get(0).getValue());
  }

  @Test
  public void replaceFieldControlPropertiesRequiresProperties() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.replaceFieldControlProperties(
                    "sys_title", new SystemDefControlProperties()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldControlPropertiesBlankPathNameIs400() {
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    when(adaptor.replaceFieldControlProperties(any(), eq(" "), any()))
        .thenThrow(new IllegalArgumentException("name is required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldControlProperties(" ", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldControlPropertiesLockConflictIs409() {
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    when(adaptor.replaceFieldControlProperties(any(), eq("sys_title"), any()))
        .thenThrow(
            new SystemDefDesignLockException("Could not save system definition; locked by other"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldControlProperties("sys_title", body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldControlPropertiesForbiddenWhenNotAdmin() {
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    when(adaptor.replaceFieldControlProperties(any(), eq("sys_title"), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldControlProperties("sys_title", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldControlPropertiesFieldNotFoundIs404() {
    SystemDefControlProperties body = new SystemDefControlProperties();
    body.setProperties(List.of());
    when(adaptor.replaceFieldControlProperties(any(), eq("nope"), any()))
        .thenThrow(new SystemDefFieldNotFoundException("System field not found"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldControlProperties("nope", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getStylesheetsDelegatesToAdaptor() {
    SystemDefStylesheets envelope = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = new SystemDefCommandHandlerStylesheet();
    row.setCommandHandler("preview");
    row.setHref("file:../sys_resources/stylesheets/activeEdit.xsl");
    envelope.setHandlers(List.of(row));
    when(adaptor.getStylesheets(any())).thenReturn(envelope);

    SystemDefStylesheets out = resource.getStylesheets();
    assertEquals("preview", out.getHandlers().get(0).getCommandHandler());
    verify(adaptor).getStylesheets(any());
  }

  @Test
  public void getStylesheetsDelegatesConditionalHrefAndConditions() {
    SystemDefStylesheets envelope = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = new SystemDefCommandHandlerStylesheet();
    row.setCommandHandler("preview");
    row.setHref("file:../sys_resources/stylesheets/activeEdit.xsl");
    SystemDefConditionalStylesheet cond = new SystemDefConditionalStylesheet();
    cond.setHref("file:../sys_resources/stylesheets/revisionEdit.xsl");
    SystemDefCondition clause = new SystemDefCondition();
    clause.setVariable("sys_view");
    clause.setOperator("=");
    clause.setValue("sys_All");
    clause.setBooleanOperator("OR");
    cond.setConditions(List.of(clause));
    row.setConditionals(List.of(cond));
    envelope.setHandlers(List.of(row));
    when(adaptor.getStylesheets(any())).thenReturn(envelope);

    SystemDefStylesheets out = resource.getStylesheets();
    SystemDefConditionalStylesheet outCond = out.getHandlers().get(0).getConditionals().get(0);
    assertEquals("file:../sys_resources/stylesheets/revisionEdit.xsl", outCond.getHref());
    assertEquals("sys_view", outCond.getConditions().get(0).getVariable());
    assertEquals("=", outCond.getConditions().get(0).getOperator());
    assertEquals("sys_All", outCond.getConditions().get(0).getValue());
    assertEquals("OR", outCond.getConditions().get(0).getBooleanOperator());
    verify(adaptor).getStylesheets(any());
  }

  @Test
  public void handlerSetConditionalsNullPreservesOmittedSemantics() {
    SystemDefCommandHandlerStylesheet sheetRow = new SystemDefCommandHandlerStylesheet();
    SystemDefConditionalStylesheet cond = new SystemDefConditionalStylesheet();
    cond.setHref("file:../sys_resources/stylesheets/contentEdit.xsl");
    sheetRow.setConditionals(List.of(cond));
    sheetRow.setConditionals(null);
    assertNull(sheetRow.getConditionals());

    SystemDefCommandHandlerRedirect redirectRow = new SystemDefCommandHandlerRedirect();
    SystemDefConditionalRedirect flowCond = new SystemDefConditionalRedirect();
    flowCond.setHref("../sys_action/checkoutedit.xml");
    redirectRow.setConditionals(List.of(flowCond));
    redirectRow.setConditionals(null);
    assertNull(redirectRow.getConditionals());
  }

  @Test
  public void getStylesheetsForbiddenWhenNotAdmin() {
    when(adaptor.getStylesheets(any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getStylesheets());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void replaceStylesheetsSuccess() {
    SystemDefStylesheets body = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = new SystemDefCommandHandlerStylesheet();
    row.setCommandHandler("preview");
    row.setHref("file:../sys_resources/stylesheets/contentEdit.xsl");
    body.setHandlers(List.of(row));
    when(adaptor.replaceStylesheets(any(), any())).thenReturn(body);

    SystemDefStylesheets out = resource.replaceStylesheets(body);
    assertEquals(
        "file:../sys_resources/stylesheets/contentEdit.xsl", out.getHandlers().get(0).getHref());
    verify(adaptor).replaceStylesheets(any(), eq(body));
  }

  @Test
  public void replaceStylesheetsRequiresHandlers() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.replaceStylesheets(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceStylesheetsInvalidHrefIs400() {
    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(List.of());
    when(adaptor.replaceStylesheets(any(), any()))
        .thenThrow(new IllegalArgumentException("Invalid stylesheet href"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.replaceStylesheets(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceStylesheetsInvalidConditionIs400() {
    SystemDefStylesheets body = new SystemDefStylesheets();
    SystemDefCommandHandlerStylesheet row = new SystemDefCommandHandlerStylesheet();
    row.setCommandHandler("preview");
    row.setHref("file:../sys_resources/stylesheets/contentEdit.xsl");
    SystemDefConditionalStylesheet cond = new SystemDefConditionalStylesheet();
    cond.setHref("file:../sys_resources/stylesheets/activeEdit.xsl");
    cond.setConditions(List.of());
    row.setConditionals(List.of(cond));
    body.setHandlers(List.of(row));
    when(adaptor.replaceStylesheets(any(), any()))
        .thenThrow(new IllegalArgumentException("conditionals[0].conditions is required"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.replaceStylesheets(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceStylesheetsLockConflictIs409() {
    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(List.of());
    when(adaptor.replaceStylesheets(any(), any()))
        .thenThrow(
            new SystemDefDesignLockException("Could not save system definition; locked by other"));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.replaceStylesheets(body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void replaceStylesheetsForbiddenWhenNotAdmin() {
    SystemDefStylesheets body = new SystemDefStylesheets();
    body.setHandlers(List.of());
    when(adaptor.replaceStylesheets(any(), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.replaceStylesheets(body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void getApplicationFlowDelegatesToAdaptor() {
    SystemDefApplicationFlow envelope = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = new SystemDefCommandHandlerRedirect();
    row.setCommandHandler("relate");
    row.setHref("../sys_cx/mainpage.html");
    envelope.setHandlers(List.of(row));
    when(adaptor.getApplicationFlow(any())).thenReturn(envelope);

    SystemDefApplicationFlow out = resource.getApplicationFlow();
    assertEquals("relate", out.getHandlers().get(0).getCommandHandler());
    verify(adaptor).getApplicationFlow(any());
  }

  @Test
  public void getApplicationFlowDelegatesConditionalHrefAndConditions() {
    SystemDefApplicationFlow envelope = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = new SystemDefCommandHandlerRedirect();
    row.setCommandHandler("relate");
    row.setHref("../sys_cx/mainpage.html");
    SystemDefConditionalRedirect cond = new SystemDefConditionalRedirect();
    cond.setHref("../sys_action/checkoutedit.xml");
    SystemDefCondition clause = new SystemDefCondition();
    clause.setVariable("sys_relationshiptype");
    clause.setOperator("=");
    clause.setValue("NewCopy");
    clause.setBooleanOperator("AND");
    cond.setConditions(List.of(clause));
    row.setConditionals(List.of(cond));
    envelope.setHandlers(List.of(row));
    when(adaptor.getApplicationFlow(any())).thenReturn(envelope);

    SystemDefApplicationFlow out = resource.getApplicationFlow();
    SystemDefConditionalRedirect outCond = out.getHandlers().get(0).getConditionals().get(0);
    assertEquals("../sys_action/checkoutedit.xml", outCond.getHref());
    assertEquals("sys_relationshiptype", outCond.getConditions().get(0).getVariable());
    assertEquals("NewCopy", outCond.getConditions().get(0).getValue());
    assertEquals("AND", outCond.getConditions().get(0).getBooleanOperator());
    verify(adaptor).getApplicationFlow(any());
  }

  @Test
  public void getApplicationFlowForbiddenWhenNotAdmin() {
    when(adaptor.getApplicationFlow(any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> resource.getApplicationFlow());
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void replaceApplicationFlowSuccess() {
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = new SystemDefCommandHandlerRedirect();
    row.setCommandHandler("relate");
    row.setHref("../sys_action/checkoutedit.xml");
    body.setHandlers(List.of(row));
    when(adaptor.replaceApplicationFlow(any(), any())).thenReturn(body);

    SystemDefApplicationFlow out = resource.replaceApplicationFlow(body);
    assertEquals("../sys_action/checkoutedit.xml", out.getHandlers().get(0).getHref());
    verify(adaptor).replaceApplicationFlow(any(), eq(body));
  }

  @Test
  public void replaceApplicationFlowRequiresHandlers() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.replaceApplicationFlow(null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceApplicationFlowInvalidHrefIs400() {
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of());
    when(adaptor.replaceApplicationFlow(any(), any()))
        .thenThrow(new IllegalArgumentException("Invalid application flow href"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.replaceApplicationFlow(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceApplicationFlowInvalidConditionIs400() {
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    SystemDefCommandHandlerRedirect row = new SystemDefCommandHandlerRedirect();
    row.setCommandHandler("relate");
    row.setHref("../sys_cx/mainpage.html");
    SystemDefConditionalRedirect cond = new SystemDefConditionalRedirect();
    cond.setHref("../sys_action/checkoutedit.xml");
    cond.setConditions(List.of());
    row.setConditionals(List.of(cond));
    body.setHandlers(List.of(row));
    when(adaptor.replaceApplicationFlow(any(), any()))
        .thenThrow(new IllegalArgumentException("conditionals[0].conditions is required"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.replaceApplicationFlow(body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceApplicationFlowLockConflictIs409() {
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of());
    when(adaptor.replaceApplicationFlow(any(), any()))
        .thenThrow(
            new SystemDefDesignLockException("Could not save system definition; locked by other"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.replaceApplicationFlow(body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void replaceApplicationFlowForbiddenWhenNotAdmin() {
    SystemDefApplicationFlow body = new SystemDefApplicationFlow();
    body.setHandlers(List.of());
    when(adaptor.replaceApplicationFlow(any(), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.replaceApplicationFlow(body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  public void getFieldRuleExpressionsDelegatesToAdaptor() {
    ContentTypeFieldRuleExpressions envelope = emptyRuleExpressionsBody();
    envelope.setFieldName("sys_title");
    when(adaptor.getFieldRuleExpressions(any(), eq("sys_title"))).thenReturn(envelope);

    ContentTypeFieldRuleExpressions out = resource.getFieldRuleExpressions("sys_title");
    assertEquals("sys_title", out.getFieldName());
    verify(adaptor).getFieldRuleExpressions(any(), eq("sys_title"));
  }

  @Test
  public void getFieldRuleExpressionsNullIs404() {
    when(adaptor.getFieldRuleExpressions(any(), eq("nope"))).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getFieldRuleExpressions("nope"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void getFieldRuleExpressionsFieldNotFoundIs404() {
    when(adaptor.getFieldRuleExpressions(any(), eq("nope")))
        .thenThrow(new WebApplicationException("System field not found", 404));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> resource.getFieldRuleExpressions("nope"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsDelegatesToAdaptor() {
    ContentTypeFieldRuleExpressions body = emptyRuleExpressionsBody();
    body.setFieldName("sys_title");
    when(adaptor.replaceFieldRuleExpressions(any(), eq("sys_title"), any())).thenReturn(body);

    ContentTypeFieldRuleExpressions out =
        resource.replaceFieldRuleExpressions("sys_title", body);
    assertEquals("sys_title", out.getFieldName());
    verify(adaptor).replaceFieldRuleExpressions(any(), eq("sys_title"), eq(body));
  }

  @Test
  public void replaceFieldRuleExpressionsRequiresLists() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () ->
                resource.replaceFieldRuleExpressions(
                    "sys_title", new ContentTypeFieldRuleExpressions()));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsNullBodyIs400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldRuleExpressions("sys_title", null));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsNullIs404() {
    ContentTypeFieldRuleExpressions body = emptyRuleExpressionsBody();
    when(adaptor.replaceFieldRuleExpressions(any(), eq("nope"), any())).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldRuleExpressions("nope", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsFieldNotFoundIs404() {
    ContentTypeFieldRuleExpressions body = emptyRuleExpressionsBody();
    when(adaptor.replaceFieldRuleExpressions(any(), eq("nope"), any()))
        .thenThrow(new SystemDefFieldNotFoundException("System field not found"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldRuleExpressions("nope", body));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsInvalidRuleIs400() {
    ContentTypeFieldRuleExpressions body = emptyRuleExpressionsBody();
    when(adaptor.replaceFieldRuleExpressions(any(), eq("sys_title"), any()))
        .thenThrow(new IllegalArgumentException("visibility[0] type=reference is not allowed"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldRuleExpressions("sys_title", body));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsLockConflictIs409() {
    ContentTypeFieldRuleExpressions body = emptyRuleExpressionsBody();
    when(adaptor.replaceFieldRuleExpressions(any(), eq("sys_title"), any()))
        .thenThrow(
            new SystemDefDesignLockException("Could not save system definition; locked by other"));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldRuleExpressions("sys_title", body));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  public void replaceFieldRuleExpressionsForbiddenWhenNotAdmin() {
    ContentTypeFieldRuleExpressions body = emptyRuleExpressionsBody();
    when(adaptor.replaceFieldRuleExpressions(any(), eq("sys_title"), any()))
        .thenThrow(new WebApplicationException("Admin role required", 403));
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> resource.replaceFieldRuleExpressions("sys_title", body));
    assertEquals(403, ex.getResponse().getStatus());
  }

  private static ContentTypeFieldRuleExpressions emptyRuleExpressionsBody() {
    ContentTypeFieldRuleExpressions body = new ContentTypeFieldRuleExpressions();
    body.setValidation(List.of());
    body.setVisibility(List.of());
    body.setInputTranslation(List.of());
    body.setOutputTranslation(List.of());
    return body;
  }
}
