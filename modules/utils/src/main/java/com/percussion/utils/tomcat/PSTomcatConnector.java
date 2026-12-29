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

package com.percussion.utils.tomcat;

import com.percussion.util.FunctionalUtils;
import com.percussion.utils.container.IPSConnector;
import com.percussion.utils.container.PSAbstractConnector;
import com.percussion.utils.container.XMLEnabled;
import com.percussion.utils.xml.PSInvalidXmlException;
import com.percussion.xml.PSXmlDocumentBuilder;
import java.io.IOException;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.function.Consumer;
import java.util.stream.Collectors;
import org.apache.commons.lang3.StringUtils;
import org.apache.commons.lang3.math.NumberUtils;
import org.w3c.dom.Attr;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NamedNodeMap;
import org.xml.sax.SAXException;

/**
 * Provides an object representation and implements XML serialization for a Tomcat Connector
 * element. See http://jakarta.apache.org/tomcat/tomcat-4.1- doc/config/coyote.html for details and
 * the XML format.
 *
 * <p>This class is {@code final} so constructors may safely call instance methods without a
 * subclass observing a partially constructed instance ({@code this-escape} under {@code -Xlint}).
 */
public final class PSTomcatConnector extends PSAbstractConnector implements XMLEnabled {

  /** Xml node name of the Connector element. */
  public static final String CONNECTOR_NODE_NAME = "Connector";

  /**
   * Creates a connector with explicit scheme, port and properties.
   *
   * @param connectorFileContext base directory for relative connector files, never <code>null
   *     </code>
   * @param scheme the scheme, never <code>null</code>
   * @param port the port
   * @param props additional properties, may be <code>null</code>
   */
  public PSTomcatConnector(
      Path connectorFileContext, String scheme, int port, Map<String, String> props) {
    super(connectorFileContext);

    if (props != null) this.properties.putAll(props);

    setScheme(scheme);
    setPort(port);

    this.properties.put(PORT_ATTR, Integer.toString(port));
    this.properties.put(SCHEME_ATTR, scheme);

    updateFields();
  }

  /**
   * Creates a connector by copying another connector.
   *
   * @param connectorFileContext base directory for relative connector files, never <code>null
   *     </code>
   * @param copyFrom the connector to copy from, never <code>null</code>
   * @param props additional properties, may be <code>null</code>
   */
  public PSTomcatConnector(
      Path connectorFileContext, IPSConnector copyFrom, Map<String, String> props) {
    super(connectorFileContext);
    if (props != null) this.properties.putAll(props);
    copyFrom(copyFrom);
  }

  /**
   * Creates a connector from an XML source element.
   *
   * @param connectorFileContext base directory for relative connector files, never <code>null
   *     </code>
   * @param source the source element, never <code>null</code>
   * @param props additional properties, may be <code>null</code>
   */
  public PSTomcatConnector(Path connectorFileContext, Element source, Map<String, String> props) {
    super(connectorFileContext);
    if (props != null) this.properties.putAll(props);
    try {
      fromXml(source);
    } catch (SAXException | IOException | PSInvalidXmlException e) {
      throw new RuntimeException(e);
    }
  }

  @Override
  public void setScheme(String scheme) {
    super.setScheme(scheme);
  }

  @Override
  public String getScheme() {
    return super.getScheme();
  }

  Optional<String> updateProp(String propname) {
    return processPropertyReference(properties.get(propname));
  }

  @Override
  protected void updateFields() {

    updateProp(SCHEME_ATTR).ifPresent(this::setScheme);

    updateProp(PORT_ATTR).map(NumberUtils::toInt).ifPresent(this::setPort);

    updateProp(ADDRESS_ATTR).ifPresent(this::setHostAddress);

    updateProp(CIPHERS_ATTR)
        .map(FunctionalUtils::commaStringToStream)
        .map(e -> e.collect(Collectors.toSet()))
        .ifPresent(this::setCiphers);

    updateProp(PROTOCOL_ATTR).ifPresent(this::setProtocol);

    updateProp(SSL_PROTOCOLS)
        .map(FunctionalUtils::commaStringToStream)
        .map(e -> e.collect(Collectors.toSet()))
        .ifPresent(this::setSslProtocols);

    updateProp(KEYSTORE_FILE_ATTR).map(getAbsolutePath()).ifPresent(this::setKeystoreFile);

    updateProp(KEYSTORE_PASS_ATTR).ifPresent(this::setKeystorePass);

    updateProp(TRUSTSTORE_FILE_ATTR).map(getAbsolutePath()).ifPresent(this::setTruststoreFile);

    updateProp(TRUSTSTORE_PASS_ATTR).ifPresent(this::setTruststorePass);
  }

  /**
   * Serialize this connector to its XML representation. See {@link #PSTomcatConnector(Path,
   * Element, Map)} more information.
   *
   * @return The resulting connector element, never <code>null</code>.
   */
  @Override
  public Document toXml() throws IOException, SAXException, PSInvalidXmlException {
    // Serialize this instance's field-updated properties. (Previously this
    // serialized a static map holding only the bind address, silently losing
    // port/protocol/scheme/all other attributes — #9305.)
    return toXml(getProperties());
  }

  private Consumer<String> setProp(String key) {
    return s -> properties.put(key, s);
  }

  @Override
  protected void updateProperties() {

    Optional.ofNullable(this.getPort())
        .filter(FunctionalUtils.IS_POSITIVE_NUMBER_OR_NOT_NULL)
        .map(Object::toString)
        .ifPresent(setProp(PORT_ATTR));

    Optional.ofNullable(this.getHostAddress()).ifPresent(setProp(ADDRESS_ATTR));

    Optional.ofNullable(this.getScheme()).ifPresent(setProp(SCHEME_ATTR));

    Optional.ofNullable(this.getKeystoreFile())
        .map(getRelativePathString())
        .ifPresent(setProp(KEYSTORE_FILE_ATTR));

    Optional.ofNullable(this.getKeystorePass()).ifPresent(setProp(KEYSTORE_PASS_ATTR));

    Optional.ofNullable(this.getTruststoreFile())
        .map(getRelativePathString())
        .ifPresent(setProp(TRUSTSTORE_FILE_ATTR));

    Optional.ofNullable(this.getTruststorePass()).ifPresent(setProp(TRUSTSTORE_PASS_ATTR));

    Optional.ofNullable(this.getProtocol()).ifPresent(setProp(PROTOCOL_ATTR));

    Optional.ofNullable(this.getSslProtocols())
        .map(this::toCommaString)
        .ifPresent(setProp(SSL_PROTOCOLS));

    Optional.ofNullable(this.getCiphers())
        .map(this::toCommaString)
        .ifPresent(setProp(CIPHERS_ATTR));
  }

  /**
   * Gets all attributes from the supplied element as a set of properties.
   *
   * @param source The source element, assumed not <code>null</code>.
   * @param properties
   * @return The properties, never <code>null</code>, may be empty. Each property has the attribute
   *     name as the key and the attribute value as the value.
   */
  private Map<String, String> loadAttributeMap(Element source) {
    Map<String, String> attributeMap = new LinkedHashMap<>();
    if (source == null) throw new IllegalArgumentException("source may not be null");

    NamedNodeMap attrMap = source.getAttributes();

    for (int i = 0; i < attrMap.getLength(); i++) {
      Attr attr = (Attr) attrMap.item(i);

      attributeMap.put(attr.getName(), attr.getValue());
    }
    return attributeMap;
  }

  /** Constant for the port attribute name. */
  public static final String PORT_ATTR = "port";

  /** Connector attribute name "protocol". */
  public static final String PROTOCOL_ATTR = "protocol";
  /** Connector attribute name "protocol". */
  public static final String CONNECTION_TIMEOUT_ATTR = "protocol";
  /** Connector attribute name "redirectPort". */
  public static final String REDIRECT_PORT_ATTR = "redirectPort";
  /** Connector attribute name "URIEncoding". */
  public static final String URI_ENCODING_ATTR = "URIEncoding";
  /** Connector attribute name "xpoweredBy". */
  public static final String X_POWERED_BY_ATTR = "xpoweredBy";
  /** Connector attribute name "compression". */
  public static final String COMPRESSION_ATTR = "compression";
  /** Connector attribute name "compressableMimeType". */
  public static final String COMPRESSABLE_MIME_TYPE_ATTR = "compressableMimeType";
  /** Connector attribute name "compressionMinSize". */
  public static final String COMPRESSION_MIN_SIZE_ATTR = "compressionMinSize";
  /** Connector attribute name "SSLEnabled". */
  public static final String SSL_ENABLED_ATTR = "SSLEnabled";
  /** Connector attribute name "maxThreads". */
  public static final String MAX_THREADS_ATTR = "maxThreads";
  /** Connector attribute name "secure". */
  public static final String SECURE_ATTR = "secure";
  /** Connector attribute name "clientAuth". */
  public static final String CLIENT_AUTH_ATTR = "clientAuth";
  /** Connector attribute name "keystoreFile". */
  protected static final String KEYSTORE_FILE_ATTR = "keystoreFile";
  /** Connector attribute name "keystorePass". */
  protected static final String KEYSTORE_PASS_ATTR = "keystorePass";
  /** Connector attribute name "truststoreFile". */
  protected static final String TRUSTSTORE_FILE_ATTR = "truststoreFile";
  /** Connector attribute name "truststorePass". */
  protected static final String TRUSTSTORE_PASS_ATTR = "truststorePass";
  /** Connector attribute name "ciphers". */
  protected static final String CIPHERS_ATTR = "ciphers";
  /** Connector attribute name "address". */
  protected static final String ADDRESS_ATTR = "address";
  /** Connector attribute name "scheme". */
  protected static final String SCHEME_ATTR = "scheme";
  /** Connector attribute name "sslProtocols". */
  protected static final String SSL_PROTOCOLS = "sslProtocols";
  private static final String OLD_SSP_PROTOCOL_ATTR = "sslProtocol";
  /** Connector attribute name "xpoweredBy". */
  protected static final String X_POWERED_BY = "xpoweredBy";
  /** Connector attribute name "sslEnabledProtocols". */
  protected static final String SSL_ENABLED_PROTOCOLS = "sslEnabledProtocols";

  static final HashSet<String> DELETE_ATTRIBUTES =
      new HashSet<String>() {
        {
          add(X_POWERED_BY);
          add(OLD_SSP_PROTOCOL_ATTR);
        }
      };
  static final Map<String, String> DEFAULT_HTTP_ATTRIBUTES =
      new HashMap<String, String>() {
        {
          put(PORT_ATTR, "9980");
          put(SCHEME_ATTR, SCHEME_HTTP);
          put(PROTOCOL_ATTR, "HTTP/1.1");
          put(CONNECTION_TIMEOUT_ATTR, "20000");
          put(REDIRECT_PORT_ATTR, "8443");
          put(URI_ENCODING_ATTR, "UTF-8");
          put(X_POWERED_BY_ATTR, "false");
          put(ADDRESS_ATTR, "0.0.0.0");
          put(COMPRESSION_ATTR, "false");
          put(
              COMPRESSABLE_MIME_TYPE_ATTR,
              "text/html,text/xml,text/plain,text/css,text/javascript,application/javascript,application/json,application/xml");
          put(COMPRESSION_MIN_SIZE_ATTR, "256");
        }
      };

  static final Map<String, String> DEFAULT_HTTPS_ATTRIBUTES =
      new HashMap<String, String>() {
        {
          putAll(DEFAULT_HTTP_ATTRIBUTES);
          put(SCHEME_ATTR, SCHEME_HTTPS);
          put(SECURE_ATTR, "true");
          put(KEYSTORE_FILE_ATTR, "conf/.keystore");
          put(CLIENT_AUTH_ATTR, "false");
          put(OLD_SSP_PROTOCOL_ATTR, "TLS");
          put(SSL_ENABLED_PROTOCOLS, "TLSv1.2");
          put(
              CIPHERS_ATTR,
              "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,TLS_ECDHE_ECDSA_WITH_AES_256_GCM_SHA384,TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384,TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256,TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,TLS_RSA_WITH_AES_128_GCM_SHA256,TLS_RSA_WITH_AES_256_GCM_SHA384");
        }
      };

  /**
   * If the supplied element is a connector element that specifies the HTTP protocol.
   *
   * @param connEl The element to check, may not be <code>null</code>.
   * @return <code>true</code> if it is, <code>false</code> if no.
   */
  public static boolean isHttpConnector(Element connEl) {
    if (connEl == null) throw new IllegalArgumentException("connEl may not be null");

    boolean isHttpConn = false;

    if (connEl.getNodeName().equals(CONNECTOR_NODE_NAME)) {
      String protocol = connEl.getAttribute(PROTOCOL_ATTR);
      isHttpConn =
          (StringUtils.isBlank(protocol) || protocol.toLowerCase().startsWith(SCHEME_HTTP));
    }

    return isHttpConn;
  }

  @Override
  public Map<String, String> getProperties() {
    updateProperties();
    return super.getProperties();
  }

  /**
   * Serialize this connector to XML, merging the supplied properties over this instance's
   * field-updated properties.
   *
   * <p>The supplied map acts as caller overrides/additions on top of {@link #getProperties()}
   * (which first syncs fields back into the property map via {@link #updateProperties()}); it
   * never replaces the instance state. Passing <code>null</code> (allowed by {@link
   * com.percussion.utils.container.XMLEnabled}) serializes the instance properties only. This
   * mirrors {@link #fromXml(Element, Map)}, where the map overlays the loaded attributes.
   *
   * @param properties caller attributes to merge over the instance properties, may be
   *     <code>null</code>
   * @return The resulting connector element, never <code>null</code>.
   */
  @Override
  public Document toXml(Map<String, String> properties)
      throws IOException, SAXException, PSInvalidXmlException {
    // create a new one
    Document doc = PSXmlDocumentBuilder.createXmlDocument();
    if (doc == null) throw new IllegalArgumentException("doc may not be null");

    Map<String, String> attributes = new LinkedHashMap<>(getProperties());
    if (properties != null) attributes.putAll(properties);

    Element root = doc.createElement(CONNECTOR_NODE_NAME);

    // set all attributes
    for (Map.Entry<String, String> entry : attributes.entrySet()) {
      root.setAttribute(entry.getKey(), entry.getValue());
    }

    DELETE_ATTRIBUTES.stream().forEach(root::removeAttribute);
    doc.appendChild(root);
    return doc;
  }

  @Override
  public void fromXml(Element el) throws SAXException, IOException, PSInvalidXmlException {

    fromXml(el, null);
  }

  @Override
  public void fromXml(Element source, Map<String, String> properties)
      throws IOException, SAXException, PSInvalidXmlException {

    if (source == null) throw new IllegalArgumentException("source may not be null");

    if (!source.getNodeName().equals(CONNECTOR_NODE_NAME))
      throw new IllegalArgumentException("source must be a Connector element");

    this.properties = loadAttributeMap(source);

    if (properties != null) {
      this.properties.putAll(properties);
    }

    updateFields();
  }
}
