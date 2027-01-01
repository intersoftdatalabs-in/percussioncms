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
package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.percussion.rest.sites.Site;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.fastforward.managednav.PSNavException;
import com.percussion.services.sitemgr.data.PSSite;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.sitemanage.data.PSSiteProperties;
import com.percussion.sitemanage.service.IPSSiteDataService;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.transaction.UnexpectedRollbackException;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;

/** Slice 22 Developer site CUD: Admin create/update/delete via IPSSiteManager. */
@Tag("UnitTest")
class SitesAdaptorCreateUpdateDeleteTest {

  private IPSSiteManager siteManager;
  private SitesAdaptor adaptor;
  private SitesAdaptor denied;

  @BeforeEach
  void setUp() {
    siteManager = mock(IPSSiteManager.class);
    adaptor = new SitesAdaptor(siteManager, () -> true, k -> null, null);
    denied = new SitesAdaptor(siteManager, () -> false, k -> null, null);
  }

  private static Site body(String name, String description, String baseUrl) {
    Site s = new Site();
    s.setName(name);
    s.setDescription(description);
    s.setBaseUrl(baseUrl);
    return s;
  }

  @Test
  void create_savesNewSite() {
    when(siteManager.findSite("NightlySite")).thenReturn(null);
    PSSite created = new PSSite();
    when(siteManager.createSite()).thenReturn(created);

    Site out = adaptor.createSiteFromRequest(body("NightlySite", "  Docs  ", "https://ex.example"));

    assertEquals("NightlySite", out.getName());
    assertEquals("Docs", created.getDescription());
    assertEquals("https://ex.example", created.getBaseUrl());
    verify(siteManager).saveSite(created);
  }

  @Test
  void create_duplicateName_409() {
    when(siteManager.findSite("NightlySite")).thenReturn(new PSSite());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.createSiteFromRequest(body("NightlySite", null, null)));
    assertEquals(409, ex.getResponse().getStatus());
    verify(siteManager, never()).createSite();
  }

  @Test
  void create_blankName_400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.createSiteFromRequest(body("  ", null, null)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void create_invalidCharacters_400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> adaptor.createSiteFromRequest(body("bad/name", null, null)));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void create_nonAdmin_403() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class,
            () -> denied.createSiteFromRequest(body("NightlySite", null, null)));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void update_descriptionAndBaseUrl() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setDescription("old");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", "https://new.example");
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("new desc", out.getDescription());
    assertEquals("https://new.example", existing.getBaseUrl());
    verify(siteManager).saveSite(existing);
  }

  @Test
  void update_additionalHead_persistsTrimmedAndBlankClears() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setDescription("keep");
    existing.setSiteAdditionalHeadContent("<meta name=\"old\">");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", null, null);
    req.setSiteAdditionalHeadContent("  <meta name=\"new\">  ");
    Site out = adaptor.updateSite("NightlySite", req);
    assertEquals("<meta name=\"new\">", out.getSiteAdditionalHeadContent());
    assertEquals("<meta name=\"new\">", existing.getSiteAdditionalHeadContent());
    assertEquals("keep", existing.getDescription());

    Site clear = body("NightlySite", null, null);
    clear.setSiteAdditionalHeadContent("   ");
    Site cleared = adaptor.updateSite("NightlySite", clear);
    assertEquals("", cleared.getSiteAdditionalHeadContent());
    assertEquals("", existing.getSiteAdditionalHeadContent());
  }

  @Test
  void update_omittedAdditionalHeadLeavesStored() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setSiteAdditionalHeadContent("<meta name=\"keep\">");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    adaptor.updateSite("NightlySite", req);
    assertEquals("<meta name=\"keep\">", existing.getSiteAdditionalHeadContent());
    assertEquals("new desc", existing.getDescription());
  }

  @Test
  void update_omittedCanonicalDist_leavesStoredValue() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonicalDist("sections");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    adaptor.updateSite("NightlySite", req);

    assertEquals("sections", existing.getCanonicalDist());
    assertEquals(false, req.isCanonicalDistSpecified());
  }

  @Test
  void update_canonicalDist_persistsPagesOrSections() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonicalDist("pages");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", null, null);
    req.setCanonicalDist(" Sections ");
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("sections", existing.getCanonicalDist());
    assertEquals("sections", out.getCanonicalDist());
    verify(siteManager).saveSite(existing);
  }

  @Test
  void update_blankOrUnknownCanonicalDist_400() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonicalDist("sections");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site blank = body("NightlySite", null, null);
    blank.setCanonicalDist("  ");
    WebApplicationException blankEx =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", blank));
    assertEquals(400, blankEx.getResponse().getStatus());

    Site unknown = body("NightlySite", null, null);
    unknown.setCanonicalDist("files");
    WebApplicationException unknownEx =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateSite("NightlySite", unknown));
    assertEquals(400, unknownEx.getResponse().getStatus());
    assertEquals("sections", existing.getCanonicalDist());
    verify(siteManager, never()).saveSite(any());
  }

  @Test
  void create_isCanonical_persistsExplicitFalseAndDefaultsTrue() {
    when(siteManager.findSite("NightlySite")).thenReturn(null);
    PSSite created = new PSSite();
    when(siteManager.createSite()).thenReturn(created);

    Site explicit = body("NightlySite", null, null);
    explicit.setCanonical(false);
    Site out = adaptor.createSiteFromRequest(explicit);

    assertFalse(created.isCanonical());
    assertFalse(out.isCanonical());
    assertTrue(explicit.isCanonicalSpecified());
    verify(siteManager).saveSite(created);

    PSSite defaulted = new PSSite();
    when(siteManager.findSite("DefaultSite")).thenReturn(null);
    when(siteManager.createSite()).thenReturn(defaulted);

    Site omitted = body("DefaultSite", null, null);
    Site defaultedOut = adaptor.createSiteFromRequest(omitted);

    assertTrue(defaulted.isCanonical());
    assertTrue(defaultedOut.isCanonical());
    assertFalse(omitted.isCanonicalSpecified());
  }

  @Test
  void update_isCanonical_persistsBoolean() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonical(true);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site disable = body("NightlySite", null, null);
    disable.setCanonical(false);
    Site out = adaptor.updateSite("NightlySite", disable);

    assertFalse(existing.isCanonical());
    assertFalse(out.isCanonical());
    assertTrue(disable.isCanonicalSpecified());
    verify(siteManager).saveSite(existing);

    Site enable = body("NightlySite", null, null);
    enable.setCanonical(true);
    Site reEnabled = adaptor.updateSite("NightlySite", enable);

    assertTrue(existing.isCanonical());
    assertTrue(reEnabled.isCanonical());
  }

  @Test
  void update_omittedIsCanonical_leavesStoredValue() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonical(true);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    Site out = adaptor.updateSite("NightlySite", req);

    assertTrue(existing.isCanonical());
    assertTrue(out.isCanonical());
    assertFalse(req.isCanonicalSpecified());

    existing.setCanonical(false);
    Site req2 = body("NightlySite", "another desc", null);
    Site out2 = adaptor.updateSite("NightlySite", req2);

    assertFalse(existing.isCanonical());
    assertFalse(out2.isCanonical());
    assertFalse(req2.isCanonicalSpecified());
  }

  @Test
  void update_omittedCanonicalReplace_leavesStoredValue() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonicalReplace(false);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    adaptor.updateSite("NightlySite", req);

    assertFalse(existing.isCanonicalReplace());
    assertFalse(req.isCanonicalReplaceSpecified());
  }

  @Test
  void update_canonicalReplace_persistsBoolean() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setCanonicalReplace(true);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", null, null);
    req.setCanonicalReplace(false);
    Site out = adaptor.updateSite("NightlySite", req);

    assertFalse(existing.isCanonicalReplace());
    assertFalse(out.isCanonicalReplace());
    verify(siteManager).saveSite(existing);
  }

  @Test
  void update_omittedPageBased_leavesStoredValue() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setPageBased(true);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    Site out = adaptor.updateSite("NightlySite", req);

    assertTrue(existing.isPageBased());
    assertFalse(req.isPageBasedSiteSpecified());
    assertTrue(out.isPageBasedSite());
  }

  @Test
  void update_pageBased_persistsBoolean() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setPageBased(true);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", null, null);
    req.setPageBasedSite(false);
    Site out = adaptor.updateSite("NightlySite", req);

    assertFalse(existing.isPageBased());
    assertFalse(out.isPageBasedSite());
    verify(siteManager).saveSite(existing);
  }

  @Test
  void update_omittedInjectionFields_leaveStoredValues() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setSiteProtocol("http");
    existing.setDefaultDocument("home.html");
    existing.setDefaultFileExtension("htm");
    existing.setOverrideSystemJQuery(true);
    existing.setOverrideSystemJQueryUI(true);
    existing.setSiteAdditionalHeadContent("<meta name=\"head\">");
    existing.setSiteAfterBodyOpenContent("<div id=\"after-open\">");
    existing.setSiteBeforeBodyCloseContent("<script src=\"/foot.js\"></script>");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("http", existing.getSiteProtocol());
    assertEquals("home.html", existing.getDefaultDocument());
    assertEquals("htm", existing.getDefaultFileExtension());
    assertTrue(existing.isOverrideSystemJQuery());
    assertTrue(existing.isOverrideSystemJQueryUI());
    assertEquals("<meta name=\"head\">", existing.getSiteAdditionalHeadContent());
    assertEquals("<div id=\"after-open\">", existing.getSiteAfterBodyOpenContent());
    assertEquals("<script src=\"/foot.js\"></script>", existing.getSiteBeforeBodyCloseContent());
    assertEquals("http", out.getSiteProtocol());
    assertFalse(req.isSiteProtocolSpecified());
    assertFalse(req.isDefaultDocumentSpecified());
    assertFalse(req.isDefaultFileExtentionSpecified());
    assertFalse(req.isOverrideSystemJQuerySpecified());
    assertFalse(req.isOverrideSystemJQueryUISpecified());
  }

  @Test
  void update_injectionFields_persistTrimmedAndNormalized() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setSiteProtocol("https");
    existing.setDefaultDocument("index.html");
    existing.setDefaultFileExtension("html");
    existing.setOverrideSystemJQuery(true);
    existing.setOverrideSystemJQueryUI(false);
    existing.setSiteAdditionalHeadContent("old-head");
    existing.setSiteAfterBodyOpenContent("old-after");
    existing.setSiteBeforeBodyCloseContent("old-before");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", null, null);
    req.setSiteProtocol(" HTTP ");
    req.setDefaultDocument(" home.html ");
    req.setDefaultFileExtention("htm");
    req.setOverrideSystemJQuery(false);
    req.setOverrideSystemJQueryUI(true);
    req.setSiteAdditionalHeadContent("  <meta name=\"new\">  ");
    req.setSiteAfterBodyOpenContent("  <div id=\"banner\">  ");
    req.setSiteBeforeBodyCloseContent("  <script src=\"/late.js\"></script>  ");
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("http", existing.getSiteProtocol());
    assertEquals("home.html", existing.getDefaultDocument());
    assertEquals("htm", existing.getDefaultFileExtension());
    assertFalse(existing.isOverrideSystemJQuery());
    assertTrue(existing.isOverrideSystemJQueryUI());
    assertEquals("<meta name=\"new\">", existing.getSiteAdditionalHeadContent());
    assertEquals("<div id=\"banner\">", existing.getSiteAfterBodyOpenContent());
    assertEquals("<script src=\"/late.js\"></script>", existing.getSiteBeforeBodyCloseContent());
    assertEquals("http", out.getSiteProtocol());
    assertEquals("home.html", out.getDefaultDocument());
    assertEquals("htm", out.getDefaultFileExtention());
    assertFalse(out.isOverrideSystemJQuery());
    assertTrue(out.isOverrideSystemJQueryUI());
    verify(siteManager).saveSite(existing);

    Site clearBody = body("NightlySite", null, null);
    clearBody.setSiteAfterBodyOpenContent("   ");
    clearBody.setSiteBeforeBodyCloseContent("");
    adaptor.updateSite("NightlySite", clearBody);
    assertEquals("", existing.getSiteAfterBodyOpenContent());
    assertEquals("", existing.getSiteBeforeBodyCloseContent());
  }

  @Test
  void update_invalidProtocolOrDefaultDocument_400() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setSiteProtocol("https");
    existing.setDefaultDocument("index.html");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site blankProtocol = body("NightlySite", null, null);
    blankProtocol.setSiteProtocol("  ");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", blankProtocol))
            .getResponse()
            .getStatus());

    Site unknownProtocol = body("NightlySite", null, null);
    unknownProtocol.setSiteProtocol("ftp");
    assertEquals(
        400,
        assertThrows(
                WebApplicationException.class, () -> adaptor.updateSite("NightlySite", unknownProtocol))
            .getResponse()
            .getStatus());

    Site blankDocument = body("NightlySite", null, null);
    blankDocument.setDefaultDocument(" ");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", blankDocument))
            .getResponse()
            .getStatus());

    Site pathDocument = body("NightlySite", null, null);
    pathDocument.setDefaultDocument("pages/index.html");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", pathDocument))
            .getResponse()
            .getStatus());

    Site dottedDocument = body("NightlySite", null, null);
    dottedDocument.setDefaultDocument("..");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", dottedDocument))
            .getResponse()
            .getStatus());

    assertEquals("https", existing.getSiteProtocol());
    assertEquals("index.html", existing.getDefaultDocument());
    verify(siteManager, never()).saveSite(any());
  }

  @Test
  void update_defaultFileExtention_blankClearsAndDotted_400() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setDefaultFileExtension("html");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site dotted = body("NightlySite", null, null);
    dotted.setDefaultFileExtention(".html");
    assertEquals(
        400,
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", dotted))
            .getResponse()
            .getStatus());
    assertEquals("html", existing.getDefaultFileExtension());
    verify(siteManager, never()).saveSite(any());

    Site blank = body("NightlySite", null, null);
    blank.setDefaultFileExtention("  ");
    Site out = adaptor.updateSite("NightlySite", blank);
    assertEquals("", existing.getDefaultFileExtension());
    assertEquals("", out.getDefaultFileExtention());
  }

  @Test
  void create_omittedSettings_applyDtoDefaults() {
    when(siteManager.findSite("NightlySite")).thenReturn(null);
    PSSite created = new PSSite();
    when(siteManager.createSite()).thenReturn(created);

    Site out = adaptor.createSiteFromRequest(body("NightlySite", "Docs", null));

    assertEquals("https", created.getSiteProtocol());
    assertEquals("index.html", created.getDefaultDocument());
    assertEquals("https", out.getSiteProtocol());
    assertEquals("index.html", out.getDefaultDocument());
    verify(siteManager).saveSite(created);
  }

  @Test
  void create_injectionFields_persist() {
    when(siteManager.findSite("NightlySite")).thenReturn(null);
    PSSite created = new PSSite();
    when(siteManager.createSite()).thenReturn(created);

    Site req = body("NightlySite", "Docs", null);
    req.setSiteProtocol("http");
    req.setDefaultDocument("start.html");
    req.setDefaultFileExtention("html");
    req.setOverrideSystemJQuery(true);
    req.setSiteAfterBodyOpenContent("<div id=\"open\">");
    req.setSiteBeforeBodyCloseContent("<div id=\"close\">");
    Site out = adaptor.createSiteFromRequest(req);

    assertEquals("http", created.getSiteProtocol());
    assertEquals("start.html", created.getDefaultDocument());
    assertEquals("html", created.getDefaultFileExtension());
    assertTrue(created.isOverrideSystemJQuery());
    assertEquals("<div id=\"open\">", created.getSiteAfterBodyOpenContent());
    assertEquals("<div id=\"close\">", created.getSiteBeforeBodyCloseContent());
    assertEquals("http", out.getSiteProtocol());
    verify(siteManager).saveSite(created);
  }

  @Test
  void update_folderRoot_persistsNormalizedPath() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setFolderRoot("//Sites/Old");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", null, null);
    req.setFolderRoot("\\\\Sites\\Nightly");
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("//Sites/Nightly", existing.getFolderRoot());
    assertEquals("//Sites/Nightly", out.getFolderRoot());
    verify(siteManager).saveSite(existing);
  }

  @Test
  void update_omittedFolderRoot_leavesStoredPath() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setFolderRoot("//Sites/Keep");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site req = body("NightlySite", "new desc", null);
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("//Sites/Keep", existing.getFolderRoot());
    assertEquals("//Sites/Keep", out.getFolderRoot());
  }

  @Test
  void update_blankOrUnsafeFolderRoot_400() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setFolderRoot("//Sites/Keep");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);

    Site blank = body("NightlySite", null, null);
    blank.setFolderRoot("  ");
    WebApplicationException blankEx =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", blank));
    assertEquals(400, blankEx.getResponse().getStatus());

    Site unsafe = body("NightlySite", null, null);
    unsafe.setFolderRoot("//Sites/../etc");
    WebApplicationException unsafeEx =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateSite("NightlySite", unsafe));
    assertEquals(400, unsafeEx.getResponse().getStatus());
    assertEquals("//Sites/Keep", existing.getFolderRoot());
    verify(siteManager, never()).saveSite(any());
  }

  @Test
  void update_folderRootUsedByAnotherSite_409() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setFolderRoot("//Sites/Nightly");
    PSSite other = new PSSite();
    other.setName("OtherSite");
    other.setGUID(new PSGuid(PSTypeEnum.SITE, 7));
    other.setFolderRoot("//sites/taken");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findAllSites()).thenReturn(java.util.List.of(existing, other));

    Site req = body("NightlySite", null, null);
    req.setFolderRoot("//Sites/Taken");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", req));
    assertEquals(409, ex.getResponse().getStatus());
    assertEquals("//Sites/Nightly", existing.getFolderRoot());
    verify(siteManager, never()).saveSite(any());
  }

  @Test
  void update_folderRoot_whenSiteListFails_503() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setFolderRoot("//Sites/Nightly");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findAllSites()).thenThrow(new IllegalStateException("catalog down"));

    Site req = body("NightlySite", null, null);
    req.setFolderRoot("//Sites/Other");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", req));
    assertEquals(503, ex.getResponse().getStatus());
    assertEquals("//Sites/Nightly", existing.getFolderRoot());
    verify(siteManager, never()).saveSite(any());
    verify(siteManager, never()).loadSiteModifiable(any(IPSGuid.class));
  }

  @Test
  void update_folderRoot_whenSiteListNull_503() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setFolderRoot("//Sites/Nightly");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findAllSites()).thenReturn(null);

    Site req = body("NightlySite", null, null);
    req.setFolderRoot("//Sites/Other");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", req));
    assertEquals(503, ex.getResponse().getStatus());
    assertEquals("//Sites/Nightly", existing.getFolderRoot());
    verify(siteManager, never()).saveSite(any());
    verify(siteManager, never()).loadSiteModifiable(any(IPSGuid.class));
  }

  @Test
  void update_nameMismatch_400() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    when(siteManager.findSite("NightlySite")).thenReturn(existing);

    Site req = body("OtherName", "x", null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.updateSite("NightlySite", req));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void rename_duplicateName_409() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findSite("OtherSite")).thenReturn(new PSSite());
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameSite("NightlySite", "OtherSite"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void rename_blankName_400() {
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.renameSite("NightlySite", " "));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void rename_illegalName_400() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameSite("NightlySite", "bad/name"));
    assertEquals(400, ex.getResponse().getStatus());
  }

  @Test
  void rename_nonAdmin_403() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> denied.renameSite("NightlySite", "OtherSite"));
    assertEquals(403, ex.getResponse().getStatus());
  }

  @Test
  void rename_withoutFolderRoot_savesNameOnly() throws Exception {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 7));
    existing.setFolderRoot(null);
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findSite("RenamedSite")).thenReturn(null);
    PSSite modifiable = new PSSite();
    modifiable.setName("NightlySite");
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(modifiable);
    IPSSiteDataService data = mock(IPSSiteDataService.class);
    adaptor.setSiteDataService(data);

    Site out = adaptor.renameSite("NightlySite", "RenamedSite");

    assertEquals("RenamedSite", out.getName());
    assertEquals("RenamedSite", modifiable.getName());
    verify(siteManager).saveSite(modifiable);
    verify(data, never()).getSiteProperties(any());
  }

  @Test
  void rename_persistsViaSiteDataService() throws Exception {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 7));
    existing.setFolderRoot("//Sites/NightlySite");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findSite("RenamedSite")).thenReturn(null);
    IPSSiteDataService data = mock(IPSSiteDataService.class);
    PSSiteProperties props = new PSSiteProperties();
    props.setName("NightlySite");
    when(data.getSiteProperties("NightlySite")).thenReturn(props);
    adaptor.setSiteDataService(data);
    PSSite renamed = new PSSite();
    renamed.setName("RenamedSite");
    when(siteManager.findSite("RenamedSite")).thenReturn(null, renamed);

    Site out = adaptor.renameSite("NightlySite", "RenamedSite");

    assertEquals("RenamedSite", out.getName());
    assertEquals("RenamedSite", props.getName().orElse(null));
    verify(data).updateSiteProperties(props);
    verify(siteManager, never()).saveSite(org.mockito.ArgumentMatchers.any(IPSSite.class));
  }

  @Test
  void rename_rollbackAfterNamePersisted_returnsSavedSite() throws Exception {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 7));
    existing.setFolderRoot("//Sites/NightlySite");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    IPSSiteDataService data = mock(IPSSiteDataService.class);
    PSSiteProperties props = new PSSiteProperties();
    props.setName("NightlySite");
    when(data.getSiteProperties("NightlySite")).thenReturn(props);
    when(data.updateSiteProperties(props))
        .thenThrow(
            new PSNavException(
                "setNavonProperties",
                new UnexpectedRollbackException("Transaction rolled back because it has been marked as rollback-only")));
    adaptor.setSiteDataService(data);
    PSSite renamed = new PSSite();
    renamed.setName("RenamedSite");
    when(siteManager.findSite("RenamedSite")).thenReturn(null, renamed);

    Site out = adaptor.renameSite("NightlySite", "RenamedSite");

    assertEquals("RenamedSite", out.getName());
  }

  @Test
  void rename_existingFolder_409() throws Exception {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setFolderRoot("//Sites/NightlySite");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.findSite("TakenFolder")).thenReturn(null);
    IPSSiteDataService data = mock(IPSSiteDataService.class);
    PSSiteProperties props = new PSSiteProperties();
    props.setName("NightlySite");
    when(data.getSiteProperties("NightlySite")).thenReturn(props);
    when(data.updateSiteProperties(props))
        .thenThrow(new PSDataServiceException("Cannot rename site to an existing site folder"));
    adaptor.setSiteDataService(data);

    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.renameSite("NightlySite", "TakenFolder"));
    assertEquals(409, ex.getResponse().getStatus());
  }

  @Test
  void delete_delegatesToSiteManager() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);

    adaptor.deleteSiteByNameOrId("NightlySite");
    verify(siteManager).deleteSite(existing);
  }

  @Test
  void delete_missing_404() {
    when(siteManager.findSite("Missing")).thenReturn(null);
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> adaptor.deleteSiteByNameOrId("Missing"));
    assertEquals(404, ex.getResponse().getStatus());
  }

  @Test
  void delete_nonAdmin_403() {
    WebApplicationException ex =
        assertThrows(
            WebApplicationException.class, () -> denied.deleteSiteByNameOrId("NightlySite"));
    assertEquals(403, ex.getResponse().getStatus());
    verify(siteManager, never()).deleteSite(org.mockito.ArgumentMatchers.any(IPSSite.class));
  }

  @Test
  void update_unknownWorkflow_400_doesNotSaveSite() {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    existing.setDescription("old");
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    SiteFolderWorkflowAssociation workflows = mock(SiteFolderWorkflowAssociation.class);
    when(workflows.prepare(eq(existing), eq("Nope")))
        .thenThrow(new WebApplicationException("Unknown workflow: Nope", Response.Status.BAD_REQUEST));
    adaptor.setSiteWorkflowAssociation(workflows);

    Site req = body("NightlySite", "should-not-save", null);
    req.setWorkflowName("Nope");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> adaptor.updateSite("NightlySite", req));
    assertEquals(400, ex.getResponse().getStatus());
    assertEquals("old", existing.getDescription());
    verify(siteManager, never()).saveSite(any());
    verify(workflows, never()).commit(any());
  }

  @Test
  void update_workflow_commitsAfterSaveAndReloadsName() throws PSNotFoundException {
    PSSite existing = new PSSite();
    existing.setName("NightlySite");
    existing.setGUID(new PSGuid(PSTypeEnum.SITE, 42));
    when(siteManager.findSite("NightlySite")).thenReturn(existing);
    when(siteManager.loadSiteModifiable(existing.getGUID())).thenReturn(existing);
    SiteFolderWorkflowAssociation workflows = mock(SiteFolderWorkflowAssociation.class);
    SiteFolderWorkflowAssociation.Assignment assignment =
        mock(SiteFolderWorkflowAssociation.Assignment.class);
    when(workflows.prepare(eq(existing), eq("Simple Workflow"))).thenReturn(assignment);
    when(workflows.readName(existing)).thenReturn("Simple Workflow");
    adaptor.setSiteWorkflowAssociation(workflows);

    Site req = body("NightlySite", "kept", null);
    req.setWorkflowName("Simple Workflow");
    Site out = adaptor.updateSite("NightlySite", req);

    assertEquals("Simple Workflow", out.getWorkflowName());
    verify(siteManager).saveSite(existing);
    verify(workflows).commit(assignment);
  }

  @Test
  void update_workflow_nonAdmin_403() {
    SiteFolderWorkflowAssociation workflows = mock(SiteFolderWorkflowAssociation.class);
    denied.setSiteWorkflowAssociation(workflows);
    Site req = body("NightlySite", "x", null);
    req.setWorkflowName("Simple Workflow");
    WebApplicationException ex =
        assertThrows(WebApplicationException.class, () -> denied.updateSite("NightlySite", req));
    assertEquals(403, ex.getResponse().getStatus());
    verify(workflows, never()).prepare(any(), any());
    verify(siteManager, never()).saveSite(any());
  }
}
