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

import com.percussion.rest.userfolders.AssignUserFolderItemRequest;
import com.percussion.rest.userfolders.CreateUserFolderRequest;
import com.percussion.rest.userfolders.IUserFoldersAdaptor;
import com.percussion.rest.userfolders.RenameUserFolderRequest;
import com.percussion.rest.userfolders.UserFolderNode;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSDesignGuid;
import com.percussion.services.guidmgr.data.PSGuid;
import com.percussion.services.ui.IPSUiService;
import com.percussion.services.ui.PSUiException;
import com.percussion.services.ui.PSUiServiceLocator;
import com.percussion.services.ui.data.PSHierarchyNode;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.request.PSRequestInfo;
import com.percussion.webservices.ui.IPSUiDesignWs;
import com.percussion.webservices.ui.PSUiWsLocator;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.Response;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

/**
 * Adaptor for Workbench user folders ({@code USER_FILE} / {@link PSHierarchyNode}) across Content
 * Types, Templates, and Slots (CD-02).
 */
@PSSiteManageBean
@Transactional
public class UserFoldersAdaptor implements IUserFoldersAdaptor {

  private static final Logger log = LogManager.getLogger(UserFoldersAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to modify Workbench user folders.";
  static final String PROP_GUID = "guid";
  static final String PROP_OBJECT_KEY = "objectKey";

  private static final Map<String, String> DOMAIN_ROOT_NAMES =
      Map.of(
          "content-types", "contentTypes",
          "templates", "templates",
          "slots", "slots");

  private final Supplier<IPSUiService> uiServiceSupplier;
  private final IPSUserService userService;
  private final BooleanSupplier adminChecker;
  private final Runnable hierarchyCacheRefresher;

  @Autowired
  public UserFoldersAdaptor(IPSUserService userService) {
    this.uiServiceSupplier = PSUiServiceLocator::getUiService;
    this.userService = userService;
    this.adminChecker = this::isCurrentUserAdmin;
    this.hierarchyCacheRefresher = UserFoldersAdaptor::refreshDesignWsHierarchyMaps;
  }

  UserFoldersAdaptor(
      IPSUiService uiService,
      BooleanSupplier adminChecker,
      Runnable hierarchyCacheRefresher) {
    this.uiServiceSupplier = () -> uiService;
    this.userService = null;
    this.adminChecker = adminChecker != null ? adminChecker : () -> true;
    this.hierarchyCacheRefresher =
        hierarchyCacheRefresher != null ? hierarchyCacheRefresher : () -> {};
  }

  UserFoldersAdaptor(IPSUiService uiService, BooleanSupplier adminChecker) {
    this(uiService, adminChecker, null);
  }

  @Override
  public List<UserFolderNode> listNodes(String domain) {
    String normalizedDomain = normalizeDomain(domain);
    String rootName = DOMAIN_ROOT_NAMES.get(normalizedDomain);
    IPSUiService uiService = uiServiceSupplier.get();

    Optional<PSHierarchyNode> rootOpt = findDomainRoot(uiService, rootName);
    if (rootOpt.isEmpty()) {
      return List.of();
    }

    PSHierarchyNode root = rootOpt.get();
    List<PSHierarchyNode> all = uiService.getAllHierarchyNodes();
    // Ensure properties are loaded for placeholder lookup
    Map<String, PSHierarchyNode> byGuid = new HashMap<>();
    for (PSHierarchyNode n : all) {
      byGuid.put(guidKey(n.getGUID()), n);
    }

    String rootGuidKey = guidKey(root.getGUID());
    Set<String> includedIds = new HashSet<>();
    includedIds.add(rootGuidKey);

    boolean added = true;
    while (added) {
      added = false;
      for (PSHierarchyNode n : all) {
        String idKey = guidKey(n.getGUID());
        if (includedIds.contains(idKey)) continue;
        IPSGuid pid = n.getParentId();
        if (pid != null && includedIds.contains(guidKey(pid))) {
          includedIds.add(idKey);
          added = true;
        }
      }
    }

    List<UserFolderNode> out = new ArrayList<>();
    for (PSHierarchyNode n : all) {
      String idKey = guidKey(n.getGUID());
      if (idKey.equals(rootGuidKey) || !includedIds.contains(idKey)) {
        continue;
      }
      PSHierarchyNode loaded = loadWithProperties(uiService, n);
      String parentKey =
          loaded.getParentId() == null || guidKey(loaded.getParentId()).equals(rootGuidKey)
              ? null
              : guidKey(loaded.getParentId());
      out.add(toDto(loaded, normalizedDomain, parentKey));
    }

    out.sort(
        Comparator.comparing(UserFolderNode::getNodeType, Comparator.nullsLast(String::compareTo))
            .thenComparing(UserFolderNode::getName, String.CASE_INSENSITIVE_ORDER));
    return out;
  }

  @Override
  public UserFolderNode createFolder(String domain, CreateUserFolderRequest request) {
    requireAdmin();
    String normalizedDomain = normalizeDomain(domain);
    String folderName = validateFolderName(request != null ? request.getName() : null);

    IPSUiService uiService = uiServiceSupplier.get();
    PSHierarchyNode root = getOrCreateDomainRoot(uiService, DOMAIN_ROOT_NAMES.get(normalizedDomain));
    IPSGuid parentGuid = resolveParentFolderGuid(uiService, root, request.getParentGuid());

    if (hasLiteralSibling(uiService, parentGuid, folderName, null)) {
      throw new WebApplicationException(
          "A folder named '" + folderName + "' already exists.", Response.Status.CONFLICT);
    }

    try {
      PSHierarchyNode created =
          uiService.createHierarchyNode(
              folderName, parentGuid, PSHierarchyNode.NodeType.FOLDER);
      uiService.saveHierarchyNode(created);
      hierarchyCacheRefresher.run();
      String dtoParent = guidKey(parentGuid).equals(guidKey(root.getGUID())) ? null : guidKey(parentGuid);
      return toDto(created, normalizedDomain, dtoParent);
    } catch (PSUiException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @Override
  public UserFolderNode renameFolder(
      String domain, String folderGuid, RenameUserFolderRequest request) {
    requireAdmin();
    String normalizedDomain = normalizeDomain(domain);
    String folderName = validateFolderName(request != null ? request.getName() : null);

    IPSUiService uiService = uiServiceSupplier.get();
    Optional<PSHierarchyNode> rootOpt =
        findDomainRoot(uiService, DOMAIN_ROOT_NAMES.get(normalizedDomain));
    if (rootOpt.isEmpty()) {
      return null;
    }
    PSHierarchyNode root = rootOpt.get();
    PSHierarchyNode target = loadDomainFolder(uiService, root, folderGuid);
    if (target == null) {
      return null;
    }

    if (!target.getName().equalsIgnoreCase(folderName)
        && hasLiteralSibling(uiService, target.getParentId(), folderName, target.getGUID())) {
      throw new WebApplicationException(
          "A folder named '" + folderName + "' already exists.", Response.Status.CONFLICT);
    }

    target.setName(folderName);
    try {
      uiService.saveHierarchyNode(target);
      hierarchyCacheRefresher.run();
      String dtoParent =
          target.getParentId() == null || guidKey(target.getParentId()).equals(guidKey(root.getGUID()))
              ? null
              : guidKey(target.getParentId());
      return toDto(target, normalizedDomain, dtoParent);
    } catch (PSUiException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  @Override
  public void deleteFolder(String domain, String folderGuid) {
    requireAdmin();
    String normalizedDomain = normalizeDomain(domain);
    IPSUiService uiService = uiServiceSupplier.get();
    PSHierarchyNode root =
        findDomainRoot(uiService, DOMAIN_ROOT_NAMES.get(normalizedDomain))
            .orElseThrow(() -> new WebApplicationException(Response.Status.NOT_FOUND));

    PSHierarchyNode target = loadDomainFolder(uiService, root, folderGuid);
    if (target == null) {
      throw new WebApplicationException(Response.Status.NOT_FOUND);
    }
    uiService.deleteHierarchyNode(target.getGUID());
    hierarchyCacheRefresher.run();
  }

  @Override
  public UserFolderNode assignItem(String domain, AssignUserFolderItemRequest request) {
    requireAdmin();
    String normalizedDomain = normalizeDomain(domain);
    if (request == null || StringUtils.isBlank(request.getObjectKey())) {
      throw new IllegalArgumentException("objectKey is required");
    }
    String objectKey = request.getObjectKey().trim();
    String objectGuid = StringUtils.trimToNull(request.getObjectGuid());
    String objectName =
        StringUtils.isNotBlank(request.getObjectName()) ? request.getObjectName().trim() : objectKey;
    String targetFolderGuidStr = StringUtils.trimToNull(request.getTargetFolderGuid());

    IPSUiService uiService = uiServiceSupplier.get();
    Optional<PSHierarchyNode> rootOpt =
        findDomainRoot(uiService, DOMAIN_ROOT_NAMES.get(normalizedDomain));

    // If clearing folder assignment and domain root doesn't exist yet, nothing to do.
    if (targetFolderGuidStr == null && rootOpt.isEmpty()) {
      return null;
    }

    PSHierarchyNode root =
        rootOpt.orElseGet(
            () -> getOrCreateDomainRoot(uiService, DOMAIN_ROOT_NAMES.get(normalizedDomain)));

    PSHierarchyNode existingPlaceholder =
        findExistingPlaceholder(uiService, root, objectKey, objectGuid);

    if (targetFolderGuidStr == null) {
      if (existingPlaceholder != null) {
        uiService.deleteHierarchyNode(existingPlaceholder.getGUID());
        hierarchyCacheRefresher.run();
      }
      return null;
    }

    PSHierarchyNode targetFolder = loadDomainFolder(uiService, root, targetFolderGuidStr);
    if (targetFolder == null) {
      throw new WebApplicationException("Target folder not found", Response.Status.NOT_FOUND);
    }

    try {
      if (existingPlaceholder != null) {
        if (!guidKey(targetFolder.getGUID()).equals(guidKey(existingPlaceholder.getParentId()))) {
          uiService.moveChildren(
              existingPlaceholder.getParentId(),
              targetFolder.getGUID(),
              List.of(existingPlaceholder.getGUID()));
          existingPlaceholder.setParentId(targetFolder.getGUID());
          hierarchyCacheRefresher.run();
        }
        return toDto(existingPlaceholder, normalizedDomain, guidKey(targetFolder.getGUID()));
      }

      PSHierarchyNode created =
          uiService.createHierarchyNode(
              objectKey, targetFolder.getGUID(), PSHierarchyNode.NodeType.PLACEHOLDER);
      created.addProperty(PROP_OBJECT_KEY, objectKey);
      if (objectGuid != null) {
        created.addProperty(PROP_GUID, objectGuid);
      }
      if (!objectName.equals(objectKey)) {
        created.addProperty("label", objectName);
      }
      uiService.saveHierarchyNode(created);
      hierarchyCacheRefresher.run();
      return toDto(created, normalizedDomain, guidKey(targetFolder.getGUID()));
    } catch (PSUiException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  private boolean hasLiteralSibling(
      IPSUiService uiService, IPSGuid parentGuid, String folderName, IPSGuid excludeGuid) {
    String excludeKey = excludeGuid != null ? guidKey(excludeGuid) : null;
    for (PSHierarchyNode sibling : uiService.findHierarchyNodes("%", parentGuid, null)) {
      if (excludeKey != null && excludeKey.equals(guidKey(sibling.getGUID()))) {
        continue;
      }
      if (folderName.equalsIgnoreCase(sibling.getName())) {
        return true;
      }
    }
    return false;
  }

  private PSHierarchyNode findExistingPlaceholder(
      IPSUiService uiService, PSHierarchyNode root, String objectKey, String objectGuid) {
    for (PSHierarchyNode n : listDomainHierarchyNodes(uiService, root)) {
      if (n.getNodeType() != PSHierarchyNode.NodeType.PLACEHOLDER) continue;
      PSHierarchyNode loaded = loadWithProperties(uiService, n);
      Map<String, String> props = loaded.getProperties();
      String pKey = props != null ? props.get(PROP_OBJECT_KEY) : null;
      String pGuid = props != null ? props.get(PROP_GUID) : null;
      boolean hasIdentityProps =
          StringUtils.isNotBlank(pKey) || StringUtils.isNotBlank(pGuid);
      if (objectKey.equalsIgnoreCase(pKey)
          || (objectGuid != null && objectGuid.equalsIgnoreCase(pGuid))
          || (!hasIdentityProps && objectKey.equalsIgnoreCase(loaded.getName()))) {
        return loaded;
      }
    }
    return null;
  }

  private static String normalizeDomain(String domain) {
    if (StringUtils.isBlank(domain)) {
      throw new IllegalArgumentException("domain is required");
    }
    String key = domain.trim().toLowerCase(Locale.ROOT);
    if (!DOMAIN_ROOT_NAMES.containsKey(key)) {
      throw new IllegalArgumentException(
          "Unsupported user folder domain '" + domain + "'. Expected: content-types, templates, slots");
    }
    return key;
  }

  private static String validateFolderName(String raw) {
    if (StringUtils.isBlank(raw)) {
      throw new IllegalArgumentException("Folder name is required");
    }
    String trimmed = raw.trim();
    if (trimmed.contains("/") || trimmed.contains("\\")) {
      throw new IllegalArgumentException("Folder name cannot contain '/' or '\\'");
    }
    if (trimmed.length() > 250) {
      throw new IllegalArgumentException("Folder name must be 250 characters or fewer");
    }
    return trimmed;
  }

  private Optional<PSHierarchyNode> findDomainRoot(IPSUiService uiService, String rootName) {
    List<PSHierarchyNode> roots =
        uiService.findHierarchyNodes(rootName, null, PSHierarchyNode.NodeType.FOLDER);
    for (PSHierarchyNode node : roots) {
      if (node.getParentId() == null && rootName.equalsIgnoreCase(node.getName())) {
        return Optional.of(node);
      }
    }
    return Optional.empty();
  }

  private PSHierarchyNode getOrCreateDomainRoot(IPSUiService uiService, String rootName) {
    Optional<PSHierarchyNode> existing = findDomainRoot(uiService, rootName);
    if (existing.isPresent()) {
      return existing.get();
    }
    try {
      PSHierarchyNode created =
          uiService.createHierarchyNode(rootName, null, PSHierarchyNode.NodeType.FOLDER);
      uiService.saveHierarchyNode(created);
      return created;
    } catch (PSUiException e) {
      throw new WebApplicationException(e.getMessage(), Response.Status.INTERNAL_SERVER_ERROR);
    }
  }

  private IPSGuid resolveParentFolderGuid(
      IPSUiService uiService, PSHierarchyNode root, String parentGuidStr) {
    if (StringUtils.isBlank(parentGuidStr)) {
      return root.getGUID();
    }
    PSHierarchyNode parent = loadDomainFolder(uiService, root, parentGuidStr.trim());
    if (parent == null) {
      throw new WebApplicationException("Parent folder not found", Response.Status.NOT_FOUND);
    }
    return parent.getGUID();
  }

  private PSHierarchyNode loadDomainFolder(
      IPSUiService uiService, PSHierarchyNode root, String folderGuidStr) {
    IPSGuid guid = parseHierarchyGuid(folderGuidStr);
    if (guidKey(guid).equals(guidKey(root.getGUID()))) {
      return null; // Domain root itself cannot be renamed/deleted/targeted directly as a user folder
    }
    Optional<PSHierarchyNode> opt = uiService.findHierarchyNode(guid);
    if (opt.isEmpty()) {
      return null;
    }
    PSHierarchyNode candidate = opt.get();
    if (candidate.getNodeType() != PSHierarchyNode.NodeType.FOLDER) {
      return null;
    }
    // Verify candidate belongs to this domain subtree
    List<PSHierarchyNode> domainNodes = listDomainHierarchyNodes(uiService, root);
    String targetKey = guidKey(candidate.getGUID());
    for (PSHierarchyNode n : domainNodes) {
      if (guidKey(n.getGUID()).equals(targetKey)) {
        return candidate;
      }
    }
    return null;
  }

  private List<PSHierarchyNode> listDomainHierarchyNodes(
      IPSUiService uiService, PSHierarchyNode root) {
    List<PSHierarchyNode> all = uiService.getAllHierarchyNodes();
    String rootKey = guidKey(root.getGUID());
    Set<String> included = new HashSet<>();
    included.add(rootKey);
    boolean added = true;
    while (added) {
      added = false;
      for (PSHierarchyNode n : all) {
        String idKey = guidKey(n.getGUID());
        if (included.contains(idKey)) continue;
        IPSGuid pid = n.getParentId();
        if (pid != null && included.contains(guidKey(pid))) {
          included.add(idKey);
          added = true;
        }
      }
    }
    List<PSHierarchyNode> out = new ArrayList<>();
    for (PSHierarchyNode n : all) {
      String idKey = guidKey(n.getGUID());
      if (!idKey.equals(rootKey) && included.contains(idKey)) {
        out.add(n);
      }
    }
    return out;
  }

  private PSHierarchyNode loadWithProperties(IPSUiService uiService, PSHierarchyNode node) {
    if (node.getNodeType() == PSHierarchyNode.NodeType.PLACEHOLDER
        && (node.getProperties() == null || node.getProperties().isEmpty())) {
      return uiService.findHierarchyNode(node.getGUID()).orElse(node);
    }
    return node;
  }

  private static IPSGuid parseHierarchyGuid(String guidStr) {
    if (StringUtils.isBlank(guidStr)) {
      throw new IllegalArgumentException("folderGuid is required");
    }
    String s = guidStr.trim();
    try {
      if (s.matches("-?\\d+")) {
        return new PSDesignGuid(Long.parseLong(s));
      }
      return new PSDesignGuid(new PSGuid(s));
    } catch (Exception e) {
      throw new IllegalArgumentException("Invalid folder GUID: " + guidStr);
    }
  }

  private static String guidKey(IPSGuid guid) {
    if (guid == null) return "";
    return new PSDesignGuid(guid).toString();
  }

  private static UserFolderNode toDto(
      PSHierarchyNode node, String domain, String parentGuid) {
    Map<String, String> props = node.getProperties();
    String objectKey = props != null ? props.get(PROP_OBJECT_KEY) : null;
    String objectGuid = props != null ? props.get(PROP_GUID) : null;
    String type =
        node.getNodeType() != null
            ? node.getNodeType().name()
            : UserFolderNode.TYPE_FOLDER;
    return new UserFolderNode(
        guidKey(node.getGUID()),
        parentGuid,
        node.getName(),
        type,
        domain,
        objectKey,
        objectGuid);
  }

  private static void refreshDesignWsHierarchyMaps() {
    try {
      IPSUiDesignWs designWs = PSUiWsLocator.getUiDesignWebservice();
      if (designWs != null) {
        designWs.rebuildHierarchyNodeMaps();
      }
    } catch (Exception e) {
      log.debug("Unable to refresh PSUiDesignWs hierarchy maps: {}", e.getMessage());
    }
  }

  private void requireAdmin() {
    if (!adminChecker.getAsBoolean()) {
      throw new WebApplicationException(ADMIN_REQUIRED, Response.Status.FORBIDDEN);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      String userName = PSRequestInfo.getRequestInfo(PSRequestInfo.KEY_USER) instanceof String s ? s : null;
      if (StringUtils.isNotBlank(userName)) {
        return userService.isAdminUser(userName);
      }
      PSCurrentUser current = userService.getCurrentUser();
      return current != null && userService.isAdminUser(current.getName());
    } catch (Exception e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }
}
