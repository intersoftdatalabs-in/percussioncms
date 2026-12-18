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

package com.percussion.services.pipeline.model;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Application-level metadata on a pipeline IR document.
 *
 * <p>Includes application security (APP-09 / §5.11): ACL entries, multi-membership merge mode,
 * data encryptor policy, and notifier configuration. Native IR documents default {@code enabled}
 * to {@code true} (executable unless explicitly disabled); classic import copies the classic
 * {@code PSApplication.enabled} flag.
 */
public class PipelineAppMeta {

  /** Classic {@code PSXAcl} multi-membership tokens. */
  public static final String MERGE_USE_MAX = "useMaximumAccess";

  public static final String MERGE_USE_MIN = "useMinimumAccess";
  public static final String MERGE_MERGE_MAX = "mergeMaximumAccess";
  public static final String MERGE_MERGE_MIN = "mergeMinimumAccess";

  private int id;
  private String name;
  private String description;
  private String requestRoot;
  private boolean enabled = true;
  private boolean hidden;
  private String appType;
  private String version;
  /** When true, IR execute records a fail-closed last-trace (stages + timings). */
  private boolean tracingEnabled;
  /** Application ACL entries. Empty means no ACL restriction (legacy/native default). */
  private List<PipelineAclEntryIr> acl = new ArrayList<>();
  /** Classic multi-membership behavior ({@link #MERGE_*}); null keeps classic default. */
  private String aclMultiMembership;
  /** Data encryptor policy; null means no transport encryption requirement. */
  private PipelineEncryptorIr encryptor;
  /** Notifier configuration; null means no notifier. */
  private PipelineNotifierIr notifier;

  public int getId() {
    return id;
  }

  public void setId(int id) {
    this.id = id;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description;
  }

  public String getRequestRoot() {
    return requestRoot;
  }

  public void setRequestRoot(String requestRoot) {
    this.requestRoot = requestRoot;
  }

  public boolean isEnabled() {
    return enabled;
  }

  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  public boolean isHidden() {
    return hidden;
  }

  public void setHidden(boolean hidden) {
    this.hidden = hidden;
  }

  public String getAppType() {
    return appType;
  }

  public void setAppType(String appType) {
    this.appType = appType;
  }

  public String getVersion() {
    return version;
  }

  public void setVersion(String version) {
    this.version = version;
  }

  public boolean isTracingEnabled() {
    return tracingEnabled;
  }

  public void setTracingEnabled(boolean tracingEnabled) {
    this.tracingEnabled = tracingEnabled;
  }

  public List<PipelineAclEntryIr> getAcl() {
    return acl;
  }

  public void setAcl(List<PipelineAclEntryIr> acl) {
    this.acl = acl != null ? new ArrayList<>(acl) : new ArrayList<>();
  }

  public String getAclMultiMembership() {
    return aclMultiMembership;
  }

  public void setAclMultiMembership(String aclMultiMembership) {
    this.aclMultiMembership = aclMultiMembership;
  }

  public PipelineEncryptorIr getEncryptor() {
    return encryptor;
  }

  public void setEncryptor(PipelineEncryptorIr encryptor) {
    this.encryptor = encryptor;
  }

  public PipelineNotifierIr getNotifier() {
    return notifier;
  }

  public void setNotifier(PipelineNotifierIr notifier) {
    this.notifier = notifier;
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) {
      return true;
    }
    if (!(o instanceof PipelineAppMeta that)) {
      return false;
    }
    return id == that.id
        && enabled == that.enabled
        && hidden == that.hidden
        && tracingEnabled == that.tracingEnabled
        && Objects.equals(name, that.name)
        && Objects.equals(description, that.description)
        && Objects.equals(requestRoot, that.requestRoot)
        && Objects.equals(appType, that.appType)
        && Objects.equals(version, that.version)
        && Objects.equals(acl, that.acl)
        && Objects.equals(aclMultiMembership, that.aclMultiMembership)
        && Objects.equals(encryptor, that.encryptor)
        && Objects.equals(notifier, that.notifier);
  }

  @Override
  public int hashCode() {
    return Objects.hash(
        id,
        name,
        description,
        requestRoot,
        enabled,
        hidden,
        appType,
        version,
        tracingEnabled,
        acl,
        aclMultiMembership,
        encryptor,
        notifier);
  }
}
