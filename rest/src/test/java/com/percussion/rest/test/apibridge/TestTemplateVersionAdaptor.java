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
package com.percussion.rest.test.apibridge;

import com.percussion.rest.templateversions.ITemplateVersionAdaptor;
import com.percussion.rest.templateversions.TemplateVersionComparison;
import com.percussion.services.assembly.data.PSTemplateVersion;
import java.util.List;
import org.springframework.stereotype.Component;

/** Spring test stub for {@link ITemplateVersionAdaptor} (MainTest / shared rest context). */
@Component
public class TestTemplateVersionAdaptor implements ITemplateVersionAdaptor {

  @Override
  public List<PSTemplateVersion> listVersions(long templateId) {
    return List.of();
  }

  @Override
  public PSTemplateVersion getVersion(long templateId, int revision) {
    return null;
  }

  @Override
  public TemplateVersionComparison compareVersions(
      long templateId, int fromRevision, int toRevision) {
    return new TemplateVersionComparison(templateId, fromRevision, toRevision, List.of());
  }

  @Override
  public PSTemplateVersion restoreVersion(long templateId, int revision) {
    throw new UnsupportedOperationException("Test stub does not restore versions");
  }
}
