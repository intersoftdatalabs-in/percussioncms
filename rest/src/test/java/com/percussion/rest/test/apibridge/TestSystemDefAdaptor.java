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

package com.percussion.rest.test.apibridge;

import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import com.percussion.rest.systemdef.ISystemDefAdaptor;
import com.percussion.rest.systemdef.SystemDefApplicationFlow;
import com.percussion.rest.systemdef.SystemDefControlProperties;
import com.percussion.rest.systemdef.SystemDefDetail;
import com.percussion.rest.systemdef.SystemDefFieldSummary;
import com.percussion.rest.systemdef.SystemDefStylesheets;
import java.net.URI;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * Spring test stub for {@link ISystemDefAdaptor}. Required for ApplicationContext load after
 * constructor injection on {@code SystemDefResource}.
 *
 * <p>Admin 403 is <em>not</em> a global JAX-RS filter; production {@code SystemDefAdaptor}
 * enforces it. This stub is only a Spring bean for {@code MainTest} and does not model AuthZ.
 */
@Component
@Lazy
public class TestSystemDefAdaptor implements ISystemDefAdaptor {

  @Override
  public SystemDefDetail getSystemDef(URI baseUri) {
    return new SystemDefDetail();
  }

  @Override
  public SystemDefDetail updateSystemDef(URI baseUri, SystemDefDetail body) {
    return body != null ? body : new SystemDefDetail();
  }

  @Override
  public SystemDefDetail addField(URI baseUri, SystemDefFieldSummary body) {
    return new SystemDefDetail();
  }

  @Override
  public void deleteField(URI baseUri, String fieldName) {
    // no-op for tests
  }

  @Override
  public SystemDefControlProperties getFieldControlProperties(URI baseUri, String fieldName) {
    SystemDefControlProperties out = new SystemDefControlProperties();
    out.setFieldName(fieldName);
    out.setProperties(List.of());
    return out;
  }

  @Override
  public SystemDefControlProperties replaceFieldControlProperties(
      URI baseUri, String fieldName, SystemDefControlProperties body) {
    return body != null ? body : new SystemDefControlProperties();
  }

  @Override
  public ContentTypeFieldRuleExpressions getFieldRuleExpressions(URI baseUri, String fieldName) {
    ContentTypeFieldRuleExpressions out = new ContentTypeFieldRuleExpressions();
    out.setFieldName(fieldName);
    out.setValidation(List.of());
    out.setVisibility(List.of());
    out.setInputTranslation(List.of());
    out.setOutputTranslation(List.of());
    out.setApplyWhen(List.of());
    out.setReadOnlyRules(List.of());
    return out;
  }

  @Override
  public ContentTypeFieldRuleExpressions replaceFieldRuleExpressions(
      URI baseUri, String fieldName, ContentTypeFieldRuleExpressions body) {
    return body;
  }

  @Override
  public SystemDefStylesheets getStylesheets(URI baseUri) {
    SystemDefStylesheets out = new SystemDefStylesheets();
    out.setHandlers(List.of());
    return out;
  }

  @Override
  public SystemDefStylesheets replaceStylesheets(URI baseUri, SystemDefStylesheets body) {
    return body != null ? body : new SystemDefStylesheets();
  }

  @Override
  public SystemDefApplicationFlow getApplicationFlow(URI baseUri) {
    SystemDefApplicationFlow out = new SystemDefApplicationFlow();
    out.setHandlers(List.of());
    return out;
  }

  @Override
  public SystemDefApplicationFlow replaceApplicationFlow(
      URI baseUri, SystemDefApplicationFlow body) {
    return body != null ? body : new SystemDefApplicationFlow();
  }
}
