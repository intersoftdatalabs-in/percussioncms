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

package com.percussion.services.auth.sso;

import java.io.StringReader;
import java.io.StringWriter;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import javax.xml.crypto.dsig.CanonicalizationMethod;
import javax.xml.crypto.dsig.DigestMethod;
import javax.xml.crypto.dsig.Reference;
import javax.xml.crypto.dsig.SignatureMethod;
import javax.xml.crypto.dsig.SignedInfo;
import javax.xml.crypto.dsig.Transform;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMSignContext;
import javax.xml.crypto.dsig.spec.C14NMethodParameterSpec;
import javax.xml.crypto.dsig.spec.TransformParameterSpec;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.Transformer;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.operator.ContentSigner;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/**
 * Test-only SAML 2.0 Response/Assertion builder and X.509 signing key fixture (#8980). Generates
 * fresh self-signed keys per test; never used in production.
 */
public final class SsoSamlTestSupport {

  public static final String NS_SAML_PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol";
  public static final String NS_SAML_ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion";

  private SsoSamlTestSupport() {}

  /** Self-signed RSA signing key + certificate pair. */
  public static final class KeyMaterial {
    public final PrivateKey privateKey;
    public final X509Certificate certificate;

    KeyMaterial(PrivateKey privateKey, X509Certificate certificate) {
      this.privateKey = privateKey;
      this.certificate = certificate;
    }

    public String certificateBase64() {
      try {
        return Base64.getEncoder().encodeToString(certificate.getEncoded());
      } catch (java.security.cert.CertificateEncodingException e) {
        throw new IllegalStateException("Test certificate encoding failed", e);
      }
    }

    public String certificatePem() {
      return "-----BEGIN CERTIFICATE-----\n"
          + certificateBase64()
          + "\n-----END CERTIFICATE-----";
    }

    public String privateKeyPkcs8Base64() {
      return Base64.getEncoder().encodeToString(privateKey.getEncoded());
    }

    public String privateKeyPkcs8Pem() {
      String dashes = "-----";
      return dashes
          + "BEGIN PRIVATE KEY"
          + dashes
          + "\n"
          + privateKeyPkcs8Base64()
          + "\n"
          + dashes
          + "END PRIVATE KEY"
          + dashes;
    }
  }

  public static KeyMaterial newKeyMaterial() throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
    generator.initialize(2048);
    KeyPair pair = generator.generateKeyPair();
    X500Name name = new X500Name("CN=Percussion SAML Test IdP");
    BigInteger serial = new BigInteger(64, new SecureRandom()).abs().add(BigInteger.ONE);
    Date notBefore = new Date(System.currentTimeMillis() - 3_600_000L);
    Date notAfter = new Date(System.currentTimeMillis() + 86_400_000L);
    JcaX509v3CertificateBuilder builder =
        new JcaX509v3CertificateBuilder(
            name, serial, notBefore, notAfter, name, pair.getPublic());
    ContentSigner signer = new JcaContentSignerBuilder("SHA256withRSA").build(pair.getPrivate());
    X509Certificate cert = new JcaX509CertificateConverter().getCertificate(builder.build(signer));
    return new KeyMaterial(pair.getPrivate(), cert);
  }

  /** Mutable SAML Response fixture specification. */
  public static final class ResponseSpec {
    private static final AtomicLong IDS = new AtomicLong();

    public String responseId = "_resp" + IDS.incrementAndGet();
    public String assertionId = "_assert" + IDS.incrementAndGet();
    public String issuer = "https://idp.example.com/saml";
    public String destination;
    public String audience;
    public String recipient;
    public String inResponseTo;
    public String responseInResponseTo;
    public String issueInstant = Instant.now().toString();
    public String conditionsNotBefore = Instant.now().minusSeconds(60).toString();
    public String conditionsNotOnOrAfter = Instant.now().plusSeconds(300).toString();
    public String confirmationNotBefore;
    public String confirmationNotOnOrAfter = Instant.now().plusSeconds(300).toString();
    public String status = "urn:oasis:names:tc:SAML:2.0:status:Success";
    public String nameId = "alice";
    public Map<String, List<String>> attributes = new LinkedHashMap<>();
    public List<List<String>> audienceRestrictionGroups = new ArrayList<>();
    public List<ConfirmationSpec> confirmations = new ArrayList<>();

    public ResponseSpec attribute(String name, String... values) {
      attributes.computeIfAbsent(name, k -> new ArrayList<>()).addAll(List.of(values));
      return this;
    }

    public ResponseSpec addBearerConfirmation(
        String recipient, String inResponseTo, String notOnOrAfter) {
      confirmations.add(
          new ConfirmationSpec(
              "urn:oasis:names:tc:SAML:2.0:cm:bearer",
              recipient,
              inResponseTo,
              null,
              notOnOrAfter));
      return this;
    }
  }

  /** One SubjectConfirmation alternative in the fixture. */
  public static final class ConfirmationSpec {
    public final String method;
    public final String recipient;
    public final String inResponseTo;
    public final String notBefore;
    public final String notOnOrAfter;

    public ConfirmationSpec(
        String method,
        String recipient,
        String inResponseTo,
        String notBefore,
        String notOnOrAfter) {
      this.method = method;
      this.recipient = recipient;
      this.inResponseTo = inResponseTo;
      this.notBefore = notBefore;
      this.notOnOrAfter = notOnOrAfter;
    }
  }

  /** Signed/unsigned response XML plus its Base64 SAMLResponse form. */
  public static final class SignedResponse {
    public final String xml;
    public final String base64;

    public SignedResponse(String xml) {
      this.xml = xml;
      this.base64 = Base64.getEncoder().encodeToString(xml.getBytes(StandardCharsets.UTF_8));
    }
  }

  public static SignedResponse responseFromXml(String xml) {
    return new SignedResponse(xml);
  }

  public static SignedResponse signAssertion(ResponseSpec spec, KeyMaterial key)
      throws Exception {
    Document doc = buildResponseDocument(spec);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);

    XMLSignatureFactory sigFactory = XMLSignatureFactory.getInstance("DOM");
    Reference reference =
        sigFactory.newReference(
            "#" + spec.assertionId,
            sigFactory.newDigestMethod(DigestMethod.SHA256, null),
            List.of(
                sigFactory.newTransform(Transform.ENVELOPED, (TransformParameterSpec) null)),
            null,
            null);
    SignedInfo signedInfo =
        sigFactory.newSignedInfo(
            sigFactory.newCanonicalizationMethod(
                CanonicalizationMethod.EXCLUSIVE, (C14NMethodParameterSpec) null),
            sigFactory.newSignatureMethod(SignatureMethod.RSA_SHA256, null),
            List.of(reference));
    XMLSignature signature = sigFactory.newXMLSignature(signedInfo, null);
    DOMSignContext signContext = new DOMSignContext(key.privateKey, assertion);
    signContext.setDefaultNamespacePrefix("ds");
    signContext.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    signContext.setIdAttributeNS(assertion, null, "ID");
    signature.sign(signContext);
    return new SignedResponse(serialize(doc));
  }

  /**
   * Sign the Assertion with {@code assertionKey} and the enclosing Response with a different
   * {@code responseKey} (#9219 rollover): the mixed-key shape an IdP produces while staged and
   * active signing keys overlap.
   */
  public static SignedResponse signAssertionAndResponse(
      ResponseSpec spec, KeyMaterial assertionKey, KeyMaterial responseKey) throws Exception {
    Document doc = buildResponseDocument(spec);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);
    signElement(doc, assertion, "#" + spec.assertionId, assertionKey);
    Element response = doc.getDocumentElement();
    signElement(doc, response, "", responseKey);
    return new SignedResponse(serialize(doc));
  }

  private static void signElement(
      Document doc, Element element, String referenceUri, KeyMaterial key) throws Exception {
    XMLSignatureFactory sigFactory = XMLSignatureFactory.getInstance("DOM");
    Reference reference =
        sigFactory.newReference(
            referenceUri,
            sigFactory.newDigestMethod(DigestMethod.SHA256, null),
            List.of(sigFactory.newTransform(Transform.ENVELOPED, (TransformParameterSpec) null)),
            null,
            null);
    SignedInfo signedInfo =
        sigFactory.newSignedInfo(
            sigFactory.newCanonicalizationMethod(
                CanonicalizationMethod.EXCLUSIVE, (C14NMethodParameterSpec) null),
            sigFactory.newSignatureMethod(SignatureMethod.RSA_SHA256, null),
            List.of(reference));
    XMLSignature signature = sigFactory.newXMLSignature(signedInfo, null);
    DOMSignContext signContext = new DOMSignContext(key.privateKey, element);
    signContext.setDefaultNamespacePrefix("ds");
    signContext.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    signContext.setIdAttributeNS(element, null, "ID");
    signature.sign(signContext);
  }

  public static SignedResponse unsignedResponse(ResponseSpec spec) throws Exception {
    return new SignedResponse(serialize(buildResponseDocument(spec)));
  }

  public static String serialize(Document doc) throws Exception {
    TransformerFactory transformerFactory = TransformerFactory.newInstance();
    Transformer transformer = transformerFactory.newTransformer();
    transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "no");
    transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
    StringWriter writer = new StringWriter();
    transformer.transform(new DOMSource(doc), new StreamResult(writer));
    return writer.toString();
  }

  private static Document buildResponseDocument(ResponseSpec spec) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    Document doc = factory.newDocumentBuilder().newDocument();
    Element response = doc.createElementNS(NS_SAML_PROTOCOL, "samlp:Response");
    response.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:saml", NS_SAML_ASSERTION);
    response.setAttributeNS("http://www.w3.org/2000/xmlns/", "xmlns:samlp", NS_SAML_PROTOCOL);
    response.setAttribute("ID", spec.responseId);
    response.setAttribute("Version", "2.0");
    response.setAttribute("IssueInstant", spec.issueInstant);
    response.setAttribute("Destination", spec.destination);
    if (spec.responseInResponseTo != null) {
      response.setAttribute("InResponseTo", spec.responseInResponseTo);
    }
    doc.appendChild(response);

    Element responseIssuer = doc.createElementNS(NS_SAML_ASSERTION, "saml:Issuer");
    responseIssuer.setTextContent(spec.issuer);
    response.appendChild(responseIssuer);

    Element status = doc.createElementNS(NS_SAML_PROTOCOL, "samlp:Status");
    Element statusCode = doc.createElementNS(NS_SAML_PROTOCOL, "samlp:StatusCode");
    statusCode.setAttribute("Value", spec.status);
    status.appendChild(statusCode);
    response.appendChild(status);

    Element assertion = doc.createElementNS(NS_SAML_ASSERTION, "saml:Assertion");
    assertion.setAttribute("ID", spec.assertionId);
    assertion.setAttribute("Version", "2.0");
    assertion.setAttribute("IssueInstant", spec.issueInstant);
    response.appendChild(assertion);

    Element issuer = doc.createElementNS(NS_SAML_ASSERTION, "saml:Issuer");
    issuer.setTextContent(spec.issuer);
    assertion.appendChild(issuer);

    Element subject = doc.createElementNS(NS_SAML_ASSERTION, "saml:Subject");
    Element nameId = doc.createElementNS(NS_SAML_ASSERTION, "saml:NameID");
    nameId.setTextContent(spec.nameId);
    subject.appendChild(nameId);
    if (spec.confirmations.isEmpty()) {
      appendConfirmation(
          doc,
          subject,
          "urn:oasis:names:tc:SAML:2.0:cm:bearer",
          spec.recipient,
          spec.inResponseTo,
          spec.confirmationNotBefore,
          spec.confirmationNotOnOrAfter);
    } else {
      for (ConfirmationSpec confirmation : spec.confirmations) {
        appendConfirmation(
            doc,
            subject,
            confirmation.method,
            confirmation.recipient,
            confirmation.inResponseTo,
            confirmation.notBefore,
            confirmation.notOnOrAfter);
      }
    }
    assertion.appendChild(subject);

    Element conditions = doc.createElementNS(NS_SAML_ASSERTION, "saml:Conditions");
    if (spec.conditionsNotBefore != null) {
      conditions.setAttribute("NotBefore", spec.conditionsNotBefore);
    }
    if (spec.conditionsNotOnOrAfter != null) {
      conditions.setAttribute("NotOnOrAfter", spec.conditionsNotOnOrAfter);
    }
    if (spec.audienceRestrictionGroups.isEmpty()) {
      appendAudienceRestriction(doc, conditions, List.of(spec.audience));
    } else {
      for (List<String> group : spec.audienceRestrictionGroups) {
        appendAudienceRestriction(doc, conditions, group);
      }
    }
    assertion.appendChild(conditions);

    if (!spec.attributes.isEmpty()) {
      Element statement = doc.createElementNS(NS_SAML_ASSERTION, "saml:AttributeStatement");
      for (Map.Entry<String, List<String>> entry : spec.attributes.entrySet()) {
        Element attribute = doc.createElementNS(NS_SAML_ASSERTION, "saml:Attribute");
        attribute.setAttribute("Name", entry.getKey());
        for (String value : entry.getValue()) {
          Element attrValue = doc.createElementNS(NS_SAML_ASSERTION, "saml:AttributeValue");
          attrValue.setTextContent(value);
          attribute.appendChild(attrValue);
        }
        statement.appendChild(attribute);
      }
      assertion.appendChild(statement);
    }
    return doc;
  }

  private static void appendConfirmation(
      Document doc,
      Element subject,
      String method,
      String recipient,
      String inResponseTo,
      String notBefore,
      String notOnOrAfter) {
    Element confirmation = doc.createElementNS(NS_SAML_ASSERTION, "saml:SubjectConfirmation");
    confirmation.setAttribute("Method", method);
    Element confirmationData =
        doc.createElementNS(NS_SAML_ASSERTION, "saml:SubjectConfirmationData");
    if (recipient != null) {
      confirmationData.setAttribute("Recipient", recipient);
    }
    if (inResponseTo != null) {
      confirmationData.setAttribute("InResponseTo", inResponseTo);
    }
    if (notOnOrAfter != null) {
      confirmationData.setAttribute("NotOnOrAfter", notOnOrAfter);
    }
    if (notBefore != null) {
      confirmationData.setAttribute("NotBefore", notBefore);
    }
    confirmation.appendChild(confirmationData);
    subject.appendChild(confirmation);
  }

  private static void appendAudienceRestriction(
      Document doc, Element conditions, List<String> audiences) {
    Element audienceRestriction =
        doc.createElementNS(NS_SAML_ASSERTION, "saml:AudienceRestriction");
    for (String value : audiences) {
      Element audience = doc.createElementNS(NS_SAML_ASSERTION, "saml:Audience");
      audience.setTextContent(value);
      audienceRestriction.appendChild(audience);
    }
    conditions.appendChild(audienceRestriction);
  }

  /** Re-serialize a modified XML string to Base64 SAMLResponse. */
  public static String base64(String xml) {
    return Base64.getEncoder().encodeToString(xml.getBytes(StandardCharsets.UTF_8));
  }

  /** Parse helper for tests that need to inspect generated metadata/AuthnRequest XML safely. */
  public static Document parseXml(String xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    return factory.newDocumentBuilder().parse(new org.xml.sax.InputSource(new StringReader(xml)));
  }
}
