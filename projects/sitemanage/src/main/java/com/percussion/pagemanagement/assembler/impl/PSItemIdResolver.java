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
package com.percussion.pagemanagement.assembler.impl;

import static org.apache.commons.lang3.Validate.*;

import com.percussion.services.assembly.IPSAssemblyItem;
import com.percussion.services.catalog.PSTypeEnum;
import com.percussion.services.guidmgr.data.PSLegacyGuid;
import com.percussion.share.data.PSAbstractPersistantObject;
import com.percussion.share.service.IPSIdMapper;
import com.percussion.system.utils.PSSiteManageBean;
import com.percussion.utils.guid.IPSGuid;
import com.percussion.webservices.content.IPSContentDesignWs;
import org.springframework.beans.factory.annotation.Autowired;

// REFACTORED: CP-JAVA11
@PSSiteManageBean("itemIdResolver")
public class PSItemIdResolver {

  IPSContentDesignWs contentDesignWs;
  IPSIdMapper idMapper;

  @Autowired
  public PSItemIdResolver(IPSContentDesignWs contentDesignWs, IPSIdMapper idMapper) {
    super();
    this.contentDesignWs = contentDesignWs;
    this.idMapper = idMapper;
  }

  public String getId(IPSAssemblyItem item) {
    var pageGuid = item.getId();
    var id = idMapper.getString(pageGuid);
    return id;
  }

  public String getId(PSAbstractPersistantObject item) {
    notNull(item.getId(), "item id");
    var guid = idMapper.getGuid(item.getId());
    if (isLegacyContentGuid(guid)) {
      if (!(guid instanceof PSLegacyGuid)) {
        guid = new PSLegacyGuid(guid.longValue());
      }
      guid = contentDesignWs.getItemGuid(guid);
    }
    var pageId = idMapper.getString(guid);
    return pageId;
  }

  /**
   * Only legacy content GUIDs can be resolved to a revisioned content locator by {@link
   * IPSContentDesignWs#getItemGuid(IPSGuid)}. Read-only base/assembly templates loaded by {@link
   * com.percussion.pagemanagement.dao.IPSTemplateDao#find(String)} carry a design {@code TEMPLATE}
   * GUID (e.g. {@code 0-4-1016}); passing those to the content service throws an {@code
   * IllegalArgumentException} during page assembly. Leave non-content design GUIDs unchanged.
   */
  private static boolean isLegacyContentGuid(IPSGuid guid) {
    if (guid == null) {
      return false;
    }
    var type = guid.getType();
    return type == PSTypeEnum.LEGACY_CONTENT.getOrdinal()
        || type == PSTypeEnum.LEGACY_CHILD.getOrdinal();
  }

  public void updateItemId(PSAbstractPersistantObject item) {
    if (item.getId() != null) {
      /*
       * We need to set the proper revisioned id on the item.
       */
      var pageId = getId(item);
      item.setId(pageId);
    }
  }
}
