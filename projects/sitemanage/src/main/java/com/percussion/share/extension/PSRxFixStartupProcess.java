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
package com.percussion.share.extension;

import com.percussion.cms.IPSConstants;
import com.percussion.rxfix.PSRxFix;
import com.percussion.security.error.PSExceptionUtils;
import com.percussion.server.IPSStartupProcess;
import com.percussion.server.IPSStartupProcessManager;
import com.percussion.server.cache.PSCacheManager;
import com.percussion.server.cache.PSCacheProxy;
import java.util.Arrays;
import java.util.List;
import java.util.Properties;
import org.apache.commons.lang3.StringUtils;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Startup process to run RxFix data updates at server startup. Only runs fixes specified in the
 * RXFIX property, and never runs a fix also listed in DISABLED (#9906: DISABLED wins when a fix
 * appears in both lists, so an operator can suppress a shipped RXFIX entry through the
 * Configuration Catalog without editing the RXFIX list).
 */
public class PSRxFixStartupProcess implements IPSStartupProcess {
  private static final Logger log = LogManager.getLogger(IPSConstants.SERVER_LOG);

  private IPSStartupProcessManager startupProcessManager;

  @Override
  public void doStartupWork(Properties startupProps) {
    var propName = getPropName();
    var propValue = startupProps.getProperty(propName);
    if (StringUtils.isEmpty(propValue)) {
      log.info("Nothing to process");
      return;
    }
    var fixes = parseNameList(propValue);
    var disabled = parseNameList(startupProps.getProperty(getDisabledPropName()));
    try {
      var fixer = getFixer(fixes, disabled);
      fixer.doFix(false, startupProcessManager);

      var entries = fixer.getEntries();
      for (var e : entries) {
        log.info("Running RxFix Fix: {}", e.getFixname());
        var result = e.getResults();
        if (result != null) {
          for (var r : result) {
            log.info(r);
          }
        }
      }

      if (PSCacheManager.isAvailable()) {
        var cacheManager = PSCacheManager.getInstance();
        cacheManager.flush();
        PSCacheProxy.flushFolderCache();
      }
    } catch (Exception e) {
      log.error(
          "Error running RxFix startup process. Error: {}", PSExceptionUtils.getMessageForLog(e));
    }
    log.info("Finished running data updates.");
  }

  private PSRxFix getFixer(List<String> fixes, List<String> disabled) throws Exception {
    var fixer = new PSRxFix();
    var iter = fixer.getEntries().iterator();
    while (iter.hasNext()) {
      var entry = iter.next();
      if (isStartupFixEnabled(entry.getFix().getSimpleName(), fixes, disabled)) {
        continue;
      }
      iter.remove();
    }
    return fixer;
  }

  /**
   * Selection rule (#9906): a fix runs only when its simple class name is listed in RXFIX and
   * not listed in DISABLED — DISABLED wins when a name appears in both lists. Matching is by
   * simple name on both sides, exactly how {@link #getFixer} compares entry fix classes, so
   * catalog validation restricts both lists to simple class names.
   */
  static boolean isStartupFixEnabled(
      String simpleName, List<String> fixes, List<String> disabled) {
    return simpleName != null
        && fixes != null
        && fixes.contains(simpleName)
        && (disabled == null || !disabled.contains(simpleName));
  }

  /**
   * Parse a comma-separated startup name list (#9906): split on commas, trim each token, and
   * drop blank segments — hand-edited files may space tokens on either side of a comma
   * ({@code PSFixAcls , PSFixFormUrl}), and the simple-name matching in {@link
   * #isStartupFixEnabled} must see the same normalized names the catalog persists.
   */
  static List<String> parseNameList(String propValue) {
    if (StringUtils.isEmpty(propValue)) {
      return List.of();
    }
    return Arrays.stream(propValue.split(","))
        .map(String::trim)
        .filter(token -> !token.isEmpty())
        .toList();
  }

  static String getPropName() {
    return "RXFIX";
  }

  static String getDisabledPropName() {
    return "DISABLED";
  }

  @Override
  public void setStartupProcessManager(IPSStartupProcessManager mgr) {
    if (mgr != null) {
      startupProcessManager = mgr;
      mgr.addStartupProcess(this);
    }
  }
}
