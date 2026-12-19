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

// REFACTORED: CP-JAVA11

package com.percussion.rest.test.apibridge;

import com.percussion.rest.Guid;
import com.percussion.rest.ObjectLockSummary;
import com.percussion.rest.contenttypes.ContentType;
import com.percussion.rest.contenttypes.ContentTypeChoiceCatalog;
import com.percussion.rest.contenttypes.ContentTypeChoiceDefaultSelected;
import com.percussion.rest.contenttypes.ContentTypeChoiceEntry;
import com.percussion.rest.contenttypes.ContentTypeChoiceNullEntry;
import com.percussion.rest.contenttypes.ContentTypeControlProperty;
import com.percussion.rest.contenttypes.ContentTypeDetail;
import com.percussion.rest.contenttypes.ContentTypeExport;
import com.percussion.rest.contenttypes.ContentTypeField;
import com.percussion.rest.contenttypes.ContentTypeFieldSet;
import com.percussion.rest.contenttypes.ContentTypeFieldControlProperties;
import com.percussion.rest.contenttypes.ContentTypeFieldRuleExpressions;
import com.percussion.rest.contenttypes.ContentTypeFilter;
import com.percussion.rest.contenttypes.ContentTypeIcon;
import com.percussion.rest.contenttypes.ContentTypeItemExits;
import com.percussion.rest.contenttypes.ContentTypeSearchIndexing;
import com.percussion.rest.contenttypes.IContentTypesAdaptor;
import com.percussion.rest.contenttypes.NamedObjectRef;
import java.net.URI;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/** Test adaptor for ContentType API bridge (Spring MainTest companion stub). */
@Component
@Lazy
public class TestContentTypeAdaptor implements IContentTypesAdaptor {

  public TestContentTypeAdaptor() {
    // Default constructor
  }

  private static ContentType samplePage() {
    ContentType ct = new ContentType();
    ct.setName("percPage");
    ct.setLabel("Page");
    ct.setDescription("Page content type");
    ct.setGuid(new Guid("0-2-311"));
    ct.setHideFromMenu(false);
    return ct;
  }

  /**
   * Lists all content types available to the system.
   *
   * @param baseUri Requesting URI
   * @return A list of all available Content Types
   */
  @Override
  public List<ContentType> listContentTypes(URI baseUri) {
    return List.of(samplePage());
  }

  /**
   * Lists ContentTypes available for the specified Site.
   *
   * @param baseUri Originating URI
   * @param siteId Site Id for Site to filter Types by
   * @return An array of ContentTypes
   */
  @Override
  public List<ContentType> listContentTypes(URI baseUri, int siteId) {
    return List.of(samplePage());
  }

  /**
   * Lists ContentTypes available for the specified Site using a filter.
   *
   * @param baseUri Originating URI
   * @param filter A ContentTypeFilter that can be used to filter content types.
   * @return An array of ContentTypes
   */
  @Override
  public List<ContentType> listContentTypesByFilter(URI baseUri, ContentTypeFilter filter) {
    return List.of(samplePage());
  }

  @Override
  public ContentTypeDetail createContentType(URI baseUri, ContentTypeDetail body) {
    return body;
  }

  @Override
  public ContentTypeDetail getContentType(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ContentTypeDetail updateContentType(URI baseUri, String idOrName, ContentTypeDetail body) {
    return null;
  }

  @Override
  public ObjectLockSummary lockContentType(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public Boolean unlockContentType(URI baseUri, String idOrName) {
    return Boolean.TRUE;
  }

  @Override
  public Boolean deleteContentType(URI baseUri, String idOrName) {
    return Boolean.TRUE;
  }

  @Override
  public ContentTypeDetail setContentTypeEnabled(URI baseUri, String idOrName, boolean enabled) {
    return null;
  }

  @Override
  public ContentTypeDetail setContentTypeHideFromMenu(
      URI baseUri, String idOrName, boolean hideFromMenu) {
    return null;
  }

  @Override
  public ContentTypeSearchIndexing getContentTypeSearchIndexing(URI baseUri, String idOrName) {
    return new ContentTypeSearchIndexing(true);
  }

  @Override
  public ContentTypeSearchIndexing setContentTypeSearchIndexing(
      URI baseUri, String idOrName, boolean searchIndexing) {
    return new ContentTypeSearchIndexing(searchIndexing);
  }

  @Override
  public ContentTypeIcon getContentTypeIcon(URI baseUri, String idOrName) {
    return new ContentTypeIcon(ContentTypeIcon.SOURCE_NONE, null);
  }

  @Override
  public ContentTypeIcon setContentTypeIcon(
      URI baseUri, String idOrName, String source, String value) {
    return new ContentTypeIcon(source, ContentTypeIcon.isNone(source) ? null : value);
  }

  @Override
  public ContentTypeIcon uploadContentTypeIcon(
      URI baseUri, String idOrName, String filename, java.io.InputStream content) {
    return new ContentTypeIcon(ContentTypeIcon.SOURCE_SPECIFIED, filename);
  }

  @Override
  public ContentTypeDetail renameContentType(URI baseUri, String idOrName, String newName) {
    return null;
  }

  @Override
  public List<NamedObjectRef> getAllowedTemplates(URI baseUri, String idOrName) {
    return List.of();
  }

  @Override
  public List<NamedObjectRef> replaceAllowedTemplates(
      URI baseUri, String idOrName, List<NamedObjectRef> templates) {
    return templates != null ? templates : List.of();
  }

  @Override
  public ContentTypeDetail setAllowedWorkflows(
      URI baseUri,
      String idOrName,
      List<NamedObjectRef> allowedWorkflows,
      NamedObjectRef defaultWorkflow) {
    return null;
  }

  @Override
  public ContentTypeItemExits getItemExits(URI baseUri, String idOrName) {
    return new ContentTypeItemExits();
  }

  @Override
  public ContentTypeItemExits replaceItemExits(
      URI baseUri, String idOrName, ContentTypeItemExits body) {
    return body != null ? body : new ContentTypeItemExits();
  }

  @Override
  public ContentTypeFieldControlProperties getFieldControlProperties(
      URI baseUri, String idOrName, String fieldName) {
    ContentTypeFieldControlProperties out = new ContentTypeFieldControlProperties();
    out.setFieldName(fieldName);
    out.setControl("sys_EditBox");
    out.setProperties(List.of(new ContentTypeControlProperty("height", "200")));
    ContentTypeChoiceCatalog choices = new ContentTypeChoiceCatalog();
    choices.setType("local");
    choices.setEntries(List.of(new ContentTypeChoiceEntry("open", "Open")));
    ContentTypeChoiceNullEntry nullEntry = new ContentTypeChoiceNullEntry();
    nullEntry.setValue("");
    nullEntry.setLabel("None");
    nullEntry.setIncludeWhen("always");
    choices.setNullEntry(nullEntry);
    choices.setDefaultSelected(List.of(new ContentTypeChoiceDefaultSelected("nullEntry")));
    out.setChoices(choices);
    return out;
  }

  @Override
  public ContentTypeFieldControlProperties replaceFieldControlProperties(
      URI baseUri, String idOrName, String fieldName, ContentTypeFieldControlProperties body) {
    return body;
  }

  @Override
  public ContentTypeFieldRuleExpressions getFieldRuleExpressions(
      URI baseUri, String idOrName, String fieldName) {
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
      URI baseUri, String idOrName, String fieldName, ContentTypeFieldRuleExpressions body) {
    return body;
  }

  @Override
  public ContentTypeDetail addLocalField(URI baseUri, String idOrName, ContentTypeField body) {
    return getContentType(baseUri, idOrName);
  }

  @Override
  public Boolean deleteLocalField(URI baseUri, String idOrName, String fieldName) {
    return Boolean.TRUE;
  }

  @Override
  public ContentTypeDetail createChildFieldSet(
      URI baseUri, String idOrName, ContentTypeFieldSet body) {
    ContentTypeDetail detail = new ContentTypeDetail();
    if (body != null) {
      body.setSequence(0);
      detail.setFieldSets(List.of(body));
      detail.setChildFieldSets(List.of(body.getName() != null ? body.getName() : ""));
    }
    return detail;
  }

  @Override
  public ContentTypeDetail updateChildFieldSet(
      URI baseUri, String idOrName, String fieldSetName, ContentTypeFieldSet body) {
    ContentTypeDetail detail = new ContentTypeDetail();
    if (body != null) {
      if (body.getName() == null) {
        body.setName(fieldSetName);
      }
      detail.setFieldSets(List.of(body));
      detail.setChildFieldSets(List.of(fieldSetName));
    }
    return detail;
  }

  @Override
  public ContentTypeDetail renameChildFieldSet(
      URI baseUri, String idOrName, String fieldSetName, String newName) {
    ContentTypeFieldSet fieldSet = new ContentTypeFieldSet();
    fieldSet.setName(newName);
    fieldSet.setLabel(newName);
    fieldSet.setSequence(0);
    ContentTypeDetail detail = new ContentTypeDetail();
    detail.setFieldSets(List.of(fieldSet));
    detail.setChildFieldSets(List.of(newName));
    return detail;
  }

  @Override
  public Boolean deleteChildFieldSet(URI baseUri, String idOrName, String fieldSetName) {
    return Boolean.TRUE;
  }

  @Override
  public Boolean detachSharedField(URI baseUri, String idOrName, String fieldName) {
    return Boolean.TRUE;
  }

  @Override
  public ContentTypeDetail includeField(URI baseUri, String idOrName, ContentTypeField body) {
    return getContentType(baseUri, idOrName);
  }

  @Override
  public ContentTypeExport exportContentType(URI baseUri, String idOrName) {
    return null;
  }

  @Override
  public ContentTypeDetail importContentType(URI baseUri, String xml) {
    return null;
  }

  @Override
  public ContentTypeDetail copyContentType(URI baseUri, String idOrName, String newName) {
    return null;
  }
}
