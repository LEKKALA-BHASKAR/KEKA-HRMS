import 'package:flutter/material.dart';

/// The Cyber-Luxe Obsidian palette (mobile_ui_document/DESIGN.md).
///
/// Deep obsidian layers for surfaces, and a small set of neon accents that
/// each carry one meaning: violet for the primary action, cyan for time and
/// telemetry, mint for success, amber for waiting, rose for urgent.
abstract final class BossColors {
  // --- Obsidian canvas -----------------------------------------------------
  static const void_ = Color(0xFF070B14);
  static const obsidian = Color(0xFF0B0F1C);
  static const obsidianRaised = Color(0xFF0E1526);
  static const surface = Color(0xFF1C1F2A);
  static const surfaceLow = Color(0xFF171B26);
  static const surfaceLowest = Color(0xFF0A0E18);
  static const surfaceHigh = Color(0xFF262A35);
  static const surfaceHighest = Color(0xFF313540);

  // --- Text ----------------------------------------------------------------
  static const text = Color(0xFFF1F5F9);
  static const textSoft = Color(0xFFE2E8F0);
  static const textMuted = Color(0xFFCBD5E1);
  static const textDim = Color(0xFF94A3B8);
  static const textFaint = Color(0xFF64748B);
  static const textGhost = Color(0xFF475569);

  // --- Neon spectrum -------------------------------------------------------
  static const violet = Color(0xFF8B5CF6);
  static const violetDeep = Color(0xFF7C3AED);
  static const violetSoft = Color(0xFFC4B5FD);
  static const lilac = Color(0xFFD0BCFF);
  static const purple = Color(0xFFA855F7);
  static const indigo = Color(0xFF6366F1);

  static const cyan = Color(0xFF06B6D4);
  static const cyanBright = Color(0xFF22D3EE);
  static const cyanSoft = Color(0xFF67E8F9);
  static const cyanNeon = Color(0xFF00F0FF);

  static const cobalt = Color(0xFF3B82F6);
  static const cobaltSoft = Color(0xFFADC6FF);

  static const mint = Color(0xFF10B981);
  static const mintBright = Color(0xFF34D399);
  static const mintSoft = Color(0xFF6EE7B7);

  static const amber = Color(0xFFF59E0B);
  static const amberSoft = Color(0xFFFCD34D);

  static const rose = Color(0xFFF43F5E);
  static const roseSoft = Color(0xFFFB7185);

  static const pink = Color(0xFFEC4899);
  static const pinkSoft = Color(0xFFF9A8D4);
  static const fuchsia = Color(0xFFD946EF);

  // --- Glass ---------------------------------------------------------------
  /// Hairline around resting glass.
  static const stroke = Color(0x14FFFFFF); // white 8%
  static const strokeStrong = Color(0x1FFFFFFF); // white 12%
  static const glassTop = Color(0x0DFFFFFF); // white 5%
  static const glassBottom = Color(0x04FFFFFF); // white 1.5%
  static const well = Color(0x59000000); // black 35%, recessed inputs

  // --- Gradients -----------------------------------------------------------
  /// Primary executive action: violet into cyan.
  static const primaryGradient = LinearGradient(
    colors: [violetDeep, indigo, cyan],
    begin: Alignment.centerLeft,
    end: Alignment.centerRight,
  );

  /// Avatar halos, the AI orb, the brand mark.
  static const haloGradient = LinearGradient(
    colors: [cyanBright, violet, fuchsia],
    begin: Alignment.bottomLeft,
    end: Alignment.topRight,
  );

  /// The work-session gauge.
  static const gaugeGradient = SweepGradient(
    colors: [cyanNeon, violet, pink, cyanNeon],
    stops: [0.0, 0.5, 0.92, 1.0],
  );

  static const glassGradient = LinearGradient(
    colors: [glassTop, glassBottom],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
}

/// One accent with the three strengths every chip, pod and badge uses.
@immutable
class BossTone {
  const BossTone(this.base, this.soft);

  /// The saturated accent: borders, glows, fills at low opacity.
  final Color base;

  /// The lighter tint used for text and icons on dark glass.
  final Color soft;

  Color get fill => base.withValues(alpha: 0.15);
  Color get border => base.withValues(alpha: 0.30);
  Color get glow => base.withValues(alpha: 0.35);

  static const violet = BossTone(BossColors.violet, BossColors.violetSoft);
  static const cyan = BossTone(BossColors.cyan, BossColors.cyanSoft);
  static const mint = BossTone(BossColors.mint, BossColors.mintBright);
  static const amber = BossTone(BossColors.amber, BossColors.amberSoft);
  static const rose = BossTone(BossColors.rose, BossColors.roseSoft);
  static const pink = BossTone(BossColors.pink, BossColors.pinkSoft);
  static const cobalt = BossTone(BossColors.cobalt, BossColors.cobaltSoft);
  static const neutral = BossTone(Color(0xFF94A3B8), BossColors.textMuted);
}
