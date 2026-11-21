import 'package:flutter/material.dart';

import 'boss_colors.dart';

/// Typography for the three roles in the design system:
///
/// * [sora] for headlines and the big numbers,
/// * [body] (Hanken Grotesk) for reading text,
/// * [mono] (JetBrains Mono) for telemetry: times, ids, amounts, caps labels.
///
/// The bundled fonts are variable, so the weight is set on the `wght` axis as
/// well as through [FontWeight]; that way it renders the same on every engine.
abstract final class BossText {
  static TextStyle _style(
    String family,
    double size,
    FontWeight weight,
    Color color, {
    double? height,
    double? letterSpacing,
    List<FontFeature>? features,
  }) {
    return TextStyle(
      fontFamily: family,
      // None of the design fonts has the rupee sign; a one-glyph cut of
      // Noto Sans supplies it, before the system font is tried.
      fontFamilyFallback: const ['NotoSansRupee'],
      fontSize: size,
      fontWeight: weight,
      fontVariations: [FontVariation('wght', weight.value.toDouble())],
      fontFeatures: features,
      color: color,
      height: height,
      letterSpacing: letterSpacing,
      decoration: TextDecoration.none,
    );
  }

  static TextStyle sora(
    double size, {
    FontWeight weight = FontWeight.w600,
    Color color = BossColors.text,
    double? height,
    double? letterSpacing,
  }) =>
      _style('Sora', size, weight, color,
          height: height, letterSpacing: letterSpacing ?? -0.01 * size);

  static TextStyle body(
    double size, {
    FontWeight weight = FontWeight.w400,
    Color color = BossColors.textSoft,
    double? height,
    double? letterSpacing,
  }) =>
      _style('HankenGrotesk', size, weight, color,
          height: height, letterSpacing: letterSpacing);

  static TextStyle mono(
    double size, {
    FontWeight weight = FontWeight.w500,
    Color color = BossColors.textDim,
    double? height,
    double? letterSpacing,
  }) =>
      _style('JetBrainsMono', size, weight, color,
          height: height,
          letterSpacing: letterSpacing,
          // Digits keep their width so a running clock does not jitter.
          features: const [FontFeature.tabularFigures()]);

  /// Small upper-case telemetry label: "GEO-SECURE SESSION".
  static TextStyle caps(
    double size, {
    FontWeight weight = FontWeight.w600,
    Color color = BossColors.textDim,
    double letterSpacing = 0.08,
  }) =>
      mono(size, weight: weight, color: color, letterSpacing: letterSpacing * size);

  // --- Named steps used across screens --------------------------------------
  static TextStyle get display => sora(26, weight: FontWeight.w800, height: 1.2);
  static TextStyle get metric => sora(26, weight: FontWeight.w800, height: 1.15);
  static TextStyle get title => sora(18, weight: FontWeight.w600, height: 1.4);
  static TextStyle get section => sora(14, weight: FontWeight.w700);
  static TextStyle get cardTitle => sora(14, weight: FontWeight.w600);
  static TextStyle get button => sora(12, weight: FontWeight.w600, letterSpacing: 0.3);
  static TextStyle get bodyMd => body(14, height: 1.45);
  static TextStyle get bodySm => body(12, height: 1.4, color: BossColors.textDim);
  static TextStyle get label => mono(11, color: BossColors.textDim);
}
