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

package com.percussion.filetracker;

import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import java.awt.*;
import javax.swing.*;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;

/** Main Application class with main() method. Main window is constructed and displayed. */
public class RXFileTracker {
  boolean packFrame = false;

  /** Construct the application center the window and then display it. */
  public RXFileTracker() {
    MainFrame frame = new MainFrame();
    // Validate frames that have preset sizes
    // Pack frames that have useful preferred size info, e.g. from their layout
    if (packFrame) frame.pack();
    else frame.validate();
    // Center the window
    Dimension screenSize = Toolkit.getDefaultToolkit().getScreenSize();
    Dimension frameSize = frame.getSize();
    if (frameSize.height > screenSize.height) frameSize.height = screenSize.height;
    if (frameSize.width > screenSize.width) frameSize.width = screenSize.width;
    frame.setLocation(
        (screenSize.width - frameSize.width) / 2, (screenSize.height - frameSize.height) / 2);
    frame.setVisible(true);
  }

  /** Main method. Does not require any arguments currently. */
  public static void main(String[] args) {

    try {
      UIManager.setLookAndFeel(UIManager.getSystemLookAndFeelClassName());
    } catch (Exception e) {
    }
    new RXFileTracker();
  }

  /**
   * Returns DocumentBuilder object for parsing XML documents
   *
   * @return DocumentBuilder object for parsing XML documents. Never <code>null</code>.
   */
  public static DocumentBuilder getDocumentBuilder() {
    try {
      // Legacy snapshots may carry a DOCTYPE, so keep DTD declarations
      // (secureWithDtd) rather than disallow-doctype secure(); external
      // general/parameter entities stay hard-disabled by PSSecureXMLUtils
      // regardless of options, and secure processing is now on (alerts
      // #668/#669, java/xxe).
      DocumentBuilderFactory dbf =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secureWithDtd());

      dbf.setNamespaceAware(true);
      dbf.setValidating(false);
      return dbf.newDocumentBuilder();
    } catch (Exception e) {
      throw new RuntimeException(e.getMessage());
    }
  }
}
