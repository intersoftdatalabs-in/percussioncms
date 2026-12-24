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
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * 21-locale ship-matrix parity guard for the residual {@code CmsUi.tmx} backfill
 * (issue #8895, parent #4530): the final 78 non-explorer residual TUs plus the seven
 * one-TU partials named in the issue ({@code gadgets}, {@code finder}, {@code perc.pub},
 * {@code copy.site}, {@code deletepagedialog}, {@code com.percussion.share},
 * {@code activity}) and the {@code perc.ui.users.import.tooltips} bn gap — 86
 * {@code CmsUi.tmx} TUs — plus the two remaining {@code ja-jp} gaps in
 * {@code SystemResources.tmx}.
 *
 * <p>On {@code main} at the #8895 slice start those 86 TUs were the only
 * incomplete non-explorer/non-SSO {@code CmsUi.tmx} TUs outside the other
 * in-flight slices ({@code perc.ui.explorer.*} #4530 explorer track,
 * {@code perc.ui.admin.sso.*} #9013, {@code perc.ui.design} #9001/#9008,
 * {@code perc.ui.editor.*} tracked separately, and the design-modern / assembly
 * keys in open PRs #9018/#9017). This test pins the backfilled set by tuid so a
 * later slice cannot silently re-open a gap here.
 *
 * <p>Asserts every backfilled TU ships non-blank segments for {@code en-us} and
 * the 21 ship-matrix non-en locales, {@code SystemResources.tmx} stays 645/645
 * complete, placeholders survive exactly, the {@code Navigation}/{@code Explorer}/
 * {@code Developer} app-name literals survive, reviewed sense pins hold, and the checked-in translation cache
 * agrees with every shipped segment this slice filled (cache keys
 * {@code sha256(target NUL source)} unchanged). {@code zh-tw} segments derive
 * from {@code zh-cn} via OpenCC {@code s2tw}; {@code lou} comes from the offline
 * {@code i18n_lou_draft} seed and is excluded from the cache-agreement check,
 * mirroring {@code PSAdminMessagesTmxParityTest}.
 */
public class PSCmsUiResidualMessagesTmxParityTest {

  /** Non-en ship-matrix locales every in-scope TU must cover (issue #8895). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Total {@code SystemResources.tmx} translation units. */
  private static final int EXPECTED_SYSTEM_RESOURCES_COUNT = 645;

  /** Message placeholders such as {@code {0}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** App-name literals that must survive translation verbatim in this slice. */
  private static final List<String> EMBEDDED_LITERALS =
      List.of("Navigation", "Explorer", "Developer");

  /** {@code CmsUi.tmx} TUs backfilled by #8895 (incomplete on {@code main} at slice start). */
  private static final Set<String> BACKFILLED_CMS_TUIDS =
      Set.of(
      "com.percussion.share.dao.impl.PSFolderHelper@Reserved Folder Name",
      "perc.ui.activity.gadget@Changes",
      "perc.ui.app.shell@Temporary navigation",
      "perc.ui.app.shell@Unavailable",
      "perc.ui.categories@Add Category",
      "perc.ui.categories@Are you sure you want to delete category \"{0}\"?",
      "perc.ui.categories@Categories",
      "perc.ui.categories@Categories are locked by {0}.",
      "perc.ui.categories@Category name is required.",
      "perc.ui.categories@Delete Category",
      "perc.ui.categories@Lock Tab",
      "perc.ui.categories@Remove Lock",
      "perc.ui.categories@Selectable",
      "perc.ui.categories@Title",
      "perc.ui.contentBrowser@Cancel",
      "perc.ui.contentBrowser@Confirm",
      "perc.ui.contentBrowser@Content Browser",
      "perc.ui.contentBrowser@Loading preview",
      "perc.ui.contentBrowser@No items selected",
      "perc.ui.contentBrowser@Preview",
      "perc.ui.contentBrowser@Search",
      "perc.ui.contentBrowser@Select an item to preview",
      "perc.ui.contentBrowser@Selected item category is not allowed",
      "perc.ui.contentBrowser@Selected item type is not allowed",
      "perc.ui.contentbrowser@Search...",
      "perc.ui.contentexplorer.copyconfirm@Source",
      "perc.ui.contentexplorer.copyconfirm@Target",
      "perc.ui.contentexplorer.relationships@Supplementary links",
      "perc.ui.contentexplorer.sitecopy@Templates",
      "perc.ui.contentexplorer.sitecopy@Workflows",
      "perc.ui.copy.site.dialog@Will Be Created",
      "perc.ui.dashboard.modern@Could not add the gadget.",
      "perc.ui.dashboard.modern@Could not remove the gadget.",
      "perc.ui.dashboard.modern@Could not save the gadget settings.",
      "perc.ui.dashboard.modern@Create blog base templates in Design",
      "perc.ui.dashboard.modern@Days",
      "perc.ui.dashboard.modern@Dismiss",
      "perc.ui.dashboard.modern@Edit Settings",
      "perc.ui.dashboard.modern@Gadget menu",
      "perc.ui.dashboard.modern@Max items",
      "perc.ui.dashboard.modern@Path",
      "perc.ui.dashboard.modern@Save settings",
      "perc.ui.dashboard.modern@Title",
      "perc.ui.dashboard.modern@URL",
      "perc.ui.dashboard.modern@Workflow",
      "perc.ui.deletepagedialog.warning@Confirm",
      "perc.ui.finder.view@The",
      "perc.ui.gadgets.sitewideFramework@Additional Head Content",
      "perc.ui.login.modern@Forgot password?",
      "perc.ui.login.modern@Forgot username?",
      "perc.ui.page.edit.dialog@Template metadata fields",
      "perc.ui.perc.pub.reports@Invalid Site",
      "perc.ui.role.view@Are you sure you want to delete role \"{0}\"?",
      "perc.ui.role.view@Assigned Users",
      "perc.ui.role.view@Available Users",
      "perc.ui.role.view@Create Role",
      "perc.ui.role.view@Edit Role",
      "perc.ui.role.view@Role Name",
      "perc.ui.role.view@Role name is required.",
      "perc.ui.roles.view@Roles",
      "perc.ui.roles@Default homepage",
      "perc.ui.roles@No roles available",
      "perc.ui.roles@Roles",
      "perc.ui.roles@Where members of this role land after sign-in when they have not set a personal default. Same remaining apps as User Profile and Admin Users (Home, Explorer, Navigation, Developer, Publish, Admin). Editor and Design are not new choices.",
      "perc.ui.users.import.tooltips@UserImportUnavailable",
      "perc.ui.users@Account Type",
      "perc.ui.users@Are you sure you want to delete user \"{0}\"?",
      "perc.ui.users@Create User",
      "perc.ui.users@Default Landing Page",
      "perc.ui.users@Directory Service is not configured or disabled.",
      "perc.ui.users@Edit User",
      "perc.ui.users@Email Address",
      "perc.ui.users@Failed to save default landing page.",
      "perc.ui.users@Import",
      "perc.ui.users@Import from Directory",
      "perc.ui.users@Imported successfully.",
      "perc.ui.users@Leave blank to keep current",
      "perc.ui.users@No users found",
      "perc.ui.users@Passwords do not match.",
      "perc.ui.users@Search",
      "perc.ui.users@Search directory users...",
      "perc.ui.users@Use role default",
      "perc.ui.users@Username",
      "perc.ui.users@Username is required.",
      "perc.ui.users@Users",
      "perc.ui.users@When set, overrides the role Homepage for this user after login. Choose Use role default to clear the override and fall back to role Homepage (or Home when roles do not set one)."
      );

  /** {@code SystemResources.tmx} TUs backfilled by #8895 (missing {@code ja-jp}). */
  private static final Set<String> BACKFILLED_SYSTEM_TUIDS =
      Set.of(
      "com.percussion.cx.PSActionManager@Server Admin Access Required",
      "com.percussion.cx.PSFolderActionManager@Ignoring the folder <{0}>, because a folder with that name already exists in the folder <{1}>"
      );

  /**
   * Locales filled by #8895 per backfilled tuid (comma-joined, ship-matrix order).
   * The cache-agreement check is scoped to these filled segments: pre-existing
   * segments in partial TUs predate cache discipline and same-source segments in
   * other namespaces may legitimately carry contextual variants (#9005).
   */
  private static final Map<String, String> FILLED_LOCALES =
      Map.ofEntries(
          Map.entry("com.percussion.share.dao.impl.PSFolderHelper@Reserved Folder Name", "de"),
          Map.entry("perc.ui.activity.gadget@Changes", "te"),
          Map.entry("perc.ui.app.shell@Temporary navigation", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.app.shell@Unavailable", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Add Category", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Are you sure you want to delete category \"{0}\"?", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Categories", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Categories are locked by {0}.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Category name is required.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Delete Category", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Lock Tab", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Remove Lock", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Selectable", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.categories@Title", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Cancel", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Confirm", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Content Browser", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Loading preview", "ar,bn,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@No items selected", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Preview", "ar,bn,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Search", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Select an item to preview", "ar,bn,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Selected item category is not allowed", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentBrowser@Selected item type is not allowed", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentbrowser@Search...", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentexplorer.copyconfirm@Source", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentexplorer.copyconfirm@Target", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentexplorer.relationships@Supplementary links", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentexplorer.sitecopy@Templates", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.contentexplorer.sitecopy@Workflows", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.copy.site.dialog@Will Be Created", "ja-jp"),
          Map.entry("perc.ui.dashboard.modern@Could not add the gadget.", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Could not remove the gadget.", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Could not save the gadget settings.", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Create blog base templates in Design", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Days", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Dismiss", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Edit Settings", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Gadget menu", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Max items", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Path", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Save settings", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Title", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@URL", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.dashboard.modern@Workflow", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.deletepagedialog.warning@Confirm", "ja-jp"),
          Map.entry("perc.ui.finder.view@The", "hi,ru,tr"),
          Map.entry("perc.ui.gadgets.sitewideFramework@Additional Head Content", "ja-jp"),
          Map.entry("perc.ui.login.modern@Forgot password?", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.login.modern@Forgot username?", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.page.edit.dialog@Template metadata fields", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.perc.pub.reports@Invalid Site", "zh-cn"),
          Map.entry("perc.ui.role.view@Are you sure you want to delete role \"{0}\"?", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.role.view@Assigned Users", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.role.view@Available Users", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.role.view@Create Role", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.role.view@Edit Role", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.role.view@Role Name", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.role.view@Role name is required.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.roles.view@Roles", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.roles@Default homepage", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.roles@No roles available", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.roles@Roles", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.roles@Where members of this role land after sign-in when they have not set a personal default. Same remaining apps as User Profile and Admin Users (Home, Explorer, Navigation, Developer, Publish, Admin). Editor and Design are not new choices.", "ar,bn,de,es,fr,he,hi,it,ja-jp,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users.import.tooltips@UserImportUnavailable", "bn"),
          Map.entry("perc.ui.users@Account Type", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Are you sure you want to delete user \"{0}\"?", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Create User", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Default Landing Page", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Directory Service is not configured or disabled.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Edit User", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Email Address", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Failed to save default landing page.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Import", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Import from Directory", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Imported successfully.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Leave blank to keep current", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@No users found", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Passwords do not match.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Search", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Search directory users...", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Use role default", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Username", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Username is required.", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@Users", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("perc.ui.users@When set, overrides the role Homepage for this user after login. Choose Use role default to clear the override and fall back to role Homepage (or Home when roles do not set one).", "ar,bn,de,es,fr,he,hi,it,ja-jp,lou,nb,nl,pl,pt,ru,sv,te,tr,uk,zh-cn,zh-tw"),
          Map.entry("com.percussion.cx.PSActionManager@Server Admin Access Required", "ja-jp"),
          Map.entry("com.percussion.cx.PSFolderActionManager@Ignoring the folder <{0}>, because a folder with that name already exists in the folder <{1}>", "ja-jp")
      );

  /** Reviewed product-sense pins (source en-us -> locale -> expected segment). */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
      Map.entry(
      "Categories",
          Map.ofEntries(
            Map.entry("es", "Categorías")
          )
      ),
      Map.entry(
      "The ",
          Map.ofEntries(
            Map.entry("ru", "The"),
            Map.entry("tr", "The")
          )
      ),
      Map.entry(
      "Directory Service is not configured or disabled.",
          Map.ofEntries(
            Map.entry("de", "Der Verzeichnisdienst ist nicht konfiguriert oder deaktiviert.")
          )
      ),
      Map.entry(
      "Default Landing Page",
          Map.ofEntries(
            Map.entry("zh-cn", "默认目标页面")
          )
      ),
      Map.entry(
      "Create blog base templates in Design",
          Map.ofEntries(
            Map.entry("ja-jp", "Design でブログベーステンプレートを作成")
          )
      ),
      Map.entry(
      "Lock Tab",
          Map.ofEntries(
            Map.entry("de", "Sperr-Registerkarte")
          )
      ),
      Map.entry(
      "Account Type",
          Map.ofEntries(
            Map.entry("de", "Kontotyp")
          )
      ),
      Map.entry(
      "Server Admin Access Required",
          Map.ofEntries(
            Map.entry("ja-jp", "サーバー管理者アクセスが必要です")
          )
      ),
      Map.entry(
      "Where members of this role land after sign-in when they have not set a personal default. Same remaining apps as User Profile and Admin Users (Home, Explorer, Navigation, Developer, Publish, Admin). Editor and Design are not new choices.",
          Map.ofEntries(
            Map.entry("de", "Wohin Mitglieder dieser Rolle nach der Anmeldung landen, wenn sie keinen persönlichen Standard festgelegt haben. Gleiche verbleibende Apps wie in Benutzerprofil und Admin-Benutzern (Home, Explorer, Navigation, Developer, Publish, Admin). Editor und Design sind keine neuen Optionen.")
          )
      ),
      Map.entry(
      "When set, overrides the role Homepage for this user after login. Choose Use role default to clear the override and fall back to role Homepage (or Home when roles do not set one).",
          Map.ofEntries(
            Map.entry("zh-cn", "设置后，登录后将覆盖该用户的角色主页。选择“使用角色默认值”可清除覆盖并回退到角色主页（或当角色未设置主页时回退到主页）。")
          )
      )
      );

  @Test
  public void residualSlice_coversShipMatrix() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", BACKFILLED_CMS_TUIDS);
    assertEquals(
        BACKFILLED_CMS_TUIDS.size(),
        cms.size(),
        "Backfilled #8895 CmsUi.tmx TU set drifted: update the pin deliberately");
    List<String> gaps = gapsFor(cms);
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx residual TUs missing ship-matrix segments (#8895): " + gaps);
  }

  @Test
  public void systemResources_coversShipMatrix() throws Exception {
    Map<String, Map<String, String>> all =
        loadSegsByTuid("SystemResources.tmx", null);
    assertEquals(
        EXPECTED_SYSTEM_RESOURCES_COUNT,
        all.size(),
        "SystemResources.tmx TU count changed: update the #8895 pin deliberately");
    assertTrue(
        all.keySet().containsAll(BACKFILLED_SYSTEM_TUIDS),
        "Backfilled #8895 SystemResources.tmx TUs missing");
    List<String> gaps = gapsFor(all);
    assertTrue(
        gaps.isEmpty(),
        "SystemResources.tmx TUs missing ship-matrix segments (#8895): " + gaps);
  }

  @Test
  public void backfilledTus_preservePlaceholders() throws Exception {
    Map<String, Map<String, String>> all = loadAllBackfilled();
    List<String> offenders = new ArrayList<>();
    for (String tuid : all.keySet()) {
      Map<String, String> segs = all.get(tuid);
      String en = segs.get("en-us");
      List<String> expected = placeholderTokens(en == null ? "" : en);
      if (expected.isEmpty()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        List<String> actual = placeholderTokens(segs.getOrDefault(lang, ""));
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Backfilled placeholders not preserved (#8895): " + offenders);
  }

  @Test
  public void backfilledTus_preserveEmbeddedLiterals() throws Exception {
    Map<String, Map<String, String>> all = loadAllBackfilled();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : all.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        for (String literal : EMBEDDED_LITERALS) {
          int enCount = countOccurrences(en, literal);
          if (enCount == 0) {
            continue;
          }
          int got = countOccurrences(seg, literal);
          if (got != enCount) {
            offenders.add(
                tuid + " [" + lang + "] literal " + literal + " en=" + enCount + " got=" + got);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Backfilled embedded literals not preserved (#8895): " + offenders);
  }

  @Test
  public void residualSensePins_hold() throws Exception {
    Map<String, Map<String, String>> all = loadAllBackfilled();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : SENSE_PINS.entrySet()) {
      String en = pin.getKey();
      boolean matchedAnyTu = false;
      for (Map.Entry<String, Map<String, String>> entry : all.entrySet()) {
        Map<String, String> segs = entry.getValue();
        if (!en.equals(segs.get("en-us"))) {
          continue;
        }
        matchedAnyTu = true;
        for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
          String actual = segs.get(e.getKey());
          if (!e.getValue().equals(actual)) {
            offenders.add(
                entry.getKey()
                    + " ["
                    + e.getKey()
                    + "] expected="
                    + e.getValue()
                    + " actual="
                    + actual);
          }
        }
      }
      if (!matchedAnyTu) {
        offenders.add("pin source not found in backfilled TUs: " + en);
      }
    }
    assertTrue(
        offenders.isEmpty(), "Backfilled product-sense pins failed (#8895): " + offenders);
  }

  @Test
  public void filledSegments_cacheAgreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> all = loadAllBackfilled();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> filled : FILLED_LOCALES.entrySet()) {
      String tuid = filled.getKey();
      Map<String, String> segs = all.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String lang : filled.getValue().split(",")) {
        if (lang.isBlank() || "lou".equals(lang)) {
          continue;
        }
        String seg = segs.get(lang);
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (!seg.equals(cachedValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped TMX filled segments (#8895): "
            + offenders);
  }

  /**
   * Cache-agreement coverage for the two pre-existing {@code Imported} template TUs whose
   * zh-cn/zh-tw segments this slice corrected from the merchandise-import sense
   * (进口/進口) to the software-import sense (导入/導入). These TUs are not in {@link
   * #FILLED_LOCALES} (their segments predate this slice), so {@link
   * #filledSegments_cacheAgreesWithShippedTmx()} never checked their cache keys
   * {@code sha256("zh-tw" NUL "Imported")} and {@code sha256("zh-tw" NUL "Imported ")}
   * (trailing space) — the {@code zh-tw} cache entries still held 進口 while the TMX
   * shipped 導入 (Erlang BLOCK on PR #9025). Scoped to zh-cn/zh-tw: other locales on
   * these TUs predate cache discipline and have no cache entries at all.
   */
  @Test
  public void correctedImportedSegments_cacheAgreesWithShippedTmx() throws Exception {
    Map<String, String> expectedEnByTuid =
        Map.of(
            "perc.ui.template.design.view@Imported", "Imported ",
            "perc.ui.template.create@Imported", "Imported");
    Map<String, Map<String, String>> segsByTuid =
        loadSegsByTuid("CmsUi.tmx", expectedEnByTuid.keySet());
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> expected : expectedEnByTuid.entrySet()) {
      String tuid = expected.getKey();
      Map<String, String> segs = segsByTuid.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      String en = segs.get("en-us");
      if (!expected.getValue().equals(en)) {
        offenders.add(tuid + " [en-us] expected=" + expected.getValue() + " actual=" + en);
        continue;
      }
      for (String lang : List.of("zh-cn", "zh-tw")) {
        String seg = segs.get(lang);
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (!seg.equals(cachedValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
      // Sense pin: software-import term, never the merchandise-import term.
      assertEquals("\u5c0e\u5165", segs.get("zh-tw"), tuid + " [zh-tw] sense regressed");
      assertEquals("\u5bfc\u5165", segs.get("zh-cn"), tuid + " [zh-cn] sense regressed");
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with corrected Imported segments (#8895, PR #9025): "
            + offenders);
  }

  private static List<String> gapsFor(Map<String, Map<String, String>> segsByTuid) {
    List<String> gaps = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      Map<String, String> segs = entry.getValue();
      if (isBlank(segs.get("en-us"))) {
        gaps.add(entry.getKey() + " [en-us]");
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if (isBlank(segs.get(lang))) {
          gaps.add(entry.getKey() + " [" + lang + "]");
        }
      }
    }
    return gaps;
  }

  private static Map<String, Map<String, String>> loadAllBackfilled() throws Exception {
    Map<String, Map<String, String>> all = new LinkedHashMap<>();
    all.putAll(loadSegsByTuid("CmsUi.tmx", BACKFILLED_CMS_TUIDS));
    all.putAll(loadSegsByTuid("SystemResources.tmx", BACKFILLED_SYSTEM_TUIDS));
    return all;
  }

  private static boolean isBlank(String s) {
    return s == null || s.isBlank();
  }

  private static List<String> placeholderTokens(String seg) {
    List<String> tokens = new ArrayList<>();
    Matcher matcher = PLACEHOLDER.matcher(seg);
    while (matcher.find()) {
      tokens.add(matcher.group());
    }
    Collections.sort(tokens);
    return tokens;
  }

  private static int countOccurrences(String haystack, String needle) {
    int count = 0;
    int idx = haystack.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = haystack.indexOf(needle, idx + needle.length());
    }
    return count;
  }

  /**
   * Load segments for one canonical bundle. When {@code onlyTuids} is non-null,
   * only those tuids are collected; otherwise every TU in the bundle.
   */
  private static Map<String, Map<String, String>> loadSegsByTuid(
      String fileName, Set<String> onlyTuids) throws Exception {
    Path tmx = resolveCatalogTmx(fileName);
    assertNotNull(tmx, fileName + " not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(tmx);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (onlyTuids != null && !onlyTuids.contains(tuid)) {
        continue;
      }
      Map<String, String> segs = segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        if (lang.isBlank()) {
          continue;
        }
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segs.putIfAbsent(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return segsByTuid;
  }

  private static Path resolveCatalogTmx(String name) throws URISyntaxException {
    URL url = PSCmsUiResidualMessagesTmxParityTest.class.getResource("/i18n/" + name);
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", name),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", name),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Path resolveTranslateCache() {
    Path[] candidates =
        new Path[] {
          Paths.get("scripts", "cache", "i18n_translate.json"),
          Paths.get("modules", "perc-i18n", "scripts", "cache", "i18n_translate.json"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Document parse(Path tmx) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (var reader = Files.newBufferedReader(tmx)) {
      return factory.newDocumentBuilder().parse(new InputSource(reader));
    }
  }

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("xml:lang");
    }
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("lang");
    }
    return lang != null ? lang : "";
  }

  private static String normalizeLang(String raw) {
    if (raw == null || raw.isBlank()) {
      return "";
    }
    return raw.trim().toLowerCase(Locale.ROOT).replace('_', '-');
  }

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    expect(raw, pos, '{');
    skipWs(raw, pos);
    if (peek(raw, pos) == '}') {
      return map;
    }
    while (true) {
      skipWs(raw, pos);
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      expect(raw, pos, ':');
      skipWs(raw, pos);
      String value = readJsonString(raw, pos);
      map.put(key, value);
      skipWs(raw, pos);
      char c = peek(raw, pos);
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c == '}') {
        break;
      }
      throw new IllegalArgumentException("Unexpected char '" + c + "' in cache JSON");
    }
    return map;
  }

  private static void skipWs(String raw, int[] pos) {
    while (pos[0] < raw.length()
        && (raw.charAt(pos[0]) == ' '
            || raw.charAt(pos[0]) == '\n'
            || raw.charAt(pos[0]) == '\r'
            || raw.charAt(pos[0]) == '\t')) {
      pos[0]++;
    }
  }

  private static char peek(String raw, int[] pos) {
    if (pos[0] >= raw.length()) {
      throw new IllegalArgumentException("Truncated cache JSON");
    }
    return raw.charAt(pos[0]);
  }

  private static void expect(String raw, int[] pos, char want) {
    if (peek(raw, pos) != want) {
      throw new IllegalArgumentException("Expected '" + want + "' in cache JSON");
    }
    pos[0]++;
  }

  private static String readJsonString(String raw, int[] pos) {
    expect(raw, pos, '"');
    StringBuilder sb = new StringBuilder();
    while (true) {
      char c = peek(raw, pos);
      if (c == '"') {
        pos[0]++;
        return sb.toString();
      }
      if (c != '\\') {
        sb.append(c);
        pos[0]++;
        continue;
      }
      pos[0]++;
      char e = peek(raw, pos);
      pos[0]++;
      switch (e) {
        case '"':
          sb.append('"');
          break;
        case '\\':
          sb.append('\\');
          break;
        case 'f':
          sb.append('\f');
          break;
        case 'n':
          sb.append('\n');
          break;
        case 'r':
          sb.append('\r');
          break;
        case 't':
          sb.append('\t');
          break;
        case 'b':
          sb.append('\b');
          break;
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException("Bad escape in cache JSON");
      }
    }
  }
}
