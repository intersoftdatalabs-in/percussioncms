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

package com.percussion.design.objectstore.legacy;

import com.percussion.design.objectstore.PSUnknownDocTypeException;
import com.percussion.design.objectstore.PSUnknownNodeTypeException;
import com.percussion.legacy.security.deprecated.PSLegacyEncrypter;
import com.percussion.security.PSEncryptionException;
import com.percussion.security.PSEncryptor;
import com.percussion.utils.container.DefaultConfigurationContextImpl;
import com.percussion.utils.container.IPSContainerUtils;
import com.percussion.utils.container.IPSJndiDatasource;
import com.percussion.utils.container.PSContainerUtilsFactory;
import com.percussion.utils.container.PSSecureCredentials;
import com.percussion.utils.container.adapters.JBossDatasourceConfigurationAdapter;
import com.percussion.utils.container.jboss.PSJBossJndiDatasource;
import com.percussion.utils.container.PSMissingApplicationPolicyException;
import com.percussion.utils.io.PathUtils;
import com.percussion.utils.spring.PSSpringConfiguration;
import com.percussion.utils.xml.PSInvalidXmlException;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.apache.commons.lang3.StringUtils;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

/**
 * Provides configurations required for conversion, and can persist changes made to those
 * configurations.
 */
public class PSConfigurationCtx {
  /**
   * Construct the context with a file locator.
   *
   * @param fileLocator Provides the file locations of the configurations this context will provide,
   *     may not be <code>null</code>.
   * @param secretKey The secret key used to encrypt and decrypt passwords, may not be <code>null
   *     </code> or empty.
   * @throws SAXException If any source document is malformed.
   * @throws IOException If there are any errors reading from a source file.
   * @throws PSInvalidXmlException If a source document is invalid.
   * @throws PSUnknownNodeTypeException If a source document is invalid
   * @throws PSUnknownDocTypeException If a source document is invalid
   * @throws PSMissingApplicationPolicyException If an existing datasource specifies an invalid
   *     application policy name.
   */
  public PSConfigurationCtx(IPSConfigFileLocator fileLocator, String secretKey)
      throws PSInvalidXmlException,
          IOException,
          SAXException,
          PSMissingApplicationPolicyException,
          PSUnknownDocTypeException,
          PSUnknownNodeTypeException {
    if (fileLocator == null) throw new IllegalArgumentException("fileLocator may not be null");

    if (StringUtils.isBlank(secretKey))
      throw new IllegalArgumentException("secretkey may not be null or empty");

    m_locator = fileLocator;
    m_secretKey = secretKey;

    Document serverConfigDoc;
    try (FileInputStream in = new FileInputStream(m_locator.getServerConfigFile())) {
      serverConfigDoc = PSXmlDocumentBuilder.createXmlDocument(in, false);
    }

    m_serverConfig = new PSLegacyServerConfig(serverConfigDoc);
    m_springConfig = new PSSpringConfiguration(m_locator.getSpringConfigFile());
    m_datasources =
        loadJndiDatasources(m_locator.getJndiDsFile(), m_locator.getLoginCfgFile(), secretKey);
  }

  /**
   * Loads the JNDI datasources from the supplied JBoss-style datasource file. Falls back to the
   * container configuration when the file is missing or contains no local-tx-datasource entries.
   * Datasources that reference a security domain have their credentials resolved from the login
   * configuration file, mirroring the container loading path ({@code
   * JBossDatasourceConfigurationAdapter.loadRxDatasources}).
   */
  private static List<IPSJndiDatasource> loadJndiDatasources(
      File jndiDsFile, File loginCfgFile, String secretKey)
      throws IOException,
          SAXException,
          PSInvalidXmlException,
          PSMissingApplicationPolicyException {
    if (jndiDsFile == null || !jndiDsFile.exists()) {
      return PSContainerUtilsFactory.getInstance().getDatasources();
    }

    List<IPSJndiDatasource> result = new ArrayList<>();
    try (FileInputStream in = new FileInputStream(jndiDsFile)) {
      Document doc = PSXmlDocumentBuilder.createXmlDocument(in, false);
      NodeList nodes = doc.getElementsByTagName("local-tx-datasource");
      for (int i = 0; i < nodes.getLength(); i++) {
        PSJBossJndiDatasource ds = new PSJBossJndiDatasource((Element) nodes.item(i));
        updateCredentials(ds, loginCfgFile, secretKey);
        result.add(ds);
      }
    }
    if (result.isEmpty()) {
      return PSContainerUtilsFactory.getInstance().getDatasources();
    }
    return result;
  }

  /**
   * Resolves security-domain credentials for the supplied datasource from the login configuration
   * file, mirroring {@code JBossDatasourceConfigurationAdapter.updateCredentials}: the matching
   * application policy is loaded, its password decrypted, and the security domain cleared.
   * Datasources without a security domain are left unchanged.
   *
   * @param ds The datasource to resolve credentials for, assumed not <code>null</code>.
   * @param loginCfgFile The login configuration file, required when {@code ds} specifies a
   *     security domain.
   * @param secretKey The secret key used to decrypt the policy password (legacy fallback).
   * @throws PSMissingApplicationPolicyException If the security domain has no matching policy in
   *     the login configuration file.
   */
  private static void updateCredentials(
      PSJBossJndiDatasource ds, File loginCfgFile, String secretKey)
      throws PSInvalidXmlException,
          IOException,
          SAXException,
          PSMissingApplicationPolicyException {
    String secDomain = ds.getSecurityDomain();
    if (secDomain == null) {
      return;
    }

    if (loginCfgFile == null || !loginCfgFile.exists()) {
      throw new IllegalArgumentException("loginCfgFile may not be null and must exist");
    }

    PSSecureCredentials creds =
        JBossDatasourceConfigurationAdapter.loadSecureCredentials(loginCfgFile, secDomain);
    if (creds == null) {
      throw new PSMissingApplicationPolicyException(secDomain, loginCfgFile.getAbsolutePath());
    }
    ds.setUserId(creds.getUserId());
    String pw;
    try {
      pw =
          PSEncryptor.decryptString(
              PathUtils.getRxDir().getAbsolutePath().concat(PSEncryptor.SECURE_DIR),
              creds.getPassword());
    } catch (PSEncryptionException | IllegalArgumentException e) {
      pw =
          PSLegacyEncrypter.getInstance(
                  PathUtils.getRxPath().toAbsolutePath().toString().concat(PSEncryptor.SECURE_DIR))
              .decrypt(creds.getPassword(), secretKey, null);
    }
    ds.setPassword(pw);

    // clear the security domain
    ds.setSecurityDomain(null);
  }

  /**
   * Merges replacement (context/converter) datasources into the container datasource list by
   * JNDI name, preserving container-only entries.
   *
   * <p>When the legacy {@code rx-ds.xml} file is present, {@link #loadJndiDatasources} returns
   * only the XML entries (a list detached from the container list), so datasources that exist
   * only in the container store (on Jetty, {@code perc-ds.properties}) are absent from the
   * context list. Installing the context list wholesale into the container config and saving
   * would rewrite {@code perc-ds.properties} from that list alone and permanently delete the
   * Jetty-only entries. Merging first — incoming entries in order (they win on a JNDI-name
   * conflict), followed by container entries whose name is not in the incoming list, in
   * container order — persists converter-created entries without dropping container-only ones.
   * When both lists are the same reference (the missing/empty {@code rx-ds.xml} fallback, where
   * the context list is the container list itself) the list is returned as-is, preserving that
   * aliasing with no duplication.
   *
   * @param containerDatasources The current container datasource list, may be {@code null}.
   * @param incomingDatasources The replacement (context/converter) datasource list, may be
   *     {@code null}.
   * @return A new list with the merged datasources, never {@code null}.
   */
  static List<IPSJndiDatasource> mergeDatasourcesByName(
      List<IPSJndiDatasource> containerDatasources, List<IPSJndiDatasource> incomingDatasources) {
    if (containerDatasources == incomingDatasources) {
      // Same-reference fallback (the context list IS the container list): return it as-is
      // so the existing aliasing between the two is preserved, with no duplication.
      return incomingDatasources != null ? incomingDatasources : new ArrayList<>();
    }
    List<IPSJndiDatasource> merged = new ArrayList<>();
    if (incomingDatasources != null) {
      merged.addAll(incomingDatasources);
    }
    if (containerDatasources != null) {
      Set<String> incomingNames = new HashSet<>();
      if (incomingDatasources != null) {
        for (IPSJndiDatasource ds : incomingDatasources) {
          incomingNames.add(ds == null ? null : ds.getName());
        }
      }
      for (IPSJndiDatasource ds : containerDatasources) {
        String name = ds == null ? null : ds.getName();
        if (!incomingNames.contains(name)) {
          merged.add(ds);
        }
      }
    }
    return merged;
  }

  public IPSContainerUtils getUtils() {
    return PSContainerUtilsFactory.getInstance();
  }

  /**
   * Get the server configuration to use for conversion.
   *
   * @return The config, never <code>null</code>. Modifications to this config will be reflected in
   *     this context and persisted if {@link #saveConfigs()} is called.
   */
  public PSLegacyServerConfig getServerConfig() {
    return m_serverConfig;
  }

  /**
   * Get the spring configuration to use for conversion.
   *
   * @return The config, never <code>null</code>. Modifications to this config will be reflected in
   *     this context and persisted if {@link #saveConfigs()} is called.
   */
  public PSSpringConfiguration getSpringConfig() {
    return m_springConfig;
  }

  /**
   * Get the list of JNDI datasource configurations to use for conversion.
   *
   * @return A list of datasources, never <code>null</code>, may be empty. Modifications to this
   *     list will be reflected in this context and persisted if {@link #saveConfigs()} is called.
   */
  public List<IPSJndiDatasource> getJndiDatasources() {
    return m_datasources;
  }

  /**
   * Saves all configurations held by this context to their respective files.
   *
   * @throws IOException If there are any errors reading from or writing to a file.
   * @throws SAXException If there are any errors parsing a document when parsing it for editing.
   */
  public void saveConfigs() throws IOException, SAXException {

    try (FileOutputStream out = new FileOutputStream(m_locator.getServerConfigFile())) {
      PSXmlDocumentBuilder.write(m_serverConfig.toXml(), out);
    }

    m_springConfig.save();
    DefaultConfigurationContextImpl configurationContext =
        PSContainerUtilsFactory.getConfigurationContextInstance();
    // Merge by JNDI name rather than replacing wholesale: when rx-ds.xml is
    // present m_datasources holds only the XML entries, and the container
    // save below rewrites perc-ds.properties from the installed list alone,
    // so a wholesale install would delete Jetty-only datasources.
    configurationContext
        .getConfig()
        .setDatasources(
            mergeDatasourcesByName(
                configurationContext.getConfig().getDatasources(), m_datasources));
    // Persist the installed datasources through the container store so the
    // in-memory install is not lost (or overwritten) by a later container save.
    configurationContext.save();
  }

  /**
   * Get the secret key supplied during construction.
   *
   * @return The key, never <code>null</code>.
   */
  public String getSecretKey() {
    return m_secretKey;
  }

  /**
   * Config file locator supplied during construction, never <code>null</code> or modified after
   * that.
   */
  private IPSConfigFileLocator m_locator;

  /**
   * Legacy server config, instantiated during construction, never <code>null</code> or modified
   * after that.
   */
  private PSLegacyServerConfig m_serverConfig;

  /**
   * Spring config, instantiated during construction, never <code>null</code> or modified after
   * that.
   */
  private PSSpringConfiguration m_springConfig;

  /**
   * List of JNDI datasources, instantiated during construction, never <code>null</code> or modified
   * after that.
   */
  private List<IPSJndiDatasource> m_datasources;

  /**
   * Secret shared key supplied during ctor, never <code>null</code> or empty or modified after
   * that.
   */
  private String m_secretKey;
}
