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

package com.percussion.apibridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.percussion.services.auth.sso.SsoSamlTestSupport;
import com.percussion.services.auth.sso.SsoSamlTestSupport.KeyMaterial;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.Signature;
import java.util.Base64;
import javax.xml.crypto.dsig.XMLSignature;
import javax.xml.crypto.dsig.XMLSignatureFactory;
import javax.xml.crypto.dsig.dom.DOMValidateContext;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;

/** SP request signing key parsing, redirect query signatures, and AuthnRequest XML signatures (#9078). */
@Tag("UnitTest")
class SamlSpSignerTest {

  private static String pem(String label, String body) {
    String dashes = "-----";
    return dashes + "BEGIN " + label + dashes + "\n" + body + "\n" + dashes + "END " + label + dashes;
  }

  private static String queryParam(String url, String name) {
    String query = uriQuery(url);
    for (String pair : query.split("&")) {
      int eq = pair.indexOf('=');
      if (eq > 0 && name.equals(URLDecoder.decode(pair.substring(0, eq), StandardCharsets.UTF_8))) {
        return URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
      }
    }
    return null;
  }

  private static String uriQuery(String url) {
    int q = url.indexOf('?');
    assertTrue(q >= 0, "URL has no query: " + url);
    return url.substring(q + 1);
  }

  @Test
  void createAcceptsPkcs8PemBase64AndPkcs1RsaPrivateKeys() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SamlSpSigner pem =
        SamlSpSigner.create(material.certificatePem(), material.privateKeyPkcs8Pem());
    SamlSpSigner base64 =
        SamlSpSigner.create(material.certificatePem(), material.privateKeyPkcs8Base64());
    byte[] pkcs8 = Base64.getDecoder().decode(material.privateKeyPkcs8Base64());
    // PKCS#8 PrivateKeyInfo: SEQUENCE { INTEGER 0, AlgorithmIdentifier, OCTET STRING pkcs1 }
    // Extract the inner PKCS#1 DER by re-encoding through a minimal parser below.
    String pkcs1Pem = toPkcs1Pem(pkcs8);
    SamlSpSigner pkcs1 = SamlSpSigner.create(material.certificatePem(), pkcs1Pem);

    assertEquals(SamlSpSigner.SIGALG_RSA_SHA256, pem.redirectSigAlgUri());
    assertEquals(pem.redirectSigAlgUri(), base64.redirectSigAlgUri());
    assertEquals(pem.redirectSigAlgUri(), pkcs1.redirectSigAlgUri());
  }

  /** Pull the RSAPrivateKey OCTET STRING out of PKCS#8 to exercise the PKCS#1 loader. */
  private static String toPkcs1Pem(byte[] pkcs8) {
    int octet = indexOfOctetString(pkcs8);
    assertTrue(octet >= 0, "PKCS#8 OCTET STRING not found");
    int len = pkcs8[octet + 1] & 0xff;
    int offset = octet + 2;
    if ((len & 0x80) != 0) {
      int count = len & 0x7f;
      len = 0;
      for (int i = 0; i < count; i++) {
        len = (len << 8) | (pkcs8[offset + i] & 0xff);
      }
      offset += count;
    }
    byte[] pkcs1 = new byte[len];
    System.arraycopy(pkcs8, offset, pkcs1, 0, len);
    return pem(
        "RSA PRIVATE KEY", Base64.getMimeEncoder(64, new byte[] {'\n'}).encodeToString(pkcs1));
  }

  private static int indexOfOctetString(byte[] der) {
    // Skip outer SEQUENCE header, INTEGER version, RSA AlgorithmIdentifier SEQUENCE.
    int offset = 1;
    int seqLen = der[offset++] & 0xff;
    if ((seqLen & 0x80) != 0) {
      offset += seqLen & 0x7f;
    }
    if ((der[offset] & 0xff) != 0x02) {
      return -1;
    }
    offset += 2 + (der[offset + 1] & 0xff);
    if ((der[offset] & 0xff) != 0x30) {
      return -1;
    }
    int algLen = der[offset + 1] & 0xff;
    offset += 2 + algLen;
    return (der[offset] & 0xff) == 0x04 ? offset : -1;
  }

  @Test
  void createRejectsMalformedKeyAndMismatchedCertificate() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    KeyMaterial other = SsoSamlTestSupport.newKeyMaterial();

    assertThrows(IllegalArgumentException.class, () -> SamlSpSigner.create("", ""));
    assertThrows(
        IllegalArgumentException.class,
        () -> SamlSpSigner.create("not-a-cert", material.privateKeyPkcs8Pem()));
    assertThrows(
        IllegalArgumentException.class,
        () -> SamlSpSigner.create(material.certificatePem(), "not-a-key"));
    assertThrows(
        IllegalArgumentException.class,
        () -> SamlSpSigner.create(material.certificatePem(), other.privateKeyPkcs8Pem()));
    assertThrows(
        IllegalArgumentException.class,
        () -> SamlSpSigner.create(material.certificatePem(), pem("EC PRIVATE KEY", "AAAA")));
  }

  @Test
  void appendRedirectSignatureProducesVerifiableQuerySignature() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SamlSpSigner signer =
        SamlSpSigner.create(material.certificatePem(), material.privateKeyPkcs8Pem());
    String baseQuery = "SAMLRequest=abc123&RelayState=relay-state";

    String signedQuery = signer.appendRedirectSignature(baseQuery);

    String sigAlg = queryParam("https://idp.example.com/sso?" + signedQuery, "SigAlg");
    String signature = queryParam("https://idp.example.com/sso?" + signedQuery, "Signature");
    assertEquals(SamlSpSigner.SIGALG_RSA_SHA256, sigAlg);
    assertNotNull(signature);
    int signatureIndex = signedQuery.indexOf("&Signature=");
    String signedContent = signedQuery.substring(0, signatureIndex);
    String prefix = baseQuery + "&SigAlg=";
    assertTrue(signedContent.startsWith(prefix), signedContent);
    assertEquals(
        SamlSpSigner.SIGALG_RSA_SHA256,
        URLDecoder.decode(signedContent.substring(prefix.length()), StandardCharsets.UTF_8));
    Signature verifier = Signature.getInstance("SHA256withRSA");
    verifier.initVerify(material.certificate.getPublicKey());
    verifier.update(signedContent.getBytes(StandardCharsets.US_ASCII));
    assertTrue(verifier.verify(Base64.getDecoder().decode(signature)));
  }

  @Test
  void signAuthnRequestXmlEmbedsValidEnvelopedSignatureAfterIssuer() throws Exception {
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SamlSpSigner signer =
        SamlSpSigner.create(material.certificatePem(), material.privateKeyPkcs8Pem());
    String xml =
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            + "<samlp:AuthnRequest xmlns:samlp=\"urn:oasis:names:tc:SAML:2.0:protocol\""
            + " xmlns:saml=\"urn:oasis:names:tc:SAML:2.0:assertion\""
            + " ID=\"_req1234567890abcdefghij\" Version=\"2.0\""
            + " IssueInstant=\"2026-12-25T00:00:00Z\""
            + " Destination=\"https://idp.example.com/sso\">"
            + "<saml:Issuer>https://cms.example.com/auth/saml/corp</saml:Issuer>"
            + "<samlp:NameIDPolicy Format=\"urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified\"/>"
            + "</samlp:AuthnRequest>";

    String signedXml = signer.signAuthnRequestXml(xml);
    Document doc = SsoSamlTestSupport.parseXml(signedXml);
    Element root = doc.getDocumentElement();
    assertEquals("AuthnRequest", root.getLocalName());
    Element signature =
        (Element)
            doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature").item(0);
    assertNotNull(signature);
    // Schema order: Issuer, Signature, NameIDPolicy.
    String firstChild = root.getFirstChild().getLocalName();
    String secondChild = root.getFirstChild().getNextSibling().getLocalName();
    assertEquals("Issuer", firstChild);
    assertEquals("Signature", secondChild);
    Element cert =
        (Element)
            doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "X509Certificate")
                .item(0);
    assertEquals(
        material.certificateBase64(), cert.getTextContent().replaceAll("\\s+", ""));

    DOMValidateContext context =
        new DOMValidateContext(material.certificate.getPublicKey(), signature);
    context.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    context.setIdAttributeNS(root, null, "ID");
    XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
    XMLSignature xmlSignature = factory.unmarshalXMLSignature(context);
    assertTrue(xmlSignature.validate(context));

    // Tampering the request ID body invalidates the signature.
    String tampered = signedXml.replace("https://cms.example.com/auth/saml/corp", "https://evil");
    Document tamperedDoc = SsoSamlTestSupport.parseXml(tampered);
    Element tamperedRoot = tamperedDoc.getDocumentElement();
    Element tamperedSignature =
        (Element)
            tamperedDoc
                .getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature")
                .item(0);
    DOMValidateContext tamperedContext =
        new DOMValidateContext(material.certificate.getPublicKey(), tamperedSignature);
    tamperedContext.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    tamperedContext.setIdAttributeNS(tamperedRoot, null, "ID");
    XMLSignature tamperedSig = factory.unmarshalXMLSignature(tamperedContext);
    assertFalse(tamperedSig.validate(tamperedContext));
  }

  @Test
  void signLogoutRequestXmlEmbedsValidEnvelopedSignatureAfterIssuer() throws Exception {
    // #9219 follow-up: POST-binding SLO signs the LogoutRequest with the same enveloped signer.
    KeyMaterial material = SsoSamlTestSupport.newKeyMaterial();
    SamlSpSigner signer =
        SamlSpSigner.create(material.certificatePem(), material.privateKeyPkcs8Pem());
    String xml =
        SsoSingleLogoutService.buildSamlLogoutRequestXml(
            "_logout1234567890abcdefgh",
            "2026-12-25T00:00:00Z",
            "https://idp.example.com/saml/slo-post",
            "https://cms.example.com/auth/saml/corp",
            "alice@idp",
            "sess-9");

    String signedXml = signer.signAuthnRequestXml(xml);
    Document doc = SsoSamlTestSupport.parseXml(signedXml);
    Element root = doc.getDocumentElement();
    assertEquals("LogoutRequest", root.getLocalName());
    Element signature =
        (Element)
            doc.getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature").item(0);
    assertNotNull(signature);
    assertEquals("Issuer", root.getFirstChild().getLocalName());
    assertEquals("Signature", root.getFirstChild().getNextSibling().getLocalName());

    DOMValidateContext context =
        new DOMValidateContext(material.certificate.getPublicKey(), signature);
    context.setProperty("org.jcp.xml.dsig.secureValidation", Boolean.TRUE);
    context.setIdAttributeNS(root, null, "ID");
    XMLSignatureFactory factory = XMLSignatureFactory.getInstance("DOM");
    XMLSignature xmlSignature = factory.unmarshalXMLSignature(context);
    assertTrue(xmlSignature.validate(context));
  }
}
