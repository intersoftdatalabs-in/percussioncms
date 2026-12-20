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
package com.percussion.webui.util;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Locale;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.Test;

/**
 * Guards the cm context deployment-descriptor JSF/MyFaces/Trinidad cleanup (#8686).
 *
 * <p>The JSF Admin/Publishing layers are retired, so {@code cm/WEB-INF/web.xml} must parse as
 * well-formed XML and must not carry dead commented-out JSF, MyFaces or Trinidad bootstrap
 * configuration.</p>
 */
public class CmWebXmlJsfCleanupTest {

  @Test
  public void cmWebXmlHasNoDeadJsfBootstrapConfig() throws Exception {
    Path webXml =
        Paths.get(
            System.getProperty("user.dir"),
            "src",
            "main",
            "webapp",
            "cm",
            "WEB-INF",
            "web.xml");
    assertTrue("cm/WEB-INF/web.xml not found at " + webXml, Files.isRegularFile(webXml));

    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.newDocumentBuilder().parse(webXml.toFile());

    String xml = Files.readString(webXml, StandardCharsets.UTF_8).toLowerCase(Locale.ROOT);
    for (String needle :
        new String[] {
          "myfaces",
          "trinidad",
          "jakarta.faces",
          "javax.faces",
          "faces servlet",
          "extensionsfilter",
          "startupservletcontextlistener"
        }) {
      assertFalse(
          "cm/WEB-INF/web.xml must not retain dead JSF/MyFaces/Trinidad config: " + needle,
          xml.contains(needle));
    }
  }
}
