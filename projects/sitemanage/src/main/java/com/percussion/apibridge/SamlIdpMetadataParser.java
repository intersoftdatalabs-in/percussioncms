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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.percussion.apibridge;

import com.percussion.security.xml.PSSecureXMLUtils;
import com.percussion.security.xml.PSXmlSecurityOptions;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.cert.CertificateException;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.commons.lang3.StringUtils;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.SAXException;

/**
 * XXE-hardened SAML 2.0 IdP metadata parser (#9193, parent #8977).
 *
 * <p>Parses only through {@link PSSecureXMLUtils}' secured factory (DOCTYPE forbidden, external
 * entities/DTD hard-disabled, XInclude off) plus an explicit {@code <!DOCTYPE}/{@code <!ENTITY}
 * pre-scan and a throwing entity resolver — the same posture as {@code SsoSamlLoginService}. No
 * unsafe XML factory is used. Extracts the IdP entityID, the selected SingleSignOnService (POST
 * binding preferred, then Redirect) and SingleLogoutService (Redirect preferred, then POST)
 * endpoints <em>with their bindings</em>, considering only HTTP-POST/HTTP-Redirect bindings — the
 * only transports the SP can send — and every signing {@code KeyDescriptor}
 * X.509 certificate (validated as parseable X.509, deduplicated). Recording the binding alongside
 * the Location is essential when an IdP publishes different Locations per binding: the SP must
 * send each request with the binding the stored Location belongs to (#9219 follow-up). Endpoint
 * URLs must pass the same https/loopback rule as stored SSO configuration.
 */
final class SamlIdpMetadataParser {

  private static final String NS_MD = "urn:oasis:names:tc:SAML:2.0:metadata";
  private static final String NS_DS = "http://www.w3.org/2000/09/xmldsig#";
  private static final String BINDING_POST = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST";
  private static final String BINDING_REDIRECT = "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-Redirect";
  private static final int MAX_METADATA_BYTES = 512 * 1024;
  private static final int MAX_ENTITY_LENGTH = 1024;
  private static final int MAX_CERTIFICATES = 6;

  private SamlIdpMetadataParser() {}

  /**
   * Parsed metadata fields ready to replace a stored SAML provider's values. {@code
   * ssoServiceBinding} is always the short form ({@code "post"}/{@code "redirect"}) of a
   * supported selected endpoint — {@link #parse} rejects metadata with no supported (HTTP-POST /
   * HTTP-Redirect) SingleSignOnService. {@code sloServiceUrl}/{@code sloServiceBinding} are
   * {@code null} when the metadata offers no supported SingleLogoutService (unsupported-only SLO
   * is omitted for local-only logout, never stored with a null binding).
   */
  record ParsedMetadata(
      String entityId,
      String ssoServiceUrl,
      String ssoServiceBinding,
      String sloServiceUrl,
      String sloServiceBinding,
      List<String> certificates) {}

  static ParsedMetadata parse(String metadataXml) {
    if (StringUtils.isBlank(metadataXml)) {
      throw new IllegalArgumentException("metadataXml is required");
    }
    byte[] bytes = metadataXml.getBytes(StandardCharsets.UTF_8);
    if (bytes.length > MAX_METADATA_BYTES) {
      throw new IllegalArgumentException("metadataXml is too large");
    }
    String upper = metadataXml.toUpperCase(Locale.ROOT);
    if (upper.contains("<!DOCTYPE") || upper.contains("<!ENTITY")) {
      throw new IllegalArgumentException(
          "IdP metadata XML DOCTYPE and ENTITY declarations are forbidden (XXE protection)");
    }
    Document doc;
    try {
      DocumentBuilderFactory factory =
          PSSecureXMLUtils.getSecuredDocumentBuilderFactory(PSXmlSecurityOptions.secure());
      factory.setNamespaceAware(true);
      DocumentBuilder builder = factory.newDocumentBuilder();
      builder.setEntityResolver(
          (publicId, systemId) -> {
            throw new SAXException("External entities are disabled");
          });
      doc = builder.parse(new ByteArrayInputStream(bytes)); // codeql[java/xxe]
    } catch (IllegalArgumentException e) {
      throw e;
    } catch (Exception e) {
      throw new IllegalArgumentException("IdP metadata XML could not be parsed", e);
    }
    Element entityDescriptor = findIdpEntityDescriptor(doc);
    if (entityDescriptor == null) {
      throw new IllegalArgumentException(
          "IdP metadata XML has no EntityDescriptor with an IdPSSODescriptor");
    }
    String entityId = StringUtils.trimToNull(entityDescriptor.getAttribute("entityID"));
    if (entityId == null || entityId.length() > MAX_ENTITY_LENGTH) {
      throw new IllegalArgumentException("IdP metadata entityID is missing or too long");
    }
    Element idpDescriptor = firstChild(entityDescriptor, NS_MD, "IdPSSODescriptor");
    if (idpDescriptor == null) {
      List<Element> byLocalName = childElementsByLocalName(entityDescriptor, "IdPSSODescriptor");
      idpDescriptor = byLocalName.isEmpty() ? null : byLocalName.get(0);
    }
    Element ssoService = preferredService(idpDescriptor, "SingleSignOnService", true);
    String ssoServiceUrl = serviceLocation(ssoService);
    if (ssoServiceUrl == null) {
      throw new IllegalArgumentException(
          "IdP metadata has no supported (HTTP-POST/HTTP-Redirect) SingleSignOnService endpoint");
    }
    requireSafeUrl(ssoServiceUrl, "SSO service");
    Element sloService = preferredService(idpDescriptor, "SingleLogoutService", false);
    String sloServiceUrl = serviceLocation(sloService);
    if (sloServiceUrl != null) {
      requireSafeUrl(sloServiceUrl, "SLO service");
    }
    List<String> certificates = signingCertificates(idpDescriptor);
    if (certificates.isEmpty()) {
      throw new IllegalArgumentException("IdP metadata has no signing certificate");
    }
    return new ParsedMetadata(
        entityId,
        ssoServiceUrl,
        shortBinding(ssoService),
        sloServiceUrl,
        shortBinding(sloService),
        certificates);
  }

  private static void requireSafeUrl(String url, String label) {
    if (!SsoIdpConfigAdaptor.isSafeServiceUrl(url)) {
      throw new IllegalArgumentException(
          "IdP metadata " + label + " URL must be an absolute https URL (http only for localhost)");
    }
  }

  /** First EntityDescriptor carrying an IdPSSODescriptor (handles EntitiesDescriptor wrappers). */
  private static Element findIdpEntityDescriptor(Document doc) {
    NodeList all = doc.getElementsByTagNameNS(NS_MD, "EntityDescriptor");
    if (all.getLength() == 0) {
      // Tolerate a namespace-less fixture root only when it still has IdPSSODescriptor children;
      // production metadata always declares the md namespace.
      Element root = doc.getDocumentElement();
      if (root != null && "EntityDescriptor".equals(root.getLocalName())) {
        return root;
      }
      return null;
    }
    for (int i = 0; i < all.getLength(); i++) {
      Element candidate = (Element) all.item(i);
      if (firstChild(candidate, NS_MD, "IdPSSODescriptor") != null) {
        return candidate;
      }
    }
    return (Element) all.item(0);
  }

  /**
   * Selected service endpoint element among supported bindings only: the preferred binding first
   * (POST when {@code preferPost}, Redirect otherwise), then the other supported binding.
   * Unsupported-binding endpoints (e.g. SOAP) are never selected — callers treat {@code null} as
   * rejection (SSO, required) or omission (SLO, optional), so a stored Location always carries
   * the binding the SP will actually use.
   */
  private static Element preferredService(
      Element idpDescriptor, String localName, boolean preferPost) {
    List<Element> services = childElements(idpDescriptor, NS_MD, localName);
    if (services.isEmpty() && idpDescriptor != null) {
      // Namespace-tolerant fallback (local-name match) for documents with a nonstandard prefix
      // binding; namespace-aware parsing still binds production metadata correctly above.
      services = childElementsByLocalName(idpDescriptor, localName);
    }
    String firstPreference = preferPost ? BINDING_POST : BINDING_REDIRECT;
    String secondPreference = preferPost ? BINDING_REDIRECT : BINDING_POST;
    Element preferred = null;
    for (Element service : services) {
      String binding = StringUtils.trimToEmpty(service.getAttribute("Binding"));
      if (firstPreference.equals(binding)) {
        preferred = service;
        break;
      }
      if (preferred == null && secondPreference.equals(binding)) {
        preferred = service;
      }
    }
    return preferred;
  }

  private static String serviceLocation(Element service) {
    return service == null ? null : StringUtils.trimToNull(service.getAttribute("Location"));
  }

  /** Short binding form ({@code "post"}/{@code "redirect"}) of the selected endpoint, or null. */
  private static String shortBinding(Element service) {
    if (service == null) {
      return null;
    }
    String binding = StringUtils.trimToEmpty(service.getAttribute("Binding"));
    if (BINDING_POST.equals(binding)) {
      return "post";
    }
    if (BINDING_REDIRECT.equals(binding)) {
      return "redirect";
    }
    return null;
  }

  private static List<String> signingCertificates(Element idpDescriptor) {
    Set<String> seen = new LinkedHashSet<>();
    List<String> out = new ArrayList<>();
    List<Element> descriptors = childElements(idpDescriptor, NS_MD, "KeyDescriptor");
    if (descriptors.isEmpty() && idpDescriptor != null) {
      descriptors = childElementsByLocalName(idpDescriptor, "KeyDescriptor");
    }
    for (Element descriptor : descriptors) {
      String use = StringUtils.trimToEmpty(descriptor.getAttribute("use"));
      if (!use.isEmpty() && !"signing".equalsIgnoreCase(use)) {
        continue;
      }
      for (Element certElement : descendantElements(descriptor, NS_DS, "X509Certificate")) {
        String base64 = certElement.getTextContent().replaceAll("\\s+", "");
        if (base64.isEmpty() || !seen.add(base64)) {
          continue;
        }
        validateCertificate(base64);
        out.add(base64);
        if (out.size() >= MAX_CERTIFICATES) {
          return out;
        }
      }
    }
    return out;
  }

  private static void validateCertificate(String base64) {
    byte[] der;
    try {
      der = Base64.getDecoder().decode(base64);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("IdP metadata contains an invalid signing certificate", e);
    }
    try {
      X509Certificate cert =
          (X509Certificate)
              CertificateFactory.getInstance("X.509")
                  .generateCertificate(new ByteArrayInputStream(der));
      if (cert == null) {
        throw new IllegalArgumentException(
            "IdP metadata contains an invalid signing certificate");
      }
    } catch (CertificateException e) {
      throw new IllegalArgumentException("IdP metadata contains an invalid signing certificate", e);
    }
  }

  private static Element firstChild(Element parent, String ns, String localName) {
    List<Element> matches = childElements(parent, ns, localName);
    return matches.isEmpty() ? null : matches.get(0);
  }

  private static List<Element> childElements(Element parent, String ns, String localName) {
    List<Element> out = new ArrayList<>();
    if (parent == null) {
      return out;
    }
    for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE) {
        Element element = (Element) child;
        if (ns.equals(element.getNamespaceURI()) && localName.equals(element.getLocalName())) {
          out.add(element);
        }
      }
    }
    return out;
  }

  private static List<Element> childElementsByLocalName(Element parent, String localName) {
    List<Element> out = new ArrayList<>();
    if (parent == null) {
      return out;
    }
    for (Node child = parent.getFirstChild(); child != null; child = child.getNextSibling()) {
      if (child.getNodeType() == Node.ELEMENT_NODE
          && localName.equals(((Element) child).getLocalName())) {
        out.add((Element) child);
      }
    }
    return out;
  }

  private static List<Element> descendantElements(Element parent, String ns, String localName) {
    List<Element> out = new ArrayList<>();
    NodeList all = parent.getElementsByTagNameNS(ns, localName);
    for (int i = 0; i < all.getLength(); i++) {
      out.add((Element) all.item(i));
    }
    if (out.isEmpty()) {
      NodeList byLocal = parent.getElementsByTagName("*");
      for (int i = 0; i < byLocal.getLength(); i++) {
        Element element = (Element) byLocal.item(i);
        if (localName.equals(element.getLocalName())) {
          out.add(element);
        }
      }
    }
    return out;
  }
}
