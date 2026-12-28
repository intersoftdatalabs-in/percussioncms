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
package com.percussion.pagemanagement.web.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.percussion.metadata.data.PSMetadata;
import com.percussion.metadata.service.IPSMetadataService;
import com.percussion.pagemanagement.dao.IPSWidgetDao;
import com.percussion.pagemanagement.data.PSWidgetDefinition;
import com.percussion.pagemanagement.data.PSWidgetItem;
import com.percussion.pagemanagement.data.PSWidgetPackageInfo;
import com.percussion.pagemanagement.data.PSWidgetPackageInfoRequest;
import com.percussion.pagemanagement.data.PSWidgetPackageInfoResult;
import com.percussion.pagemanagement.data.PSWidgetSummary;
import com.percussion.pagemanagement.service.impl.PSWidgetService;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.pkginfo.IPSPkgInfoService;
import com.percussion.services.pkginfo.data.PSPkgElement;
import com.percussion.services.pkginfo.data.PSPkgInfo;
import com.percussion.services.pkginfo.utils.PSIdNameHelper;
import com.percussion.share.service.IPSDataService.DataServiceLoadException;
import com.percussion.share.service.exception.PSSpringValidationException;
import com.percussion.utils.guid.IPSGuid;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.MockedStatic;

/**
 * Behavioral tests for {@link PSWidgetService} (restored #9326 from a disabled placeholder): widget
 * summary mapping/sorting/type lookup, disabled-widget filtering, load/find error paths,
 * validation, package metadata lookup and unsupported-operation contracts.
 */
class PSWidgetServiceTest {

  private IPSWidgetDao widgetDao;
  private IPSPkgInfoService pkgInfoService;
  private IPSMetadataService metadataService;
  private PSWidgetService service;

  @BeforeEach
  void setUp() throws Exception {
    widgetDao = mock(IPSWidgetDao.class);
    pkgInfoService = mock(IPSPkgInfoService.class);
    metadataService = mock(IPSMetadataService.class);
    service = new PSWidgetService(widgetDao, pkgInfoService, metadataService);
  }

  private static PSWidgetDefinition definition(String id, String title) {
    var def = new PSWidgetDefinition();
    def.setId(id);
    var prefs = new PSWidgetDefinition.WidgetPrefs();
    prefs.setTitle(title);
    prefs.setContenttypeName("ct-" + id);
    prefs.setThumbnail("thumb-" + id + ".png");
    prefs.setCategory("cat-" + id);
    prefs.setDescription("desc-" + id);
    prefs.setResponsive(true);
    def.setWidgetPrefs(prefs);
    return def;
  }

  @Test
  void findByTypeMapsAndSortsSummariesByLabel() throws Exception {
    var image = definition("id-image", "Image");
    image.getUserPref().add(new PSWidgetDefinition.UserPref());
    var file = definition("id-file", "File");
    var custom = definition("id-custom", "My Custom Widget");
    when(widgetDao.findAll()).thenReturn(List.of(image, file, custom));

    List<PSWidgetSummary> percussion = service.findByType("Percussion");

    assertEquals(2, percussion.size());
    assertEquals("File", percussion.get(0).getLabel());
    assertEquals("id-file", percussion.get(0).getId());
    assertEquals("Image", percussion.get(1).getLabel());
    PSWidgetSummary imageSummary = percussion.get(1);
    assertEquals("Percussion", imageSummary.getType());
    assertEquals("ct-id-image", imageSummary.getName());
    assertEquals("thumb-id-image.png", imageSummary.getIcon());
    assertEquals("cat-id-image", imageSummary.getCategory());
    assertEquals("desc-id-image", imageSummary.getDescription());
    assertTrue(imageSummary.isResponsive());
    assertTrue(imageSummary.getHasUserPrefs());
    assertFalse(imageSummary.getHasCssPrefs());

    List<PSWidgetSummary> customWidgets = service.findByType("Custom");
    assertEquals(1, customWidgets.size());
    assertEquals("My Custom Widget", customWidgets.get(0).getLabel());
    assertEquals("Custom", customWidgets.get(0).getType());

    List<PSWidgetSummary> all = service.findByType(" ");
    assertEquals(3, all.size());
    assertEquals("File", all.get(0).getLabel());
    assertEquals("Image", all.get(1).getLabel());
    assertEquals("My Custom Widget", all.get(2).getLabel());
  }

  @Test
  void findByTypeCanFilterDisabledWidgetsFromMetadata() throws Exception {
    var file = definition("id-file", "File");
    var image = definition("id-image", "Image");
    when(widgetDao.findAll()).thenReturn(List.of(file, image));
    when(metadataService.find("percwidgetconfiguration"))
        .thenReturn(new PSMetadata("percwidgetconfiguration", "[\"id-file\"]"));

    List<PSWidgetSummary> filtered = service.findByType("All", "yes");

    assertEquals(1, filtered.size());
    assertEquals("id-image", filtered.get(0).getId());
  }

  @Test
  void findByTypeIgnoresMissingOrMalformedDisabledWidgetConfig() throws Exception {
    var file = definition("id-file", "File");
    when(widgetDao.findAll()).thenReturn(List.of(file));
    when(metadataService.find("percwidgetconfiguration")).thenReturn(null);
    assertEquals(1, service.findByType("All", "yes").size());

    when(metadataService.find("percwidgetconfiguration"))
        .thenReturn(new PSMetadata("percwidgetconfiguration", "not-json"));
    assertEquals(1, service.findByType("All", "yes").size());
  }

  @Test
  void findLoadAndErrorPaths() throws Exception {
    var def = definition("id-file", "File");
    when(widgetDao.find("id-file")).thenReturn(def);

    PSWidgetSummary summary = service.find("id-file");
    assertEquals("id-file", summary.getId());
    assertEquals("File", summary.getLabel());
    assertEquals("File", service.load("id-file").getWidgetPrefs().get().getTitle());

    assertThrows(DataServiceLoadException.class, () -> service.find("missing"));
    assertThrows(DataServiceLoadException.class, () -> service.load("missing"));
  }

  @Test
  void validateWidgetItemReturnsCleanValidationForEmptyProperties() throws Exception {
    var def = definition("id-empty", "Rich Text");
    var item = new PSWidgetItem();
    item.setDefinitionId("id-empty");
    when(widgetDao.find("id-empty")).thenReturn(def);

    PSSpringValidationException errors = service.validateWidgetItem(item);

    assertFalse(errors.hasErrors());
  }

  @Test
  void findWidgetPackageInfoMapsPackageMetadata() throws Exception {
    IPSGuid guid = mock(IPSGuid.class);
    IPSGuid packageGuid = mock(IPSGuid.class);
    PSPkgElement pkgElement = mock(PSPkgElement.class);
    PSPkgInfo pkgInfo = mock(PSPkgInfo.class);
    when(widgetDao.getBaseConfigDir()).thenReturn("base");
    when(pkgInfoService.findPkgElementByObject(guid)).thenReturn(pkgElement);
    when(pkgElement.getPackageGuid()).thenReturn(packageGuid);
    when(pkgInfoService.loadPkgInfo(packageGuid)).thenReturn(pkgInfo);
    when(pkgInfo.getPublisherUrl()).thenReturn("http://publisher");
    when(pkgInfo.getPackageVersion()).thenReturn("1.2.3");

    var capturedId = new AtomicReference<String>();
    try (MockedStatic<PSIdNameHelper> idName = mockStatic(PSIdNameHelper.class)) {
      idName
          .when(() -> PSIdNameHelper.getGuid(anyString(), eq(PSTypeEnum.USER_DEPENDENCY)))
          .thenAnswer(
              invocation -> {
                capturedId.set(invocation.getArgument(0, String.class));
                return guid;
              });
      var request = new PSWidgetPackageInfoRequest();
      request.setWidgetNames(List.of("w1"));

      PSWidgetPackageInfoResult result = service.findWidgetPackageInfo(request);

      // The USER_DEPENDENCY id name is a CMS logical path joined with '/'
      // regardless of OS (getBaseConfigDir normalizes to '/'), never a
      // filesystem path — see #9412 adjudication in PSWidgetService.
      assertEquals("base/w1.xml", capturedId.get());
      assertEquals(1, result.getPackageInfoList().size());
      PSWidgetPackageInfo info = result.getPackageInfoList().get(0);
      assertEquals(Optional.of("w1"), info.getWidgetName());
      assertEquals(Optional.of("http://publisher"), info.getProviderUrl());
      assertEquals(Optional.of("1.2.3"), info.getVersion());
    }
  }

  @Test
  void findWidgetPackageInfoSkipsWidgetsWithoutPackageElement() throws Exception {
    IPSGuid guid = mock(IPSGuid.class);
    when(widgetDao.getBaseConfigDir()).thenReturn("base");
    when(pkgInfoService.findPkgElementByObject(guid)).thenReturn(null);

    try (MockedStatic<PSIdNameHelper> idName = mockStatic(PSIdNameHelper.class)) {
      idName
          .when(() -> PSIdNameHelper.getGuid(anyString(), eq(PSTypeEnum.USER_DEPENDENCY)))
          .thenReturn(guid);
      var request = new PSWidgetPackageInfoRequest();
      request.setWidgetNames(List.of("w1"));

      assertTrue(service.findWidgetPackageInfo(request).getPackageInfoList().isEmpty());
    }
  }

  @Test
  void baseTemplateAccessorsAndUnsupportedOperations() throws Exception {
    service.setBaseTemplate("perc.widget");
    assertEquals("perc.widget", service.getBaseTemplate());

    assertThrows(UnsupportedOperationException.class, () -> service.delete("id"));
    assertThrows(
        UnsupportedOperationException.class, () -> service.save(new PSWidgetDefinition()));
    assertThrows(
        UnsupportedOperationException.class, () -> service.validate(new PSWidgetDefinition()));
    verifyNoInteractions(widgetDao);
  }
}
