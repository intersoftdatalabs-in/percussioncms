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
package com.percussion.search.lucene.analyzer;

import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertNotNull;

import java.util.stream.Stream;
import org.apache.lucene.analysis.Analyzer;
import org.apache.lucene.analysis.ar.ArabicAnalyzer;
import org.apache.lucene.analysis.bg.BulgarianAnalyzer;
import org.apache.lucene.analysis.bn.BengaliAnalyzer;
import org.apache.lucene.analysis.br.BrazilianAnalyzer;
import org.apache.lucene.analysis.ca.CatalanAnalyzer;
import org.apache.lucene.analysis.cjk.CJKAnalyzer;
import org.apache.lucene.analysis.ckb.SoraniAnalyzer;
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
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * Every language code dispatched by {@link PSLocaleSpecificLuceneAnalyzer#getAnalyzer} resolves to
 * the same Lucene analyzer class as the former 38-case switch (issue #8522 refactor to a factory
 * map must be behavior-preserving). The legacy {@code cz} entry is preserved in the dispatch table
 * but no available {@link java.util.Locale} resolves to language {@code cz} via {@code
 * PSSearchUtils.getJavaLocale}, so it cannot be exercised through this public API.
 */
@Tag("UnitTest")
class PSLocaleSpecificLuceneAnalyzerTest {

  static Stream<Arguments> languageAnalyzerCases() {
    return Stream.of(
        Arguments.of("ar", ArabicAnalyzer.class),
        Arguments.of("bg", BulgarianAnalyzer.class),
        Arguments.of("bn", BengaliAnalyzer.class),
        Arguments.of("br", BrazilianAnalyzer.class),
        Arguments.of("ca", CatalanAnalyzer.class),
        Arguments.of("zh", CJKAnalyzer.class),
        Arguments.of("ko", CJKAnalyzer.class),
        Arguments.of("ja", CJKAnalyzer.class),
        Arguments.of("ku", SoraniAnalyzer.class),
        Arguments.of("da", DanishAnalyzer.class),
        Arguments.of("de", GermanAnalyzer.class),
        Arguments.of("el", GreekAnalyzer.class),
        Arguments.of("en", EnglishAnalyzer.class),
        Arguments.of("es", SpanishAnalyzer.class),
        Arguments.of("eu", BasqueAnalyzer.class),
        Arguments.of("fa", PersianAnalyzer.class),
        Arguments.of("fi", FinnishAnalyzer.class),
        Arguments.of("fr", FrenchAnalyzer.class),
        Arguments.of("ga", IrishAnalyzer.class),
        Arguments.of("gl", GalicianAnalyzer.class),
        Arguments.of("hi", HindiAnalyzer.class),
        Arguments.of("hu", HungarianAnalyzer.class),
        Arguments.of("hy", ArmenianAnalyzer.class),
        Arguments.of("id", IndonesianAnalyzer.class),
        Arguments.of("it", ItalianAnalyzer.class),
        Arguments.of("lt", LithuanianAnalyzer.class),
        Arguments.of("lv", LatvianAnalyzer.class),
        Arguments.of("nl", DutchAnalyzer.class),
        Arguments.of("nb", NorwegianAnalyzer.class),
        Arguments.of("no", NorwegianAnalyzer.class),
        Arguments.of("pt", PortugueseAnalyzer.class),
        Arguments.of("ro", RomanianAnalyzer.class),
        Arguments.of("ru", RussianAnalyzer.class),
        Arguments.of("sv", SwedishAnalyzer.class),
        Arguments.of("th", ThaiAnalyzer.class),
        Arguments.of("tr", TurkishAnalyzer.class));
  }

  @ParameterizedTest(name = "{0} -> {1}")
  @MethodSource("languageAnalyzerCases")
  void getAnalyzer_languageCode_usesMappedAnalyzer(String language, Class<? extends Analyzer> expected)
      throws Exception {
    Analyzer analyzer = PSLocaleSpecificLuceneAnalyzer.getInstance().getAnalyzer(language);
    assertNotNull(analyzer);
    assertInstanceOf(expected, analyzer);
  }

  @Test
  void getAnalyzer_languageWithCountry_usesLanguageAnalyzer() throws Exception {
    PSLocaleSpecificLuceneAnalyzer analyzer = PSLocaleSpecificLuceneAnalyzer.getInstance();
    assertInstanceOf(GermanAnalyzer.class, analyzer.getAnalyzer("de-de"));
    assertInstanceOf(CJKAnalyzer.class, analyzer.getAnalyzer("ja-jp"));
    assertInstanceOf(PortugueseAnalyzer.class, analyzer.getAnalyzer("pt-br"));
  }

  @Test
  void getAnalyzer_unmappedLanguage_fallsBackToEnglish() throws Exception {
    // "he" resolves to a Hebrew locale, which has no entry in the dispatch table.
    assertInstanceOf(
        EnglishAnalyzer.class, PSLocaleSpecificLuceneAnalyzer.getInstance().getAnalyzer("he"));
  }

  @Test
  void getAnalyzer_nullOrEmpty_fallsBackToEnglish() throws Exception {
    PSLocaleSpecificLuceneAnalyzer analyzer = PSLocaleSpecificLuceneAnalyzer.getInstance();
    assertInstanceOf(EnglishAnalyzer.class, analyzer.getAnalyzer(null));
    assertInstanceOf(EnglishAnalyzer.class, analyzer.getAnalyzer(""));
  }
}
