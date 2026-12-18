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

package com.percussion.search.lucene.analyzer;

import com.percussion.extension.IPSExtensionDef;
import com.percussion.extension.PSExtensionException;
import com.percussion.extension.PSExtensionProcessingException;
import com.percussion.search.lucene.PSSearchUtils;
import java.io.File;
import java.util.Locale;
import java.util.Map;
import java.util.function.Supplier;
import org.apache.lucene.analysis.Analyzer;
import org.apache.lucene.analysis.ar.ArabicAnalyzer;
import org.apache.lucene.analysis.bg.BulgarianAnalyzer;
import org.apache.lucene.analysis.bn.BengaliAnalyzer;
import org.apache.lucene.analysis.br.BrazilianAnalyzer;
import org.apache.lucene.analysis.ca.CatalanAnalyzer;
import org.apache.lucene.analysis.cjk.CJKAnalyzer;
import org.apache.lucene.analysis.ckb.SoraniAnalyzer;
import org.apache.lucene.analysis.cz.CzechAnalyzer;
import org.apache.lucene.analysis.da.DanishAnalyzer;
import org.apache.lucene.analysis.de.GermanAnalyzer;
import org.apache.lucene.analysis.el.GreekAnalyzer;
import org.apache.lucene.analysis.en.EnglishAnalyzer;
import org.apache.lucene.analysis.es.SpanishAnalyzer;
import org.apache.lucene.analysis.eu.BasqueAnalyzer;
import org.apache.lucene.analysis.fa.PersianAnalyzer;
import org.apache.lucene.analysis.fi.FinnishAnalyzer;
import org.apache.lucene.analysis.fr.FrenchAnalyzer;
import org.apache.lucene.analysis.ga.IrishAnalyzer;
import org.apache.lucene.analysis.gl.GalicianAnalyzer;
import org.apache.lucene.analysis.hi.HindiAnalyzer;
import org.apache.lucene.analysis.hu.HungarianAnalyzer;
import org.apache.lucene.analysis.hy.ArmenianAnalyzer;
import org.apache.lucene.analysis.id.IndonesianAnalyzer;
import org.apache.lucene.analysis.it.ItalianAnalyzer;
import org.apache.lucene.analysis.lt.LithuanianAnalyzer;
import org.apache.lucene.analysis.lv.LatvianAnalyzer;
import org.apache.lucene.analysis.nl.DutchAnalyzer;
import org.apache.lucene.analysis.no.NorwegianAnalyzer;
import org.apache.lucene.analysis.pt.PortugueseAnalyzer;
import org.apache.lucene.analysis.ro.RomanianAnalyzer;
import org.apache.lucene.analysis.ru.RussianAnalyzer;
import org.apache.lucene.analysis.sv.SwedishAnalyzer;
import org.apache.lucene.analysis.th.ThaiAnalyzer;
import org.apache.lucene.analysis.tr.TurkishAnalyzer;

public class PSLocaleSpecificLuceneAnalyzer implements IPSLuceneAnalyzer {

  private static volatile PSLocaleSpecificLuceneAnalyzer instance = null;

  public static PSLocaleSpecificLuceneAnalyzer getInstance() {
    if (instance == null) {
      synchronized (PSLocaleSpecificLuceneAnalyzer.class) {
        if (instance == null) instance = new PSLocaleSpecificLuceneAnalyzer();
      }
    }

    return instance;
  }

  /**
   * Initializes this extension.
   *
   * <p>Note that the extension will have permission to read and write any files or directories
   * under <CODE>codeRoot</CODE> (recursively). The extension will not have permissions for any
   * other files or directories.
   *
   * @param def The extension def, which contains configuration info and initialization params.
   * @param codeRoot The root directory where this extension should install and look for any files
   *     relating to itself. The subdirectory structure under codeRoot is left up to the extension
   *     implementation. Must not be <CODE>null</CODE>.
   * @throws PSExtensionException If the codeRoot does not exist, or is not accessible. Also thrown
   *     for any other initialization errors that will prohibit this extension from doing its job
   *     correctly, such as invalid or missing properties.
   * @throws IllegalArgumentException If any param is invalid.
   */
  @Override
  public void init(IPSExtensionDef def, File codeRoot) throws PSExtensionException {
    getInstance();
  }

  /**
   * Language-code ({@link Locale#getLanguage()}) to analyzer factory dispatch table. Replaces the
   * former 38-case {@code switch} in {@link #getAnalyzer} (cyclomatic complexity 38, issue #8522)
   * with a single map lookup; unmapped languages fall back to {@link EnglishAnalyzer}, exactly as
   * the former {@code default} branch did. Several codes intentionally share one analyzer class
   * (CJK for zh/ko/ja, Norwegian for nb/no).
   */
  private static final Map<String, Supplier<Analyzer>> ANALYZER_FACTORIES =
      Map.ofEntries(
          Map.entry("ar", ArabicAnalyzer::new),
          Map.entry("bg", BulgarianAnalyzer::new),
          Map.entry("bn", BengaliAnalyzer::new),
          Map.entry("br", BrazilianAnalyzer::new),
          Map.entry("ca", CatalanAnalyzer::new),
          Map.entry("zh", CJKAnalyzer::new),
          Map.entry("ko", CJKAnalyzer::new),
          Map.entry("ja", CJKAnalyzer::new),
          Map.entry("ku", SoraniAnalyzer::new),
          Map.entry("cz", CzechAnalyzer::new),
          Map.entry("da", DanishAnalyzer::new),
          Map.entry("de", GermanAnalyzer::new),
          Map.entry("el", GreekAnalyzer::new),
          Map.entry("en", EnglishAnalyzer::new),
          Map.entry("es", SpanishAnalyzer::new),
          Map.entry("eu", BasqueAnalyzer::new),
          Map.entry("fa", PersianAnalyzer::new),
          Map.entry("fi", FinnishAnalyzer::new),
          Map.entry("fr", FrenchAnalyzer::new),
          Map.entry("ga", IrishAnalyzer::new),
          Map.entry("gl", GalicianAnalyzer::new),
          Map.entry("hi", HindiAnalyzer::new),
          Map.entry("hu", HungarianAnalyzer::new),
          Map.entry("hy", ArmenianAnalyzer::new),
          Map.entry("id", IndonesianAnalyzer::new),
          Map.entry("it", ItalianAnalyzer::new),
          Map.entry("lt", LithuanianAnalyzer::new),
          Map.entry("lv", LatvianAnalyzer::new),
          Map.entry("nl", DutchAnalyzer::new),
          Map.entry("nb", NorwegianAnalyzer::new),
          Map.entry("no", NorwegianAnalyzer::new),
          Map.entry("pt", PortugueseAnalyzer::new),
          Map.entry("ro", RomanianAnalyzer::new),
          Map.entry("ru", RussianAnalyzer::new),
          Map.entry("sv", SwedishAnalyzer::new),
          Map.entry("th", ThaiAnalyzer::new),
          Map.entry("tr", TurkishAnalyzer::new));

  /**
   * Should create an instance of class that implements org.apache.lucene.analysis.Analyzer and
   * return based on the supplied locale.
   *
   * @param language The language string in the form of two letter language code hyphen two letter
   *     country code. For example en-us. The intended caller of this method is {@link
   *     PSLuceneAnalyzerFactory}
   * @return An object of the class that implements org.apache.lucene.analysis.Analyzer. May be
   *     <code>null</code>.
   * @throws PSExtensionProcessingException if an exception occurs which prevents the proper
   *     handling of this request.
   */

  @Override
  public Analyzer getAnalyzer(String language) throws PSExtensionProcessingException {

    Locale loc = PSSearchUtils.getJavaLocale(language);

    Supplier<Analyzer> factory = ANALYZER_FACTORIES.get(loc.getLanguage());
    if (factory == null) factory = EnglishAnalyzer::new;
    return factory.get();
  }
}
