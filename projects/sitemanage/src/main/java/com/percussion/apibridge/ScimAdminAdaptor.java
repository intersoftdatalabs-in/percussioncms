/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import com.percussion.rest.scim.IScimAdminAdaptor;
import com.percussion.rest.scim.ScimAdminConfig;
import com.percussion.rest.scim.ScimTokenResult;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.user.data.PSCurrentUser;
import com.percussion.user.service.IPSUserService;
import jakarta.ws.rs.WebApplicationException;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.function.BooleanSupplier;
import java.util.function.Supplier;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;

/**
 * Admin SCIM provisioning configuration (#9124, parent #8977). Every method requires the Admin
 * role. Bearer tokens are 32 random bytes (base64url); only their SHA-256 hash is persisted via
 * {@link ScimConfigStore}, and generate/rotate returns the plaintext exactly once. Rotation
 * replaces the stored hash atomically, so the previous token stops working immediately.
 */
@PSSiteManageBean
@Lazy
public class ScimAdminAdaptor implements IScimAdminAdaptor {

  private static final Logger log = LogManager.getLogger(ScimAdminAdaptor.class);

  static final String ADMIN_REQUIRED = "Admin role required to manage SCIM provisioning";

  private static final int TOKEN_BYTES = 32;

  private final ScimConfigStore store;
  private final BooleanSupplier adminChecker;

  @Autowired private IPSUserService userService;

  public ScimAdminAdaptor() {
    this(ScimConfigStore.production(), null);
  }

  ScimAdminAdaptor(ScimConfigStore store, BooleanSupplier adminChecker) {
    this.store = store != null ? store : ScimConfigStore.production();
    this.adminChecker = adminChecker != null ? adminChecker : this::isCurrentUserAdmin;
  }

  ScimAdminAdaptor(Supplier<Path> registryFile, BooleanSupplier adminChecker) {
    this(new ScimConfigStore(registryFile), adminChecker);
  }

  @Override
  public ScimAdminConfig getConfig() {
    requireAdmin();
    return toWire(store.load());
  }

  @Override
  public ScimAdminConfig setEnabled(boolean enabled) {
    requireAdmin();
    ScimConfigStore.Config current = store.load();
    ScimConfigStore.Config next =
        new ScimConfigStore.Config(enabled, current.tokenHashHex(), current.tokenCreatedAt());
    store.save(next);
    log.info("SCIM provisioning {} by Admin", enabled ? "enabled" : "disabled");
    return toWire(next);
  }

  @Override
  public ScimTokenResult generateToken() {
    requireAdmin();
    byte[] raw = new byte[TOKEN_BYTES];
    new SecureRandom().nextBytes(raw);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    String createdAt = Instant.now().toString();
    ScimConfigStore.Config current = store.load();
    store.save(
        new ScimConfigStore.Config(
            current.enabled(), ScimConfigStore.sha256Hex(token), createdAt));
    log.info("SCIM bearer token generated/rotated by Admin");
    return new ScimTokenResult(token, createdAt);
  }

  @Override
  public void revokeToken() {
    requireAdmin();
    ScimConfigStore.Config current = store.load();
    store.save(new ScimConfigStore.Config(current.enabled(), null, null));
    log.info("SCIM bearer token revoked by Admin");
  }

  private ScimAdminConfig toWire(ScimConfigStore.Config config) {
    ScimAdminConfig wire = new ScimAdminConfig();
    wire.setEnabled(config.enabled());
    wire.setTokenConfigured(config.tokenHashHex() != null && !config.tokenHashHex().isBlank());
    wire.setTokenCreatedAt(config.tokenCreatedAt());
    return wire;
  }

  private void requireAdmin() {
    if (!adminChecker.getAsBoolean()) {
      throw new WebApplicationException(ADMIN_REQUIRED, 403);
    }
  }

  boolean isCurrentUserAdmin() {
    if (userService == null) {
      return false;
    }
    try {
      PSCurrentUser current = userService.getCurrentUser();
      if (current == null || StringUtils.isBlank(current.getName())) {
        return false;
      }
      return userService.isAdminUser(current.getName());
    } catch (PSDataServiceException e) {
      log.debug("Unable to resolve current user for Admin check: {}", e.getMessage());
      return false;
    }
  }
}
