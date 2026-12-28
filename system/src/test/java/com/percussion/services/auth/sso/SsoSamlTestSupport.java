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
import javax.crypto.Cipher;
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
    /** NameID {@code Format} attribute (#9354); {@code null} omits the attribute. */
    public String nameIdFormat;
    public Map<String, List<String>> attributes = new LinkedHashMap<>();
    public List<List<String>> audienceRestrictionGroups = new ArrayList<>();
    public List<ConfirmationSpec> confirmations = new ArrayList<>();
    /** AuthnContextClassRef values for the AuthnStatement (#9317); empty emits no statement. */
    public List<String> authnContextClassRefs = new ArrayList<>();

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

  private static final String NS_XENC = "http://www.w3.org/2001/04/xmlenc#";
  private static final String NS_XENC11 = "http://www.w3.org/2009/xmlenc11#";
  private static final String NS_XMLDSIG = "http://www.w3.org/2000/09/xmldsig#";

  /** AES-256-GCM data encryption with RSA-OAEP (XML Enc 1.1, SHA-256) key transport (#9272). */
  public static SignedResponse encryptAssertion(SignedResponse signed, KeyMaterial spEncryptionKey)
      throws Exception {
    return encryptAssertion(
        signed, spEncryptionKey, NS_XENC11 + "aes256-gcm", NS_XENC11 + "rsa-oaep");
  }

  /**
   * Encrypt the (already signed) assertion inside {@code signed} to the SP encryption keypair,
   * replacing it with an {@code EncryptedAssertion}. Data/key algorithm URIs are parameters so
   * tests can exercise the CBC + legacy {@code rsa-oaep-mgf1p} shape as well as rejection cases
   * (by rewriting the URIs afterwards).
   */
  public static SignedResponse encryptAssertion(
      SignedResponse signed,
      KeyMaterial spEncryptionKey,
      String dataAlgorithm,
      String keyTransportAlgorithm)
      throws Exception {
    Document doc = parseXml(signed.xml);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);
    Element encrypted =
        buildEncryptedAssertion(doc, assertion, spEncryptionKey, dataAlgorithm, keyTransportAlgorithm);
    assertion.getParentNode().replaceChild(encrypted, assertion);
    return new SignedResponse(serialize(doc));
  }

  /**
   * Variant with the {@code EncryptedKey} as a sibling of {@code EncryptedData} inside {@code
   * EncryptedAssertion} (SAML {@code EncryptedElementType} placement, Codex P2 #9272), instead
   * of inside {@code EncryptedData/ds:KeyInfo}.
   */
  public static SignedResponse encryptAssertionSiblingKey(
      SignedResponse signed, KeyMaterial spEncryptionKey) throws Exception {
    Document doc = parseXml(signed.xml);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);
    Element encrypted =
        buildEncryptedAssertion(
            doc,
            assertion,
            spEncryptionKey,
            NS_XENC11 + "aes256-gcm",
            NS_XENC11 + "rsa-oaep",
            true);
    assertion.getParentNode().replaceChild(encrypted, assertion);
    return new SignedResponse(serialize(doc));
  }

  /**
   * AES-CBC with the legacy {@code rsa-oaep-mgf1p} key-transport URI but explicit SHA-256
   * DigestMethod and MGF elements (#9376): the shape some legacy IdPs emit. The literal
   * omitted-parameter form resolves to SHA-1/MGF1-SHA1 defaults and stays rejected by the
   * production allowlist (see SsoSamlLoginServiceTest's omitted-parameters case).
   */
  public static SignedResponse encryptAssertionLegacyOaepExplicitParams(
      SignedResponse signed, KeyMaterial spEncryptionKey) throws Exception {
    Document doc = parseXml(signed.xml);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);
    Element encrypted =
        buildEncryptedAssertion(
            doc,
            assertion,
            List.of(spEncryptionKey),
            NS_XENC + "aes256-cbc",
            NS_XENC + "rsa-oaep-mgf1p",
            false,
            true);
    assertion.getParentNode().replaceChild(encrypted, assertion);
    return new SignedResponse(serialize(doc));
  }

  /**
   * Encrypt the (already signed) assertion with one {@code EncryptedKey} per wrap candidate
   * in {@code wrapKeysInOrder} (#9376 rollover advertisement): earlier entries unwrap under
   * superseded SP keys the SP no longer holds, a later entry under the configured key.
   */
  public static SignedResponse encryptAssertionWithMultipleKeys(
      SignedResponse signed, List<KeyMaterial> wrapKeysInOrder) throws Exception {
    Document doc = parseXml(signed.xml);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);
    Element encrypted =
        buildEncryptedAssertion(
            doc,
            assertion,
            wrapKeysInOrder,
            NS_XENC11 + "aes256-gcm",
            NS_XENC11 + "rsa-oaep",
            false,
            false);
    assertion.getParentNode().replaceChild(encrypted, assertion);
    return new SignedResponse(serialize(doc));
  }

  /**
   * Encrypt an unsigned assertion and sign the enclosing Response over the encrypted form
   * (#9272): the shape where only the Response signature provides trust.
   */
  public static SignedResponse encryptUnsignedAssertionAndSignResponse(
      ResponseSpec spec, KeyMaterial idpKey, KeyMaterial spEncryptionKey) throws Exception {
    Document doc = buildResponseDocument(spec);
    Element assertion =
        (Element) doc.getElementsByTagNameNS(NS_SAML_ASSERTION, "Assertion").item(0);
    Element encrypted =
        buildEncryptedAssertion(
            doc, assertion, spEncryptionKey, NS_XENC11 + "aes256-gcm", NS_XENC11 + "rsa-oaep");
    assertion.getParentNode().replaceChild(encrypted, assertion);
    // Sign the reparsed serialization (as a real IdP signs its wire form): elements created
    // programmatically carry no xmlns attribute nodes, so signing the in-memory DOM directly
    // would canonicalize differently from the reparsed document the SP validates.
    Document reparsed = parseXml(serialize(doc));
    signElement(reparsed, reparsed.getDocumentElement(), "", idpKey);
    return new SignedResponse(serialize(reparsed));
  }

  private static Element buildEncryptedAssertion(
      Document doc,
      Element assertion,
      KeyMaterial spEncryptionKey,
      String dataAlgorithm,
      String keyTransportAlgorithm)
      throws Exception {
    return buildEncryptedAssertion(
        doc, assertion, spEncryptionKey, dataAlgorithm, keyTransportAlgorithm, false);
  }

  private static Element buildEncryptedAssertion(
      Document doc,
      Element assertion,
      KeyMaterial spEncryptionKey,
      String dataAlgorithm,
      String keyTransportAlgorithm,
      boolean siblingKeyPlacement)
      throws Exception {
    return buildEncryptedAssertion(
        doc,
        assertion,
        List.of(spEncryptionKey),
        dataAlgorithm,
        keyTransportAlgorithm,
        siblingKeyPlacement,
        false);
  }

  private static Element buildEncryptedAssertion(
      Document doc,
      Element assertion,
      List<KeyMaterial> wrapKeys,
      String dataAlgorithm,
      String keyTransportAlgorithm,
      boolean siblingKeyPlacement,
      boolean includeExplicitMgf)
      throws Exception {
    byte[] assertionBytes = serializeNode(assertion).getBytes(StandardCharsets.UTF_8);
    boolean gcm = dataAlgorithm.contains("-gcm");
    int keyBytes = dataAlgorithm.contains("aes128") ? 16 : dataAlgorithm.contains("aes192") ? 24 : 32;
    byte[] sessionKey = new byte[keyBytes];
    new SecureRandom().nextBytes(sessionKey);
    byte[] iv = new byte[gcm ? 12 : 16];
    new SecureRandom().nextBytes(iv);
    javax.crypto.spec.SecretKeySpec aesKey = new javax.crypto.spec.SecretKeySpec(sessionKey, "AES");
    byte[] encryptedData;
    if (gcm) {
      Cipher dataCipher = Cipher.getInstance("AES/GCM/NoPadding");
      dataCipher.init(Cipher.ENCRYPT_MODE, aesKey, new javax.crypto.spec.GCMParameterSpec(128, iv));
      encryptedData = dataCipher.doFinal(assertionBytes);
    } else {
      // XML Encryption CBC padding (Codex P1, #9272): arbitrary filler bytes terminated by a
      // final length byte — deliberately NOT PKCS#5/#7, matching Santuario/OpenSAML IdPs so the
      // fixture cannot pass only because producer and consumer share a wrong assumption.
      int padLength = 16 - (assertionBytes.length % 16);
      byte[] padded = new byte[assertionBytes.length + padLength];
      System.arraycopy(assertionBytes, 0, padded, 0, assertionBytes.length);
      byte[] filler = new byte[padLength];
      new SecureRandom().nextBytes(filler);
      System.arraycopy(filler, 0, padded, assertionBytes.length, padLength);
      padded[padded.length - 1] = (byte) padLength;
      Cipher dataCipher = Cipher.getInstance("AES/CBC/NoPadding");
      dataCipher.init(Cipher.ENCRYPT_MODE, aesKey, new javax.crypto.spec.IvParameterSpec(iv));
      encryptedData = dataCipher.doFinal(padded);
    }
    byte[] cipherBytes = new byte[iv.length + encryptedData.length];
    System.arraycopy(iv, 0, cipherBytes, 0, iv.length);
    System.arraycopy(encryptedData, 0, cipherBytes, iv.length, encryptedData.length);

    Element encryptedAssertion = doc.createElementNS(NS_SAML_ASSERTION, "saml:EncryptedAssertion");
    Element encryptedDataElement = doc.createElementNS(NS_XENC, "xenc:EncryptedData");
    encryptedDataElement.setAttribute("Type", NS_XENC + "Element");
    encryptedAssertion.appendChild(encryptedDataElement);

    Element dataMethod = doc.createElementNS(NS_XENC, "xenc:EncryptionMethod");
    dataMethod.setAttribute("Algorithm", dataAlgorithm);
    encryptedDataElement.appendChild(dataMethod);

    // One EncryptedKey per wrap candidate (#9376 rollover fixture): IdPs advertising
    // key rollover emit the session key wrapped to the superseded SP key first and to
    // the current SP key second; the SP trial-unwraps until one entry succeeds.
    Element keyInfo = null;
    if (!siblingKeyPlacement) {
      keyInfo = doc.createElementNS(NS_XMLDSIG, "ds:KeyInfo");
      encryptedDataElement.appendChild(keyInfo);
    }
    Element firstEncryptedKey = null;
    for (KeyMaterial wrapKey : wrapKeys) {
      Cipher keyCipher = Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
      keyCipher.init(
          Cipher.ENCRYPT_MODE,
          wrapKey.certificate.getPublicKey(),
          new javax.crypto.spec.OAEPParameterSpec(
              "SHA-256",
              "MGF1",
              java.security.spec.MGF1ParameterSpec.SHA256,
              javax.crypto.spec.PSource.PSpecified.DEFAULT));
      byte[] wrappedKey = keyCipher.doFinal(sessionKey);

      Element encryptedKey = doc.createElementNS(NS_XENC, "xenc:EncryptedKey");
      if (firstEncryptedKey == null) {
        firstEncryptedKey = encryptedKey;
      }
      if (siblingKeyPlacement) {
        encryptedAssertion.appendChild(encryptedKey);
      } else {
        keyInfo.appendChild(encryptedKey);
      }
      Element keyMethod = doc.createElementNS(NS_XENC, "xenc:EncryptionMethod");
      keyMethod.setAttribute("Algorithm", keyTransportAlgorithm);
      encryptedKey.appendChild(keyMethod);
      Element digestMethod = doc.createElementNS(NS_XMLDSIG, "ds:DigestMethod");
      digestMethod.setAttribute("Algorithm", NS_XENC + "sha256");
      keyMethod.appendChild(digestMethod);
      if (includeExplicitMgf || keyTransportAlgorithm.equals(NS_XENC11 + "rsa-oaep")) {
        Element mgf = doc.createElementNS(NS_XENC11, "xenc11:MGF");
        mgf.setAttribute("Algorithm", NS_XENC11 + "mgf1sha256");
        keyMethod.appendChild(mgf);
      }
      appendCipherData(doc, encryptedKey, wrappedKey);
    }
    if (siblingKeyPlacement) {
      // Sibling-key shape with an explicit local link (Codex round-2, #9272): EncryptedData
      // carries an Id and the EncryptedKey references it via ReferenceList/DataReference.
      encryptedDataElement.setAttribute("Id", "enc-data-1");
      Element referenceList = doc.createElementNS(NS_XENC, "xenc:ReferenceList");
      Element dataReference = doc.createElementNS(NS_XENC, "xenc:DataReference");
      dataReference.setAttribute("URI", "#enc-data-1");
      referenceList.appendChild(dataReference);
      firstEncryptedKey.appendChild(referenceList);
    }
    appendCipherData(doc, encryptedDataElement, cipherBytes);
    return encryptedAssertion;
  }

  private static void appendCipherData(Document doc, Element parent, byte[] cipherBytes) {
    Element cipherData = doc.createElementNS(NS_XENC, "xenc:CipherData");
    Element cipherValue = doc.createElementNS(NS_XENC, "xenc:CipherValue");
    cipherValue.setTextContent(Base64.getEncoder().encodeToString(cipherBytes));
    cipherData.appendChild(cipherValue);
    parent.appendChild(cipherData);
  }

  private static String serializeNode(org.w3c.dom.Node node) throws Exception {
    // A Transformer over a DOMSource subtree serializes the owning document, not the subtree,
    // so clone the node into a standalone document first.
    javax.xml.parsers.DocumentBuilderFactory tempFactory =
        javax.xml.parsers.DocumentBuilderFactory.newInstance();
    tempFactory.setNamespaceAware(true);
    Document tempDoc = tempFactory.newDocumentBuilder().newDocument();
    tempDoc.appendChild(tempDoc.importNode(node, true));
    Transformer transformer = TransformerFactory.newInstance().newTransformer();
    transformer.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes");
    transformer.setOutputProperty(OutputKeys.ENCODING, "UTF-8");
    transformer.setOutputProperty(OutputKeys.INDENT, "no");
    StringWriter writer = new StringWriter();
    transformer.transform(new DOMSource(tempDoc), new StreamResult(writer));
    return writer.toString();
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
    if (spec.nameIdFormat != null) {
      nameId.setAttribute("Format", spec.nameIdFormat);
    }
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

    if (!spec.authnContextClassRefs.isEmpty()) {
      Element authnStatement = doc.createElementNS(NS_SAML_ASSERTION, "saml:AuthnStatement");
      Element authnContext = doc.createElementNS(NS_SAML_ASSERTION, "saml:AuthnContext");
      for (String classRef : spec.authnContextClassRefs) {
        Element classRefElement =
            doc.createElementNS(NS_SAML_ASSERTION, "saml:AuthnContextClassRef");
        classRefElement.setTextContent(classRef);
        authnContext.appendChild(classRefElement);
      }
      authnStatement.appendChild(authnContext);
      assertion.appendChild(authnStatement);
    }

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
