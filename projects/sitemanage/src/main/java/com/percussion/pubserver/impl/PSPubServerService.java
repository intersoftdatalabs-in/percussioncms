// REFACTORED: CP-JAVA11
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
package com.percussion.pubserver.impl;

import static com.percussion.share.service.exception.PSParameterValidationUtils.validateParameters;
import static com.percussion.utils.service.impl.PSSiteConfigUtils.removeServerEntry;
import static org.apache.commons.lang3.StringUtils.EMPTY;
import static org.apache.commons.lang3.StringUtils.equalsIgnoreCase;
import static org.apache.commons.lang3.StringUtils.isBlank;
import static org.apache.commons.lang3.StringUtils.isNotBlank;
import static org.apache.commons.lang3.Validate.notNull;

import com.percussion.legacy.security.deprecated.PSAesCBC;
import com.percussion.pubserver.IPSPubServerService;
import com.percussion.pubserver.data.PSPubServerConnectionTest;
import com.percussion.pubserver.data.PSPublishServerInfo;
import com.percussion.pubserver.data.PSPublishServerProperty;
import com.percussion.pubserver.impl.helper.PSPubServerPropertyHelper;
import com.percussion.rx.delivery.impl.PSAmazonS3DeliveryHandler;
import com.percussion.rx.delivery.impl.PSBaseDeliveryHandler;
import com.percussion.rx.publisher.IPSRxPublisherService;
import com.percussion.security.PSEncryptionException;
import com.percussion.security.PSEncryptor;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.server.PSServer;
import com.percussion.services.PSBaseServiceLocator;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.contentchange.IPSContentChangeService;
import com.percussion.services.contentchange.data.PSContentChangeType;
import com.percussion.services.error.PSNotFoundException;
import com.percussion.services.guidmgr.IPSGuidManager;
import com.percussion.services.publisher.IPSEdition;
import com.percussion.services.publisher.IPSPubStatus;
import com.percussion.services.publisher.IPSPublisherService;
import com.percussion.services.publisher.PSPublisherServiceLocator;
import com.percussion.services.pubserver.IPSDatabasePubServerFilesService;
import com.percussion.services.pubserver.IPSPubServer;
import com.percussion.services.pubserver.IPSPubServerDao;
import com.percussion.services.pubserver.data.PSDatabasePubServer;
import com.percussion.services.pubserver.data.PSDatabasePubServer.DriverType;
import com.percussion.services.pubserver.data.PSPubServer;
import com.percussion.services.pubserver.data.PSPubServerProperty;
import com.percussion.services.sitemgr.IPSSite;
import com.percussion.services.sitemgr.IPSSiteManager;
import com.percussion.share.data.PSEnumVals;
import com.percussion.share.service.exception.PSDataServiceException;
import com.percussion.share.service.exception.PSValidationException;
import com.percussion.share.validation.PSValidationErrorsBuilder;
import com.percussion.sitemanage.dao.IPSSitePublishDao;
import com.percussion.sitemanage.data.PSPubInfo;
import com.percussion.sitemanage.data.PSPublisherInfo;
import com.percussion.sitemanage.data.PSSaasSiteConfig;
import com.percussion.sitemanage.data.PSSiteConfig;
import com.percussion.sitemanage.data.PSSitePublishJob;
import com.percussion.sitemanage.impl.PSSitePublishDaoHelper;
import com.percussion.sitemanage.service.IPSSiteDataService;
import com.percussion.sitemanage.service.IPSSiteDataService.PublishType;
import com.percussion.sitemanage.service.IPSSitePublishService.PubType;
import com.percussion.sitemanage.service.IPSSitePublishStatusService;
import com.percussion.utils.PSNamedLockManager;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.service.IPSUtilityService;
import com.percussion.webservices.publishing.IPSPublishingWs;
import java.beans.PropertyChangeEvent;
import java.beans.PropertyChangeListener;
import java.io.File;
import java.io.IOException;
import java.text.MessageFormat;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.apache.commons.lang3.ArrayUtils;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;

/**
 * See the interface for documentation.
 *
 * @author leonardohildt
 * @author ignacioerro
 */
@Component("pubServerService")
@Lazy
@Service
public class PSPubServerService implements IPSPubServerService {
  // Our Placeholder for the FTP password
  public static final String PASSWORD_ENTRY = "passwordEntry";

  private static final Logger log = LogManager.getLogger(PSPubServerService.class);
  private static final String SITEID_NOT_BLANK = "Site id cannot be blank.";

  private final IPSPubServerDao pubServerDao;
  private final IPSSiteManager siteMgr;
  private final IPSDatabasePubServerFilesService serverFileService;
  private final IPSSiteDataService siteDataService;
  private final IPSSitePublishStatusService statusService;
  private final IPSGuidManager guidMgr;
  private final IPSRxPublisherService rxPubService;
  private final PSNamedLockManager lockMgr;
  private final IPSSitePublishDao sitePublishDao;
  private final IPSPublisherService publisherService;
  private final IPSContentChangeService contentChangeService;
  private final IPSUtilityService utilityService;
  private IPSPublishingWs pubWs;
  private SecureKeyRotationListener secureKeyRotationListener;

  private static Map<String, Object> handlerMap;

  @Autowired
  public PSPubServerService(
      IPSPubServerDao pubServerDao,
      IPSSiteManager siteMgr,
      @Qualifier("sys_dbPubServerFileService") IPSDatabasePubServerFilesService serverFileService,
      IPSSiteDataService siteDataService,
      IPSSitePublishStatusService statusService,
      IPSGuidManager guidMgr,
      IPSRxPublisherService rxPubService,
      IPSSitePublishDao sitePublishDao,
      IPSPublisherService publisherService,
      IPSContentChangeService contentChangeService,
      IPSUtilityService utilityService)
      throws PSNotFoundException {
    this.pubServerDao = pubServerDao;
    this.siteMgr = siteMgr;
    this.serverFileService = serverFileService;
    this.siteDataService = siteDataService;
    this.statusService = statusService;
    this.guidMgr = guidMgr;
    this.rxPubService = rxPubService;
    this.sitePublishDao = sitePublishDao;
    this.publisherService = publisherService;
    this.contentChangeService = contentChangeService;
    this.utilityService = utilityService;

    lockMgr = new PSNamedLockManager(5000);

    // Adding Secure Key Rotation Listener, such that Encrypted Pwds can be reencrypted
    // on rotation of secure key.
    secureKeyRotationListener = new SecureKeyRotationListener();
    PSEncryptor encryptor =
        PSEncryptor.getInstance(
            "AES", PathUtils.getRxDir(null).getAbsolutePath().concat(PSEncryptor.SECURE_DIR));
    encryptor.addPropertyChangeListener(secureKeyRotationListener);
  }

  /**
   * Returns a map of all pubserver handlers the _only tagged pubservers represent non-default
   * pubservers
   *
   * @return Map of all the pub server handlers
   */
  private Map<String, Object> generatePubServerHandlerMap() throws PSNotFoundException {
    var pubsvc = PSPublisherServiceLocator.getPublisherService();
    var handlerMap = new HashMap<String, Object>();
    for (var type :
        List.of(
            "ftp",
            "ftp_only",
            "ftps",
            "ftps_only",
            "sftp",
            "sftp_only",
            "filesystem",
            "filesystem_only",
            "database",
            "amazon_s3",
            "amazon_s3_only")) {
      var tmp = pubsvc.loadDeliveryType(type);
      handlerMap.put(type, PSBaseServiceLocator.getBean(tmp.getBeanName()));
    }
    return handlerMap;
  }

  @Override
  public PSPublishServerInfo getPubServer(String siteId, String serverId)
      throws PSPubServerServiceException {
    if (isBlank(siteId)) throw new IllegalArgumentException(SITEID_NOT_BLANK);
    if (isBlank(serverId)) throw new IllegalArgumentException("Server id cannot be blank.");
    try {
      var site = siteMgr.findSite(getSiteGuid(siteId));
      if (site == null) throw new PSPubServerServiceException("Invalid site " + siteId);
      var pubServer = pubServerDao.findPubServer(getPubServerGuid(serverId)).orElse(null);
      if (pubServer == null) throw new PSPubServerServiceException("Invalid server " + serverId);
      if (!serverBelongsToSite(site.getGUID(), pubServer))
        throw new PSPubServerServiceException(
            "Invalid server " + pubServer.getName() + " for site " + site.getName());
      return toPSPublishServerInfo(pubServer, site, true);
    } catch (Exception e) {
      throw new PSPubServerServiceException(PSExceptionUtils.getMessageForLog(e), e);
    }
  }

  private List<PSPublishServerInfo> getPubServerList(String siteId, boolean loadProperties)
      throws PSPubServerServiceException {
    if (isBlank(siteId)) {
      throw new IllegalArgumentException(SITEID_NOT_BLANK);
    }

    List<PSPublishServerInfo> serversList = new ArrayList<>();
    try {
      IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
      List<PSPubServer> servers = pubServerDao.findPubServersBySite(site.getGUID());

      if (servers == null) {
        throw new PSPubServerServiceException("No servers in the system for the given site.");
      } else {
        for (PSPubServer server : servers) {
          serversList.add(toPSPublishServerInfo(server, site, false));
        }
      }
    } catch (Exception ex) {
      String msg = "Failed to get the list of publish servers";
      log.error("{} Error: {}", msg, PSExceptionUtils.getMessageForLog(ex));
      log.debug(ex);
      throw new PSPubServerServiceException(msg, ex);
    }
    return serversList;
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.pubserver.IPSPubServerService#getPubServerList()
   */
  @Override
  public List<PSPublishServerInfo> getPubServerList(String siteId)
      throws PSPubServerServiceException {
    return getPubServerList(siteId, false);
  }

  private boolean isDatabaseType(String type) {
    return equalsIgnoreCase(type, PUBLISH_DB_TYPE);
  }

  @Override
  public synchronized PSPublishServerInfo createPubServer(
      String siteId, String serverName, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSValidationException, PSNotFoundException {
    if (isBlank(siteId)) {
      throw new IllegalArgumentException(SITEID_NOT_BLANK);
    }

    convertPasswordFromBase64(pubServerInfo);

    serverName = getPubServerName(serverName);

    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    String siteName = (site.getName() != null) ? site.getName().trim() : "";
    serverName = (serverName != null) ? serverName.trim() : "";

    PSPubServer server;
    PSPubServer currentDefaultServer = getDefaultPubServer(site.getGUID());

    validateServerName(serverName, "", siteId);
    validateProperties(pubServerInfo, siteId, true);

    site = siteMgr.findSite(siteName);
    PSDatabasePubServer dbPubServer = null;

    if (isDatabaseType(pubServerInfo.getType())) {
      // Test the connection and update the DB configuration files
      dbPubServer = createDatabasePubServer(siteName, serverName, pubServerInfo, site);
    }

    if (StringUtils.isBlank(pubServerInfo.getServerType())) {
      pubServerInfo.setServerType(PSPubServer.PRODUCTION);
    }

    try {
      server = pubServerDao.createServer(site);

      server.setName(serverName);
      server.setDescription(pubServerInfo.getDescription());
      server.setServerType(pubServerInfo.getServerType());

      boolean isDefaultServer = pubServerInfo.getIsDefault();
      boolean isXmlSet = Boolean.parseBoolean(pubServerInfo.findProperty(XML_FLAG));
      String formatValue = isXmlSet ? XML_FLAG : HTML_FLAG;

      setPublishType(
          server,
          pubServerInfo.getType(),
          pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY),
          pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_SECURE_FTP_PROPERTY),
          isDefaultServer,
          formatValue);
      updatePublishTypeForStaging(server);

      // Set properties to the server
      setProperties(server, pubServerInfo, site);

      // If this is the default server
      if (isDefaultServer) {
        siteDataService.setPublishServerAsDefault(site, server);
      }

      // Creates a full publish edition for the server
      siteDataService.createPublishingItemsForPubServer(site, server, isDefaultServer);

      /*
       * Check if the server being updated is the same default server. If not, then
       * the previous default server needs to be updated in order to change the publishing type
       * and update the content list appropriately.
       *
       */
      boolean clearIncrementalQueue = false;
      if (currentDefaultServer != null) {
        clearIncrementalQueue =
            updatePreviousDefaultPubServer(currentDefaultServer, server, site, isDefaultServer);
      }

      pubServerDao.savePubServer(server);
      if (dbPubServer != null) {
        serverFileService.saveDatabasePubServer(dbPubServer);
      }

      // Create staging ondemand editions
      if (PSPubServer.STAGING.equalsIgnoreCase(server.getServerType().orElse(""))) {
        sitePublishDao.addStagingPublishNow(site);
        sitePublishDao.addStagingUnpublishNow(site);
      }

      if (clearIncrementalQueue) {
        clearLiveIncrementalQueue(site);
      }
    } catch (Exception ex) {
      log.error(PSExceptionUtils.getMessageForLog(ex));
      log.debug(ex);
      throw new PSPubServerServiceException(ex.getMessage(), ex);
    }

    return toPSPublishServerInfo(server, site, true);
  }

  @Override
  public PSPublishServerInfo updatePubServer(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (isBlank(siteId)) {
      throw new IllegalArgumentException(SITEID_NOT_BLANK);
    }
    if (isBlank(serverId)) {
      throw new IllegalArgumentException("Server id cannot be blank.");
    }

    boolean locked = tryToLockSite(siteId);

    try {
      // Partial PUT bodies must not run the full property replace (that clears the stored
      // driver, folder, type, default flag, and secrets) and must not decode secrets that
      // are not in the body. Grouped dispatch below preserves the original branch order.
      PSPublishServerInfo partialUpdate = dispatchPartialUpdate(siteId, serverId, pubServerInfo);
      if (partialUpdate != null) {
        return partialUpdate;
      }

      return applyFullPropertyReplace(siteId, serverId, pubServerInfo);
    } finally {
      if (locked) tryToUnlockSite(siteId);
    }
  }

  /**
   * Full property replace for a PUT body that matches no partial shape. Validates the name and
   * properties, replaces the driver/type/format, stores the properties, and follows default-flag
   * and edition side effects. Called with the site lock held.
   */
  private PSPublishServerInfo applyFullPropertyReplace(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    convertPasswordFromBase64(pubServerInfo);

    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));

    PSPubServer server = null;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }

    String serverName = getPubServerName(pubServerInfo.getServerName());

    String currentServerName = (server.getName() != null) ? server.getName().trim() : "";
    String newServerName = (serverName != null) ? serverName : currentServerName;

    PSPubServer currentDefaultServer = getDefaultPubServer(site.getGUID());

    /*
     * Validate the server name and properties for the publishing server to be updated
     */
    validateServerName(newServerName, currentServerName, siteId);
    validateProperties(pubServerInfo, siteId, false);

    server.setName(newServerName);

    if (pubServerInfo.getDescription() != null) {
      server.setDescription(pubServerInfo.getDescription().trim());
    }

    String oldType = server.getPublishType();
    boolean isDefaultServer = pubServerInfo.getIsDefault();

    if (pubServerInfo.getType() != null) {
      boolean isXmlSet = Boolean.parseBoolean(pubServerInfo.findProperty(XML_FLAG));
      String formatValue = isXmlSet ? XML_FLAG : HTML_FLAG;
      setPublishType(
          server,
          pubServerInfo.getType(),
          pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY),
          pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_SECURE_FTP_PROPERTY),
          isDefaultServer,
          formatValue);
      updatePublishTypeForStaging(server);
    }

    setProperties(server, pubServerInfo, site);

    if (isDefaultServer) {
      siteDataService.setPublishServerAsDefault(site, server);
    }

    PSPubServer oldServer = pubServerDao.findPubServer(server.getServerId()).orElse(null);
    siteDataService.updateServerEditions(site, oldServer, server, isDefaultServer);

    /*
     * Check if the server being updated is the same default server. If not, then
     * the previous default server needs to be updated in order to change the publishing type
     * and update the content list appropriately.
     *
     */
    boolean clearIncrementalQueue =
        updatePreviousDefaultPubServer(currentDefaultServer, server, site, isDefaultServer);

    if (!server.isSamePublish(oldServer)) {
      server.setHasFullPublished(false);
      if (isDefaultServer) {
        clearIncrementalQueue = true;
      }
    }

    String error =
        updateDBConfigFiles(site, oldType, currentServerName, newServerName, pubServerInfo);
    if (error != null) {
      throw new PSPubServerServiceException(error);
    }

    pubServerDao.savePubServer(server);

    try {
      removeServerEntry(site.getName(), server.getServerId());
    } catch (IOException e) {
      log.error(
          "Failed to update site configure cache . Error: {}",
          PSExceptionUtils.getMessageForLog(e));
    }

    if (clearIncrementalQueue) {
      clearLiveIncrementalQueue(site);
    }

    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Route a partial PUT body to its matching *-only updater. Returns the updater result, or {@code
   * null} when no partial shape matches and the caller must run the full property replace. Group
   * order preserves the original inline chain: identity, host, port/user, database, database
   * connection triple, S3, secrets, then folder.
   */
  private PSPublishServerInfo dispatchPartialUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    PSPublishServerInfo partial = dispatchIdentityOnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    partial = dispatchHostOnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    partial = dispatchPortUserOnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    partial = dispatchDatabaseOnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    partial = dispatchDatabaseConnectionOnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    partial = dispatchS3OnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    partial = dispatchSecretOnlyUpdate(siteId, serverId, pubServerInfo);
    if (partial != null) {
      return partial;
    }
    return dispatchFolderOnlyUpdate(siteId, serverId, pubServerInfo);
  }

  /**
   * Name-only and default-flag-only PUTs. Neither may run the full property replace (that clears
   * driver, folder, type, and secrets) nor decode a password that is not in the body.
   *
   * @return the updater result, or {@code null} when the body is not an identity-only PUT.
   */
  private PSPublishServerInfo dispatchIdentityOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSDeliveryServerRename.isNameOnly(pubServerInfo)) {
      return updateNameOnly(siteId, serverId, pubServerInfo);
    }
    if (PSDeliveryServerDefaultUpdate.isDefaultOnly(pubServerInfo)) {
      return updateDefaultOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Host-only PUTs. FTP, SFTP, and FTPS share one body shape (the stored driver selects FTP vs
   * SFTP vs FTPS apply); database hosts have their own shape. Neither may run the full property
   * replace nor decode a password that is not in the body.
   *
   * @return the updater result, or {@code null} when the body is not a host-only PUT.
   */
  private PSPublishServerInfo dispatchHostOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSFtpDeliveryHostUpdate.isHostOnly(pubServerInfo)
        || PSSftpDeliveryHostUpdate.isHostOnly(pubServerInfo)
        || PSFtpsDeliveryHostUpdate.isHostOnly(pubServerInfo)) {
      return updateDeliveryHostOnly(siteId, serverId, pubServerInfo);
    }
    if (PSDatabaseDeliveryHostUpdate.isHostOnly(pubServerInfo)) {
      return updateDatabaseHostOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Port-only and user-id-only PUTs. FTP, SFTP, FTPS, and database share each body shape; the
   * stored driver selects the apply path. Neither may run the full property replace.
   *
   * @return the updater result, or {@code null} when the body is not a port/user-only PUT.
   */
  private PSPublishServerInfo dispatchPortUserOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSFtpDeliveryPortUpdate.isPortOnly(pubServerInfo)
        || PSSftpDeliveryPortUpdate.isPortOnly(pubServerInfo)
        || PSFtpsDeliveryPortUpdate.isPortOnly(pubServerInfo)
        || PSDatabaseDeliveryPortUpdate.isPortOnly(pubServerInfo)) {
      return updateDeliveryPortOnly(siteId, serverId, pubServerInfo);
    }
    if (PSFtpDeliveryUserUpdate.isUserOnly(pubServerInfo)
        || PSSftpDeliveryUsernameUpdate.isUsernameOnly(pubServerInfo)
        || PSFtpsDeliveryUserUpdate.isUserOnly(pubServerInfo)
        || PSDatabaseDeliveryUserUpdate.isUserOnly(pubServerInfo)) {
      return updateDeliveryUserOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Database-name-only, Oracle SID-only, Oracle schema-only, and MSSQL owner-only PUTs. None may
   * run the full property replace nor decode a password that is not in the body.
   *
   * @return the updater result, or {@code null} when the body is not a database-only PUT.
   */
  private PSPublishServerInfo dispatchDatabaseOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSDatabaseDeliveryDatabaseNameUpdate.isDatabaseNameOnly(pubServerInfo)) {
      return updateDatabaseNameOnly(siteId, serverId, pubServerInfo);
    }
    if (PSDatabaseDeliverySidUpdate.isSidOnly(pubServerInfo)) {
      return updateOracleSidOnly(siteId, serverId, pubServerInfo);
    }
    if (PSDatabaseDeliverySchemaUpdate.isSchemaOnly(pubServerInfo)) {
      return updateOracleSchemaOnly(siteId, serverId, pubServerInfo);
    }
    if (PSDatabaseDeliveryOwnerUpdate.isOwnerOnly(pubServerInfo)) {
      return updateMssqlOwnerOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Database host/user-id/password connection-triple PUT. The single secret value is
   * base64-decoded before apply (product norm); the host and user id travel plain. None of the
   * three may be blank or the masked placeholder, and no other property may change. Neither may
   * this run the full property replace. The response masks the stored secret as {@code
   * passwordEntry} via {@code toPSPublishServerInfo}.
   *
   * @return the updater result, or {@code null} when the body is not a connection-only PUT.
   */
  private PSPublishServerInfo dispatchDatabaseConnectionOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSDatabaseDeliveryConnectionUpdate.isConnectionOnly(pubServerInfo)) {
      return updateDatabaseConnectionOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * S3 bucket-only, region-only, access-key-only, and secret-key-only PUTs. None may run the full
   * property replace nor decode secrets that are not in the body. Single key values are
   * base64-decoded inside their updater (product norm) and stored encrypted with PSEncryptor.
   *
   * @return the updater result, or {@code null} when the body is not an S3-only PUT.
   */
  private PSPublishServerInfo dispatchS3OnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSAmazonS3DeliveryBucketUpdate.isBucketOnly(pubServerInfo)) {
      return updateS3BucketOnly(siteId, serverId, pubServerInfo);
    }
    if (PSAmazonS3DeliveryRegionUpdate.isRegionOnly(pubServerInfo)) {
      return updateS3RegionOnly(siteId, serverId, pubServerInfo);
    }
    if (PSAmazonS3DeliveryAccessKeyUpdate.isAccessKeyOnly(pubServerInfo)) {
      return updateS3AccessKeyOnly(siteId, serverId, pubServerInfo);
    }
    if (PSAmazonS3DeliverySecretKeyUpdate.isSecretKeyOnly(pubServerInfo)) {
      return updateS3SecretKeyOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Password-only (FTP, database, and SFTP key passphrase share one body shape; the stored driver
   * selects the apply path) and SFTP private-key-only PUTs. The single secret value is
   * base64-decoded inside its updater (product norm); the stored passphrase is left untouched on
   * the private-key path. Neither may run the full property replace.
   *
   * @return the updater result, or {@code null} when the body is not a secret-only PUT.
   */
  private PSPublishServerInfo dispatchSecretOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSFtpDeliveryPasswordUpdate.isPasswordOnly(pubServerInfo)
        || PSDatabaseDeliveryPasswordUpdate.isPasswordOnly(pubServerInfo)
        || PSSftpDeliveryPassphraseUpdate.isPassphraseOnly(pubServerInfo)) {
      return updateDeliveryPasswordOnly(siteId, serverId, pubServerInfo);
    }
    if (PSSftpDeliveryPrivateKeyUpdate.isPrivateKeyOnly(pubServerInfo)) {
      return updateSftpPrivateKeyOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Folder-only PUT. A blank folder clears only the stored folder. Local, FTP, FTPS, and
   * SFTP share this body shape; the stored driver selects Local vs FTP vs FTPS vs SFTP apply.
   * Must not run the full property replace.
   *
   * @return the updater result, or {@code null} when the body is not a folder-only PUT.
   */
  private PSPublishServerInfo dispatchFolderOnlyUpdate(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    if (PSFtpDeliveryFolderUpdate.isFolderOnly(pubServerInfo)
        || PSLocalDeliveryFolderUpdate.isFolderOnly(pubServerInfo)
        || PSSftpDeliveryFolderUpdate.isFolderOnly(pubServerInfo)
        || PSFtpsDeliveryFolderUpdate.isFolderOnly(pubServerInfo)) {
      return updateDeliveryFolderOnly(siteId, serverId, pubServerInfo);
    }
    return null;
  }

  /**
   * Save only the delivery-server name. Does not replace properties, change the driver, type, or
   * default flag, or decode a password. Blank, overlong, invalid, and duplicate names throw before
   * {@code savePubServer}. Edition names and database config files follow the stored name when it
   * changes.
   */
  private PSPublishServerInfo updateNameOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    String currentName = server.getName() != null ? server.getName().trim() : "";
    String newName = PSDeliveryServerRename.normalizedName(pubServerInfo);
    validateServerName(newName, currentName, siteId);
    if (currentName.equals(newName)) {
      return toPSPublishServerInfo(server, site, true);
    }
    PSPubServer oldServer = pubServerDao.findPubServer(server.getServerId()).orElse(null);
    PSDeliveryServerRename.apply(server, newName);
    PSPubServer currentDefaultServer = getDefaultPubServer(site.getGUID());
    boolean isDefaultServer =
        currentDefaultServer != null && currentDefaultServer.getServerId() == server.getServerId();
    if (oldServer != null) {
      siteDataService.updateServerEditions(site, oldServer, server, isDefaultServer);
    }
    if (server.isDatabaseType()) {
      renameDatabasePubServerFiles(currentName, newName, server);
    }
    pubServerDao.savePubServer(server);
    try {
      removeServerEntry(site.getName(), server.getServerId());
    } catch (IOException e) {
      log.error(
          "Failed to update site configure cache . Error: {}",
          PSExceptionUtils.getMessageForLog(e));
    }
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Mark only the delivery-server default flag. Does not replace properties, change the name,
   * driver, or type, or decode a password. {@code isDefault} must be true. A server that is already
   * the site default is not a write. The previous default loses the GET/list badge after a
   * successful save. Publish types, editions, and the incremental queue are not rewritten.
   */
  private PSPublishServerInfo updateDefaultOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDeliveryServerDefaultUpdate.validate(pubServerInfo);
    PSPubServer currentDefaultServer = getDefaultPubServer(site.getGUID());
    if (PSDeliveryServerDefaultUpdate.alreadyDefault(server, currentDefaultServer)) {
      return toPSPublishServerInfo(server, site, true);
    }
    // Flag-only: store the site default id. Do not run setPublishServerAsDefault
    // (that walks every full edition and NPEs when an edition has no pub server,
    // and it also rewrites the site root from this server's folder). Do not demote
    // the previous default's publish type / editions without promoting this server.
    IPSSite siteMod = siteMgr.loadSiteModifiable(site.getGUID());
    PSDeliveryServerDefaultUpdate.apply(siteMod, server);
    siteMgr.saveSite(siteMod);
    IPSSite refreshedSite = siteMgr.findSite(getSiteGuid(siteId));
    return toPSPublishServerInfo(server, refreshedSite == null ? siteMod : refreshedSite, true);
  }

  /**
   * Rename on-disk database publish config to the new server name. Connection properties stay on
   * the stored server; this path does not re-test the database.
   */
  private void renameDatabasePubServerFiles(
      String currentName, String newName, PSPubServer server) throws PSDataServiceException {
    PSDatabasePubServer dbServer = new PSDatabasePubServer(server);
    dbServer.setName(currentName);
    serverFileService.deleteDatabasePubServer(dbServer);
    dbServer.setName(newName);
    serverFileService.saveDatabasePubServer(dbServer);
  }

  /**
   * Save only the {@code serverip} property. Does not rename the server or replace the
   * property set. FTPS servers use {@link PSFtpsDeliveryHostUpdate}; SFTP servers use {@link
   * PSSftpDeliveryHostUpdate}; other drivers use {@link PSFtpDeliveryHostUpdate} (FTP-only;
   * Local/SFTP throw before {@code savePubServer}). Blank, overlong, and wrong-driver bodies
   * throw before {@code savePubServer}.
   */
  private PSPublishServerInfo updateDeliveryHostOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    String driver = server.getPropertyValue(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY).orElse("");
    if ("FTPS".equalsIgnoreCase(driver)) {
      PSFtpsDeliveryHostUpdate.apply(server, pubServerInfo);
    } else if ("SFTP".equalsIgnoreCase(driver)) {
      PSSftpDeliveryHostUpdate.apply(server, pubServerInfo);
    } else {
      PSFtpDeliveryHostUpdate.apply(server, pubServerInfo);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the database {@code server} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-database drivers throw before {@code savePubServer}.
   */
  private PSPublishServerInfo updateDatabaseHostOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDatabaseDeliveryHostUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save the database {@code server}, {@code userid}, and {@code password} connection triple.
   * Does not rename the server or replace the property set. Blank or overlong host, user id, or
   * password, the masked placeholder, and non-database drivers throw before {@code
   * savePubServer}. The stored secret is never echoed: the response masks it as {@code
   * passwordEntry} via {@code toPSPublishServerInfo}.
   */
  private PSPublishServerInfo updateDatabaseConnectionOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    convertPasswordFromBase64(pubServerInfo);
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDatabaseDeliveryConnectionUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the {@code port} property. Does not rename the server or replace the property set.
   * Database drivers use {@link PSDatabaseDeliveryPortUpdate}; SFTP servers use {@link
   * PSSftpDeliveryPortUpdate}; FTPS servers use {@link PSFtpsDeliveryPortUpdate}; other drivers
   * use {@link PSFtpDeliveryPortUpdate} (FTP-only; Local/database-driver bodies throw before {@code
   * savePubServer}).
   */
  private PSPublishServerInfo updateDeliveryPortOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    String driver = server.getPropertyValue(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY).orElse("");
    if (PSDatabaseDeliveryHostUpdate.isDatabaseDeliveryDriver(driver)) {
      PSDatabaseDeliveryPortUpdate.apply(server, pubServerInfo);
    } else if ("SFTP".equalsIgnoreCase(driver)) {
      PSSftpDeliveryPortUpdate.apply(server, pubServerInfo);
    } else if ("FTPS".equalsIgnoreCase(driver)) {
      PSFtpsDeliveryPortUpdate.apply(server, pubServerInfo);
    } else {
      PSFtpDeliveryPortUpdate.apply(server, pubServerInfo);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the {@code userid} property. Does not rename the server or replace the property
   * set. Database drivers use {@link PSDatabaseDeliveryUserUpdate}; SFTP servers use {@link
   * PSSftpDeliveryUsernameUpdate}; FTPS servers use {@link PSFtpsDeliveryUserUpdate}; other
   * drivers use {@link PSFtpDeliveryUserUpdate} (FTP-only; Local/database-driver bodies throw
   * before {@code savePubServer}).
   */
  private PSPublishServerInfo updateDeliveryUserOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    String driver = server.getPropertyValue(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY).orElse("");
    if (PSDatabaseDeliveryHostUpdate.isDatabaseDeliveryDriver(driver)) {
      PSDatabaseDeliveryUserUpdate.apply(server, pubServerInfo);
    } else if ("SFTP".equalsIgnoreCase(driver)) {
      PSSftpDeliveryUsernameUpdate.apply(server, pubServerInfo);
    } else if ("FTPS".equalsIgnoreCase(driver)) {
      PSFtpsDeliveryUserUpdate.apply(server, pubServerInfo);
    } else {
      PSFtpDeliveryUserUpdate.apply(server, pubServerInfo);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the {@code password} property. Does not rename the server or replace the property
   * set. Database drivers use {@link PSDatabaseDeliveryPasswordUpdate}; SFTP servers use {@link
   * PSSftpDeliveryPassphraseUpdate} (stored key passphrase; the private key is left untouched);
   * other drivers use {@link PSFtpDeliveryPasswordUpdate} (FTP-only; Local/FTPS/S3 throw before
   * {@code savePubServer}). Blank, overlong, the masked placeholder, and wrong-driver bodies
   * throw before {@code savePubServer}. The stored secret is never echoed: the response masks it
   * as {@code passwordEntry} via {@code toPSPublishServerInfo}.
   */
  private PSPublishServerInfo updateDeliveryPasswordOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    convertPasswordFromBase64(pubServerInfo);
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    String driver = server.getPropertyValue(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY).orElse("");
    if (PSDatabaseDeliveryHostUpdate.isDatabaseDeliveryDriver(driver)) {
      PSDatabaseDeliveryPasswordUpdate.apply(server, pubServerInfo);
    } else if ("SFTP".equalsIgnoreCase(driver)) {
      PSSftpDeliveryPassphraseUpdate.apply(server, pubServerInfo);
    } else {
      PSFtpDeliveryPasswordUpdate.apply(server, pubServerInfo);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the SFTP {@code privateKey} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-SFTP drivers throw before {@code savePubServer}.
   * Host, port, user id, folder, driver, name, the default flag, and the stored passphrase are
   * not decoded from this body and are left stored. The stored private key is never echoed.
   */
  private PSPublishServerInfo updateSftpPrivateKeyOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    convertPrivateKeyFromBase64(pubServerInfo);
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSSftpDeliveryPrivateKeyUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the database {@code database} property. Does not rename the server or replace the
   * property set. Blank, overlong, Oracle, and non-MySQL/MSSQL drivers throw before {@code
   * savePubServer}.
   */
  private PSPublishServerInfo updateDatabaseNameOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDatabaseDeliveryDatabaseNameUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the Oracle {@code sid} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-Oracle drivers throw before {@code savePubServer}.
   */
  private PSPublishServerInfo updateOracleSidOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDatabaseDeliverySidUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the Oracle {@code schema} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-Oracle drivers throw before {@code savePubServer}.
   */
  private PSPublishServerInfo updateOracleSchemaOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDatabaseDeliverySchemaUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the MSSQL {@code owner} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-MSSQL drivers throw before {@code savePubServer}.
   */
  private PSPublishServerInfo updateMssqlOwnerOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSDatabaseDeliveryOwnerUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the Amazon S3 {@code bucketlocation} property. Does not rename the server or
   * replace the property set. Blank, overlong, and non-S3 drivers throw before {@code
   * savePubServer}. Access key and secret key are not decoded from this body.
   */
  private PSPublishServerInfo updateS3BucketOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSAmazonS3DeliveryBucketUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the Amazon S3 {@code region} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-S3 drivers throw before {@code savePubServer}. Access
   * key and secret key are not decoded from this body.
   */
  private PSPublishServerInfo updateS3RegionOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSAmazonS3DeliveryRegionUpdate.apply(server, pubServerInfo);
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the Amazon S3 {@code accesskey} property. Does not rename the server or replace the
   * property set. Blank, overlong, and non-S3 drivers throw before {@code savePubServer}. Bucket,
   * region, and secret key are not decoded from this body. The decoded key is stored encrypted
   * with {@code PSEncryptor} (mirroring the full-edit path for {@code encryptableProperties});
   * the stored secret key is never echoed.
   */
  private PSPublishServerInfo updateS3AccessKeyOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    convertAccessKeyFromBase64(pubServerInfo);
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSAmazonS3DeliveryAccessKeyUpdate.apply(server, pubServerInfo);
    String accessKey =
        server.getPropertyValue(IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY).orElse("");
    try {
      server.addProperty(
          IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY,
          PSEncryptor.encryptString(
              PSServer.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR), accessKey));
    } catch (Exception e) {
      throw new PSPubServerServiceException(
          "Error occurred while encrypting the server properties.", e);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the Amazon S3 {@code securitykey} property. Does not rename the server or replace
   * the property set. Blank, overlong, and non-S3 drivers throw before {@code savePubServer}.
   * Bucket, region, and access key are not decoded from this body. The decoded key is stored
   * encrypted with {@code PSEncryptor} (mirroring the full-edit path for {@code
   * encryptableProperties}); the stored secret key is never echoed.
   */
  private PSPublishServerInfo updateS3SecretKeyOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    convertSecretKeyFromBase64(pubServerInfo);
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    PSAmazonS3DeliverySecretKeyUpdate.apply(server, pubServerInfo);
    String secretKey =
        server.getPropertyValue(IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY).orElse("");
    try {
      server.addProperty(
          IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY,
          PSEncryptor.encryptString(
              PSServer.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR), secretKey));
    } catch (Exception e) {
      throw new PSPubServerServiceException(
          "Error occurred while encrypting the server properties.", e);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  /**
   * Save only the {@code folder} property. Does not rename the server or replace the property
   * set. A Local driver uses {@link PSLocalDeliveryFolderUpdate}; SFTP uses {@link
   * PSSftpDeliveryFolderUpdate}; FTPS uses {@link PSFtpsDeliveryFolderUpdate}; FTP (and other
   * drivers) use {@link PSFtpDeliveryFolderUpdate}. A blank folder stores an empty folder.
   * Overlong and wrong-driver bodies throw before {@code savePubServer}.
   */
  private PSPublishServerInfo updateDeliveryFolderOnly(
      String siteId, String serverId, PSPublishServerInfo pubServerInfo)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
    PSPubServer server;
    try {
      server = pubServerDao.loadPubServerModifiable(getPubServerGuid(serverId));
    } catch (Exception ex) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.", ex);
    }
    if (server == null) {
      throw new PSPubServerServiceException(
          "The server you are trying to act on no longer exists in the system.");
    }
    String driver = server.getPropertyValue(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY).orElse("");
    if ("Local".equalsIgnoreCase(driver)) {
      PSLocalDeliveryFolderUpdate.apply(server, pubServerInfo);
    } else if ("SFTP".equalsIgnoreCase(driver)) {
      PSSftpDeliveryFolderUpdate.apply(server, pubServerInfo);
    } else if ("FTPS".equalsIgnoreCase(driver)) {
      PSFtpsDeliveryFolderUpdate.apply(server, pubServerInfo);
    } else {
      PSFtpDeliveryFolderUpdate.apply(server, pubServerInfo);
    }
    pubServerDao.savePubServer(server);
    return toPSPublishServerInfo(server, site, true);
  }

  private void clearLiveIncrementalQueue(IPSSite site) {
    clearIncrementalQueue(site, PSContentChangeType.PENDING_LIVE);
  }

  private void clearStagingIncrementalQueue(IPSSite site) {
    clearIncrementalQueue(site, PSContentChangeType.PENDING_STAGED);
  }

  private void clearIncrementalQueue(IPSSite site, PSContentChangeType changeType) {
    try {
      contentChangeService.deleteChangeEventsForSite(site.getSiteId(), changeType);
    } catch (Exception e) {
      log.error(
          "Failed to clear the incremental queue for site: {}, Error: {}",
          site.getName(),
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
  }

  /**
   * Gets the publish server name and validate the name.
   *
   * @param serverName the info contains the publish server name in question, assumed not <code>null
   *     </code>.
   * @return the publish server name. It may be <code>null</code> or empty if the info does not
   *     contain the name.
   */
  private String getPubServerName(String serverName) throws PSPubServerServiceException {
    serverName = StringUtils.trim(serverName);

    if (StringUtils.isBlank(serverName)) {
      throw new PSPubServerServiceException("The server name cannot be empty.");
    }

    return serverName;
  }

  @Override
  public List<PSPublishServerInfo> deleteServer(String siteId, String serverId)
      throws PSPubServerServiceException, PSDataServiceException, PSNotFoundException {
    boolean locked = tryToLockSite(siteId);

    try {
      IPSSite site = siteMgr.findSite(getSiteGuid(siteId));
      PSPubServer pubServer = pubServerDao.findPubServer(getPubServerGuid(serverId)).orElse(null);

      if (pubServer == null) {
        throw new PSPubServerServiceException(
            "The Server you have selected doesn't exist in the system. Please refresh and try"
                + " again.");
      }

      if (site == null) {
        throw new PSPubServerServiceException(
            "The Site you have selected doesn't exist in the system. Please refresh and try"
                + " again.");
      }

      if (PSSitePublishDaoHelper.isSiteDefaultServer(
          site.getDefaultPubServer(), pubServer.getServerId())) {
        throw new PSPubServerServiceException(
            "The server cannot be deleted because it is the default server.");
      }

      List<PSSitePublishJob> jobs = statusService.getCurrentJobsBySite(siteId);
      for (PSSitePublishJob job : jobs) {
        if (pubServer.getServerId() == job.getPubServerId()) {
          throw new PSPubServerServiceException(
              "The server is being used by other user and cannot be deleted.");
        }
      }
      if (PSPubServer.STAGING.equalsIgnoreCase(pubServer.getServerType().orElse(""))) {
        clearStagingIncrementalQueue(site);
      }
      deletePubServer(pubServer);

      return getPubServerList(siteId);
    } finally {
      if (locked) {
        tryToUnlockSite(siteId);
      }
    }
  }

  /*
   * (non-Javadoc)
   * @see com.percussion.pubserver.IPSPubServerService#deletePubServersBySite(com.percussion.utils.guid.IPSGuid)
   */
  public void deletePubServersBySite(IPSGuid siteId) {
    notNull(siteId);

    List<PSPubServer> pubServers = pubServerDao.findPubServersBySite(siteId);
    if (pubServers == null) {
      return;
    }

    for (PSPubServer pubServer : pubServers) {
      try {
        deletePubServer(pubServer);
      } catch (PSPubServerServiceException | PSNotFoundException e) {
        log.error(
            "Error deleting publishing server: {} Error:{}",
            pubServer.getName(),
            PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
    }
  }

  @Override
  public void stopPublishing(String jobId) throws PSPubServerServiceException {
    Long job = null;
    try {
      job = Long.parseLong(jobId);
    } catch (Exception e) {
      throw new PSPubServerServiceException("Error trying to stop publishing.");
    }
    rxPubService.cancelPublishingJob(job);
  }

  @Override
  public Boolean isDefaultServerModified(String siteId) {
    if (isBlank(siteId)) {
      throw new IllegalArgumentException(SITEID_NOT_BLANK);
    }

    IPSSite site = siteMgr.findSite(getSiteGuid(siteId));

    IPSPubServer server = pubServerDao.findPubServer(site.getDefaultPubServer()).orElse(null);

    return serverFileService.isServerModified(site.getSiteId(), server.getName());
  }

  @Override
  public Map<String, Boolean> getAvailableDrivers() {
    return serverFileService.getAvailableDrivers();
  }

  @Override
  public String getDefaultFolderLocation(
      String siteId, String publishType, String driver, String serverType) {
    IPSSite site = null;
    String defaultFolderLocation = "";
    String type = null;
    boolean isStaging = false;

    try {
      site = siteMgr.findSite(getSiteGuid(siteId));
    } catch (Exception e) {
      log.error(
          "The site {} does not exist. Error: {}", siteId, PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }

    if (publishType.equalsIgnoreCase(PUBLISH_FILE_TYPE) && driver.equalsIgnoreCase(DRIVER_LOCAL)) {
      type = PublishType.filesystem.toString();
      isStaging = serverType.equalsIgnoreCase("STAGING");
    }
    if (publishType.equalsIgnoreCase(PUBLISH_FILE_TYPE) && (driver.equalsIgnoreCase(DRIVER_FTP))) {
      type = PublishType.ftp.toString();
    }
    if (publishType.equalsIgnoreCase(PUBLISH_FILE_TYPE) && driver.equalsIgnoreCase(DRIVER_SFTP)) {
      type = PublishType.sftp.toString();
    }
    if (publishType.equalsIgnoreCase(PUBLISH_FILE_TYPE) && driver.equalsIgnoreCase(DRIVER_FTPS)) {
      type = PublishType.ftps.toString();
    }

    if (site != null && type != null) {
      defaultFolderLocation = siteDataService.getDefaultPublishingRoot(site, type, "");
      if (isStaging) {
        defaultFolderLocation = defaultFolderLocation.replace("Deployment", "Staging/Deployment");
      }
    }

    return normalizePath(defaultFolderLocation);
  }

  /*
   * (non-Javadoc)
   *
   * @see
   * com.percussion.pubserver.IPSPubServerService#getDefaultPubServer()
   */
  @Override
  public PSPubServer getDefaultPubServer(IPSGuid siteId) throws PSNotFoundException {
    return PSSitePublishDaoHelper.getDefaultPubServer(siteId);
  }

  @Override
  public PSPubServer getStagingPubServer(IPSGuid siteId) throws PSNotFoundException {
    return PSSitePublishDaoHelper.getStagingPubServer(siteId);
  }

  @Override
  public PSPubServer createDefaultPubServer(IPSSite site, String serverName)
      throws PSPubServerServiceException {
    String serverNameToSet = (serverName != null) ? serverName.trim() : "";
    PSPubServer server = null;

    try {
      server = pubServerDao.createServer(site);
      server.setName(serverNameToSet);

      pubServerDao.savePubServer(server);
    } catch (Exception ex) {
      log.error(PSExceptionUtils.getMessageForLog(ex));
      log.debug(ex);
      throw new PSPubServerServiceException(ex.getMessage(), ex);
    }

    return server;
  }

  private PSPubServer createAmazonS3Server(IPSSite site) throws Exception {
    PSSaasSiteConfig siteConfig = siteDataService.getSaasSiteConfig(site.getName());
    if (siteConfig == null) {
      throw new PSPubServerServiceException("");
    }
    PSPubServer server = pubServerDao.createServer(site);
    if (server.getProperties() != null) {
      server.getProperties().clear();
    }
    server.setPublishType(PublishType.amazon_s3.toString());
    // unwrap optionals safely
    PSSiteConfig sc =
        siteConfig
            .getSiteConfig()
            .orElseThrow(() -> new PSPubServerServiceException("Missing site config"));
    PSPublisherInfo pubInfo =
        sc.getPublisherInfo()
            .orElseThrow(() -> new PSPubServerServiceException("Missing publisher info"));
    server.addProperty(IPSPubServerDao.PUBLISH_AS3_BUCKET_PROPERTY, pubInfo.getBucketName());
    String accessKey =
        PSEncryptor.encryptString(
            PSServer.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR),
            pubInfo.getAccessKey());
    server.addProperty(IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY, accessKey);
    String secretKey =
        PSEncryptor.encryptString(
            PSServer.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR),
            pubInfo.getSecretKey());
    server.addProperty(IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY, secretKey);
    server.addProperty(IPSPubServerDao.PUBLISH_AS3_ARN_ROLE, pubInfo.getArnRole());
    server.addProperty(
        IPSPubServerDao.PUBLISH_AS3_USE_ASSUME_ROLE,
        (pubInfo.getUseAssumeRole() == null ? "false" : pubInfo.getUseAssumeRole()));
    server.addProperty(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY, DRIVER_AMAZONS3);
    server.addProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY, "");
    server.addProperty(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY, "false");
    server.addProperty(IPSPubServerDao.PUBLISH_FORMAT_PROPERTY, "HTML");

    String selectedRegion = pubInfo.getRegion();
    if (StringUtils.isBlank(selectedRegion)) {
      try {
        // v2 SDK equivalent of v1's Regions.getCurrentRegion() - see
        // PSAmazonS3DeliveryHandler#getCurrentEc2Region().
        var ec2Region = PSAmazonS3DeliveryHandler.getCurrentEc2Region();
        if (StringUtils.isNotBlank(ec2Region)) {
          selectedRegion = ec2Region;
        }
      } catch (Exception e) {
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
      }
    }
    server.addProperty(
        IPSPubServerDao.PUBLISH_EC2_REGION, selectedRegion == null ? "" : selectedRegion);
    return server;
  }

  /**
   * Whether this JVM appears to be running on EC2. Delegates to {@link
   * PSAmazonS3DeliveryHandler#isEC2Instance()} so UI REST and S3 delivery share one IMDSv2-aware
   * probe and JVM-lifetime cache (issue #2284).
   */
  public static Boolean isEC2Instance() {
    return PSAmazonS3DeliveryHandler.isEC2Instance();
  }

  @Override
  public boolean updateDefaultFolderLocation(IPSSite site, String root, String oldName) {
    boolean didChange = false;

    List<PSPubServer> pubServers = pubServerDao.findPubServersBySite(site.getGUID());

    String serverRoot = root;

    for (PSPubServer pubServer : pubServers) {
      if (!pubServer.isDatabaseType()
          && pubServer
              .getPropertyValue(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY)
              .orElse("")
              .equalsIgnoreCase(Boolean.FALSE.toString())) {
        if (pubServer.isFtpType()) {
          String curRoot =
              pubServer.getPropertyValue(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY).orElse("");

          if (oldName != null) {
            serverRoot = siteDataService.getBasePublishingRoot(curRoot, oldName);
          } else {
            serverRoot = siteDataService.getBasePublishingRoot(curRoot, site.getName());
          }
        } else {
          serverRoot = root;
        }
        didChange = didChange || setFolderProperty(pubServer, site, serverRoot, false, null, true);

        // if this has been changed, we need to require a new full publish
        if (didChange) {
          pubServer.setHasFullPublished(false);
        }

        pubServerDao.savePubServer(pubServer);
      }
    }

    return didChange;
  }

  private PSDatabasePubServer createDatabasePubServer(
      String siteName, String serverName, PSPublishServerInfo pubServerInfo, IPSSite site)
      throws PSValidationException {
    PSDatabasePubServer dbPubServer =
        generateDBPubServer(site.getSiteId(), siteName, serverName, pubServerInfo);
    String error = serverFileService.testDatabasePubServer(dbPubServer);
    if (error != null) {
      String errorMsg =
          "Failed to connect to '" + serverName + "', the underlying error is: " + error;
      PSValidationErrorsBuilder builder =
          validateParameters("createDatabasePubServer")
              .reject("Database Connection Test", errorMsg);
      builder.throwIfInvalid();
    }
    return dbPubServer;
  }

  /**
   * Deletes the specified publish-server.
   *
   * @param pubServer the publish-server, assumed not <code>null</code>.
   */
  private void deletePubServer(PSPubServer pubServer)
      throws PSPubServerServiceException, PSNotFoundException {
    siteDataService.deletePublishingItemsByPubServer(pubServer);

    pubServerDao.deletePubServer(pubServer);

    if (!equalsIgnoreCase(pubServer.getPublishType(), PublishType.database.name())) {
      return;
    }

    try {
      PSDatabasePubServer dbServer = new PSDatabasePubServer(pubServer);
      serverFileService.deleteDatabasePubServer(dbServer);
    } catch (Exception e) {
      throw new PSPubServerServiceException(
          "Error removing datasource for server "
              + pubServer.getName()
              + " from site: "
              + pubServer.getSiteId(),
          e);
    }
  }

  private String updateDBConfigFiles(
      IPSSite site,
      String oldType,
      String currentServerName,
      String newServerName,
      PSPublishServerInfo pubServerInfo)
      throws PSDataServiceException {
    if (isDatabaseType(pubServerInfo.getType())) {
      PSDatabasePubServer dbPubServer =
          generateDBPubServer(site.getSiteId(), site.getName(), currentServerName, pubServerInfo);
      // Test the connection.
      String error = serverFileService.testDatabasePubServer(dbPubServer);
      if (error != null) {
        return error;
      }
      // Delete the old server configurations if the name is changed
      if (!equalsIgnoreCase(currentServerName, newServerName) && isDatabaseType(oldType)) {
        serverFileService.deleteDatabasePubServer(dbPubServer);
      }
      dbPubServer.setName(newServerName);
      serverFileService.saveDatabasePubServer(dbPubServer);
    } else if (isDatabaseType(oldType)) {
      PSDatabasePubServer dbPubServer = new PSDatabasePubServer();
      dbPubServer.setSiteId(site.getSiteId());
      dbPubServer.setName(currentServerName);
      serverFileService.deleteDatabasePubServer(dbPubServer);
    }
    return null;
  }

  private PSDatabasePubServer generateDBPubServer(
      Long siteId, String siteName, String serverName, PSPublishServerInfo pubServerInfo) {
    PSDatabasePubServer dbPubServer = new PSDatabasePubServer();
    dbPubServer.setSiteId(siteId);
    dbPubServer.setName(serverName);
    dbPubServer.setServer(pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DATABASE_SERVER_NAME));
    dbPubServer.setPort(
        Integer.parseInt(pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PORT_PROPERTY)));
    dbPubServer.setOracleSid(pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_SID_PROPERTY));
    dbPubServer.setUserName(pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_USER_ID_PROPERTY));
    dbPubServer.setPassword(pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY));
    dbPubServer.setDatabase(
        pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DATABASE_NAME_PROPERTY));
    dbPubServer.setOwner(pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_OWNER_PROPERTY));
    dbPubServer.setDriverType(
        DriverType.valueOf(
            pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY).toUpperCase()));
    return dbPubServer;
  }

  /**
   * @param server
   * @param pubServerInfo
   * @param site
   */
  private void setProperties(PSPubServer server, PSPublishServerInfo pubServerInfo, IPSSite site)
      throws PSPubServerServiceException {
    // Grab old password for FTP in case we need it
    PSPubServerProperty oldPasswordProperty =
        server.getProperty(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY).orElse(null);
    if (server.getProperties() != null) {
      server.getProperties().clear();
    }

    setPasswordProperty(server, pubServerInfo, oldPasswordProperty);

    setFolderProperty(server, pubServerInfo, site);

    setFormatProperty(server, pubServerInfo, site);

    List<PSPublishServerProperty> properties = pubServerInfo.getProperties();

    for (PSPublishServerProperty property : properties) {
      if (!excludedManagedProperties.contains(property.getKey())) {
        String value = property.getValue();
        if (ArrayUtils.contains(encryptableProperties, property.getKey())) {
          try {
            value =
                PSEncryptor.encryptString(
                    PSServer.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR), value);
          } catch (Exception e) {
            throw new PSPubServerServiceException(
                "Error occurred while encrypting the server properties.", e);
          }
        }
        server.addProperty(property.getKey(), value);
      }
    }
  }

  /**
   * A folder typed on the form with both server flags false is that server's folder. A default
   * or own-server flag still wins when the client set one.
   */
  static boolean treatExplicitFolderAsOwnServer(
      boolean ownServerFlag, boolean defaultServerFlag, String folder) {
    return !ownServerFlag && !defaultServerFlag && StringUtils.isNotBlank(folder);
  }

  /**
   * Publishing-base derivation needs a stored folder. A blank folder is left blank instead of
   * calling {@code getPublishingBase}, which rejects an empty path.
   */
  static boolean derivePublishingBase(boolean ownServer, String folderValue) {
    return !ownServer && StringUtils.isNotBlank(folderValue);
  }

  /**
   * Folder value to persist for a filesystem own-server: the explicit {@code folder} typed on the
   * Publishing shell form, falling back to the legacy {@code ownServer} property when present.
   * Mirrors the FTP/SFTP branch, which reads {@code publishFolderValue} directly.
   */
  static String resolveOwnServerFolder(String publishFolderValue, String ownServerVal) {
    return StringUtils.isNotBlank(publishFolderValue) ? publishFolderValue : ownServerVal;
  }

  /**
   * Helper method to set the properties related to folder and own server settings
   *
   * @param server the server to be updated
   * @param pubServerInfo the wrapper object supplied as parameter
   * @param site the site associated with the server
   */
  private void setFolderProperty(
      PSPubServer server, PSPublishServerInfo pubServerInfo, IPSSite site) {
    String ownServerFlagVal = pubServerInfo.findProperty(OWN_SERVER_FLAG);
    String defaultServerVal = pubServerInfo.findProperty(DEFAULT_SERVER_FLAG);
    String publishFolderVal = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY);
    String ownServerVal = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY);

    Boolean isOwnServerSet = Boolean.parseBoolean(ownServerFlagVal);
    Boolean isDefaultServerSet = Boolean.parseBoolean(defaultServerVal);
    // The Publishing shell sends the folder the operator typed and leaves both
    // flags false. That folder is the server folder, not a blank default path.
    if (treatExplicitFolderAsOwnServer(isOwnServerSet, isDefaultServerSet, publishFolderVal)) {
      isOwnServerSet = true;
    }

    setFolderProperty(
        server, site, publishFolderVal, isOwnServerSet, ownServerVal, isDefaultServerSet);
  }

  /**
   * Configure the folder property value and set on the supplied pub server.
   *
   * @param server The server to update
   * @param site The site for which the server is being updated
   * @param publishFolderValue The folder value to use, either explicit isOwnServerSet is <code>true</code>, or else
   * it is the base folder path used to compute the publish folder location from the site name
   * @param isOwnServerSet <code><code>false</code> if using tomcat and the default publishing folder configuration, <code>true</code>
   * if not tomcat or if not using the default publishing config.
   * @param ownServerVal If file system and using own server, this is the folder value to use.
   * @param isDefaultServerSet <code>true</code> if using the default folder location, <code>false</code> otherwise.
   *
   * @return <code>true</code> if the property of was changed, <code>false</code> if not
   */
  private boolean setFolderProperty(
      PSPubServer server,
      IPSSite site,
      String publishFolderValue,
      Boolean isOwnServerSet,
      String ownServerVal,
      Boolean isDefaultServerSet) {
    String propertyValue = EMPTY;
    Boolean ownServer = false;

    String publishType = server.getPublishType();
    String serverType = server.getServerType().orElse("");

    // Set the properties when the publish type is filesystem
    if (publishType.equalsIgnoreCase(PublishType.filesystem.toString())
        || publishType.equalsIgnoreCase(PublishType.filesystem_only.toString())) {
      if (isDefaultServerSet) {
        propertyValue =
            siteDataService.getDefaultPublishingRoot(
                site, server.getPublishType(), Boolean.toString(isDefaultServerSet));
      } else if (isOwnServerSet) {
        // The explicit folder from the Publishing shell (which omits ownServer), or the
        // legacy ownServer property when present.
        propertyValue = resolveOwnServerFolder(publishFolderValue, ownServerVal);
        ownServer = true;
      }
    }

    // Set the properties when the publish type is FTP or SFTP or FTPS
    if (publishType.equalsIgnoreCase(PublishType.ftp.toString())
        || publishType.equalsIgnoreCase(PublishType.sftp.toString())
        || publishType.equalsIgnoreCase(PublishType.ftps.toString())
        || publishType.equalsIgnoreCase(PublishType.ftps_only.toString())
        || publishType.equalsIgnoreCase(PublishType.ftp_only.toString())
        || publishType.equalsIgnoreCase(PublishType.sftp_only.toString())) {
      if (isDefaultServerSet) {
        propertyValue =
            siteDataService.getDefaultPublishingRoot(
                site, server.getPublishType(), publishFolderValue);
      } else if (isOwnServerSet) {
        // The property value is set from the ownServer value
        propertyValue = publishFolderValue;
        ownServer = true;
      }
    }

    if (serverType.equalsIgnoreCase("STAGING")
        && isDefaultServerSet
        && !StringUtils.containsIgnoreCase(propertyValue, "Staging/Deployment")) {
      propertyValue =
          propertyValue.replace("Deployment", "Staging" + File.separator + "Deployment");
    }

    propertyValue = normalizePath(propertyValue);

    // Add the folder property to the server properties list
    String oldVal = server.getPropertyValue(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY).orElse("");
    server.addProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY, propertyValue);

    // Add the own server property to the server properties list
    server.addProperty(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY, ownServer.toString());

    return !propertyValue.equals(oldVal);
  }

  /**
   * @param server
   * @param pubServerInfo
   * @param oldPasswordProperty
   */
  private void setPasswordProperty(
      PSPubServer server,
      PSPublishServerInfo pubServerInfo,
      PSPubServerProperty oldPasswordProperty) {
    Boolean isPasswordSet =
        Boolean.valueOf(pubServerInfo.findProperty(PASSWORD_FLAG)) ? true : false;
    Boolean isPrivateKeySet =
        Boolean.valueOf(pubServerInfo.findProperty(PRIVATE_KEY_FLAG)) ? true : false;

    String password = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY);
    String privateKey = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY);
    if (password == null) {
      password = "";
    }
    if (privateKey == null) {
      privateKey = "";
    }

    if (oldPasswordProperty != null && password.equals(PASSWORD_ENTRY)) {
      password = oldPasswordProperty.getValue();
      final String pass = password;
      pubServerInfo.getProperties().stream()
          .filter(p -> p.getKey().equals(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY))
          .findFirst()
          .ifPresent(p -> p.setValue(pass));
    }

    if (!isBlank(privateKey) && isPrivateKeySet) {
      server.addProperty(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY, privateKey);
    } else if (!isBlank(password)) {
      server.addProperty(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY, password);
    }
  }

  /**
   * Helper method to set the properties related to format
   *
   * @param server the server to be updated
   * @param pubServerInfo the wrapper object supplied as parameter
   * @param site the site associated with the server
   */
  private void setFormatProperty(
      PSPubServer server, PSPublishServerInfo pubServerInfo, IPSSite site) {
    boolean isXmlSet = Boolean.parseBoolean(pubServerInfo.findProperty(XML_FLAG));
    String propertyValue = isXmlSet ? XML_FLAG : HTML_FLAG;

    server.addProperty(IPSPubServerDao.PUBLISH_FORMAT_PROPERTY, propertyValue);
  }

  /**
   * Converts a <code>PSPubServer</code> object to <code>PSPublishServerInfo</code>
   *
   * @param pubServer
   * @param site
   * @param includeProperties
   * @return a <code>PSPublishServer</code> object
   */
  private PSPublishServerInfo toPSPublishServerInfo(
      IPSPubServer pubServer, IPSSite site, boolean includeProperties)
      throws PSPubServerServiceException {
    PSPublishServerInfo serverInfo = new PSPublishServerInfo();
    boolean needToSave = false;

    Set<PSPubServerProperty> properties = pubServer.getProperties();

    if (includeProperties) {
      setFolderFlags(pubServer, site, serverInfo);

      setFormatFlags(pubServer, serverInfo);

      setPasswordFlags(pubServer, serverInfo);

      for (PSPubServerProperty property : properties) {
        String propertyName = property.getName();
        String propertyValue = property.getValue();
        // This is handling a special case, where server was created with a AdminURL that is
        // changed in deliverServer.xml and is not valid anymore, thus , need to fix it.
        if (isAdminUrlProperty(propertyName)) {
          if (appendRepairedAdminUrlProperty(pubServer, serverInfo, propertyName, propertyValue)) {
            needToSave = true;
          }
          continue;
        }
        appendMappedProperty(serverInfo, propertyName, propertyValue);
      }
      if (site.isPageBased()) {
        setPublishDates(pubServer, site, serverInfo);
      }
    }

    serverInfo.setServerId(pubServer.getServerId());
    serverInfo.setServerName(pubServer.getName());
    // Default flag is the site's defaultPubServer id, including classic (non-page-based)
    // sample sites listed in PublishingShell. Gating on isPageBased omitted isDefault
    // from GET/list JSON so the Sites workspace could not show or move the ★ badge.
    serverInfo.setIsDefault(
        PSSitePublishDaoHelper.isSiteDefaultServer(
            site.getDefaultPubServer(), pubServer.getServerId()));
    serverInfo.setServerType(pubServer.getServerType().orElse(""));

    classifyPublishType(pubServer, properties, site, serverInfo);

    // only the default server can incrementally publish
    if (site.isPageBased()) {
      serverInfo.setCanIncrementalPublish(
          serverInfo.getIsDefault()
              || PSPubServer.STAGING.equalsIgnoreCase(pubServer.getServerType().orElse("")));
      serverInfo.setIsFullPublishRequired(!pubServer.hasFullPublished());
    }

    if (needToSave) {
      persistRepairedAdminUrl(pubServer, site, serverInfo);
    }
    return serverInfo;
  }

  static boolean isAdminUrlProperty(String propertyName) {
    return IPSPubServerDao.PUBLISH_SERVER_PROPERTY.equalsIgnoreCase(propertyName);
  }

  /**
   * Appends the current admin URL for a stale stored admin-URL property.
   *
   * @return {@code true} when the stored value differed and the caller must re-save the server
   */
  private boolean appendRepairedAdminUrlProperty(
      IPSPubServer pubServer,
      PSPublishServerInfo serverInfo,
      String propertyName,
      String propertyValue) {
    String server = pubServer.getPublishServer().orElse("");
    boolean changed = !server.equalsIgnoreCase(propertyValue);
    PSPublishServerProperty serverProperty = new PSPublishServerProperty();
    serverProperty.setKey(propertyName);
    serverProperty.setValue(server);
    serverInfo.getProperties().add(serverProperty);
    return changed;
  }

  private void appendMappedProperty(
      PSPublishServerInfo serverInfo, String propertyName, String propertyValue)
      throws PSPubServerServiceException {
    String mappedValue = decryptIfEncryptable(propertyName, propertyValue);
    if (!isReadoutExcluded(propertyName)) {
      addServerProperty(serverInfo, propertyName, mappedValue);
    }
    if (propertyName.equals(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY)) {
      maskPasswordProperty(serverInfo, propertyName, mappedValue);
    }
  }

  private String decryptIfEncryptable(String propertyName, String propertyValue)
      throws PSPubServerServiceException {
    if (!ArrayUtils.contains(encryptableProperties, propertyName)) {
      return propertyValue;
    }
    try {
      return decrypt(propertyValue);
    } catch (Exception e) {
      throw new PSPubServerServiceException(
          "Error occurred while decrypting the server properties", e);
    }
  }

  /**
   * Password, private key, folder, own-server, and format properties are surfaced through the flag
   * helpers instead of the raw property readout.
   */
  static boolean isReadoutExcluded(String propertyName) {
    return propertyName.equalsIgnoreCase(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY)
        || propertyName.equalsIgnoreCase(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY)
        || propertyName.equalsIgnoreCase(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY)
        || propertyName.equalsIgnoreCase(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY)
        || propertyName.equalsIgnoreCase(IPSPubServerDao.PUBLISH_FORMAT_PROPERTY);
  }

  private static void addServerProperty(
      PSPublishServerInfo serverInfo, String key, String value) {
    PSPublishServerProperty serverProperty = new PSPublishServerProperty();
    serverProperty.setKey(key);
    serverProperty.setValue(value);
    serverInfo.getProperties().add(serverProperty);
  }

  private static void maskPasswordProperty(
      PSPublishServerInfo serverInfo, String propertyName, String propertyValue) {
    PSPublishServerProperty obfuPasswordProperty = new PSPublishServerProperty();
    obfuPasswordProperty.setKey(propertyName);
    obfuPasswordProperty.setValue(propertyValue);
    serverInfo.getProperties().remove(obfuPasswordProperty);
    obfuPasswordProperty.setValue(PASSWORD_ENTRY);
    serverInfo.getProperties().add(obfuPasswordProperty);
  }

  private void classifyPublishType(
      IPSPubServer pubServer,
      Set<PSPubServerProperty> properties,
      IPSSite site,
      PSPublishServerInfo serverInfo) {
    String pubType = pubServer.getPublishType();
    if (isFilePublishType(pubType)) {
      if (PublishType.sftp_only.toString().equals(pubType)) {
        repairSftpDriverProperty(properties, serverInfo);
      }
      serverInfo.setType(PUBLISH_FILE_TYPE);
      serverInfo.setIsModified(false);
    } else {
      if (equalsIgnoreCase(pubServer.getPublishType(), PublishType.database.toString())) {
        serverInfo.setType(PUBLISH_DB_TYPE);
        serverInfo.setIsModified(
            serverFileService.isServerModified(site.getSiteId(), pubServer.getName()));
      }
    }
  }

  static boolean isFilePublishType(String pubType) {
    return equalsIgnoreCase(pubType, PublishType.filesystem.toString())
        || equalsIgnoreCase(pubType, PublishType.ftp.toString())
        || equalsIgnoreCase(pubType, PublishType.sftp.toString())
        || equalsIgnoreCase(pubType, PublishType.filesystem_only.toString())
        || equalsIgnoreCase(pubType, PublishType.ftp_only.toString())
        || equalsIgnoreCase(pubType, PublishType.ftps.toString())
        || equalsIgnoreCase(pubType, PublishType.ftps_only.toString())
        || equalsIgnoreCase(pubType, PublishType.sftp_only.toString())
        || equalsIgnoreCase(pubType, PublishType.amazon_s3.toString())
        || equalsIgnoreCase(pubType, PublishType.amazon_s3_only.toString());
  }

  static void repairSftpDriverProperty(
      Set<PSPubServerProperty> properties, PSPublishServerInfo serverInfo) {
    String driver =
        PSPubServerPropertyHelper.findProperty(
            properties, IPSPubServerDao.PUBLISH_DRIVER_PROPERTY);
    if (driver != null && driver.equals(PSPubServerService.DRIVER_FTP)) {
      PSPubServerPropertyHelper.updateProperty(
          serverInfo.getProperties(),
          IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
          PSPubServerService.DRIVER_SFTP);
    }
  }

  private void persistRepairedAdminUrl(
      IPSPubServer pubServer, IPSSite site, PSPublishServerInfo serverInfo)
      throws PSPubServerServiceException {
    try {
      updatePubServer(
          String.valueOf(pubServer.getSiteId()),
          String.valueOf(pubServer.getServerId()),
          serverInfo);
    } catch (PSDataServiceException | PSNotFoundException e) {
      log.error(
          "Unable to Save the AdminServer URL. Error: {}", PSExceptionUtils.getMessageForLog(e));
    }
  }

  private void setPublishDates(
      IPSPubServer pubServer, IPSSite site, PSPublishServerInfo serverInfo) {
    IPSEdition fullEdition = sitePublishDao.findEdition(pubServer.getGUID(), PubType.FULL);
    List<IPSPubStatus> fullStats = publisherService.findPubStatusByEdition(fullEdition.getGUID());
    IPSPubStatus fullPubStatus = fullStats.isEmpty() ? null : fullStats.get(fullStats.size() - 1);

    if (fullPubStatus != null) {
      serverInfo.setLastFullPublishDate(fullPubStatus.getStartDate());
    }

    // don't add incremental date if full pub required
    if (!pubServer.hasFullPublished()) {
      return;
    }

    IPSEdition incrEdition = sitePublishDao.findEdition(pubServer.getGUID(), PubType.INCREMENTAL);
    if (incrEdition == null) {
      return;
    }

    List<IPSPubStatus> incrStats = publisherService.findPubStatusByEdition(incrEdition.getGUID());
    IPSPubStatus incrPubStatus = incrStats.isEmpty() ? null : incrStats.get(incrStats.size() - 1);
    if (incrPubStatus != null) {
      serverInfo.setLastIncrementalPublishDate(incrPubStatus.getStartDate());
    }
  }

  /**
   * Helper method to set the flag properties related to password
   *
   * @param pubServer the wrapper object to be updated
   * @param serverInfo the server info to be handled
   */
  private void setPasswordFlags(IPSPubServer pubServer, PSPublishServerInfo serverInfo) {
    String passwordValue =
        pubServer.getPropertyValue(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY).orElse("");
    PSPubServerProperty privateKeyProperty =
        pubServer.getProperty(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY).orElse(null);
    String privatekeyValue = EMPTY;
    if (privateKeyProperty != null) {
      privatekeyValue = privateKeyProperty.getValue();
    }

    if (isNotBlank(passwordValue)) {
      if (equalsIgnoreCase(pubServer.getPublishType(), PublishType.database.toString())) {
        // Add the password property
        PSPublishServerProperty serverProperty = new PSPublishServerProperty();
        serverProperty.setKey(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY);
        serverProperty.setValue(PASSWORD_ENTRY);
        serverInfo.getProperties().add(serverProperty);
      } else {
        // Add the password flag
        PSPublishServerProperty serverProperty = new PSPublishServerProperty();
        serverProperty.setKey(PASSWORD_FLAG);
        serverProperty.setValue("true");
        serverInfo.getProperties().add(serverProperty);

        // Add the password property
        serverProperty = new PSPublishServerProperty();
        serverProperty.setKey(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY);
        // Do not send back real password but dummy value.  If this is passed back we keep same
        // password
        serverProperty.setValue(PASSWORD_ENTRY);
        serverInfo.getProperties().add(serverProperty);

        // Add the private key flag
        serverProperty = new PSPublishServerProperty();
        serverProperty.setKey(PRIVATE_KEY_FLAG);
        serverProperty.setValue("false");
        serverInfo.getProperties().add(serverProperty);

        // Add the private key property
        serverProperty = new PSPublishServerProperty();
        serverProperty.setKey(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY);
        serverProperty.setValue(EMPTY);
        serverInfo.getProperties().add(serverProperty);
      }
    }

    if (isNotBlank(privatekeyValue)) {
      // Add the password flag
      PSPublishServerProperty serverProperty = new PSPublishServerProperty();
      serverProperty.setKey(PRIVATE_KEY_FLAG);
      serverProperty.setValue("true");
      serverInfo.getProperties().add(serverProperty);

      // Add the private key property
      serverProperty = new PSPublishServerProperty();
      serverProperty.setKey(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY);
      serverProperty.setValue(privatekeyValue);
      serverInfo.getProperties().add(serverProperty);

      // Add the password flag
      serverProperty = new PSPublishServerProperty();
      serverProperty.setKey(PASSWORD_FLAG);
      serverProperty.setValue("false");
      serverInfo.getProperties().add(serverProperty);

      // Add the password property
      serverProperty = new PSPublishServerProperty();
      serverProperty.setKey(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY);
      serverProperty.setValue(EMPTY);
      serverInfo.getProperties().add(serverProperty);
    }
  }

  /**
   * Helper method to set the flag properties related to the folder
   *
   * @param pubServer the publishing server
   * @param site the site associated to the server
   * @param serverInfo the wrapper object to be updated
   */
  private void setFolderFlags(
      IPSPubServer pubServer, IPSSite site, PSPublishServerInfo serverInfo) {
    Boolean isOwnServer =
        Boolean.parseBoolean(
                pubServer
                    .getProperty(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY)
                    .map(PSPubServerProperty::getValue)
                    .orElse("false"))
            ? true
            : false;
    String folderValue =
        pubServer
            .getProperty(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY)
            .map(PSPubServerProperty::getValue)
            .orElse("");
    String publishType = pubServer.getPublishType();

    PSPublishServerProperty defaultServerFlagProperty = new PSPublishServerProperty();
    defaultServerFlagProperty.setKey(DEFAULT_SERVER_FLAG);

    PSPublishServerProperty ownServeFlagProperty = new PSPublishServerProperty();
    ownServeFlagProperty.setKey(OWN_SERVER_FLAG);

    if (publishType.equalsIgnoreCase(PublishType.filesystem.toString())
        || publishType.equalsIgnoreCase(PublishType.filesystem_only.toString())) {
      String defaultServerValue = EMPTY;
      String ownServerValue = EMPTY;

      if (isOwnServer) {
        defaultServerFlagProperty.setValue("false");
        ownServeFlagProperty.setValue("true");
        ownServerValue = folderValue;
      } else if (derivePublishingBase(isOwnServer, folderValue)) {
        // This is a default CM1 server with a stored folder path.
        defaultServerFlagProperty.setValue("true");
        ownServeFlagProperty.setValue("false");
        defaultServerValue =
            normalizePath(siteDataService.getBasePublishingRoot(folderValue, site.getName()));
        folderValue = defaultServerValue;
      } else {
        defaultServerFlagProperty.setValue("false");
        ownServeFlagProperty.setValue("false");
      }
      // Add the default flag property
      serverInfo.getProperties().add(defaultServerFlagProperty);

      // Add the own flag property
      serverInfo.getProperties().add(ownServeFlagProperty);

      // Add the default server property
      PSPublishServerProperty defaultServerProperty = new PSPublishServerProperty();
      defaultServerProperty.setKey(IPSPubServerDao.PUBLISH_DEFAULT_SERVER_PROPERTY);
      defaultServerProperty.setValue(defaultServerValue);
      serverInfo.getProperties().add(defaultServerProperty);

      // Add the own server property
      PSPublishServerProperty ownServerProperty = new PSPublishServerProperty();
      ownServerProperty.setKey(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY);
      ownServerProperty.setValue(normalizePath(ownServerValue));
      serverInfo.getProperties().add(ownServerProperty);

      // Add the folder property
      PSPublishServerProperty folderProperty = new PSPublishServerProperty();
      folderProperty.setKey(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY);
      folderProperty.setValue(normalizePath(folderValue));
      serverInfo.getProperties().add(folderProperty);
    }

    if (publishType.equalsIgnoreCase(PublishType.ftp.toString())
        || publishType.equalsIgnoreCase(PublishType.ftp_only.toString())
        || publishType.equalsIgnoreCase(PublishType.ftps.toString())
        || publishType.equalsIgnoreCase(PublishType.ftps_only.toString())
        || publishType.equalsIgnoreCase(PublishType.sftp.toString())
        || publishType.equalsIgnoreCase(PublishType.sftp_only.toString())) {
      String folderPropertyValue = EMPTY;

      if (isOwnServer) {
        defaultServerFlagProperty.setValue("false");
        ownServeFlagProperty.setValue("true");
        folderPropertyValue = folderValue;
      } else if (derivePublishingBase(isOwnServer, folderValue)) {
        // This is a default CM1 server with a stored folder path.
        defaultServerFlagProperty.setValue("true");
        ownServeFlagProperty.setValue("false");
        folderPropertyValue =
            normalizePath(siteDataService.getBasePublishingRoot(folderValue, site.getName()));
      } else {
        defaultServerFlagProperty.setValue("false");
        ownServeFlagProperty.setValue("false");
      }
      // Add the default flag property
      serverInfo.getProperties().add(defaultServerFlagProperty);

      // Add the own flag property
      serverInfo.getProperties().add(ownServeFlagProperty);

      // Add the folder property
      PSPublishServerProperty folderProperty = new PSPublishServerProperty();
      folderProperty.setKey(IPSPubServerDao.PUBLISH_FOLDER_PROPERTY);
      folderProperty.setValue(folderPropertyValue);
      serverInfo.getProperties().add(folderProperty);
    }
  }

  /**
   * @param pubServer
   * @param serverInfo
   */
  private void setFormatFlags(IPSPubServer pubServer, PSPublishServerInfo serverInfo) {
    String formatValue =
        pubServer
            .getProperty(IPSPubServerDao.PUBLISH_FORMAT_PROPERTY)
            .map(PSPubServerProperty::getValue)
            .orElse("");
    String htmlValue = formatValue.equalsIgnoreCase(HTML_FLAG) ? "true" : "false";
    String xmlValue = formatValue.equalsIgnoreCase(XML_FLAG) ? "true" : "false";

    // Add the HTML flag setting
    PSPublishServerProperty serverProperty = new PSPublishServerProperty();
    serverProperty.setKey(HTML_FLAG);
    serverProperty.setValue(htmlValue);
    serverInfo.getProperties().add(serverProperty);

    // Add the XML flag setting
    serverProperty = new PSPublishServerProperty();
    serverProperty.setKey(XML_FLAG);
    serverProperty.setValue(xmlValue);
    serverInfo.getProperties().add(serverProperty);
  }

  /**
   * Helper method to set the publish type according to the driver.
   *
   * @param server
   * @param type: file/database
   * @param driver Local/FTP/Oracle/MS SQL/MySQL
   */
  private void setPublishType(
      IPSPubServer server,
      String type,
      String driver,
      String secure,
      boolean isDefaultServer,
      String format) {
    String publishTypeValue = resolvePublishType(type, driver, secure, isDefaultServer, format);
    if (publishTypeValue != null) {
      server.setPublishType(publishTypeValue);
    }
  }

  /**
   * Resolves the publish type for the supplied driver selection without mutating the server. Returns
   * {@code null} when the type/driver combination maps to no publish type, in which case the caller
   * leaves the server untouched.
   */
  static String resolvePublishType(
      String type, String driver, String secure, boolean isDefaultServer, String format) {
    if (isDatabaseTypeValue(type)) {
      return PublishType.database.toString();
    }
    if (!type.equalsIgnoreCase(PUBLISH_FILE_TYPE)) {
      return null;
    }
    if (driver.equalsIgnoreCase(DRIVER_LOCAL)) {
      return resolveLocalPublishType(format);
    }
    if (driver.equalsIgnoreCase(DRIVER_FTP)) {
      return resolveFtpPublishType(secure, isDefaultServer, format);
    }
    if (driver.equalsIgnoreCase(DRIVER_SFTP)) {
      return resolveSftpPublishType(isDefaultServer, format);
    }
    if (driver.equalsIgnoreCase(DRIVER_FTPS)) {
      return resolveFtpsPublishType(isDefaultServer, format);
    }
    if (driver.equalsIgnoreCase(DRIVER_AMAZONS3)) {
      return resolveAmazonS3PublishType(isDefaultServer);
    }
    return null;
  }

  private static boolean isDatabaseTypeValue(String type) {
    return equalsIgnoreCase(type, PUBLISH_DB_TYPE);
  }

  static String resolveLocalPublishType(String format) {
    if (format.equalsIgnoreCase(XML_FLAG)) {
      return PublishType.filesystem_only.toString();
    }
    return PublishType.filesystem.toString();
  }

  static String resolveFtpPublishType(String secure, boolean isDefaultServer, String format) {
    boolean isSecureFtp = secure != null && secure.equalsIgnoreCase("true");
    // XML-format default servers publish file-only, same as their non-default siblings.
    if (isDefaultServer && format.equalsIgnoreCase(XML_FLAG)) {
      return isSecureFtp ? PublishType.sftp_only.toString() : PublishType.ftp_only.toString();
    }
    if (isSecureFtp) {
      return isDefaultServer ? PublishType.sftp.toString() : PublishType.sftp_only.toString();
    }
    return isDefaultServer ? PublishType.ftp.toString() : PublishType.ftp_only.toString();
  }

  static String resolveSftpPublishType(boolean isDefaultServer, String format) {
    // XML-format default servers publish file-only, same as their non-default siblings.
    if (isDefaultServer && format.equalsIgnoreCase(XML_FLAG)) {
      return PublishType.sftp_only.toString();
    }
    return isDefaultServer ? PublishType.sftp.toString() : PublishType.sftp_only.toString();
  }

  static String resolveFtpsPublishType(boolean isDefaultServer, String format) {
    if (isDefaultServer && !format.equalsIgnoreCase(XML_FLAG)) {
      return PublishType.ftps.toString();
    }
    return PublishType.ftps_only.toString();
  }

  static String resolveAmazonS3PublishType(boolean isDefaultServer) {
    return isDefaultServer
        ? PublishType.amazon_s3.toString()
        : PublishType.amazon_s3_only.toString();
  }

  /**
   * If the supplied server is a staging server then updates the publishing type. Checks the current
   * publish type and if the supplied type ends with _only then removes _only and resets the publish
   * type.
   *
   * @param server assumed not <code>null</code>
   */
  private void updatePublishTypeForStaging(IPSPubServer server) {
    String pubType = server.getPublishType();
    if (PSPubServer.STAGING.equalsIgnoreCase(server.getServerType().orElse(""))) {
      if (pubType.endsWith("_only")) {
        server.setPublishType(pubType.replace("_only", ""));
      }
    }
  }

  /**
   * @param serverName
   * @param previousServername
   * @param siteId
   * @throws PSPubServerServiceException
   * @throws PSValidationException
   */
  private void validateServerName(String serverName, String previousServername, String siteId)
      throws PSPubServerServiceException, PSValidationException {
    PSValidationErrorsBuilder builder =
        validateParameters("validateServerName")
            .rejectIfNull("SERVER_NAME_FIELD", serverName)
            .throwIfInvalid();

    // Make sure server name is not blank
    if (isBlank(serverName)) {
      builder.rejectField(SERVER_NAME_FIELD, SERVER_NAME_IS_EMPTY, serverName).throwIfInvalid();
    }

    // Too long server name
    if (serverName.length() > NAME_MAX_LENGHT) {
      builder.rejectField(SERVER_NAME_FIELD, SERVER_NAME_IS_TOO_LONG, serverName).throwIfInvalid();
    }

    // Validate characters
    Pattern pattern = Pattern.compile("[\\w-\\.]+");
    Matcher matcher = pattern.matcher(serverName);
    if (!matcher.matches()) {
      builder.rejectField(SERVER_NAME_FIELD, SERVER_NAME_IS_INVALID, serverName).throwIfInvalid();
    }

    // Unique server names
    List<PSPublishServerInfo> servers = getPubServerList(siteId);
    for (PSPublishServerInfo server : servers) {
      // If is an update and the name did not change, ignore it.
      if (serverName.equalsIgnoreCase(previousServername)
          && server.getServerName().equalsIgnoreCase(serverName)) {
        return;
      }

      if (server.getServerName().equalsIgnoreCase(serverName)) {
        if (previousServername.isEmpty()) {
          builder.rejectField(
              SERVER_NAME_FIELD,
              MessageFormat.format(
                  SERVER_NAME_CREATE_IS_NOT_UNIQUE, serverName, server.getServerName()),
              serverName);
          builder.throwIfInvalid();
        } else {
          builder.rejectField(
              SERVER_NAME_FIELD,
              MessageFormat.format(
                  SERVER_NAME_UPDATE_IS_NOT_UNIQUE,
                  previousServername,
                  serverName,
                  server.getServerName()),
              serverName);
          builder.throwIfInvalid();
        }
      }
    }
  }

  /**
   * Validate the port value name. Cannot be empty and only contains numbers characters 0-9, strip
   * leading and trailing spaces.
   *
   * @param port the port value, may not <code>null</code>
   */
  private void validatePort(String port) throws PSValidationException {
    PSValidationErrorsBuilder builder =
        validateParameters("validatePort").rejectIfNull("PORT_FIELD", port).throwIfInvalid();

    // Validate characters
    Pattern pattern = Pattern.compile("[\\d]+");
    Matcher matcher = pattern.matcher(port);
    if (!matcher.matches()) {
      builder.rejectField(PORT_FIELD, PORT_VALUE_IS_INVALID, PORT_FIELD);
      builder.throwIfInvalid();
    }
  }

  /**
   * Checks if the server belongs to the current site
   *
   * @param siteGuid guid of the site. Never <code>null</code>
   * @param pubServer server being retrieved <code>null</code>
   * @return true if the server belongs to the current site.
   * @throws Exception
   */
  private boolean serverBelongsToSite(IPSGuid siteGuid, IPSPubServer pubServer) throws Exception {
    List<PSPubServer> servers = pubServerDao.findPubServersBySite(siteGuid);
    for (PSPubServer server : servers) {
      if (server.getServerId() == pubServer.getServerId()) {
        return true;
      }
    }
    return false;
  }

  /**
   * Validates the properties that are different given the type and driver specified for the
   * publishing server.
   *
   * @param pubServerInfo
   */
  private void validateProperties(PSPublishServerInfo pubServerInfo, String siteId, boolean isNew)
      throws PSValidationException, PSPubServerServiceException {
    String driver = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DRIVER_PROPERTY);
    String type = pubServerInfo.getType();
    String serverType = pubServerInfo.getServerType();
    String secure =
        StringUtils.defaultString(
            pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_SECURE_FTP_PROPERTY));
    String port = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PORT_PROPERTY);
    String privateKeyFlag = pubServerInfo.findProperty(PRIVATE_KEY_FLAG);
    boolean isPrivateKeySelected =
        privateKeyFlag != null && privateKeyFlag.equalsIgnoreCase("true") ? true : false;

    requireDriver(driver);
    validateNoDuplicateStagingServer(siteId, serverType, isNew);

    if (type.equalsIgnoreCase(PUBLISH_FILE_TYPE)) {
      validateFileTypeProperties(pubServerInfo, driver, secure, port, isPrivateKeySelected);
      return;
    }
    if (isDatabaseType(type)) {
      validateDatabaseTypeProperties(pubServerInfo, driver, port);
      return;
    }
  }

  private static void requireDriver(String driver) throws PSValidationException {
    if (isBlank(driver)) {
      validateParameters("validateProperties")
          .rejectField(
              IPSPubServerDao.PUBLISH_DRIVER_PROPERTY.toString(), PROPERTY_FIELD_REQUIRED, driver)
          .throwIfInvalid();
    }
  }

  private void validateNoDuplicateStagingServer(String siteId, String serverType, boolean isNew)
      throws PSValidationException, PSPubServerServiceException {
    if (!isNew
        || StringUtils.isBlank(serverType)
        || !PSPubServer.STAGING.equalsIgnoreCase(serverType)) {
      return;
    }
    // Make sure there are no other staging pub server for the supplied type.
    List<PSPublishServerInfo> pubSrvs = getPubServerList(siteId);
    for (PSPublishServerInfo srvInfo : pubSrvs) {
      if (PSPubServer.STAGING.equalsIgnoreCase(srvInfo.getServerType())) {
        String opName = "validateServer";
        PSValidationErrorsBuilder builder =
            validateParameters(opName)
                .reject("Server Save", "Only one staging server is allowed per site.");
        builder.throwIfInvalid();
      }
    }
  }

  private void validateFileTypeProperties(
      PSPublishServerInfo pubServerInfo,
      String driver,
      String secure,
      String port,
      boolean isPrivateKeySelected)
      throws PSValidationException {
    if (driver.equalsIgnoreCase(DRIVER_LOCAL)) {
      validatePropertiesByDriver(pubServerInfo, FILESYSTEM_PROPERTIES);
      validateLocalFilesystemFlags(pubServerInfo);
    } else if (driver.equalsIgnoreCase(DRIVER_FTP)
        || driver.equalsIgnoreCase(DRIVER_FTPS)
        || driver.equalsIgnoreCase(DRIVER_SFTP)) {
      validateOptionalPort(port);
      validatePropertiesByDriver(
          pubServerInfo, resolveFtpPropertySet(driver, secure, isPrivateKeySelected));
    } else if (driver.equalsIgnoreCase(DRIVER_AMAZONS3)) {
      validatePropertiesByDriver(pubServerInfo, AMAZON_S3_PROPERTIES);
    }
  }

  private void validateLocalFilesystemFlags(PSPublishServerInfo pubServerInfo)
      throws PSValidationException {
    String ownProperty = StringUtils.defaultString(pubServerInfo.findProperty(OWN_SERVER_FLAG));
    if (ownProperty.equalsIgnoreCase(Boolean.TRUE.toString())) {
      String ownServer = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY);
      if (isBlank(ownServer)) {
        validateParameters("validateProperties")
            .rejectField(
                IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY.toString(),
                PROPERTY_FIELD_REQUIRED,
                ownServer)
            .throwIfInvalid();
      }
    }

    String defaultProperty =
        StringUtils.defaultString(pubServerInfo.findProperty(DEFAULT_SERVER_FLAG));
    if (defaultProperty.equalsIgnoreCase(Boolean.TRUE.toString())) {
      String defaultServer =
          pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_DEFAULT_SERVER_PROPERTY);
      if (isBlank(defaultServer)) {
        validateParameters("validateProperties")
            .rejectField(
                IPSPubServerDao.PUBLISH_DEFAULT_SERVER_PROPERTY.toString(),
                PROPERTY_FIELD_REQUIRED,
                defaultServer)
            .throwIfInvalid();
      }
    }
  }

  /**
   * Selects the required-property set for an FTP-family driver. SFTP upgrades the connection to
   * secure; private-key authentication drops the password requirement; FTPS has its own set.
   */
  static String[] resolveFtpPropertySet(
      String driver, String secure, boolean isPrivateKeySelected) {
    // Taking care of Upgrade Cases and new cases
    if (driver.equalsIgnoreCase(DRIVER_SFTP)) {
      secure = "true";
    }
    if (driver.equalsIgnoreCase(DRIVER_FTPS)) {
      return FTPS_PROPERTIES;
    }
    if (secure.equalsIgnoreCase(Boolean.TRUE.toString())) {
      return isPrivateKeySelected ? SFTP_PROPERTIES_WITHOUT_PASS : SFTP_PROPERTIES;
    }
    return FTP_PROPERTIES;
  }

  private void validateDatabaseTypeProperties(
      PSPublishServerInfo pubServerInfo, String driver, String port)
      throws PSValidationException {
    validateOptionalPort(port);
    validatePropertiesByDriver(pubServerInfo, resolveDatabasePropertySet(driver));
  }

  static String[] resolveDatabasePropertySet(String driver) {
    if (driver.equalsIgnoreCase(DRIVER_ORACLE)) {
      return ORACLE_PROPERTIES;
    }
    if (driver.equalsIgnoreCase(DRIVER_MSSQL)) {
      return MSSQL_PROPERTIES;
    }
    return DB_PROPERTIES;
  }

  private void validateOptionalPort(String port) throws PSValidationException {
    // validate the port value
    if (port != null) {
      validatePort(port);
    }
  }

  /**
   * Validates properties for based on an specific driver.
   *
   * @param pubServerInfo
   * @param requieredProperties
   */
  private void validatePropertiesByDriver(
      PSPublishServerInfo pubServerInfo, String[] requieredProperties)
      throws PSValidationException {
    PSValidationErrorsBuilder builder = validateParameters("validatePropertiesByDriver");
    for (String property : requieredProperties) {
      String value = pubServerInfo.findProperty(property);
      if (IPSPubServerDao.PUBLISH_AS3_BUCKET_PROPERTY.equals(property)) {
        builder.rejectIfBlank(property, value).throwIfInvalid();
      } else if (IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY.equals(property)
          || IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY.equals(property)
          || IPSPubServerDao.PUBLISH_AS3_ARN_ROLE.equals(property)) {
        // Access Key, Secret, and Role ARN are intentionally not hard-required when S3 is
        // selected (issue #2284). Empty values are allowed so operators can rely on EC2
        // instance profile / Assume Role without static keys, and as a workaround when IMDS
        // detection fails. The publish UI shows a non-modal warning on save when these fields
        // are empty; runtime still needs credentials via instance profile, static keys, or
        // the default provider chain. Warn-log preserves server-side observability without
        // blocking the EC2 instance-profile use case.
        if (isBlank(value)) {
          log.warn(
              "S3 publish server property '{}' is blank; save allowed for EC2 instance"
                  + " profile / Assume Role (issue #2284). Ensure runtime credentials are"
                  + " available via instance profile, static keys, or the default AWS"
                  + " provider chain.",
              property);
        }
      }
      // Other driver properties in the array are presence-checked by the caller shape only.
    }
  }

  /**
   * @param previousDefaultServer
   * @param currentServer
   * @param site
   * @param isDefaultServer
   */
  private boolean updatePreviousDefaultPubServer(
      PSPubServer previousDefaultServer,
      PSPubServer currentServer,
      IPSSite site,
      boolean isDefaultServer)
      throws PSNotFoundException {
    if ((previousDefaultServer.getServerId() != currentServer.getServerId()) && isDefaultServer) {
      String currentPublishingType = previousDefaultServer.getPublishType();
      String newPublishingType = previousDefaultServer.getPublishType();

      PSPubServer oldDefaultServer =
          pubServerDao.loadPubServerModifiable(previousDefaultServer.getGUID());

      if (currentPublishingType.equalsIgnoreCase(PublishType.filesystem.toString())) {
        newPublishingType = PublishType.filesystem_only.toString();
      }

      if (currentPublishingType.equalsIgnoreCase(PublishType.ftp.toString())) {
        newPublishingType = PublishType.ftp_only.toString();
      }
      if (currentPublishingType.equalsIgnoreCase(PublishType.ftps.toString())) {
        newPublishingType = PublishType.ftps_only.toString();
      }

      if (currentPublishingType.equalsIgnoreCase(PublishType.sftp.toString())) {
        newPublishingType = PublishType.sftp_only.toString();
      }

      previousDefaultServer.setPublishType(newPublishingType);

      siteDataService.updateServerEditions(site, oldDefaultServer, previousDefaultServer, false);
      pubServerDao.savePubServer(previousDefaultServer);
      return true;
    }

    return false;
  }

  /**
   * Helper method that return the normalized path so all back slashes are converted into forward
   * slashes. This conversion is done just before sending the value to the client, and before saving
   * the value into the server properties, just to make sure the correct value is saved properly.
   *
   * @param path the path as string to be replaced
   */
  private String normalizePath(String path) {
    if (path == null) {
      return EMPTY;
    }
    return path.replaceAll("\\\\{1,}", "/");
  }

  /**
   * Return the GUID for the given id supplied as parameter
   *
   * @param siteId the site id to build the GUID
   */
  private IPSGuid getSiteGuid(String siteId) {
    return guidMgr.makeGuid(siteId, PSTypeEnum.SITE);
  }

  /**
   * Return the GUID for the given id supplied as parameter
   *
   * @param serverId the pub server id to build the GUID
   */
  private IPSGuid getPubServerGuid(String serverId) {
    return guidMgr.makeGuid(serverId, PSTypeEnum.PUBLISHING_SERVER);
  }

  private boolean tryToLockSite(String siteId) {
    if (StringUtils.isBlank(siteId)) {
      return false;
    }

    boolean locked = lockMgr.getLock(siteId);
    if (!locked) {
      log.error("Timeout attempting to lock publishing server for modification : {} ", siteId);
      throw new RuntimeException(
          "Timeout attempting to lock publishing server for modification, please try again later.");
    }
    return locked;
  }

  private void tryToUnlockSite(String siteId) {
    boolean unlocked = lockMgr.releaseLock(siteId);
    if (!unlocked) {
      log.warn("Unable to release lock for site: {}", siteId);
    }
  }

  // Maximum name lenght when creating/updating a server
  private static final Integer NAME_MAX_LENGHT = 50;

  private static final String SERVER_NAME_FIELD = "serverName";

  private static final String PORT_FIELD = "port";

  // Server error messages
  private static final String SERVER_NAME_IS_EMPTY = "Name is a required field.";

  private static final String SERVER_NAME_IS_INVALID =
      "Invalid character in server name. Characters allowed are: a-z, 0-9, ., _ and -.";

  private static final String SERVER_NAME_IS_TOO_LONG =
      "Server name cannot have more than " + NAME_MAX_LENGHT + " characters.";

  // Server creating error messages
  private static final String SERVER_NAME_CREATE_IS_NOT_UNIQUE =
      "Cannot create server ''{0}'' because a server named ''{1}'' already exists.";

  // Server updating error messages
  private static final String SERVER_NAME_UPDATE_IS_NOT_UNIQUE =
      "Cannot rename server ''{0}'' to ''{1}'' because a server named ''{2}'' already exists.";

  // Port error message
  private static final String PORT_VALUE_IS_INVALID =
      "Invalid character in port field. Characters allowed are: 0-9.";

  private static final String PUBLISH_FILE_TYPE = "File";
  private static final String PUBLISH_DB_TYPE = "Database";
  private static final String DRIVER_LOCAL = "Local";
  private static final String DRIVER_FTP = "FTP";
  private static final String DRIVER_SFTP = "SFTP";
  private static final String DRIVER_FTPS = "FTPS";
  private static final String DRIVER_AMAZONS3 = "AMAZONS3";
  private static final String DRIVER_ORACLE = "Oracle";
  private static final String DRIVER_MSSQL = "MSSQL";
  private static final String PASSWORD_FLAG = "passwordFlag";
  private static final String PRIVATE_KEY_FLAG = "privateKeyFlag";
  private static final String OWN_SERVER_FLAG = "ownServerFlag";
  private static final String PUBLISH_SECURE_SITE_CONF = "publishSecureSiteConfigOnExactPath";

  private static final String DEFAULT_SERVER_FLAG = "defaultServerFlag";
  private static final String XML_FLAG = "XML";
  private static final String HTML_FLAG = "HTML";

  private static final String PROPERTY_FIELD_REQUIRED = "This is a required field.";

  // File system Properties names that should exist in the object
  private static final String[] FILESYSTEM_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    XML_FLAG,
    HTML_FLAG,
    OWN_SERVER_FLAG,
    DEFAULT_SERVER_FLAG
  };

  // File system Properties names that should exist in the object
  private static final String[] FTP_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    XML_FLAG,
    HTML_FLAG,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_SERVER_IP_PROPERTY,
    OWN_SERVER_FLAG,
    DEFAULT_SERVER_FLAG,
    IPSPubServerDao.PUBLISH_FOLDER_PROPERTY
  };
  // File system Properties names that should exist in the object
  private static final String[] FTPS_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    XML_FLAG,
    HTML_FLAG,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_SERVER_IP_PROPERTY,
    OWN_SERVER_FLAG,
    DEFAULT_SERVER_FLAG,
    IPSPubServerDao.PUBLISH_FOLDER_PROPERTY
  };

  // File system Properties names that should exist in the object when the server is SFTP
  private static final String[] SFTP_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    XML_FLAG,
    HTML_FLAG,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_SERVER_IP_PROPERTY,
    OWN_SERVER_FLAG,
    DEFAULT_SERVER_FLAG,
    IPSPubServerDao.PUBLISH_FOLDER_PROPERTY
  };

  // File system Properties names that should exist in the object when the server is SFTP with
  // private key
  private static final String[] SFTP_PROPERTIES_WITHOUT_PASS = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    XML_FLAG,
    HTML_FLAG,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_SERVER_IP_PROPERTY,
    OWN_SERVER_FLAG,
    DEFAULT_SERVER_FLAG,
    IPSPubServerDao.PUBLISH_FOLDER_PROPERTY
  };

  // Database Properties names that should exist in the object
  private static final String[] DB_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_DATABASE_NAME_PROPERTY,
    IPSPubServerDao.PUBLISH_DATABASE_SERVER_NAME
  };

  // Database Properties names that should exist in the object
  private static final String[] MSSQL_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_DATABASE_NAME_PROPERTY,
    IPSPubServerDao.PUBLISH_DATABASE_SERVER_NAME,
    IPSPubServerDao.PUBLISH_OWNER_PROPERTY
  };

  // Oracle Database Properties names that should exist in the object
  private static final String[] ORACLE_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PORT_PROPERTY,
    IPSPubServerDao.PUBLISH_USER_ID_PROPERTY,
    IPSPubServerDao.PUBLISH_DATABASE_SERVER_NAME,
    IPSPubServerDao.PUBLISH_SID_PROPERTY,
    IPSPubServerDao.PUBLISH_SCHEMA_PROPERTY
  };

  // AMAZON S3 BUCKET PROPERTIES Properties names that should exist in the object
  private static final String[] AMAZON_S3_PROPERTIES = {
    IPSPubServerDao.PUBLISH_DRIVER_PROPERTY,
    IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY,
    IPSPubServerDao.PUBLISH_AS3_BUCKET_PROPERTY,
    IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY,
    IPSPubServerDao.PUBLISH_EC2_REGION,
    IPSPubServerDao.PUBLISH_AS3_ARN_ROLE,
    IPSPubServerDao.PUBLISH_AS3_USE_ASSUME_ROLE
  };

  private static String[] specialCasesValues = {
    PASSWORD_FLAG,
    PRIVATE_KEY_FLAG,
    OWN_SERVER_FLAG,
    DEFAULT_SERVER_FLAG,
    IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY,
    IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY,
    IPSPubServerDao.PUBLISH_DEFAULT_SERVER_PROPERTY,
    IPSPubServerDao.PUBLISH_OWN_SERVER_PROPERTY,
    IPSPubServerDao.PUBLISH_FOLDER_PROPERTY,
    IPSPubServerDao.PUBLISH_FORMAT_PROPERTY,
    XML_FLAG,
    HTML_FLAG
  };

  private List<String> excludedManagedProperties =
      new ArrayList<>(Arrays.asList(specialCasesValues));

  public static final String[] encryptableProperties = {
    IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY, IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY
  };

  /**
   * Decrypt the string. Tries modern AES/GCM ({@link PSEncryptor}) first, then falls back to legacy
   * {@link PSAesCBC} so upgrades can still read pre-8.2 ciphertext. New secrets are always written
   * with {@link PSEncryptor#encryptString} — never with {@code PSAesCBC.encrypt}.
   *
   * @param dstr base64 encoded encrypted string
   * @return clear text version of the string.
   */
  private String decrypt(String dstr) {

    try {
      return PSEncryptor.decryptString(
          PathUtils.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR), dstr);

    } catch (PSEncryptionException | IllegalArgumentException e) {
      log.warn(
          "Decryption failed: {}. Attempting to decrypt with legacy algorithm",
          PSExceptionUtils.getMessageForLog(e));
      try {
        // Decrypt-only upgrade fallback (accepted-risk T047/T048) — do not encrypt with PSAesCBC
        @SuppressWarnings("removal")
        PSAesCBC aes = new PSAesCBC();
        return aes.decrypt(dstr, IPSPubServerDao.ENCRYPTION_KEY);
      } catch (PSEncryptionException psEncryptionException) {
        log.error("Unable to decrypt string. Error: {}", PSExceptionUtils.getMessageForLog(e));
        log.debug(PSExceptionUtils.getDebugMessageForLog(e));
        return dstr;
      }
    }
  }

  /**
   * Converts the password property of the publishing server info from Base64 to a String.
   *
   * @param pubServerInfo The publishing server info containing the password property
   */
  private void convertPasswordFromBase64(PSPublishServerInfo pubServerInfo) {
    String encodedPassword = pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY);
    if (encodedPassword != null) {
      PSPublishServerProperty pubProperty = new PSPublishServerProperty();
      pubProperty.setKey(IPSPubServerDao.PUBLISH_PASSWORD_PROPERTY);
      pubProperty.setValue(encodedPassword);
      pubServerInfo.getProperties().remove(pubProperty);

      // After upgrade or for older unit tests, the password may not be encoded.
      String decodedPassword = null;
      try {
        decodedPassword = new String(Base64.getDecoder().decode(encodedPassword));
      } catch (Exception e) {
        log.warn(
            "Unable to decode stored Publishing Server password, proceeding as if it is clear text."
                + "  Try editing the Publishing server to clear this Warning.");
        decodedPassword = encodedPassword;
      }

      pubProperty.setValue(decodedPassword);
      pubServerInfo.getProperties().add(pubProperty);
    }
  }

  /**
   * Converts the S3 access key property of the publishing server info from Base64 to a String.
   * The access-key-only panel sends the key base64-encoded (product norm for secrets); older or
   * non-conforming callers may send plain text, which is accepted defensively.
   *
   * @param pubServerInfo The publishing server info containing the access key property
   */
  private void convertAccessKeyFromBase64(PSPublishServerInfo pubServerInfo) {
    String encodedAccessKey =
        pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY);
    if (encodedAccessKey != null) {
      PSPublishServerProperty pubProperty = new PSPublishServerProperty();
      pubProperty.setKey(IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY);
      pubProperty.setValue(encodedAccessKey);
      pubServerInfo.getProperties().remove(pubProperty);

      String decodedAccessKey = null;
      try {
        decodedAccessKey = new String(Base64.getDecoder().decode(encodedAccessKey));
      } catch (Exception e) {
        log.warn(
            "Unable to decode S3 access key, proceeding as if it is clear text."
                + "  Try editing the Publishing server to clear this Warning.");
        decodedAccessKey = encodedAccessKey;
      }

      pubProperty.setValue(decodedAccessKey);
      pubServerInfo.getProperties().add(pubProperty);
    }
  }

  /**
   * Converts the S3 secret key property of the publishing server info from Base64 to a String.
   * The secret-key-only panel sends the key base64-encoded (product norm for secrets); older or
   * non-conforming callers may send plain text, which is accepted defensively.
   *
   * @param pubServerInfo The publishing server info containing the secret key property
   */
  private void convertSecretKeyFromBase64(PSPublishServerInfo pubServerInfo) {
    String encodedSecretKey =
        pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY);
    if (encodedSecretKey != null) {
      PSPublishServerProperty pubProperty = new PSPublishServerProperty();
      pubProperty.setKey(IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY);
      pubProperty.setValue(encodedSecretKey);
      pubServerInfo.getProperties().remove(pubProperty);

      String decodedSecretKey = null;
      try {
        decodedSecretKey = new String(Base64.getDecoder().decode(encodedSecretKey));
      } catch (Exception e) {
        log.warn(
            "Unable to decode S3 secret key, proceeding as if it is clear text."
                + "  Try editing the Publishing server to clear this Warning.");
        decodedSecretKey = encodedSecretKey;
      }

      pubProperty.setValue(decodedSecretKey);
      pubServerInfo.getProperties().add(pubProperty);
    }
  }

  private void convertPrivateKeyFromBase64(PSPublishServerInfo pubServerInfo) {
    String encodedPrivateKey =
        pubServerInfo.findProperty(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY);
    if (encodedPrivateKey != null) {
      PSPublishServerProperty pubProperty = new PSPublishServerProperty();
      pubProperty.setKey(IPSPubServerDao.PUBLISH_PRIVATE_KEY_PROPERTY);
      pubProperty.setValue(encodedPrivateKey);
      pubServerInfo.getProperties().remove(pubProperty);

      String decodedPrivateKey = null;
      try {
        decodedPrivateKey = new String(Base64.getDecoder().decode(encodedPrivateKey));
      } catch (Exception e) {
        log.warn(
            "Unable to decode SFTP private key, proceeding as if it is clear text."
                + "  Try editing the Publishing server to clear this Warning.");
        decodedPrivateKey = encodedPrivateKey;
      }

      pubProperty.setValue(decodedPrivateKey);
      pubServerInfo.getProperties().add(pubProperty);
    }
  }

  /**
   * Tests the stored delivery-server connection without persisting any change. A handler failure
   * (including an unexpected handler error) is a failed test, never a thrown error, so the call
   * always answers with an outcome. The returned result carries no server fields or secrets.
   */
  @Override
  public PSPubServerConnectionTest testPubServerConnection(String siteId, String serverId)
      throws PSPubServerServiceException, PSNotFoundException {
    if (isBlank(siteId)) throw new IllegalArgumentException(SITEID_NOT_BLANK);
    if (isBlank(serverId)) throw new IllegalArgumentException("Server id cannot be blank.");
    try {
      var site = siteMgr.findSite(getSiteGuid(siteId));
      if (site == null) throw new PSNotFoundException("Invalid site " + siteId);
      var pubServer = pubServerDao.findPubServer(getPubServerGuid(serverId)).orElse(null);
      if (pubServer == null) throw new PSNotFoundException("Invalid server " + serverId);
      if (!serverBelongsToSite(site.getGUID(), pubServer))
        throw new PSNotFoundException(
            "Invalid server " + pubServer.getName() + " for site " + site.getName());
      PSPublishServerInfo info = toPSPublishServerInfo(pubServer, site, true);
      boolean connected;
      try {
        connected = checkPubServerConfig(info, site);
      } catch (RuntimeException e) {
        log.warn(
            "Delivery-server connection test failed for server {}: {}",
            serverId,
            PSExceptionUtils.getMessageForLog(e));
        connected = false;
      }
      return new PSPubServerConnectionTest(connected);
    } catch (PSNotFoundException e) {
      throw e;
    } catch (Exception e) {
      throw new PSPubServerServiceException(PSExceptionUtils.getMessageForLog(e), e);
    }
  }

  /** */
  @Override
  public boolean checkPubServerConfig(PSPublishServerInfo pubServerInfo, IPSSite site) {
    IPSPubServer pubServer = pubServerDao.findPubServer(pubServerInfo.getServerId()).orElse(null);
    String publishType = pubServer.getPublishType();
    PSBaseDeliveryHandler handler = null;
    boolean result = true;

    if (this.getHandlerMap().containsKey(publishType)) {
      handler = (PSBaseDeliveryHandler) this.getHandlerMap().get(publishType);
    }
    if (handler != null) {
      result = handler.checkConnection(pubServer, site);
    }
    return result;
  }

  public Map<String, Object> getHandlerMap() {
    if (handlerMap == null || handlerMap.isEmpty())
      try {
        handlerMap = generatePubServerHandlerMap();
      } catch (PSNotFoundException e) {
        log.error(PSExceptionUtils.getMessageForLog(e));
        return new HashMap<>();
      }
    return handlerMap;
  }

  public void setHandlerMap(Map<String, Object> handlerMap) {
    PSPubServerService.handlerMap = handlerMap;
  }

  @Override
  public PSPubInfo getS3PubInfo(IPSGuid siteId)
      throws PSPubServerServiceException, PSNotFoundException {
    if (siteId == null) {
      throw new IllegalArgumentException("siteId must not be null");
    }
    IPSPubServer pubServer = getDefaultPubServer(siteId);
    S3PubConfig config = readS3PubConfig(pubServer);
    String pubType = pubServer.getPublishType();
    if (isS3PublishType(pubType)) {
      return toS3PubInfo(config);
    }
    // In some cases the S3 publisher may not be the default - loop through pubservers to see if
    // any are pointed at s3
    return findS3PubInfo(siteId.toString(), config, pubType);
  }

  /** S3 credential/config snapshot for {@link #getS3PubInfo}. */
  static final class S3PubConfig {
    String bucket;
    String accessKey;
    String securityKey;
    String region;
    String useAssumeRole = "false";
    String arnRole;
  }

  static boolean isS3PublishType(String publishType) {
    return equalsIgnoreCase(publishType, PublishType.amazon_s3.toString())
        || equalsIgnoreCase(publishType, PublishType.amazon_s3_only.toString());
  }

  /**
   * Matches a non-default publisher against the S3 driver. Preserves the original loop predicate,
   * where the {@code amazon_s3_only} leg tests the default server publish type.
   */
  static boolean matchesS3PubServer(String driver, String defaultPubType) {
    return equalsIgnoreCase(driver, PublishType.amazon_s3.toString())
        || equalsIgnoreCase(defaultPubType, PublishType.amazon_s3_only.toString());
  }

  static PSPubInfo toS3PubInfo(S3PubConfig config) {
    PSPubInfo pubInfo =
        new PSPubInfo(config.bucket, config.accessKey, config.securityKey, config.region);
    pubInfo.setUseAssumeRole(config.useAssumeRole);
    pubInfo.setArnRole(config.arnRole);
    return pubInfo;
  }

  static String getPubServerPropertyValue(IPSPubServer pubServer, String name) {
    PSPubServerProperty prop = pubServer.getProperty(name).orElse(null);
    return prop == null ? null : prop.getValue();
  }

  private String decryptPropertyValue(String value) throws PSPubServerServiceException {
    try {
      return decrypt(value);
    } catch (Exception e) {
      throw new PSPubServerServiceException(e);
    }
  }

  private S3PubConfig readS3PubConfig(IPSPubServer pubServer) throws PSPubServerServiceException {
    S3PubConfig config = new S3PubConfig();
    config.bucket =
        getPubServerPropertyValue(pubServer, IPSPubServerDao.PUBLISH_AS3_BUCKET_PROPERTY);
    // As will be null in case of EC2 instance
    String accessKey =
        getPubServerPropertyValue(pubServer, IPSPubServerDao.PUBLISH_AS3_ACCESSKEY_PROPERTY);
    if (accessKey != null) {
      accessKey = decryptPropertyValue(accessKey);
    }
    config.accessKey = accessKey;
    if (pubServer.getProperty(IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY).orElse(null)
        != null) {
      config.securityKey =
          decryptPropertyValue(
              getPubServerPropertyValue(
                  pubServer, IPSPubServerDao.PUBLISH_AS3_SECURITYKEY_PROPERTY));
    }
    config.region = getPubServerPropertyValue(pubServer, IPSPubServerDao.PUBLISH_EC2_REGION);
    String useAssumeRole =
        getPubServerPropertyValue(pubServer, IPSPubServerDao.PUBLISH_AS3_USE_ASSUME_ROLE);
    if (useAssumeRole != null) {
      config.useAssumeRole = useAssumeRole;
    }
    config.arnRole = getPubServerPropertyValue(pubServer, IPSPubServerDao.PUBLISH_AS3_ARN_ROLE);
    return config;
  }

  private PSPubInfo findS3PubInfo(String siteId, S3PubConfig config, String defaultPubType)
      throws PSPubServerServiceException, PSNotFoundException {
    List<PSPublishServerInfo> pubservers = getPubServerList(siteId);
    for (PSPublishServerInfo p : pubservers) {
      if (matchesS3PubServer(p.findProperty("driver"), defaultPubType)) {
        return toS3PubInfo(config);
      }
    }
    return null;
  }

  @Override
  public PSPubServer findPubServer(long serverId) throws PSPubServerServiceException {
    PSPubServer server = null;
    try {
      server = pubServerDao.findPubServer(serverId).orElse(null);
    } catch (Exception e) {
      log.error(
          "Error finding the pub server for the supplied id: {}, Error: {}",
          serverId,
          PSExceptionUtils.getMessageForLog(e));
      log.debug(PSExceptionUtils.getDebugMessageForLog(e));
    }
    return server;
  }

  /**
   * Finds the pub server for the supplied guid, returns null if the server does not exist.
   *
   * @param guid A valid pub server guid
   * @return the matching pub server or null if the pub server does not exist
   * @throws PSPubServerServiceException
   */
  @Override
  public PSPubServer findPubServer(IPSGuid guid) throws PSPubServerServiceException {
    PSPubServer ret = null;

    if (guid != null) {
      ret = pubServerDao.findPubServer(guid).orElse(null);
    }
    return ret;
  }

  @Override
  public String getDefaultAdminURL(String siteName)
      throws PSPubServerServiceException, PSNotFoundException {

    IPSSite site = siteMgr.findSite(siteName);
    if (site == null) {
      PSEnumVals sites = siteDataService.getChoices();
      List<PSEnumVals.EnumVal> siteNames = sites.getEntries();
      if (siteNames != null && !siteNames.isEmpty()) {
        siteName = siteNames.get(0).getValue();
        site = siteMgr.findSite(siteName);
      }
    }
    if (site == null) {
      log.info("No Site found in the system");
      return null;
    } else {
      PSPubServer currentDefaultServer = getDefaultPubServer(site.getGUID());
      if (currentDefaultServer == null) {
        // CMS-only cell (no DTS publish server configured): callers treat a null admin URL
        // as "no delivery tier" and return empty payloads instead of HTTP 500.
        log.info("No default publish server configured for site: {}", siteName);
        return null;
      }
      String adminUrl = currentDefaultServer.getPublishServer().orElse(null);
      return adminUrl;
    }
  }

  public class SecureKeyRotationListener implements PropertyChangeListener {
    @Override
    public void propertyChange(PropertyChangeEvent evt) {
      var sites = siteMgr.findAllSites();
      var secureDir = PSServer.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR);
      if (sites == null || sites.isEmpty()) return;
      for (var site : sites) {
        var siteId = site.getSiteId().toString();
        try {
          var pubServerInfo = getPubServerList(siteId, true);
          if (pubServerInfo == null || pubServerInfo.isEmpty()) continue;
          for (var pubInfo : pubServerInfo) {
            try {
              updatePubServer(siteId, pubInfo.getServerName(), pubInfo);
            } catch (PSDataServiceException | PSNotFoundException e) {
              log.error(
                  "Secure Key Rotation Failed to update Encryption for site {} Server : {} ERROR:"
                      + " {}",
                  siteId,
                  pubInfo.getServerName(),
                  PSExceptionUtils.getMessageForLog(e));
            }
          }
        } catch (PSPubServerServiceException e) {
          log.error(
              "Secure Key Rotation Failed to update Encryption for site {}. ERROR: {}",
              siteId,
              PSExceptionUtils.getMessageForLog(e));
        }
      }
    }
  }
}
