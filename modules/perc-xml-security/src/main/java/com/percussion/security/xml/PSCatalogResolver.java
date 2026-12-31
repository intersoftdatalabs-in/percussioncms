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

package com.percussion.security.xml;

import static com.percussion.security.xml.PSSecureXMLUtils.getNoOpSource;

import com.percussion.security.error.PSExceptionUtils;
import java.net.URI;
import javax.xml.parsers.SAXParserFactory;
import javax.xml.transform.Source;
import javax.xml.transform.TransformerException;
import javax.xml.transform.sax.SAXSource;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;
import org.apache.xml.resolver.Catalog;
import org.apache.xml.resolver.CatalogManager;
import org.apache.xml.resolver.tools.CatalogResolver;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.XMLReader;

/**
 * A {@link CatalogResolver} tailored for Percussion CMS XML processing.
 *
 * <p>Builds a {@link CatalogManager} that prefers system IDs and uses a <em>private</em> catalog
 * instance ({@code useStaticCatalog=false}) so one resolver's parse failures cannot corrupt a
 * process-wide static catalog. Catalog file paths still come from {@code xml.catalog.files} /
 * {@code CatalogManager.properties} when set by the JVM (see {@code perc-jetty jvm.ini}). This
 * product does not ship a classpath {@code CatalogManager.properties}; {@code
 * ignoreMissingProperties=true} avoids a noisy CatalogManager warning on every resolver
 * construction. Operators still configure catalogs via the JVM system properties above.
 *
 * <p>An optional {@link IPSInternalRequestURIResolver} may be installed to short-circuit catalog
 * lookups for URIs that should be resolved by the running application.
 *
 * @author Percussion Software
 */
public class PSCatalogResolver extends CatalogResolver {

  private static final Logger log = LogManager.getLogger(PSCatalogResolver.class);

  /**
   * The JDK's built-in SAX parser factory, named explicitly so that catalog-resolved stylesheet
   * sources are parsed by a reader XSLTC can drive, regardless of which {@link
   * SAXParserFactory} implementation the classpath SPI would otherwise select (in the {@code
   * system} module that is Saxon 6.5.3's AElfred reader). This is the same class {@link
   * PSSecureXMLUtils#setupJAXPDefaults()} installs as the JAXP default.
   */
  private static final String JDK_SAX_PARSER_FACTORY =
      "com.sun.org.apache.xerces.internal.jaxp.SAXParserFactoryImpl";

  private IPSInternalRequestURIResolver internalRequestURIResolver = null;

  /**
   * Builds a CatalogManager that prefers system IDs and uses a <em>private</em> catalog instance
   * ({@code useStaticCatalog=false}) so one resolver's parse failures cannot corrupt a process-wide
   * static catalog.
   *
   * <p>Catalog file paths still come from {@code xml.catalog.files} / CatalogManager.properties
   * when set by the JVM (see perc-jetty {@code jvm.ini}). This product does not ship a classpath
   * {@code CatalogManager.properties}; {@code ignoreMissingProperties=true} avoids a noisy
   * CatalogManager warning on every resolver construction. Operators still configure catalogs via
   * the JVM system properties above.
   */
  static CatalogManager createDefaultCatalogManager() {
    return createCatalogManager(true);
  }

  /**
   * Creates a {@link CatalogManager} configured for Percussion CMS usage.
   *
   * @param privateCatalog when {@code true}, use a non-static (per-manager) catalog; when {@code
   *     false}, allow CatalogManager's shared static catalog
   * @return a non-null, fully configured {@link CatalogManager}
   */
  static CatalogManager createCatalogManager(boolean privateCatalog) {
    CatalogManager manager = new CatalogManager();
    // No CatalogManager.properties on the product classpath — ignore is intentional (see above).
    manager.setIgnoreMissingProperties(true);
    manager.setPreferPublic(false); // prefer system (matches xml.catalog.prefer=system)
    // false => getCatalog() returns a private Catalog (see CatalogManager.getCatalog)
    manager.setUseStaticCatalog(!privateCatalog);
    manager.setVerbosity(0);
    return manager;
  }

  /**
   * Returns the optional internal-request URI resolver installed on this catalog resolver.
   *
   * @return the installed resolver, or {@code null} if no resolver has been installed
   */
  public IPSInternalRequestURIResolver getInternalRequestURIResolver() {
    return internalRequestURIResolver;
  }

  /**
   * Installs an internal-request URI resolver that will be consulted before this catalog resolver
   * performs its catalog-driven resolution.
   *
   * @param internalRequestURIResolver the resolver to install; may be {@code null} to clear any
   *     previously installed resolver
   */
  public void setInternalRequestURIResolver(
      IPSInternalRequestURIResolver internalRequestURIResolver) {
    this.internalRequestURIResolver = internalRequestURIResolver;
  }

  /**
   * Constructor. Uses a private CatalogManager so catalog parse failures (e.g. legacy TR9401
   * fallback AIOOBE on mis-formed catalogs) cannot corrupt a shared static Catalog used by other
   * resolvers.
   */
  public PSCatalogResolver() {
    super(createDefaultCatalogManager());
  }

  /**
   * Constructor.
   *
   * @param privateCatalog when {@code true} (preferred), the CatalogManager uses a private catalog
   *     instance; when {@code false}, the manager may use CatalogManager's shared static catalog
   */
  public PSCatalogResolver(boolean privateCatalog) {
    super(createCatalogManager(privateCatalog));
  }

  /**
   * Constructor
   *
   * @param manager catalog manager to use; when {@code null}, a private default manager is used
   */
  public PSCatalogResolver(CatalogManager manager) {
    super(manager != null ? manager : createDefaultCatalogManager());
  }

  /** Return the underlying catalog */
  @Override
  public Catalog getCatalog() {
    return super.getCatalog();
  }

  /**
   * Implements the guts of the <code>resolveEntity</code> method for the SAX interface.
   *
   * <p>Presented with an optional public identifier and a system identifier, this function attempts
   * to locate a mapping in the catalogs.
   *
   * <p>If such a mapping is found, it is returned. If no mapping is found, null is returned.
   *
   * @param publicId The public identifier for the entity in question. This may be null.
   * @param systemId The system identifier for the entity in question. XML requires a system
   *     identifier on all external entities, so this value is always specified.
   * @return The resolved identifier (a URI reference).
   */
  @Override
  public String getResolvedEntity(String publicId, String systemId) {
    // Only want this if debug is explicitly enabled.
    if (log.isDebugEnabled()) {
      super.getCatalog().getCatalogManager().debug.setDebug(99);
    }
    return super.getResolvedEntity(publicId, systemId);
  }

  /**
   * Implements the <code>resolveEntity</code> method for the SAX interface.
   *
   * <p>Presented with an optional public identifier and a system identifier, this function attempts
   * to locate a mapping in the catalogs.
   *
   * <p>If such a mapping is found, the resolver attempts to open the mapped value as an InputSource
   * and return it. Exceptions are ignored and null is returned if the mapped value cannot be opened
   * as an input source.
   *
   * <p>If no mapping is found (or an error occurs attempting to open the mapped value as an input
   * source), null is returned and the system will use the specified system identifier as if no
   * entityResolver was specified.
   *
   * @param publicId The public identifier for the entity in question. This may be null.
   * @param systemId The system identifier for the entity in question. XML requires a system
   *     identifier on all external entities, so this value is always specified.
   * @return An InputSource for the mapped identifier, or null.
   */
  @Override
  public InputSource resolveEntity(String publicId, String systemId) {

    // Only want this if debug is explicitly enabled.
    if (log.isDebugEnabled()) {
      super.getCatalog().getCatalogManager().debug.setDebug(99);
    }

    InputSource is = null;
    try {
      is = super.resolveEntity(publicId, systemId);

    } catch (Exception e) {
      return getNoOpSource();
    }

    if (is == null) {
      return getNoOpSource();
    } else {
      return is;
    }
  }

  /**
   * JAXP URIResolver entry point used by XSLT processors when they encounter an {@code
   * xsl:include}, {@code xsl:import}, or {@code document()} function.
   *
   * <p>If an {@link IPSInternalRequestURIResolver} is installed and returns a non-null source for
   * the given URI, that source is returned and catalog lookup is skipped. Otherwise, the underlying
   * {@link CatalogResolver} is consulted with {@code base} passed through, so a relative {@code
   * href} resolves against {@code base} (or through the catalog). A relative {@code href} with no
   * {@code base} and no internal-resolver result fails closed with a {@link TransformerException}
   * instead of recursing (#9673). Catalog-resolved SAX sources are re-wrapped with an explicit
   * JDK XMLReader that retains this catalog's entity resolution (see {@code
   * asCatalogSaxSource}).
   *
   * @param href the URI from the {@code href} attribute or {@code document()} call, may be
   *     relative; a blank or {@code null} value resolves to {@code null}
   * @param base the base URI used to resolve {@code href} when an absolute URI is required; may be
   *     {@code null}
   * @return a non-null {@link Source} for the resolved URI
   * @throws TransformerException if the URI cannot be resolved through the internal resolver or the
   *     configured catalogs
   */
  @Override
  public Source resolve(String href, String base) throws TransformerException {

    if (href == null || "".equalsIgnoreCase(href)) {
      return null;
    }
    // Only want this if debug is explicitly enabled.
    if (log.isDebugEnabled()) {
      super.getCatalog().getCatalogManager().debug.setDebug(99);
    }

    Source s = null;

    // Process any internal requests to the XML application server first
    if (internalRequestURIResolver != null) {
      s = internalRequestURIResolver.resolve(href, base);
      // If we got a result, return it.
      if (s != null) {
        return s;
      }
    }
    // A relative href with no (or blank) base cannot be resolved against anything. Fail closed
    // here instead of delegating with a null/blank base: CatalogResolver then raises
    // MalformedURLException, manufactures a file base from the working directory, and re-enters
    // this override via virtual dispatch -- which previously discarded that base again
    // (super.resolve(href, null)) and recursed until StackOverflowError (#9673).
    if ((base == null || base.isBlank())
        && !isAbsoluteHref(href)
        && !hasCatalogMapping(href)) {
      throw new TransformerException(
          "Resource was not resolved in the local XML catalog. Un-trusted external references are"
              + " not allowed. Relative href requires a base URI. href:"
              + href
              + " base:"
              + base);
    }
    try {
      // Pass base through (do NOT pass null): the superclass resolves relative hrefs against
      // it, and catalog-mapped hrefs short-circuit before any re-entry, so the superclass's
      // virtual re-entry on a malformed base terminates instead of recursing (#9673).
      s = super.resolve(href, base);
    } catch (Exception e) {
      log.warn(
          "Error resolving external resource from local XML Catalog.  href: {} base: {} Error:{}",
          href,
          base,
          PSExceptionUtils.getMessageForLog(e));
      throw new TransformerException(e);
    }
    if (s == null) {
      log.warn(
          "Error resolving external resource from local XML Catalog.  href: {} base: {}",
          href,
          base);
      throw new TransformerException(
          "Resource was not resolved in the local XML catalog. Un-trusted external references are"
              + " not allowed. href:"
              + href
              + " base:"
              + base);
    }
    if (s instanceof SAXSource saxSource) {
      return asCatalogSaxSource(saxSource, href, base);
    }
    return s;
  }

  /**
   * Re-wraps a catalog-resolved {@link SAXSource} so the stylesheet processor parses it with a
   * reader that is both processor-compatible and catalog-mediated.
   *
   * <p>{@link CatalogResolver} attaches an XMLReader obtained from {@code
   * SAXParserFactory.newInstance()} to the returned source. Which reader that SPI selects depends
   * on the classpath (in the {@code system} module tests it selects Saxon 6.5.3's AElfred
   * reader), and XSLTC cannot drive such a reader (it fails the import with "Invalid URI ... has
   * no contents"). Reducing the source to a bare stream source is not safe either: the processor
   * then parses the imported stylesheet with its own secured parser ({@code
   * ACCESS_EXTERNAL_DTD=""}) and never consults the catalog, so shipped stylesheets bearing
   * catalog-mapped external parameter entities (for example {@code
   * sys_wfLookups/stateslist.xsl}, included by {@code workflowedit.xsl}, which declares {@code
   * %HTMLlat1;}, {@code %HTMLsymbol;} and {@code %HTMLspecial;} against {@code
   * https://www.percussion.com/DTD/*.ent}) fail to compile.
   *
   * <p>Instead, the superclass-resolved input (its stream if the catalog resolver supplied one,
   * otherwise its system identifier) is fed through a new {@link SAXSource} whose XMLReader
   * comes from the explicitly named JDK SAX parser factory ({@link #JDK_SAX_PARSER_FACTORY})
   * rather than the classpath SPI, with this resolver installed as its {@link
   * org.xml.sax.EntityResolver}. External entities in the imported stylesheet therefore resolve
   * only through the local catalog — {@link #resolveEntity(String, String)} returns a
   * catalog-mapped source or an empty source, never {@code null}, so the parser can never fall
   * back to opening the system identifier itself — while the reader is one XSLTC can drive on
   * every classpath.
   *
   * @param saxSource the superclass-resolved source, never {@code null}
   * @param href the original href, for error reporting
   * @param base the original base URI, for error reporting
   * @return a SAX source for the resolved URI carrying a catalog-mediated JDK XMLReader
   * @throws TransformerException when the resolved URI has no system identifier or no catalog
   *     XMLReader can be created
   */
  private Source asCatalogSaxSource(SAXSource saxSource, String href, String base)
      throws TransformerException {
    InputSource inputSource = saxSource.getInputSource();
    String systemId = saxSource.getSystemId();
    if (systemId == null) {
      systemId = inputSource != null ? inputSource.getSystemId() : null;
    }
    if (systemId == null) {
      throw new TransformerException(
          "Resolved resource has no system identifier. href:" + href + " base:" + base);
    }
    if (inputSource == null) {
      inputSource = new InputSource(systemId);
    } else if (inputSource.getSystemId() == null) {
      inputSource.setSystemId(systemId);
    }
    SAXSource result = new SAXSource(newCatalogXmlReader(href, base, systemId), inputSource);
    result.setSystemId(systemId);
    return result;
  }

  /**
   * Creates a namespace-aware JDK {@link XMLReader} whose entity resolver is this catalog
   * resolver.
   *
   * <p>External parameter/general entities and external DTD loading are explicitly enabled on
   * the reader so the parser attempts them <em>through</em> {@link #resolveEntity(String,
   * String)} — which serves only catalog-mapped local resources or an empty source — instead of
   * silently skipping the declarations (which would leave entities such as {@code &nbsp;}
   * undefined) or, worse, being left free to open a system identifier directly. The reader is
   * only handed to a stylesheet processor for a catalog-resolved stylesheet; it is never used to
   * parse untrusted documents.
   *
   * @param href the original href, for error reporting
   * @param base the original base URI, for error reporting
   * @param systemId the resolved system identifier, for error reporting
   * @return a non-null catalog-mediated XMLReader
   * @throws TransformerException when no XMLReader can be created by either factory
   */
  private XMLReader newCatalogXmlReader(String href, String base, String systemId)
      throws TransformerException {
    XMLReader reader = null;
    try {
      SAXParserFactory factory = SAXParserFactory.newInstance(JDK_SAX_PARSER_FACTORY, null);
      factory.setNamespaceAware(true);
      reader = factory.newSAXParser().getXMLReader();
    } catch (Exception | LinkageError e) {
      // The supported runtime is JDK/Jetty, where the explicit JDK factory exists. If it is
      // unavailable, fall back to the default factory below; the catalog EntityResolver
      // installed afterwards still mediates every external entity.
      log.debug(
          "Explicit JDK SAXParserFactory {} unavailable, falling back to default factory: {}",
          JDK_SAX_PARSER_FACTORY,
          PSExceptionUtils.getMessageForLog(e));
    }
    if (reader == null) {
      try {
        SAXParserFactory factory = SAXParserFactory.newInstance();
        factory.setNamespaceAware(true);
        reader = factory.newSAXParser().getXMLReader();
      } catch (Exception | LinkageError e) {
        throw new TransformerException(
            "Could not create an XMLReader for the resolved resource. Un-trusted external"
                + " references are not allowed. href:"
                + href
                + " base:"
                + base
                + " systemId:"
                + systemId,
            e);
      }
    }
    reader.setEntityResolver(this);
    setReaderFeature(reader, PSSecureXMLUtils.SAX_EXTERNAL_PARAMETER_ENTITIES_FEATURE, true);
    setReaderFeature(reader, PSSecureXMLUtils.X1_EXTERNAL_PARAMETER_ENTITIES_FEATURE, true);
    setReaderFeature(reader, PSSecureXMLUtils.SAX_GENERAL_EXTERNAL_ENTITIES_FEATURE, true);
    setReaderFeature(reader, PSSecureXMLUtils.X1_GENERAL_EXTERNAL_ENTITIES_FEATURE, true);
    setReaderFeature(reader, PSSecureXMLUtils.LOAD_EXTERNAL_DTD, true);
    return reader;
  }

  /**
   * Sets a SAX feature on {@code reader}, ignoring (at debug level) features the reader does not
   * recognize or support.
   *
   * @param reader the reader to configure, never {@code null}
   * @param feature the feature URI
   * @param value the feature value
   */
  private static void setReaderFeature(XMLReader reader, String feature, boolean value) {
    try {
      reader.setFeature(feature, value);
    } catch (SAXException e) {
      log.debug("XMLReader does not support feature {}: {}", feature, e.getMessage());
    }
  }

  /**
   * Whether the configured catalogs map {@code href} (used to preserve catalog-first resolution
   * for a bare relative mapping when no base is available). Lookup failures are treated as a
   * miss so the caller fails closed.
   *
   * @param href the href to look up, never {@code null} at the call site
   * @return {@code true} when the catalog maps {@code href}
   */
  private boolean hasCatalogMapping(String href) {
    Catalog catalog = getCatalog();
    if (catalog == null) {
      return false;
    }
    try {
      return catalog.resolveURI(href) != null;
    } catch (Exception e) {
      return false;
    }
  }

  /**
   * Whether {@code href} is an absolute URI (has a scheme), mirroring the protocol parse {@link
   * CatalogResolver#resolve(String, String)} performs. A malformed or schemeless value is treated
   * as relative.
   *
   * @param href the href to test, never {@code null} at the call site
   * @return {@code true} when {@code href} is an absolute URI
   */
  private static boolean isAbsoluteHref(String href) {
    try {
      return URI.create(href).isAbsolute();
    } catch (RuntimeException e) {
      return false;
    }
  }
}
