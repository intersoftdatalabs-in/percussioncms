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

package com.percussion.rest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.rest.JacksonContextResolver;
import com.percussion.rest.applicationfiles.ApplicationFileSummary;
import com.percussion.rest.cecontrols.ControlDef;
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.locales.LocaleDetail;
import com.percussion.rest.pipelines.ApplicationDetail;
import com.percussion.rest.relationshiptypes.RelationshipType;
import com.percussion.rest.searches.SearchDef;
import com.percussion.rest.serverconfigs.ServerConfigSummary;
import com.percussion.rest.sharedfields.SharedFieldGroupDetail;
import com.percussion.rest.systemdef.SystemDefDetail;
import com.percussion.rest.views.ViewDef;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

@Tag("UnitTest")
public class DesignGapTest {

  @Test
  public void ofSetsCodeAndMessage() {
    DesignGap g = DesignGap.of("CT_ITEM_EXITS", "Item-level pre/post exits not exposed");
    assertEquals("CT_ITEM_EXITS", g.getCode());
    assertEquals("Item-level pre/post exits not exposed", g.getMessage());
  }

  @Test
  public void schemaExamplesIllustrateStillEmittedGap() throws Exception {
    // #8753: CT_FIELD_RULE_EXPR was retired in #8752 when field rule expressions shipped,
    // so the OpenAPI example must illustrate a code/message pair that is still emitted
    // (ContentTypeAdaptor.contentTypeDesignGaps emits this exact pair).
    Schema codeSchema = DesignGap.class.getDeclaredField("code").getAnnotation(Schema.class);
    Schema messageSchema =
        DesignGap.class.getDeclaredField("message").getAnnotation(Schema.class);
    assertEquals("CT_TEMPLATE_ASSOC_SAVE_ORDER", codeSchema.example());
    assertEquals(
        "Template association save is a separate design write after content-type save; if it"
            + " fails, meta/field/workflow changes may already be committed",
        messageSchema.example());
  }

  @Test
  public void contentTypeDetailSerializesStructuredDesignGaps() {
    ContentTypeDetail d = new ContentTypeDetail();
    d.setName("percPage");
    d.setDesignGaps(List.of(DesignGap.of("CT_ITEM_EXITS", "Item-level pre/post exits not exposed")));

    ObjectMapper mapper = new JacksonContextResolver().getContext(ContentTypeDetail.class);
    String json = mapper.writeValueAsString(d);

    assertTrue(json.contains("\"code\""), json);
    assertTrue(json.contains("CT_ITEM_EXITS"), json);
    assertTrue(json.contains("\"message\""), json);
    assertTrue(json.contains("Item-level pre/post exits not exposed"), json);
    // Must not serialize designGaps as bare string array entries — require object array wire shape
    assertTrue(
        json.contains("\"designGaps\":[{\"code\":\"CT_ITEM_EXITS\""),
        () -> "expected structured designGaps objects, got: " + json);
    assertTrue(
        !json.contains("\"designGaps\":[\"") && !json.contains("\"designGaps\":[ \"CT_"),
        () -> "must not serialize designGaps as bare strings: " + json);
  }

  @Test
  public void migratedCoreAndSystemDtosSerializeStructuredDesignGaps() {
    SharedFieldGroupDetail shared = new SharedFieldGroupDetail();
    shared.setName("shared");
    shared.setDesignGaps(
        List.of(DesignGap.of("SF_SYSTEM_DEF_SEPARATE", "System def is a separate catalog")));
    assertStructuredGapWire(shared, "SF_SYSTEM_DEF_SEPARATE");

    SystemDefDetail systemDef = new SystemDefDetail();
    systemDef.setDesignGaps(
        List.of(
            DesignGap.of(
                "SYS_SHARED_FIELDS_SEPARATE", "Shared field groups are a separate catalog")));
    assertStructuredGapWire(systemDef, "SYS_SHARED_FIELDS_SEPARATE");

    ControlDef control = new ControlDef();
    control.setName("sys_EditBox");
    control.setDesignGaps(
        List.of(DesignGap.of("CTL_SYSTEM_READONLY", "System controls are read-only defaults")));
    assertStructuredGapWire(control, "CTL_SYSTEM_READONLY");

    LocaleDetail locale = new LocaleDetail();
    locale.setDesignGaps(
        List.of(DesignGap.of("LOC_FORMAT_CHAIN_RUNTIME_ONLY", "Format chain is runtime-only")));
    assertStructuredGapWire(locale, "LOC_FORMAT_CHAIN_RUNTIME_ONLY");

    ServerConfigSummary config = new ServerConfigSummary();
    config.setName("LOG_CONFIG");
    config.setDesignGaps(
        List.of(DesignGap.of("CFG_CREATE_UNSUPPORTED", "Configuration create is unsupported")));
    assertStructuredGapWire(config, "CFG_CREATE_UNSUPPORTED");
  }

  @Test
  public void migratedPipelineAppRelationshipSearchViewDtosSerializeStructuredDesignGaps() {
    ApplicationDetail app = new ApplicationDetail();
    app.setName("sys_cmpDocuments");
    app.setDesignGaps(
        List.of(
            DesignGap.of("PIPE_IR_GRAPH_WRITE_UNSUPPORTED", "Pipe graph write is unsupported")));
    assertStructuredGapWire(app, "PIPE_IR_GRAPH_WRITE_UNSUPPORTED");

    ApplicationFileSummary file = new ApplicationFileSummary();
    file.setPath("ApplicationFiles/a.css");
    file.setDesignGaps(
        List.of(DesignGap.of("APPFILE_DESIGN_GAP", "Application file design gap")));
    assertStructuredGapWire(file, "APPFILE_DESIGN_GAP");

    RelationshipType rel = new RelationshipType();
    rel.setName("rs_folder");
    rel.setDesignGaps(
        List.of(DesignGap.of("RT_DESIGN_GAP", "Relationship type design gap")));
    assertStructuredGapWire(rel, "RT_DESIGN_GAP");

    SearchDef search = new SearchDef();
    search.setName("All Content");
    search.setDesignGaps(
        List.of(DesignGap.of("SR_VIEWS_SEPARATE_CATALOG", "Views are separate")));
    assertStructuredGapWire(search, "SR_VIEWS_SEPARATE_CATALOG");

    ViewDef view = new ViewDef();
    view.setName("Inbox");
    view.setDesignGaps(
        List.of(DesignGap.of("VW_PACKAGED_IMMUTABLE", "Packaged views are immutable")));
    assertStructuredGapWire(view, "VW_PACKAGED_IMMUTABLE");
  }

  private static void assertStructuredGapWire(Object dto, String code) {
    ObjectMapper mapper = new JacksonContextResolver().getContext(dto.getClass());
    String json = mapper.writeValueAsString(dto);
    String expected = "\"designGaps\":[{\"code\":\"%s\"".formatted(code);
    assertTrue(
        json.contains(expected), () -> "expected " + expected + ", got: " + json);
    assertTrue(
        !json.contains("\"designGaps\":[\""),
        () -> "must not serialize designGaps as bare strings: " + json);
  }

  @Test
  public void equalsAndHashCodeByCodeAndMessage() {
    DesignGap a = DesignGap.of("A", "m");
    DesignGap b = DesignGap.of("A", "m");
    DesignGap c = DesignGap.of("B", "m");
    assertEquals(a, b);
    assertEquals(a.hashCode(), b.hashCode());
    assertTrue(!a.equals(c));
  }
}
